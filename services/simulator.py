"""Reproducible Nagpur EV logistics simulator and disruption generator."""

from __future__ import annotations

import json
import math
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from database.models import ChargingSession, ChargingStation, Delivery, SimulationState, Vehicle
from ml.inference.predictor import predictor
from ml.utils.physics import (
    NAGPUR_HUBS,
    VEHICLE_CATALOG,
    mahavitaran_tod_tariff_inr,
    nagpur_solar_generation_kw,
    physics_energy_kwh,
)


def advance_simulation_tick(db: Session, hours: int = 1) -> Dict[str, Any]:
    """Advance Nagpur simulation by 1+ hours with physics-consistent telemetry & alerts."""
    sim_state = db.query(SimulationState).first()
    if sim_state is None:
        sim_state = SimulationState(id=1)
        db.add(sim_state)
        db.flush()

    hours = max(1, min(12, int(hours)))
    alerts: List[Dict[str, str]] = []
    step_events: List[str] = []

    for _ in range(hours):
        sim_state.sim_hour = (sim_state.sim_hour + 1) % 24
        if sim_state.sim_hour == 0:
            sim_state.day_of_week = (sim_state.day_of_week + 1) % 7

        # Diurnal Nagpur temperature evolution
        h = sim_state.sim_hour
        sim_state.ambient_temp_c = round(31.5 + 8.5 * math.sin(math.pi * max(0, min(14, h - 5)) / 14.0), 1)
        tariff = 9.85 if sim_state.grid_peak_override else mahavitaran_tod_tariff_inr(h)
        solar_kw = nagpur_solar_generation_kw(h, float(sim_state.solar_cloud_factor))

        stations = {s.id: s for s in db.query(ChargingStation).all()}
        for s in stations.values():
            s.tariff_inr_per_kwh = tariff

        # 1. Advance active deliveries and discharge vehicles accurately
        active_deliveries = db.query(Delivery).filter(Delivery.status.in_(["assigned", "in-transit"])).all()
        for idx, d in enumerate(active_deliveries):
            if d.assigned_vehicle_id is None:
                continue
            v = db.get(Vehicle, d.assigned_vehicle_id)
            if v is None:
                continue

            # Simulate realized trip consumption close to physics + congestion
            actual_kwh = physics_energy_kwh(
                distance_km=d.distance_km,
                vehicle_efficiency_kwh_per_km=v.efficiency_kwh_per_km,
                payload_kg=min(d.payload_kg, v.max_payload_kg),
                max_payload_kg=v.max_payload_kg,
                avg_speed_kmph=31.0,
                traffic_condition=sim_state.traffic_level,
                road_gradient_pct=0.5,
                temperature_c=sim_state.ambient_temp_c,
                current_soc_pct=v.soc_pct,
            )
            # Record ground-truth feedback vs ML prediction when available
            if d.predicted_energy_kwh is not None:
                predictor.record_ground_truth_error("energy_consumption", d.predicted_energy_kwh, actual_kwh)
                sim_state.total_predicted_kwh = round(sim_state.total_predicted_kwh + d.predicted_energy_kwh, 2)

            soc_drop_pct = (actual_kwh / max(1.0, v.battery_capacity_kwh)) * 100.0
            v.soc_pct = round(max(5.0, v.soc_pct - soc_drop_pct), 1)
            v.hub = d.destination_hub
            dest_coords = NAGPUR_HUBS.get(d.destination_hub, NAGPUR_HUBS["MIHAN"])
            v.lat = round(float(dest_coords["lat"]) + ((idx % 3) - 1) * 0.0038, 5)
            v.lng = round(float(dest_coords["lng"]) + (((idx + 1) % 3) - 1) * 0.0042, 5)

            d.actual_energy_kwh = round(actual_kwh, 3)
            d.status = "completed"
            sim_state.deliveries_completed += 1
            sim_state.total_simulated_kwh = round(sim_state.total_simulated_kwh + actual_kwh, 2)

            solar_discount = 0.72 if solar_kw > 65.0 else 1.0
            sim_state.total_cost_inr = round(sim_state.total_cost_inr + actual_kwh * tariff * solar_discount, 2)
            # Naive peak/unoptimized diesel/grid baseline comparison for cumulative counter
            sim_state.baseline_unoptimized_cost_inr = round(sim_state.baseline_unoptimized_cost_inr + d.distance_km * 11.5, 2)
            sim_state.co2_avoided_kg = round(
                sim_state.co2_avoided_kg + max(0.0, d.distance_km * 0.27 - actual_kwh * 0.40), 2
            )

            if v.soc_pct < 20.0:
                v.status = "rescue-needed"
                v.assigned_route = f"LOW BATTERY ({v.soc_pct:.1f}%) at {v.hub} -> Route to nearest charger"
            else:
                v.status = "idle"
                v.assigned_route = f"Standby at {v.hub}"
            step_events.append(f"{d.code} delivered by {v.code} to {d.destination_hub} ({actual_kwh:.2f} kWh)")

        # 2. Advance charging vehicles
        charging_vehicles = db.query(Vehicle).filter(Vehicle.status == "charging").all()
        for v in charging_vehicles:
            max_kw = float(VEHICLE_CATALOG.get(v.vehicle_model, {}).get("max_dc_charge_kw", 22.0))
            added_kwh = min(max_kw * 0.75, max(0.5, ((92.0 - v.soc_pct) / 100.0) * v.battery_capacity_kwh))
            v.soc_pct = round(min(95.0, v.soc_pct + (added_kwh / v.battery_capacity_kwh) * 100.0), 1)
            sim_state.total_simulated_kwh = round(sim_state.total_simulated_kwh + added_kwh, 2)
            if v.soc_pct >= 84.0:
                v.status = "idle"
                v.assigned_route = f"Charged & ready at {v.hub}"
            step_events.append(f"{v.code} charged to {v.soc_pct:.1f}%")

        # Update vehicle predicted range & critical alerts
        alerts.clear()
        for v in db.query(Vehicle).all():
            usable = max(0.0, ((v.soc_pct - 20.0) / 100.0) * v.battery_capacity_kwh * (v.soh_pct / 100.0))
            v.predicted_range_km = round(usable / max(0.06, v.efficiency_kwh_per_km * 1.12), 1)
            if v.soc_pct < 20.0 or v.status == "rescue-needed":
                alerts.append(
                    {
                        "level": "critical",
                        "vehicle_code": v.code,
                        "hub": v.hub,
                        "message": f"{v.code} at {v.soc_pct:.1f}% SoC (<20% floor) near {v.hub} — Rescue charging required.",
                    }
                )
            elif v.degradation_risk_category == "high":
                alerts.append(
                    {
                        "level": "warning",
                        "vehicle_code": v.code,
                        "hub": v.hub,
                        "message": f"{v.code} high degradation risk index ({v.degradation_risk_score:.2f}); avoid fast-charging above 80%.",
                    }
                )

        # Update active/scheduled charging sessions matching this hour
        for sess in db.query(ChargingSession).filter(ChargingSession.status == "scheduled").all():
            if sess.start_hour == h:
                v = db.get(Vehicle, sess.vehicle_id)
                st = stations.get(sess.station_id)
                if v and st and st.status == "online" and v.status == "idle":
                    sess.status = "charging"
                    v.status = "charging"
                    v.assigned_route = f"Charging at {st.code}"

    sim_state.alerts_json = json.dumps(alerts)
    sim_state.last_tick_note = (
        f"[Simulated Telemetry @ {sim_state.sim_hour:02d}:00 IST, {sim_state.traffic_level} traffic, {sim_state.ambient_temp_c:.1f}C] "
        + ("; ".join(step_events[:3]) if step_events else "Monitoring standby hubs & solar array.")
    )[:255]
    db.commit()
    return {
        "sim_hour": sim_state.sim_hour,
        "traffic_level": sim_state.traffic_level,
        "ambient_temp_c": sim_state.ambient_temp_c,
        "events": step_events,
        "alerts": alerts,
        "last_tick_note": sim_state.last_tick_note,
    }


def trigger_disruption(
    db: Session,
    kind: str,
    station_code: str | None = None,
    vehicle_code: str | None = None,
) -> Dict[str, Any]:
    """Simulate realistic operational disruptions in Nagpur."""
    sim_state = db.query(SimulationState).first() or SimulationState(id=1)

    if kind == "charger_fault":
        st = (
            db.query(ChargingStation).filter(ChargingStation.code == station_code).first()
            if station_code
            else db.query(ChargingStation).filter(ChargingStation.status == "online").first()
        )
        if st:
            st.status = "fault"
            st.available_ports = 0
            msg = f"Disruption: Charger {st.code} ({st.hub}) reported inverter fault -> 0 ports available."
        else:
            msg = "All stations already offline."
    elif kind == "traffic_surge":
        sim_state.traffic_level = "severe"
        msg = "Disruption: Wardha Rd & Sitabuldi monsoon/rush-hour gridlock -> severe traffic multiplier (1.54x)."
    elif kind == "peak_tariff":
        sim_state.grid_peak_override = 1
        sim_state.solar_cloud_factor = 0.28
        msg = "Disruption: Cloud cover dropped solar PV & MSEDCL emergency peak tariff Rs 9.85/kWh triggered."
    elif kind == "low_battery_emergency":
        v = (
            db.query(Vehicle).filter(Vehicle.code == vehicle_code).first()
            if vehicle_code
            else db.query(Vehicle).filter(Vehicle.status == "idle").first()
        )
        if v:
            v.soc_pct = 14.5
            v.status = "rescue-needed"
            v.assigned_route = f"EMERGENCY: 14.5% SoC at {v.hub}"
            msg = f"Disruption: {v.code} dropped to 14.5% SoC near {v.hub} -> Emergency rescue path activated."
        else:
            msg = "No candidate EV available for emergency trigger."
    else:  # restore_nominal
        sim_state.traffic_level = "moderate"
        sim_state.grid_peak_override = 0
        sim_state.solar_cloud_factor = 0.92
        for st in db.query(ChargingStation).all():
            st.status = "online"
            st.available_ports = max(1, st.total_ports - 1) if st.code == "CHG-MIHAN" else st.total_ports
        msg = "All Nagpur hubs & grid tariffs restored to nominal simulated conditions."

    sim_state.last_tick_note = msg[:255]
    db.commit()
    alerts = []
    for v in db.query(Vehicle).all():
        if v.soc_pct < 20.0 or v.status == "rescue-needed":
            alerts.append(
                {
                    "level": "critical",
                    "vehicle_code": v.code,
                    "hub": v.hub,
                    "message": f"{v.code} at {v.soc_pct:.1f}% SoC (<20% floor) near {v.hub}",
                }
            )
    sim_state.alerts_json = json.dumps(alerts)
    db.commit()
    return {"disruption": kind, "message": msg, "alerts": alerts}

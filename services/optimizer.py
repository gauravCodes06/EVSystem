"""Hybrid AI + Constrained Multi-Objective Optimizer for VoltRoute AI."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from database.models import ChargingSession, ChargingStation, Delivery, SimulationState, Vehicle
from ml.inference.predictor import predictor
from ml.utils.physics import (
    NAGPUR_HUBS,
    TRAFFIC_MULTIPLIERS,
    VEHICLE_CATALOG,
    mahavitaran_tod_tariff_inr,
    nagpur_solar_generation_kw,
    road_distance_km,
)
from services.routing_graph import nearest_available_charger_route, shortest_corridor_route

MIN_BATTERY_RESERVE_PCT = 20.0


def evaluate_vehicle_candidate(
    vehicle: Vehicle,
    origin_hub: str,
    destination_hub: str,
    distance_km: float,
    payload_kg: float,
    priority: str,
    deadline_minutes: float,
    sim_state: SimulationState,
    traffic_override: Optional[str] = None,
) -> Dict[str, Any]:
    """Evaluate a single EV against all hard constraints using ML predictions + constrained optimization."""
    traffic = traffic_override or sim_state.traffic_level or "moderate"
    temp_c = float(sim_state.ambient_temp_c or 35.0)
    sim_hour = int(sim_state.sim_hour)
    tariff = mahavitaran_tod_tariff_inr(sim_hour)
    if sim_state.grid_peak_override:
        tariff = 9.85

    rejections: List[str] = []

    # Hard Constraint 1: Vehicle availability
    if vehicle.status != "idle":
        rejections.append(f"Vehicle status is '{vehicle.status}' (requires 'idle' availability)")

    # Hard Constraint 2: Payload capacity
    if payload_kg > vehicle.max_payload_kg:
        rejections.append(f"Payload {payload_kg:.0f} kg exceeds max capacity {vehicle.max_payload_kg:.0f} kg")

    # Deadhead distance from current vehicle hub to pickup origin + route distance
    deadhead_km = 0.0 if vehicle.hub == origin_hub else road_distance_km(vehicle.hub, origin_hub)
    total_mission_km = round(deadhead_km + distance_km, 2)
    path_hubs, corridor_km = shortest_corridor_route(origin_hub, destination_hub, traffic_condition=traffic)
    effective_route_km = round(deadhead_km + max(distance_km, corridor_km if distance_km <= 0 else distance_km), 2)

    # Hard Constraint 3: Route / Topology feasibility
    if effective_route_km <= 0.1 or effective_route_km > 180.0:
        rejections.append(f"Route distance {effective_route_km:.1f} km out of intra-city feasibility bounds")

    avg_speed = 27.0 if vehicle.vehicle_model == "Mahindra Treo Zor" else 34.0
    grad_pct = 0.6

    # ML Prediction 1: Energy Consumption (kWh)
    e_pred = predictor.predict_energy(
        distance_km=effective_route_km,
        vehicle_model=vehicle.vehicle_model,
        battery_capacity_kwh=vehicle.battery_capacity_kwh,
        current_soc_pct=vehicle.soc_pct,
        payload_kg=min(payload_kg, vehicle.max_payload_kg),
        max_payload_kg=vehicle.max_payload_kg,
        avg_speed_kmph=avg_speed,
        traffic_condition=traffic,
        road_gradient_pct=grad_pct,
        temperature_c=temp_c,
        vehicle_efficiency_kwh_per_km=vehicle.efficiency_kwh_per_km,
    )
    pred_energy_kwh = float(e_pred["predicted_energy_kwh"])

    # ML Prediction 2: Post-trip SoC (%) bounded by physical limits [0, 100]
    soc_pred = predictor.predict_soc(
        initial_soc_pct=vehicle.soc_pct,
        battery_capacity_kwh=vehicle.battery_capacity_kwh,
        distance_km=effective_route_km,
        predicted_energy_kwh=pred_energy_kwh,
        vehicle_efficiency_kwh_per_km=vehicle.efficiency_kwh_per_km,
        payload_kg=min(payload_kg, vehicle.max_payload_kg),
        traffic_multiplier=TRAFFIC_MULTIPLIERS.get(traffic, 1.14),
        charging_energy_kwh=0.0,
    )
    pred_final_soc = float(soc_pred["predicted_final_soc_pct"])

    # Hard Constraint 4 & 5: Minimum 20% safety reserve + battery capacity limits
    if vehicle.soc_pct < MIN_BATTERY_RESERVE_PCT:
        rejections.append(f"Current SoC {vehicle.soc_pct:.1f}% already below {MIN_BATTERY_RESERVE_PCT:.0f}% safety reserve")
    if pred_final_soc < MIN_BATTERY_RESERVE_PCT:
        rejections.append(f"Predicted post-trip SoC {pred_final_soc:.1f}% drops below {MIN_BATTERY_RESERVE_PCT:.0f}% safety reserve")
    if pred_energy_kwh > vehicle.battery_capacity_kwh * 0.90:
        rejections.append(f"Trip energy {pred_energy_kwh:.2f} kWh exceeds safe single-cycle pack capacity")

    # ML Prediction 3: Delivery ETA (min) including deadhead travel
    eta_pred = predictor.predict_eta(
        distance_km=effective_route_km,
        avg_speed_kmph=avg_speed,
        traffic_condition=traffic,
        delivery_priority=priority,
        vehicle_model=vehicle.vehicle_model,
        hour_of_day=sim_hour,
        stop_duration_min=10.0 if priority == "normal" else 6.0,
    )
    pred_eta_min = float(eta_pred["predicted_eta_min"])

    # Hard Constraint 6: Delivery time window feasibility
    if pred_eta_min > deadline_minutes:
        rejections.append(f"Predicted ETA {pred_eta_min:.1f} min misses {deadline_minutes:.0f} min deadline window")

    # ML Prediction 5: Battery degradation risk
    risk_pred = predictor.predict_battery_risk(
        soh_pct=vehicle.soh_pct,
        deep_discharge_freq=vehicle.deep_discharge_freq,
        fast_charging_freq=vehicle.fast_charging_freq,
        avg_temp_c=max(vehicle.avg_temp_c, temp_c * 0.95),
        charging_cycles=vehicle.charging_cycles,
        battery_age_months=vehicle.battery_age_months,
    )
    risk_score = float(risk_pred["degradation_risk_score"])

    # Solar alignment & electricity cost estimate
    solar_kw = nagpur_solar_generation_kw(sim_hour, float(sim_state.solar_cloud_factor))
    solar_ratio = min(0.85, solar_kw / 200.0)
    effective_tariff = tariff * (1.0 - 0.35 * solar_ratio)
    est_cost_inr = round(pred_energy_kwh * effective_tariff, 2)

    # Multi-objective weighted minimization penalty score (lower is better -> convert to 0-100 suitability score)
    norm_energy = min(1.0, pred_energy_kwh / 25.0)
    norm_cost = min(1.0, est_cost_inr / 200.0)
    norm_delay_risk = min(1.0, pred_eta_min / max(15.0, deadline_minutes))
    norm_degrad = risk_score
    # Reward matching payload size appropriately (avoid using 3500 kg truck for 200 kg parcel)
    right_sizing_penalty = max(0.0, 1.0 - (payload_kg / max(100.0, vehicle.max_payload_kg))) * 0.45

    total_cost_objective = (
        0.30 * norm_energy
        + 0.22 * norm_cost
        + 0.20 * norm_delay_risk
        + 0.18 * norm_degrad
        + 0.10 * right_sizing_penalty
    )
    suitability_score = round(max(1.0, (1.0 - min(0.95, total_cost_objective)) * 100.0), 2)

    return {
        "vehicle_id": vehicle.id,
        "vehicle_code": vehicle.code,
        "vehicle_name": vehicle.name,
        "vehicle_model": vehicle.vehicle_model,
        "current_hub": vehicle.hub,
        "deadhead_km": round(deadhead_km, 2),
        "total_mission_km": effective_route_km,
        "corridor_path": path_hubs,
        "current_soc_pct": round(vehicle.soc_pct, 1),
        "predicted_energy_kwh": pred_energy_kwh,
        "predicted_final_soc_pct": pred_final_soc,
        "predicted_eta_min": pred_eta_min,
        "estimated_cost_inr": est_cost_inr,
        "degradation_risk_score": risk_score,
        "degradation_risk_category": risk_pred["risk_category"],
        "suitability_score": suitability_score if not rejections else 0.0,
        "feasible": len(rejections) == 0,
        "rejection_reasons": rejections,
        "ml_sources": {
            "energy": e_pred["source"],
            "soc": soc_pred["source"],
            "eta": eta_pred["source"],
            "battery_risk": risk_pred["source"],
        },
    }


def optimize_delivery_assignment(
    db: Session,
    delivery: Delivery,
    traffic_override: Optional[str] = None,
    commit_assignment: bool = True,
) -> Dict[str, Any]:
    """Run hybrid ML + constrained optimization over all 10 fleet vehicles for one delivery."""
    vehicles = db.query(Vehicle).order_by(Vehicle.id).all()
    sim_state = db.query(SimulationState).first() or SimulationState(id=1)

    evaluations = [
        evaluate_vehicle_candidate(
            vehicle=v,
            origin_hub=delivery.origin_hub,
            destination_hub=delivery.destination_hub,
            distance_km=delivery.distance_km,
            payload_kg=delivery.payload_kg,
            priority=delivery.priority,
            deadline_minutes=delivery.deadline_minutes,
            sim_state=sim_state,
            traffic_override=traffic_override,
        )
        for v in vehicles
    ]
    feasible = [e for e in evaluations if e["feasible"]]
    feasible.sort(key=lambda item: item["suitability_score"], reverse=True)

    if not feasible:
        delivery.status = "infeasible"
        reason_summary = "; ".join(
            f"{e['vehicle_code']}: {e['rejection_reasons'][0]}" for e in evaluations[:4] if e["rejection_reasons"]
        )
        delivery.decision_explanation = f"No feasible EV met all hard constraints. Top blockers: {reason_summary}"
        if commit_assignment:
            db.commit()
        return {
            "feasible": False,
            "delivery_code": delivery.code,
            "selected_vehicle": None,
            "explanation": delivery.decision_explanation,
            "candidates": evaluations,
        }

    winner = feasible[0]
    chosen_vehicle = next(v for v in vehicles if v.id == winner["vehicle_id"])
    runner_up = feasible[1]["vehicle_code"] if len(feasible) > 1 else None
    explanation = (
        f"Selected {winner['vehicle_code']} ({winner['vehicle_model']}) with score {winner['suitability_score']}/100: "
        f"ML predicts {winner['predicted_energy_kwh']} kWh energy, {winner['predicted_final_soc_pct']}% final SoC "
        f"(above {MIN_BATTERY_RESERVE_PCT:.0f}% floor), ETA {winner['predicted_eta_min']} min <= {delivery.deadline_minutes:.0f} min deadline, "
        f"est. Rs {winner['estimated_cost_inr']}, risk tier '{winner['degradation_risk_category']}'. "
        + (f"Outscored runner-up {runner_up}." if runner_up else "Only feasible candidate meeting all constraints.")
    )

    if commit_assignment:
        delivery.assigned_vehicle_id = chosen_vehicle.id
        delivery.status = "assigned"
        delivery.predicted_energy_kwh = winner["predicted_energy_kwh"]
        delivery.predicted_final_soc_pct = winner["predicted_final_soc_pct"]
        delivery.predicted_eta_min = winner["predicted_eta_min"]
        delivery.decision_explanation = explanation
        chosen_vehicle.status = "en-route"
        chosen_vehicle.assigned_route = f"{delivery.origin_hub} -> {delivery.destination_hub} ({delivery.code})"
        db.commit()

    return {
        "feasible": True,
        "delivery_code": delivery.code,
        "selected_vehicle": winner,
        "explanation": explanation,
        "candidates": sorted(evaluations, key=lambda e: (not e["feasible"], -e["suitability_score"])),
    }


def optimize_pending_deliveries(db: Session) -> List[Dict[str, Any]]:
    """Assign all pending/unassigned deliveries using hybrid ML optimization."""
    pending = (
        db.query(Delivery)
        .filter(Delivery.status.in_(["pending", "infeasible"]))
        .order_by(Delivery.id)
        .all()
    )
    results = []
    for order in pending:
        results.append(optimize_delivery_assignment(db, order, commit_assignment=True))
    return results


def forecast_charging_12h(db: Session) -> Dict[str, Any]:
    """Read-only 12-hour ML Charging Demand Forecast aligned with solar and MSEDCL ToD tariffs."""
    sim_state = db.query(SimulationState).first() or SimulationState(id=1)
    vehicles = db.query(Vehicle).order_by(Vehicle.soc_pct.asc()).all()

    sim_hour = int(sim_state.sim_hour)
    avg_soc = sum(v.soc_pct for v in vehicles) / max(1, len(vehicles))
    util_pct = (sum(1 for v in vehicles if v.status == "en-route") / max(1, len(vehicles))) * 100.0
    upcoming_cnt = db.query(Delivery).filter(Delivery.status.in_(["pending", "assigned", "in-transit"])).count()
    solar_kw = nagpur_solar_generation_kw(sim_hour, float(sim_state.solar_cloud_factor))
    tariff = 9.85 if sim_state.grid_peak_override else mahavitaran_tod_tariff_inr(sim_hour)

    demand_forecast = predictor.forecast_charging(
        hour_of_day=sim_hour,
        day_of_week=int(sim_state.day_of_week),
        avg_fleet_soc_pct=avg_soc,
        fleet_utilization_pct=util_pct,
        upcoming_deliveries_count=upcoming_cnt,
        prev_hour_demand_kw=52.0,
        rolling_3h_demand_kw=49.5,
        solar_generation_kw=solar_kw,
        electricity_tariff_inr_per_kwh=tariff,
    )

    best_slot_hour = sim_hour
    best_slot_score = float("inf")
    hourly_forecast = []
    for offset in range(12):
        h = (sim_hour + offset) % 24
        h_sol = nagpur_solar_generation_kw(h, float(sim_state.solar_cloud_factor))
        h_tariff = 9.85 if (offset == 0 and sim_state.grid_peak_override) else mahavitaran_tod_tariff_inr(h)
        f = predictor.forecast_charging(
            hour_of_day=h,
            day_of_week=int(sim_state.day_of_week),
            avg_fleet_soc_pct=avg_soc,
            fleet_utilization_pct=max(10.0, util_pct - offset * 2.0),
            upcoming_deliveries_count=upcoming_cnt,
            prev_hour_demand_kw=demand_forecast["predicted_charging_load_kw"],
            rolling_3h_demand_kw=demand_forecast["predicted_charging_load_kw"],
            solar_generation_kw=h_sol,
            electricity_tariff_inr_per_kwh=h_tariff,
        )
        slot_cost_index = h_tariff - min(2.4, h_sol / 85.0) + (f["predicted_charging_load_kw"] / 250.0)
        if slot_cost_index < best_slot_score:
            best_slot_score = slot_cost_index
            best_slot_hour = h
        hourly_forecast.append(
            {
                "hour_of_day": h,
                "label": f"{h:02d}:00 IST",
                "predicted_load_kw": f["predicted_charging_load_kw"],
                "solar_kw": h_sol,
                "tariff_inr": h_tariff,
                "is_peak": h_tariff >= 9.0,
            }
        )

    return {
        "sim_hour": sim_hour,
        "current_forecast": demand_forecast,
        "recommended_window_hour": f"{best_slot_hour:02d}:00 IST",
        "best_slot_hour": best_slot_hour,
        "hourly_forecast_12h": hourly_forecast,
    }


def optimize_charging_schedule(db: Session) -> Dict[str, Any]:
    """Use Charging Demand Forecast + MSEDCL tariffs + Nagpur PV solar + charger limits to schedule EV charging."""
    sim_state = db.query(SimulationState).first() or SimulationState(id=1)
    vehicles = db.query(Vehicle).order_by(Vehicle.soc_pct.asc()).all()
    stations = db.query(ChargingStation).order_by(ChargingStation.id).all()
    fc = forecast_charging_12h(db)
    sim_hour = int(fc["sim_hour"])
    best_slot_hour = int(fc["best_slot_hour"])
    demand_forecast = fc["current_forecast"]
    hourly_forecast = fc["hourly_forecast_12h"]

    # Clear unstarted scheduled sessions and deduplicate active charging EVs
    db.query(ChargingSession).filter(ChargingSession.status.in_(["scheduled", "curtailed"])).delete()
    already_charging_vids = {
        row[0] for row in db.query(ChargingSession.vehicle_id).filter(ChargingSession.status == "charging").all()
    }

    created_sessions = []
    online_stations = [s for s in stations if s.status == "online" and s.available_ports > 0]
    needy_vehicles = [
        v for v in vehicles
        if v.soc_pct < 76.0 and v.status != "maintenance" and v.id not in already_charging_vids
    ]

    for v in needy_vehicles:
        is_critical = v.soc_pct < 25.0
        # Match station at vehicle hub first, else nearest available bay
        matching_stations = sorted(
            online_stations,
            key=lambda s: (0 if s.hub == v.hub else 1, -s.solar_capacity_kw, -s.available_ports),
        )
        if not matching_stations:
            continue
        chosen_st = matching_stations[0]
        # Respect charger power limit & vehicle max charge rate
        veh_max_kw = float(VEHICLE_CATALOG.get(v.vehicle_model, {}).get("max_dc_charge_kw", 22.0))
        effective_power_kw = min(chosen_st.max_power_kw, veh_max_kw)
        target_soc = 80.0 if is_critical else 85.0
        energy_needed = round(max(1.5, ((target_soc - v.soc_pct) / 100.0) * v.battery_capacity_kwh / 0.92), 2)

        # Peak curtailment rule unless SoC < 25% emergency
        sched_hour = sim_hour if is_critical else best_slot_hour
        sched_tariff = 9.85 if (sched_hour == sim_hour and sim_state.grid_peak_override) else mahavitaran_tod_tariff_inr(sched_hour)
        sched_solar = nagpur_solar_generation_kw(sched_hour, float(sim_state.solar_cloud_factor))
        solar_share = round(min(92.0, (chosen_st.solar_capacity_kw * (sched_solar / 220.0) / max(5.0, effective_power_kw)) * 100.0), 1)
        est_cost = round(energy_needed * sched_tariff * (1.0 - 0.30 * (solar_share / 100.0)), 2)

        status_label = "charging" if is_critical else ("scheduled" if sched_hour != sim_hour else "charging")
        rationale = (
            f"PRIORITY RESCUE (<25% SoC): Immediate {effective_power_kw:.0f}kW charge at {chosen_st.code}."
            if is_critical
            else f"Deferred to {sched_hour:02d}:00 IST (Rs {sched_tariff:.2f}/kWh, {solar_share:.0f}% solar alignment, capped at {effective_power_kw:.0f}kW)."
        )
        sess = ChargingSession(
            vehicle_id=v.id,
            station_id=chosen_st.id,
            bay_label=f"{chosen_st.hub[:4].upper()}-BAY-{len(created_sessions) + 1:02d}",
            port_type=f"DC {effective_power_kw:.0f}kW",
            status=status_label,
            start_hour=sched_hour,
            target_soc_pct=target_soc,
            planned_energy_kwh=energy_needed,
            estimated_cost_inr=est_cost,
            solar_share_pct=solar_share,
            rationale=rationale,
        )
        db.add(sess)
        created_sessions.append(
            {
                "vehicle_code": v.code,
                "station_code": chosen_st.code,
                "start_hour": sched_hour,
                "power_kw": effective_power_kw,
                "energy_kwh": energy_needed,
                "estimated_cost_inr": est_cost,
                "solar_share_pct": solar_share,
                "rationale": rationale,
            }
        )

    db.commit()
    return {
        "current_forecast": demand_forecast,
        "recommended_window_hour": f"{best_slot_hour:02d}:00 IST",
        "hourly_forecast_12h": hourly_forecast,
        "scheduled_sessions": created_sessions,
    }


def get_rescue_alerts(db: Session) -> List[Dict[str, Any]]:
    """Build critical low-SoC rescue paths for any vehicle predicted/measured below 20%."""
    vehicles = db.query(Vehicle).all()
    stations = db.query(ChargingStation).all()
    st_dicts = [
        {
            "code": s.code,
            "name": s.name,
            "hub": s.hub,
            "lat": s.lat,
            "lng": s.lng,
            "available_ports": s.available_ports,
            "max_power_kw": s.max_power_kw,
            "status": s.status,
        }
        for s in stations
    ]
    rescues = []
    for v in vehicles:
        if v.soc_pct < MIN_BATTERY_RESERVE_PCT or v.status == "rescue-needed":
            target = nearest_available_charger_route(v.lat, v.lng, st_dicts)
            rescues.append(
                {
                    "vehicle_code": v.code,
                    "vehicle_name": v.name,
                    "current_soc_pct": round(v.soc_pct, 1),
                    "current_hub": v.hub,
                    "vehicle_lat": v.lat,
                    "vehicle_lng": v.lng,
                    "rescue_station": target,
                    "severity": "critical",
                }
            )
    return rescues

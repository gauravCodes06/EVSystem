"""Seed 10 Nagpur commercial EVs, 5 depot stations, initial deliveries, and simulation state."""

from __future__ import annotations

import json
from typing import Optional

from sqlalchemy.orm import Session

from database.models import (
    ChargingSession,
    ChargingStation,
    Delivery,
    MaintenanceTicket,
    RoadFeedback,
    SimulationState,
    Vehicle,
)
from ml.inference.predictor import predictor
from ml.utils.physics import (
    NAGPUR_HUBS,
    VEHICLE_CATALOG,
    mahavitaran_tod_tariff_inr,
    physics_battery_degradation_risk,
    road_distance_km,
)


def _compute_vehicle_ml_fields(
    soc_pct: float,
    soh_pct: float,
    cap_kwh: float,
    eff: float,
    deep_freq: float,
    fast_freq: float,
    avg_temp_c: float,
    cycles: int,
    age_months: int,
):
    usable_kwh = max(0.0, ((soc_pct - 20.0) / 100.0) * cap_kwh * (soh_pct / 100.0))
    pred_range = round(usable_kwh / max(0.06, eff * 1.12), 1)
    try:
        res = predictor.predict_battery_risk(
            soh_pct=soh_pct,
            deep_discharge_freq=deep_freq,
            fast_charging_freq=fast_freq,
            avg_temp_c=avg_temp_c,
            charging_cycles=cycles,
            battery_age_months=age_months,
        )
        return pred_range, res["degradation_risk_score"], res["risk_category"]
    except Exception:
        score, cat, _ = physics_battery_degradation_risk(
            soh_pct, deep_freq, fast_freq, avg_temp_c, cycles, age_months
        )
        return pred_range, score, cat


def seed_sample_data(db: Session, force: bool = False) -> None:
    """Populate database with reproducible 10-EV Nagpur scenario if empty (or force=True)."""
    if not force and db.query(Vehicle).count() > 0:
        return

    if force:
        for tbl in (
            MaintenanceTicket,
            ChargingSession,
            Delivery,
            RoadFeedback,
            ChargingStation,
            Vehicle,
            SimulationState,
        ):
            db.query(tbl).delete()
        db.commit()

    # 5 Nagpur depot/fast charging stations (12 total bays)
    station_specs = [
        ("CHG-MIHAN", "MIHAN Cargo Solar Superhub", "MIHAN", 4, 2, 120.0, 90.0, "online"),
        ("CHG-SITA", "Sitabuldi Zero-Mile Express Hub", "Sitabuldi", 2, 1, 60.0, 35.0, "online"),
        ("CHG-HING", "Hingna MIDC Industrial Dock", "Hingna MIDC", 2, 1, 60.0, 70.0, "online"),
        ("CHG-WARD", "Wardha Road Corridor Station", "Wardha Road", 2, 2, 80.0, 55.0, "online"),
        ("CHG-MANK", "Mankapur North Ring Chargers", "Mankapur", 2, 1, 45.0, 45.0, "online"),
    ]
    stations = []
    for code, name, hub, total_p, avail_p, power, solar, st_status in station_specs:
        coords = NAGPUR_HUBS[hub]
        st = ChargingStation(
            code=code,
            name=name,
            hub=hub,
            lat=float(coords["lat"]),
            lng=float(coords["lng"]),
            total_ports=total_p,
            available_ports=avail_p,
            max_power_kw=power,
            solar_capacity_kw=solar,
            status=st_status,
            tariff_inr_per_kwh=mahavitaran_tod_tariff_inr(13),
        )
        db.add(st)
        stations.append(st)
    db.flush()

    # 10 Realistic Commercial EVs stationed across Nagpur hubs
    fleet_seed = [
        ("EV-NGP-01", "MIHAN Cargo One", "Tata Ultra T.7 EV", "idle", "MIHAN", 91.0, 97.2, 0.04, 0.16, 33.4, 210, 10, "Standby at MIHAN"),
        ("EV-NGP-02", "Zero-Mile Express", "Tata Ace EV", "en-route", "Sitabuldi", 74.0, 95.4, 0.07, 0.22, 35.2, 320, 14, "MIHAN -> Sitabuldi"),
        ("EV-NGP-03", "Hingna Heavy Van", "Switch IeV4", "idle", "Hingna MIDC", 86.0, 94.1, 0.08, 0.24, 34.8, 390, 18, "Standby at Hingna MIDC"),
        ("EV-NGP-04", "Dharampeth ColdLink", "Euler HiLoad EV", "charging", "Wardha Road", 52.0, 91.8, 0.14, 0.36, 36.1, 510, 22, "Charging at CHG-WARD"),
        ("EV-NGP-05", "Wardha Airport Van", "Tata Ace EV", "idle", "Wardha Road", 82.0, 96.0, 0.05, 0.18, 32.9, 240, 11, "Standby at Wardha Road"),
        ("EV-NGP-06", "Mankapur Ring Runner", "Switch IeV4", "en-route", "Mankapur", 68.0, 93.2, 0.09, 0.28, 34.5, 440, 19, "MIHAN -> Mankapur"),
        ("EV-NGP-07", "Ambazari Last-Mile", "Mahindra Treo Zor", "rescue-needed", "Dharampeth", 17.5, 83.4, 0.29, 0.52, 40.6, 1180, 39, "CRITICAL SoC near Dharampeth -> Rescue needed"),
        ("EV-NGP-08", "MIHAN Feeder B", "Euler HiLoad EV", "idle", "MIHAN", 89.0, 96.8, 0.04, 0.14, 32.5, 195, 9, "Standby at MIHAN"),
        ("EV-NGP-09", "Sitabuldi Micro Van", "Mahindra Treo Zor", "charging", "Sitabuldi", 39.0, 88.5, 0.18, 0.44, 37.8, 760, 29, "Charging at CHG-SITA"),
        ("EV-NGP-10", "Hingna Freight Heavy", "Tata Ultra T.7 EV", "maintenance", "Hingna MIDC", 61.0, 80.2, 0.34, 0.61, 41.2, 1340, 44, "Scheduled thermal BMS check"),
    ]

    vehicles = []
    for idx, row in enumerate(fleet_seed):
        code, name, vmodel, status, hub, soc, soh, dfreq, ffreq, temp, cyc, age, route = row
        spec = VEHICLE_CATALOG[vmodel]
        hcoord = NAGPUR_HUBS[hub]
        # Slightly offset markers around hub center so icons don't overlap identically
        lat_off = ((idx % 3) - 1) * 0.0045
        lng_off = (((idx + 1) % 3) - 1) * 0.0052
        pred_range, risk_s, risk_c = _compute_vehicle_ml_fields(
            soc, soh, spec["battery_capacity_kwh"], spec["base_efficiency_kwh_per_km"], dfreq, ffreq, temp, cyc, age
        )
        v = Vehicle(
            code=code,
            name=name,
            vehicle_model=vmodel,
            status=status,
            hub=hub,
            lat=round(float(hcoord["lat"]) + lat_off, 5),
            lng=round(float(hcoord["lng"]) + lng_off, 5),
            soc_pct=soc,
            soh_pct=soh,
            battery_capacity_kwh=spec["battery_capacity_kwh"],
            max_payload_kg=spec["max_payload_kg"],
            efficiency_kwh_per_km=spec["base_efficiency_kwh_per_km"],
            deep_discharge_freq=dfreq,
            fast_charging_freq=ffreq,
            avg_temp_c=temp,
            charging_cycles=cyc,
            battery_age_months=age,
            predicted_range_km=pred_range,
            degradation_risk_score=risk_s,
            degradation_risk_category=risk_c,
            assigned_route=route,
        )
        db.add(v)
        vehicles.append(v)
    db.flush()

    # Seed Nagpur Delivery Orders
    deliveries_seed = [
        ("ORD-NGP-401", "MIHAN", "Sitabuldi", 480.0, "express", 55.0, "in-transit", vehicles[1].id, "Active express dispatch along Wardha Rd -> Sitabuldi."),
        ("ORD-NGP-402", "MIHAN", "Mankapur", 920.0, "normal", 75.0, "in-transit", vehicles[5].id, "Ring road heavy van dispatch under 20% SoC reserve."),
        ("ORD-NGP-403", "Hingna MIDC", "Wardha Road", 540.0, "critical", 45.0, "pending", None, "Awaiting Hybrid ML Optimizer assignment."),
        ("ORD-NGP-404", "Wardha Road", "Dharampeth", 380.0, "normal", 65.0, "pending", None, "Awaiting Hybrid ML Optimizer assignment."),
        ("ORD-NGP-405", "MIHAN", "Hingna MIDC", 1600.0, "express", 60.0, "pending", None, "Heavy freight lot >600kg; only heavy EVs eligible."),
    ]
    for code, orig, dest, payload, prio, deadline, dstatus, vid, expl in deliveries_seed:
        dist = road_distance_km(orig, dest)
        model_for_est = vehicles[1].vehicle_model if vid == vehicles[1].id else ("Switch IeV4" if vid == vehicles[5].id else "Tata Ace EV")
        cap = VEHICLE_CATALOG[model_for_est]["battery_capacity_kwh"]
        max_p = VEHICLE_CATALOG[model_for_est]["max_payload_kg"]
        eff = VEHICLE_CATALOG[model_for_est]["base_efficiency_kwh_per_km"]
        e_res = predictor.predict_energy(dist, model_for_est, cap, 78.0, min(payload, max_p), max_p, 32.0, "moderate", 0.5, 37.5, eff)
        eta_res = predictor.predict_eta(dist, 32.0, "moderate", prio, model_for_est, 13, 10.0)
        soc_res = predictor.predict_soc(78.0, cap, dist, e_res["predicted_energy_kwh"], eff, min(payload, max_p), 1.14, 0.0)
        db.add(
            Delivery(
                code=code,
                origin_hub=orig,
                destination_hub=dest,
                distance_km=dist,
                payload_kg=payload,
                priority=prio,
                deadline_minutes=deadline,
                status=dstatus,
                assigned_vehicle_id=vid,
                predicted_energy_kwh=e_res["predicted_energy_kwh"],
                predicted_final_soc_pct=soc_res["predicted_final_soc_pct"],
                predicted_eta_min=eta_res["predicted_eta_min"],
                actual_energy_kwh=round(e_res["predicted_energy_kwh"] * 1.02, 3) if dstatus == "in-transit" else None,
                decision_explanation=expl,
            )
        )

    # Seed Charging Sessions (solar-valley aligned + active)
    db.add(
        ChargingSession(
            vehicle_id=vehicles[3].id,
            station_id=stations[3].id,
            bay_label="WARD-DC-01",
            port_type="CCS2 80kW",
            status="charging",
            start_hour=13,
            target_soc_pct=85.0,
            planned_energy_kwh=4.3,
            estimated_cost_inr=23.22,
            solar_share_pct=78.0,
            rationale="Midday Nagpur rooftop PV surplus (INR 5.40/kWh solar ToD window)",
        )
    )
    db.add(
        ChargingSession(
            vehicle_id=vehicles[8].id,
            station_id=stations[1].id,
            bay_label="SITA-DC-02",
            port_type="Type-2 / DC",
            status="charging",
            start_hour=13,
            target_soc_pct=82.0,
            planned_energy_kwh=3.2,
            estimated_cost_inr=17.28,
            solar_share_pct=52.0,
            rationale="Urgent top-up prior to Sitabuldi afternoon retail loop",
        )
    )
    db.add(
        ChargingSession(
            vehicle_id=vehicles[6].id,
            station_id=stations[1].id,
            bay_label="RESCUE-FAST-01",
            port_type="Emergency Priority DC",
            status="scheduled",
            start_hour=13,
            target_soc_pct=80.0,
            planned_energy_kwh=4.6,
            estimated_cost_inr=24.84,
            solar_share_pct=48.0,
            rationale="Critical battery rescue (<20% SoC near Dharampeth) diverted to nearest Sitabuldi hub",
        )
    )

    # Seed Maintenance Tickets
    db.add(
        MaintenanceTicket(
            vehicle_id=vehicles[9].id,
            issue="Elevated pack temperature & high cycle count thermal inspection",
            severity="high",
            due_date="Today 17:00",
            status="open",
        )
    )
    db.add(
        MaintenanceTicket(
            vehicle_id=vehicles[6].id,
            issue="Frequent deep-discharge alert (<20% SoC) — restrict DC fast-charge share",
            severity="medium",
            due_date="Tomorrow 09:00",
            status="open",
        )
    )

    # Seed Road Feedback
    db.add(
        RoadFeedback(
            hub="Sitabuldi",
            location_name="Variety Square Flyover",
            lat=21.1458,
            lng=79.0806,
            condition="Heavy Congestion",
            note="Afternoon bottleneck slowing light commercial vans by ~18%.",
        )
    )
    db.add(
        RoadFeedback(
            hub="Hingna MIDC",
            location_name="Hingna Ring Junction",
            lat=21.1017,
            lng=78.9838,
            condition="Charging Bay Busy",
            note="Heavy freight shift changeover between 16:00 and 18:00 IST.",
        )
    )

    # Seed SimulationState
    initial_alerts = [
        {
            "level": "critical",
            "vehicle_code": "EV-NGP-07",
            "hub": "Dharampeth",
            "message": "EV-NGP-07 at 17.5% SoC (<20% reserve floor). Emergency rescue route to Sitabuldi CHG-SITA active.",
        },
        {
            "level": "warning",
            "vehicle_code": "EV-NGP-10",
            "hub": "Hingna MIDC",
            "message": "EV-NGP-10 degradation risk score elevated (SoH 80.2%); held in maintenance.",
        },
    ]
    db.add(
        SimulationState(
            id=1,
            sim_hour=13,
            day_of_week=2,
            traffic_level="moderate",
            ambient_temp_c=37.5,
            solar_cloud_factor=0.92,
            grid_peak_override=0,
            total_simulated_kwh=142.8,
            total_predicted_kwh=139.4,
            total_cost_inr=892.5,
            baseline_unoptimized_cost_inr=1240.0,
            co2_avoided_kg=118.4,
            deliveries_completed=14,
            alerts_json=json.dumps(initial_alerts),
            last_tick_note="Simulated Nagpur telemetry initialized at 13:00 IST (solar valley window).",
        )
    )
    db.commit()

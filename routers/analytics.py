"""Analytics, Command Center KPIs, Predicted-vs-Simulated Comparison, and Reports API."""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import ChargingSession, ChargingStation, Delivery, MaintenanceTicket, SimulationState, Vehicle
from ml.inference.predictor import predictor
from ml.utils.physics import NAGPUR_HUBS, mahavitaran_tod_tariff_inr, nagpur_solar_generation_kw
from services.optimizer import get_rescue_alerts

router = APIRouter(prefix="/api/analytics", tags=["Analytics & Reports"])


@router.get("/summary")
def api_analytics_summary(db: Session = Depends(get_db)):
    vehicles = db.query(Vehicle).all()
    stations = db.query(ChargingStation).all()
    deliveries = db.query(Delivery).all()
    sessions = db.query(ChargingSession).all()
    tickets = db.query(MaintenanceTicket).all()
    sim = db.query(SimulationState).first() or SimulationState(id=1)

    total_vehicles = len(vehicles)
    ready_count = sum(1 for v in vehicles if v.status in ("idle", "en-route", "charging"))
    avg_soc = round(sum(v.soc_pct for v in vehicles) / max(1, total_vehicles), 1)
    avg_soh = round(sum(v.soh_pct for v in vehicles) / max(1, total_vehicles), 1)

    total_ports = sum(s.total_ports for s in stations)
    available_ports = sum(s.available_ports for s in stations if s.status == "online")
    occupied_ports = max(0, total_ports - available_ports)

    solar_kw = nagpur_solar_generation_kw(int(sim.sim_hour), float(sim.solar_cloud_factor))
    tariff = 9.85 if sim.grid_peak_override else mahavitaran_tod_tariff_inr(int(sim.sim_hour))
    util_pct = round((sum(1 for v in vehicles if v.status == "en-route") / max(1, total_vehicles)) * 100.0, 1)
    upcoming = sum(1 for d in deliveries if d.status in ("pending", "assigned", "in-transit"))

    demand_forecast = predictor.forecast_charging(
        hour_of_day=int(sim.sim_hour),
        day_of_week=int(sim.day_of_week),
        avg_fleet_soc_pct=avg_soc,
        fleet_utilization_pct=util_pct,
        upcoming_deliveries_count=upcoming,
        prev_hour_demand_kw=52.0,
        rolling_3h_demand_kw=49.5,
        solar_generation_kw=solar_kw,
        electricity_tariff_inr_per_kwh=tariff,
    )

    savings_inr = round(max(0.0, sim.baseline_unoptimized_cost_inr - sim.total_cost_inr), 2)
    savings_pct = round((savings_inr / max(1.0, sim.baseline_unoptimized_cost_inr)) * 100.0, 1)

    completed_with_actual = [d for d in deliveries if d.actual_energy_kwh is not None and d.predicted_energy_kwh is not None]
    pred_vs_actual = [
        {
            "delivery_code": d.code,
            "corridor": f"{d.origin_hub} -> {d.destination_hub}",
            "predicted_kwh": round(d.predicted_energy_kwh, 3),
            "simulated_actual_kwh": round(d.actual_energy_kwh, 3),
            "abs_error_kwh": round(abs(d.actual_energy_kwh - d.predicted_energy_kwh), 3),
            "co2_avoided_kg": round(max(0.0, d.distance_km * 0.27 - d.actual_energy_kwh * 0.40), 2),
        }
        for d in completed_with_actual[-8:]
    ]

    try:
        alerts = json.loads(sim.alerts_json or "[]")
    except json.JSONDecodeError:
        alerts = []

    return {
        "kpis": {
            "total_vehicles": total_vehicles,
            "ready_vehicles": ready_count,
            "avg_soc_pct": avg_soc,
            "avg_soh_pct": avg_soh,
            "total_ports": total_ports,
            "available_ports": available_ports,
            "occupied_ports": occupied_ports,
            "total_predicted_kwh": round(sim.total_predicted_kwh, 2),
            "total_simulated_kwh": round(sim.total_simulated_kwh, 2),
            "optimization_savings_inr": savings_inr,
            "optimization_savings_pct": savings_pct,
            "co2_avoided_kg": round(sim.co2_avoided_kg, 2),
            "deliveries_completed": sim.deliveries_completed,
            "open_maintenance_count": sum(1 for t in tickets if t.status == "open"),
            "active_charging_sessions": sum(1 for s in sessions if s.status == "charging"),
        },
        "environment": {
            "sim_hour": sim.sim_hour,
            "time_label": f"{sim.sim_hour:02d}:00 IST (Simulated)",
            "traffic_level": sim.traffic_level,
            "ambient_temp_c": sim.ambient_temp_c,
            "solar_generation_kw": solar_kw,
            "tariff_inr_per_kwh": tariff,
            "grid_peak_override": bool(sim.grid_peak_override),
            "last_tick_note": sim.last_tick_note,
        },
        "charging_forecast": demand_forecast,
        "predicted_vs_actual": pred_vs_actual,
        "alerts": alerts,
        "rescue_paths": get_rescue_alerts(db),
        "nagpur_hubs": NAGPUR_HUBS,
        "ml_status": predictor.get_status(),
    }


@router.get("/reports")
def api_export_reports(db: Session = Depends(get_db)):
    vehicles = db.query(Vehicle).order_by(Vehicle.id).all()
    deliveries = db.query(Delivery).order_by(Delivery.id.desc()).all()
    sessions = db.query(ChargingSession).order_by(ChargingSession.id.desc()).all()
    stations = {s.id: s for s in db.query(ChargingStation).all()}
    vmap = {v.id: v for v in vehicles}

    daily_fleet = [
        {
            "vehicle_code": v.code,
            "name": v.name,
            "model": v.vehicle_model,
            "hub": v.hub,
            "status": v.status,
            "soc_pct": v.soc_pct,
            "soh_pct": v.soh_pct,
            "predicted_range_km": v.predicted_range_km,
            "assigned_route": v.assigned_route,
        }
        for v in vehicles
    ]
    ml_predictions = [
        {
            "delivery_code": d.code,
            "corridor": f"{d.origin_hub} -> {d.destination_hub}",
            "distance_km": d.distance_km,
            "predicted_energy_kwh": d.predicted_energy_kwh,
            "simulated_actual_kwh": d.actual_energy_kwh,
            "predicted_final_soc_pct": d.predicted_final_soc_pct,
            "predicted_eta_min": d.predicted_eta_min,
        }
        for d in deliveries
    ]
    optimization_report = [
        {
            "delivery_code": d.code,
            "status": d.status,
            "assigned_vehicle": vmap[d.assigned_vehicle_id].code if d.assigned_vehicle_id in vmap else "Unassigned",
            "payload_kg": d.payload_kg,
            "deadline_min": d.deadline_minutes,
            "decision_explanation": d.decision_explanation,
        }
        for d in deliveries
    ]
    battery_health_report = [
        {
            "vehicle_code": v.code,
            "soh_pct": v.soh_pct,
            "deep_discharge_freq": v.deep_discharge_freq,
            "fast_charging_freq": v.fast_charging_freq,
            "avg_temp_c": v.avg_temp_c,
            "charging_cycles": v.charging_cycles,
            "degradation_risk_score": v.degradation_risk_score,
            "risk_category": v.degradation_risk_category,
            "note": "Operational stress index only (not clinical EIS RUL)",
        }
        for v in vehicles
    ]
    charging_schedule = [
        {
            "bay": s.bay_label,
            "vehicle_code": vmap[s.vehicle_id].code if s.vehicle_id in vmap else "?",
            "station": stations[s.station_id].code if s.station_id in stations else "?",
            "status": s.status,
            "start_hour": f"{s.start_hour:02d}:00 IST",
            "planned_energy_kwh": s.planned_energy_kwh,
            "estimated_cost_inr": s.estimated_cost_inr,
            "solar_share_pct": s.solar_share_pct,
            "rationale": s.rationale,
        }
        for s in sessions
    ]

    return {
        "daily_fleet": daily_fleet,
        "ml_predictions": ml_predictions,
        "optimization": optimization_report,
        "battery_health": battery_health_report,
        "charging_schedule": charging_schedule,
    }

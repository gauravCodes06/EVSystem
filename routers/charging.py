"""Charging Infrastructure & Solar/ToD Scheduler endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import ChargingSession, ChargingStation, SimulationState, Vehicle
from ml.utils.physics import VEHICLE_CATALOG, mahavitaran_tod_tariff_inr, nagpur_solar_generation_kw
from schemas.fleet import ChargingSessionCreate
from services.optimizer import optimize_charging_schedule

router = APIRouter(prefix="/api/charging", tags=["Charging Scheduler"])


@router.get("/stations")
def list_stations(db: Session = Depends(get_db)):
    stations = db.query(ChargingStation).order_by(ChargingStation.id).all()
    return {
        "count": len(stations),
        "stations": [
            {
                "id": s.id,
                "code": s.code,
                "name": s.name,
                "hub": s.hub,
                "lat": s.lat,
                "lng": s.lng,
                "total_ports": s.total_ports,
                "available_ports": s.available_ports,
                "max_power_kw": s.max_power_kw,
                "solar_capacity_kw": s.solar_capacity_kw,
                "status": s.status,
                "tariff_inr_per_kwh": s.tariff_inr_per_kwh,
            }
            for s in stations
        ],
    }


@router.get("/sessions")
def list_sessions(db: Session = Depends(get_db)):
    sessions = db.query(ChargingSession).order_by(ChargingSession.id.desc()).all()
    vmap = {v.id: v for v in db.query(Vehicle).all()}
    smap = {s.id: s for s in db.query(ChargingStation).all()}
    return {
        "count": len(sessions),
        "sessions": [
            {
                "id": sess.id,
                "vehicle_code": vmap[sess.vehicle_id].code if sess.vehicle_id in vmap else "?",
                "station_code": smap[sess.station_id].code if sess.station_id in smap else "?",
                "hub": smap[sess.station_id].hub if sess.station_id in smap else "MIHAN",
                "bay_label": sess.bay_label,
                "port_type": sess.port_type,
                "status": sess.status,
                "start_hour": sess.start_hour,
                "target_soc_pct": sess.target_soc_pct,
                "planned_energy_kwh": sess.planned_energy_kwh,
                "estimated_cost_inr": sess.estimated_cost_inr,
                "solar_share_pct": sess.solar_share_pct,
                "rationale": sess.rationale,
            }
            for sess in sessions
        ],
    }


@router.post("/sessions", status_code=201)
def create_charging_session(payload: ChargingSessionCreate, db: Session = Depends(get_db)):
    veh = db.query(Vehicle).filter(Vehicle.code == payload.vehicle_code).first()
    if veh is None:
        raise HTTPException(status_code=404, detail=f"Vehicle '{payload.vehicle_code}' not found")
    station = db.query(ChargingStation).filter(ChargingStation.code == payload.station_code).first()
    if station is None:
        raise HTTPException(status_code=404, detail=f"Station '{payload.station_code}' not found")
    if station.status != "online" or station.available_ports <= 0:
        raise HTTPException(status_code=409, detail=f"Station {station.code} has no available charging bays")

    sim = db.query(SimulationState).first() or SimulationState(id=1)
    hour = payload.start_hour if payload.start_hour is not None else int(sim.sim_hour)
    veh_max_kw = float(VEHICLE_CATALOG.get(veh.vehicle_model, {}).get("max_dc_charge_kw", 22.0))
    eff_kw = min(station.max_power_kw, veh_max_kw)
    energy_kwh = round(max(1.0, ((payload.target_soc_pct - veh.soc_pct) / 100.0) * veh.battery_capacity_kwh / 0.92), 2)
    tariff = mahavitaran_tod_tariff_inr(hour)
    solar_kw = nagpur_solar_generation_kw(hour, float(sim.solar_cloud_factor))
    solar_share = round(min(90.0, (station.solar_capacity_kw * (solar_kw / 220.0) / max(5.0, eff_kw)) * 100.0), 1)
    cost = round(energy_kwh * tariff * (1.0 - 0.30 * (solar_share / 100.0)), 2)

    sess = ChargingSession(
        vehicle_id=veh.id,
        station_id=station.id,
        bay_label=f"{station.hub[:4].upper()}-MANUAL",
        port_type=f"DC {eff_kw:.0f}kW",
        status="charging" if hour == sim.sim_hour else "scheduled",
        start_hour=hour,
        target_soc_pct=payload.target_soc_pct,
        planned_energy_kwh=energy_kwh,
        estimated_cost_inr=cost,
        solar_share_pct=solar_share,
        rationale=f"Manual slot at {hour:02d}:00 IST (tariff Rs {tariff:.2f}/kWh, solar {solar_share:.0f}%)",
    )
    if hour == sim.sim_hour:
        veh.status = "charging"
        veh.assigned_route = f"Charging at {station.code}"
        station.available_ports = max(0, station.available_ports - 1)
    db.add(sess)
    db.commit()
    db.refresh(sess)
    return {"created": True, "session_id": sess.id, "vehicle_code": veh.code, "station_code": station.code, "power_kw": eff_kw}


@router.post("/schedule/optimize")
def api_optimize_charging(db: Session = Depends(get_db)):
    return optimize_charging_schedule(db)

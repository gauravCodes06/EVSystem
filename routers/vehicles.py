"""Fleet Registry & Low-Battery Rescue API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import ChargingStation, Vehicle
from ml.inference.predictor import predictor
from ml.utils.physics import NAGPUR_HUBS, VEHICLE_CATALOG
from schemas.fleet import VehicleCreate, VehicleUpdate
from services.routing_graph import nearest_available_charger_route

router = APIRouter(prefix="/api/vehicles", tags=["Fleet Registry"])


def _serialize_vehicle(v: Vehicle) -> dict:
    return {
        "id": v.id,
        "code": v.code,
        "name": v.name,
        "vehicle_model": v.vehicle_model,
        "status": v.status,
        "hub": v.hub,
        "lat": v.lat,
        "lng": v.lng,
        "soc_pct": round(v.soc_pct, 1),
        "soh_pct": round(v.soh_pct, 1),
        "battery_capacity_kwh": v.battery_capacity_kwh,
        "max_payload_kg": v.max_payload_kg,
        "efficiency_kwh_per_km": v.efficiency_kwh_per_km,
        "deep_discharge_freq": v.deep_discharge_freq,
        "fast_charging_freq": v.fast_charging_freq,
        "avg_temp_c": v.avg_temp_c,
        "charging_cycles": v.charging_cycles,
        "battery_age_months": v.battery_age_months,
        "predicted_range_km": round(v.predicted_range_km, 1),
        "degradation_risk_score": round(v.degradation_risk_score, 4),
        "degradation_risk_category": v.degradation_risk_category,
        "assigned_route": v.assigned_route,
    }


@router.get("")
def list_vehicles(db: Session = Depends(get_db)):
    rows = db.query(Vehicle).order_by(Vehicle.id).all()
    return {"count": len(rows), "vehicles": [_serialize_vehicle(v) for v in rows]}


@router.post("", status_code=201)
def create_vehicle(payload: VehicleCreate, db: Session = Depends(get_db)):
    if db.query(Vehicle).filter(Vehicle.code == payload.code).first():
        raise HTTPException(status_code=409, detail=f"Vehicle code '{payload.code}' already exists")

    defaults = VEHICLE_CATALOG.get(payload.vehicle_model, VEHICLE_CATALOG["Tata Ace EV"])
    cap = payload.battery_capacity_kwh or defaults["battery_capacity_kwh"]
    max_p = payload.max_payload_kg or defaults["max_payload_kg"]
    eff = payload.efficiency_kwh_per_km or defaults["base_efficiency_kwh_per_km"]
    coords = NAGPUR_HUBS.get(payload.hub, NAGPUR_HUBS["MIHAN"])

    risk = predictor.predict_battery_risk(
        soh_pct=payload.soh_pct,
        deep_discharge_freq=payload.deep_discharge_freq,
        fast_charging_freq=payload.fast_charging_freq,
        avg_temp_c=payload.avg_temp_c,
        charging_cycles=payload.charging_cycles,
        battery_age_months=payload.battery_age_months,
    )
    usable = max(0.0, ((payload.soc_pct - 20.0) / 100.0) * cap * (payload.soh_pct / 100.0))
    pred_range = round(usable / max(0.06, eff * 1.12), 1)

    v = Vehicle(
        code=payload.code,
        name=payload.name,
        vehicle_model=payload.vehicle_model,
        status="rescue-needed" if payload.soc_pct < 20.0 else payload.status,
        hub=payload.hub,
        lat=float(coords["lat"]),
        lng=float(coords["lng"]),
        soc_pct=payload.soc_pct,
        soh_pct=payload.soh_pct,
        battery_capacity_kwh=cap,
        max_payload_kg=max_p,
        efficiency_kwh_per_km=eff,
        deep_discharge_freq=payload.deep_discharge_freq,
        fast_charging_freq=payload.fast_charging_freq,
        avg_temp_c=payload.avg_temp_c,
        charging_cycles=payload.charging_cycles,
        battery_age_months=payload.battery_age_months,
        predicted_range_km=pred_range,
        degradation_risk_score=risk["degradation_risk_score"],
        degradation_risk_category=risk["risk_category"],
        assigned_route=payload.assigned_route or f"Standby at {payload.hub}",
    )
    db.add(v)
    db.commit()
    db.refresh(v)
    return _serialize_vehicle(v)


@router.patch("/{vehicle_id}")
def update_vehicle(vehicle_id: int, payload: VehicleUpdate, db: Session = Depends(get_db)):
    v = db.get(Vehicle, vehicle_id)
    if v is None:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    for k, val in payload.model_dump(exclude_unset=True).items():
        setattr(v, k, val)
    usable = max(0.0, ((v.soc_pct - 20.0) / 100.0) * v.battery_capacity_kwh * (v.soh_pct / 100.0))
    v.predicted_range_km = round(usable / max(0.06, v.efficiency_kwh_per_km * 1.12), 1)
    risk = predictor.predict_battery_risk(
        v.soh_pct, v.deep_discharge_freq, v.fast_charging_freq, v.avg_temp_c, v.charging_cycles, v.battery_age_months
    )
    v.degradation_risk_score = risk["degradation_risk_score"]
    v.degradation_risk_category = risk["risk_category"]
    db.commit()
    db.refresh(v)
    return _serialize_vehicle(v)


@router.delete("/{vehicle_id}")
def delete_vehicle(vehicle_id: int, db: Session = Depends(get_db)):
    v = db.get(Vehicle, vehicle_id)
    if v is None:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    db.delete(v)
    db.commit()
    return {"deleted": True, "vehicle_id": vehicle_id}


@router.post("/{vehicle_code}/rescue")
def dispatch_rescue(vehicle_code: str, db: Session = Depends(get_db)):
    v = db.query(Vehicle).filter(Vehicle.code == vehicle_code).first()
    if v is None:
        raise HTTPException(status_code=404, detail=f"Vehicle '{vehicle_code}' not found")
    stations = [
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
        for s in db.query(ChargingStation).all()
    ]
    target = nearest_available_charger_route(v.lat, v.lng, stations)
    if target is None:
        raise HTTPException(status_code=409, detail="No online charging bays currently available for emergency rescue")
    v.status = "charging"
    v.hub = str(target["station_hub"])
    v.lat = float(target["station_lat"])
    v.lng = float(target["station_lng"])
    v.soc_pct = min(82.0, max(35.0, v.soc_pct + 24.0))
    v.assigned_route = f"Rescue charge complete at {target['station_code']} ({target['station_hub']})"
    usable = max(0.0, ((v.soc_pct - 20.0) / 100.0) * v.battery_capacity_kwh * (v.soh_pct / 100.0))
    v.predicted_range_km = round(usable / max(0.06, v.efficiency_kwh_per_km * 1.12), 1)
    db.commit()
    return {"rescued": True, "vehicle": _serialize_vehicle(v), "rescue_station": target}

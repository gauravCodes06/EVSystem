"""Delivery Orders & Smart Delivery Assignment endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import Delivery, Vehicle
from ml.utils.physics import road_distance_km
from schemas.fleet import DeliveryCreate
from services.optimizer import optimize_delivery_assignment

router = APIRouter(prefix="/api/deliveries", tags=["Deliveries"])


def _serialize_delivery(d: Delivery, vehicle_map: dict[int, Vehicle]) -> dict:
    veh = vehicle_map.get(d.assigned_vehicle_id) if d.assigned_vehicle_id else None
    return {
        "id": d.id,
        "code": d.code,
        "origin_hub": d.origin_hub,
        "destination_hub": d.destination_hub,
        "distance_km": d.distance_km,
        "payload_kg": d.payload_kg,
        "priority": d.priority,
        "deadline_minutes": d.deadline_minutes,
        "status": d.status,
        "assigned_vehicle_id": d.assigned_vehicle_id,
        "assigned_vehicle_code": veh.code if veh else None,
        "assigned_vehicle_model": veh.vehicle_model if veh else None,
        "predicted_energy_kwh": d.predicted_energy_kwh,
        "predicted_final_soc_pct": d.predicted_final_soc_pct,
        "predicted_eta_min": d.predicted_eta_min,
        "actual_energy_kwh": d.actual_energy_kwh,
        "decision_explanation": d.decision_explanation,
    }


@router.get("")
def list_deliveries(db: Session = Depends(get_db)):
    deliveries = db.query(Delivery).order_by(Delivery.id.desc()).all()
    vmap = {v.id: v for v in db.query(Vehicle).all()}
    return {"count": len(deliveries), "deliveries": [_serialize_delivery(d, vmap) for d in deliveries]}


@router.post("", status_code=201)
def create_delivery(payload: DeliveryCreate, db: Session = Depends(get_db)):
    next_num = (db.query(Delivery).count() or 0) + 401
    code = payload.code or f"ORD-NGP-{next_num}"
    if db.query(Delivery).filter(Delivery.code == code).first():
        code = f"{code}-{next_num}"

    dist = payload.distance_km or road_distance_km(payload.origin_hub, payload.destination_hub)
    order = Delivery(
        code=code,
        origin_hub=payload.origin_hub,
        destination_hub=payload.destination_hub,
        distance_km=dist,
        payload_kg=payload.payload_kg,
        priority=payload.priority,
        deadline_minutes=payload.deadline_minutes,
        status="pending",
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    optimization_result = None
    if payload.auto_assign:
        optimization_result = optimize_delivery_assignment(db, order, commit_assignment=True)
        db.refresh(order)

    vmap = {v.id: v for v in db.query(Vehicle).all()}
    return {
        "delivery": _serialize_delivery(order, vmap),
        "optimization": optimization_result,
    }


@router.delete("/{delivery_id}")
def delete_delivery(delivery_id: int, db: Session = Depends(get_db)):
    d = db.get(Delivery, delivery_id)
    if d is None:
        raise HTTPException(status_code=404, detail="Delivery not found")
    db.delete(d)
    db.commit()
    return {"deleted": True, "delivery_id": delivery_id}

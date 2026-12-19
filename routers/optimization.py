"""Hybrid Optimization Engine endpoints (Dispatch Assignment & Emergency Rescue)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import Delivery, SimulationState, Vehicle
from ml.utils.physics import road_distance_km
from schemas.fleet import DispatchOptimizeRequest
from services.optimizer import (
    evaluate_vehicle_candidate,
    get_rescue_alerts,
    optimize_delivery_assignment,
    optimize_pending_deliveries,
)

router = APIRouter(prefix="/api/optimization", tags=["Hybrid Optimizer"])


@router.post("/dispatch")
def api_optimize_dispatch(payload: DispatchOptimizeRequest, db: Session = Depends(get_db)):
    if payload.delivery_id is not None:
        order = db.get(Delivery, payload.delivery_id)
        if order is None:
            raise HTTPException(status_code=404, detail="Delivery ID not found")
        return optimize_delivery_assignment(
            db, order, traffic_override=payload.traffic_condition, commit_assignment=True
        )

    if not payload.origin_hub or not payload.destination_hub or payload.payload_kg is None:
        raise HTTPException(
            status_code=422,
            detail="Provide delivery_id or (origin_hub, destination_hub, payload_kg)",
        )

    dist = payload.distance_km or road_distance_km(payload.origin_hub, payload.destination_hub)
    sim_state = db.query(SimulationState).first() or SimulationState(id=1)
    vehicles = db.query(Vehicle).order_by(Vehicle.id).all()
    evals = [
        evaluate_vehicle_candidate(
            vehicle=v,
            origin_hub=payload.origin_hub,
            destination_hub=payload.destination_hub,
            distance_km=dist,
            payload_kg=payload.payload_kg,
            priority=payload.priority,
            deadline_minutes=payload.deadline_minutes,
            sim_state=sim_state,
            traffic_override=payload.traffic_condition,
        )
        for v in vehicles
    ]
    feasible = sorted([e for e in evals if e["feasible"]], key=lambda e: e["suitability_score"], reverse=True)
    return {
        "feasible": len(feasible) > 0,
        "selected_vehicle": feasible[0] if feasible else None,
        "explanation": (
            f"Dry-run preview: {feasible[0]['vehicle_code']} scores {feasible[0]['suitability_score']}/100."
            if feasible
            else "No idle EV satisfies payload, 20% reserve SoC, and deadline constraints."
        ),
        "candidates": sorted(evals, key=lambda e: (not e["feasible"], -e["suitability_score"])),
    }


@router.post("/optimize-pending")
def api_optimize_pending(db: Session = Depends(get_db)):
    results = optimize_pending_deliveries(db)
    assigned_count = sum(1 for r in results if r["feasible"])
    return {"processed": len(results), "assigned": assigned_count, "results": results}


@router.get("/rescue-paths")
def api_rescue_paths(db: Session = Depends(get_db)):
    alerts = get_rescue_alerts(db)
    return {"critical_count": len(alerts), "rescue_paths": alerts}

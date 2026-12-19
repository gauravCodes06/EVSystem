"""Nagpur Simulation, Disruptions & Road Feedback endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import RoadFeedback
from database.seed import seed_sample_data
from schemas.fleet import DisruptionRequest, RoadFeedbackCreate
from services.simulator import advance_simulation_tick, trigger_disruption

router = APIRouter(prefix="/api/simulation", tags=["Nagpur Simulation"])


@router.post("/tick")
def api_sim_tick(hours: int = Query(1, ge=1, le=12), db: Session = Depends(get_db)):
    return advance_simulation_tick(db, hours=hours)


@router.post("/disruption")
def api_sim_disruption(payload: DisruptionRequest, db: Session = Depends(get_db)):
    return trigger_disruption(
        db, kind=payload.kind, station_code=payload.station_code, vehicle_code=payload.vehicle_code
    )


@router.post("/reset")
def api_sim_reset(db: Session = Depends(get_db)):
    seed_sample_data(db, force=True)
    return {"reset": True, "message": "Nagpur 10-EV scenario reset to deterministic baseline."}


@router.get("/feedback")
def api_get_feedback(db: Session = Depends(get_db)):
    rows = db.query(RoadFeedback).order_by(RoadFeedback.id.desc()).all()
    return {
        "count": len(rows),
        "reports": [
            {
                "id": r.id,
                "hub": r.hub,
                "place": r.location_name,
                "lat": r.lat,
                "lng": r.lng,
                "condition": r.condition,
                "note": r.note,
            }
            for r in rows
        ],
    }


@router.post("/feedback", status_code=201)
def api_add_feedback(payload: RoadFeedbackCreate, db: Session = Depends(get_db)):
    r = RoadFeedback(
        hub=payload.hub,
        location_name=payload.location_name,
        lat=payload.lat,
        lng=payload.lng,
        condition=payload.condition,
        note=payload.note,
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return {
        "id": r.id,
        "hub": r.hub,
        "place": r.location_name,
        "lat": r.lat,
        "lng": r.lng,
        "condition": r.condition,
        "note": r.note,
    }

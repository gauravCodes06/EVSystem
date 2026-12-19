"""Fleet Maintenance Tickets API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import MaintenanceTicket, Vehicle
from schemas.fleet import MaintenanceCreate

router = APIRouter(prefix="/api/maintenance", tags=["Maintenance"])


@router.get("")
def list_tickets(db: Session = Depends(get_db)):
    tickets = db.query(MaintenanceTicket).order_by(MaintenanceTicket.id.desc()).all()
    vmap = {v.id: v for v in db.query(Vehicle).all()}
    return {
        "count": len(tickets),
        "tickets": [
            {
                "id": t.id,
                "vehicle_code": vmap[t.vehicle_id].code if t.vehicle_id in vmap else "?",
                "vehicle_model": vmap[t.vehicle_id].vehicle_model if t.vehicle_id in vmap else "EV",
                "issue": t.issue,
                "severity": t.severity,
                "due_date": t.due_date,
                "status": t.status,
            }
            for t in tickets
        ],
    }


@router.post("", status_code=201)
def create_ticket(payload: MaintenanceCreate, db: Session = Depends(get_db)):
    v = db.query(Vehicle).filter(Vehicle.code == payload.vehicle_code).first()
    if v is None:
        raise HTTPException(status_code=404, detail=f"Vehicle '{payload.vehicle_code}' not found")
    ticket = MaintenanceTicket(
        vehicle_id=v.id,
        issue=payload.issue,
        severity=payload.severity,
        due_date=payload.due_date,
        status="open",
    )
    if payload.severity in ("high", "critical"):
        v.status = "maintenance"
        v.assigned_route = f"Held in maintenance: {payload.issue[:48]}"
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    return {"id": ticket.id, "vehicle_code": v.code, "status": ticket.status}


@router.patch("/{ticket_id}/resolve")
def resolve_ticket(ticket_id: int, db: Session = Depends(get_db)):
    ticket = db.get(MaintenanceTicket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=404, detail="Maintenance ticket not found")
    ticket.status = "resolved"
    v = db.get(Vehicle, ticket.vehicle_id)
    if v and v.status == "maintenance":
        v.status = "idle"
        v.assigned_route = f"Standby at {v.hub}"
    db.commit()
    return {"resolved": True, "ticket_id": ticket_id}

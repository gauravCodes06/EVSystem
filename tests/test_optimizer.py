"""Unit & constraint tests for the Hybrid ML + Constrained Optimizer."""

from __future__ import annotations

from database.models import ChargingSession, Delivery, SimulationState, Vehicle
from services.optimizer import evaluate_vehicle_candidate, optimize_charging_schedule, optimize_delivery_assignment


def test_hard_constraints_reject_overweight_and_low_reserve(test_db_session):
    db, _ = test_db_session
    sim = db.query(SimulationState).first()
    ace = db.query(Vehicle).filter(Vehicle.code == "EV-NGP-05").first()  # 600 kg max, idle
    rescue_ev = db.query(Vehicle).filter(Vehicle.code == "EV-NGP-07").first()  # 17.5% SoC

    # Overweight payload must fail Tata Ace EV (max 600 kg)
    overweight = evaluate_vehicle_candidate(
        vehicle=ace,
        origin_hub="Wardha Road",
        destination_hub="MIHAN",
        distance_km=12.0,
        payload_kg=1200.0,
        priority="normal",
        deadline_minutes=90.0,
        sim_state=sim,
    )
    assert not overweight["feasible"]
    assert any("exceeds max capacity" in r for r in overweight["rejection_reasons"])

    # Vehicle below 20% SoC & rescue-needed must be rejected cleanly
    low_res = evaluate_vehicle_candidate(
        vehicle=rescue_ev,
        origin_hub="Dharampeth",
        destination_hub="Sitabuldi",
        distance_km=5.0,
        payload_kg=200.0,
        priority="normal",
        deadline_minutes=60.0,
        sim_state=sim,
    )
    assert not low_res["feasible"]
    assert any("20%" in r for r in low_res["rejection_reasons"])


def test_infeasible_order_reports_explicit_reasons(test_db_session):
    db, _ = test_db_session
    impossible = Delivery(
        code="ORD-TEST-FAIL",
        origin_hub="MIHAN",
        destination_hub="Mankapur",
        distance_km=19.2,
        payload_kg=3200.0,  # Only EV-NGP-01 (idle) & EV-NGP-10 (maintenance) fit, and 10 min deadline fails
        priority="critical",
        deadline_minutes=10.0,
        status="pending",
    )
    db.add(impossible)
    db.commit()

    res = optimize_delivery_assignment(db, impossible, commit_assignment=True)
    assert not res["feasible"]
    assert res["selected_vehicle"] is None
    assert impossible.status == "infeasible"
    assert "No feasible EV" in res["explanation"]


def test_charging_scheduler_produces_solar_aligned_sessions(test_db_session):
    db, _ = test_db_session
    plan = optimize_charging_schedule(db)
    assert len(plan["hourly_forecast_12h"]) == 12
    assert len(plan["scheduled_sessions"]) >= 1
    assert "IST" in plan["recommended_window_hour"]
    count_after_first = db.query(ChargingSession).count()
    optimize_charging_schedule(db)
    assert db.query(ChargingSession).count() == count_after_first

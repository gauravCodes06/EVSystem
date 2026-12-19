"""End-to-end FastAPI API, ML inference, Optimizer, and Simulation integration tests."""

from __future__ import annotations


def test_health_and_ml_status(client):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["loaded_models"] == 5

    status_res = client.get("/api/ml/model-status")
    assert status_res.status_code == 200
    assert status_res.json()["service_status"] == "healthy"

    metrics_res = client.get("/api/ml/model-metrics")
    assert metrics_res.status_code == 200
    assert "energy_consumption" in metrics_res.json()["models"]


def test_ml_endpoints_and_input_validation(client):
    e_res = client.post(
        "/api/ml/predict-energy",
        json={
            "distance_km": 16.4,
            "vehicle_model": "Tata Ace EV",
            "battery_capacity_kwh": 21.3,
            "current_soc_pct": 82.0,
            "payload_kg": 400.0,
            "max_payload_kg": 600.0,
            "avg_speed_kmph": 34.0,
            "traffic_condition": "moderate",
            "road_gradient_pct": 0.5,
            "temperature_c": 38.0,
            "vehicle_efficiency_kwh_per_km": 0.165,
        },
    )
    assert e_res.status_code == 200
    assert e_res.json()["source"] == "ml_model"
    assert e_res.json()["predicted_energy_kwh"] > 0.5

    # Invalid negative distance should return 422
    bad = client.post(
        "/api/ml/predict-energy",
        json={
            "distance_km": -5.0,
            "vehicle_model": "Tata Ace EV",
            "battery_capacity_kwh": 21.3,
            "current_soc_pct": 82.0,
            "payload_kg": 400.0,
            "max_payload_kg": 600.0,
            "avg_speed_kmph": 34.0,
        },
    )
    assert bad.status_code == 422

    bh_res = client.post(
        "/api/ml/battery-risk",
        json={
            "soh_pct": 83.0,
            "deep_discharge_freq": 0.28,
            "fast_charging_freq": 0.50,
            "avg_temp_c": 39.5,
            "charging_cycles": 1150,
            "battery_age_months": 38,
        },
    )
    assert bh_res.status_code == 200
    assert bh_res.json()["risk_category"] in ("low", "moderate", "high")
    assert "not a laboratory" in bh_res.json()["disclaimer"].lower()

    soc_res = client.post(
        "/api/ml/predict-soc",
        json={
            "initial_soc_pct": 78.0,
            "battery_capacity_kwh": 21.3,
            "distance_km": 15.0,
            "predicted_energy_kwh": 3.4,
            "vehicle_efficiency_kwh_per_km": 0.165,
            "payload_kg": 400.0,
            "traffic_multiplier": 1.14,
            "charging_energy_kwh": 0.0,
        },
    )
    assert soc_res.status_code == 200
    assert 0.0 <= soc_res.json()["predicted_final_soc_pct"] <= 78.0

    eta_res = client.post(
        "/api/ml/predict-eta",
        json={
            "distance_km": 14.2,
            "avg_speed_kmph": 32.0,
            "traffic_condition": "heavy",
            "delivery_priority": "express",
            "vehicle_model": "Tata Ace EV",
            "hour_of_day": 10,
            "stop_duration_min": 8.0,
        },
    )
    assert eta_res.status_code == 200
    assert eta_res.json()["predicted_eta_min"] > 5.0

    chg_res = client.post(
        "/api/ml/forecast-charging",
        json={
            "hour_of_day": 13,
            "day_of_week": 2,
            "avg_fleet_soc_pct": 64.0,
            "fleet_utilization_pct": 55.0,
            "upcoming_deliveries_count": 7,
            "prev_hour_demand_kw": 48.0,
            "rolling_3h_demand_kw": 46.5,
            "solar_generation_kw": 165.0,
            "electricity_tariff_inr_per_kwh": 5.40,
        },
    )
    assert chg_res.status_code == 200
    assert chg_res.json()["simulated_training_disclosure"] is True


def test_charging_fault_and_maintenance_resolution(client):
    # Trigger charger fault on CHG-WARD -> scheduling manually on faulted station must return 409 conflict
    dis = client.post("/api/simulation/disruption", json={"kind": "charger_fault", "station_code": "CHG-WARD"})
    assert dis.status_code == 200
    fail_sess = client.post(
        "/api/charging/sessions",
        json={"vehicle_code": "EV-NGP-05", "station_code": "CHG-WARD", "target_soc_pct": 88.0, "start_hour": 13},
    )
    assert fail_sess.status_code == 409

    # Restore nominal & schedule succeeds
    client.post("/api/simulation/disruption", json={"kind": "restore_nominal"})
    ok_sess = client.post(
        "/api/charging/sessions",
        json={"vehicle_code": "EV-NGP-05", "station_code": "CHG-WARD", "target_soc_pct": 88.0, "start_hour": 13},
    )
    assert ok_sess.status_code == 201
    sid = ok_sess.json()["session_id"]

    # Complete session updates EV SoC and releases port
    comp = client.patch(f"/api/charging/sessions/{sid}/complete")
    assert comp.status_code == 200
    assert comp.json()["completed"] is True
    assert comp.json()["new_soc_pct"] >= 88.0

    # Station fault toggle switches online <-> fault
    t1 = client.patch("/api/charging/stations/CHG-MANK/toggle")
    assert t1.status_code == 200
    assert t1.json()["status"] == "fault"
    t2 = client.patch("/api/charging/stations/CHG-MANK/toggle")
    assert t2.status_code == 200
    assert t2.json()["status"] == "online"

    # Dry-run dispatch preview + road feedback persistence
    preview = client.post(
        "/api/optimization/dispatch",
        json={"origin_hub": "MIHAN", "destination_hub": "Sitabuldi", "payload_kg": 400.0, "priority": "normal", "deadline_minutes": 65.0},
    )
    assert preview.status_code == 200
    assert "candidates" in preview.json()

    fb = client.post(
        "/api/simulation/feedback",
        json={"hub": "Sitabuldi", "location_name": "Zero Mile", "lat": 21.1458, "lng": 79.0806, "condition": "Construction", "note": "Single lane open"},
    )
    assert fb.status_code == 201
    fb_list = client.get("/api/simulation/feedback")
    assert fb_list.status_code == 200
    assert any(r["place"] == "Zero Mile" for r in fb_list.json()["reports"])

    # Maintenance create + resolve frees vehicle back to idle
    mt = client.post(
        "/api/maintenance",
        json={"vehicle_code": "EV-NGP-01", "issue": "Coolant pump inspection", "severity": "high", "due_date": "Today"},
    )
    assert mt.status_code == 201
    tid = mt.json()["id"]
    resolved = client.patch(f"/api/maintenance/{tid}/resolve")
    assert resolved.status_code == 200
    assert resolved.json()["resolved"] is True


def test_full_delivery_lifecycle_simulation_and_reports(client):
    # 1. Create EV
    veh_create = client.post(
        "/api/vehicles",
        json={
            "code": "EV-NGP-99",
            "name": "Test Cargo Unit",
            "vehicle_model": "Switch IeV4",
            "hub": "MIHAN",
            "soc_pct": 92.0,
            "soh_pct": 96.0,
        },
    )
    assert veh_create.status_code == 201
    assert veh_create.json()["predicted_range_km"] > 20.0

    # 2. Create Nagpur order & trigger Hybrid ML Optimizer assignment
    del_create = client.post(
        "/api/deliveries",
        json={
            "origin_hub": "MIHAN",
            "destination_hub": "Wardha Road",
            "payload_kg": 800.0,
            "priority": "express",
            "deadline_minutes": 65.0,
            "auto_assign": True,
        },
    )
    assert del_create.status_code == 201
    d_body = del_create.json()
    assert d_body["optimization"]["feasible"] is True
    assert d_body["delivery"]["assigned_vehicle_code"] is not None

    # 3. Advance Nagpur simulation by 1 hour -> should deliver active shipments
    tick = client.post("/api/simulation/tick?hours=1")
    assert tick.status_code == 200
    assert len(tick.json()["events"]) >= 1

    # 4. Trigger low-battery disruption and execute emergency rescue
    dis = client.post("/api/simulation/disruption", json={"kind": "low_battery_emergency"})
    assert dis.status_code == 200
    rescues = client.get("/api/optimization/rescue-paths").json()
    assert rescues["critical_count"] >= 1
    rescue_code = rescues["rescue_paths"][0]["vehicle_code"]
    rescued = client.post(f"/api/vehicles/{rescue_code}/rescue")
    assert rescued.status_code == 200
    assert rescued.json()["rescued"] is True

    # 5. Summary & all 5 reports populated cleanly
    summary = client.get("/api/analytics/summary")
    assert summary.status_code == 200
    assert summary.json()["kpis"]["total_vehicles"] == 11

    reports = client.get("/api/analytics/reports")
    assert reports.status_code == 200
    r_json = reports.json()
    for key in ("daily_fleet", "ml_predictions", "optimization", "battery_health", "charging_schedule"):
        assert len(r_json[key]) >= 1

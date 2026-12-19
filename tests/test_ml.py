"""Automated verification of ML datasets, preprocessing, trained models, and inference guardrails."""

from __future__ import annotations

import pandas as pd

from ml.inference.predictor import VoltRoutePredictor
from ml.utils.io_utils import EVALUATION_DIR, MODELS_DIR, SPLITS_DIR, read_json


def test_chronological_splits_have_no_leakage():
    tr = pd.read_csv(SPLITS_DIR / "charging_train.csv")
    va = pd.read_csv(SPLITS_DIR / "charging_val.csv")
    te = pd.read_csv(SPLITS_DIR / "charging_test.csv")

    assert len(tr) == 1512 and len(va) == 324 and len(te) == 324
    assert tr["timestamp"].max() < va["timestamp"].min()
    assert va["timestamp"].max() < te["timestamp"].min()

    etr = pd.read_csv(SPLITS_DIR / "energy_eta_train.csv")
    ete = pd.read_csv(SPLITS_DIR / "energy_eta_test.csv")
    assert set(etr["trip_id"]).isdisjoint(set(ete["trip_id"]))


def test_all_models_load_and_metrics_exist():
    pred = VoltRoutePredictor()
    status = pred.get_status()
    assert status["service_status"] == "healthy"
    assert all(m["available"] for m in status["models"])

    expected_artifacts = [
        "energy_consumption_model.joblib",
        "soc_prediction_model.joblib",
        "delivery_eta_model.joblib",
        "charging_demand_model.joblib",
        "battery_health_regressor.joblib",
        "battery_health_classifier.joblib",
    ]
    for fname in expected_artifacts:
        assert (MODELS_DIR / fname).exists()

    metrics = read_json(EVALUATION_DIR / "metrics.json")
    for key in ("energy_consumption", "soc_prediction", "delivery_eta", "charging_demand", "battery_health"):
        assert key in metrics["models"]
        assert "test_metrics" in metrics["models"][key]


def test_soc_physical_clamps_and_missing_feature_resilience():
    pred = VoltRoutePredictor()

    # Extreme discharge should clamp strictly >= 0.0 and below 100.0
    soc_low = pred.predict_soc(
        initial_soc_pct=12.0,
        battery_capacity_kwh=7.37,
        distance_km=45.0,
        predicted_energy_kwh=9.0,
        vehicle_efficiency_kwh_per_km=0.088,
        payload_kg=450.0,
        traffic_multiplier=1.54,
        charging_energy_kwh=0.0,
    )
    assert 0.0 <= soc_low["predicted_final_soc_pct"] <= 12.0

    # Zero charging must never yield higher SoC than initial SoC
    soc_no_chg = pred.predict_soc(
        initial_soc_pct=75.0,
        battery_capacity_kwh=21.3,
        distance_km=2.0,
        predicted_energy_kwh=0.4,
        vehicle_efficiency_kwh_per_km=0.165,
        payload_kg=100.0,
        traffic_multiplier=1.0,
        charging_energy_kwh=0.0,
    )
    assert 0.0 <= soc_no_chg["predicted_final_soc_pct"] <= 75.0

    # Energy pipeline handles missing optional telemetry (NaN gradient/temp via pandas/sklearn imputer)
    model = pred.models["energy_consumption"]
    df = pd.DataFrame(
        [
            {
                "distance_km": 15.0,
                "vehicle_model": "Tata Ace EV",
                "battery_capacity_kwh": 21.3,
                "current_soc_pct": 80.0,
                "payload_kg": 350.0,
                "max_payload_kg": 600.0,
                "avg_speed_kmph": 32.0,
                "traffic_condition": "moderate",
                "road_gradient_pct": float("nan"),
                "temperature_c": float("nan"),
                "vehicle_efficiency_kwh_per_km": 0.165,
            }
        ]
    )
    out = float(model.predict(df)[0])
    assert 0.5 < out < 20.0

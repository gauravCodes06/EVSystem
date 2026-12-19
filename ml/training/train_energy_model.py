"""Train and evaluate Model 1: EV Energy Consumption Prediction (kWh)."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor, HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ml.datasets.generate_datasets import generate_all
from ml.training.common import train_and_select_regressor
from ml.utils.io_utils import SPLITS_DIR
from ml.utils.physics import RANDOM_SEED, physics_energy_kwh

INPUT_COLS = [
    "distance_km",
    "vehicle_model",
    "battery_capacity_kwh",
    "current_soc_pct",
    "payload_kg",
    "max_payload_kg",
    "avg_speed_kmph",
    "traffic_condition",
    "road_gradient_pct",
    "temperature_c",
    "vehicle_efficiency_kwh_per_km",
]
TARGET_COL = "energy_consumed_kwh"


def _physics_baseline(df: pd.DataFrame) -> np.ndarray:
    preds = []
    for row in df.itertuples(index=False):
        grad = 0.0 if pd.isna(row.road_gradient_pct) else float(row.road_gradient_pct)
        temp = 31.0 if pd.isna(row.temperature_c) else float(row.temperature_c)
        preds.append(
            physics_energy_kwh(
                distance_km=float(row.distance_km),
                vehicle_efficiency_kwh_per_km=float(row.vehicle_efficiency_kwh_per_km),
                payload_kg=float(row.payload_kg),
                max_payload_kg=float(row.max_payload_kg),
                avg_speed_kmph=float(row.avg_speed_kmph),
                traffic_condition=str(row.traffic_condition),
                road_gradient_pct=grad,
                temperature_c=temp,
                current_soc_pct=float(row.current_soc_pct),
            )
        )
    return np.asarray(preds, dtype=float)


def main():
    if not (SPLITS_DIR / "energy_eta_train.csv").exists():
        generate_all()
    train_df = pd.read_csv(SPLITS_DIR / "energy_eta_train.csv")
    val_df = pd.read_csv(SPLITS_DIR / "energy_eta_val.csv")
    test_df = pd.read_csv(SPLITS_DIR / "energy_eta_test.csv")

    candidates = [
        ("Ridge Baseline", Ridge(alpha=1.0)),
        ("RandomForestRegressor", RandomForestRegressor(n_estimators=120, max_depth=12, min_samples_leaf=2, random_state=RANDOM_SEED, n_jobs=-1)),
        ("GradientBoostingRegressor", GradientBoostingRegressor(n_estimators=180, learning_rate=0.06, max_depth=4, random_state=RANDOM_SEED)),
        ("HistGradientBoostingRegressor", HistGradientBoostingRegressor(max_iter=220, learning_rate=0.06, max_depth=6, l2_regularization=0.1, random_state=RANDOM_SEED)),
    ]

    report = train_and_select_regressor(
        model_key="energy_consumption",
        display_name="EV Energy Consumption Predictor",
        task_name="energy",
        target_col=TARGET_COL,
        input_cols=INPUT_COLS,
        train_df=train_df,
        val_df=val_df,
        test_df=test_df,
        candidates=candidates,
        artifact_filename="energy_consumption_model.joblib",
        clip_bounds=(0.05, 160.0),
        physics_baseline_fn=_physics_baseline,
        notes="Predicts route energy (kWh) capturing Nagpur summer HVAC draw and traffic congestion nonlinearity.",
    )
    print(f"[Energy Model] Best: {report['selected_algorithm']} | Test Metrics: {report['test_metrics']}")
    return report


if __name__ == "__main__":
    main()

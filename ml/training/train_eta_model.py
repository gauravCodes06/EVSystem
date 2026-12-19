"""Train and evaluate Model 3: Delivery ETA Prediction (minutes)."""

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
from ml.utils.physics import RANDOM_SEED, physics_eta_minutes

INPUT_COLS = [
    "distance_km",
    "avg_speed_kmph",
    "traffic_condition",
    "delivery_priority",
    "vehicle_model",
    "hour_of_day",
    "stop_duration_min",
]
TARGET_COL = "delivery_duration_min"


def _physics_baseline(df: pd.DataFrame) -> np.ndarray:
    preds = []
    for row in df.itertuples(index=False):
        preds.append(
            physics_eta_minutes(
                distance_km=float(row.distance_km),
                avg_speed_kmph=float(row.avg_speed_kmph),
                traffic_condition=str(row.traffic_condition),
                delivery_priority=str(row.delivery_priority),
                hour_of_day=int(row.hour_of_day),
                stop_duration_min=float(row.stop_duration_min),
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
        ("RandomForestRegressor", RandomForestRegressor(n_estimators=120, max_depth=12, random_state=RANDOM_SEED, n_jobs=-1)),
        ("GradientBoostingRegressor", GradientBoostingRegressor(n_estimators=160, learning_rate=0.06, max_depth=4, random_state=RANDOM_SEED)),
        ("HistGradientBoostingRegressor", HistGradientBoostingRegressor(max_iter=200, learning_rate=0.06, max_depth=6, random_state=RANDOM_SEED)),
    ]

    report = train_and_select_regressor(
        model_key="delivery_eta",
        display_name="Delivery ETA Predictor",
        task_name="eta",
        target_col=TARGET_COL,
        input_cols=INPUT_COLS,
        train_df=train_df,
        val_df=val_df,
        test_df=test_df,
        candidates=candidates,
        artifact_filename="delivery_eta_model.joblib",
        clip_bounds=(3.0, 420.0),
        physics_baseline_fn=_physics_baseline,
        notes="Predicts travel + dwell ETA in minutes for deadline feasibility checks across Nagpur corridors.",
    )
    print(f"[ETA Model] Best: {report['selected_algorithm']} | Test Metrics: {report['test_metrics']}")
    return report


if __name__ == "__main__":
    main()

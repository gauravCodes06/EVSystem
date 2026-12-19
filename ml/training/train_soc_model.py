"""Train and evaluate Model 2: Battery State of Charge (SoC %) Prediction."""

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
from ml.utils.physics import RANDOM_SEED, physics_final_soc_pct

INPUT_COLS = [
    "initial_soc_pct",
    "battery_capacity_kwh",
    "distance_km",
    "predicted_energy_kwh",
    "vehicle_efficiency_kwh_per_km",
    "payload_kg",
    "traffic_multiplier",
    "charging_energy_kwh",
]
TARGET_COL = "final_soc_pct"


def _physics_baseline(df: pd.DataFrame) -> np.ndarray:
    med_pred_kwh = float(df["predicted_energy_kwh"].median()) if df["predicted_energy_kwh"].notna().any() else 2.5
    preds = []
    for row in df.itertuples(index=False):
        pkwh = med_pred_kwh if pd.isna(row.predicted_energy_kwh) else float(row.predicted_energy_kwh)
        preds.append(
            physics_final_soc_pct(
                initial_soc_pct=float(row.initial_soc_pct),
                battery_capacity_kwh=float(row.battery_capacity_kwh),
                energy_consumed_kwh=pkwh,
                charging_energy_kwh=float(row.charging_energy_kwh),
                charging_efficiency=0.92,
            )
        )
    return np.asarray(preds, dtype=float)


def main():
    if not (SPLITS_DIR / "soc_train.csv").exists():
        generate_all()
    train_df = pd.read_csv(SPLITS_DIR / "soc_train.csv")
    val_df = pd.read_csv(SPLITS_DIR / "soc_val.csv")
    test_df = pd.read_csv(SPLITS_DIR / "soc_test.csv")

    candidates = [
        ("Ridge Baseline", Ridge(alpha=1.0)),
        ("RandomForestRegressor", RandomForestRegressor(n_estimators=120, max_depth=12, random_state=RANDOM_SEED, n_jobs=-1)),
        ("GradientBoostingRegressor", GradientBoostingRegressor(n_estimators=160, learning_rate=0.06, max_depth=4, random_state=RANDOM_SEED)),
        ("HistGradientBoostingRegressor", HistGradientBoostingRegressor(max_iter=200, learning_rate=0.06, max_depth=6, random_state=RANDOM_SEED)),
    ]

    report = train_and_select_regressor(
        model_key="soc_prediction",
        display_name="Battery State of Charge (SoC) Predictor",
        task_name="soc",
        target_col=TARGET_COL,
        input_cols=INPUT_COLS,
        train_df=train_df,
        val_df=val_df,
        test_df=test_df,
        candidates=candidates,
        artifact_filename="soc_prediction_model.joblib",
        clip_bounds=(0.0, 100.0),
        physics_baseline_fn=_physics_baseline,
        notes="Hard-clamped to [0, 100]% at inference; safety rules prevent overriding the 20% operational reserve.",
    )
    print(f"[SoC Model] Best: {report['selected_algorithm']} | Test Metrics: {report['test_metrics']} | Physics Baseline: {report['physics_baseline_test_metrics']}")
    return report


if __name__ == "__main__":
    main()

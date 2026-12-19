"""Train and evaluate Model 4: Chronological Charging Demand Forecasting (kW)."""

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
from ml.utils.physics import RANDOM_SEED, physics_charging_load_kw

INPUT_COLS = [
    "hour_of_day",
    "day_of_week",
    "avg_fleet_soc_pct",
    "fleet_utilization_pct",
    "upcoming_deliveries_count",
    "prev_hour_demand_kw",
    "rolling_3h_demand_kw",
    "solar_generation_kw",
    "electricity_tariff_inr_per_kwh",
]
TARGET_COL = "charging_load_kw"


def _physics_baseline(df: pd.DataFrame) -> np.ndarray:
    med_solar = float(df["solar_generation_kw"].median()) if df["solar_generation_kw"].notna().any() else 60.0
    preds = []
    for row in df.itertuples(index=False):
        sol = med_solar if pd.isna(row.solar_generation_kw) else float(row.solar_generation_kw)
        preds.append(
            physics_charging_load_kw(
                hour_of_day=int(row.hour_of_day),
                day_of_week=int(row.day_of_week),
                avg_fleet_soc_pct=float(row.avg_fleet_soc_pct),
                fleet_utilization_pct=float(row.fleet_utilization_pct),
                upcoming_deliveries_count=int(row.upcoming_deliveries_count),
                prev_hour_demand_kw=float(row.prev_hour_demand_kw),
                solar_generation_kw=sol,
                electricity_tariff_inr_per_kwh=float(row.electricity_tariff_inr_per_kwh),
            )
        )
    return np.asarray(preds, dtype=float)


def main():
    if not (SPLITS_DIR / "charging_train.csv").exists():
        generate_all()
    train_df = pd.read_csv(SPLITS_DIR / "charging_train.csv")
    val_df = pd.read_csv(SPLITS_DIR / "charging_val.csv")
    test_df = pd.read_csv(SPLITS_DIR / "charging_test.csv")

    candidates = [
        ("Ridge AR-Lag Baseline", Ridge(alpha=2.0)),
        ("RandomForestRegressor", RandomForestRegressor(n_estimators=120, max_depth=12, random_state=RANDOM_SEED, n_jobs=-1)),
        ("GradientBoostingRegressor", GradientBoostingRegressor(n_estimators=180, learning_rate=0.05, max_depth=4, random_state=RANDOM_SEED)),
        ("HistGradientBoostingRegressor", HistGradientBoostingRegressor(max_iter=220, learning_rate=0.05, max_depth=6, random_state=RANDOM_SEED)),
    ]

    report = train_and_select_regressor(
        model_key="charging_demand",
        display_name="Depot Charging Demand Forecaster",
        task_name="charging",
        target_col=TARGET_COL,
        input_cols=INPUT_COLS,
        train_df=train_df,
        val_df=val_df,
        test_df=test_df,
        candidates=candidates,
        artifact_filename="charging_demand_model.joblib",
        clip_bounds=(2.0, 320.0),
        physics_baseline_fn=_physics_baseline,
        notes="DISCLOSURE: Trained on strictly chronologically split simulated Nagpur 90-day hourly depot demand telemetry.",
    )
    print(f"[Charging Demand Model] Best: {report['selected_algorithm']} | Test Metrics: {report['test_metrics']}")
    return report


if __name__ == "__main__":
    main()

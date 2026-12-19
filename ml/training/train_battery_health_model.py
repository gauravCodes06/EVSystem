"""Train and evaluate Model 5: Battery Health / Degradation Risk (Regression + Classification)."""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd
from sklearn.ensemble import (
    GradientBoostingClassifier,
    GradientBoostingRegressor,
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.linear_model import LogisticRegression, Ridge

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ml.datasets.generate_datasets import generate_all
from ml.training.common import train_and_select_classifier, train_and_select_regressor
from ml.utils.io_utils import EVALUATION_DIR, SPLITS_DIR, update_combined_metrics, write_json
from ml.utils.physics import RANDOM_SEED

INPUT_COLS = [
    "soh_pct",
    "deep_discharge_freq",
    "fast_charging_freq",
    "avg_temp_c",
    "charging_cycles",
    "battery_age_months",
]


def main():
    if not (SPLITS_DIR / "battery_health_train.csv").exists():
        generate_all()
    train_df = pd.read_csv(SPLITS_DIR / "battery_health_train.csv")
    val_df = pd.read_csv(SPLITS_DIR / "battery_health_val.csv")
    test_df = pd.read_csv(SPLITS_DIR / "battery_health_test.csv")

    reg_candidates = [
        ("Ridge Baseline", Ridge(alpha=1.0)),
        ("RandomForestRegressor", RandomForestRegressor(n_estimators=120, max_depth=12, random_state=RANDOM_SEED, n_jobs=-1)),
        ("GradientBoostingRegressor", GradientBoostingRegressor(n_estimators=160, learning_rate=0.05, max_depth=4, random_state=RANDOM_SEED)),
        ("HistGradientBoostingRegressor", HistGradientBoostingRegressor(max_iter=200, learning_rate=0.05, max_depth=6, random_state=RANDOM_SEED)),
    ]
    reg_report = train_and_select_regressor(
        model_key="battery_health_score",
        display_name="Battery Degradation Risk Score Estimator",
        task_name="battery_health",
        target_col="degradation_risk_score",
        input_cols=INPUT_COLS,
        train_df=train_df,
        val_df=val_df,
        test_df=test_df,
        candidates=reg_candidates,
        artifact_filename="battery_health_regressor.joblib",
        clip_bounds=(0.01, 0.99),
        notes="Estimates operational stress risk index [0-1], NOT clinical cell RUL diagnostics.",
    )

    cls_candidates = [
        ("LogisticRegression Baseline", LogisticRegression(max_iter=500, random_state=RANDOM_SEED)),
        ("RandomForestClassifier", RandomForestClassifier(n_estimators=120, max_depth=12, random_state=RANDOM_SEED, n_jobs=-1)),
        ("GradientBoostingClassifier", GradientBoostingClassifier(n_estimators=140, learning_rate=0.06, max_depth=4, random_state=RANDOM_SEED)),
        ("HistGradientBoostingClassifier", HistGradientBoostingClassifier(max_iter=180, learning_rate=0.06, max_depth=6, random_state=RANDOM_SEED)),
    ]
    cls_report = train_and_select_classifier(
        model_key="battery_health_tier",
        display_name="Battery Degradation Risk Category Classifier",
        task_name="battery_health",
        target_col="risk_category",
        input_cols=INPUT_COLS,
        class_labels=["low", "moderate", "high"],
        train_df=train_df,
        val_df=val_df,
        test_df=test_df,
        candidates=cls_candidates,
        artifact_filename="battery_health_classifier.joblib",
        notes="Operational risk tier classifier (low/moderate/high); distinguishes risk monitoring from lab diagnostics.",
    )

    combined_bh = {
        "model_key": "battery_health",
        "model_name": "Battery Degradation Risk Engine (Score + Category)",
        "task_type": "hybrid_regression_classification",
        "model_version": reg_report["model_version"],
        "trained_at": cls_report["trained_at"],
        "selected_algorithm": f"{reg_report['selected_algorithm']} + {cls_report['selected_algorithm']}",
        "sample_counts": reg_report["sample_counts"],
        "test_metrics": {
            **reg_report["test_metrics"],
            **cls_report["test_metrics"],
        },
        "confusion_matrix": cls_report["confusion_matrix"],
        "disclaimer": "Estimates operational battery stress risk only; does not replace physical cell EIS/capacity diagnostics or assert exact Remaining Useful Life.",
    }
    write_json(EVALUATION_DIR / "battery_health_combined_metrics.json", combined_bh)
    update_combined_metrics("battery_health", combined_bh)
    print(f"[Battery Health Score] Best: {reg_report['selected_algorithm']} | {reg_report['test_metrics']}")
    print(f"[Battery Health Tier] Best: {cls_report['selected_algorithm']} | {cls_report['test_metrics']}")
    return combined_bh


if __name__ == "__main__":
    main()

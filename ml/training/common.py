"""Shared model training, hyperparameter search, evaluation, and serialization helpers."""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    precision_score,
    r2_score,
    recall_score,
    root_mean_squared_error,
)
from sklearn.pipeline import Pipeline

from ml.preprocessing.pipelines import build_preprocessor
from ml.utils.io_utils import EVALUATION_DIR, MODEL_VERSION, MODELS_DIR, ensure_ml_dirs, update_combined_metrics, utc_now_iso, write_json


def regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, float]:
    return {
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 4),
        "rmse": round(float(root_mean_squared_error(y_true, y_pred)), 4),
        "r2": round(float(r2_score(y_true, y_pred)), 4),
    }


def train_and_select_regressor(
    model_key: str,
    display_name: str,
    task_name: str,
    target_col: str,
    input_cols: List[str],
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    candidates: List[Tuple[str, Any]],
    artifact_filename: str,
    clip_bounds: Optional[Tuple[float, float]] = None,
    physics_baseline_fn: Optional[Callable[[pd.DataFrame], np.ndarray]] = None,
    notes: str = "",
) -> Dict[str, Any]:
    """Fit candidate regressors on train, select best by val RMSE, evaluate on held-out test."""
    ensure_ml_dirs()
    X_train, y_train = train_df[input_cols], train_df[target_col].to_numpy(dtype=float)
    X_val, y_val = val_df[input_cols], val_df[target_col].to_numpy(dtype=float)
    X_test, y_test = test_df[input_cols], test_df[target_col].to_numpy(dtype=float)

    best_name = ""
    best_pipe: Optional[Pipeline] = None
    best_val_rmse = float("inf")
    comparison: List[Dict[str, Any]] = []

    for algo_name, estimator in candidates:
        t0 = time.perf_counter()
        pipe = Pipeline(
            [
                ("preprocessor", build_preprocessor(task_name, scale_numeric=True)),
                ("regressor", estimator),
            ]
        )
        pipe.fit(X_train, y_train)
        fit_ms = round((time.perf_counter() - t0) * 1000.0, 1)

        val_pred = pipe.predict(X_val)
        test_pred = pipe.predict(X_test)
        if clip_bounds is not None:
            val_pred = np.clip(val_pred, clip_bounds[0], clip_bounds[1])
            test_pred = np.clip(test_pred, clip_bounds[0], clip_bounds[1])

        val_m = regression_metrics(y_val, val_pred)
        test_m = regression_metrics(y_test, test_pred)
        comparison.append(
            {
                "algorithm": algo_name,
                "fit_time_ms": fit_ms,
                "val": val_m,
                "test": test_m,
            }
        )
        if val_m["rmse"] < best_val_rmse:
            best_val_rmse = val_m["rmse"]
            best_name = algo_name
            best_pipe = pipe

    assert best_pipe is not None
    artifact_path = MODELS_DIR / artifact_filename
    joblib.dump(best_pipe, artifact_path, compress=3)

    best_entry = next(c for c in comparison if c["algorithm"] == best_name)
    physics_comparison = None
    if physics_baseline_fn is not None:
        phys_test_pred = physics_baseline_fn(test_df)
        if clip_bounds is not None:
            phys_test_pred = np.clip(phys_test_pred, clip_bounds[0], clip_bounds[1])
        physics_comparison = regression_metrics(y_test, phys_test_pred)

    report = {
        "model_key": model_key,
        "model_name": display_name,
        "task_type": "regression",
        "model_version": MODEL_VERSION,
        "trained_at": utc_now_iso(),
        "artifact_file": str(artifact_path.name),
        "selected_algorithm": best_name,
        "features": input_cols,
        "target": target_col,
        "sample_counts": {
            "train": int(len(train_df)),
            "val": int(len(val_df)),
            "test": int(len(test_df)),
        },
        "test_metrics": best_entry["test"],
        "val_metrics": best_entry["val"],
        "physics_baseline_test_metrics": physics_comparison,
        "candidate_comparison": comparison,
        "notes": notes,
    }
    write_json(EVALUATION_DIR / f"{model_key}_metrics.json", report)
    update_combined_metrics(model_key, report)
    return report


def train_and_select_classifier(
    model_key: str,
    display_name: str,
    task_name: str,
    target_col: str,
    input_cols: List[str],
    class_labels: List[str],
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    candidates: List[Tuple[str, Any]],
    artifact_filename: str,
    notes: str = "",
) -> Dict[str, Any]:
    """Fit candidate classifiers on train, select by val weighted F1, evaluate held-out test."""
    ensure_ml_dirs()
    X_train, y_train = train_df[input_cols], train_df[target_col].astype(str)
    X_val, y_val = val_df[input_cols], val_df[target_col].astype(str)
    X_test, y_test = test_df[input_cols], test_df[target_col].astype(str)

    best_name = ""
    best_pipe: Optional[Pipeline] = None
    best_f1 = -1.0
    comparison: List[Dict[str, Any]] = []

    for algo_name, estimator in candidates:
        t0 = time.perf_counter()
        pipe = Pipeline(
            [
                ("preprocessor", build_preprocessor(task_name, scale_numeric=True)),
                ("classifier", estimator),
            ]
        )
        pipe.fit(X_train, y_train)
        fit_ms = round((time.perf_counter() - t0) * 1000.0, 1)

        val_pred = pipe.predict(X_val)
        test_pred = pipe.predict(X_test)

        def _cls_metrics(yt, yp):
            return {
                "accuracy": round(float(accuracy_score(yt, yp)), 4),
                "precision_weighted": round(float(precision_score(yt, yp, average="weighted", zero_division=0)), 4),
                "recall_weighted": round(float(recall_score(yt, yp, average="weighted", zero_division=0)), 4),
                "f1_weighted": round(float(f1_score(yt, yp, average="weighted", zero_division=0)), 4),
            }

        val_m = _cls_metrics(y_val, val_pred)
        test_m = _cls_metrics(y_test, test_pred)
        cm = confusion_matrix(y_test, test_pred, labels=class_labels).tolist()
        comparison.append(
            {
                "algorithm": algo_name,
                "fit_time_ms": fit_ms,
                "val": val_m,
                "test": test_m,
                "confusion_matrix": {"labels": class_labels, "matrix": cm},
            }
        )
        if val_m["f1_weighted"] > best_f1:
            best_f1 = val_m["f1_weighted"]
            best_name = algo_name
            best_pipe = pipe

    assert best_pipe is not None
    artifact_path = MODELS_DIR / artifact_filename
    joblib.dump(best_pipe, artifact_path, compress=3)
    best_entry = next(c for c in comparison if c["algorithm"] == best_name)

    report = {
        "model_key": model_key,
        "model_name": display_name,
        "task_type": "classification",
        "model_version": MODEL_VERSION,
        "trained_at": utc_now_iso(),
        "artifact_file": str(artifact_path.name),
        "selected_algorithm": best_name,
        "features": input_cols,
        "target": target_col,
        "sample_counts": {
            "train": int(len(train_df)),
            "val": int(len(val_df)),
            "test": int(len(test_df)),
        },
        "test_metrics": best_entry["test"],
        "val_metrics": best_entry["val"],
        "confusion_matrix": best_entry["confusion_matrix"],
        "candidate_comparison": comparison,
        "notes": notes,
    }
    write_json(EVALUATION_DIR / f"{model_key}_metrics.json", report)
    update_combined_metrics(model_key, report)
    return report

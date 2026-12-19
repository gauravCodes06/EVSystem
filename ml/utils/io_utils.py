"""I/O helpers for saving/loading models, evaluation metrics, and path constants."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

ML_ROOT = Path(__file__).resolve().parents[1]
DATASETS_DIR = ML_ROOT / "datasets"
RAW_DIR = DATASETS_DIR / "raw"
CLEANED_DIR = DATASETS_DIR / "cleaned"
SPLITS_DIR = DATASETS_DIR / "splits"
MODELS_DIR = ML_ROOT / "models"
EVALUATION_DIR = ML_ROOT / "evaluation"

MODEL_VERSION = "1.0.0-nagpur"


def ensure_ml_dirs() -> None:
    """Create standard ML artifact directories if missing."""
    for d in (RAW_DIR, CLEANED_DIR, SPLITS_DIR, MODELS_DIR, EVALUATION_DIR):
        d.mkdir(parents=True, exist_ok=True)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def write_json(path: Path, payload: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2)


def read_json(path: Path) -> Dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def update_combined_metrics(model_key: str, model_report: Dict[str, Any]) -> Dict[str, Any]:
    """Merge single-model evaluation output into ml/evaluation/metrics.json."""
    combined_path = EVALUATION_DIR / "metrics.json"
    if combined_path.exists():
        combined = read_json(combined_path)
    else:
        combined = {"generated_at": utc_now_iso(), "model_version": MODEL_VERSION, "models": {}}
    combined["generated_at"] = utc_now_iso()
    combined["model_version"] = MODEL_VERSION
    combined["models"][model_key] = model_report
    write_json(combined_path, combined)
    return combined

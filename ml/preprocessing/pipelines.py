"""Shared data cleaning, feature engineering, splitting, and ColumnTransformer builders."""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


class DomainFeatureEngineer(BaseEstimator, TransformerMixin):
    """Add physically grounded engineered features inside sklearn Pipeline without data leakage."""

    def __init__(self, task: str = "energy"):
        self.task = task

    def fit(self, X: pd.DataFrame, y=None):  # noqa: D401
        return self

    def transform(self, X: pd.DataFrame) -> pd.DataFrame:
        df = X.copy()
        if self.task == "energy":
            max_p = np.maximum(1.0, df["max_payload_kg"].astype(float))
            dist = np.maximum(0.1, df["distance_km"].astype(float))
            eff = np.maximum(0.05, df["vehicle_efficiency_kwh_per_km"].astype(float))
            speed = np.maximum(5.0, df["avg_speed_kmph"].astype(float))
            temp = df["temperature_c"].fillna(31.0).astype(float)
            grad = df["road_gradient_pct"].fillna(0.0).astype(float)
            df["payload_ratio"] = np.clip(df["payload_kg"].astype(float) / max_p, 0.0, 1.35)
            df["baseline_physics_kwh"] = dist * eff * (1.0 + 0.18 * df["payload_ratio"])
            df["thermal_deviation_c"] = np.abs(temp - 24.0)
            df["aero_drag_term"] = np.maximum(0.0, speed - 42.0) ** 2
            df["positive_gradient_pct"] = np.maximum(0.0, grad)
        elif self.task == "soc":
            cap = np.maximum(1.0, df["battery_capacity_kwh"].astype(float))
            df["energy_delta_pct"] = (
                (df["charging_energy_kwh"].astype(float) * 0.92 - df["predicted_energy_kwh"].astype(float))
                / cap
            ) * 100.0
            df["high_soc_taper_zone"] = np.maximum(0.0, df["initial_soc_pct"].astype(float) - 80.0)
            df["load_distance_stress"] = (
                df["payload_kg"].astype(float) * df["distance_km"].astype(float) * df["traffic_multiplier"].astype(float)
            ) / 1000.0
        elif self.task == "eta":
            speed = np.maximum(5.0, df["avg_speed_kmph"].astype(float))
            df["raw_drive_min"] = (df["distance_km"].astype(float) / speed) * 60.0
            hour = df["hour_of_day"].astype(float)
            df["hour_sin"] = np.sin(2.0 * np.pi * hour / 24.0)
            df["hour_cos"] = np.cos(2.0 * np.pi * hour / 24.0)
            df["is_rush_hour"] = hour.isin([9, 10, 18, 19, 20]).astype(float)
        elif self.task == "charging":
            hour = df["hour_of_day"].astype(float)
            dow = df["day_of_week"].astype(float)
            df["hour_sin"] = np.sin(2.0 * np.pi * hour / 24.0)
            df["hour_cos"] = np.cos(2.0 * np.pi * hour / 24.0)
            df["is_weekend"] = (dow >= 5).astype(float)
            df["soc_deficit_pct"] = np.maximum(0.0, 90.0 - df["avg_fleet_soc_pct"].astype(float))
            df["tariff_solar_balance"] = df["solar_generation_kw"].astype(float) / np.maximum(
                1.0, df["electricity_tariff_inr_per_kwh"].astype(float)
            )
        elif self.task == "battery_health":
            df["soh_loss_pct"] = np.maximum(0.0, 100.0 - df["soh_pct"].astype(float))
            df["stress_interaction"] = (
                df["deep_discharge_freq"].astype(float) * df["fast_charging_freq"].astype(float)
            )
            df["thermal_stress_c"] = np.maximum(0.0, df["avg_temp_c"].fillna(33.0).astype(float) - 30.0)
            df["cycles_per_month"] = df["charging_cycles"].astype(float) / np.maximum(
                1.0, df["battery_age_months"].fillna(24.0).astype(float)
            )
        return df


def get_task_columns(task: str) -> Tuple[List[str], List[str]]:
    """Return numeric and categorical feature names after DomainFeatureEngineer."""
    if task == "energy":
        return (
            [
                "distance_km",
                "battery_capacity_kwh",
                "current_soc_pct",
                "payload_kg",
                "max_payload_kg",
                "avg_speed_kmph",
                "road_gradient_pct",
                "temperature_c",
                "vehicle_efficiency_kwh_per_km",
                "payload_ratio",
                "baseline_physics_kwh",
                "thermal_deviation_c",
                "aero_drag_term",
                "positive_gradient_pct",
            ],
            ["vehicle_model", "traffic_condition"],
        )
    if task == "soc":
        return (
            [
                "initial_soc_pct",
                "battery_capacity_kwh",
                "distance_km",
                "predicted_energy_kwh",
                "vehicle_efficiency_kwh_per_km",
                "payload_kg",
                "traffic_multiplier",
                "charging_energy_kwh",
                "energy_delta_pct",
                "high_soc_taper_zone",
                "load_distance_stress",
            ],
            [],
        )
    if task == "eta":
        return (
            [
                "distance_km",
                "avg_speed_kmph",
                "hour_of_day",
                "stop_duration_min",
                "raw_drive_min",
                "hour_sin",
                "hour_cos",
                "is_rush_hour",
            ],
            ["traffic_condition", "delivery_priority", "vehicle_model"],
        )
    if task == "charging":
        return (
            [
                "hour_of_day",
                "day_of_week",
                "avg_fleet_soc_pct",
                "fleet_utilization_pct",
                "upcoming_deliveries_count",
                "prev_hour_demand_kw",
                "rolling_3h_demand_kw",
                "solar_generation_kw",
                "electricity_tariff_inr_per_kwh",
                "hour_sin",
                "hour_cos",
                "is_weekend",
                "soc_deficit_pct",
                "tariff_solar_balance",
            ],
            [],
        )
    if task == "battery_health":
        return (
            [
                "soh_pct",
                "deep_discharge_freq",
                "fast_charging_freq",
                "avg_temp_c",
                "charging_cycles",
                "battery_age_months",
                "soh_loss_pct",
                "stress_interaction",
                "thermal_stress_c",
                "cycles_per_month",
            ],
            [],
        )
    raise ValueError(f"Unknown ML task: {task}")


def build_preprocessor(task: str, scale_numeric: bool = True) -> Pipeline:
    """Build deterministic preprocessing pipeline (FeatureEngineer + ColumnTransformer)."""
    num_cols, cat_cols = get_task_columns(task)

    num_steps = [("imputer", SimpleImputer(strategy="median"))]
    if scale_numeric:
        num_steps.append(("scaler", StandardScaler()))
    num_pipe = Pipeline(num_steps)

    transformers = [("num", num_pipe, num_cols)]
    if cat_cols:
        cat_pipe = Pipeline(
            [
                ("imputer", SimpleImputer(strategy="most_frequent")),
                ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
            ]
        )
        transformers.append(("cat", cat_pipe, cat_cols))

    ct = ColumnTransformer(transformers=transformers, remainder="drop", verbose_feature_names_out=False)
    return Pipeline([("engineer", DomainFeatureEngineer(task=task)), ("column_transform", ct)])


def clean_dataset(
    raw_df: pd.DataFrame,
    bounds: Dict[str, Tuple[Optional[float], Optional[float]]],
    subset_dedup: Optional[List[str]] = None,
    required_target: Optional[str] = None,
) -> Tuple[pd.DataFrame, Dict[str, int]]:
    """Deduplicate, coerce numerics, drop missing targets, and handle physical outliers."""
    df = raw_df.copy()
    raw_rows = len(df)

    # Drop exact duplicate rows first
    df = df.drop_duplicates(subset=subset_dedup).reset_index(drop=True)
    after_dedup = len(df)

    # Remove corrupted outliers outside hard physical plausibility bounds
    mask = pd.Series(True, index=df.index)
    for col, (lo, hi) in bounds.items():
        if col not in df.columns:
            continue
        series = pd.to_numeric(df[col], errors="coerce")
        df[col] = series
        if lo is not None:
            mask &= series.isna() | (series >= lo)
        if hi is not None:
            mask &= series.isna() | (series <= hi)

    if required_target and required_target in df.columns:
        mask &= df[required_target].notna()

    cleaned = df.loc[mask].reset_index(drop=True)
    stats = {
        "raw_rows": raw_rows,
        "duplicates_removed": raw_rows - after_dedup,
        "outliers_removed": after_dedup - len(cleaned),
        "cleaned_rows": len(cleaned),
    }
    return cleaned, stats


def chronological_split(
    df: pd.DataFrame,
    time_col: str,
    train_frac: float = 0.70,
    val_frac: float = 0.15,
) -> Tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Chronological 70/15/15 split to eliminate future-to-past leakage."""
    ordered = df.sort_values(time_col, kind="mergesort").reset_index(drop=True)
    n = len(ordered)
    i1 = int(n * train_frac)
    i2 = int(n * (train_frac + val_frac))
    return ordered.iloc[:i1].copy(), ordered.iloc[i1:i2].copy(), ordered.iloc[i2:].copy()

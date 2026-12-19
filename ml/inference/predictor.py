"""Unified VoltRoute ML Predictor with physical guardrails, fallback, and drift telemetry."""

from __future__ import annotations

import threading
import time
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd

from ml.utils.io_utils import EVALUATION_DIR, MODEL_VERSION, MODELS_DIR, read_json, utc_now_iso
from ml.utils.physics import (
    physics_battery_degradation_risk,
    physics_charging_load_kw,
    physics_energy_kwh,
    physics_eta_minutes,
    physics_final_soc_pct,
)


class VoltRoutePredictor:
    """Thread-safe ML model registry, inference engine, and monitoring state."""

    ARTIFACT_MAP = {
        "energy_consumption": "energy_consumption_model.joblib",
        "soc_prediction": "soc_prediction_model.joblib",
        "delivery_eta": "delivery_eta_model.joblib",
        "charging_demand": "charging_demand_model.joblib",
        "battery_health_score": "battery_health_regressor.joblib",
        "battery_health_tier": "battery_health_classifier.joblib",
    }

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.models: Dict[str, Any] = {}
        self.load_errors: Dict[str, str] = {}
        self.metrics_data: Dict[str, Any] = {}
        self.monitoring: Dict[str, Dict[str, Any]] = defaultdict(
            lambda: {
                "inference_count": 0,
                "fallback_count": 0,
                "last_inference_time": None,
                "avg_latency_ms": 0.0,
                "recent_abs_errors": [],
                "out_of_distribution_count": 0,
            }
        )
        self.reload()

    def reload(self) -> None:
        """Load trained .joblib pipelines and saved evaluation metrics from disk."""
        with self._lock:
            self.models.clear()
            self.load_errors.clear()
            for key, filename in self.ARTIFACT_MAP.items():
                path = MODELS_DIR / filename
                if not path.exists():
                    self.load_errors[key] = f"Artifact missing: {filename}"
                    continue
                try:
                    self.models[key] = joblib.load(path)
                except Exception as exc:  # pragma: no cover - corrupted pickle edge case
                    self.load_errors[key] = f"Load error: {exc}"

            combined_metrics = EVALUATION_DIR / "metrics.json"
            if combined_metrics.exists():
                self.metrics_data = read_json(combined_metrics)
            else:
                self.metrics_data = {"generated_at": None, "model_version": MODEL_VERSION, "models": {}}

    def _record_call(self, model_key: str, latency_ms: float, used_fallback: bool, ood_flag: bool = False) -> None:
        with self._lock:
            stat = self.monitoring[model_key]
            stat["inference_count"] += 1
            if used_fallback:
                stat["fallback_count"] += 1
            if ood_flag:
                stat["out_of_distribution_count"] += 1
            n = stat["inference_count"]
            stat["avg_latency_ms"] = round(((stat["avg_latency_ms"] * (n - 1)) + latency_ms) / n, 3)
            stat["last_inference_time"] = utc_now_iso()

    def record_ground_truth_error(self, model_key: str, predicted: float, actual: float) -> None:
        """Track realized prediction errors when simulated/telemetry ground truth arrives."""
        with self._lock:
            errs: List[float] = self.monitoring[model_key]["recent_abs_errors"]
            errs.append(round(abs(float(actual) - float(predicted)), 4))
            if len(errs) > 50:
                del errs[0]

    def get_status(self) -> Dict[str, Any]:
        """Return availability, training metadata, inference timestamps, and drift summary."""
        saved_models = self.metrics_data.get("models", {})
        items = []
        logical_keys = [
            ("energy_consumption", "EV Energy Consumption Predictor"),
            ("soc_prediction", "Battery State of Charge Predictor"),
            ("delivery_eta", "Delivery ETA Predictor"),
            ("charging_demand", "Charging Demand Forecaster"),
            ("battery_health", "Battery Health / Degradation Risk Engine"),
        ]
        for key, label in logical_keys:
            if key == "battery_health":
                loaded = ("battery_health_score" in self.models) and ("battery_health_tier" in self.models)
                mon = self.monitoring["battery_health"]
                err_msg = self.load_errors.get("battery_health_score") or self.load_errors.get("battery_health_tier")
                saved = saved_models.get("battery_health", {})
            else:
                loaded = key in self.models
                mon = self.monitoring[key]
                err_msg = self.load_errors.get(key)
                saved = saved_models.get(key, {})

            errs = mon["recent_abs_errors"]
            mean_realized_err = round(sum(errs) / len(errs), 4) if errs else None
            ood_rate = round(mon["out_of_distribution_count"] / max(1, mon["inference_count"]), 3)
            drift_status = "attention" if ood_rate > 0.25 else "nominal"

            items.append(
                {
                    "model_key": key,
                    "model_name": saved.get("model_name", label),
                    "model_version": saved.get("model_version", MODEL_VERSION),
                    "available": loaded,
                    "status": "ready" if loaded else "physics_fallback_only",
                    "error": err_msg,
                    "selected_algorithm": saved.get("selected_algorithm", "physics_fallback"),
                    "training_date": saved.get("trained_at"),
                    "training_sample_count": saved.get("sample_counts", {}).get("train"),
                    "test_metrics": saved.get("test_metrics", {}),
                    "last_inference_time": mon["last_inference_time"],
                    "inference_count": mon["inference_count"],
                    "fallback_count": mon["fallback_count"],
                    "avg_latency_ms": mon["avg_latency_ms"],
                    "realized_mae": mean_realized_err,
                    "ood_events": mon["out_of_distribution_count"],
                    "drift_status": drift_status,
                }
            )
        return {
            "service_status": "healthy" if any(i["available"] for i in items) else "degraded_physics_fallback",
            "model_version": MODEL_VERSION,
            "auto_retrain_enabled": False,
            "governance_note": "Production models never auto-retrain on unverified simulation data.",
            "models": items,
        }

    def get_metrics(self) -> Dict[str, Any]:
        """Return full saved evaluation report from ml/evaluation/metrics.json."""
        return self.metrics_data

    def predict_energy(
        self,
        distance_km: float,
        vehicle_model: str,
        battery_capacity_kwh: float,
        current_soc_pct: float,
        payload_kg: float,
        max_payload_kg: float,
        avg_speed_kmph: float,
        traffic_condition: str = "moderate",
        road_gradient_pct: float = 0.0,
        temperature_c: float = 32.0,
        vehicle_efficiency_kwh_per_km: float = 0.165,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        phys_kwh = physics_energy_kwh(
            distance_km=distance_km,
            vehicle_efficiency_kwh_per_km=vehicle_efficiency_kwh_per_km,
            payload_kg=payload_kg,
            max_payload_kg=max_payload_kg,
            avg_speed_kmph=avg_speed_kmph,
            traffic_condition=traffic_condition,
            road_gradient_pct=road_gradient_pct,
            temperature_c=temperature_c,
            current_soc_pct=current_soc_pct,
        )
        ood = distance_km > 180 or payload_kg > max_payload_kg or temperature_c > 48 or temperature_c < 5
        model = self.models.get("energy_consumption")
        used_fallback = model is None
        if model is not None:
            row = pd.DataFrame(
                [
                    {
                        "distance_km": distance_km,
                        "vehicle_model": vehicle_model,
                        "battery_capacity_kwh": battery_capacity_kwh,
                        "current_soc_pct": current_soc_pct,
                        "payload_kg": payload_kg,
                        "max_payload_kg": max_payload_kg,
                        "avg_speed_kmph": avg_speed_kmph,
                        "traffic_condition": traffic_condition,
                        "road_gradient_pct": road_gradient_pct,
                        "temperature_c": temperature_c,
                        "vehicle_efficiency_kwh_per_km": vehicle_efficiency_kwh_per_km,
                    }
                ]
            )
            raw_pred = float(model.predict(row)[0])
            # Guard physical floor & sanity ceiling
            pred_kwh = round(max(0.05, min(battery_capacity_kwh * 2.5, raw_pred)), 3)
        else:
            pred_kwh = phys_kwh

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        self._record_call("energy_consumption", latency_ms, used_fallback, ood)
        return {
            "predicted_energy_kwh": pred_kwh,
            "physics_baseline_kwh": phys_kwh,
            "source": "physics_fallback" if used_fallback else "ml_model",
            "model_version": MODEL_VERSION,
            "algorithm": self.metrics_data.get("models", {}).get("energy_consumption", {}).get("selected_algorithm", "physics"),
            "ood_warning": ood,
            "latency_ms": latency_ms,
        }

    def predict_soc(
        self,
        initial_soc_pct: float,
        battery_capacity_kwh: float,
        distance_km: float,
        predicted_energy_kwh: float,
        vehicle_efficiency_kwh_per_km: float,
        payload_kg: float,
        traffic_multiplier: float = 1.14,
        charging_energy_kwh: float = 0.0,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        phys_soc = physics_final_soc_pct(
            initial_soc_pct=initial_soc_pct,
            battery_capacity_kwh=battery_capacity_kwh,
            energy_consumed_kwh=predicted_energy_kwh,
            charging_energy_kwh=charging_energy_kwh,
            charging_efficiency=0.92,
        )
        ood = initial_soc_pct < 0 or initial_soc_pct > 100 or battery_capacity_kwh <= 1
        model = self.models.get("soc_prediction")
        used_fallback = model is None

        if model is not None:
            row = pd.DataFrame(
                [
                    {
                        "initial_soc_pct": initial_soc_pct,
                        "battery_capacity_kwh": battery_capacity_kwh,
                        "distance_km": distance_km,
                        "predicted_energy_kwh": predicted_energy_kwh,
                        "vehicle_efficiency_kwh_per_km": vehicle_efficiency_kwh_per_km,
                        "payload_kg": payload_kg,
                        "traffic_multiplier": traffic_multiplier,
                        "charging_energy_kwh": charging_energy_kwh,
                    }
                ]
            )
            ml_raw = float(model.predict(row)[0])
            bounded = max(0.0, min(100.0, ml_raw))
            safety_clamped = (ml_raw < 0.0) or (ml_raw > 100.0)
            # Conservation guard: without charging, SoC cannot exceed initial_soc_pct
            if charging_energy_kwh <= 0.0 and bounded > initial_soc_pct:
                bounded = max(0.0, float(initial_soc_pct))
                safety_clamped = True
            pred_soc = round(bounded, 2)
        else:
            pred_soc = phys_soc
            safety_clamped = False

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        self._record_call("soc_prediction", latency_ms, used_fallback, ood)
        return {
            "predicted_final_soc_pct": pred_soc,
            "physics_final_soc_pct": phys_soc,
            "ml_vs_physics_delta_pct": round(pred_soc - phys_soc, 2),
            "safety_clamped": safety_clamped,
            "below_20pct_reserve": pred_soc < 20.0,
            "source": "physics_fallback" if used_fallback else "ml_model",
            "model_version": MODEL_VERSION,
            "algorithm": self.metrics_data.get("models", {}).get("soc_prediction", {}).get("selected_algorithm", "physics"),
            "latency_ms": latency_ms,
        }

    def predict_eta(
        self,
        distance_km: float,
        avg_speed_kmph: float,
        traffic_condition: str = "moderate",
        delivery_priority: str = "normal",
        vehicle_model: str = "Tata Ace EV",
        hour_of_day: int = 10,
        stop_duration_min: float = 10.0,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        phys_min = physics_eta_minutes(
            distance_km=distance_km,
            avg_speed_kmph=avg_speed_kmph,
            traffic_condition=traffic_condition,
            delivery_priority=delivery_priority,
            hour_of_day=hour_of_day,
            stop_duration_min=stop_duration_min,
        )
        ood = distance_km > 180 or avg_speed_kmph < 5 or avg_speed_kmph > 100
        model = self.models.get("delivery_eta")
        used_fallback = model is None
        if model is not None:
            row = pd.DataFrame(
                [
                    {
                        "distance_km": distance_km,
                        "avg_speed_kmph": avg_speed_kmph,
                        "traffic_condition": traffic_condition,
                        "delivery_priority": delivery_priority,
                        "vehicle_model": vehicle_model,
                        "hour_of_day": hour_of_day,
                        "stop_duration_min": stop_duration_min,
                    }
                ]
            )
            pred_min = round(max(3.0, min(420.0, float(model.predict(row)[0]))), 1)
        else:
            pred_min = phys_min

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        self._record_call("delivery_eta", latency_ms, used_fallback, ood)
        return {
            "predicted_eta_min": pred_min,
            "physics_baseline_eta_min": phys_min,
            "source": "physics_fallback" if used_fallback else "ml_model",
            "model_version": MODEL_VERSION,
            "algorithm": self.metrics_data.get("models", {}).get("delivery_eta", {}).get("selected_algorithm", "physics"),
            "latency_ms": latency_ms,
        }

    def forecast_charging(
        self,
        hour_of_day: int,
        day_of_week: int,
        avg_fleet_soc_pct: float,
        fleet_utilization_pct: float,
        upcoming_deliveries_count: int,
        prev_hour_demand_kw: float,
        rolling_3h_demand_kw: float,
        solar_generation_kw: float,
        electricity_tariff_inr_per_kwh: float,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        phys_kw = physics_charging_load_kw(
            hour_of_day=hour_of_day,
            day_of_week=day_of_week,
            avg_fleet_soc_pct=avg_fleet_soc_pct,
            fleet_utilization_pct=fleet_utilization_pct,
            upcoming_deliveries_count=upcoming_deliveries_count,
            prev_hour_demand_kw=prev_hour_demand_kw,
            solar_generation_kw=solar_generation_kw,
            electricity_tariff_inr_per_kwh=electricity_tariff_inr_per_kwh,
        )
        ood = avg_fleet_soc_pct < 0 or avg_fleet_soc_pct > 100 or fleet_utilization_pct > 100
        model = self.models.get("charging_demand")
        used_fallback = model is None
        if model is not None:
            row = pd.DataFrame(
                [
                    {
                        "hour_of_day": hour_of_day,
                        "day_of_week": day_of_week,
                        "avg_fleet_soc_pct": avg_fleet_soc_pct,
                        "fleet_utilization_pct": fleet_utilization_pct,
                        "upcoming_deliveries_count": upcoming_deliveries_count,
                        "prev_hour_demand_kw": prev_hour_demand_kw,
                        "rolling_3h_demand_kw": rolling_3h_demand_kw,
                        "solar_generation_kw": solar_generation_kw,
                        "electricity_tariff_inr_per_kwh": electricity_tariff_inr_per_kwh,
                    }
                ]
            )
            pred_kw = round(max(2.0, min(320.0, float(model.predict(row)[0]))), 2)
        else:
            pred_kw = phys_kw

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        self._record_call("charging_demand", latency_ms, used_fallback, ood)
        solar_coverage_pct = round(min(100.0, (solar_generation_kw / max(1.0, pred_kw)) * 100.0), 1)
        return {
            "predicted_charging_load_kw": pred_kw,
            "physics_baseline_kw": phys_kw,
            "solar_offset_pct": solar_coverage_pct,
            "simulated_training_disclosure": True,
            "source": "physics_fallback" if used_fallback else "ml_model",
            "model_version": MODEL_VERSION,
            "algorithm": self.metrics_data.get("models", {}).get("charging_demand", {}).get("selected_algorithm", "physics"),
            "latency_ms": latency_ms,
        }

    def predict_battery_risk(
        self,
        soh_pct: float,
        deep_discharge_freq: float,
        fast_charging_freq: float,
        avg_temp_c: float,
        charging_cycles: float,
        battery_age_months: float,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        phys_score, phys_cat, factors = physics_battery_degradation_risk(
            soh_pct=soh_pct,
            deep_discharge_freq=deep_discharge_freq,
            fast_charging_freq=fast_charging_freq,
            avg_temp_c=avg_temp_c,
            charging_cycles=charging_cycles,
            battery_age_months=battery_age_months,
        )
        ood = soh_pct < 60 or soh_pct > 100 or avg_temp_c > 55
        reg = self.models.get("battery_health_score")
        cls = self.models.get("battery_health_tier")
        used_fallback = reg is None or cls is None

        if not used_fallback:
            row = pd.DataFrame(
                [
                    {
                        "soh_pct": soh_pct,
                        "deep_discharge_freq": deep_discharge_freq,
                        "fast_charging_freq": fast_charging_freq,
                        "avg_temp_c": avg_temp_c,
                        "charging_cycles": charging_cycles,
                        "battery_age_months": battery_age_months,
                    }
                ]
            )
            score = round(max(0.01, min(0.99, float(reg.predict(row)[0]))), 4)
            category = str(cls.predict(row)[0])
        else:
            score = phys_score
            category = phys_cat

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        self._record_call("battery_health", latency_ms, used_fallback, ood)
        return {
            "degradation_risk_score": score,
            "risk_category": category,
            "contributing_factors": factors,
            "disclaimer": "Estimated operational stress risk only; not a laboratory EIS/cell Remaining Useful Life diagnostic.",
            "source": "physics_fallback" if used_fallback else "ml_model",
            "model_version": MODEL_VERSION,
            "algorithm": self.metrics_data.get("models", {}).get("battery_health", {}).get("selected_algorithm", "physics"),
            "latency_ms": latency_ms,
        }


predictor = VoltRoutePredictor()

"""Generate realistic Nagpur EV logistics datasets (raw, cleaned, and leakage-free splits)."""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ml.preprocessing.pipelines import chronological_split, clean_dataset
from ml.utils.io_utils import CLEANED_DIR, RAW_DIR, SPLITS_DIR, ensure_ml_dirs, write_json
from ml.utils.physics import (
    NAGPUR_HUBS,
    RANDOM_SEED,
    TRAFFIC_MULTIPLIERS,
    TRAFFIC_SPEED_FACTOR,
    VEHICLE_CATALOG,
    mahavitaran_tod_tariff_inr,
    nagpur_solar_generation_kw,
    physics_battery_degradation_risk,
    physics_charging_load_kw,
    physics_energy_kwh,
    physics_eta_minutes,
    physics_final_soc_pct,
    road_distance_km,
)


def _nagpur_ambient_temp_c(day_idx: int, hour: int, rng: np.random.Generator) -> float:
    """Realistic Nagpur Vidarbha seasonal + diurnal temperature cycle (17 C - 45 C)."""
    seasonal = 31.5 + 8.5 * np.sin(2.0 * np.pi * (day_idx - 20) / 180.0)
    diurnal = 6.2 * np.sin(np.pi * max(0, min(14, hour - 5)) / 14.0) - 2.5
    return float(np.clip(seasonal + diurnal + rng.normal(0.0, 1.4), 16.5, 45.5))


def _corridor_traffic(origin: str, dest: str, hour: int, dow: int, rng: np.random.Generator) -> str:
    congestion_idx = 0.5 * (
        float(NAGPUR_HUBS[origin]["base_congestion"]) + float(NAGPUR_HUBS[dest]["base_congestion"])
    )
    if hour in (9, 10, 18, 19, 20) and dow < 6:
        congestion_idx += 0.30
    elif 12 <= hour <= 16:
        congestion_idx += 0.12
    elif hour < 6 or hour >= 22:
        congestion_idx -= 0.25
    congestion_idx += float(rng.normal(0.0, 0.11))
    if congestion_idx >= 1.56:
        return "severe"
    if congestion_idx >= 1.32:
        return "heavy"
    if congestion_idx >= 1.10:
        return "moderate"
    return "low"


def generate_nagpur_trips_and_soc(rng: np.random.Generator, n_rows: int = 2400) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """Generate linked EV energy, SoC, and delivery ETA records across Nagpur's 6 hubs."""
    hubs = list(NAGPUR_HUBS.keys())
    models = list(VEHICLE_CATALOG.keys())
    model_probs = [0.30, 0.22, 0.18, 0.12, 0.18]
    priorities = ["normal", "express", "critical"]
    priority_probs = [0.58, 0.29, 0.13]

    start_ts = datetime(2026, 4, 1, 6, 0, tzinfo=timezone.utc)
    energy_eta_rows: List[Dict[str, object]] = []
    soc_rows: List[Dict[str, object]] = []

    for i in range(n_rows):
        ts = start_ts + timedelta(minutes=int(i * 38 + rng.integers(0, 18)))
        day_idx = (ts - start_ts).days
        hour = ts.hour
        dow = ts.weekday()

        origin = str(rng.choice(hubs))
        dest = str(rng.choice(hubs))
        if dest == origin and rng.random() < 0.72:
            dest = str(rng.choice([h for h in hubs if h != origin]))

        v_model = str(rng.choice(models, p=model_probs))
        specs = VEHICLE_CATALOG[v_model]
        cap_kwh = float(specs["battery_capacity_kwh"])
        max_payload = float(specs["max_payload_kg"])
        base_eff = float(specs["base_efficiency_kwh_per_km"])

        base_dist = road_distance_km(origin, dest)
        # Delivery multi-drop detour variance (+0% to +35%)
        distance_km = round(max(1.8, base_dist * float(rng.uniform(0.95, 1.38))), 2)
        payload_kg = round(float(rng.uniform(0.12, 0.98)) * max_payload, 1)
        traffic = _corridor_traffic(origin, dest, hour, dow, rng)
        priority = str(rng.choice(priorities, p=priority_probs))

        # Corridor gradient (Hingna & Sitabuldi approaches have mild elevation delta)
        elev_diff = float(NAGPUR_HUBS[dest]["elevation_m"]) - float(NAGPUR_HUBS[origin]["elevation_m"])
        grad_pct = round(float(np.clip((elev_diff / max(2.0, distance_km * 100.0)) * 100.0 + rng.normal(0.0, 1.15), -3.5, 4.2)), 2)
        temp_c = round(_nagpur_ambient_temp_c(day_idx, hour, rng), 1)
        current_soc = round(float(rng.uniform(24.0, 96.0)), 1)

        nominal_speed = float(np.clip(rng.normal(37.0 if v_model != "Mahindra Treo Zor" else 28.0, 5.5), 18.0, 56.0))
        if traffic in ("heavy", "severe"):
            nominal_speed *= float(rng.uniform(0.76, 0.94))
        avg_speed_kmph = round(float(np.clip(nominal_speed, 14.0, 58.0)), 1)

        # Ground-truth energy adds non-linear stop-and-go HVAC & regenerative saturation effects beyond linear formula
        base_kwh = physics_energy_kwh(
            distance_km=distance_km,
            vehicle_efficiency_kwh_per_km=base_eff,
            payload_kg=payload_kg,
            max_payload_kg=max_payload,
            avg_speed_kmph=avg_speed_kmph,
            traffic_condition=traffic,
            road_gradient_pct=grad_pct,
            temperature_c=temp_c,
            current_soc_pct=current_soc,
        )
        # Regen efficiency drops above 86% SoC; Nagpur summer (>34 C) proportional HVAC/thermal auxiliary draw (+4-10%)
        hvac_summer_extra = base_kwh * 0.0075 * max(0.0, temp_c - 34.0) * (1.25 if traffic in ("heavy", "severe") else 0.85)
        regen_loss = 0.05 * base_kwh if (grad_pct < -0.5 and current_soc > 86.0) else 0.0
        noise_kwh = float(rng.normal(0.0, 0.03 * base_kwh + 0.05))
        actual_kwh = round(float(np.clip(base_kwh + hvac_summer_extra + regen_loss + noise_kwh, 0.25, cap_kwh * 0.96)), 3)

        # Delivery ETA: traffic wave + corridor signal density + loading stop duration
        stop_duration_min = round(float(np.clip(rng.normal(11.0 if priority == "normal" else 7.0, 3.2), 3.0, 28.0)), 1)
        phys_eta = physics_eta_minutes(distance_km, avg_speed_kmph, traffic, priority, hour, stop_duration_min)
        hub_signal_delay = 4.2 if "Sitabuldi" in (origin, dest) or "Dharampeth" in (origin, dest) else 1.5
        eta_noise = float(rng.normal(0.0, 2.2))
        actual_eta = round(max(5.0, phys_eta + hub_signal_delay + eta_noise), 1)

        # Paired post-trip + optional charging SoC record (includes CC-CV taper >78% & Peukert voltage sag)
        did_charge = rng.random() < 0.36
        charging_kwh = round(float(rng.uniform(2.0, min(cap_kwh * 0.72, float(specs["max_dc_charge_kw"]) * 0.8))), 2) if did_charge else 0.0
        taper_eff = 0.94 - (0.16 * max(0.0, current_soc - 78.0) / 22.0)
        peukert_sag_kwh = actual_kwh * (0.065 if (payload_kg / max_payload) > 0.70 and TRAFFIC_MULTIPLIERS[traffic] >= 1.32 else 0.0)
        raw_final_soc = physics_final_soc_pct(
            initial_soc_pct=current_soc,
            battery_capacity_kwh=cap_kwh,
            energy_consumed_kwh=actual_kwh + peukert_sag_kwh,
            charging_energy_kwh=charging_kwh,
            charging_efficiency=taper_eff,
        )
        final_soc = round(float(np.clip(raw_final_soc + rng.normal(0.0, 0.35), 0.0, 100.0)), 2)

        energy_eta_rows.append(
            {
                "trip_id": f"TRP-NGP-{i + 1:05d}",
                "timestamp": ts.isoformat(),
                "origin_hub": origin,
                "destination_hub": dest,
                "vehicle_model": v_model,
                "battery_capacity_kwh": cap_kwh,
                "current_soc_pct": current_soc,
                "payload_kg": payload_kg,
                "max_payload_kg": max_payload,
                "distance_km": distance_km,
                "avg_speed_kmph": avg_speed_kmph,
                "traffic_condition": traffic,
                "road_gradient_pct": grad_pct,
                "temperature_c": temp_c,
                "vehicle_efficiency_kwh_per_km": base_eff,
                "delivery_priority": priority,
                "hour_of_day": hour,
                "stop_duration_min": stop_duration_min,
                "energy_consumed_kwh": actual_kwh,
                "delivery_duration_min": actual_eta,
            }
        )

        soc_rows.append(
            {
                "session_id": f"SOC-NGP-{i + 1:05d}",
                "timestamp": ts.isoformat(),
                "initial_soc_pct": current_soc,
                "battery_capacity_kwh": cap_kwh,
                "distance_km": distance_km,
                "predicted_energy_kwh": round(float(actual_kwh * rng.uniform(0.96, 1.04)), 3),
                "vehicle_efficiency_kwh_per_km": base_eff,
                "payload_kg": payload_kg,
                "traffic_multiplier": TRAFFIC_MULTIPLIERS[traffic],
                "charging_energy_kwh": charging_kwh,
                "final_soc_pct": final_soc,
            }
        )

    return pd.DataFrame(energy_eta_rows), pd.DataFrame(soc_rows)


def generate_charging_demand_timeseries(rng: np.random.Generator, n_days: int = 90) -> pd.DataFrame:
    """Generate 90-day hourly chronological Nagpur depot charging demand dataset (simulated telemetry)."""
    start_ts = datetime(2026, 1, 15, 0, 0, tzinfo=timezone.utc)
    rows: List[Dict[str, object]] = []
    history_kw: List[float] = [28.0, 26.0, 25.0]

    for step in range(n_days * 24):
        ts = start_ts + timedelta(hours=step)
        hour = ts.hour
        dow = ts.weekday()

        # Operational fleet wave in Nagpur: deliveries peak 9 AM - 8 PM; depot returns build afternoon & overnight
        daytime_ops = max(0.0, np.sin(np.pi * max(0, min(14, hour - 7)) / 14.0))
        util_pct = round(float(np.clip((18.0 + 68.0 * daytime_ops) * (0.80 if dow == 6 else 1.0) + rng.normal(0.0, 6.0), 8.0, 96.0)), 1)
        avg_soc = round(float(np.clip(84.0 - 26.0 * daytime_ops + (8.0 if 1 <= hour <= 5 else 0.0) + rng.normal(0.0, 4.5), 28.0, 95.0)), 1)
        upcoming = int(np.clip(round(3.0 + 16.0 * daytime_ops * (0.78 if dow >= 5 else 1.0) + rng.normal(0.0, 2.2)), 1, 24))

        cloud = float(np.clip(rng.normal(0.88, 0.10), 0.35, 1.0))
        solar_kw = nagpur_solar_generation_kw(hour, cloud_factor=cloud, capacity_kw=220.0)
        tariff = mahavitaran_tod_tariff_inr(hour)

        prev_1h = round(history_kw[-1], 2)
        roll_3h = round(float(np.mean(history_kw[-3:])), 2)

        baseline_kw = physics_charging_load_kw(
            hour_of_day=hour,
            day_of_week=dow,
            avg_fleet_soc_pct=avg_soc,
            fleet_utilization_pct=util_pct,
            upcoming_deliveries_count=upcoming,
            prev_hour_demand_kw=prev_1h,
            solar_generation_kw=solar_kw,
            electricity_tariff_inr_per_kwh=tariff,
        )
        # Smart scheduler responds strongly when solar > 90 kW & tariff == 5.40 (midday solar valley)
        solar_valley_shift = 16.5 if (11 <= hour <= 15 and solar_kw > 85.0) else 0.0
        evening_peak_curtail = -12.0 if (18 <= hour <= 21) else 0.0
        actual_kw = round(float(np.clip(baseline_kw + solar_valley_shift + evening_peak_curtail + rng.normal(0.0, 3.8), 4.0, 240.0)), 2)
        history_kw.append(actual_kw)

        rows.append(
            {
                "timestamp": ts.isoformat(),
                "hour_of_day": hour,
                "day_of_week": dow,
                "avg_fleet_soc_pct": avg_soc,
                "fleet_utilization_pct": util_pct,
                "upcoming_deliveries_count": upcoming,
                "prev_hour_demand_kw": prev_1h,
                "rolling_3h_demand_kw": roll_3h,
                "solar_generation_kw": solar_kw,
                "electricity_tariff_inr_per_kwh": tariff,
                "charging_load_kw": actual_kw,
                "simulated_telemetry": True,
            }
        )

    return pd.DataFrame(rows)


def generate_battery_health_dataset(rng: np.random.Generator, n_rows: int = 1600) -> pd.DataFrame:
    """Generate physics/empirical BMS degradation-risk monitoring dataset."""
    rows: List[Dict[str, object]] = []
    for i in range(n_rows):
        age_months = int(rng.integers(2, 66))
        cycles = int(np.clip(age_months * rng.uniform(14.0, 34.0) + rng.normal(0.0, 45.0), 25, 2200))
        deep_freq = round(float(np.clip(rng.beta(2.1, 7.0), 0.01, 0.55)), 3)
        fast_freq = round(float(np.clip(rng.beta(2.4, 4.8), 0.02, 0.78)), 3)
        avg_temp = round(float(np.clip(rng.normal(33.5, 4.4), 22.0, 45.0)), 1)

        # Empirical fade curve matching LFP/NMC cycling + thermal stress
        expected_fade = (
            0.0068 * cycles
            + 0.065 * age_months
            + 10.5 * (deep_freq ** 1.25)
            + 6.2 * (fast_freq ** 1.3)
            + 0.19 * max(0.0, avg_temp - 30.0)
        )
        soh_pct = round(float(np.clip(100.2 - expected_fade + rng.normal(0.0, 1.15), 71.0, 100.0)), 2)

        score, category, _ = physics_battery_degradation_risk(
            soh_pct=soh_pct,
            deep_discharge_freq=deep_freq,
            fast_charging_freq=fast_freq,
            avg_temp_c=avg_temp,
            charging_cycles=float(cycles),
            battery_age_months=float(age_months),
        )
        # Small non-linear thermal × fast-charge stress perturbation
        adj_score = round(float(np.clip(score + 0.06 * fast_freq * max(0.0, avg_temp - 34.0) / 10.0 + rng.normal(0.0, 0.02), 0.02, 0.99)), 4)
        if adj_score >= 0.62 or soh_pct < 82.0:
            category = "high"
        elif adj_score >= 0.34 or soh_pct < 90.0:
            category = "moderate"
        else:
            category = "low"

        rows.append(
            {
                "pack_record_id": f"BAT-NGP-{i + 1:05d}",
                "soh_pct": soh_pct,
                "deep_discharge_freq": deep_freq,
                "fast_charging_freq": fast_freq,
                "avg_temp_c": avg_temp,
                "charging_cycles": cycles,
                "battery_age_months": age_months,
                "degradation_risk_score": adj_score,
                "risk_category": category,
            }
        )
    return pd.DataFrame(rows)


def _inject_realistic_dirty_rows(
    df: pd.DataFrame,
    rng: np.random.Generator,
    missing_cols: List[str],
    outlier_col: str,
    outlier_value: float,
    id_col: Optional[str] = None,
) -> pd.DataFrame:
    """Inject realistic ~2% sensor missingness, ~1% duplicate packets, and 4 corrupted spikes into raw CSV."""
    dirty = df.copy()
    for col in missing_cols:
        if col in dirty.columns:
            idx = rng.choice(len(dirty), size=max(1, int(0.02 * len(dirty))), replace=False)
            dirty.loc[idx, col] = np.nan

    # Add 4 impossible sensor spikes with distinct packet IDs so outlier removal strips them cleanly
    corrupt_rows = dirty.sample(n=4, random_state=RANDOM_SEED).copy()
    corrupt_rows[outlier_col] = outlier_value
    if id_col and id_col in corrupt_rows.columns:
        corrupt_rows[id_col] = [f"OUTLIER-{i}" for i in range(4)]

    # Add exact duplicates (telematics retry packets)
    dup_rows = dirty.sample(n=max(5, int(0.01 * len(dirty))), random_state=RANDOM_SEED + 1).copy()
    combined = pd.concat([dirty, corrupt_rows, dup_rows], ignore_index=True)
    return combined


def generate_all() -> Dict[str, object]:
    """Generate raw, cleaned, and train/val/test CSV splits for all 5 VoltRoute AI ML tasks."""
    ensure_ml_dirs()
    rng = np.random.default_rng(RANDOM_SEED)

    trips_clean_base, soc_clean_base = generate_nagpur_trips_and_soc(rng, n_rows=2400)
    charging_clean_base = generate_charging_demand_timeseries(rng, n_days=90)
    battery_clean_base = generate_battery_health_dataset(rng, n_rows=1600)

    # 1. Raw datasets with realistic imperfections
    trips_raw = _inject_realistic_dirty_rows(trips_clean_base, rng, ["road_gradient_pct", "temperature_c"], "distance_km", -42.0, id_col="trip_id")
    soc_raw = _inject_realistic_dirty_rows(soc_clean_base, rng, ["predicted_energy_kwh"], "final_soc_pct", 165.0, id_col="session_id")
    charging_raw = _inject_realistic_dirty_rows(charging_clean_base, rng, ["solar_generation_kw"], "charging_load_kw", -99.0, id_col="timestamp")
    battery_raw = _inject_realistic_dirty_rows(battery_clean_base, rng, ["avg_temp_c", "battery_age_months"], "soh_pct", 142.0, id_col="pack_record_id")

    trips_raw.to_csv(RAW_DIR / "nagpur_ev_trips_raw.csv", index=False)
    soc_raw.to_csv(RAW_DIR / "nagpur_soc_sessions_raw.csv", index=False)
    charging_raw.to_csv(RAW_DIR / "nagpur_charging_demand_raw.csv", index=False)
    battery_raw.to_csv(RAW_DIR / "nagpur_battery_health_raw.csv", index=False)

    # 2. Clean datasets (keeps missing feature values for leakage-free imputer fit, strips duplicates & impossible outliers)
    trips_clean, trips_stats = clean_dataset(
        trips_raw,
        bounds={
            "distance_km": (0.2, 220.0),
            "battery_capacity_kwh": (3.0, 250.0),
            "current_soc_pct": (1.0, 100.0),
            "payload_kg": (0.0, 8000.0),
            "avg_speed_kmph": (5.0, 95.0),
            "temperature_c": (-5.0, 58.0),
            "energy_consumed_kwh": (0.05, 160.0),
            "delivery_duration_min": (2.0, 420.0),
        },
        subset_dedup=["trip_id"],
        required_target="energy_consumed_kwh",
    )
    soc_clean, soc_stats = clean_dataset(
        soc_raw,
        bounds={
            "initial_soc_pct": (0.0, 100.0),
            "battery_capacity_kwh": (3.0, 250.0),
            "distance_km": (0.1, 220.0),
            "final_soc_pct": (0.0, 100.0),
        },
        subset_dedup=["session_id"],
        required_target="final_soc_pct",
    )
    charging_clean, charging_stats = clean_dataset(
        charging_raw,
        bounds={
            "hour_of_day": (0, 23),
            "day_of_week": (0, 6),
            "avg_fleet_soc_pct": (0.0, 100.0),
            "charging_load_kw": (0.0, 400.0),
        },
        subset_dedup=["timestamp"],
        required_target="charging_load_kw",
    )
    battery_clean, battery_stats = clean_dataset(
        battery_raw,
        bounds={
            "soh_pct": (40.0, 100.0),
            "deep_discharge_freq": (0.0, 1.0),
            "fast_charging_freq": (0.0, 1.0),
            "avg_temp_c": (0.0, 65.0),
            "degradation_risk_score": (0.0, 1.0),
        },
        subset_dedup=["pack_record_id"],
        required_target="degradation_risk_score",
    )

    trips_clean.to_csv(CLEANED_DIR / "nagpur_ev_trips_cleaned.csv", index=False)
    soc_clean.to_csv(CLEANED_DIR / "nagpur_soc_sessions_cleaned.csv", index=False)
    charging_clean.to_csv(CLEANED_DIR / "nagpur_charging_demand_cleaned.csv", index=False)
    battery_clean.to_csv(CLEANED_DIR / "nagpur_battery_health_cleaned.csv", index=False)

    # 3. Deterministic Train/Val/Test splits (chronological for time-indexed logs, stratified for BMS risk)
    tr_t, va_t, te_t = chronological_split(trips_clean, "timestamp", 0.70, 0.15)
    tr_s, va_s, te_s = chronological_split(soc_clean, "timestamp", 0.70, 0.15)
    tr_c, va_c, te_c = chronological_split(charging_clean, "timestamp", 0.70, 0.15)

    tr_b, tmp_b = train_test_split(
        battery_clean, test_size=0.30, random_state=RANDOM_SEED, stratify=battery_clean["risk_category"]
    )
    va_b, te_b = train_test_split(
        tmp_b, test_size=0.50, random_state=RANDOM_SEED, stratify=tmp_b["risk_category"]
    )

    split_map = {
        "energy_eta_train.csv": tr_t,
        "energy_eta_val.csv": va_t,
        "energy_eta_test.csv": te_t,
        "soc_train.csv": tr_s,
        "soc_val.csv": va_s,
        "soc_test.csv": te_s,
        "charging_train.csv": tr_c,
        "charging_val.csv": va_c,
        "charging_test.csv": te_c,
        "battery_health_train.csv": tr_b.reset_index(drop=True),
        "battery_health_val.csv": va_b.reset_index(drop=True),
        "battery_health_test.csv": te_b.reset_index(drop=True),
    }
    for fname, frame in split_map.items():
        frame.to_csv(SPLITS_DIR / fname, index=False)

    manifest = {
        "random_seed": RANDOM_SEED,
        "nagpur_hubs": list(NAGPUR_HUBS.keys()),
        "cleaning_stats": {
            "trips_energy_eta": trips_stats,
            "soc_sessions": soc_stats,
            "charging_demand_simulated": charging_stats,
            "battery_health": battery_stats,
        },
        "split_sizes": {k: int(len(v)) for k, v in split_map.items()},
    }
    write_json(SPLITS_DIR / "dataset_manifest.json", manifest)
    return manifest


if __name__ == "__main__":
    summary = generate_all()
    print("Datasets generated successfully:")
    print(summary)

"""Physics baselines, Nagpur logistics topology, and EV domain constants."""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

RANDOM_SEED = 42

# 6 Core Nagpur Logistics Hubs (real approximate WGS84 coordinates in Nagpur, Maharashtra)
NAGPUR_HUBS: Dict[str, Dict[str, object]] = {
    "MIHAN": {
        "name": "MIHAN Central EV Depot",
        "lat": 21.0583,
        "lng": 79.0264,
        "zone": "SEZ & Cargo Hub",
        "elevation_m": 298.0,
        "base_congestion": 1.05,
        "has_depot_charger": True,
        "solar_capacity_kw": 90.0,
    },
    "Sitabuldi": {
        "name": "Sitabuldi Zero Mile Hub",
        "lat": 21.1458,
        "lng": 79.0806,
        "zone": "Central Commercial Core",
        "elevation_m": 312.0,
        "base_congestion": 1.42,
        "has_depot_charger": True,
        "solar_capacity_kw": 35.0,
    },
    "Hingna MIDC": {
        "name": "Hingna MIDC Industrial Estate",
        "lat": 21.1017,
        "lng": 78.9838,
        "zone": "Manufacturing & Freight",
        "elevation_m": 318.0,
        "base_congestion": 1.18,
        "has_depot_charger": True,
        "solar_capacity_kw": 70.0,
    },
    "Dharampeth": {
        "name": "Dharampeth West Retail Hub",
        "lat": 21.1419,
        "lng": 79.0596,
        "zone": "Retail & Cold-Chain",
        "elevation_m": 315.0,
        "base_congestion": 1.28,
        "has_depot_charger": False,
        "solar_capacity_kw": 20.0,
    },
    "Wardha Road": {
        "name": "Wardha Road Airport Corridor",
        "lat": 21.0964,
        "lng": 79.0628,
        "zone": "Express Logistics Corridor",
        "elevation_m": 304.0,
        "base_congestion": 1.14,
        "has_depot_charger": True,
        "solar_capacity_kw": 55.0,
    },
    "Mankapur": {
        "name": "Mankapur North Ring Hub",
        "lat": 21.1869,
        "lng": 79.0762,
        "zone": "North Ring Distribution",
        "elevation_m": 321.0,
        "base_congestion": 1.22,
        "has_depot_charger": True,
        "solar_capacity_kw": 45.0,
    },
}

TRAFFIC_MULTIPLIERS: Dict[str, float] = {
    "low": 1.00,
    "moderate": 1.14,
    "heavy": 1.32,
    "severe": 1.54,
}

TRAFFIC_SPEED_FACTOR: Dict[str, float] = {
    "low": 1.00,
    "moderate": 0.84,
    "heavy": 0.65,
    "severe": 0.48,
}

PRIORITY_SERVICE_OVERHEAD_MIN: Dict[str, float] = {
    "normal": 8.0,
    "express": 5.0,
    "critical": 3.0,
}

# Representative commercial EV models operating in Indian last-mile/mid-mile logistics
VEHICLE_CATALOG: Dict[str, Dict[str, float]] = {
    "Tata Ace EV": {
        "battery_capacity_kwh": 21.3,
        "max_payload_kg": 600.0,
        "base_efficiency_kwh_per_km": 0.165,
        "curb_weight_kg": 1140.0,
        "max_dc_charge_kw": 22.0,
    },
    "Euler HiLoad EV": {
        "battery_capacity_kwh": 13.0,
        "max_payload_kg": 688.0,
        "base_efficiency_kwh_per_km": 0.115,
        "curb_weight_kg": 720.0,
        "max_dc_charge_kw": 11.0,
    },
    "Mahindra Treo Zor": {
        "battery_capacity_kwh": 7.37,
        "max_payload_kg": 550.0,
        "base_efficiency_kwh_per_km": 0.088,
        "curb_weight_kg": 445.0,
        "max_dc_charge_kw": 7.4,
    },
    "Tata Ultra T.7 EV": {
        "battery_capacity_kwh": 62.5,
        "max_payload_kg": 3500.0,
        "base_efficiency_kwh_per_km": 0.440,
        "curb_weight_kg": 3990.0,
        "max_dc_charge_kw": 60.0,
    },
    "Switch IeV4": {
        "battery_capacity_kwh": 32.2,
        "max_payload_kg": 1750.0,
        "base_efficiency_kwh_per_km": 0.245,
        "curb_weight_kg": 1720.0,
        "max_dc_charge_kw": 30.0,
    },
}


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in km between two WGS84 coordinates."""
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def road_distance_km(hub_a: str, hub_b: str) -> float:
    """Approximate urban road network distance (1.26x circuity factor) between Nagpur hubs."""
    if hub_a == hub_b:
        return 2.8  # intra-zone feeder loop
    a = NAGPUR_HUBS[hub_a]
    b = NAGPUR_HUBS[hub_b]
    straight = haversine_km(float(a["lat"]), float(a["lng"]), float(b["lat"]), float(b["lng"]))
    return round(straight * 1.26, 2)


def mahavitaran_tod_tariff_inr(hour: int) -> float:
    """Nagpur / MSEDCL-inspired EV commercial ToD tariff (INR/kWh)."""
    h = hour % 24
    if 0 <= h < 6 or 11 <= h < 16:
        return 5.40  # Solar surplus / night off-peak rebate
    if 18 <= h < 22:
        return 9.85  # Evening peak tariff
    return 7.35      # Standard commercial tariff


def nagpur_solar_generation_kw(hour: int, cloud_factor: float = 0.90, capacity_kw: float = 220.0) -> float:
    """Bell-shaped Nagpur rooftop PV output (6 AM to 6 PM IST)."""
    h = hour % 24
    if h < 6 or h > 18:
        return 0.0
    solar_norm = math.sin(math.pi * (h - 6) / 12.0) ** 1.35
    return round(max(0.0, capacity_kw * solar_norm * cloud_factor), 2)


def physics_energy_kwh(
    distance_km: float,
    vehicle_efficiency_kwh_per_km: float,
    payload_kg: float,
    max_payload_kg: float,
    avg_speed_kmph: float,
    traffic_condition: str = "moderate",
    road_gradient_pct: float = 0.0,
    temperature_c: float = 32.0,
    current_soc_pct: float = 80.0,
) -> float:
    """First-principles EV propulsion + auxiliary energy estimate (kWh)."""
    dist = max(0.1, float(distance_km))
    base_eff = max(0.05, float(vehicle_efficiency_kwh_per_km))
    max_p = max(100.0, float(max_payload_kg))
    load_ratio = max(0.0, min(1.35, float(payload_kg) / max_p))
    traffic_mult = TRAFFIC_MULTIPLIERS.get(traffic_condition, 1.14)

    # Aerodynamic drag increases above ~45 km/h; very low speed increases idle HVAC dwell time
    speed_delta = max(0.0, float(avg_speed_kmph) - 42.0)
    aero_factor = 1.0 + 0.00018 * (speed_delta ** 2)
    low_speed_aux = 1.0 + (0.08 if avg_speed_kmph < 20.0 else 0.0)

    # Payload adds ~18% consumption at full rated payload
    payload_factor = 1.0 + 0.18 * load_ratio

    # Grade penalty (partial regenerative recovery ~45% on downhill)
    grad = float(road_gradient_pct)
    grade_factor = 1.0 + (0.042 * grad if grad >= 0 else 0.021 * grad)
    grade_factor = max(0.72, min(1.45, grade_factor))

    # HVAC / thermal battery conditioning penalty away from 24 C
    temp_dev = abs(float(temperature_c) - 24.0)
    thermal_factor = 1.0 + 0.0055 * temp_dev

    # Mild internal resistance increase at very low SoC
    soc_factor = 1.03 if current_soc_pct < 25.0 else 1.0

    kwh = (
        dist
        * base_eff
        * payload_factor
        * traffic_mult
        * aero_factor
        * low_speed_aux
        * grade_factor
        * thermal_factor
        * soc_factor
    )
    return round(max(0.05, kwh), 4)


def physics_final_soc_pct(
    initial_soc_pct: float,
    battery_capacity_kwh: float,
    energy_consumed_kwh: float,
    charging_energy_kwh: float = 0.0,
    charging_efficiency: float = 0.92,
) -> float:
    """Physically bounded SoC balance in [0, 100]%."""
    cap = max(1.0, float(battery_capacity_kwh))
    net_delta_pct = ((float(charging_energy_kwh) * charging_efficiency) - float(energy_consumed_kwh)) / cap * 100.0
    return round(max(0.0, min(100.0, float(initial_soc_pct) + net_delta_pct)), 2)


def physics_eta_minutes(
    distance_km: float,
    avg_speed_kmph: float,
    traffic_condition: str = "moderate",
    delivery_priority: str = "normal",
    hour_of_day: int = 10,
    stop_duration_min: float = 12.0,
) -> float:
    """Physical travel + stop time baseline (minutes)."""
    speed = max(8.0, float(avg_speed_kmph)) * TRAFFIC_SPEED_FACTOR.get(traffic_condition, 0.84)
    # Nagpur peak rush hours (9-11 AM and 6-9 PM) slow urban corridors slightly more
    rush_factor = 1.14 if hour_of_day in (9, 10, 18, 19, 20) else 1.0
    drive_min = (max(0.1, float(distance_km)) / speed) * 60.0 * rush_factor
    overhead = PRIORITY_SERVICE_OVERHEAD_MIN.get(delivery_priority, 8.0)
    return round(max(3.0, drive_min + float(stop_duration_min) + overhead), 2)


def physics_charging_load_kw(
    hour_of_day: int,
    day_of_week: int,
    avg_fleet_soc_pct: float,
    fleet_utilization_pct: float,
    upcoming_deliveries_count: int,
    prev_hour_demand_kw: float,
    solar_generation_kw: float,
    electricity_tariff_inr_per_kwh: float,
) -> float:
    """Physics/schedule-informed depot charging load baseline (kW)."""
    soc_deficit = max(0.0, 88.0 - float(avg_fleet_soc_pct)) / 88.0
    dispatch_pressure = min(1.5, float(upcoming_deliveries_count) / 14.0)
    util_factor = 0.55 + 0.65 * (float(fleet_utilization_pct) / 100.0)
    tariff_sensitivity = max(0.55, 1.28 - 0.065 * float(electricity_tariff_inr_per_kwh))
    solar_bonus_kw = min(35.0, float(solar_generation_kw) * 0.25)
    weekend_factor = 0.82 if day_of_week in (5, 6) else 1.0
    # Overnight / midday charging windows drive natural baseline wave
    tod_base = 24.0 if (1 <= hour_of_day <= 5 or 12 <= hour_of_day <= 15) else 14.0
    est_kw = (
        0.42 * float(prev_hour_demand_kw)
        + 0.58 * ((tod_base + 115.0 * soc_deficit * dispatch_pressure * util_factor) * tariff_sensitivity * weekend_factor + solar_bonus_kw)
    )
    return round(max(4.0, min(260.0, est_kw)), 2)


def physics_battery_degradation_risk(
    soh_pct: float,
    deep_discharge_freq: float,
    fast_charging_freq: float,
    avg_temp_c: float,
    charging_cycles: float,
    battery_age_months: float,
) -> Tuple[float, str, List[str]]:
    """Heuristic LFP/NMC degradation stress risk index in [0.0, 1.0] (NOT clinical RUL)."""
    soh_loss_term = max(0.0, (100.0 - float(soh_pct)) / 25.0)
    deep_term = min(1.0, float(deep_discharge_freq) / 0.45)
    fast_term = min(1.0, float(fast_charging_freq) / 0.70)
    thermal_term = min(1.0, max(0.0, (float(avg_temp_c) - 30.0) / 16.0))
    cycle_term = min(1.0, float(charging_cycles) / 1800.0)
    age_term = min(1.0, float(battery_age_months) / 72.0)

    score = (
        0.30 * soh_loss_term
        + 0.22 * deep_term
        + 0.18 * fast_term
        + 0.14 * thermal_term
        + 0.10 * cycle_term
        + 0.06 * age_term
    )
    score = round(max(0.02, min(0.99, score)), 4)

    if score >= 0.62 or soh_pct < 82.0:
        category = "high"
    elif score >= 0.34 or soh_pct < 90.0:
        category = "moderate"
    else:
        category = "low"

    factors: List[str] = []
    if soh_pct < 90.0:
        factors.append(f"Reduced SoH ({soh_pct:.1f}%) increases internal impedance")
    if deep_discharge_freq >= 0.18:
        factors.append(f"Frequent deep discharges (<20% SoC ratio: {deep_discharge_freq:.2f})")
    if fast_charging_freq >= 0.35:
        factors.append(f"Elevated DC fast-charging share ({fast_charging_freq:.2f})")
    if avg_temp_c >= 36.0:
        factors.append(f"High Nagpur ambient/pack temperature ({avg_temp_c:.1f} C)")
    if charging_cycles >= 900:
        factors.append(f"Accumulated charge cycles ({int(charging_cycles)} cycles)")
    if battery_age_months >= 36:
        factors.append(f"Calendar aging ({int(battery_age_months)} months)")
    if not factors:
        factors.append("Operating within conservative thermal and DoD bounds")

    return score, category, factors

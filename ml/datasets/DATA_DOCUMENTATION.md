# VoltRoute AI — Dataset Documentation (`ml/datasets`)

## Overview & Provenance Disclosure

All datasets in `ml/datasets/` are generated deterministically (`RANDOM_SEED = 42`) using physics-based EV propulsion, thermal HVAC modeling, electrochemical taper heuristics, and Nagpur, Maharashtra logistics topology because continuous private commercial fleet telemetry logs for Nagpur (MIHAN, Sitabuldi, Hingna MIDC, Dharampeth, Wardha Road, Mankapur) are not publicly released as a single unified open dataset.

- **Synthetic / Physics-Based Simulation Disclosure**: All 4 datasets explicitly reflect documented engineering assumptions grounded in Indian commercial EV specifications (`Tata Ace EV`, `Euler HiLoad EV`, `Mahindra Treo Zor`, `Tata Ultra T.7 EV`, `Switch IeV4`), MSEDCL/Mahavitaran commercial Time-of-Day tariff slabs, and Nagpur Vidarbha ambient temperature regimes (16.5 C - 45.5 C).
- **Simulated Charging Demand Telemetry**: The `nagpur_charging_demand_*.csv` files carry a `simulated_telemetry = True` flag and are strictly split **chronologically** (first 70% train, next 15% validation, final 15% test) to eliminate future-to-past temporal leakage.
- **No Accuracy Fabrication**: Models are evaluated exclusively on held-out test partitions with exact measured metrics stored in `ml/evaluation/metrics.json`.

---

## 1. Nagpur EV Trips (`nagpur_ev_trips_*.csv` -> `energy_eta_*.csv`, 2,400 clean records)

Used by **Model 1 (EV Energy Consumption)** and **Model 3 (Delivery ETA)**.

| Column | Type | Unit | Engineering Source & Assumption |
| :--- | :--- | :--- | :--- |
| `trip_id` | string | ID | Unique trip identifier used for packet deduplication. |
| `timestamp` | ISO-8601 | UTC | Monotonically ordered dispatch timestamp (used for chronological split). |
| `origin_hub`, `destination_hub` | categorical | Hub name | One of 6 real Nagpur coordinates (`MIHAN`, `Sitabuldi`, `Hingna MIDC`, `Dharampeth`, `Wardha Road`, `Mankapur`). |
| `vehicle_model` | categorical | Model | Commercial EV fleet class (`Tata Ace EV`, `Euler HiLoad EV`, `Mahindra Treo Zor`, `Tata Ultra T.7 EV`, `Switch IeV4`). |
| `battery_capacity_kwh` | float | kWh | Manufacturer nominal pack energy (`7.37` to `62.5` kWh). |
| `current_soc_pct` | float | % | Pre-trip battery State of Charge (`24.0` to `96.0`%). |
| `payload_kg`, `max_payload_kg` | float | kg | Cargo weight carried vs. rated maximum payload (`550` to `3500` kg). |
| `distance_km` | float | km | Haversine distance * 1.26 urban circuity factor * multi-drop detour factor. |
| `avg_speed_kmph` | float | km/h | Corridor cruising speed adjusted for congestion tier. |
| `traffic_condition` | categorical | Tier | `low`, `moderate`, `heavy`, `severe` driven by hub base congestion & rush hour. |
| `road_gradient_pct` | float | % | Corridor elevation gradient (`~2%` missing in raw logs, imputed via median in pipeline). |
| `temperature_c` | float | C | Nagpur seasonal + diurnal ambient temperature (`~2%` missing in raw logs). |
| `vehicle_efficiency_kwh_per_km` | float | kWh/km | Base unloaded efficiency (`0.088` to `0.440` kWh/km). |
| `delivery_priority` | categorical | Tier | `normal`, `express`, `critical` affecting dispatch service overhead. |
| `hour_of_day` | int | 0-23 | Dispatch hour used for rush-hour congestion waves. |
| `stop_duration_min` | float | min | Loading/unloading dwell time at customer hub. |
| `energy_consumed_kwh` | float | kWh | **Target (Model 1)**: Propulsion + payload + aero drag + gradient + summer HVAC draw + regen saturation + sensor noise. |
| `delivery_duration_min` | float | min | **Target (Model 3)**: Travel time + central hub signal delay + stop dwell time. |

---

## 2. Nagpur SoC Sessions (`nagpur_soc_sessions_*.csv` -> `soc_*.csv`, 2,400 clean records)

Used by **Model 2 (Battery State of Charge Prediction)**.

| Column | Type | Unit | Engineering Source & Assumption |
| :--- | :--- | :--- | :--- |
| `initial_soc_pct` | float | % | Starting SoC prior to trip/charge event. |
| `battery_capacity_kwh` | float | kWh | Pack capacity. |
| `distance_km` | float | km | Trip distance executed. |
| `predicted_energy_kwh` | float | kWh | Upstream Model-1-like energy estimate (`~2%` missingness tested in raw). |
| `vehicle_efficiency_kwh_per_km` | float | kWh/km | Vehicle base efficiency. |
| `payload_kg` | float | kg | Cargo payload. |
| `traffic_multiplier` | float | ratio | `1.00`, `1.14`, `1.32`, or `1.54`. |
| `charging_energy_kwh` | float | kWh | Metered charger energy delivered (0 if trip-only). |
| `final_soc_pct` | float | % | **Target (Model 2)**: Post-event SoC accounting for high-SoC charging taper (>78% SoC) and heavy-load Peukert sag, bounded strictly within `[0.0, 100.0]%`. |

---

## 3. Nagpur Depot Charging Demand (`nagpur_charging_demand_*.csv` -> `charging_*.csv`, 2,160 hourly rows = 90 days)

Used by **Model 4 (Charging Demand Forecasting)**. **Clearly labelled as simulated operational telemetry**.

| Column | Type | Unit | Engineering Source & Assumption |
| :--- | :--- | :--- | :--- |
| `timestamp` | ISO-8601 | UTC | Sequential hourly intervals over 90 days (chronological split). |
| `hour_of_day`, `day_of_week` | int | Index | Calendar time indicators (`0-23`, `0-6`). |
| `avg_fleet_soc_pct` | float | % | Aggregate active fleet SoC at start of hour. |
| `fleet_utilization_pct` | float | % | Percentage of fleet actively routed on corridor tasks. |
| `upcoming_deliveries_count` | int | Count | Scheduled deliveries in upcoming 2-hour dispatch window. |
| `prev_hour_demand_kw` | float | kW | t-1 lagged depot charging load. |
| `rolling_3h_demand_kw` | float | kW | Mean depot charging load over [t-3, t-1]. |
| `solar_generation_kw` | float | kW | Nagpur rooftop PV output curve (220 kWp site array, weather attenuated). |
| `electricity_tariff_inr_per_kwh` | float | INR/kWh | MSEDCL Time-of-Day rates (`5.40` solar/night off-peak, `7.35` normal, `9.85` 6-10 PM peak). |
| `charging_load_kw` | float | kW | **Target (Model 4)**: Total site charging load in kW responding to tariff arbitrage & solar valleys. |

---

## 4. Battery Health / Degradation Risk (`nagpur_battery_health_*.csv` -> `battery_health_*.csv`, 1,600 records)

Used by **Model 5 (Battery Degradation Risk)**. **Disclaimer**: Models empirical operational stress risk indicators, **NOT clinical electrochemical Remaining Useful Life (RUL)** diagnostics.

| Column | Type | Unit | Engineering Source & Assumption |
| :--- | :--- | :--- | :--- |
| `soh_pct` | float | % | Reported BMS State of Health (`71.0% - 100.0%`). |
| `deep_discharge_freq` | float | ratio | Fraction of trips terminating below 20% SoC (`0.01 - 0.55`). |
| `fast_charging_freq` | float | ratio | Fraction of charging sessions using high-C DC fast chargers (`0.02 - 0.78`). |
| `avg_temp_c` | float | C | Average battery operating temperature in Nagpur climate (`22.0 - 45.0 C`). |
| `charging_cycles` | int | Cycles | Equivalent full cycles accumulated (`25 - 2,200`). |
| `battery_age_months` | int | Months | Pack calendar age (`2 - 65` months). |
| `degradation_risk_score` | float | 0-1 | **Regression Target**: Composite operational fade/stress risk score. |
| `risk_category` | categorical | Class | **Classification Target**: `low`, `moderate`, or `high` stress tier. |

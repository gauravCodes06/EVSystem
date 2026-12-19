# VoltRoute AI — Sustainable EV Fleet Scheduling & Energy Management

**Hackathon**: Technex-26 CSI Hackathon · Problem Statement R2  
**Location Context**: Nagpur, Maharashtra, India (`MIHAN`, `Sitabuldi`, `Hingna MIDC`, `Dharampeth`, `Wardha Road`, `Mankapur`)

VoltRoute AI combines a multi-model scikit-learn **Machine Learning pipeline**, a physics-grounded **constrained optimization engine**, a reproducible **10-EV Nagpur simulation**, and a **FastAPI + Vanilla Web Workspace** with automatic client-side Physics Fallback when offline.

---

## Architecture

```text
ml/
  datasets/
    generate_datasets.py       # Physics + Nagpur logistics dataset generator
    DATA_DOCUMENTATION.md      # Full feature provenance & synthetic disclosures
    raw/ cleaned/ splits/      # CSV partitions (chronological for time-series)
  preprocessing/
    pipelines.py               # Imputation, dedup, outlier bounds, DomainFeatureEngineer
  training/
    train_energy_model.py      # Model 1: Energy Consumption (kWh)
    train_soc_model.py         # Model 2: Battery SoC (%)
    train_eta_model.py         # Model 3: Delivery ETA (min)
    train_charging_model.py    # Model 4: Chronological Charging Load (kW)
    train_battery_health_model.py # Model 5: Degradation Risk Score & Tier
    run_all.py                 # End-to-end training orchestrator
  models/                      # Saved .joblib pipelines
  evaluation/                  # Saved real held-out metrics JSON + confusion matrices
  inference/predictor.py       # Thread-safe ML loader, physical bounds & drift telemetry
database/                      # SQLAlchemy ORM & 10-EV Nagpur seed data
schemas/                       # Pydantic v2 strict input validation schemas
services/
  routing_graph.py             # NetworkX Nagpur corridor Dijkstra & rescue routing
  optimizer.py                 # Hybrid ML + 8 hard-constraint dispatch & charging optimizer
  simulator.py                 # Reproducible Nagpur ticks, solar, tariffs & disruptions
routers/                       # FastAPI REST endpoints (/api/ml/*, /api/vehicles, etc.)
optimizer.js & src/utils/optimizer.ts # Client-side Physics Fallback optimizer
main.py                        # FastAPI server hosting API + Web Workspace UI
start.ps1                      # Single-command startup workflow
```

---

## Setup & Installation

```powershell
python -m pip install -r requirements.txt
python -m pip install -r ml/requirements.txt
```

---

## Dataset Generation & ML Training

Train every model individually or all five sequentially:

```powershell
python ml/datasets/generate_datasets.py
python ml/training/train_energy_model.py
python ml/training/train_soc_model.py
python ml/training/train_eta_model.py
python ml/training/train_charging_model.py
python ml/training/train_battery_health_model.py
```

Or run all at once:

```powershell
python ml/training/run_all.py
```

### Measured Held-Out Test Results (`ml/evaluation/metrics.json`)

| Model | Selected Algorithm | Splits (Train / Val / Test) | Held-Out Test Metrics | Physics Baseline Comparison |
| :--- | :--- | :--- | :--- | :--- |
| **Energy Consumption** | `GradientBoostingRegressor` | 1,680 / 360 / 360 | MAE `0.1669 kWh`, RMSE `0.2959`, R2 `0.9859` | MAE `0.1787 kWh`, R2 `0.9888` |
| **Battery SoC** | `HistGradientBoostingRegressor` | 1,680 / 360 / 360 | MAE `1.3584%`, RMSE `2.7372%`, R2 `0.9903` | MAE `0.6919%`, R2 `0.9953` |
| **Delivery ETA** | `GradientBoostingRegressor` | 1,680 / 360 / 360 | MAE `2.4266 min`, RMSE `3.2789`, R2 `0.9683` | MAE `3.2606 min`, R2 `0.9547` |
| **Charging Demand** *(sim)* | `GradientBoostingRegressor` | 1,512 / 324 / 324 (chronological) | MAE `2.9213 kW`, RMSE `3.9732`, R2 `0.9912` | MAE `6.8263 kW`, R2 `0.9481` |
| **Battery Risk** | `Ridge` + `RandomForestClassifier` | 1,120 / 240 / 240 (stratified) | Score MAE `0.0172`, R2 `0.9757`; Tier Acc `90.83%`, F1 `0.9081` | — |

> **Disclosures**: Charging demand forecasting uses simulated chronological Nagpur depot telemetry (`simulated_telemetry = True`). Battery risk estimation scores operational stress factors and does **not** substitute for clinical cell Remaining Useful Life (RUL) lab diagnostics. Production models never auto-retrain on unverified simulation outputs.

---

## Single-Command Application Startup

```powershell
.\start.ps1
```

Or manually:

```powershell
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

- **Command Center**: <http://127.0.0.1:8000/file.html>
- **Smart Delivery Optimizer**: <http://127.0.0.1:8000/deliveries.html>
- **Live Nagpur Fleet Map & Stations**: <http://127.0.0.1:8000/stations.html>
- **Charging Scheduler**: <http://127.0.0.1:8000/charging.html>
- **Analytics & ML Monitoring**: <http://127.0.0.1:8000/analytics.html>
- **Reports & Exports**: <http://127.0.0.1:8000/reports.html>
- **Interactive OpenAPI Docs**: <http://127.0.0.1:8000/docs>

---

## Automated Testing

```powershell
python -m pytest tests -v
node --check optimizer.js
node --check app.js
node --check stations-map.js
```

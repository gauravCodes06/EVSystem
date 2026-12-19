# EcoFleet AI Backend

**Problem Statement:** R2 — Sustainable EV Fleet Scheduling and Energy Utilization Management

A FastAPI backend that optimizes:
1. Electric vehicle assignments
2. Delivery routes (Capacitated EVRP with Time Windows via **Google OR-Tools** + **NetworkX**)
3. Battery energy consumption (with payload weight penalty)
4. Charging station allocation (cost, detour distance, renewable energy share, port availability)
5. Charging schedules (with CC-CV taper estimation)
6. Fleet energy efficiency & CO₂ savings vs. diesel baseline
7. Delivery completion times

## Folder Structure

```text
ecofleet-backend/
├── main.py                  # FastAPI app entrypoint, CORS, startup seeding
├── requirements.txt         # Python dependencies
├── .env.example             # Environment variable template
├── README.md
├── database/
│   ├── __init__.py
│   ├── connection.py        # SQLAlchemy engine (SQLite default, PostgreSQL-ready)
│   ├── models.py            # Depot, Vehicle, Delivery, ChargingStation, ChargingSchedule, OptimizationRun, RoutePlan
│   └── seed.py              # Sample Varanasi/IIT-BHU hackathon dataset
├── schemas/
│   ├── __init__.py
│   ├── vehicle.py
│   ├── delivery.py
│   ├── charging.py
│   └── optimization.py
├── routers/
│   ├── __init__.py
│   ├── vehicles.py          # /api/depots, /api/vehicles
│   ├── deliveries.py        # /api/deliveries
│   ├── charging.py          # /api/charging/stations, /api/charging/schedules
│   ├── optimization.py      # /api/optimization/run, /runs, /latest
│   └── analytics.py         # /api/analytics/dashboard, /api/admin/seed
├── services/
│   ├── __init__.py
│   ├── energy_model.py      # Distance, energy, charging duration, CO₂ & efficiency score
│   ├── routing_graph.py     # NetworkX road graph and distance/time matrices
│   └── optimizer.py         # Google OR-Tools CVRPTW + charging station insertion
└── tests/
    ├── __init__.py
    ├── conftest.py
    ├── test_api.py
    └── test_optimizer.py
```

## Quick Start

```bash
cd ecofleet-backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Install dependencies:
pip install -r requirements.txt
# Optional: copy env config
copy .env.example .env
# Start API server:
uvicorn main:app --reload
```

- **Swagger UI:** `http://127.0.0.1:8000/docs`
- **ReDoc:** `http://127.0.0.1:8000/redoc`
- **Health Check:** `http://127.0.0.1:8000/health`

## Running Tests

```bash
pytest -v
```

## Switching from SQLite to PostgreSQL

Update `DATABASE_URL` in `.env`:

```env
DATABASE_URL=postgresql+psycopg2://postgres:password@localhost:5432/ecofleet
```

Install `psycopg2-binary` and restart the server. No model or router changes are needed.

## Key API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/vehicles` | List EVs with computed `estimated_range_km` |
| `POST` | `/api/vehicles` | Add an EV |
| `GET` | `/api/deliveries` | List deliveries (filter by `status`, `priority`) |
| `POST` | `/api/deliveries` | Create a delivery |
| `GET` | `/api/charging/stations` | List charging stations |
| `POST` | `/api/charging/schedules` | Manually schedule an EV charging session |
| `POST` | `/api/optimization/run` | Run OR-Tools EV fleet & charging optimization |
| `GET` | `/api/optimization/latest` | Get latest optimization run with routes & charging plan |
| `GET` | `/api/analytics/dashboard` | KPIs for the React.js dashboard |
| `POST` | `/api/admin/seed?force=true` | Reset and re-seed sample hackathon data |

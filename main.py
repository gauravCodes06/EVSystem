"""VoltRoute AI - FastAPI Backend & Static UI Server."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from database.connection import SessionLocal, init_db
from database.seed import seed_sample_data
from ml.inference.predictor import predictor
from routers import analytics, charging, deliveries, maintenance, ml, optimization, simulation, vehicles

load_dotenv()

APP_NAME = os.getenv("APP_NAME", "VoltRoute AI")
APP_VERSION = os.getenv("APP_VERSION", "2.0.0-nagpur")
SEED_SAMPLE_DATA = os.getenv("SEED_SAMPLE_DATA", "true").lower() in ("true", "1", "yes")
BASE_DIR = Path(__file__).resolve().parent
PUBLIC_WEB_EXTS = {".html", ".css", ".js", ".svg", ".png", ".ico"}

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173,http://127.0.0.1:8000,http://localhost:8000",
    ).split(",")
    if origin.strip()
]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite schema, preload trained ML models, and seed 10-EV Nagpur state."""
    predictor.reload()
    init_db()
    if SEED_SAMPLE_DATA:
        db = SessionLocal()
        try:
            seed_sample_data(db, force=False)
        finally:
            db.close()
    yield


app = FastAPI(
    title=APP_NAME,
    version=APP_VERSION,
    description="Sustainable EV Fleet Scheduling, ML Inference & Energy Optimization API (Nagpur R2)",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ml.router)
app.include_router(vehicles.router)
app.include_router(deliveries.router)
app.include_router(charging.router)
app.include_router(optimization.router)
app.include_router(analytics.router)
app.include_router(maintenance.router)
app.include_router(simulation.router)


@app.get("/health", tags=["System"])
def health_check():
    ml_status = predictor.get_status()
    return {
        "status": "healthy",
        "app": APP_NAME,
        "version": APP_VERSION,
        "ml_service_status": ml_status["service_status"],
        "loaded_models": sum(1 for m in ml_status["models"] if m["available"]),
    }


@app.get("/api/info", tags=["System"])
def api_info():
    return {
        "app": APP_NAME,
        "version": APP_VERSION,
        "status": "ok",
        "docs_url": "/docs",
        "health_url": "/health",
    }


@app.get("/", include_in_schema=False)
def serve_index():
    index_file = BASE_DIR / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return {"app": APP_NAME, "version": APP_VERSION, "status": "ok", "docs_url": "/docs"}


@app.get("/{asset_path:path}", include_in_schema=False)
def serve_public_web_assets(asset_path: str):
    """Serve only whitelisted frontend static files without exposing backend code or secrets."""
    rel = Path(asset_path)
    if rel.is_absolute() or ".." in rel.parts or len(rel.parts) != 1:
        raise HTTPException(status_code=404, detail="Not found")
    if rel.suffix.lower() not in PUBLIC_WEB_EXTS:
        raise HTTPException(status_code=404, detail="Not found")
    target = BASE_DIR / rel.name
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(target)

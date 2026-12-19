"""EcoFleet AI - FastAPI Backend Entrypoint."""

import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from database.connection import SessionLocal, init_db
from database.seed import seed_sample_data
from routers import analytics, charging, deliveries, optimization, vehicles

load_dotenv()

APP_NAME = os.getenv("APP_NAME", "EcoFleet AI")
APP_VERSION = os.getenv("APP_VERSION", "1.0.0")
SEED_SAMPLE_DATA = os.getenv("SEED_SAMPLE_DATA", "true").lower() in ("true", "1", "yes")
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database schema and seed sample hackathon data on startup."""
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
    description=(
        "Sustainable EV Fleet Scheduling and Energy Utilization Management API. "
        "Optimizes vehicle assignments, delivery routes, battery consumption, "
        "charging station allocation, and charging schedules using Google OR-Tools and NetworkX."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(vehicles.router)
app.include_router(deliveries.router)
app.include_router(charging.router)
app.include_router(optimization.router)
app.include_router(analytics.router)


@app.get("/", tags=["Health"])
def root():
    return {
        "app": APP_NAME,
        "version": APP_VERSION,
        "status": "running",
        "docs_url": "/docs",
    }


@app.get("/health", tags=["Health"])
def health_check():
    return {"status": "healthy"}

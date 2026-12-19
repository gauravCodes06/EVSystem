"""ML inference and model monitoring API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from ml.inference.predictor import predictor
from schemas.ml import (
    BatteryRiskRequest,
    ForecastChargingRequest,
    PredictEnergyRequest,
    PredictETARequest,
    PredictSoCRequest,
)

router = APIRouter(prefix="/api/ml", tags=["Machine Learning"])


@router.post("/predict-energy")
def api_predict_energy(payload: PredictEnergyRequest):
    if payload.payload_kg > payload.max_payload_kg * 1.25:
        raise HTTPException(status_code=422, detail="Payload exceeds physical maximum rated tolerance")
    return predictor.predict_energy(**payload.model_dump())


@router.post("/predict-soc")
def api_predict_soc(payload: PredictSoCRequest):
    return predictor.predict_soc(**payload.model_dump())


@router.post("/predict-eta")
def api_predict_eta(payload: PredictETARequest):
    return predictor.predict_eta(**payload.model_dump())


@router.post("/forecast-charging")
def api_forecast_charging(payload: ForecastChargingRequest):
    return predictor.forecast_charging(**payload.model_dump())


@router.post("/battery-risk")
def api_battery_risk(payload: BatteryRiskRequest):
    return predictor.predict_battery_risk(**payload.model_dump())


@router.get("/model-status")
def api_model_status():
    return predictor.get_status()


@router.get("/model-metrics")
def api_model_metrics():
    metrics = predictor.get_metrics()
    if not metrics or not metrics.get("models"):
        raise HTTPException(status_code=404, detail="Model evaluation metrics file not found")
    return metrics

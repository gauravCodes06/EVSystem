"""Pydantic schemas for ML inference and model monitoring endpoints."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class PredictEnergyRequest(BaseModel):
    distance_km: float = Field(..., gt=0.0, le=300.0)
    vehicle_model: str = Field(..., min_length=2, max_length=64)
    battery_capacity_kwh: float = Field(..., gt=1.0, le=300.0)
    current_soc_pct: float = Field(..., ge=0.0, le=100.0)
    payload_kg: float = Field(..., ge=0.0, le=10000.0)
    max_payload_kg: float = Field(..., gt=0.0, le=10000.0)
    avg_speed_kmph: float = Field(..., ge=5.0, le=110.0)
    traffic_condition: Literal["low", "moderate", "heavy", "severe"] = "moderate"
    road_gradient_pct: float = Field(0.0, ge=-15.0, le=15.0)
    temperature_c: float = Field(32.0, ge=-10.0, le=60.0)
    vehicle_efficiency_kwh_per_km: float = Field(0.165, ge=0.04, le=1.5)


class PredictSoCRequest(BaseModel):
    initial_soc_pct: float = Field(..., ge=0.0, le=100.0)
    battery_capacity_kwh: float = Field(..., gt=1.0, le=300.0)
    distance_km: float = Field(..., ge=0.0, le=300.0)
    predicted_energy_kwh: float = Field(..., ge=0.0, le=300.0)
    vehicle_efficiency_kwh_per_km: float = Field(0.165, ge=0.04, le=1.5)
    payload_kg: float = Field(..., ge=0.0, le=10000.0)
    traffic_multiplier: float = Field(1.14, ge=0.8, le=2.5)
    charging_energy_kwh: float = Field(0.0, ge=0.0, le=300.0)


class PredictETARequest(BaseModel):
    distance_km: float = Field(..., gt=0.0, le=300.0)
    avg_speed_kmph: float = Field(..., ge=5.0, le=110.0)
    traffic_condition: Literal["low", "moderate", "heavy", "severe"] = "moderate"
    delivery_priority: Literal["normal", "express", "critical"] = "normal"
    vehicle_model: str = Field("Tata Ace EV", min_length=2, max_length=64)
    hour_of_day: int = Field(10, ge=0, le=23)
    stop_duration_min: float = Field(10.0, ge=0.0, le=120.0)


class ForecastChargingRequest(BaseModel):
    hour_of_day: int = Field(..., ge=0, le=23)
    day_of_week: int = Field(..., ge=0, le=6)
    avg_fleet_soc_pct: float = Field(..., ge=0.0, le=100.0)
    fleet_utilization_pct: float = Field(..., ge=0.0, le=100.0)
    upcoming_deliveries_count: int = Field(..., ge=0, le=200)
    prev_hour_demand_kw: float = Field(..., ge=0.0, le=500.0)
    rolling_3h_demand_kw: float = Field(..., ge=0.0, le=500.0)
    solar_generation_kw: float = Field(..., ge=0.0, le=500.0)
    electricity_tariff_inr_per_kwh: float = Field(..., ge=1.0, le=30.0)


class BatteryRiskRequest(BaseModel):
    soh_pct: float = Field(..., ge=40.0, le=100.0)
    deep_discharge_freq: float = Field(..., ge=0.0, le=1.0)
    fast_charging_freq: float = Field(..., ge=0.0, le=1.0)
    avg_temp_c: float = Field(..., ge=0.0, le=65.0)
    charging_cycles: float = Field(..., ge=0.0, le=10000.0)
    battery_age_months: float = Field(..., ge=0.0, le=240.0)

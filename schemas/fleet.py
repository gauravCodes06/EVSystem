"""Pydantic schemas for Fleet, Deliveries, Charging, Optimization, Simulation, and Reports."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field


class VehicleCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=32)
    name: str = Field(..., min_length=2, max_length=64)
    vehicle_model: str = Field("Tata Ace EV", min_length=2, max_length=64)
    hub: str = Field("MIHAN", min_length=2, max_length=48)
    status: Literal["idle", "en-route", "charging", "maintenance", "rescue-needed"] = "idle"
    soc_pct: float = Field(85.0, ge=0.0, le=100.0)
    soh_pct: float = Field(96.0, ge=50.0, le=100.0)
    battery_capacity_kwh: Optional[float] = Field(None, gt=1.0, le=300.0)
    max_payload_kg: Optional[float] = Field(None, gt=50.0, le=10000.0)
    efficiency_kwh_per_km: Optional[float] = Field(None, gt=0.04, le=1.5)
    deep_discharge_freq: float = Field(0.05, ge=0.0, le=1.0)
    fast_charging_freq: float = Field(0.20, ge=0.0, le=1.0)
    avg_temp_c: float = Field(33.5, ge=5.0, le=60.0)
    charging_cycles: int = Field(180, ge=0, le=10000)
    battery_age_months: int = Field(12, ge=0, le=240)
    assigned_route: Optional[str] = None


class VehicleUpdate(BaseModel):
    status: Optional[Literal["idle", "en-route", "charging", "maintenance", "rescue-needed"]] = None
    hub: Optional[str] = None
    soc_pct: Optional[float] = Field(None, ge=0.0, le=100.0)
    soh_pct: Optional[float] = Field(None, ge=50.0, le=100.0)
    assigned_route: Optional[str] = None


class DeliveryCreate(BaseModel):
    code: Optional[str] = Field(None, min_length=2, max_length=32)
    origin_hub: str = Field(..., min_length=2, max_length=48)
    destination_hub: str = Field(..., min_length=2, max_length=48)
    distance_km: Optional[float] = Field(None, gt=0.0, le=300.0)
    payload_kg: float = Field(..., gt=0.0, le=5000.0)
    priority: Literal["normal", "express", "critical"] = "normal"
    deadline_minutes: float = Field(60.0, gt=5.0, le=480.0)
    auto_assign: bool = True


class ChargingSessionCreate(BaseModel):
    vehicle_code: str = Field(..., min_length=2, max_length=32)
    station_code: str = Field("CHG-MIHAN", min_length=2, max_length=32)
    target_soc_pct: float = Field(85.0, ge=25.0, le=100.0)
    start_hour: Optional[int] = Field(None, ge=0, le=23)


class MaintenanceCreate(BaseModel):
    vehicle_code: str = Field(..., min_length=2, max_length=32)
    issue: str = Field(..., min_length=4, max_length=160)
    severity: Literal["low", "medium", "high", "critical"] = "medium"
    due_date: str = Field("Today", min_length=2, max_length=24)


class RoadFeedbackCreate(BaseModel):
    hub: str = Field("Sitabuldi", min_length=2, max_length=48)
    location_name: str = Field(..., min_length=2, max_length=96)
    lat: float = Field(21.1458, ge=18.0, le=24.0)
    lng: float = Field(79.0806, ge=76.0, le=82.0)
    condition: str = Field(..., min_length=2, max_length=32)
    note: str = Field(..., min_length=3, max_length=400)


class DispatchOptimizeRequest(BaseModel):
    delivery_id: Optional[int] = None
    origin_hub: Optional[str] = None
    destination_hub: Optional[str] = None
    distance_km: Optional[float] = Field(None, gt=0.0, le=300.0)
    payload_kg: Optional[float] = Field(None, gt=0.0, le=5000.0)
    priority: Literal["normal", "express", "critical"] = "normal"
    deadline_minutes: float = Field(65.0, gt=5.0, le=480.0)
    traffic_condition: Optional[Literal["low", "moderate", "heavy", "severe"]] = None


class DisruptionRequest(BaseModel):
    kind: Literal["charger_fault", "traffic_surge", "peak_tariff", "low_battery_emergency", "restore_nominal"]
    station_code: Optional[str] = None
    vehicle_code: Optional[str] = None

"""SQLAlchemy ORM models for VoltRoute AI Nagpur EV Fleet system."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text

from database.connection import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(32), unique=True, nullable=False, index=True)
    name = Column(String(64), nullable=False)
    vehicle_model = Column(String(64), nullable=False)
    status = Column(String(24), nullable=False, default="idle")
    hub = Column(String(48), nullable=False, default="MIHAN")
    lat = Column(Float, nullable=False, default=21.0583)
    lng = Column(Float, nullable=False, default=79.0264)
    soc_pct = Column(Float, nullable=False, default=80.0)
    soh_pct = Column(Float, nullable=False, default=94.0)
    battery_capacity_kwh = Column(Float, nullable=False, default=21.3)
    max_payload_kg = Column(Float, nullable=False, default=600.0)
    efficiency_kwh_per_km = Column(Float, nullable=False, default=0.165)
    deep_discharge_freq = Column(Float, nullable=False, default=0.06)
    fast_charging_freq = Column(Float, nullable=False, default=0.22)
    avg_temp_c = Column(Float, nullable=False, default=33.0)
    charging_cycles = Column(Integer, nullable=False, default=280)
    battery_age_months = Column(Integer, nullable=False, default=14)
    predicted_range_km = Column(Float, nullable=False, default=95.0)
    degradation_risk_score = Column(Float, nullable=False, default=0.18)
    degradation_risk_category = Column(String(16), nullable=False, default="low")
    assigned_route = Column(String(96), nullable=False, default="Standby at MIHAN")
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)


class ChargingStation(Base):
    __tablename__ = "charging_stations"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(32), unique=True, nullable=False)
    name = Column(String(96), nullable=False)
    hub = Column(String(48), nullable=False)
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)
    total_ports = Column(Integer, nullable=False, default=2)
    available_ports = Column(Integer, nullable=False, default=2)
    max_power_kw = Column(Float, nullable=False, default=60.0)
    solar_capacity_kw = Column(Float, nullable=False, default=45.0)
    status = Column(String(24), nullable=False, default="online")
    tariff_inr_per_kwh = Column(Float, nullable=False, default=5.40)


class ChargingSession(Base):
    __tablename__ = "charging_sessions"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)
    station_id = Column(Integer, ForeignKey("charging_stations.id"), nullable=False)
    bay_label = Column(String(32), nullable=False)
    port_type = Column(String(32), nullable=False, default="CCS2 DC Fast")
    status = Column(String(24), nullable=False, default="scheduled")
    start_hour = Column(Integer, nullable=False, default=13)
    target_soc_pct = Column(Float, nullable=False, default=85.0)
    planned_energy_kwh = Column(Float, nullable=False, default=12.0)
    estimated_cost_inr = Column(Float, nullable=False, default=65.0)
    solar_share_pct = Column(Float, nullable=False, default=55.0)
    rationale = Column(Text, nullable=False, default="Midday solar + off-peak arbitrage")
    created_at = Column(DateTime, default=_utcnow)


class Delivery(Base):
    __tablename__ = "deliveries"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(32), unique=True, nullable=False, index=True)
    origin_hub = Column(String(48), nullable=False)
    destination_hub = Column(String(48), nullable=False)
    distance_km = Column(Float, nullable=False)
    payload_kg = Column(Float, nullable=False)
    priority = Column(String(16), nullable=False, default="normal")
    deadline_minutes = Column(Float, nullable=False, default=75.0)
    status = Column(String(24), nullable=False, default="pending")
    assigned_vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=True)
    predicted_energy_kwh = Column(Float, nullable=True)
    predicted_final_soc_pct = Column(Float, nullable=True)
    predicted_eta_min = Column(Float, nullable=True)
    actual_energy_kwh = Column(Float, nullable=True)
    decision_explanation = Column(Text, nullable=False, default="Pending hybrid optimization")
    created_at = Column(DateTime, default=_utcnow)


class MaintenanceTicket(Base):
    __tablename__ = "maintenance_tickets"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)
    issue = Column(String(160), nullable=False)
    severity = Column(String(16), nullable=False, default="medium")
    due_date = Column(String(24), nullable=False, default="Today")
    status = Column(String(24), nullable=False, default="open")
    created_at = Column(DateTime, default=_utcnow)


class SimulationState(Base):
    __tablename__ = "simulation_state"

    id = Column(Integer, primary_key=True)
    sim_hour = Column(Integer, nullable=False, default=13)
    day_of_week = Column(Integer, nullable=False, default=2)
    traffic_level = Column(String(24), nullable=False, default="moderate")
    ambient_temp_c = Column(Float, nullable=False, default=37.5)
    solar_cloud_factor = Column(Float, nullable=False, default=0.92)
    grid_peak_override = Column(Integer, nullable=False, default=0)  # 0/1 bool
    total_simulated_kwh = Column(Float, nullable=False, default=142.8)
    total_predicted_kwh = Column(Float, nullable=False, default=139.4)
    total_cost_inr = Column(Float, nullable=False, default=892.5)
    baseline_unoptimized_cost_inr = Column(Float, nullable=False, default=1240.0)
    co2_avoided_kg = Column(Float, nullable=False, default=118.4)
    deliveries_completed = Column(Integer, nullable=False, default=14)
    alerts_json = Column(Text, nullable=False, default="[]")
    last_tick_note = Column(String(256), nullable=False, default="Nagpur fleet online at MIHAN & corridor hubs (simulated telemetry)")
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)


class RoadFeedback(Base):
    __tablename__ = "road_feedback"

    id = Column(Integer, primary_key=True, index=True)
    hub = Column(String(48), nullable=False)
    location_name = Column(String(96), nullable=False)
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)
    condition = Column(String(32), nullable=False)
    note = Column(Text, nullable=False)
    created_at = Column(DateTime, default=_utcnow)

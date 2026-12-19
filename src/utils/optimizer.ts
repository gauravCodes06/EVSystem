/**
 * VoltRoute AI — Hybrid Constrained Delivery & Charging Optimizer (TypeScript Source)
 * Enforces all 8 hard constraints and weighted multi-objective scoring.
 * Runtime browser mirror is served at /optimizer.js alongside FastAPI /api/optimization/*.
 */

export type TrafficLevel = "low" | "moderate" | "heavy" | "severe";
export type DeliveryPriority = "normal" | "express" | "critical";

export interface VehicleCandidateInput {
  id: number;
  code: string;
  name: string;
  vehicle_model: string;
  status: string;
  hub: string;
  soc_pct: number;
  soh_pct: number;
  battery_capacity_kwh: number;
  max_payload_kg: number;
  efficiency_kwh_per_km: number;
  degradation_risk_score?: number;
  degradation_risk_category?: string;
}

export interface DeliveryConstraintInput {
  origin_hub: string;
  destination_hub: string;
  distance_km: number;
  payload_kg: number;
  priority: DeliveryPriority;
  deadline_minutes: number;
}

export interface CandidateEvaluation {
  vehicle_code: string;
  vehicle_model: string;
  predicted_energy_kwh: number;
  predicted_final_soc_pct: number;
  predicted_eta_min: number;
  estimated_cost_inr: number;
  suitability_score: number;
  feasible: boolean;
  rejection_reasons: string[];
  source: "ml_model" | "physics_fallback";
}

export const MIN_BATTERY_RESERVE_PCT = 20.0;

export const TRAFFIC_MULTIPLIERS: Record<TrafficLevel, number> = {
  low: 1.0,
  moderate: 1.14,
  heavy: 1.32,
  severe: 1.54,
};

export const TRAFFIC_SPEED_FACTOR: Record<TrafficLevel, number> = {
  low: 1.0,
  moderate: 0.84,
  heavy: 0.65,
  severe: 0.48,
};

export function physicsEnergyEstimateKwh(
  distanceKm: number,
  efficiencyKwhPerKm: number,
  payloadKg: number,
  maxPayloadKg: number,
  traffic: TrafficLevel = "moderate",
  tempC = 35.0
): number {
  const loadRatio = Math.max(0, Math.min(1.25, payloadKg / Math.max(100, maxPayloadKg)));
  const mult = TRAFFIC_MULTIPLIERS[traffic] ?? 1.14;
  const thermal = 1.0 + 0.0055 * Math.abs(tempC - 24.0);
  return Number((Math.max(0.1, distanceKm) * efficiencyKwhPerKm * (1 + 0.18 * loadRatio) * mult * thermal).toFixed(3));
}

export function physicsFinalSocPct(
  initialSocPct: number,
  capacityKwh: number,
  energyKwh: number,
  chargingKwh = 0
): number {
  const netPct = ((chargingKwh * 0.92 - energyKwh) / Math.max(1, capacityKwh)) * 100.0;
  return Number(Math.max(0, Math.min(100, initialSocPct + netPct)).toFixed(2));
}

export function physicsEtaMinutes(
  distanceKm: number,
  avgSpeedKmph: number,
  traffic: TrafficLevel = "moderate",
  priority: DeliveryPriority = "normal"
): number {
  const effSpeed = Math.max(8, avgSpeedKmph) * (TRAFFIC_SPEED_FACTOR[traffic] ?? 0.84);
  const overhead = priority === "critical" ? 9 : priority === "express" ? 12 : 16;
  return Number(((distanceKm / effSpeed) * 60.0 + overhead).toFixed(1));
}

export function evaluateCandidateFallback(
  vehicle: VehicleCandidateInput,
  delivery: DeliveryConstraintInput,
  tariffInr = 7.35,
  traffic: TrafficLevel = "moderate",
  tempC = 35.0
): CandidateEvaluation {
  const rejections: string[] = [];
  if (vehicle.status !== "idle") {
    rejections.push(`Vehicle status is '${vehicle.status}' (must be idle)`);
  }
  if (delivery.payload_kg > vehicle.max_payload_kg) {
    rejections.push(`Payload ${delivery.payload_kg} kg exceeds max ${vehicle.max_payload_kg} kg`);
  }

  const predEnergy = physicsEnergyEstimateKwh(
    delivery.distance_km,
    vehicle.efficiency_kwh_per_km,
    Math.min(delivery.payload_kg, vehicle.max_payload_kg),
    vehicle.max_payload_kg,
    traffic,
    tempC
  );
  const predFinalSoc = physicsFinalSocPct(vehicle.soc_pct, vehicle.battery_capacity_kwh, predEnergy, 0);
  const predEta = physicsEtaMinutes(
    delivery.distance_km,
    vehicle.vehicle_model === "Mahindra Treo Zor" ? 27 : 34,
    traffic,
    delivery.priority
  );

  if (vehicle.soc_pct < MIN_BATTERY_RESERVE_PCT) {
    rejections.push(`Current SoC ${vehicle.soc_pct}% below 20% safety reserve`);
  }
  if (predFinalSoc < MIN_BATTERY_RESERVE_PCT) {
    rejections.push(`Predicted post-trip SoC ${predFinalSoc}% drops below 20% safety reserve`);
  }
  if (predEnergy > vehicle.battery_capacity_kwh * 0.9) {
    rejections.push(`Predicted trip draw ${predEnergy} kWh exceeds pack headroom`);
  }
  if (predEta > delivery.deadline_minutes) {
    rejections.push(`ETA ${predEta} min exceeds ${delivery.deadline_minutes} min deadline`);
  }

  const estCost = Number((predEnergy * tariffInr).toFixed(2));
  const riskScore = vehicle.degradation_risk_score ?? 0.25;
  const objective =
    0.30 * Math.min(1, predEnergy / 25) +
    0.22 * Math.min(1, estCost / 200) +
    0.20 * Math.min(1, predEta / Math.max(15, delivery.deadline_minutes)) +
    0.18 * riskScore +
    0.10 * Math.max(0, 1 - delivery.payload_kg / Math.max(100, vehicle.max_payload_kg)) * 0.45;
  const score = rejections.length === 0 ? Number(Math.max(1, (1 - Math.min(0.95, objective)) * 100).toFixed(2)) : 0;

  return {
    vehicle_code: vehicle.code,
    vehicle_model: vehicle.vehicle_model,
    predicted_energy_kwh: predEnergy,
    predicted_final_soc_pct: predFinalSoc,
    predicted_eta_min: predEta,
    estimated_cost_inr: estCost,
    suitability_score: score,
    feasible: rejections.length === 0,
    rejection_reasons: rejections,
    source: "physics_fallback",
  };
}

export function selectOptimalVehicleFallback(
  vehicles: VehicleCandidateInput[],
  delivery: DeliveryConstraintInput,
  tariffInr = 7.35,
  traffic: TrafficLevel = "moderate",
  tempC = 35.0
) {
  const candidates = vehicles.map((v) => evaluateCandidateFallback(v, delivery, tariffInr, traffic, tempC));
  const feasible = candidates.filter((c) => c.feasible).sort((a, b) => b.suitability_score - a.suitability_score);
  if (feasible.length === 0) {
    return {
      feasible: false,
      selected_vehicle: null,
      explanation: "Physics Fallback: No idle EV satisfies payload, 20% SoC reserve, and deadline constraints.",
      candidates,
    };
  }
  const win = feasible[0];
  return {
    feasible: true,
    selected_vehicle: win,
    explanation: `Physics Fallback selected ${win.vehicle_code} (score ${win.suitability_score}/100): ${win.predicted_energy_kwh} kWh, final SoC ${win.predicted_final_soc_pct}%, ETA ${win.predicted_eta_min} min.`,
    candidates: [...candidates].sort((a, b) => Number(!a.feasible) - Number(!b.feasible) || b.suitability_score - a.suitability_score),
  };
}

/**
 * VoltRoute AI — Runtime Hybrid Optimizer & Physics Fallback Utility (/optimizer.js)
 * Works seamlessly offline when FastAPI/ML backend is stopped while clearly labeling fallback mode.
 */
(function (global) {
  "use strict";

  const MIN_BATTERY_RESERVE_PCT = 20.0;
  const TRAFFIC_MULTIPLIERS = { low: 1.0, moderate: 1.14, heavy: 1.32, severe: 1.54 };
  const TRAFFIC_SPEED_FACTOR = { low: 1.0, moderate: 0.84, heavy: 0.65, severe: 0.48 };

  const NAGPUR_HUBS = {
    MIHAN: { name: "MIHAN Central EV Depot", lat: 21.0583, lng: 79.0264 },
    Sitabuldi: { name: "Sitabuldi Zero Mile Hub", lat: 21.1458, lng: 79.0806 },
    "Hingna MIDC": { name: "Hingna MIDC Industrial Estate", lat: 21.1017, lng: 78.9838 },
    Dharampeth: { name: "Dharampeth West Retail Hub", lat: 21.1419, lng: 79.0596 },
    "Wardha Road": { name: "Wardha Road Airport Corridor", lat: 21.0964, lng: 79.0628 },
    Mankapur: { name: "Mankapur North Ring Hub", lat: 21.1869, lng: 79.0762 },
  };

  function haversineKm(lat1, lng1, lat2, lng2) {
    const r = 6371.0;
    const rad = Math.PI / 180;
    const dp = (lat2 - lat1) * rad;
    const dl = (lng2 - lng1) * rad;
    const a =
      Math.sin(dp / 2) ** 2 +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dl / 2) ** 2;
    return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  }

  function roadDistanceKm(hubA, hubB) {
    if (hubA === hubB) return 2.8;
    const a = NAGPUR_HUBS[hubA];
    const b = NAGPUR_HUBS[hubB];
    if (!a || !b) return 10.5;
    return Number((haversineKm(a.lat, a.lng, b.lat, b.lng) * 1.26).toFixed(2));
  }

  function physicsEnergyEstimateKwh(distanceKm, effKwhPerKm, payloadKg, maxPayloadKg, traffic, tempC) {
    const loadRatio = Math.max(0, Math.min(1.25, payloadKg / Math.max(100, maxPayloadKg || 600)));
    const mult = TRAFFIC_MULTIPLIERS[traffic || "moderate"] || 1.14;
    const thermal = 1.0 + 0.0055 * Math.abs((tempC ?? 35) - 24.0);
    return Number((Math.max(0.1, distanceKm) * (effKwhPerKm || 0.165) * (1 + 0.18 * loadRatio) * mult * thermal).toFixed(3));
  }

  function physicsFinalSocPct(initialSocPct, capacityKwh, energyKwh, chargingKwh) {
    const netPct = (((chargingKwh || 0) * 0.92 - energyKwh) / Math.max(1, capacityKwh || 21.3)) * 100.0;
    return Number(Math.max(0, Math.min(100, initialSocPct + netPct)).toFixed(2));
  }

  function physicsEtaMinutes(distanceKm, avgSpeedKmph, traffic, priority) {
    const effSpeed = Math.max(8, avgSpeedKmph || 32) * (TRAFFIC_SPEED_FACTOR[traffic || "moderate"] || 0.84);
    const overhead = priority === "critical" ? 9 : priority === "express" ? 12 : 16;
    return Number(((distanceKm / effSpeed) * 60.0 + overhead).toFixed(1));
  }

  function evaluateCandidateFallback(vehicle, delivery, tariffInr, traffic, tempC) {
    const rejections = [];
    if (vehicle.status !== "idle") {
      rejections.push(`Vehicle status is '${vehicle.status}' (must be idle)`);
    }
    const maxP = Number(vehicle.max_payload_kg || 600);
    const capKwh = Number(vehicle.battery_capacity_kwh || 21.3);
    const eff = Number(vehicle.efficiency_kwh_per_km || 0.165);
    const socNow = Number(vehicle.soc_pct ?? vehicle.soc ?? 0);
    const payloadKg = Number(delivery.payload_kg || 300);
    const deadlineMin = Number(delivery.deadline_minutes || 65);
    const deadhead = vehicle.hub && delivery.origin_hub && vehicle.hub !== delivery.origin_hub
      ? roadDistanceKm(vehicle.hub, delivery.origin_hub)
      : 0;
    const totalDist = Number(delivery.distance_km || roadDistanceKm(delivery.origin_hub, delivery.destination_hub)) + deadhead;

    if (payloadKg > maxP) {
      rejections.push(`Payload ${payloadKg} kg exceeds max ${maxP} kg`);
    }

    const predEnergy = physicsEnergyEstimateKwh(totalDist, eff, Math.min(payloadKg, maxP), maxP, traffic, tempC);
    const predFinalSoc = physicsFinalSocPct(socNow, capKwh, predEnergy, 0);
    const predEta = physicsEtaMinutes(
      totalDist,
      vehicle.vehicle_model === "Mahindra Treo Zor" ? 27 : 34,
      traffic,
      delivery.priority
    );

    if (socNow < MIN_BATTERY_RESERVE_PCT) {
      rejections.push(`Current SoC ${socNow.toFixed(1)}% below 20% safety reserve`);
    }
    if (predFinalSoc < MIN_BATTERY_RESERVE_PCT) {
      rejections.push(`Predicted final SoC ${predFinalSoc}% drops below 20% safety reserve`);
    }
    if (predEnergy > capKwh * 0.9) {
      rejections.push(`Predicted trip draw ${predEnergy} kWh exceeds single-cycle headroom`);
    }
    if (predEta > deadlineMin) {
      rejections.push(`Predicted ETA ${predEta} min exceeds ${deadlineMin} min deadline`);
    }

    const estCost = Number((predEnergy * (tariffInr || 7.35)).toFixed(2));
    const riskScore = Number(vehicle.degradation_risk_score || 0.22);
    const obj =
      0.30 * Math.min(1, predEnergy / 25) +
      0.22 * Math.min(1, estCost / 200) +
      0.20 * Math.min(1, predEta / Math.max(15, deadlineMin)) +
      0.18 * riskScore +
      0.10 * Math.max(0, 1 - payloadKg / Math.max(100, maxP)) * 0.45;
    const score = rejections.length === 0 ? Number(Math.max(1, (1 - Math.min(0.95, obj)) * 100).toFixed(2)) : 0;

    return {
      vehicle_code: vehicle.code || vehicle.id,
      vehicle_model: vehicle.vehicle_model || vehicle.model,
      current_hub: vehicle.hub,
      deadhead_km: Number(deadhead.toFixed(2)),
      total_mission_km: Number(totalDist.toFixed(2)),
      current_soc_pct: Number(socNow.toFixed(1)),
      predicted_energy_kwh: predEnergy,
      predicted_final_soc_pct: predFinalSoc,
      predicted_eta_min: predEta,
      estimated_cost_inr: estCost,
      degradation_risk_category: vehicle.degradation_risk_category || "low",
      suitability_score: score,
      feasible: rejections.length === 0,
      rejection_reasons: rejections,
      source: "physics_fallback",
    };
  }

  function selectOptimalVehicleFallback(vehicles, delivery, tariffInr, traffic, tempC) {
    const candidates = (vehicles || []).map((v) =>
      evaluateCandidateFallback(v, delivery, tariffInr, traffic, tempC)
    );
    const feasible = candidates.filter((c) => c.feasible).sort((a, b) => b.suitability_score - a.suitability_score);
    const sorted = [...candidates].sort(
      (a, b) => Number(!a.feasible) - Number(!b.feasible) || b.suitability_score - a.suitability_score
    );
    if (!feasible.length) {
      return {
        feasible: false,
        selected_vehicle: null,
        explanation: "Physics Fallback Mode: No idle EV satisfies payload, 20% SoC reserve, and deadline constraints.",
        candidates: sorted,
      };
    }
    const win = feasible[0];
    return {
      feasible: true,
      selected_vehicle: win,
      explanation: `Physics Fallback Mode selected ${win.vehicle_code} (${win.vehicle_model}) with score ${win.suitability_score}/100: ${win.predicted_energy_kwh} kWh draw, ${win.predicted_final_soc_pct}% final SoC, ETA ${win.predicted_eta_min} min.`,
      candidates: sorted,
    };
  }

  global.VoltRouteOptimizer = {
    MIN_BATTERY_RESERVE_PCT,
    NAGPUR_HUBS,
    roadDistanceKm,
    physicsEnergyEstimateKwh,
    physicsFinalSocPct,
    physicsEtaMinutes,
    evaluateCandidateFallback,
    selectOptimalVehicleFallback,
  };
})(window);

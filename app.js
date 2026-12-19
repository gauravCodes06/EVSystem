/**
 * VoltRoute AI — Unified Nagpur EV Fleet Workspace Controller
 * Connects live UI views to FastAPI + trained ML endpoints with explicit Physics Fallback when offline.
 */
(() => {
  "use strict";

  const THEME_STORAGE = "voltfleet-color-scheme";
  const DEPOT_STORAGE = "voltroute-active-hub";
  const OFFLINE_CACHE_KEY = "voltroute-nagpur-fallback-v2";
  const page = document.body?.dataset?.page || "overview";

  // API resolution: prefer same origin when hosted on FastAPI, otherwise probe http://127.0.0.1:8000
  const API_CANDIDATES =
    window.location.port === "8000"
      ? [""]
      : ["", "http://127.0.0.1:8000"];

  const appState = {
    apiBase: null,
    online: false,
    loading: true,
    depotScope: "all",
    analyticsRange: "week",
    summary: null,
    vehicles: [],
    deliveries: [],
    stations: [],
    sessions: [],
    tickets: [],
    reports: null,
    mlMetrics: null,
    chargingPlan: null,
    lastOptimization: null,
  };

  /* -------------------- Deterministic Physics Fallback Seed -------------------- */
  function createOfflineSeed() {
    const vehicles = [
      { id: 1, code: "EV-NGP-01", name: "MIHAN Cargo One", vehicle_model: "Tata Ultra T.7 EV", status: "idle", hub: "MIHAN", lat: 21.0583, lng: 79.0264, soc_pct: 91.0, soh_pct: 97.2, battery_capacity_kwh: 62.5, max_payload_kg: 3500, efficiency_kwh_per_km: 0.44, predicted_range_km: 88.0, degradation_risk_score: 0.14, degradation_risk_category: "low", assigned_route: "Standby at MIHAN" },
      { id: 2, code: "EV-NGP-02", name: "Zero-Mile Express", vehicle_model: "Tata Ace EV", status: "en-route", hub: "Sitabuldi", lat: 21.1458, lng: 79.0806, soc_pct: 74.0, soh_pct: 95.4, battery_capacity_kwh: 21.3, max_payload_kg: 600, efficiency_kwh_per_km: 0.165, predicted_range_km: 59.4, degradation_risk_score: 0.19, degradation_risk_category: "low", assigned_route: "MIHAN -> Sitabuldi" },
      { id: 3, code: "EV-NGP-03", name: "Hingna Heavy Van", vehicle_model: "Switch IeV4", status: "idle", hub: "Hingna MIDC", lat: 21.1017, lng: 78.9838, soc_pct: 86.0, soh_pct: 94.1, battery_capacity_kwh: 32.2, max_payload_kg: 1750, efficiency_kwh_per_km: 0.245, predicted_range_km: 72.9, degradation_risk_score: 0.22, degradation_risk_category: "low", assigned_route: "Standby at Hingna MIDC" },
      { id: 4, code: "EV-NGP-04", name: "Dharampeth ColdLink", vehicle_model: "Euler HiLoad EV", status: "charging", hub: "Wardha Road", lat: 21.0964, lng: 79.0628, soc_pct: 52.0, soh_pct: 91.8, battery_capacity_kwh: 13.0, max_payload_kg: 688, efficiency_kwh_per_km: 0.115, predicted_range_km: 29.6, degradation_risk_score: 0.28, degradation_risk_category: "low", assigned_route: "Charging at CHG-WARD" },
      { id: 5, code: "EV-NGP-05", name: "Wardha Airport Van", vehicle_model: "Tata Ace EV", status: "idle", hub: "Wardha Road", lat: 21.0924, lng: 79.0668, soc_pct: 82.0, soh_pct: 96.0, battery_capacity_kwh: 21.3, max_payload_kg: 600, efficiency_kwh_per_km: 0.165, predicted_range_km: 68.7, degradation_risk_score: 0.16, degradation_risk_category: "low", assigned_route: "Standby at Wardha Road" },
      { id: 6, code: "EV-NGP-06", name: "Mankapur Ring Runner", vehicle_model: "Switch IeV4", status: "en-route", hub: "Mankapur", lat: 21.1869, lng: 79.0762, soc_pct: 68.0, soh_pct: 93.2, battery_capacity_kwh: 32.2, max_payload_kg: 1750, efficiency_kwh_per_km: 0.245, predicted_range_km: 52.5, degradation_risk_score: 0.25, degradation_risk_category: "low", assigned_route: "MIHAN -> Mankapur" },
      { id: 7, code: "EV-NGP-07", name: "Ambazari Last-Mile", vehicle_model: "Mahindra Treo Zor", status: "rescue-needed", hub: "Dharampeth", lat: 21.1419, lng: 79.0596, soc_pct: 17.5, soh_pct: 83.4, battery_capacity_kwh: 7.37, max_payload_kg: 550, efficiency_kwh_per_km: 0.088, predicted_range_km: 0.0, degradation_risk_score: 0.65, degradation_risk_category: "high", assigned_route: "CRITICAL SoC near Dharampeth" },
      { id: 8, code: "EV-NGP-08", name: "MIHAN Feeder B", vehicle_model: "Euler HiLoad EV", status: "idle", hub: "MIHAN", lat: 21.0623, lng: 79.0214, soc_pct: 89.0, soh_pct: 96.8, battery_capacity_kwh: 13.0, max_payload_kg: 688, efficiency_kwh_per_km: 0.115, predicted_range_km: 67.3, degradation_risk_score: 0.14, degradation_risk_category: "low", assigned_route: "Standby at MIHAN" },
      { id: 9, code: "EV-NGP-09", name: "Sitabuldi Micro Van", vehicle_model: "Mahindra Treo Zor", status: "charging", hub: "Sitabuldi", lat: 21.1418, lng: 79.0846, soc_pct: 39.0, soh_pct: 88.5, battery_capacity_kwh: 7.37, max_payload_kg: 550, efficiency_kwh_per_km: 0.088, predicted_range_km: 12.6, degradation_risk_score: 0.44, degradation_risk_category: "moderate", assigned_route: "Charging at CHG-SITA" },
      { id: 10, code: "EV-NGP-10", name: "Hingna Freight Heavy", vehicle_model: "Tata Ultra T.7 EV", status: "maintenance", hub: "Hingna MIDC", lat: 21.0977, lng: 78.9888, soc_pct: 61.0, soh_pct: 80.2, battery_capacity_kwh: 62.5, max_payload_kg: 3500, efficiency_kwh_per_km: 0.44, predicted_range_km: 41.8, degradation_risk_score: 0.72, degradation_risk_category: "high", assigned_route: "Thermal BMS inspection" },
    ];
    const stations = [
      { id: 1, code: "CHG-MIHAN", name: "MIHAN Cargo Solar Superhub", hub: "MIHAN", lat: 21.0583, lng: 79.0264, total_ports: 4, available_ports: 2, max_power_kw: 120, solar_capacity_kw: 90, status: "online", tariff_inr_per_kwh: 5.4 },
      { id: 2, code: "CHG-SITA", name: "Sitabuldi Zero-Mile Express Hub", hub: "Sitabuldi", lat: 21.1458, lng: 79.0806, total_ports: 2, available_ports: 1, max_power_kw: 60, solar_capacity_kw: 35, status: "online", tariff_inr_per_kwh: 5.4 },
      { id: 3, code: "CHG-HING", name: "Hingna MIDC Industrial Dock", hub: "Hingna MIDC", lat: 21.1017, lng: 78.9838, total_ports: 2, available_ports: 1, max_power_kw: 60, solar_capacity_kw: 70, status: "online", tariff_inr_per_kwh: 5.4 },
      { id: 4, code: "CHG-WARD", name: "Wardha Road Corridor Station", hub: "Wardha Road", lat: 21.0964, lng: 79.0628, total_ports: 2, available_ports: 2, max_power_kw: 80, solar_capacity_kw: 55, status: "online", tariff_inr_per_kwh: 5.4 },
      { id: 5, code: "CHG-MANK", name: "Mankapur North Ring Chargers", hub: "Mankapur", lat: 21.1869, lng: 79.0762, total_ports: 2, available_ports: 1, max_power_kw: 45, solar_capacity_kw: 45, status: "online", tariff_inr_per_kwh: 5.4 },
    ];
    const deliveries = [
      { id: 1, code: "ORD-NGP-401", origin_hub: "MIHAN", destination_hub: "Sitabuldi", distance_km: 14.1, payload_kg: 480, priority: "express", deadline_minutes: 55, status: "in-transit", assigned_vehicle_code: "EV-NGP-02", assigned_vehicle_model: "Tata Ace EV", predicted_energy_kwh: 3.12, predicted_final_soc_pct: 59.3, predicted_eta_min: 38.4, actual_energy_kwh: 3.18, decision_explanation: "Active express dispatch along Wardha Rd." },
      { id: 2, code: "ORD-NGP-402", origin_hub: "MIHAN", destination_hub: "Mankapur", distance_km: 19.2, payload_kg: 920, priority: "normal", deadline_minutes: 75, status: "in-transit", assigned_vehicle_code: "EV-NGP-06", assigned_vehicle_model: "Switch IeV4", predicted_energy_kwh: 6.08, predicted_final_soc_pct: 49.1, predicted_eta_min: 48.2, actual_energy_kwh: 6.19, decision_explanation: "Ring road heavy van dispatch under 20% reserve." },
      { id: 3, code: "ORD-NGP-403", origin_hub: "Hingna MIDC", destination_hub: "Wardha Road", distance_km: 10.4, payload_kg: 540, priority: "critical", deadline_minutes: 45, status: "pending", assigned_vehicle_code: null, assigned_vehicle_model: null, predicted_energy_kwh: 2.35, predicted_final_soc_pct: 69.0, predicted_eta_min: 28.0, actual_energy_kwh: null, decision_explanation: "Pending optimizer run." },
    ];
    const sessions = [
      { id: 1, vehicle_code: "EV-NGP-04", station_code: "CHG-WARD", hub: "Wardha Road", bay_label: "WARD-DC-01", port_type: "CCS2 80kW", status: "charging", start_hour: 13, target_soc_pct: 85, planned_energy_kwh: 4.3, estimated_cost_inr: 23.2, solar_share_pct: 78, rationale: "Physics fallback solar ToD slot" },
      { id: 2, vehicle_code: "EV-NGP-07", station_code: "CHG-SITA", hub: "Sitabuldi", bay_label: "RESCUE-FAST-01", port_type: "Emergency DC", status: "scheduled", start_hour: 13, target_soc_pct: 80, planned_energy_kwh: 4.6, estimated_cost_inr: 24.8, solar_share_pct: 48, rationale: "Emergency reserve <20% rescue" },
    ];
    const tickets = [
      { id: 1, vehicle_code: "EV-NGP-10", vehicle_model: "Tata Ultra T.7 EV", issue: "High pack temperature & cycle count thermal check", severity: "high", due_date: "Today 17:00", status: "open" },
      { id: 2, vehicle_code: "EV-NGP-07", vehicle_model: "Mahindra Treo Zor", issue: "Deep discharge <20% frequency alert", severity: "medium", due_date: "Tomorrow", status: "open" },
    ];
    return { vehicles, stations, deliveries, sessions, tickets, simHour: 13, traffic: "moderate", tempC: 37.5 };
  }

  /* -------------------- Shared Utilities -------------------- */
  function escapeHtml(val) {
    return String(val ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function statusBadgeClass(label) {
    const k = String(label || "").toLowerCase();
    if (["idle", "ready", "online", "completed", "resolved", "low", "healthy", "nominal"].some((w) => k.includes(w))) {
      return "badge-ready";
    }
    if (["charging", "scheduled", "en-route", "in-transit", "assigned", "moderate"].some((w) => k.includes(w))) {
      return "badge-charging";
    }
    if (["critical", "rescue", "fault", "infeasible", "high", "offline", "attention"].some((w) => k.includes(w))) {
      return "badge-critical";
    }
    return "badge-warning";
  }

  function showToast(msg) {
    let el = document.getElementById("vf-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "vf-toast";
      el.className = "vf-toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.hidden = true;
    }, 3600);
  }

  function updateApiPill() {
    const pill = document.getElementById("ml-api-pill");
    const retry = document.getElementById("btn-retry-api");
    if (!pill) return;
    pill.classList.remove("is-online", "is-fallback");
    if (appState.loading) {
      pill.textContent = "Connecting ML API...";
      if (retry) retry.hidden = true;
    } else if (appState.online) {
      const count = appState.summary?.ml_status?.models?.filter((m) => m.available).length ?? 5;
      pill.textContent = `ML API Live (${count}/5 Models)`;
      pill.classList.add("is-online");
      if (retry) retry.hidden = true;
    } else {
      pill.textContent = "Physics Fallback (Backend Offline)";
      pill.classList.add("is-fallback");
      if (retry) retry.hidden = false;
    }
  }

  let _apiProbePromise = null;

  async function resolveApiBase() {
    if (appState.apiBase !== null) return appState.apiBase;
    if (_apiProbePromise) return _apiProbePromise;
    _apiProbePromise = (async () => {
      for (const candidate of API_CANDIDATES) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 1800);
          const res = await fetch(`${candidate}/health`, { signal: ctrl.signal });
          clearTimeout(timer);
          if (res.ok) {
            appState.apiBase = candidate;
            appState.online = true;
            return candidate;
          }
        } catch {}
      }
      appState.online = false;
      return null;
    })().finally(() => {
      _apiProbePromise = null;
    });
    return _apiProbePromise;
  }

  async function probeAndRequest(path, options = {}) {
    const base = await resolveApiBase();
    if (base === null) {
      throw new Error("FastAPI backend unreachable");
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`${base}${path}`, {
        ...options,
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      });
      clearTimeout(timer);
      if (!res.ok) {
        let errDetail = `HTTP ${res.status}`;
        try {
          const body = await res.json();
          if (body?.detail) errDetail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
        } catch {}
        throw new Error(errDetail);
      }
      appState.online = true;
      return await res.json();
    } catch (err) {
      clearTimeout(timer);
      if (err.name === "AbortError" || err.message?.includes("Failed to fetch")) {
        appState.online = false;
        appState.apiBase = null;
      }
      throw err;
    }
  }

  /* -------------------- Chrome & Layout Helpers -------------------- */
  function initThemeAndChrome() {
    document.querySelectorAll("[data-current-date]").forEach((el) => {
      el.textContent = new Date().toLocaleDateString("en-IN", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    });

    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const meta = document.querySelector('meta[name="color-scheme"]');
        const curr = meta?.getAttribute("content") || "light dark";
        const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
        const next = curr === "dark" || (curr === "light dark" && prefersDark) ? "light" : "dark";
        meta?.setAttribute("content", next);
        try {
          localStorage.setItem(THEME_STORAGE, next);
        } catch {}
      });
    });

    const sidebar = document.getElementById("app-sidebar");
    const openBtn = document.getElementById("drawer-open");
    const closeBtn = document.getElementById("drawer-close");
    if (sidebar && openBtn) {
      openBtn.addEventListener("click", () => {
        sidebar.classList.add("is-open");
        openBtn.setAttribute("aria-expanded", "true");
        closeBtn?.focus();
      });
      closeBtn?.addEventListener("click", () => {
        sidebar.classList.remove("is-open");
        openBtn.setAttribute("aria-expanded", "false");
        openBtn.focus();
      });
    }

    const depotSelect = document.getElementById("depot-filter");
    if (depotSelect) {
      try {
        const saved = localStorage.getItem(DEPOT_STORAGE);
        if (saved && [...depotSelect.options].some((o) => o.value === saved)) {
          appState.depotScope = saved;
          depotSelect.value = saved;
        }
      } catch {}
      depotSelect.addEventListener("change", () => {
        appState.depotScope = depotSelect.value;
        try {
          localStorage.setItem(DEPOT_STORAGE, depotSelect.value);
        } catch {}
        renderActivePage();
      });
    }

    document.getElementById("btn-retry-api")?.addEventListener("click", () => {
      appState.apiBase = null;
      loadBackendData(true);
    });

    document.querySelectorAll("[data-reset-demo]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (appState.online) {
          try {
            await probeAndRequest("/api/simulation/reset", { method: "POST" });
            showToast("Nagpur 10-EV baseline scenario reset in SQLite.");
            await loadBackendData(false);
            return;
          } catch {}
        }
        try {
          localStorage.removeItem(OFFLINE_CACHE_KEY);
        } catch {}
        hydrateFallback();
        renderActivePage();
        showToast("Physics fallback scenario reset.");
      });
    });

    initDialogs();
    initTableSort();
  }

  function initDialogs() {
    document.querySelectorAll("[data-open-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dlg = document.getElementById(btn.getAttribute("data-open-dialog"));
        if (dlg && typeof dlg.showModal === "function") dlg.showModal();
      });
    });
    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => btn.closest("dialog")?.close());
    });
  }

  function initTableSort() {
    document.addEventListener("click", (event) => {
      const btn = event.target.closest('button[command="--sort"]');
      if (!btn) return;
      const table = document.getElementById(btn.getAttribute("commandfor"));
      const th = btn.closest("th");
      const tbody = table?.querySelector("tbody");
      if (!table || !th || !tbody) return;

      const headers = [...th.parentElement.children];
      const colIdx = headers.indexOf(th);
      const dataType = th.dataset.type || "text";
      const asc = th.getAttribute("aria-sort") !== "ascending";
      headers.forEach((h) => h.removeAttribute("aria-sort"));
      th.setAttribute("aria-sort", asc ? "ascending" : "descending");

      const rows = [...tbody.rows].sort((a, b) => {
        const ta = (a.cells[colIdx]?.textContent || "").trim();
        const tb = (b.cells[colIdx]?.textContent || "").trim();
        if (dataType === "number") {
          const na = parseFloat(ta.replace(/[^\d.-]/g, "")) || 0;
          const nb = parseFloat(tb.replace(/[^\d.-]/g, "")) || 0;
          return asc ? na - nb : nb - na;
        }
        return asc ? ta.localeCompare(tb) : tb.localeCompare(ta);
      });
      rows.forEach((r) => tbody.appendChild(r));
    });
  }

  function initFilterGroup(groupId, onChange) {
    const group = document.getElementById(groupId);
    if (!group) return;
    group.addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-filter], button[data-range]");
      if (!btn) return;
      group.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
      btn.setAttribute("aria-pressed", "true");
      onChange(btn.dataset.filter || btn.dataset.range || "all");
    });
  }

  /* -------------------- Data Synchronization -------------------- */
  function hydrateFallback() {
    let cached = null;
    try {
      cached = JSON.parse(localStorage.getItem(OFFLINE_CACHE_KEY) || "null");
    } catch {}
    const seed = cached || createOfflineSeed();
    appState.vehicles = seed.vehicles;
    appState.stations = seed.stations;
    appState.deliveries = seed.deliveries;
    appState.sessions = seed.sessions;
    appState.tickets = seed.tickets;

    const ready = appState.vehicles.filter((v) => ["idle", "en-route", "charging"].includes(v.status)).length;
    const avgSoc = appState.vehicles.reduce((s, v) => s + v.soc_pct, 0) / Math.max(1, appState.vehicles.length);
    const avgSoh = appState.vehicles.reduce((s, v) => s + v.soh_pct, 0) / Math.max(1, appState.vehicles.length);
    const totalPorts = appState.stations.reduce((s, st) => s + st.total_ports, 0);
    const availPorts = appState.stations.reduce((s, st) => s + (st.status === "online" ? st.available_ports : 0), 0);
    const rescues = appState.vehicles
      .filter((v) => v.soc_pct < 20 || v.status === "rescue-needed")
      .map((v) => ({
        vehicle_code: v.code,
        vehicle_name: v.name,
        current_soc_pct: v.soc_pct,
        current_hub: v.hub,
        vehicle_lat: v.lat,
        vehicle_lng: v.lng,
        rescue_station: {
          station_code: "CHG-SITA",
          station_name: "Sitabuldi Zero-Mile Express Hub",
          station_lat: 21.1458,
          station_lng: 79.0806,
          rescue_distance_km: 2.8,
        },
        severity: "critical",
      }));

    appState.summary = {
      kpis: {
        total_vehicles: appState.vehicles.length,
        ready_vehicles: ready,
        avg_soc_pct: Number(avgSoc.toFixed(1)),
        avg_soh_pct: Number(avgSoh.toFixed(1)),
        total_ports: totalPorts,
        available_ports: availPorts,
        occupied_ports: Math.max(0, totalPorts - availPorts),
        total_predicted_kwh: 139.4,
        total_simulated_kwh: 142.8,
        optimization_savings_inr: 347.5,
        optimization_savings_pct: 28.0,
        co2_avoided_kg: 118.4,
        deliveries_completed: 14,
      },
      environment: {
        sim_hour: seed.simHour || 13,
        time_label: `${String(seed.simHour || 13).padStart(2, "0")}:00 IST (Physics Fallback)`,
        traffic_level: seed.traffic || "moderate",
        ambient_temp_c: seed.tempC || 37.5,
        solar_generation_kw: 185.0,
        tariff_inr_per_kwh: 5.4,
      },
      charging_forecast: { predicted_charging_load_kw: 54.0, source: "physics_fallback" },
      predicted_vs_actual: [
        { delivery_code: "ORD-NGP-401", corridor: "MIHAN -> Sitabuldi", predicted_kwh: 3.12, simulated_actual_kwh: 3.18 },
        { delivery_code: "ORD-NGP-402", corridor: "MIHAN -> Mankapur", predicted_kwh: 6.08, simulated_actual_kwh: 6.19 },
      ],
      alerts: rescues.map((r) => ({
        level: "critical",
        vehicle_code: r.vehicle_code,
        message: `${r.vehicle_code} at ${r.current_soc_pct}% SoC (<20% reserve) near ${r.current_hub}`,
      })),
      rescue_paths: rescues,
    };
  }

  function saveOfflineState() {
    if (appState.online) return;
    try {
      localStorage.setItem(
        OFFLINE_CACHE_KEY,
        JSON.stringify({
          vehicles: appState.vehicles,
          stations: appState.stations,
          deliveries: appState.deliveries,
          sessions: appState.sessions,
          tickets: appState.tickets,
          simHour: appState.summary?.environment?.sim_hour || 13,
          traffic: appState.summary?.environment?.traffic_level || "moderate",
          tempC: appState.summary?.environment?.ambient_temp_c || 37.5,
        })
      );
    } catch {}
  }

  async function loadBackendData(showStatusToast = false) {
    appState.loading = true;
    updateApiPill();
    try {
      const [summary, vehRes, delRes, stRes, sessRes, maintRes] = await Promise.all([
        probeAndRequest("/api/analytics/summary"),
        probeAndRequest("/api/vehicles"),
        probeAndRequest("/api/deliveries"),
        probeAndRequest("/api/charging/stations"),
        probeAndRequest("/api/charging/sessions"),
        probeAndRequest("/api/maintenance"),
      ]);
      appState.summary = summary;
      appState.vehicles = vehRes.vehicles || [];
      appState.deliveries = delRes.deliveries || [];
      appState.stations = stRes.stations || [];
      appState.sessions = sessRes.sessions || [];
      appState.tickets = maintRes.tickets || [];

      if (page === "analytics") {
        try {
          appState.mlMetrics = await probeAndRequest("/api/ml/model-metrics");
        } catch {}
      }
      if (page === "charging") {
        try {
          appState.chargingPlan = await probeAndRequest("/api/charging/forecast");
        } catch {}
      }
      if (page === "reports") {
        try {
          appState.reports = await probeAndRequest("/api/analytics/reports");
        } catch {}
      }

      appState.loading = false;
      updateApiPill();
      renderActivePage();
      if (showStatusToast) showToast("Connected to live VoltRoute FastAPI & ML backend.");
    } catch {
      appState.online = false;
      appState.loading = false;
      updateApiPill();
      hydrateFallback();
      renderActivePage();
      if (showStatusToast) showToast("FastAPI offline — switched to labeled Physics Fallback mode.");
    }
  }

  /* -------------------- Shared Rendering Helpers -------------------- */
  function scopedVehicles() {
    if (appState.depotScope === "all") return appState.vehicles;
    return appState.vehicles.filter((v) => v.hub === appState.depotScope);
  }

  function scopedDeliveries() {
    if (appState.depotScope === "all") return appState.deliveries;
    return appState.deliveries.filter(
      (d) => d.origin_hub === appState.depotScope || d.destination_hub === appState.depotScope
    );
  }

  function renderNotifications() {
    const list = document.getElementById("notifications-list");
    const dot = document.getElementById("notif-dot");
    if (!list) return;
    const alerts = appState.summary?.alerts || [];
    if (dot) dot.style.display = alerts.length ? "block" : "none";
    list.replaceChildren();
    if (!alerts.length) {
      const li = document.createElement("li");
      li.className = "notif-item";
      li.textContent = "All Nagpur EVs operating above 20% safety reserve.";
      list.appendChild(li);
      return;
    }
    alerts.forEach((a) => {
      const li = document.createElement("li");
      li.className = "notif-item";
      const strong = document.createElement("strong");
      strong.textContent = `${a.vehicle_code || "Alert"} (${String(a.level || "info").toUpperCase()})`;
      const p = document.createElement("p");
      p.textContent = a.message;
      li.append(strong, p);
      list.appendChild(li);
    });
  }

  function renderBarChart(container, series) {
    if (!container) return;
    container.replaceChildren();
    const maxVal = Math.max(10, ...series.flatMap((s) => [s.current, s.previous]));
    series.forEach((item) => {
      const col = document.createElement("div");
      col.className = "bar-col";
      const pair = document.createElement("div");
      pair.className = "bar-pair";
      const prevBar = document.createElement("div");
      prevBar.className = "bar-track bar-prev";
      prevBar.style.blockSize = `${Math.max(10, (item.previous / maxVal) * 100)}%`;
      prevBar.title = `Predicted / Prior: ${item.previous} kWh`;
      const currBar = document.createElement("div");
      currBar.className = "bar-track bar-curr";
      currBar.style.blockSize = `${Math.max(10, (item.current / maxVal) * 100)}%`;
      currBar.title = `Simulated / Actual: ${item.current} kWh`;
      pair.append(prevBar, currBar);
      const lbl = document.createElement("div");
      lbl.className = "bar-label";
      lbl.textContent = item.label;
      col.append(pair, lbl);
      container.appendChild(col);
    });
  }

  /* -------------------- Page Renderers -------------------- */
  function renderOverview() {
    const s = appState.summary || {};
    const k = s.kpis || {};
    const env = s.environment || {};
    const ve = scopedVehicles();
    const delivs = scopedDeliveries();

    document.getElementById("sim-clock-label")?.replaceChildren(document.createTextNode(env.time_label || "13:00 IST (Simulated)"));
    document.getElementById("sim-traffic-label")?.replaceChildren(document.createTextNode(env.traffic_level || "moderate"));
    document.getElementById("sim-temp-label")?.replaceChildren(document.createTextNode(`${env.ambient_temp_c ?? 37.5} C`));
    document.getElementById("sim-solar-label")?.replaceChildren(document.createTextNode(`${env.solar_generation_kw ?? 185} kW`));
    document.getElementById("sim-tariff-label")?.replaceChildren(document.createTextNode(`Rs ${Number(env.tariff_inr_per_kwh ?? 5.4).toFixed(2)}/kWh`));

    const ready = ve.filter((v) => ["idle", "en-route", "charging"].includes(v.status)).length;
    const avgSoc = ve.reduce((sum, v) => sum + v.soc_pct, 0) / Math.max(1, ve.length);
    const avgSoh = ve.reduce((sum, v) => sum + v.soh_pct, 0) / Math.max(1, ve.length);

    document.getElementById("kpi-ready-val")?.replaceChildren(document.createTextNode(String(ready)));
    document.getElementById("kpi-ready-total")?.replaceChildren(document.createTextNode(`/ ${ve.length}`));
    const readyBar = document.getElementById("kpi-ready-bar");
    if (readyBar) readyBar.style.width = `${Math.round((ready / Math.max(1, ve.length)) * 100)}%`;
    document.getElementById("kpi-health-meta")?.replaceChildren(document.createTextNode(`Avg SoH ${avgSoh.toFixed(1)}% · ${k.deliveries_completed ?? 14} deliveries done`));

    document.getElementById("kpi-energy-val")?.replaceChildren(document.createTextNode(String(k.total_simulated_kwh ?? 142.8)));
    document.getElementById("kpi-pred-energy-badge")?.replaceChildren(document.createTextNode(`Predicted: ${k.total_predicted_kwh ?? 139.4} kWh`));
    document.getElementById("kpi-soc-val")?.replaceChildren(document.createTextNode(`${avgSoc.toFixed(1)}%`));
    const loadKw = s.charging_forecast?.predicted_charging_load_kw ?? 54.0;
    const loadSrc = s.charging_forecast?.source === "ml_model" ? "ML" : "Physics";
    document.getElementById("kpi-charging-load-meta")?.replaceChildren(document.createTextNode(`${loadSrc} charging load: ${loadKw} kW`));

    document.getElementById("kpi-savings-val")?.replaceChildren(document.createTextNode(`Rs ${Math.round(k.optimization_savings_inr ?? 348)}`));
    document.getElementById("kpi-co2-val")?.replaceChildren(document.createTextNode(`· ${Math.round(k.co2_avoided_kg ?? 118)} kg CO2`));
    document.getElementById("kpi-ports-val")?.replaceChildren(document.createTextNode(String(k.available_ports ?? 7)));
    document.getElementById("kpi-ports-total")?.replaceChildren(document.createTextNode(`/ ${k.total_ports ?? 12}`));

    // Rescue alert banner
    const rescues = s.rescue_paths || [];
    const rescueBanner = document.getElementById("overview-rescue-banner");
    const rescueText = document.getElementById("overview-rescue-text");
    if (rescueBanner && rescueText) {
      if (rescues.length) {
        const first = rescues[0];
        const stInfo = first.rescue_station ? ` -> divert to ${first.rescue_station.station_code} (${first.rescue_station.rescue_distance_km} km)` : "";
        rescueText.textContent = `${first.vehicle_code} at ${first.current_soc_pct}% SoC (${first.current_hub})${stInfo}`;
        rescueBanner.hidden = false;
      } else {
        rescueBanner.hidden = true;
      }
    }

    // Overview bar chart (predicted vs simulated)
    const overviewTf = document.getElementById("overview-timeframe")?.value || "week";
    const pairs =
      overviewTf === "month"
        ? [
            { label: "Wk 1", current: 710, previous: 810 },
            { label: "Wk 2", current: 685, previous: 790 },
            { label: "Wk 3", current: 642, previous: 775 },
            { label: "Wk 4", current: 618, previous: 760 },
            { label: "Now", current: Number(k.total_simulated_kwh ?? 143), previous: Number(k.total_predicted_kwh ?? 139) },
          ]
        : (s.predicted_vs_actual || []).length
        ? s.predicted_vs_actual.map((p) => ({
            label: p.delivery_code.replace("ORD-NGP-", "#"),
            current: p.simulated_actual_kwh,
            previous: p.predicted_kwh,
          }))
        : [
            { label: "08h", current: 18, previous: 19 },
            { label: "10h", current: 24, previous: 25 },
            { label: "12h", current: 21, previous: 20 },
            { label: "14h", current: 27, previous: 28 },
            { label: "16h", current: 22, previous: 23 },
            { label: "18h", current: 19, previous: 22 },
            { label: "20h", current: 12, previous: 15 },
          ];
    const chartTotalVal = overviewTf === "month" ? 2655 + Number(k.total_simulated_kwh ?? 143) : (k.total_simulated_kwh ?? 142.8);
    document.getElementById("overview-chart-total")?.replaceChildren(document.createTextNode(Number(chartTotalVal).toFixed(1)));
    renderBarChart(document.getElementById("overview-chart"), pairs);

    // Station ring
    const totalP = Math.max(1, k.total_ports ?? 12);
    const availP = k.available_ports ?? 7;
    const occP = k.occupied_ports ?? 4;
    const offP = Math.max(0, totalP - availP - occP);
    const availDeg = Math.round((availP / totalP) * 360);
    const occDeg = availDeg + Math.round((occP / totalP) * 360);
    const ring = document.getElementById("overview-station-ring");
    if (ring) {
      ring.style.background = `conic-gradient(var(--accent) 0deg ${availDeg}deg, #0284c7 ${availDeg}deg ${occDeg}deg, #d97706 ${occDeg}deg 360deg)`;
    }
    document.getElementById("ring-total-ports")?.replaceChildren(document.createTextNode(String(totalP)));
    document.getElementById("legend-avail-count")?.replaceChildren(document.createTextNode(String(availP)));
    document.getElementById("legend-use-count")?.replaceChildren(document.createTextNode(String(occP)));
    document.getElementById("legend-off-count")?.replaceChildren(document.createTextNode(String(offP)));

    // Overview dispatch table
    const tbody = document.getElementById("overview-dispatch-body");
    if (tbody) {
      const q = (document.getElementById("overview-search")?.value || "").trim().toLowerCase();
      const filtered = delivs.filter(
        (d) =>
          !q ||
          d.code.toLowerCase().includes(q) ||
          `${d.origin_hub} ${d.destination_hub}`.toLowerCase().includes(q) ||
          (d.assigned_vehicle_code || "").toLowerCase().includes(q)
      );
      tbody.innerHTML = filtered
        .slice(0, 8)
        .map((d) => {
          const ev = ve.find((v) => v.code === d.assigned_vehicle_code);
          const socTxt = ev ? `${ev.soc_pct}% -> ${d.predicted_final_soc_pct ?? "--"}%` : "Unassigned";
          return `<tr>
            <td><strong>${escapeHtml(d.assigned_vehicle_code || "Pending")}</strong><br><small>${escapeHtml(d.assigned_vehicle_model || d.priority)}</small></td>
            <td>${escapeHtml(d.origin_hub)} &rarr; ${escapeHtml(d.destination_hub)}<br><small>${escapeHtml(d.code)}</small></td>
            <td class="num">${escapeHtml(socTxt)}</td>
            <td class="num">${d.distance_km} km</td>
            <td><span class="status-badge ${statusBadgeClass(d.status)}">${escapeHtml(d.status)}</span></td>
          </tr>`;
        })
        .join("");
      document.getElementById("overview-count-label")?.replaceChildren(
        document.createTextNode(`Showing ${Math.min(8, filtered.length)} of ${filtered.length} deliveries`)
      );
    }
  }

  let fleetFilter = "all";
  function renderFleet() {
    const ve = scopedVehicles();
    document.getElementById("fleet-total")?.replaceChildren(document.createTextNode(String(ve.length)));
    document.getElementById("fleet-ready")?.replaceChildren(
      document.createTextNode(String(ve.filter((v) => v.status === "idle").length))
    );
    const avgSoh = ve.reduce((s, v) => s + v.soh_pct, 0) / Math.max(1, ve.length);
    document.getElementById("fleet-avg-health")?.replaceChildren(document.createTextNode(`${avgSoh.toFixed(1)}%`));
    document.getElementById("fleet-attention")?.replaceChildren(
      document.createTextNode(
        String(ve.filter((v) => v.soc_pct < 20 || v.status === "maintenance" || v.status === "rescue-needed").length)
      )
    );

    const q = (document.getElementById("fleet-search")?.value || "").trim().toLowerCase();
    const statusMap = { Ready: "idle", Charging: "charging", "On Route": "en-route", Maintenance: "maintenance" };
    const wantStatus = statusMap[fleetFilter] || fleetFilter;
    const rows = ve.filter(
      (v) =>
        (fleetFilter === "all" || v.status === wantStatus || (wantStatus === "maintenance" && v.status === "rescue-needed")) &&
        (!q || `${v.code} ${v.name} ${v.vehicle_model} ${v.hub}`.toLowerCase().includes(q))
    );

    const tbody = document.getElementById("fleet-tbody");
    if (!tbody) return;
    tbody.innerHTML = rows
      .map((v) => {
        const rescueBtn =
          v.soc_pct < 20 || v.status === "rescue-needed"
            ? `<button class="btn btn-primary btn-sm" type="button" data-rescue-code="${escapeHtml(v.code)}">Rescue Charge</button>`
            : `<button class="btn btn-secondary btn-sm" type="button" data-toggle-charge-id="${v.id}">${v.status === "charging" ? "Set Idle" : "Charge"}</button>`;
        const riskBtn = `<button class="btn btn-ghost btn-sm" type="button" data-inspect-risk="${escapeHtml(v.code)}">Risk</button>`;
        return `<tr>
          <td><strong>${escapeHtml(v.code)}</strong><br><small>${escapeHtml(v.hub)} · ${escapeHtml(v.name)}</small></td>
          <td>${escapeHtml(v.vehicle_model)}<br><small>${v.battery_capacity_kwh} kWh · ${v.max_payload_kg} kg</small></td>
          <td class="num"><strong>${v.soc_pct}%</strong> SoC<br><small>${v.soh_pct}% SoH</small></td>
          <td class="num">${v.predicted_range_km} km<br><small>${v.efficiency_kwh_per_km} kWh/km</small></td>
          <td><span class="status-badge ${statusBadgeClass(v.degradation_risk_category)}">${escapeHtml(v.degradation_risk_category)} (${Number(v.degradation_risk_score).toFixed(2)})</span></td>
          <td><span class="status-badge ${statusBadgeClass(v.status)}">${escapeHtml(v.status)}</span></td>
          <td><div style="display:flex;gap:0.375rem;flex-wrap:wrap;">${rescueBtn}${riskBtn}</div></td>
        </tr>`;
      })
      .join("");
    document.getElementById("fleet-count-label")?.replaceChildren(document.createTextNode(`Showing ${rows.length} of ${ve.length} EVs`));
  }

  let delFilter = "all";
  function renderDeliveries() {
    const list = scopedDeliveries();
    document.getElementById("del-total")?.replaceChildren(document.createTextNode(String(list.length)));
    document.getElementById("del-ready")?.replaceChildren(
      document.createTextNode(String(list.filter((d) => ["assigned", "in-transit", "completed"].includes(d.status)).length))
    );
    const totalKm = list.reduce((s, d) => s + Number(d.distance_km || 0), 0);
    const totalKwh = list.reduce((s, d) => s + Number(d.predicted_energy_kwh || 0), 0);
    document.getElementById("del-distance")?.replaceChildren(document.createTextNode(`${totalKm.toFixed(1)} km`));
    document.getElementById("del-energy")?.replaceChildren(document.createTextNode(`${totalKwh.toFixed(1)} kWh`));

    const q = (document.getElementById("deliveries-search")?.value || "").trim().toLowerCase();
    const filterMap = { Ready: "assigned", "In Progress": "in-transit", "Charging Hold": "infeasible" };
    const want = filterMap[delFilter] || delFilter;
    const rows = list.filter(
      (d) =>
        (delFilter === "all" || d.status === want || (delFilter === "Charging Hold" && ["pending", "infeasible"].includes(d.status))) &&
        (!q || `${d.code} ${d.origin_hub} ${d.destination_hub} ${d.assigned_vehicle_code || ""}`.toLowerCase().includes(q))
    );

    const tbody = document.getElementById("deliveries-tbody");
    if (tbody) {
      tbody.innerHTML = rows
        .map(
          (d) => `<tr>
            <td><strong>${escapeHtml(d.code)}</strong> (${escapeHtml(d.priority)})<br><small>${escapeHtml(d.origin_hub)} &rarr; ${escapeHtml(d.destination_hub)}</small></td>
            <td class="num">${d.payload_kg} kg<br><small>Due &le; ${d.deadline_minutes} min</small></td>
            <td><strong>${escapeHtml(d.assigned_vehicle_code || "Unassigned")}</strong><br><small>${escapeHtml(d.decision_explanation || "")}</small></td>
            <td class="num">${d.distance_km} km<br><small>ETA ${d.predicted_eta_min ?? "--"} min</small></td>
            <td class="num">${d.predicted_energy_kwh ?? "--"} kWh<br><small>End SoC ${d.predicted_final_soc_pct ?? "--"}%</small></td>
            <td><span class="status-badge ${statusBadgeClass(d.status)}">${escapeHtml(d.status)}</span></td>
          </tr>`
        )
        .join("");
      document.getElementById("deliveries-count-label")?.replaceChildren(document.createTextNode(`Showing ${rows.length} routes`));
    }

    // Optimizer candidate explainability panel
    const expText = document.getElementById("optimizer-explain-text");
    const candBody = document.getElementById("optimizer-candidates-tbody");
    if (appState.lastOptimization && expText && candBody) {
      const opt = appState.lastOptimization;
      expText.textContent = opt.explanation || "Optimization complete.";
      const winCode = opt.selected_vehicle?.vehicle_code;
      candBody.innerHTML = (opt.candidates || [])
        .map((c) => {
          const isWin = c.vehicle_code === winCode && c.feasible;
          const rowCls = isWin ? "cand-row-winner" : c.feasible ? "" : "cand-row-rejected";
          const reasonTxt = c.feasible
            ? `${isWin ? "SELECTED WINNER" : "Feasible"} (Score ${c.suitability_score}/100 · ${c.ml_sources?.energy || "physics"})`
            : `REJECTED: ${(c.rejection_reasons || []).join("; ")}`;
          return `<tr class="${rowCls}">
            <td><strong>${escapeHtml(c.vehicle_code)}</strong><br><small>${escapeHtml(c.vehicle_model)} (${c.current_soc_pct}% SoC)</small></td>
            <td class="num">${c.predicted_energy_kwh} kWh</td>
            <td class="num">${c.predicted_final_soc_pct}%</td>
            <td class="num">${c.predicted_eta_min} min</td>
            <td class="num">Rs ${c.estimated_cost_inr}</td>
            <td>${escapeHtml(reasonTxt)}</td>
          </tr>`;
        })
        .join("");
    }
  }

  let chgFilter = "all";
  function renderCharging() {
    const sessList =
      appState.depotScope === "all"
        ? appState.sessions
        : appState.sessions.filter((s) => s.hub === appState.depotScope);
    const activeCount = sessList.filter((s) => s.status === "charging").length;
    const totalKwh = sessList.reduce((sum, s) => sum + Number(s.planned_energy_kwh || 0), 0);
    const forecastKw = appState.summary?.charging_forecast?.predicted_charging_load_kw ?? 54.0;
    const savings = appState.summary?.kpis?.optimization_savings_inr ?? 348;

    const strip = document.getElementById("charging-forecast-strip");
    const slots =
      appState.chargingPlan?.hourly_forecast_12h ||
      Array.from({ length: 12 }, (_, idx) => {
        const h = (13 + idx) % 24;
        const isPeak = h >= 18 && h < 22;
        return {
          label: `${String(h).padStart(2, "0")}:00 IST`,
          predicted_load_kw: isPeak ? 42.5 : 64.2,
          solar_kw: h >= 6 && h <= 18 ? 140 : 0,
          tariff_inr: isPeak ? 9.85 : 5.4,
          is_peak: isPeak,
        };
      });
    const peak12hKw = Math.max(...slots.map((sl) => Number(sl.predicted_load_kw || 0)), Number(forecastKw || 0));

    document.getElementById("chg-active")?.replaceChildren(document.createTextNode(String(sessList.length)));
    document.getElementById("chg-kwh")?.replaceChildren(document.createTextNode(`${totalKwh.toFixed(1)} kWh`));
    document.getElementById("chg-offpeak")?.replaceChildren(document.createTextNode(`${peak12hKw.toFixed(1)} kW`));
    document.getElementById("chg-savings")?.replaceChildren(document.createTextNode(`Rs ${Math.round(savings)}`));

    if (strip) {
      strip.innerHTML = slots
        .map((sl) => {
          const cls = sl.is_peak ? "is-peak" : sl.solar_kw > 80 ? "is-solar" : "";
          return `<div class="forecast-slot ${cls}">
            <span>${escapeHtml(sl.label)}</span>
            <strong>${sl.predicted_load_kw} kW</strong>
            <small>Solar ${sl.solar_kw} kW</small>
            <small>Rs ${Number(sl.tariff_inr).toFixed(2)}/kWh</small>
          </div>`;
        })
        .join("");
    }

    const want = chgFilter.toLowerCase();
    const rows = sessList.filter((s) => chgFilter === "all" || s.status.toLowerCase() === want);
    const tbody = document.getElementById("charging-tbody");
    if (tbody) {
      tbody.innerHTML = rows
        .map(
          (s) => `<tr>
            <td><strong>${escapeHtml(s.vehicle_code)}</strong><br><small>${escapeHtml(s.port_type)}</small></td>
            <td>${escapeHtml(s.station_code)} (${escapeHtml(s.bay_label)})</td>
            <td>${String(s.start_hour).padStart(2, "0")}:00 IST<br><small>${escapeHtml(s.rationale)}</small></td>
            <td class="num">Target ${s.target_soc_pct}%<br><small>Solar ${s.solar_share_pct}%</small></td>
            <td class="num">${s.planned_energy_kwh} kWh<br><small>Rs ${s.estimated_cost_inr}</small></td>
            <td><span class="status-badge ${statusBadgeClass(s.status)}">${escapeHtml(s.status)}</span></td>
            <td>${s.status !== "completed" ? `<button class="btn btn-secondary btn-sm" type="button" data-complete-session="${s.id}">Complete</button>` : "<small>Done</small>"}</td>
          </tr>`
        )
        .join("");
      document.getElementById("charging-count-label")?.replaceChildren(document.createTextNode(`Showing ${rows.length} sessions`));
    }
  }

  function renderAnalytics() {
    const s = appState.summary || {};
    const k = s.kpis || {};
    document.getElementById("an-sim-kwh")?.replaceChildren(document.createTextNode(String(k.total_simulated_kwh ?? 142.8)));
    document.getElementById("an-pred-kwh")?.replaceChildren(document.createTextNode(`/ ${k.total_predicted_kwh ?? 139.4} pred`));
    document.getElementById("an-avg-soc")?.replaceChildren(document.createTextNode(`${k.avg_soc_pct ?? 66.1}%`));
    document.getElementById("an-avg-soh")?.replaceChildren(document.createTextNode(`· ${k.avg_soh_pct ?? 91.5}% SoH`));
    document.getElementById("an-savings-inr")?.replaceChildren(document.createTextNode(`Rs ${Math.round(k.optimization_savings_inr ?? 348)}`));
    document.getElementById("an-savings-pct")?.replaceChildren(document.createTextNode(`${k.optimization_savings_pct ?? 28}% vs unoptimized peak`));
    document.getElementById("an-co2-kg")?.replaceChildren(document.createTextNode(String(k.co2_avoided_kg ?? 118.4)));

    const pairs =
      appState.analyticsRange === "month"
        ? [
            { label: "Wk 1", current: 710, previous: 810 },
            { label: "Wk 2", current: 685, previous: 790 },
            { label: "Wk 3", current: 642, previous: 775 },
            { label: "Wk 4", current: 618, previous: 760 },
          ]
        : (s.predicted_vs_actual || []).length
        ? s.predicted_vs_actual.map((p) => ({
            label: p.delivery_code.replace("ORD-NGP-", "#"),
            current: p.simulated_actual_kwh,
            previous: p.predicted_kwh,
          }))
        : [
            { label: "#401", current: 3.18, previous: 3.12 },
            { label: "#402", current: 6.19, previous: 6.08 },
          ];
    const anTotal = appState.analyticsRange === "month" ? 2655 + Number(k.total_simulated_kwh ?? 143) : (k.total_simulated_kwh ?? 142.8);
    document.getElementById("analytics-chart-total")?.replaceChildren(document.createTextNode(Number(anTotal).toFixed(1)));
    renderBarChart(document.getElementById("analytics-chart"), pairs);

    const anBody = document.getElementById("analytics-tbody");
    if (anBody) {
      anBody.innerHTML = (s.predicted_vs_actual || [])
        .map(
          (p) => `<tr>
            <td><strong>${escapeHtml(p.delivery_code)}</strong> (${escapeHtml(p.corridor)})</td>
            <td class="num">${p.simulated_actual_kwh} kWh</td>
            <td class="num">${p.predicted_kwh} kWh</td>
            <td class="num">${p.abs_error_kwh} kWh</td>
            <td class="num">${Number(s.environment?.solar_generation_kw ?? 185).toFixed(0)} kW PV</td>
            <td class="num">${Number(p.co2_avoided_kg ?? 3.1).toFixed(2)} kg</td>
          </tr>`
        )
        .join("");
    }

    // Live Model Evaluation & Drift Monitoring Table
    const mlBody = document.getElementById("ml-monitoring-tbody");
    const cmSummary = document.getElementById("ml-confusion-summary");
    const monItems = s.ml_status?.models || [];
    const savedModels = appState.mlMetrics?.models || {};
    if (mlBody) {
      if (!monItems.length) {
        mlBody.innerHTML = `<tr><td colspan="6">Backend offline — Physics Fallback active. Start FastAPI server to inspect saved test metrics and live drift telemetry.</td></tr>`;
      } else {
        mlBody.innerHTML = monItems
          .map((m) => {
            const tm = m.test_metrics || {};
            const saved = savedModels[m.model_key] || {};
            const splits = saved.sample_counts ? `${saved.sample_counts.train}/${saved.sample_counts.val}/${saved.sample_counts.test}` : String(m.training_sample_count || "--");
            const metricTxt =
              tm.accuracy !== undefined
                ? `MAE ${tm.mae} | R2 ${tm.r2} | Acc ${(tm.accuracy * 100).toFixed(1)}% | F1 ${(tm.f1_weighted * 100).toFixed(1)}%`
                : `MAE ${tm.mae ?? "--"} | RMSE ${tm.rmse ?? "--"} | R2 ${tm.r2 ?? "--"}`;
            const phys = saved.physics_baseline_test_metrics
              ? `MAE ${saved.physics_baseline_test_metrics.mae} | R2 ${saved.physics_baseline_test_metrics.r2}`
              : "Heuristic baseline";
            return `<tr>
              <td><strong>${escapeHtml(m.model_name)}</strong><br><small>${escapeHtml(m.selected_algorithm)}</small></td>
              <td class="num">${escapeHtml(m.model_version)}<br><small>Splits: ${escapeHtml(splits)}</small></td>
              <td class="num">${escapeHtml(metricTxt)}</td>
              <td class="num">${escapeHtml(phys)}</td>
              <td class="num" title="${escapeHtml(m.last_inference_time || "Awaiting call")}"><span class="nowrap-ts">${escapeHtml(m.last_inference_time ? m.last_inference_time.slice(11, 19) + " UTC" : "Awaiting call")}</span><br><small>${m.inference_count} calls · ${m.avg_latency_ms} ms</small></td>
              <td><span class="status-badge ${statusBadgeClass(m.drift_status)}">${escapeHtml(m.status)} (${m.drift_status})</span></td>
            </tr>`;
          })
          .join("");
      }
    }
    if (cmSummary) {
      const bhCm = savedModels.battery_health?.confusion_matrix;
      if (bhCm) {
        cmSummary.textContent = `Battery Risk Classifier Confusion Matrix (${bhCm.labels.join(" / ")}): ${JSON.stringify(bhCm.matrix)}`;
      }
    }
  }

  let stFilter = "all";
  function renderStations() {
    const stations =
      appState.depotScope === "all"
        ? appState.stations
        : appState.stations.filter((st) => st.hub === appState.depotScope);

    const totalP = stations.reduce((s, st) => s + st.total_ports, 0);
    const availP = stations.reduce((s, st) => s + (st.status === "online" ? st.available_ports : 0), 0);
    const offP = stations.reduce((s, st) => s + (st.status !== "online" ? st.total_ports : 0), 0);
    const useP = Math.max(0, totalP - availP - offP);

    document.getElementById("st-total")?.replaceChildren(document.createTextNode(String(totalP)));
    document.getElementById("st-avail")?.replaceChildren(document.createTextNode(String(availP)));
    document.getElementById("st-use")?.replaceChildren(document.createTextNode(String(useP)));
    document.getElementById("st-off")?.replaceChildren(document.createTextNode(String(offP)));

    const rescues = appState.summary?.rescue_paths || [];
    const rBanner = document.getElementById("stations-rescue-banner");
    const rText = document.getElementById("stations-rescue-text");
    const rBtn = document.getElementById("btn-dispatch-rescue");
    if (rBanner && rText && rBtn) {
      if (rescues.length) {
        const top = rescues[0];
        const target = top.rescue_station ? `${top.rescue_station.station_code} (${top.rescue_station.rescue_distance_km} km)` : "nearest hub";
        rText.textContent = `${top.vehicle_code} at ${top.current_soc_pct}% SoC (${top.current_hub}) -> dashed rescue path to ${target}.`;
        rBtn.dataset.rescueVehicle = top.vehicle_code;
        rBanner.hidden = false;
      } else {
        rBanner.hidden = true;
      }
    }

    const healthBar = document.getElementById("stations-health-bar");
    if (healthBar) {
      healthBar.innerHTML = appState.stations
        .map(
          (st) =>
            `<button class="pill-btn" type="button" data-toggle-station="${escapeHtml(st.code)}" aria-pressed="${st.status !== "online"}">${escapeHtml(st.code.replace("CHG-", ""))}: ${st.status === "online" ? "Online" : "FAULT"}</button>`
        )
        .join("");
    }

    const grid = document.getElementById("ports-grid");
    if (grid) {
      const cards = [];
      stations.forEach((st) => {
        for (let p = 1; p <= st.total_ports; p++) {
          const portState = st.status !== "online" ? "Offline" : p <= st.available_ports ? "Available" : "In use";
          if (stFilter !== "all" && portState !== stFilter) continue;
          cards.push(`<article class="port-card">
            <div class="port-card-top"><strong>${escapeHtml(st.code)} · Port ${p}</strong><span class="status-badge ${statusBadgeClass(portState)}">${portState}</span></div>
            <p class="port-meta">${escapeHtml(st.hub)} · ${st.max_power_kw} kW DC · Solar ${st.solar_capacity_kw} kW</p>
            <p class="port-meta">Tariff: Rs ${Number(st.tariff_inr_per_kwh).toFixed(2)}/kWh</p>
          </article>`);
        }
      });
      grid.innerHTML = cards.join("");
    }

    if (window.VoltRouteMap?.renderLiveFleet) {
      window.VoltRouteMap.renderLiveFleet({
        vehicles: appState.vehicles,
        deliveries: appState.deliveries,
        rescue_paths: rescues,
        nagpur_hubs: appState.summary?.nagpur_hubs,
      });
    }
  }

  let mtFilter = "all";
  function renderMaintenance() {
    const list = appState.tickets;
    const openTickets = list.filter((t) => t.status !== "resolved");
    document.getElementById("mt-open")?.replaceChildren(document.createTextNode(String(openTickets.length)));
    document.getElementById("mt-vehicles")?.replaceChildren(document.createTextNode(String(openTickets.length)));
    const offStations = appState.stations.filter((s) => s.status !== "online").length;
    document.getElementById("mt-chargers")?.replaceChildren(document.createTextNode(String(offStations)));
    const availPct = ((appState.vehicles.length - appState.vehicles.filter((v) => v.status === "maintenance").length) / Math.max(1, appState.vehicles.length)) * 100;
    document.getElementById("mt-avail")?.replaceChildren(document.createTextNode(`${availPct.toFixed(1)}%`));

    const rows = list.filter((t) => {
      if (mtFilter === "all") return true;
      if (mtFilter === "Resolved") return t.status === "resolved";
      if (mtFilter === "High") return t.severity === "high" || t.severity === "critical";
      return t.status === mtFilter.toLowerCase();
    });
    const tbody = document.getElementById("maintenance-tbody");
    if (tbody) {
      tbody.innerHTML = rows
        .map(
          (t) => `<tr>
            <td><strong>${escapeHtml(t.vehicle_code)}</strong><br><small>${escapeHtml(t.vehicle_model)}</small></td>
            <td>Vehicle BMS</td>
            <td>${escapeHtml(t.issue)}</td>
            <td>${escapeHtml(t.due_date)}</td>
            <td>Nagpur Depot Tech</td>
            <td><span class="status-badge ${statusBadgeClass(t.status === "resolved" ? "resolved" : t.severity)}">${escapeHtml(t.status)} (${escapeHtml(t.severity)})</span></td>
            <td>${t.status !== "resolved" ? `<button class="btn btn-secondary btn-sm" type="button" data-resolve-ticket="${t.id}">Resolve</button>` : "Closed"}</td>
          </tr>`
        )
        .join("");
      document.getElementById("maint-count-label")?.replaceChildren(document.createTextNode(`Showing ${rows.length} work orders`));
    }
  }

  function renderReports() {
    document.getElementById("rep-vehicles")?.replaceChildren(document.createTextNode(String(appState.vehicles.length)));
    document.getElementById("rep-routes")?.replaceChildren(document.createTextNode(String(appState.deliveries.length)));
    document.getElementById("rep-sessions")?.replaceChildren(document.createTextNode(String(appState.sessions.length)));
    document.getElementById("rep-orders")?.replaceChildren(
      document.createTextNode(String(appState.tickets.filter((t) => t.status !== "resolved").length))
    );
  }

  function populateFormSelects() {
    if (!appState.vehicles.length) return;
    const vehSelects = [document.getElementById("chg-veh"), document.getElementById("mt-item")].filter(Boolean);
    vehSelects.forEach((sel) => {
      const prev = sel.value;
      sel.innerHTML = appState.vehicles
        .map((v) => `<option value="${escapeHtml(v.code)}">${escapeHtml(v.code)} · ${escapeHtml(v.vehicle_model)} (${v.soc_pct}%)</option>`)
        .join("");
      if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
    });
  }

  function renderActivePage() {
    renderNotifications();
    populateFormSelects();
    if (page === "overview") renderOverview();
    else if (page === "fleet") renderFleet();
    else if (page === "deliveries") renderDeliveries();
    else if (page === "charging") renderCharging();
    else if (page === "analytics") renderAnalytics();
    else if (page === "stations") renderStations();
    else if (page === "maintenance") renderMaintenance();
    else if (page === "reports") renderReports();
  }

  /* -------------------- Interactive Action Handlers -------------------- */
  function bindInteractiveEvents() {
    initFilterGroup("fleet-filters", (v) => { fleetFilter = v; renderFleet(); });
    initFilterGroup("deliveries-filters", (v) => { delFilter = v; renderDeliveries(); });
    initFilterGroup("charging-filters", (v) => { chgFilter = v; renderCharging(); });
    initFilterGroup("stations-filters", (v) => { stFilter = v; renderStations(); });
    initFilterGroup("maint-filters", (v) => { mtFilter = v; renderMaintenance(); });
    initFilterGroup("analytics-range", (v) => { appState.analyticsRange = v; renderAnalytics(); });

    document.getElementById("overview-timeframe")?.addEventListener("change", renderOverview);
    document.getElementById("overview-search")?.addEventListener("input", renderOverview);
    document.getElementById("fleet-search")?.addEventListener("input", renderFleet);
    document.getElementById("deliveries-search")?.addEventListener("input", renderDeliveries);

    // Simulation ticks & disruptions
    document.addEventListener("click", async (event) => {
      const tickBtn = event.target.closest("[data-sim-tick]");
      if (tickBtn) {
        const hrs = Number(tickBtn.getAttribute("data-sim-tick") || 1);
        if (appState.online) {
          try {
            const res = await probeAndRequest(`/api/simulation/tick?hours=${hrs}`, { method: "POST" });
            showToast(res.last_tick_note || `Simulated +${hrs}h in Nagpur.`);
            await loadBackendData(false);
            return;
          } catch (e) { showToast(`Simulation failed: ${e.message}`); }
        } else {
          appState.summary.environment.sim_hour = (appState.summary.environment.sim_hour + hrs) % 24;
          appState.summary.environment.time_label = `${String(appState.summary.environment.sim_hour).padStart(2, "0")}:00 IST (Physics Fallback)`;
          saveOfflineState();
          showToast(`Physics Fallback simulated +${hrs}h.`);
          renderOverview();
        }
      }

      const disBtn = event.target.closest("[data-disruption]");
      if (disBtn) {
        const kind = disBtn.getAttribute("data-disruption");
        if (appState.online) {
          try {
            const res = await probeAndRequest("/api/simulation/disruption", {
              method: "POST",
              body: JSON.stringify({ kind }),
            });
            showToast(res.message);
            await loadBackendData(false);
            return;
          } catch (e) { showToast(`Disruption failed: ${e.message}`); }
        } else {
          if (kind === "traffic_surge") appState.summary.environment.traffic_level = "severe";
          else if (kind === "low_battery_emergency" && appState.vehicles[0]) {
            appState.vehicles[0].soc_pct = 14.5;
            appState.vehicles[0].status = "rescue-needed";
          } else if (kind === "restore_nominal") {
            appState.summary.environment.traffic_level = "moderate";
          }
          saveOfflineState();
          renderActivePage();
          showToast(`Physics Fallback disruption '${kind}' applied.`);
        }
      }

      const rescueBtn = event.target.closest("[data-rescue-code], #btn-dispatch-rescue");
      if (rescueBtn) {
        const code = rescueBtn.dataset.rescueCode || rescueBtn.dataset.rescueVehicle;
        if (code && appState.online) {
          try {
            const res = await probeAndRequest(`/api/vehicles/${encodeURIComponent(code)}/rescue`, { method: "POST" });
            showToast(`Rescue complete: ${res.vehicle.code} recharged at ${res.rescue_station.station_code}.`);
            await loadBackendData(false);
            return;
          } catch (e) { showToast(`Rescue failed: ${e.message}`); }
        } else if (code) {
          const v = appState.vehicles.find((x) => x.code === code);
          if (v) {
            v.soc_pct = Math.min(82, Math.max(38, v.soc_pct + 24));
            v.status = "charging";
            saveOfflineState();
            hydrateFallback();
            renderActivePage();
            showToast(`Physics Fallback rescued ${code} to ${v.soc_pct}% SoC.`);
          }
        }
      }

      const togCharge = event.target.closest("[data-toggle-charge-id]");
      if (togCharge) {
        const vid = Number(togCharge.getAttribute("data-toggle-charge-id"));
        const veh = appState.vehicles.find((v) => v.id === vid);
        if (veh) {
          const next = veh.status === "charging" ? "idle" : "charging";
          if (appState.online) {
            try {
              await probeAndRequest(`/api/vehicles/${vid}`, { method: "PATCH", body: JSON.stringify({ status: next }) });
              showToast(`${veh.code} set to ${next}.`);
              await loadBackendData(false);
            } catch (e) { showToast(e.message); }
          } else {
            veh.status = next;
            saveOfflineState();
            renderActivePage();
            showToast(`Physics Fallback: ${veh.code} set to ${next}.`);
          }
        }
      }

      const riskBtn = event.target.closest("[data-inspect-risk]");
      if (riskBtn) {
        const code = riskBtn.getAttribute("data-inspect-risk");
        const v = appState.vehicles.find((x) => x.code === code);
        if (v) {
          let diag = {
            degradation_risk_score: v.degradation_risk_score,
            risk_category: v.degradation_risk_category,
            contributing_factors: [`State of Health: ${v.soh_pct}%`, `Avg Temp: ${v.avg_temp_c ?? 35} C`, `Charge cycles: ${v.charging_cycles ?? 300}`],
            disclaimer: "Estimated operational stress risk only; not a laboratory EIS diagnostic.",
          };
          if (appState.online) {
            try {
              diag = await probeAndRequest("/api/ml/battery-risk", {
                method: "POST",
                body: JSON.stringify({
                  soh_pct: v.soh_pct,
                  deep_discharge_freq: v.deep_discharge_freq ?? 0.08,
                  fast_charging_freq: v.fast_charging_freq ?? 0.25,
                  avg_temp_c: v.avg_temp_c ?? 35.0,
                  charging_cycles: v.charging_cycles ?? 350,
                  battery_age_months: v.battery_age_months ?? 18,
                }),
              });
            } catch {}
          }
          document.getElementById("risk-dlg-veh")?.replaceChildren(document.createTextNode(`${v.code} (${v.vehicle_model})`));
          document.getElementById("risk-dlg-score")?.replaceChildren(document.createTextNode(String(diag.degradation_risk_score)));
          const catEl = document.getElementById("risk-dlg-cat");
          if (catEl) {
            catEl.textContent = diag.risk_category;
            catEl.className = `status-badge ${statusBadgeClass(diag.risk_category)}`;
          }
          document.getElementById("risk-dlg-disclaimer")?.replaceChildren(document.createTextNode(diag.disclaimer));
          const ul = document.getElementById("risk-dlg-factors");
          if (ul) {
            ul.innerHTML = (diag.contributing_factors || []).map((f) => `<li>${escapeHtml(f)}</li>`).join("");
          }
          document.getElementById("dialog-battery-risk")?.showModal();
        }
      }

      const compBtn = event.target.closest("[data-complete-session]");
      if (compBtn) {
        const sid = Number(compBtn.getAttribute("data-complete-session"));
        if (appState.online) {
          try {
            const res = await probeAndRequest(`/api/charging/sessions/${sid}/complete`, { method: "PATCH" });
            showToast(`Session completed: ${res.vehicle_code} charged to ${res.new_soc_pct}% SoC.`);
            await loadBackendData(false);
          } catch (e) { showToast(e.message); }
        } else {
          const sess = appState.sessions.find((x) => x.id === sid);
          if (sess) {
            sess.status = "completed";
            saveOfflineState();
            renderCharging();
            showToast("Physics Fallback: Charging session marked completed.");
          }
        }
      }

      const stToggle = event.target.closest("[data-toggle-station]");
      if (stToggle) {
        const scode = stToggle.getAttribute("data-toggle-station");
        if (appState.online) {
          try {
            const res = await probeAndRequest(`/api/charging/stations/${encodeURIComponent(scode)}/toggle`, { method: "PATCH" });
            showToast(`Station ${res.code} is now ${res.status} (${res.available_ports} bays available).`);
            await loadBackendData(false);
          } catch (e) { showToast(e.message); }
        }
      }

      const resolveBtn = event.target.closest("[data-resolve-ticket]");
      if (resolveBtn) {
        const tid = Number(resolveBtn.getAttribute("data-resolve-ticket"));
        if (appState.online) {
          try {
            await probeAndRequest(`/api/maintenance/${tid}/resolve`, { method: "PATCH" });
            showToast(`Maintenance ticket #${tid} resolved.`);
            await loadBackendData(false);
          } catch (e) { showToast(e.message); }
        } else {
          const tk = appState.tickets.find((x) => x.id === tid);
          if (tk) {
            tk.status = "resolved";
            saveOfflineState();
            renderMaintenance();
            showToast(`Physics Fallback resolved ticket #${tid}.`);
          }
        }
      }
    });

    // Live Dry-Run Dispatch Preview
    document.getElementById("btn-preview-dispatch")?.addEventListener("click", async () => {
      const form = document.getElementById("add-route-form");
      if (!form) return;
      const fd = new FormData(form);
      const origin = String(fd.get("originHub") || "MIHAN");
      const dest = String(fd.get("destinationHub") || "Sitabuldi");
      const payloadKg = Number(fd.get("payloadKg") || 420);
      const priority = String(fd.get("priority") || "normal");
      const deadlineMin = Number(fd.get("deadlineMin") || 65);
      const rawDist = fd.get("distanceKm");
      const distanceKm = rawDist ? Number(rawDist) : window.VoltRouteOptimizer?.roadDistanceKm(origin, dest) || 12.5;

      if (appState.online) {
        try {
          const opt = await probeAndRequest("/api/optimization/dispatch", {
            method: "POST",
            body: JSON.stringify({
              origin_hub: origin,
              destination_hub: dest,
              distance_km: distanceKm,
              payload_kg: payloadKg,
              priority,
              deadline_minutes: deadlineMin,
            }),
          });
          appState.lastOptimization = opt;
          form.closest("dialog")?.close();
          renderDeliveries();
          showToast(opt.explanation);
          return;
        } catch (e) { showToast(`Preview failed: ${e.message}`); return; }
      }
      if (window.VoltRouteOptimizer) {
        const opt = window.VoltRouteOptimizer.selectOptimalVehicleFallback(
          appState.vehicles,
          { origin_hub: origin, destination_hub: dest, distance_km: distanceKm, payload_kg: payloadKg, priority, deadline_minutes: deadlineMin },
          7.35, "moderate", 37.5
        );
        appState.lastOptimization = opt;
        form.closest("dialog")?.close();
        renderDeliveries();
        showToast(opt.explanation);
      }
    });

    // Interactive ML Playground Form (analytics.html)
    document.getElementById("ml-playground-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const fd = new FormData(event.target);
      const vModel = String(fd.get("vehicleModel") || "Tata Ace EV");
      const specs = {
        "Tata Ace EV": { cap: 21.3, maxP: 600, eff: 0.165 },
        "Euler HiLoad EV": { cap: 13.0, maxP: 688, eff: 0.115 },
        "Mahindra Treo Zor": { cap: 7.37, maxP: 550, eff: 0.088 },
        "Switch IeV4": { cap: 32.2, maxP: 1750, eff: 0.245 },
        "Tata Ultra T.7 EV": { cap: 62.5, maxP: 3500, eff: 0.440 },
      }[vModel] || { cap: 21.3, maxP: 600, eff: 0.165 };
      const dist = Number(fd.get("distanceKm") || 18.5);
      const payload = Math.min(specs.maxP, Number(fd.get("payloadKg") || 420));
      const soc = Number(fd.get("socPct") || 76);
      const temp = Number(fd.get("tempC") || 39);
      const traffic = String(fd.get("traffic") || "moderate");
      const mult = { low: 1.0, moderate: 1.14, heavy: 1.32, severe: 1.54 }[traffic] || 1.14;
      const outEl = document.getElementById("ml-play-result");

      if (appState.online) {
        try {
          const eRes = await probeAndRequest("/api/ml/predict-energy", {
            method: "POST",
            body: JSON.stringify({
              distance_km: dist, vehicle_model: vModel, battery_capacity_kwh: specs.cap,
              current_soc_pct: soc, payload_kg: payload, max_payload_kg: specs.maxP,
              avg_speed_kmph: 32.0, traffic_condition: traffic, road_gradient_pct: 0.5,
              temperature_c: temp, vehicle_efficiency_kwh_per_km: specs.eff,
            }),
          });
          const [socRes, etaRes] = await Promise.all([
            probeAndRequest("/api/ml/predict-soc", {
              method: "POST",
              body: JSON.stringify({
                initial_soc_pct: soc, battery_capacity_kwh: specs.cap, distance_km: dist,
                predicted_energy_kwh: eRes.predicted_energy_kwh, vehicle_efficiency_kwh_per_km: specs.eff,
                payload_kg: payload, traffic_multiplier: mult, charging_energy_kwh: 0.0,
              }),
            }),
            probeAndRequest("/api/ml/predict-eta", {
              method: "POST",
              body: JSON.stringify({
                distance_km: dist, avg_speed_kmph: 32.0, traffic_condition: traffic,
                delivery_priority: "normal", vehicle_model: vModel, hour_of_day: 13, stop_duration_min: 10.0,
              }),
            }),
          ]);
          if (outEl) {
            outEl.textContent = `ML Prediction: ${eRes.predicted_energy_kwh} kWh (physics ${eRes.physics_baseline_kwh} kWh) · Final SoC ${socRes.predicted_final_soc_pct}% · ETA ${etaRes.predicted_eta_min} min · Latency ${eRes.latency_ms} ms`;
          }
          appState.summary = await probeAndRequest("/api/analytics/summary");
          renderAnalytics();
          return;
        } catch (e) {
          if (outEl) outEl.textContent = `ML error: ${e.message}`;
          return;
        }
      }
      if (window.VoltRouteOptimizer && outEl) {
        const pe = window.VoltRouteOptimizer.physicsEnergyEstimateKwh(dist, specs.eff, payload, specs.maxP, traffic, temp);
        const ps = window.VoltRouteOptimizer.physicsFinalSocPct(soc, specs.cap, pe, 0);
        const pt = window.VoltRouteOptimizer.physicsEtaMinutes(dist, 32, traffic, "normal");
        outEl.textContent = `Physics Fallback Prediction: ${pe} kWh · Final SoC ${ps}% · ETA ${pt} min`;
      }
    });

    // Optimize Pending Deliveries
    document.getElementById("btn-optimize-routes")?.addEventListener("click", async () => {
      if (appState.online) {
        try {
          const res = await probeAndRequest("/api/optimization/optimize-pending", { method: "POST" });
          if (res.results?.length) appState.lastOptimization = res.results[0];
          showToast(`Hybrid Optimizer assigned ${res.assigned} of ${res.processed} pending Nagpur orders.`);
          await loadBackendData(false);
          return;
        } catch (e) { showToast(`Optimizer failed: ${e.message}`); }
      }
      const pending = appState.deliveries.find((d) => d.status === "pending");
      if (pending && window.VoltRouteOptimizer) {
        const opt = window.VoltRouteOptimizer.selectOptimalVehicleFallback(appState.vehicles, pending, 7.35, "moderate", 37.5);
        appState.lastOptimization = opt;
        if (opt.feasible && opt.selected_vehicle) {
          pending.status = "assigned";
          pending.assigned_vehicle_code = opt.selected_vehicle.vehicle_code;
          pending.decision_explanation = opt.explanation;
          saveOfflineState();
        }
        renderDeliveries();
        showToast(opt.explanation);
      }
    });

    // Optimize Charging Schedule
    document.getElementById("btn-shift-offpeak")?.addEventListener("click", async () => {
      if (appState.online) {
        try {
          const plan = await probeAndRequest("/api/charging/schedule/optimize", { method: "POST" });
          appState.chargingPlan = plan;
          showToast(`Solar/ToD scheduler aligned ${plan.scheduled_sessions.length} bays (best window ${plan.recommended_window_hour}).`);
          await loadBackendData(false);
        } catch (e) { showToast(`Charging schedule failed: ${e.message}`); }
      } else {
        showToast("Physics Fallback: Non-urgent bays shifted to 13:00 IST rooftop solar window.");
      }
    });

    // New Delivery Order (Hybrid ML Optimizer)
    document.getElementById("add-route-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const fd = new FormData(event.target);
      const origin = String(fd.get("originHub") || "MIHAN");
      const dest = String(fd.get("destinationHub") || "Sitabuldi");
      const payloadKg = Number(fd.get("payloadKg") || 420);
      const priority = String(fd.get("priority") || "normal");
      const deadlineMin = Number(fd.get("deadlineMin") || 65);
      const rawDist = fd.get("distanceKm");
      const distanceKm = rawDist ? Number(rawDist) : window.VoltRouteOptimizer?.roadDistanceKm(origin, dest) || 12.5;

      if (appState.online) {
        try {
          const res = await probeAndRequest("/api/deliveries", {
            method: "POST",
            body: JSON.stringify({
              origin_hub: origin,
              destination_hub: dest,
              distance_km: distanceKm,
              payload_kg: payloadKg,
              priority,
              deadline_minutes: deadlineMin,
              auto_assign: true,
            }),
          });
          appState.lastOptimization = res.optimization;
          event.target.closest("dialog")?.close();
          await loadBackendData(false);
          showToast(res.optimization?.explanation || `Created ${res.delivery.code}`);
          return;
        } catch (e) { showToast(`Order failed: ${e.message}`); return; }
      }

      if (window.VoltRouteOptimizer) {
        const order = {
          id: Date.now(),
          code: `ORD-NGP-${410 + appState.deliveries.length}`,
          origin_hub: origin,
          destination_hub: dest,
          distance_km: distanceKm,
          payload_kg: payloadKg,
          priority,
          deadline_minutes: deadlineMin,
        };
        const opt = window.VoltRouteOptimizer.selectOptimalVehicleFallback(appState.vehicles, order, 7.35, "moderate", 37.5);
        appState.lastOptimization = opt;
        order.status = opt.feasible ? "assigned" : "infeasible";
        order.assigned_vehicle_code = opt.selected_vehicle?.vehicle_code || null;
        order.predicted_energy_kwh = opt.selected_vehicle?.predicted_energy_kwh || null;
        order.predicted_final_soc_pct = opt.selected_vehicle?.predicted_final_soc_pct || null;
        order.predicted_eta_min = opt.selected_vehicle?.predicted_eta_min || null;
        order.decision_explanation = opt.explanation;
        appState.deliveries.unshift(order);
        saveOfflineState();
        event.target.closest("dialog")?.close();
        renderActivePage();
        showToast(opt.explanation);
      }
    });

    // Add Vehicle Form
    document.getElementById("add-vehicle-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const fd = new FormData(event.target);
      const body = {
        code: String(fd.get("code") || "").trim(),
        name: String(fd.get("name") || "").trim(),
        vehicle_model: String(fd.get("model") || "Tata Ace EV"),
        hub: String(fd.get("hub") || "MIHAN"),
        soc_pct: Number(fd.get("soc") || 85),
        soh_pct: Number(fd.get("soh") || 95),
      };
      if (appState.online) {
        try {
          await probeAndRequest("/api/vehicles", { method: "POST", body: JSON.stringify(body) });
          event.target.closest("dialog")?.close();
          event.target.reset();
          await loadBackendData(false);
          showToast(`Registered ${body.code} into Nagpur fleet.`);
          return;
        } catch (e) { showToast(`Registration failed: ${e.message}`); return; }
      }
      const catalog = { "Tata Ace EV": [21.3, 600, 0.165], "Euler HiLoad EV": [13.0, 688, 0.115], "Mahindra Treo Zor": [7.37, 550, 0.088], "Switch IeV4": [32.2, 1750, 0.245], "Tata Ultra T.7 EV": [62.5, 3500, 0.44] }[body.vehicle_model] || [21.3, 600, 0.165];
      appState.vehicles.push({
        id: Date.now(), ...body, status: body.soc_pct < 20 ? "rescue-needed" : "idle",
        lat: 21.0583, lng: 79.0264, battery_capacity_kwh: catalog[0], max_payload_kg: catalog[1], efficiency_kwh_per_km: catalog[2],
        predicted_range_km: Number((((Math.max(0, body.soc_pct - 20) / 100) * catalog[0]) / (catalog[2] * 1.12)).toFixed(1)),
        degradation_risk_score: body.soh_pct < 85 ? 0.62 : 0.18, degradation_risk_category: body.soh_pct < 85 ? "high" : "low",
        assigned_route: `Standby at ${body.hub}`,
      });
      saveOfflineState();
      event.target.closest("dialog")?.close();
      event.target.reset();
      renderActivePage();
      showToast(`Physics Fallback registered ${body.code} locally.`);
    });

    // Schedule Charging Session Form
    document.getElementById("add-charge-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const fd = new FormData(event.target);
      const body = {
        vehicle_code: String(fd.get("vehicleCode") || "EV-NGP-07"),
        station_code: String(fd.get("stationCode") || "CHG-MIHAN"),
        target_soc_pct: Number(fd.get("targetSocPct") || 85),
        start_hour: Number(fd.get("startHour") || 13),
      };
      if (appState.online) {
        try {
          await probeAndRequest("/api/charging/sessions", { method: "POST", body: JSON.stringify(body) });
          event.target.closest("dialog")?.close();
          await loadBackendData(false);
          showToast(`Scheduled charging session for ${body.vehicle_code} at ${body.station_code}.`);
          return;
        } catch (e) { showToast(`Scheduling failed: ${e.message}`); return; }
      }
      appState.sessions.unshift({
        id: Date.now(), vehicle_code: body.vehicle_code, station_code: body.station_code, hub: "MIHAN",
        bay_label: "LOCAL-BAY", port_type: "DC Fast", status: "scheduled", start_hour: body.start_hour,
        target_soc_pct: body.target_soc_pct, planned_energy_kwh: 8.5, estimated_cost_inr: 46.0, solar_share_pct: 60, rationale: "Physics Fallback session",
      });
      saveOfflineState();
      event.target.closest("dialog")?.close();
      renderActivePage();
      showToast(`Physics Fallback scheduled ${body.vehicle_code}.`);
    });

    // Maintenance Work Order Form
    document.getElementById("add-maint-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const fd = new FormData(event.target);
      const body = {
        vehicle_code: String(fd.get("vehicleCode") || "").trim(),
        severity: String(fd.get("severity") || "medium"),
        due_date: String(fd.get("dueDate") || "Today"),
        issue: String(fd.get("issue") || "").trim(),
      };
      if (appState.online) {
        try {
          await probeAndRequest("/api/maintenance", { method: "POST", body: JSON.stringify(body) });
          event.target.closest("dialog")?.close();
          event.target.reset();
          await loadBackendData(false);
          showToast(`Created work order for ${body.vehicle_code}.`);
          return;
        } catch (e) { showToast(`Ticket error: ${e.message}`); return; }
      }
      appState.tickets.unshift({ id: Date.now(), vehicle_code: body.vehicle_code, vehicle_model: "Commercial EV", ...body, status: "open" });
      saveOfflineState();
      event.target.closest("dialog")?.close();
      renderActivePage();
      showToast(`Physics Fallback created work order for ${body.vehicle_code}.`);
    });

    // CSV / JSON Exports + PDF Print
    document.getElementById("btn-print-pdf")?.addEventListener("click", () => {
      window.print();
    });

    document.addEventListener("click", async (event) => {
      const btn = event.target.closest("[data-export]");
      if (!btn) return;
      const datasetKey = btn.getAttribute("data-export");
      const format = btn.getAttribute("data-format") || "csv";
      let reportBundle = appState.reports;
      if (appState.online && !reportBundle) {
        try {
          reportBundle = await probeAndRequest("/api/analytics/reports");
          appState.reports = reportBundle;
        } catch {}
      }
      const fallbackMap = {
        daily_fleet: appState.vehicles,
        fleet: appState.vehicles,
        ml_predictions: appState.deliveries,
        optimization: appState.deliveries,
        deliveries: appState.deliveries,
        battery_health: appState.vehicles,
        charging_schedule: appState.sessions,
        charging: appState.sessions,
        maintenance: appState.tickets,
      };
      const rows = (reportBundle && reportBundle[datasetKey]) || fallbackMap[datasetKey] || [];
      if (!rows.length) { showToast("No rows available to export."); return; }

      let content = "";
      let mime = "text/csv;charset=utf-8";
      if (format === "json") {
        content = JSON.stringify(rows, null, 2);
        mime = "application/json;charset=utf-8";
      } else {
        const headers = Object.keys(rows[0]);
        const escCsv = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
        content = [headers.join(","), ...rows.map((r) => headers.map((h) => escCsv(r[h])).join(","))].join("\n");
      }
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `voltroute_${datasetKey}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported voltroute_${datasetKey}.${format} (${rows.length} rows).`);
    });
  }

  /* -------------------- Bootstrap -------------------- */
  initThemeAndChrome();
  bindInteractiveEvents();
  loadBackendData(false);
})();

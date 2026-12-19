// Source: Google Maps Platform Code Assist (for optional Google Maps mode via dynamic library loader)
(() => {
  "use strict";

  const GMAPS_KEY_STORAGE = "voltfleet-gmaps-key";
  const REPORTS_STORAGE_KEY = "voltfleet-road-condition-reports";
  const ATTRIBUTION_ID = "gmp_git_agentskills_v1";

  const keyForm = document.getElementById("gmaps-key-form");
  const keyInput = document.getElementById("gmaps-key-input");
  const clearKeyButton = document.getElementById("gmaps-key-clear");
  const mapBadge = document.getElementById("gmaps-badge");
  const mapElement = document.getElementById("station-map");
  const mapStatus = document.getElementById("station-map-status");
  const searchForm = document.getElementById("station-map-search");
  const addressInput = document.getElementById("station-map-address");
  const feedbackForm = document.getElementById("road-feedback-form");
  const feedbackLocation = document.getElementById("road-feedback-location");
  const feedbackStatus = document.getElementById("road-feedback-status");
  const reportsElement = document.getElementById("road-feedback-reports");
  const currentLocationButton = document.getElementById("use-current-location");

  if (!mapElement || !mapStatus || !searchForm || !addressInput || !feedbackForm ||
      !feedbackLocation || !reportsElement || !currentLocationButton) {
    return;
  }

  let mode = "osm"; // "osm" (Leaflet + OpenStreetMap) or "google" (Google Maps JS API)
  let osmMap = null;
  let osmSearchMarker = null;
  let osmDraftMarker = null;
  let gMap = null;
  let gInfoWindow = null;
  let gGeocoder = null;
  let gPlaceClass = null;
  let gAdvMarkerClass = null;
  let gPinClass = null;
  let gSearchMarker = null;
  let gDraftMarker = null;
  let selectedLocation = null;
  let reports = [];
  let osmFleetLayer = null;
  let gFleetMarkers = [];
  let gPolylines = [];
  let lastLivePayload = null;

  const sampleDepots = [
    { name: "MIHAN Cargo Solar Superhub", detail: "4 ports · 120 kW DC + 90 kW PV", position: { lat: 21.0583, lng: 79.0264 } },
    { name: "Sitabuldi Zero Mile Express Hub", detail: "2 ports · 60 kW DC + 35 kW PV", position: { lat: 21.1458, lng: 79.0806 } },
    { name: "Hingna MIDC Industrial Dock", detail: "2 ports · 60 kW DC + 70 kW PV", position: { lat: 21.1017, lng: 78.9838 } },
    { name: "Dharampeth West Retail Node", detail: "Last-mile delivery transfer zone", position: { lat: 21.1419, lng: 79.0596 } },
    { name: "Wardha Road Airport Station", detail: "2 ports · 80 kW DC + 55 kW PV", position: { lat: 21.0964, lng: 79.0628 } },
    { name: "Mankapur North Ring Chargers", detail: "2 ports · 45 kW DC + 45 kW PV", position: { lat: 21.1869, lng: 79.0762 } }
  ];

  const getStoredKey = () => {
    try {
      const localKey = (localStorage.getItem(GMAPS_KEY_STORAGE) || "").trim();
      if (localKey) return localKey;
    } catch {}
    return (window.VOLTFLEET_MAPS_CONFIG?.apiKey || "").trim();
  };

  const setMapStatus = (message, isError = false) => {
    mapStatus.textContent = message;
    mapStatus.classList.toggle("is-error", Boolean(isError));
  };

  const setFeedbackStatus = (message, isError = false) => {
    if (!feedbackStatus) return;
    feedbackStatus.textContent = message;
    feedbackStatus.classList.toggle("is-error", Boolean(isError));
  };

  const setFeedbackLocation = (message, isError = false) => {
    feedbackLocation.textContent = message;
    feedbackLocation.classList.toggle("is-error", Boolean(isError));
  };

  const setBadgeState = (label, cls) => {
    if (!mapBadge) return;
    mapBadge.textContent = label;
    mapBadge.className = `status-badge ${cls}`;
  };

  const readReports = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(REPORTS_STORAGE_KEY) || "[]");
      if (!Array.isArray(saved)) throw new Error("Saved reports are not in the expected format.");
      return saved.filter((report) =>
        report &&
        typeof report.partner === "string" &&
        typeof report.condition === "string" &&
        report.location &&
        Number.isFinite(report.location.lat) &&
        Number.isFinite(report.location.lng)
      );
    } catch (error) {
      setFeedbackStatus(`Could not read saved road reports: ${error.message}`, true);
      return [];
    }
  };

  const saveReports = () => {
    try {
      localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(reports));
      return true;
    } catch (error) {
      setFeedbackStatus(`Could not save this report: ${error.message}`, true);
      return false;
    }
  };

  const renderReports = () => {
    reportsElement.replaceChildren();

    if (!reports.length) {
      const empty = document.createElement("p");
      empty.className = "gmaps-key-help";
      empty.textContent = "No road reports saved in this browser yet.";
      reportsElement.appendChild(empty);
      return;
    }

    const heading = document.createElement("h4");
    heading.textContent = `Recent reports (${reports.length})`;
    reportsElement.appendChild(heading);

    reports.slice(0, 5).forEach((report) => {
      const item = document.createElement("article");
      item.className = "road-feedback-item";
      const title = document.createElement("strong");
      title.textContent = `${report.condition} · ${report.severity}`;
      const description = document.createElement("p");
      description.textContent = report.details;
      const meta = document.createElement("small");
      meta.textContent = `${report.partner} · ${report.location.lat.toFixed(5)}, ${report.location.lng.toFixed(5)}`;
      item.append(title, description, meta);
      reportsElement.appendChild(item);
    });
  };

  const buildPopupNode = (titleText, bodyText, footerText) => {
    const box = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = titleText;
    const body = document.createElement("p");
    body.style.margin = "4px 0";
    body.textContent = bodyText;
    box.append(title, body);
    if (footerText) {
      const footer = document.createElement("small");
      footer.textContent = footerText;
      box.append(footer);
    }
    return box;
  };

  // --- Shared Feedback Marker Dispatcher ---
  const createFeedbackMarker = (report) => {
    const palette = {
      Low: { bg: "#0284c7", border: "#075985", glyph: "L" },
      Moderate: { bg: "#d97706", border: "#92400e", glyph: "M" },
      High: { bg: "#dc2626", border: "#991b1b", glyph: "H" }
    };
    const style = palette[report.severity] || palette.Moderate;

    if (mode === "google" && gMap && gAdvMarkerClass && gPinClass) {
      const pin = new gPinClass({
        background: style.bg,
        borderColor: style.border,
        glyphColor: "#ffffff",
        glyphText: style.glyph,
        scale: 1.05
      });
      const marker = new gAdvMarkerClass({
        map: gMap,
        position: report.location,
        title: `${report.condition} · ${report.severity}`,
        content: pin
      });
      marker.addListener("click", () => {
        if (!gInfoWindow) return;
        gInfoWindow.close();
        gInfoWindow.setContent(buildPopupNode(`${report.condition} · ${report.severity}`, report.details, `Reported by ${report.partner}`));
        gInfoWindow.open({ map: gMap, anchor: marker });
      });
      return;
    }

    if (mode === "osm" && osmMap && window.L) {
      const marker = window.L.circleMarker([report.location.lat, report.location.lng], {
        radius: 8,
        color: "#ffffff",
        weight: 2,
        fillColor: style.bg,
        fillOpacity: 0.95
      }).addTo(osmMap);
      marker.bindPopup(buildPopupNode(`${report.condition} · ${report.severity}`, report.details, `Reported by ${report.partner}`));
    }
  };

  const setDraftLocation = async (position) => {
    selectedLocation = { lat: position.lat, lng: position.lng };
    const coordsText = `${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`;
    setFeedbackLocation(`Pinned location: ${coordsText}`);

    if (mode === "google" && gMap && gAdvMarkerClass && gPinClass) {
      if (!gDraftMarker) {
        const pin = new gPinClass({
          background: "#0ea5e9",
          borderColor: "#0369a1",
          glyphColor: "#ffffff",
          glyphText: "+",
          scale: 1.15
        });
        gDraftMarker = new gAdvMarkerClass({
          map: gMap,
          position: selectedLocation,
          gmpDraggable: true,
          title: "Road report pin (drag to adjust)",
          content: pin
        });
        gDraftMarker.addListener("dragend", () => {
          const pos = gDraftMarker.position;
          if (!pos) return;
          const lat = typeof pos.lat === "function" ? pos.lat() : pos.lat;
          const lng = typeof pos.lng === "function" ? pos.lng() : pos.lng;
          setDraftLocation({ lat, lng });
        });
      } else {
        gDraftMarker.position = selectedLocation;
      }
      gMap.panTo(selectedLocation);

      if (gGeocoder) {
        try {
          const response = await gGeocoder.geocode({ location: selectedLocation });
          if (response.results?.[0]) {
            setFeedbackLocation(`Pinned near ${response.results[0].formatted_address}`);
          }
        } catch {}
      }
      return;
    }

    if (mode === "osm" && osmMap && window.L) {
      if (!osmDraftMarker) {
        osmDraftMarker = window.L.marker([position.lat, position.lng], { draggable: true })
          .addTo(osmMap)
          .bindPopup("Pinned road report location (drag to adjust)");
        osmDraftMarker.on("dragend", () => {
          const pos = osmDraftMarker.getLatLng();
          setDraftLocation({ lat: pos.lat, lng: pos.lng });
        });
      } else {
        osmDraftMarker.setLatLng([position.lat, position.lng]);
      }
      osmMap.panTo([position.lat, position.lng]);

      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(position.lat)}&lon=${encodeURIComponent(position.lng)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (data?.display_name) {
            setFeedbackLocation(`Pinned near ${data.display_name}`);
          }
        }
      } catch {}
    }
  };

  // --- Mode 1: Instant No-Key Default Map (Leaflet + OpenStreetMap) ---
  const loadLeafletAssets = () => {
    if (window.L) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.append(link);

      const script = document.createElement("script");
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Could not load Leaflet map library."));
      document.head.append(script);
    });
  };

  const initializeOpenStreetMap = async () => {
    mode = "osm";
    try {
      setBadgeState("Loading Map...", "badge-charging");
      setMapStatus("Loading interactive OpenStreetMap depot view...");
      await loadLeafletAssets();

      mapElement.replaceChildren();
      osmMap = window.L.map(mapElement, {
        center: [sampleDepots[0].position.lat, sampleDepots[0].position.lng],
        zoom: 11
      });

      window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors"
      }).addTo(osmMap);

      const bounds = [];
      sampleDepots.forEach((depot) => {
        const coords = [depot.position.lat, depot.position.lng];
        bounds.push(coords);
        const depotPin = window.L.circleMarker(coords, {
          radius: 9,
          color: "#ffffff",
          weight: 2.5,
          fillColor: "#0f766e",
          fillOpacity: 1
        }).addTo(osmMap);
        depotPin.bindPopup(buildPopupNode(depot.name, depot.detail));
      });
      if (bounds.length) {
        osmMap.fitBounds(bounds, { padding: [36, 36] });
      }
      osmFleetLayer = window.L.layerGroup().addTo(osmMap);

      reports.forEach(createFeedbackMarker);
      if (lastLivePayload) renderLiveFleet(lastLivePayload);

      osmMap.on("click", (event) => {
        setDraftLocation({ lat: event.latlng.lat, lng: event.latlng.lng });
      });

      setBadgeState("OpenStreetMap Active · Nagpur", "badge-ready");
      setMapStatus("Live Nagpur map ready. Click any EV or hub marker, view dashed rescue paths, or pin a road report.");
    } catch (error) {
      setBadgeState("Map Load Error", "badge-danger");
      setMapStatus(`Unable to load map: ${error.message}`, true);
    }
  };

  // --- Mode 2: Optional Pure Google Maps Platform Mode ---
  const loadGoogleMapsBootstrap = (apiKey) => {
    if (window.google?.maps?.importLibrary) return Promise.resolve();
    return new Promise((resolve) => {
      ((g) => {
        var h, a, k, p = "The Google Maps JavaScript API", c = "google", l = "importLibrary", q = "__ib__", m = document, b = window;
        b = b[c] || (b[c] = {});
        var d = b.maps || (b.maps = {}), r = new Set(), e = new URLSearchParams();
        var u = () => h || (h = new Promise(async (f, n) => {
          await (a = m.createElement("script"));
          e.set("libraries", [...r] + "");
          for (k in g) e.set(k.replace(/[A-Z]/g, (t) => "_" + t[0].toLowerCase()), g[k]);
          e.set("callback", c + ".maps." + q);
          a.src = `https://maps.${c}apis.com/maps/api/js?` + e;
          d[q] = f;
          a.onerror = () => { h = null; n(Error(p + " could not load.")); };
          a.nonce = m.querySelector("script[nonce]")?.nonce || "";
          m.head.append(a);
        }));
        d[l] ? resolve() : (d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n)));
      })({ key: apiKey, v: "weekly" });
      resolve();
    });
  };

  const getDesiredMapScheme = (ColorScheme) => {
    const meta = document.querySelector('meta[name="color-scheme"]')?.getAttribute("content") || "light dark";
    if (meta === "dark") return ColorScheme.DARK;
    if (meta === "light") return ColorScheme.LIGHT;
    return ColorScheme.FOLLOW_SYSTEM;
  };

  const initializeGoogleMap = async (apiKey) => {
    mode = "google";
    window.gm_authFailure = () => {
      setBadgeState("Auth Failed", "badge-danger");
      setMapStatus("Google Maps authentication failed. Check enabled APIs and HTTP referrer restrictions, or click Use Default Map.", true);
    };

    try {
      setBadgeState("Loading Google Maps...", "badge-charging");
      setMapStatus("Loading Google Maps JavaScript API...");
      await loadGoogleMapsBootstrap(apiKey);

      const [mapsLib, markerLib, coreLib] = await Promise.all([
        google.maps.importLibrary("maps"),
        google.maps.importLibrary("marker"),
        google.maps.importLibrary("core")
      ]);

      const { Map, InfoWindow } = mapsLib;
      gAdvMarkerClass = markerLib.AdvancedMarkerElement;
      gPinClass = markerLib.PinElement;
      const { ColorScheme } = coreLib;

      try { gGeocoder = new (await google.maps.importLibrary("geocoding")).Geocoder(); } catch { gGeocoder = null; }
      try { gPlaceClass = (await google.maps.importLibrary("places")).Place; } catch { gPlaceClass = null; }

      mapElement.replaceChildren();
      gMap = new Map(mapElement, {
        center: sampleDepots[0].position,
        zoom: 11,
        mapId: "DEMO_MAP_ID",
        colorScheme: getDesiredMapScheme(ColorScheme),
        gestureHandling: "greedy",
        internalUsageAttributionIds: [ATTRIBUTION_ID]
      });

      gInfoWindow = new InfoWindow();
      sampleDepots.forEach((depot, idx) => {
        const pin = new gPinClass({
          background: "#0f766e",
          borderColor: "#115e59",
          glyphColor: "#ffffff",
          glyphText: String(idx + 1),
          scale: 1.15
        });
        const marker = new gAdvMarkerClass({
          map: gMap,
          position: depot.position,
          title: depot.name,
          content: pin
        });
        marker.addListener("click", () => {
          gInfoWindow.close();
          gInfoWindow.setContent(buildPopupNode(depot.name, depot.detail));
          gInfoWindow.open({ map: gMap, anchor: marker });
        });
      });

      reports.forEach(createFeedbackMarker);
      if (lastLivePayload) renderLiveFleet(lastLivePayload);

      gMap.addListener("click", (event) => {
        if (!event.latLng) return;
        setDraftLocation({ lat: event.latLng.lat(), lng: event.latLng.lng() });
      });

      setBadgeState("Google Maps Connected", "badge-ready");
      setMapStatus("Google Maps ready. Click a depot pin, search an address, or click the map to pin a road report.");
    } catch (error) {
      setBadgeState("Google Maps Error", "badge-danger");
      setMapStatus(`Could not load Google Maps: ${error.message || "Check key and network."}`, true);
    }
  };

  // --- Address / Place Search ---
  searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = addressInput.value.trim();

    if (!query) {
      setMapStatus("Type a city, depot address, or landmark (for example: Sitabuldi Nagpur) before clicking Find Location.", true);
      addressInput.focus();
      return;
    }

    setMapStatus(`Searching for "${query}"...`);

    if (mode === "google" && gMap) {
      let foundLoc = null;
      let foundLabel = query;

      if (gGeocoder) {
        try {
          const response = await gGeocoder.geocode({ address: query });
          if (response.results?.[0]) {
            foundLoc = response.results[0].geometry.location;
            foundLabel = response.results[0].formatted_address;
          }
        } catch {}
      }

      if (!foundLoc && gPlaceClass?.searchByText) {
        try {
          const { places } = await gPlaceClass.searchByText({
            textQuery: query,
            fields: ["displayName", "formattedAddress", "location"],
            maxResultCount: 1,
            internalUsageAttributionIds: [ATTRIBUTION_ID]
          });
          if (places?.[0]?.location) {
            foundLoc = places[0].location;
            foundLabel = places[0].formattedAddress || places[0].displayName || query;
          }
        } catch (error) {
          setMapStatus(`Search failed: ${error.message}`, true);
          return;
        }
      }

      if (!foundLoc) {
        setMapStatus(`No results found for "${query}". Try a more specific address.`, true);
        return;
      }

      if (gSearchMarker) gSearchMarker.map = null;
      gSearchMarker = new gAdvMarkerClass({ map: gMap, position: foundLoc, title: foundLabel });
      gMap.setCenter(foundLoc);
      gMap.setZoom(14);
      setMapStatus(`Showing: ${foundLabel}`);
      return;
    }

    if (mode === "osm" && osmMap && window.L) {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`
        );
        if (!res.ok) throw new Error(`Lookup returned HTTP ${res.status}`);
        const results = await res.json();
        const match = results?.[0];
        if (!match) {
          setMapStatus(`No results found for "${query}". Try a city or fuller street address.`, true);
          return;
        }
        const lat = Number(match.lat);
        const lng = Number(match.lon);
        if (osmSearchMarker) osmSearchMarker.remove();
        osmSearchMarker = window.L.marker([lat, lng])
          .addTo(osmMap)
          .bindPopup(buildPopupNode("Search Result", match.display_name))
          .openPopup();
        osmMap.setView([lat, lng], 14);
        setMapStatus(`Showing: ${match.display_name}`);
      } catch (error) {
        setMapStatus(`Location lookup failed: ${error.message}`, true);
      }
    }
  });

  // --- Road Condition Feedback Form ---
  reports = readReports();
  renderReports();

  (async () => {
    try {
      const apiHost = window.location.port === "8000" ? "" : "http://127.0.0.1:8000";
      const res = await fetch(`${apiHost}/api/simulation/feedback`);
      if (!res.ok) return;
      const data = await res.json();
      const apiReports = (data.reports || []).map((r) => ({
        id: `api-${r.id}`,
        partner: r.hub || "Nagpur Hub",
        condition: r.condition || "Notice",
        severity: String(r.condition || "").toLowerCase().includes("heavy") || String(r.condition || "").toLowerCase().includes("busy") ? "Moderate" : "Low",
        details: `${r.place ? r.place + ": " : ""}${r.note || ""}`,
        location: { lat: Number(r.lat), lng: Number(r.lng) },
        reportedAt: "seeded",
      }));
      const seenKeys = new Set(reports.map((x) => `${x.location.lat.toFixed(4)},${x.location.lng.toFixed(4)}:${x.condition}`));
      let added = false;
      apiReports.forEach((ar) => {
        const k = `${ar.location.lat.toFixed(4)},${ar.location.lng.toFixed(4)}:${ar.condition}`;
        if (!seenKeys.has(k) && Number.isFinite(ar.location.lat) && Number.isFinite(ar.location.lng)) {
          reports.push(ar);
          createFeedbackMarker(ar);
          added = true;
        }
      });
      if (added) renderReports();
    } catch {}
  })();

    feedbackForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!selectedLocation) {
      setFeedbackStatus("Pin a road location on the map or click Use My Location first.", true);
      return;
    }

    const formData = new FormData(feedbackForm);
    const report = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      partner: String(formData.get("partner") || "").trim(),
      condition: String(formData.get("condition") || ""),
      severity: String(formData.get("severity") || ""),
      details: String(formData.get("details") || "").trim(),
      location: selectedLocation,
      reportedAt: new Date().toISOString()
    };

    reports.unshift(report);
    if (!saveReports()) {
      reports.shift();
      return;
    }

    // Also persist to FastAPI backend if running (falls back quietly if offline)
    try {
      const apiHost = window.location.port === "8000" ? "" : "http://127.0.0.1:8000";
      await fetch(`${apiHost}/api/simulation/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hub: document.getElementById("depot-filter")?.value !== "all" ? document.getElementById("depot-filter").value : "Sitabuldi",
          location_name: `${report.partner} (${report.severity})`,
          lat: report.location.lat,
          lng: report.location.lng,
          condition: report.condition,
          note: report.details
        })
      });
    } catch {}

    createFeedbackMarker(report);
    renderReports();
    feedbackForm.reset();
    selectedLocation = null;
    if (gDraftMarker) {
      gDraftMarker.map = null;
      gDraftMarker = null;
    }
    if (osmDraftMarker) {
      osmDraftMarker.remove();
      osmDraftMarker = null;
    }
    setFeedbackLocation("Click the map to pin another road location, or click Use My Location.");
    setFeedbackStatus("Road report saved in this browser.");
  });

  currentLocationButton.addEventListener("click", () => {
    if (!navigator.geolocation) {
      setFeedbackStatus("This browser does not support location access.", true);
      return;
    }
    setFeedbackStatus("Requesting your current location...");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setFeedbackStatus("");
        setDraftLocation({ lat: coords.latitude, lng: coords.longitude });
      },
      (error) => setFeedbackStatus(`Could not get your location: ${error.message}`, true),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  // --- Optional Google Maps Key Switcher ---
  const existingKey = getStoredKey();
  if (keyInput && existingKey) {
    keyInput.value = existingKey;
  }

  keyForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const entered = (keyInput?.value || "").trim();
    if (!entered.startsWith("AIza")) {
      setMapStatus("Google Maps API keys start with 'AIza'. Keeping default OpenStreetMap active.", true);
      keyInput?.focus();
      return;
    }
    try { localStorage.setItem(GMAPS_KEY_STORAGE, entered); } catch {}
    window.location.reload();
  });

  clearKeyButton?.addEventListener("click", () => {
    try { localStorage.removeItem(GMAPS_KEY_STORAGE); } catch {}
    if (keyInput) keyInput.value = "";
    if (mode === "google") {
      window.location.reload();
    } else {
      setMapStatus("Using default OpenStreetMap view.");
    }
  });

  function renderLiveFleet(payload) {
    lastLivePayload = payload;
    const vehicles = payload?.vehicles || [];
    const deliveries = payload?.deliveries || [];
    const rescuePaths = payload?.rescue_paths || [];
    const hubs = payload?.nagpur_hubs || window.VoltRouteOptimizer?.NAGPUR_HUBS || {};

    const statusColors = {
      idle: "#10b981",
      "en-route": "#0284c7",
      charging: "#f59e0b",
      maintenance: "#64748b",
      "rescue-needed": "#dc2626"
    };

    if (mode === "osm" && osmMap && window.L) {
      if (!osmFleetLayer) osmFleetLayer = window.L.layerGroup().addTo(osmMap);
      osmFleetLayer.clearLayers();

      // Assigned & in-transit delivery corridors
      deliveries
        .filter((d) => ["assigned", "in-transit"].includes(d.status))
        .forEach((d) => {
          const a = hubs[d.origin_hub];
          const b = hubs[d.destination_hub];
          if (!a || !b) return;
          window.L.polyline([[a.lat, a.lng], [b.lat, b.lng]], {
            color: "#0284c7",
            weight: 3,
            opacity: 0.75
          }).addTo(osmFleetLayer).bindPopup(buildPopupNode(`${d.code} · ${d.assigned_vehicle_code || "Route"}`, `${d.origin_hub} -> ${d.destination_hub}`, `${d.distance_km} km · ETA ${d.predicted_eta_min || "--"} min`));
        });

      // Emergency rescue paths for critical SoC < 20% EVs
      rescuePaths.forEach((r) => {
        if (!r.rescue_station) return;
        window.L.polyline(
          [[r.vehicle_lat, r.vehicle_lng], [r.rescue_station.station_lat, r.rescue_station.station_lng]],
          { color: "#dc2626", weight: 3.5, dashArray: "6 6", opacity: 0.95 }
        ).addTo(osmFleetLayer).bindPopup(buildPopupNode(`RESCUE ROUTE · ${r.vehicle_code}`, `SoC ${r.current_soc_pct}% -> ${r.rescue_station.station_name}`, `${r.rescue_station.rescue_distance_km} km to open bay`));
      });

      // Live 10 EV markers
      vehicles.forEach((v) => {
        if (!Number.isFinite(v.lat) || !Number.isFinite(v.lng)) return;
        const fill = v.soc_pct < 20 ? "#dc2626" : (statusColors[v.status] || "#10b981");
        const m = window.L.circleMarker([v.lat, v.lng], {
          radius: v.soc_pct < 20 ? 10 : 7,
          color: "#ffffff",
          weight: 2,
          fillColor: fill,
          fillOpacity: 0.95
        }).addTo(osmFleetLayer);
        m.bindPopup(buildPopupNode(`${v.code} · ${v.vehicle_model}`, `SoC ${v.soc_pct}% · SoH ${v.soh_pct}% · ${v.status}`, v.assigned_route || v.hub));
      });
    } else if (mode === "google" && gMap && gAdvMarkerClass && gPinClass) {
      gFleetMarkers.forEach((m) => { m.map = null; });
      gPolylines.forEach((p) => { p.setMap(null); });
      gFleetMarkers = [];
      gPolylines = [];

      deliveries
        .filter((d) => ["assigned", "in-transit"].includes(d.status))
        .forEach((d) => {
          const a = hubs[d.origin_hub];
          const b = hubs[d.destination_hub];
          if (!a || !b || !window.google?.maps?.Polyline) return;
          const line = new window.google.maps.Polyline({
            path: [{ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }],
            strokeColor: "#0284c7",
            strokeOpacity: 0.78,
            strokeWeight: 3,
            map: gMap
          });
          gPolylines.push(line);
        });

      rescuePaths.forEach((r) => {
        if (!r.rescue_station || !window.google?.maps?.Polyline) return;
        const line = new window.google.maps.Polyline({
          path: [
            { lat: r.vehicle_lat, lng: r.vehicle_lng },
            { lat: r.rescue_station.station_lat, lng: r.rescue_station.station_lng }
          ],
          strokeColor: "#dc2626",
          strokeOpacity: 0.95,
          strokeWeight: 4,
          map: gMap
        });
        gPolylines.push(line);
      });

      vehicles.forEach((v) => {
        if (!Number.isFinite(v.lat) || !Number.isFinite(v.lng)) return;
        const bg = v.soc_pct < 20 ? "#dc2626" : (statusColors[v.status] || "#10b981");
        const pin = new gPinClass({
          background: bg,
          borderColor: "#111827",
          glyphColor: "#ffffff",
          glyphText: v.code.slice(-2),
          scale: v.soc_pct < 20 ? 1.15 : 0.92
        });
        const marker = new gAdvMarkerClass({
          map: gMap,
          position: { lat: v.lat, lng: v.lng },
          title: `${v.code} (${v.soc_pct}% SoC)`,
          content: pin
        });
        marker.addListener("click", () => {
          if (!gInfoWindow) return;
          gInfoWindow.close();
          gInfoWindow.setContent(buildPopupNode(`${v.code} · ${v.vehicle_model}`, `SoC ${v.soc_pct}% · Status: ${v.status}`, v.assigned_route || v.hub));
          gInfoWindow.open({ map: gMap, anchor: marker });
        });
        gFleetMarkers.push(marker);
      });
    }
  }

  window.VoltRouteMap = { renderLiveFleet };

  if (existingKey && existingKey.startsWith("AIza")) {
    initializeGoogleMap(existingKey);
  } else {
    initializeOpenStreetMap();
  }
})();

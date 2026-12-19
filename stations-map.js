// Source: Google Maps Platform Code Assist (dynamic library loader & AdvancedMarkerElement integration)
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

  let map;
  let infoWindow;
  let geocoder;
  let PlaceClass;
  let AdvancedMarkerClass;
  let PinClass;
  let searchMarker;
  let draftMarker;
  let selectedLocation;
  let reports = [];
  let mapsLoaded = false;

  const sampleDepots = [
    { name: "Depot A — Central Hub", detail: "4 ports · 2x 150 kW, 2x 50 kW", position: { lat: 25.3176, lng: 82.9739 } },
    { name: "Depot B — West Yard", detail: "4 ports · 2x 150 kW, 2x 50 kW", position: { lat: 25.2820, lng: 82.9560 } },
    { name: "Depot C — Airport Corridor", detail: "4 ports · 2x 150 kW, 2x 50 kW", position: { lat: 25.4480, lng: 82.8590 } }
  ];

  const getStoredKey = () => {
    try {
      const localKey = (localStorage.getItem(GMAPS_KEY_STORAGE) || "").trim();
      if (localKey) return localKey;
    } catch {}
    const configKey = (window.VOLTFLEET_MAPS_CONFIG?.apiKey || "").trim();
    return configKey;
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

  const buildReportPopupContent = (report) => {
    const content = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = `${report.condition} · ${report.severity}`;
    const description = document.createElement("p");
    description.style.margin = "4px 0";
    description.textContent = report.details;
    const partner = document.createElement("small");
    partner.textContent = `Reported by ${report.partner}`;
    content.append(title, description, partner);
    return content;
  };

  const createFeedbackMarker = (report) => {
    if (!map || !AdvancedMarkerClass || !PinClass) return;

    const palette = {
      Low: { bg: "#0284c7", border: "#075985", glyph: "L" },
      Moderate: { bg: "#d97706", border: "#92400e", glyph: "M" },
      High: { bg: "#dc2626", border: "#991b1b", glyph: "H" }
    };
    const style = palette[report.severity] || palette.Moderate;
    const pin = new PinClass({
      background: style.bg,
      borderColor: style.border,
      glyphColor: "#ffffff",
      glyphText: style.glyph,
      scale: 1.05
    });

    const marker = new AdvancedMarkerClass({
      map,
      position: report.location,
      title: `${report.condition} · ${report.severity}`,
      content: pin
    });

    marker.addListener("click", () => {
      if (!infoWindow) return;
      infoWindow.close();
      infoWindow.setContent(buildReportPopupContent(report));
      infoWindow.open({ map, anchor: marker });
    });
  };

  const createDepotMarkers = () => {
    if (!map || !AdvancedMarkerClass || !PinClass) return;
    sampleDepots.forEach((depot, idx) => {
      const pin = new PinClass({
        background: "#0f766e",
        borderColor: "#115e59",
        glyphColor: "#ffffff",
        glyphText: String(idx + 1),
        scale: 1.15
      });
      const marker = new AdvancedMarkerClass({
        map,
        position: depot.position,
        title: depot.name,
        content: pin
      });
      marker.addListener("click", () => {
        if (!infoWindow) return;
        const box = document.createElement("div");
        const h = document.createElement("strong");
        h.textContent = depot.name;
        const p = document.createElement("p");
        p.style.margin = "4px 0 0";
        p.textContent = depot.detail;
        box.append(h, p);
        infoWindow.close();
        infoWindow.setContent(box);
        infoWindow.open({ map, anchor: marker });
      });
    });
  };

  const setDraftLocation = async (position) => {
    selectedLocation = { lat: position.lat, lng: position.lng };
    const coordinates = `${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`;
    setFeedbackLocation(`Pinned location: ${coordinates}`);

    if (map && AdvancedMarkerClass && PinClass) {
      if (!draftMarker) {
        const pin = new PinClass({
          background: "#0ea5e9",
          borderColor: "#0369a1",
          glyphColor: "#ffffff",
          glyphText: "+",
          scale: 1.15
        });
        draftMarker = new AdvancedMarkerClass({
          map,
          position: selectedLocation,
          gmpDraggable: true,
          title: "Road report pin (drag to adjust)",
          content: pin
        });
        draftMarker.addListener("dragend", () => {
          const pos = draftMarker.position;
          if (!pos) return;
          const lat = typeof pos.lat === "function" ? pos.lat() : pos.lat;
          const lng = typeof pos.lng === "function" ? pos.lng() : pos.lng;
          setDraftLocation({ lat, lng });
        });
      } else {
        draftMarker.position = selectedLocation;
      }
      map.panTo(selectedLocation);
    }

    if (geocoder) {
      try {
        const response = await geocoder.geocode({ location: selectedLocation });
        if (response.results?.[0]) {
          setFeedbackLocation(`Pinned near ${response.results[0].formatted_address}`);
        }
      } catch {
        // Keep coordinate text cleanly if Geocoding API is disabled on a Demo/restricted key
      }
    }
  };

  // Load Google Maps Dynamic Library Import Bootstrap
  const loadGoogleMapsBootstrap = (apiKey) => {
    if (window.google?.maps?.importLibrary) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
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
    if (mapsLoaded) {
      setMapStatus("Google Maps is already loaded. Reload the page after changing keys if needed.");
      return;
    }

    if (!apiKey) {
      setBadgeState("Google Maps Key Needed", "badge-neutral");
      setMapStatus("Paste your Google Maps API key or Demo Key above to load the interactive map.");
      return;
    }

    if (!apiKey.startsWith("AIza")) {
      setBadgeState("Invalid Key Format", "badge-warning");
      setMapStatus("Google Maps API keys start with 'AIza'. Generate a Demo Key or copy an API key from Google Cloud Credentials.", true);
      return;
    }

    window.gm_authFailure = () => {
      setBadgeState("Auth Failed", "badge-danger");
      setMapStatus("Google Maps authentication failed. Check enabled Maps JavaScript / Places / Geocoding APIs and HTTP referrer restrictions.", true);
    };

    try {
      setBadgeState("Loading Map...", "badge-charging");
      setMapStatus("Loading Google Maps JavaScript API...");
      await loadGoogleMapsBootstrap(apiKey);

      const [mapsLib, markerLib, coreLib] = await Promise.all([
        google.maps.importLibrary("maps"),
        google.maps.importLibrary("marker"),
        google.maps.importLibrary("core")
      ]);

      const { Map, InfoWindow } = mapsLib;
      AdvancedMarkerClass = markerLib.AdvancedMarkerElement;
      PinClass = markerLib.PinElement;
      const { ColorScheme } = coreLib;

      try {
        const geoLib = await google.maps.importLibrary("geocoding");
        geocoder = new geoLib.Geocoder();
      } catch {
        geocoder = null;
      }

      try {
        const placesLib = await google.maps.importLibrary("places");
        PlaceClass = placesLib.Place;
      } catch {
        PlaceClass = null;
      }

      mapElement.replaceChildren();
      map = new Map(mapElement, {
        center: sampleDepots[0].position,
        zoom: 11,
        mapId: "DEMO_MAP_ID",
        colorScheme: getDesiredMapScheme(ColorScheme),
        gestureHandling: "greedy",
        internalUsageAttributionIds: [ATTRIBUTION_ID]
      });

      infoWindow = new InfoWindow();
      createDepotMarkers();
      reports.forEach(createFeedbackMarker);

      map.addListener("click", (event) => {
        if (!event.latLng) return;
        setDraftLocation({ lat: event.latLng.lat(), lng: event.latLng.lng() });
      });

      mapsLoaded = true;
      setBadgeState("Google Maps Connected", "badge-ready");
      setMapStatus("Map loaded. Click a depot pin, search an address, or click anywhere on the map to pin a road report.");
    } catch (error) {
      setBadgeState("Load Failed", "badge-danger");
      setMapStatus(`Could not load Google Maps: ${error.message || "Check key and network connection."}`, true);
    }
  };

  // Search Address / Place (Geocoder with Places API New Place.searchByText fallback)
  searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = addressInput.value.trim();

    if (!query) {
      setMapStatus("Enter a depot address or place to search.", true);
      addressInput.focus();
      return;
    }

    if (!map) {
      setMapStatus("Load a Google Maps API key first before searching locations.", true);
      keyInput?.focus();
      return;
    }

    setMapStatus("Searching for location...");

    let foundLocation = null;
    let foundLabel = query;

    if (geocoder) {
      try {
        const response = await geocoder.geocode({ address: query });
        const result = response.results?.[0];
        if (result) {
          foundLocation = result.geometry.location;
          foundLabel = result.formatted_address;
        }
      } catch {
        // Fall back to Places API (New) if Geocoding API is unavailable
      }
    }

    if (!foundLocation && PlaceClass?.searchByText) {
      try {
        const { places } = await PlaceClass.searchByText({
          textQuery: query,
          fields: ["displayName", "formattedAddress", "location"],
          maxResultCount: 1,
          internalUsageAttributionIds: [ATTRIBUTION_ID]
        });
        if (places?.[0]?.location) {
          foundLocation = places[0].location;
          foundLabel = places[0].formattedAddress || places[0].displayName || query;
        }
      } catch (error) {
        setMapStatus(`Location search failed: ${error.message}`, true);
        return;
      }
    }

    if (!foundLocation) {
      setMapStatus("No matching location found. Try a more specific address or city.", true);
      return;
    }

    if (searchMarker) searchMarker.map = null;
    searchMarker = new AdvancedMarkerClass({
      map,
      position: foundLocation,
      title: foundLabel
    });
    map.setCenter(foundLocation);
    map.setZoom(14);
    setMapStatus(`Showing: ${foundLabel}`);
  });

  // Road Condition Feedback Form
  reports = readReports();
  renderReports();

  feedbackForm.addEventListener("submit", (event) => {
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

    createFeedbackMarker(report);
    renderReports();
    feedbackForm.reset();
    selectedLocation = null;
    if (draftMarker) {
      draftMarker.map = null;
      draftMarker = null;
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

  // Key Management Form
  const existingKey = getStoredKey();
  if (keyInput && existingKey) {
    keyInput.value = existingKey;
  }

  keyForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const entered = (keyInput?.value || "").trim();
    if (!entered) {
      setMapStatus("Paste a Google Maps API key or Demo Key first.", true);
      keyInput?.focus();
      return;
    }
    try {
      localStorage.setItem(GMAPS_KEY_STORAGE, entered);
    } catch {}
    if (mapsLoaded) {
      window.location.reload();
      return;
    }
    initializeGoogleMap(entered);
  });

  clearKeyButton?.addEventListener("click", () => {
    try {
      localStorage.removeItem(GMAPS_KEY_STORAGE);
    } catch {}
    if (keyInput) keyInput.value = "";
    if (mapsLoaded) {
      window.location.reload();
    } else {
      setBadgeState("Google Maps Key Needed", "badge-neutral");
      setMapStatus("Cleared saved key. Paste a Google Maps API key above when ready.");
    }
  });

  initializeGoogleMap(existingKey);
})();

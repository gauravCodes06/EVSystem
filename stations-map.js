(() => {
  const GOOGLE_MAPS_API_KEY = "PASTE_YOUR_GOOGLE_MAPS_API_KEY_HERE";
  const REPORTS_STORAGE_KEY = "voltfleet-road-condition-reports";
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
      !feedbackLocation || !reportsElement || !currentLocationButton) return;

  let map;
  let geocoder;
  let searchMarker;
  let draftMarker;
  let selectedLocation;
  let reports = [];

  const setMapStatus = (message, isError) => {
    mapStatus.textContent = message;
    mapStatus.classList.toggle("is-error", Boolean(isError));
  };

  const setFeedbackStatus = (message, isError) => {
    if (!feedbackStatus) return;
    feedbackStatus.textContent = message;
    feedbackStatus.classList.toggle("is-error", Boolean(isError));
  };

  const setFeedbackLocation = (message, isError) => {
    feedbackLocation.textContent = message;
    feedbackLocation.classList.toggle("is-error", Boolean(isError));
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
      empty.className = "road-feedback-empty";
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

  const createFeedbackMarker = (report) => {
    if (!map || !window.google || !window.google.maps) return;

    const colors = { Low: "#72cbed", Moderate: "#f1c47b", High: "#ed817d" };
    const marker = new google.maps.Marker({
      map,
      position: report.location,
      title: `${report.condition} · ${report.severity}`,
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        scale: 8,
        fillColor: colors[report.severity] || colors.Moderate,
        fillOpacity: 1,
        strokeColor: "#ffffff",
        strokeWeight: 2
      }
    });

    const content = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = `${report.condition} · ${report.severity}`;
    const description = document.createElement("p");
    description.textContent = report.details;
    const partner = document.createElement("small");
    partner.textContent = `Reported by ${report.partner}`;
    content.append(title, description, partner);

    const infoWindow = new google.maps.InfoWindow({ content });
    marker.addListener("click", () => infoWindow.open({ map, anchor: marker }));
  };

  const setDraftLocation = async (position) => {
    selectedLocation = { lat: position.lat, lng: position.lng };
    const coordinates = `${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`;
    setFeedbackLocation(`Pinned location: ${coordinates}`);

    if (map && window.google && window.google.maps) {
      if (!draftMarker) {
        draftMarker = new google.maps.Marker({
          map,
          draggable: true,
          title: "Road report location",
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 9,
            fillColor: "#8bdcf2",
            fillOpacity: 1,
            strokeColor: "#10283a",
            strokeWeight: 2
          }
        });
        draftMarker.addListener("dragend", (event) => {
          setDraftLocation({ lat: event.latLng.lat(), lng: event.latLng.lng() });
        });
      }

      draftMarker.setPosition(selectedLocation);
      map.panTo(selectedLocation);
    }

    if (geocoder) {
      try {
        const response = await geocoder.geocode({ location: selectedLocation });
        if (response.results[0]) {
          setFeedbackLocation(`Pinned near ${response.results[0].formatted_address}`);
        }
      } catch (error) {
        setFeedbackStatus(`Address lookup failed: ${error.message}`, true);
      }
    }
  };

  reports = readReports();
  renderReports();
  reports.forEach(createFeedbackMarker);

  feedbackForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!selectedLocation) {
      setFeedbackStatus("Choose the road location on the map or use your current location.", true);
      return;
    }

    const formData = new FormData(feedbackForm);
    const report = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      partner: String(formData.get("partner")).trim(),
      condition: String(formData.get("condition")),
      severity: String(formData.get("severity")),
      details: String(formData.get("details")).trim(),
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
      draftMarker.setMap(null);
      draftMarker = null;
    }
    setFeedbackLocation("Click the map to pin another road location, or use your current location.");
    setFeedbackStatus("Road report saved in this browser.");
  });

  currentLocationButton.addEventListener("click", () => {
    if (!navigator.geolocation) {
      setFeedbackStatus("This browser does not support location access.", true);
      return;
    }

    setFeedbackStatus("Requesting your location...");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setDraftLocation({ lat: coords.latitude, lng: coords.longitude }),
      (error) => setFeedbackStatus(`Could not get your location: ${error.message}`, true),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  if (!GOOGLE_MAPS_API_KEY || GOOGLE_MAPS_API_KEY === "PASTE_YOUR_GOOGLE_MAPS_API_KEY_HERE") {
    return;
  }

  if (window.location.protocol === "file:") {
    setMapStatus("Google Maps cannot authenticate this file:// page. Open the site through VS Code Live Server and allow its localhost URL in your key's HTTP referrer restrictions.", true);
    return;
  }

  if (!GOOGLE_MAPS_API_KEY.startsWith("AIza")) {
    setMapStatus("The configured value does not look like a Google Maps API key. Copy the API key itself from Google Cloud Credentials; do not use a project ID or URL.", true);
    return;
  }

  window.gm_authFailure = () => {
    setMapStatus("Google Maps authentication failed. Check billing, enabled Maps JavaScript and Geocoding APIs, and the HTTP referrer restriction for this site.", true);
  };

  window.initStationMap = () => {
    if (!window.google || !window.google.maps) {
      setMapStatus("Google Maps did not load. Check the API key and enabled APIs.", true);
      return;
    }

    mapElement.replaceChildren();
    map = new google.maps.Map(mapElement, {
      center: { lat: 20.5937, lng: 78.9629 },
      zoom: 4,
      mapTypeControl: true,
      mapTypeControlOptions: {
        style: google.maps.MapTypeControlStyle.DROPDOWN_MENU,
        mapTypeIds: ["roadmap", "satellite", "hybrid", "terrain"]
      },
      streetViewControl: true,
      fullscreenControl: true,
      zoomControl: true,
      scaleControl: true,
      rotateControl: true,
      gestureHandling: "greedy",
      styles: [
        { elementType: "geometry", stylers: [{ color: "#242f3e" }] },
        { elementType: "labels.text.stroke", stylers: [{ color: "#242f3e" }] },
        { elementType: "labels.text.fill", stylers: [{ color: "#a9b8c8" }] },
        { featureType: "road", elementType: "geometry", stylers: [{ color: "#38414e" }] },
        { featureType: "water", elementType: "geometry", stylers: [{ color: "#17263c" }] }
      ]
    });
    geocoder = new google.maps.Geocoder();
    reports.forEach(createFeedbackMarker);
    map.addListener("click", (event) => {
      setDraftLocation({ lat: event.latLng.lat(), lng: event.latLng.lng() });
    });
    setMapStatus("Search an address, choose a map layer, or click the map to pin a road report.");

    searchForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const address = addressInput.value.trim();

      if (!address) {
        setMapStatus("Enter a depot address or place to search.", true);
        addressInput.focus();
        return;
      }

      setMapStatus("Searching for location...");

      try {
        const response = await geocoder.geocode({ address });
        const result = response.results[0];

        if (!result) {
          setMapStatus("No matching location found. Try a more complete address.", true);
          return;
        }

        if (searchMarker) searchMarker.setMap(null);
        searchMarker = new google.maps.Marker({
          map,
          position: result.geometry.location,
          title: result.formatted_address
        });
        map.setCenter(result.geometry.location);
        map.setZoom(15);
        setMapStatus(`Showing: ${result.formatted_address}`);
      } catch (error) {
        setMapStatus(`Location search failed: ${error.message}`, true);
      }
    });
  };

  const script = document.createElement("script");
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_API_KEY)}&callback=initStationMap&loading=async`;
  script.async = true;
  script.onerror = () => {
    setMapStatus("Google Maps failed to load. Check your connection and API key.", true);
  };
  document.head.appendChild(script);
})();

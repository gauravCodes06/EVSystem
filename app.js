(() => {
  "use strict";

  if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
    import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js").catch(() => {});
  }

  const STATE_KEY = "voltfleet-workspace-v1";
  const THEME_KEY = "voltfleet-color-scheme";

  const createSeedState = () => ({
    depotFilter: "all",
    vehicles: [
      { id: "EV-204", model: "Ford E-Transit", depot: "Depot A", soc: 86, rangeMi: 126, health: 96, assignment: "Downtown loop", status: "Ready" },
      { id: "EV-118", model: "Rivian EDV 500", depot: "Depot A", soc: 72, rangeMi: 108, health: 95, assignment: "Northside route", status: "Ready" },
      { id: "EV-087", model: "Mercedes eSprinter", depot: "Depot C", soc: 48, rangeMi: 74, health: 93, assignment: "Airport express", status: "Charging" },
      { id: "EV-231", model: "Ford E-Transit", depot: "Depot B", soc: 93, rangeMi: 142, health: 97, assignment: "West district", status: "Ready" },
      { id: "EV-156", model: "Rivian EDV 500", depot: "Depot B", soc: 80, rangeMi: 119, health: 95, assignment: "Unassigned", status: "Ready" },
      { id: "EV-142", model: "BrightDrop Zevo 600", depot: "Depot A", soc: 62, rangeMi: 98, health: 94, assignment: "Industrial park", status: "Charging" },
      { id: "EV-193", model: "Mercedes eSprinter", depot: "Depot B", soc: 34, rangeMi: 52, health: 91, assignment: "Unassigned", status: "Maintenance" },
      { id: "EV-042", model: "Ford E-Transit", depot: "Depot C", soc: 88, rangeMi: 132, health: 95, assignment: "South corridor", status: "On Route" }
    ],
    deliveries: [
      { id: "R-101", routeName: "Downtown loop", routeCode: "A-12", departure: "08:00 AM", depot: "Depot A", stops: 14, vehicleId: "EV-204", distanceMi: 42, energyKwh: 68, status: "Ready" },
      { id: "R-102", routeName: "Northside route", routeCode: "B-04", departure: "08:15 AM", depot: "Depot A", stops: 11, vehicleId: "EV-118", distanceMi: 36, energyKwh: 54, status: "Ready" },
      { id: "R-103", routeName: "Airport express", routeCode: "C-21", departure: "09:00 AM", depot: "Depot C", stops: 8, vehicleId: "EV-087", distanceMi: 58, energyKwh: 82, status: "Charging Hold" },
      { id: "R-104", routeName: "West district", routeCode: "A-08", departure: "09:15 AM", depot: "Depot B", stops: 16, vehicleId: "EV-231", distanceMi: 51, energyKwh: 76, status: "Ready" },
      { id: "R-105", routeName: "Riverside drop", routeCode: "D-06", departure: "09:30 AM", depot: "Depot B", stops: 9, vehicleId: "EV-156", distanceMi: 33, energyKwh: 49, status: "Ready" },
      { id: "R-106", routeName: "South corridor", routeCode: "C-09", departure: "07:30 AM", depot: "Depot C", stops: 12, vehicleId: "EV-042", distanceMi: 44, energyKwh: 65, status: "In Progress" }
    ],
    chargingSessions: [
      { id: "CS-1", vehicleId: "EV-087", model: "Mercedes eSprinter", depot: "Depot C", port: "Port 04", window: "07:00 – 08:15 AM", isOffPeak: false, soc: 48, energyKwh: 32, status: "Charging" },
      { id: "CS-2", vehicleId: "EV-142", model: "BrightDrop Zevo 600", depot: "Depot A", port: "Port 02", window: "07:30 – 09:00 AM", isOffPeak: false, soc: 62, energyKwh: 28, status: "Charging" },
      { id: "CS-3", vehicleId: "EV-156", model: "Rivian EDV 500", depot: "Depot B", port: "Port 01", window: "10:00 – 11:20 PM", isOffPeak: true, soc: 80, energyKwh: 18, status: "Scheduled" },
      { id: "CS-4", vehicleId: "EV-193", model: "Mercedes eSprinter", depot: "Depot B", port: "Port 03", window: "10:30 PM – 12:00 AM", isOffPeak: true, soc: 34, energyKwh: 41, status: "Scheduled" },
      { id: "CS-5", vehicleId: "EV-204", model: "Ford E-Transit", depot: "Depot A", port: "Port 05", window: "12:15 – 01:00 AM", isOffPeak: true, soc: 86, energyKwh: 12, status: "Scheduled" }
    ],
    ports: [
      { id: "A-01", depot: "Depot A", name: "Port 01", powerKw: 150, status: "Available", vehicleId: "" },
      { id: "A-02", depot: "Depot A", name: "Port 02", powerKw: 150, status: "In use", vehicleId: "EV-142" },
      { id: "A-03", depot: "Depot A", name: "Port 03", powerKw: 50, status: "Available", vehicleId: "" },
      { id: "A-04", depot: "Depot A", name: "Port 04", powerKw: 50, status: "Available", vehicleId: "" },
      { id: "B-01", depot: "Depot B", name: "Port 01", powerKw: 150, status: "In use", vehicleId: "EV-156" },
      { id: "B-02", depot: "Depot B", name: "Port 02", powerKw: 150, status: "Available", vehicleId: "" },
      { id: "B-03", depot: "Depot B", name: "Port 03", powerKw: 50, status: "In use", vehicleId: "EV-193" },
      { id: "B-06", depot: "Depot B", name: "Port 06", powerKw: 150, status: "Offline", vehicleId: "" },
      { id: "C-01", depot: "Depot C", name: "Port 01", powerKw: 150, status: "Available", vehicleId: "" },
      { id: "C-02", depot: "Depot C", name: "Port 02", powerKw: 50, status: "Available", vehicleId: "" },
      { id: "C-03", depot: "Depot C", name: "Port 03", powerKw: 50, status: "Available", vehicleId: "" },
      { id: "C-04", depot: "Depot C", name: "Port 04", powerKw: 150, status: "In use", vehicleId: "EV-087" }
    ],
    maintenance: [
      { id: "WO-301", item: "EV-193", sub: "Mercedes eSprinter", type: "Vehicle", depot: "Depot B", issue: "Scheduled battery inspection", due: "Today", assignee: "Depot team", priority: "High", status: "Open" },
      { id: "WO-302", item: "Depot B · Port 06", sub: "150 kW DC Fast Charger", type: "Charger", depot: "Depot B", issue: "OCPP communication fault", due: "Today", assignee: "Electrical team", priority: "High", status: "Open" },
      { id: "WO-303", item: "EV-042", sub: "Ford E-Transit", type: "Vehicle", depot: "Depot C", issue: "Tire rotation & brake check", due: "In 2 days", assignee: "Depot team", priority: "Normal", status: "Open" },
      { id: "WO-304", item: "EV-116", sub: "Rivian EDV 500", type: "Vehicle", depot: "Depot A", issue: "Routine 20,000-mile inspection", due: "Next week", assignee: "Service partner", priority: "Scheduled", status: "Open" }
    ],
    energyDays: [
      { day: "Mon", current: 1525, previous: 1825, offPeakPct: 64 },
      { day: "Tue", current: 1800, previous: 1625, offPeakPct: 68 },
      { day: "Wed", current: 1700, previous: 2050, offPeakPct: 71 },
      { day: "Thu", current: 1375, previous: 1850, offPeakPct: 74 },
      { day: "Fri", current: 1900, previous: 2250, offPeakPct: 69 },
      { day: "Sat", current: 1150, previous: 1425, offPeakPct: 78 },
      { day: "Sun", current: 775, previous: 1050, offPeakPct: 82 }
    ]
  });

  const loadState = () => {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return createSeedState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.vehicles) || !Array.isArray(parsed.deliveries)) {
        return createSeedState();
      }
      return { ...createSeedState(), ...parsed };
    } catch {
      return createSeedState();
    }
  };

  let state = loadState();
  const saveState = () => {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch {}
  };

  // SVG Icon Helper
  const iconSvg = (name) => {
    const paths = {
      check: '<path d="M20 6 9 17l-5-5"/>',
      bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
      alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
      clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
      route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>'
    };
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.check}</svg>`;
  };

  const badgeHtml = (status) => {
    const map = {
      "Ready": ["badge-ready", "check"],
      "Completed": ["badge-ready", "check"],
      "Resolved": ["badge-ready", "check"],
      "Available": ["badge-ready", "check"],
      "Charging": ["badge-charging", "bolt"],
      "Scheduled": ["badge-charging", "clock"],
      "In Progress": ["badge-charging", "route"],
      "On Route": ["badge-charging", "route"],
      "In use": ["badge-charging", "bolt"],
      "Normal": ["badge-charging", "clock"],
      "Charging Hold": ["badge-warning", "alert"],
      "Maintenance": ["badge-warning", "alert"],
      "Offline": ["badge-danger", "alert"],
      "High": ["badge-danger", "alert"],
      "Open": ["badge-warning", "alert"]
    };
    const [cls, ic] = map[status] || ["badge-neutral", "clock"];
    return `<span class="status-badge ${cls}">${iconSvg(ic)}<span>${escapeHtml(status)}</span></span>`;
  };

  const escapeHtml = (val) =>
    String(val ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");

  const filterByDepot = (items) =>
    state.depotFilter === "all" ? items : items.filter((item) => item.depot === state.depotFilter);

  // Toast Announcer
  let toastEl = document.getElementById("vf-toast");
  if (!toastEl) {
    toastEl = document.createElement("div");
    toastEl.id = "vf-toast";
    toastEl.className = "vf-toast";
    toastEl.setAttribute("role", "status");
    toastEl.setAttribute("aria-live", "polite");
    toastEl.hidden = true;
    document.body.append(toastEl);
  }
  let toastTimer;
  const showToast = (msg) => {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3600);
  };

  // Current Date Display
  const dateString = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric"
  });
  document.querySelectorAll("[data-current-date]").forEach((el) => {
    el.textContent = dateString;
  });

  // Two-state Theme Toggle (dark-mode-toggle guide)
  const colorMeta = document.querySelector('meta[name="color-scheme"]');
  const themeButtons = document.querySelectorAll("[data-theme-toggle]");
  const systemDarkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const getSystemScheme = () => (systemDarkQuery.matches ? "dark" : "light");
  const getRenderedScheme = () => {
    const c = colorMeta?.getAttribute("content") || "light dark";
    return c === "light" || c === "dark" ? c : getSystemScheme();
  };
  const syncThemeButtons = (val) => {
    const next = val === "light" || val === "dark" ? val : "light dark";
    colorMeta?.setAttribute("content", next);
    const label = getRenderedScheme() === "dark" ? "Switch to light theme" : "Switch to dark theme";
    themeButtons.forEach((btn) => {
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    });
  };
  syncThemeButtons(colorMeta?.getAttribute("content"));
  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = getRenderedScheme() === "dark" ? "light" : "dark";
      try {
        if (target === getSystemScheme()) {
          localStorage.removeItem(THEME_KEY);
          syncThemeButtons("light dark");
        } else {
          localStorage.setItem(THEME_KEY, target);
          syncThemeButtons(target);
        }
      } catch {
        syncThemeButtons(target === getSystemScheme() ? "light dark" : target);
      }
    });
  });
  window.addEventListener("storage", (e) => {
    if (e.key === THEME_KEY) syncThemeButtons(e.newValue);
  });
  systemDarkQuery.addEventListener("change", () => syncThemeButtons(colorMeta?.getAttribute("content")));

  // Mobile Slide-Over Drawer (navigation-drawer guide: popover="manual" + inert on main)
  const sidebar = document.getElementById("app-sidebar");
  const openDrawerBtn = document.getElementById("drawer-open");
  const closeDrawerBtn = document.getElementById("drawer-close");
  const scroller = sidebar?.querySelector(".sidebar-scroller");
  const sheet = sidebar?.querySelector(".sidebar-sheet");
  const mainContent = document.getElementById("main-workspace");
  const narrowMedia = window.matchMedia("(max-width: 960px)");

  if (sidebar && openDrawerBtn && closeDrawerBtn && scroller && sheet && mainContent) {
    let drawerOpenState = false;

    const closeDrawer = () => {
      if (!narrowMedia.matches || !drawerOpenState) return;
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: "auto" });
    };

    const finalizeDrawerClose = () => {
      if (!sidebar.hasAttribute("aria-modal")) return;
      try { sidebar.hidePopover(); } catch {}
      mainContent.inert = false;
      sidebar.removeAttribute("aria-modal");
      openDrawerBtn.setAttribute("aria-expanded", "false");
      drawerOpenState = false;
      openDrawerBtn.focus();
    };

    const openDrawer = async () => {
      if (!narrowMedia.matches) return;
      try { sidebar.showPopover(); } catch {}
      mainContent.inert = true;
      sidebar.setAttribute("aria-modal", "true");
      openDrawerBtn.setAttribute("aria-expanded", "true");
      drawerOpenState = true;
      if (!CSS.supports("scroll-initial-target", "nearest")) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: "instant" });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      scroller.scrollTo({ left: 0, behavior: "auto" });
      closeDrawerBtn.focus({ preventScroll: true });
    };

    const syncDrawerMode = () => {
      if (narrowMedia.matches) {
        sidebar.setAttribute("popover", "manual");
        sidebar.setAttribute("role", "dialog");
        sidebar.setAttribute("aria-label", "Navigation menu");
      } else {
        if (sidebar.matches(":popover-open")) {
          try { sidebar.hidePopover(); } catch {}
        }
        sidebar.removeAttribute("popover");
        sidebar.removeAttribute("role");
        sidebar.removeAttribute("aria-modal");
        sidebar.setAttribute("aria-label", "Workspace navigation");
        mainContent.inert = false;
        drawerOpenState = false;
        openDrawerBtn.setAttribute("aria-expanded", "false");
      }
    };

    syncDrawerMode();
    narrowMedia.addEventListener("change", syncDrawerMode);

    if (!CSS.supports("animation-timeline: scroll()")) {
      scroller.addEventListener("scroll", () => {
        if (!narrowMedia.matches || !sheet.offsetWidth) return;
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth));
        sidebar.style.setProperty("--drawer-backdrop", String(ratio));
      });
    }

    const visibleThreshold = 0.02;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!narrowMedia.matches) return;
        const entry = entries.at(-1);
        if (entry.intersectionRatio < visibleThreshold) finalizeDrawerClose();
      },
      { root: sidebar, threshold: [visibleThreshold, 1] }
    );
    obs.observe(sheet);

    openDrawerBtn.addEventListener("click", openDrawer);
    closeDrawerBtn.addEventListener("click", closeDrawer);
    sidebar.addEventListener("click", (e) => {
      if (narrowMedia.matches && !sheet.contains(e.target)) closeDrawer();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && narrowMedia.matches && drawerOpenState) closeDrawer();
    });
  }

  // Fallback for dialog[closedby="any"] (light-dismiss-a-dialog guide)
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      const outside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      dialog.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && outside(e)) dialog.close();
      });
    });
  }

  // Reset returnValue on dialog close
  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("close", () => {
      dialog.returnValue = "";
    });
  });

  // Wire Depot Filter Selector
  const depotSelect = document.getElementById("depot-filter");
  if (depotSelect) {
    depotSelect.value = state.depotFilter;
    depotSelect.addEventListener("change", () => {
      state.depotFilter = depotSelect.value;
      saveState();
      renderCurrentPage();
      showToast(state.depotFilter === "all" ? "Showing all depots" : `Filtered to ${state.depotFilter}`);
    });
  }

  // Reset Demo Data Buttons
  document.querySelectorAll("[data-reset-demo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state = createSeedState();
      saveState();
      if (depotSelect) depotSelect.value = state.depotFilter;
      renderCurrentPage();
      showToast("Demo fleet data restored to initial state.");
    });
  });

  // Notifications Popover
  const renderNotifications = () => {
    const list = document.getElementById("notifications-list");
    const dot = document.getElementById("notif-dot");
    if (!list) return;

    const openIssues = state.maintenance.filter((m) => m.status === "Open");
    const lowVehicles = state.vehicles.filter((v) => v.soc < 55);
    const items = [
      ...openIssues.map((m) => ({
        title: `${m.item} — ${m.priority} priority`,
        detail: m.issue,
        href: "maintenance.html",
        action: "Open Maintenance"
      })),
      ...lowVehicles.map((v) => ({
        title: `${v.id} at ${v.soc}% battery`,
        detail: `${v.model} (${v.depot}) · ${v.status}`,
        href: "charging.html",
        action: "View Charging"
      }))
    ];

    if (dot) dot.hidden = items.length === 0;
    list.replaceChildren();
    if (!items.length) {
      const li = document.createElement("li");
      li.className = "notif-item";
      li.innerHTML = "<strong>All clear</strong><p>No open maintenance alerts or low-battery warnings.</p>";
      list.append(li);
      return;
    }

    items.slice(0, 6).forEach((item) => {
      const li = document.createElement("li");
      li.className = "notif-item";
      li.innerHTML = `<strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.detail)}</p><a href="${item.href}">${escapeHtml(item.action)}</a>`;
      list.append(li);
    });
  };

  // Sortable Table Engine (sortable-table guide)
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const initSortableTable = (table, statusEl) => {
    if (!table || table.dataset.sortWired) return;
    table.dataset.sortWired = "true";

    const sortBy = (button) => {
      const th = button.closest("th");
      const tbody = table.tBodies[0];
      if (!th || !tbody) return;

      const dir = th.getAttribute("aria-sort") === "ascending" ? "descending" : "ascending";
      for (const cell of table.tHead.rows[0].cells) cell.removeAttribute("aria-sort");
      th.setAttribute("aria-sort", dir);

      const index = th.cellIndex;
      const type = th.dataset.type || "text";
      const factor = dir === "ascending" ? 1 : -1;

      const rows = [...tbody.rows].sort((a, b) => {
        const va = a.cells[index].dataset.value ?? a.cells[index].textContent.trim();
        const vb = b.cells[index].dataset.value ?? b.cells[index].textContent.trim();
        return factor * (type === "number" ? Number(va) - Number(vb) : collator.compare(va, vb));
      });

      const applyOrder = () => {
        rows.forEach((row) => {
          if (typeof tbody.moveBefore === "function") tbody.moveBefore(row, null);
          else tbody.appendChild(row);
        });
      };

      if (typeof table.startViewTransition === "function") {
        table.startViewTransition(applyOrder);
      } else {
        applyOrder();
      }

      if (statusEl) {
        statusEl.textContent = `Sorted by ${button.textContent.trim()}, ${dir}, ${rows.length} rows`;
      }
    };

    table.addEventListener("command", (e) => {
      if (e.command === "--sort") sortBy(e.source);
    });

    if (!("commandForElement" in HTMLButtonElement.prototype)) {
      table.tHead?.querySelectorAll('button[command="--sort"]').forEach((btn) => {
        btn.addEventListener("click", () => sortBy(btn));
      });
    }
  };

  // CSV & JSON Download Helpers
  const downloadFile = (filename, content, mime) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const toCsv = (headers, rows) => {
    const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    return [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\r\n");
  };

  const exportDataset = (kind, format = "csv") => {
    const datasets = {
      fleet: {
        name: "voltfleet-roster",
        headers: ["Vehicle ID", "Model", "Depot", "Battery SoC (%)", "Est. Range (mi)", "Battery Health (%)", "Assignment", "Status"],
        rows: filterByDepot(state.vehicles).map((v) => [v.id, v.model, v.depot, v.soc, v.rangeMi, v.health, v.assignment, v.status]),
        raw: filterByDepot(state.vehicles)
      },
      deliveries: {
        name: "voltfleet-deliveries",
        headers: ["Route", "Code", "Departure", "Depot", "Stops", "Vehicle", "Distance (mi)", "Est. Energy (kWh)", "Status"],
        rows: filterByDepot(state.deliveries).map((d) => [d.routeName, d.routeCode, d.departure, d.depot, d.stops, d.vehicleId, d.distanceMi, d.energyKwh, d.status]),
        raw: filterByDepot(state.deliveries)
      },
      charging: {
        name: "voltfleet-charging",
        headers: ["Vehicle", "Model", "Depot", "Port", "Window", "Off-Peak", "Battery SoC (%)", "Energy (kWh)", "Status"],
        rows: filterByDepot(state.chargingSessions).map((c) => [c.vehicleId, c.model, c.depot, c.port, c.window, c.isOffPeak ? "Yes" : "No", c.soc, c.energyKwh, c.status]),
        raw: filterByDepot(state.chargingSessions)
      },
      maintenance: {
        name: "voltfleet-maintenance",
        headers: ["Item", "Details", "Type", "Depot", "Issue", "Due", "Assignee", "Priority", "Status"],
        rows: filterByDepot(state.maintenance).map((m) => [m.item, m.sub, m.type, m.depot, m.issue, m.due, m.assignee, m.priority, m.status]),
        raw: filterByDepot(state.maintenance)
      }
    };
    const ds = datasets[kind] || datasets.fleet;
    if (format === "json") {
      downloadFile(`${ds.name}.json`, JSON.stringify(ds.raw, null, 2), "application/json");
      showToast(`Exported ${ds.name}.json`);
    } else {
      downloadFile(`${ds.name}.csv`, toCsv(ds.headers, ds.rows), "text/csv;charset=utf-8");
      showToast(`Exported ${ds.name}.csv`);
    }
  };

  document.querySelectorAll("[data-export]").forEach((btn) => {
    btn.addEventListener("click", () => {
      exportDataset(btn.dataset.export, btn.dataset.format || "csv");
    });
  });

  // Render Bar Chart Helper
  const renderEnergyChart = (containerId, totalId, mode = "week") => {
    const container = document.getElementById(containerId);
    const totalEl = document.getElementById(totalId);
    if (!container) return;

    const multiplier = mode === "month" ? 4.1 : 1;
    const maxVal = Math.max(...state.energyDays.map((d) => Math.max(d.current, d.previous) * multiplier));
    const sum = Math.round(state.energyDays.reduce((acc, d) => acc + d.current * multiplier, 0));
    if (totalEl) totalEl.textContent = sum.toLocaleString();

    container.replaceChildren();
    state.energyDays.forEach((d) => {
      const currVal = Math.round(d.current * multiplier);
      const prevVal = Math.round(d.previous * multiplier);
      const currPct = Math.round((currVal / maxVal) * 100);
      const prevPct = Math.round((prevVal / maxVal) * 100);

      const col = document.createElement("div");
      col.className = "bar-col";
      col.innerHTML = `
        <div class="bar-pair" title="${d.day}: ${currVal.toLocaleString()} kWh vs ${prevVal.toLocaleString()} kWh prior">
          <span class="bar-track bar-prev" style="block-size:${prevPct}%"></span>
          <span class="bar-track bar-curr" style="block-size:${currPct}%"></span>
        </div>
        <span class="bar-label">${d.day}</span>
      `;
      container.append(col);
    });
  };

  // Page Controllers
  const page = document.body.dataset.page || "";

  const renderOverview = () => {
    const vehicles = filterByDepot(state.vehicles);
    const deliveries = filterByDepot(state.deliveries);
    const ports = filterByDepot(state.ports);
    const readyCount = vehicles.filter((v) => v.status === "Ready" || v.status === "On Route").length;
    const avgSoc = vehicles.length ? (vehicles.reduce((s, v) => s + v.soc, 0) / vehicles.length).toFixed(1) : "0.0";
    const totalEnergy = deliveries.reduce((s, d) => s + d.energyKwh, 0);
    const availPorts = ports.filter((p) => p.status === "Available").length;
    const inUsePorts = ports.filter((p) => p.status === "In use").length;
    const offlinePorts = ports.filter((p) => p.status === "Offline").length;

    const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setTxt("kpi-ready-val", String(readyCount));
    setTxt("kpi-ready-total", `/ ${vehicles.length}`);
    setTxt("kpi-energy-val", totalEnergy.toLocaleString());
    setTxt("kpi-soc-val", `${avgSoc}%`);
    setTxt("kpi-ports-val", String(availPorts));
    setTxt("kpi-ports-total", `/ ${ports.length}`);

    const bar = document.getElementById("kpi-ready-bar");
    if (bar) bar.style.width = `${vehicles.length ? Math.round((readyCount / vehicles.length) * 100) : 0}%`;

    // Donut ring
    const ring = document.getElementById("overview-station-ring");
    if (ring && ports.length) {
      const aDeg = Math.round((availPorts / ports.length) * 360);
      const uDeg = aDeg + Math.round((inUsePorts / ports.length) * 360);
      ring.style.background = `conic-gradient(var(--accent) 0deg ${aDeg}deg, #0284c7 ${aDeg}deg ${uDeg}deg, #d97706 ${uDeg}deg 360deg)`;
    }
    setTxt("ring-total-ports", String(ports.length));
    setTxt("legend-avail-count", String(availPorts));
    setTxt("legend-use-count", String(inUsePorts));
    setTxt("legend-off-count", String(offlinePorts));

    const timeframe = document.getElementById("overview-timeframe")?.value || "week";
    renderEnergyChart("overview-chart", "overview-chart-total", timeframe);

    // Dispatch table
    const tbody = document.getElementById("overview-dispatch-body");
    const searchVal = (document.getElementById("overview-search")?.value || "").trim().toLowerCase();
    const table = document.getElementById("overview-table");
    initSortableTable(table, document.getElementById("overview-sort-status"));

    if (tbody) {
      const rows = deliveries.filter((d) =>
        `${d.routeName} ${d.routeCode} ${d.vehicleId} ${d.status}`.toLowerCase().includes(searchVal)
      );
      tbody.replaceChildren();
      rows.forEach((d) => {
        const veh = state.vehicles.find((v) => v.id === d.vehicleId);
        const soc = veh ? veh.soc : 75;
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td data-label="Vehicle" data-value="${escapeHtml(d.vehicleId)}">
            <span class="cell-title">${escapeHtml(d.vehicleId)}</span>
            <span class="cell-sub">${escapeHtml(veh ? veh.model : d.depot)}</span>
          </td>
          <td data-label="Route" data-value="${escapeHtml(d.routeName)}">
            <span class="cell-title">${escapeHtml(d.routeName)}</span>
            <span class="cell-sub">${d.stops} stops · Route ${escapeHtml(d.routeCode)}</span>
          </td>
          <td data-label="Battery" data-value="${soc}">
            <span class="battery-meter">
              <span class="battery-bar ${soc < 55 ? "is-low" : ""}"><span style="width:${soc}%"></span></span>
              <strong class="num">${soc}%</strong>
            </span>
          </td>
          <td data-label="Distance" data-value="${d.distanceMi}" class="num">${d.distanceMi} mi</td>
          <td data-label="Status" data-value="${escapeHtml(d.status)}">${badgeHtml(d.status)}</td>
        `;
        tbody.append(tr);
      });
      setTxt("overview-count-label", `Showing ${rows.length} of ${deliveries.length} planned deliveries`);
    }
  };

  const renderFleet = () => {
    const vehicles = filterByDepot(state.vehicles);
    const activeFilter = document.querySelector("#fleet-filters [aria-pressed='true']")?.dataset.filter || "all";
    const searchVal = (document.getElementById("fleet-search")?.value || "").trim().toLowerCase();

    const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setTxt("fleet-total", String(vehicles.length));
    setTxt("fleet-ready", String(vehicles.filter((v) => v.status === "Ready").length));
    setTxt("fleet-avg-health", `${vehicles.length ? (vehicles.reduce((s, v) => s + v.health, 0) / vehicles.length).toFixed(1) : "0.0"}%`);
    setTxt("fleet-attention", String(vehicles.filter((v) => v.status === "Maintenance" || v.soc < 55).length));

    const table = document.getElementById("fleet-table");
    initSortableTable(table, document.getElementById("fleet-sort-status"));
    const tbody = document.getElementById("fleet-tbody");
    if (!tbody) return;

    const filtered = vehicles.filter((v) => {
      const matchFilter = activeFilter === "all" || v.status === activeFilter;
      const matchSearch = `${v.id} ${v.model} ${v.depot} ${v.assignment}`.toLowerCase().includes(searchVal);
      return matchFilter && matchSearch;
    });

    tbody.replaceChildren();
    filtered.forEach((v) => {
      const nextStatus = v.status === "Charging" ? "Ready" : "Charging";
      const nextLabel = v.status === "Charging" ? "Mark Ready" : "Charge";
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td data-label="Vehicle" data-value="${escapeHtml(v.id)}">
          <span class="cell-title">${escapeHtml(v.id)}</span>
          <span class="cell-sub">${escapeHtml(v.depot)}</span>
        </td>
        <td data-label="Model" data-value="${escapeHtml(v.model)}">${escapeHtml(v.model)}</td>
        <td data-label="Battery" data-value="${v.soc}">
          <span class="battery-meter">
            <span class="battery-bar ${v.soc < 55 ? "is-low" : ""}"><span style="width:${v.soc}%"></span></span>
            <strong class="num">${v.soc}%</strong>
          </span>
        </td>
        <td data-label="Range" data-value="${v.rangeMi}" class="num">${v.rangeMi} mi</td>
        <td data-label="Assignment" data-value="${escapeHtml(v.assignment)}">${escapeHtml(v.assignment)}</td>
        <td data-label="Status" data-value="${escapeHtml(v.status)}">${badgeHtml(v.status)}</td>
        <td data-label="Action">
          <button type="button" class="btn btn-secondary btn-sm" data-toggle-vehicle="${escapeHtml(v.id)}">${nextLabel}</button>
        </td>
      `;
      tr.querySelector("[data-toggle-vehicle]")?.addEventListener("click", () => {
        v.status = nextStatus;
        if (nextStatus === "Ready" && v.soc < 75) {
          v.soc = 84;
          v.rangeMi = Math.round(v.rangeMi * 1.35);
        }
        saveState();
        renderCurrentPage();
        showToast(`${v.id} updated to ${v.status}.`);
      });
      tbody.append(tr);
    });
    setTxt("fleet-count-label", `Showing ${filtered.length} of ${vehicles.length} vehicles`);
  };

  const renderDeliveries = () => {
    const deliveries = filterByDepot(state.deliveries);
    const activeFilter = document.querySelector("#deliveries-filters [aria-pressed='true']")?.dataset.filter || "all";
    const searchVal = (document.getElementById("deliveries-search")?.value || "").trim().toLowerCase();

    const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setTxt("del-total", String(deliveries.length));
    setTxt("del-ready", String(deliveries.filter((d) => d.status === "Ready" || d.status === "In Progress").length));
    setTxt("del-distance", `${deliveries.reduce((s, d) => s + d.distanceMi, 0)} mi`);
    setTxt("del-energy", `${deliveries.reduce((s, d) => s + d.energyKwh, 0).toLocaleString()} kWh`);

    const table = document.getElementById("deliveries-table");
    initSortableTable(table, document.getElementById("deliveries-sort-status"));
    const tbody = document.getElementById("deliveries-tbody");
    if (!tbody) return;

    const filtered = deliveries.filter((d) => {
      const matchFilter = activeFilter === "all" || d.status === activeFilter;
      const matchSearch = `${d.routeName} ${d.routeCode} ${d.vehicleId} ${d.depot}`.toLowerCase().includes(searchVal);
      return matchFilter && matchSearch;
    });

    tbody.replaceChildren();
    filtered.forEach((d) => {
      const veh = state.vehicles.find((v) => v.id === d.vehicleId);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td data-label="Route" data-value="${escapeHtml(d.routeName)}">
          <span class="cell-title">${escapeHtml(d.routeName)}</span>
          <span class="cell-sub">Route ${escapeHtml(d.routeCode)} · ${escapeHtml(d.departure)}</span>
        </td>
        <td data-label="Stops" data-value="${d.stops}" class="num">${d.stops}</td>
        <td data-label="Vehicle" data-value="${escapeHtml(d.vehicleId)}">${escapeHtml(d.vehicleId)} · ${veh ? `${veh.soc}%` : d.depot}</td>
        <td data-label="Distance" data-value="${d.distanceMi}" class="num">${d.distanceMi} mi</td>
        <td data-label="Energy" data-value="${d.energyKwh}" class="num">${d.energyKwh} kWh</td>
        <td data-label="Status" data-value="${escapeHtml(d.status)}">${badgeHtml(d.status)}</td>
      `;
      tbody.append(tr);
    });
    setTxt("deliveries-count-label", `Showing ${filtered.length} of ${deliveries.length} routes`);
  };

  const renderCharging = () => {
    const sessions = filterByDepot(state.chargingSessions);
    const activeFilter = document.querySelector("#charging-filters [aria-pressed='true']")?.dataset.filter || "all";

    const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setTxt("chg-active", String(sessions.filter((s) => s.status === "Charging").length));
    setTxt("chg-kwh", `${sessions.reduce((s, c) => s + c.energyKwh, 0)} kWh`);
    setTxt("chg-offpeak", String(sessions.filter((s) => s.isOffPeak).length));
    setTxt("chg-savings", `$${sessions.filter((s) => s.isOffPeak).length * 24 + 56}`);

    const table = document.getElementById("charging-table");
    initSortableTable(table, document.getElementById("charging-sort-status"));
    const tbody = document.getElementById("charging-tbody");
    if (!tbody) return;

    const filtered = sessions.filter((c) => activeFilter === "all" || c.status === activeFilter);
    tbody.replaceChildren();
    filtered.forEach((c) => {
      const tr = document.createElement("tr");
      const canFinish = c.status !== "Completed";
      tr.innerHTML = `
        <td data-label="Vehicle" data-value="${escapeHtml(c.vehicleId)}">
          <span class="cell-title">${escapeHtml(c.vehicleId)}</span>
          <span class="cell-sub">${escapeHtml(c.model)}</span>
        </td>
        <td data-label="Station" data-value="${escapeHtml(c.depot)}">${escapeHtml(c.depot)} · ${escapeHtml(c.port)}</td>
        <td data-label="Window" data-value="${escapeHtml(c.window)}">
          <span>${escapeHtml(c.window)}</span>
          <span class="cell-sub">${c.isOffPeak ? "Off-peak tariff" : "Standard tariff"}</span>
        </td>
        <td data-label="Battery" data-value="${c.soc}">
          <span class="battery-meter">
            <span class="battery-bar ${c.soc < 55 ? "is-low" : ""}"><span style="width:${c.soc}%"></span></span>
            <strong class="num">${c.soc}%</strong>
          </span>
        </td>
        <td data-label="Energy" data-value="${c.energyKwh}" class="num">${c.energyKwh} kWh</td>
        <td data-label="Status" data-value="${escapeHtml(c.status)}">${badgeHtml(c.status)}</td>
        <td data-label="Action">
          ${canFinish ? `<button type="button" class="btn btn-secondary btn-sm" data-complete-session="${escapeHtml(c.id)}">Complete</button>` : `<span class="cell-sub">Done</span>`}
        </td>
      `;
      tr.querySelector("[data-complete-session]")?.addEventListener("click", () => {
        c.status = "Completed";
        c.soc = Math.min(95, c.soc + 25);
        const veh = state.vehicles.find((v) => v.id === c.vehicleId);
        if (veh) {
          veh.soc = c.soc;
          veh.status = "Ready";
        }
        saveState();
        renderCurrentPage();
        showToast(`Charging session for ${c.vehicleId} marked completed.`);
      });
      tbody.append(tr);
    });
    setTxt("charging-count-label", `Showing ${filtered.length} of ${sessions.length} charging sessions`);
  };

  const renderAnalytics = () => {
    const mode = document.querySelector("#analytics-range [aria-pressed='true']")?.dataset.range || "week";
    renderEnergyChart("analytics-chart", "analytics-chart-total", mode);

    const tbody = document.getElementById("analytics-tbody");
    if (!tbody) return;
    const mult = mode === "month" ? 4.1 : 1;
    tbody.replaceChildren();
    state.energyDays.forEach((d) => {
      const curr = Math.round(d.current * mult);
      const prev = Math.round(d.previous * mult);
      const delta = (((curr - prev) / prev) * 100).toFixed(1);
      const co2Saved = Math.round(curr * 0.62);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td data-label="Day"><span class="cell-title">${d.day}</span></td>
        <td data-label="Current" class="num">${curr.toLocaleString()} kWh</td>
        <td data-label="Previous" class="num">${prev.toLocaleString()} kWh</td>
        <td data-label="Change" class="num">${Number(delta) <= 0 ? delta : `+${delta}`}%</td>
        <td data-label="Off-Peak Share" class="num">${d.offPeakPct}%</td>
        <td data-label="CO2 Avoided" class="num">${co2Saved} kg</td>
      `;
      tbody.append(tr);
    });
  };

  const renderStations = () => {
    const ports = filterByDepot(state.ports);
    const activeFilter = document.querySelector("#stations-filters [aria-pressed='true']")?.dataset.filter || "all";
    const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };

    setTxt("st-total", String(ports.length));
    setTxt("st-avail", String(ports.filter((p) => p.status === "Available").length));
    setTxt("st-use", String(ports.filter((p) => p.status === "In use").length));
    setTxt("st-off", String(ports.filter((p) => p.status === "Offline").length));

    const grid = document.getElementById("ports-grid");
    if (!grid) return;
    const filtered = ports.filter((p) => activeFilter === "all" || p.status === activeFilter);
    grid.replaceChildren();

    filtered.forEach((p) => {
      const next = p.status === "Available" ? "In use" : p.status === "In use" ? "Offline" : "Available";
      const card = document.createElement("article");
      card.className = "port-card";
      card.innerHTML = `
        <div class="port-card-top">
          <div>
            <strong>${escapeHtml(p.depot)} · ${escapeHtml(p.name)}</strong>
            <small>${p.powerKw} kW ${p.vehicleId ? `· ${escapeHtml(p.vehicleId)}` : "· Ready"}</small>
          </div>
          ${badgeHtml(p.status)}
        </div>
        <button type="button" class="btn btn-secondary btn-sm">Set ${next}</button>
      `;
      card.querySelector("button").addEventListener("click", () => {
        p.status = next;
        if (next !== "In use") p.vehicleId = "";
        saveState();
        renderCurrentPage();
        showToast(`${p.depot} ${p.name} set to ${next}.`);
      });
      grid.append(card);
    });
  };

  const renderMaintenance = () => {
    const orders = filterByDepot(state.maintenance);
    const activeFilter = document.querySelector("#maint-filters [aria-pressed='true']")?.dataset.filter || "all";
    const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };

    const openOrders = orders.filter((m) => m.status === "Open");
    setTxt("mt-open", String(openOrders.length));
    setTxt("mt-vehicles", String(openOrders.filter((m) => m.type === "Vehicle").length));
    setTxt("mt-chargers", String(openOrders.filter((m) => m.type === "Charger").length));
    const availPct = state.vehicles.length
      ? (((state.vehicles.length - state.vehicles.filter((v) => v.status === "Maintenance").length) / state.vehicles.length) * 100).toFixed(1)
      : "100.0";
    setTxt("mt-avail", `${availPct}%`);

    const table = document.getElementById("maintenance-table");
    initSortableTable(table, document.getElementById("maint-sort-status"));
    const tbody = document.getElementById("maintenance-tbody");
    if (!tbody) return;

    const filtered = orders.filter((m) => {
      if (activeFilter === "all") return true;
      if (activeFilter === "Resolved") return m.status === "Resolved";
      return m.status === "Open" && m.priority === activeFilter;
    });

    tbody.replaceChildren();
    filtered.forEach((m) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td data-label="Item" data-value="${escapeHtml(m.item)}">
          <span class="cell-title">${escapeHtml(m.item)}</span>
          <span class="cell-sub">${escapeHtml(m.sub)}</span>
        </td>
        <td data-label="Type" data-value="${escapeHtml(m.type)}">${escapeHtml(m.type)}</td>
        <td data-label="Issue" data-value="${escapeHtml(m.issue)}">${escapeHtml(m.issue)}</td>
        <td data-label="Due" data-value="${escapeHtml(m.due)}">${escapeHtml(m.due)}</td>
        <td data-label="Assignee" data-value="${escapeHtml(m.assignee)}">${escapeHtml(m.assignee)}</td>
        <td data-label="Priority" data-value="${escapeHtml(m.status === "Resolved" ? "Resolved" : m.priority)}">${badgeHtml(m.status === "Resolved" ? "Resolved" : m.priority)}</td>
        <td data-label="Action">
          ${m.status === "Open" ? `<button type="button" class="btn btn-secondary btn-sm" data-resolve-wo="${escapeHtml(m.id)}">Resolve</button>` : `<span class="cell-sub">Closed</span>`}
        </td>
      `;
      tr.querySelector("[data-resolve-wo]")?.addEventListener("click", () => {
        m.status = "Resolved";
        const veh = state.vehicles.find((v) => v.id === m.item);
        if (veh && veh.status === "Maintenance") veh.status = "Ready";
        saveState();
        renderCurrentPage();
        showToast(`Work order for ${m.item} resolved.`);
      });
      tbody.append(tr);
    });
    setTxt("maint-count-label", `Showing ${filtered.length} of ${orders.length} work orders`);
  };

  const renderReports = () => {
    const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setTxt("rep-vehicles", String(state.vehicles.length));
    setTxt("rep-routes", String(state.deliveries.length));
    setTxt("rep-sessions", String(state.chargingSessions.length));
    setTxt("rep-orders", String(state.maintenance.filter((m) => m.status === "Open").length));
  };

  const renderCurrentPage = () => {
    renderNotifications();
    if (page === "overview") renderOverview();
    else if (page === "fleet") renderFleet();
    else if (page === "deliveries") renderDeliveries();
    else if (page === "charging") renderCharging();
    else if (page === "analytics") renderAnalytics();
    else if (page === "stations") renderStations();
    else if (page === "maintenance") renderMaintenance();
    else if (page === "reports") renderReports();
  };

  // Wire Filter Pills & Searches
  document.querySelectorAll("[data-filter-group]").forEach((group) => {
    group.querySelectorAll("button[data-filter], button[data-range]").forEach((btn) => {
      btn.addEventListener("click", () => {
        group.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        renderCurrentPage();
      });
    });
  });

  ["overview-search", "fleet-search", "deliveries-search"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", renderCurrentPage);
  });

  document.getElementById("overview-timeframe")?.addEventListener("change", renderCurrentPage);

  // Overview Optimization & Modals
  document.getElementById("btn-optimize-routes")?.addEventListener("click", () => {
    let updated = 0;
    const readyVehicles = state.vehicles.filter((v) => v.status === "Ready" && v.soc >= 70).sort((a, b) => b.soc - a.soc);
    state.deliveries.forEach((d) => {
      if (d.status === "Charging Hold" && readyVehicles.length) {
        const candidate = readyVehicles.shift();
        d.vehicleId = candidate.id;
        d.status = "Ready";
        candidate.assignment = d.routeName;
        updated += 1;
      }
    });
    if (updated) {
      saveState();
      renderCurrentPage();
      showToast(`Reassigned ${updated} delayed route${updated > 1 ? "s" : ""} to high-SoC ready vehicles.`);
    } else {
      showToast("All planned routes already have ready vehicle assignments.");
    }
  });

  document.getElementById("btn-shift-offpeak")?.addEventListener("click", () => {
    let shifted = 0;
    state.chargingSessions.forEach((c) => {
      if (!c.isOffPeak && c.status !== "Completed") {
        c.isOffPeak = true;
        c.window = "10:00 PM – 12:00 AM";
        c.status = "Scheduled";
        shifted += 1;
      }
    });
    saveState();
    renderCurrentPage();
    showToast(shifted ? `Moved ${shifted} charging session(s) to 10:00 PM off-peak window.` : "All active/upcoming sessions are already off-peak.");
  });

  // Modal Triggers, Close Controls & Dynamic Vehicle Selectors
  const populateVehicleSelects = () => {
    document.querySelectorAll('dialog select[name="vehicleId"]').forEach((select) => {
      const current = select.value;
      select.replaceChildren();
      state.vehicles.forEach((v) => {
        const opt = document.createElement("option");
        opt.value = v.id;
        opt.textContent = `${v.id} · ${v.model} (${v.soc}% SoC)`;
        select.append(opt);
      });
      if (current && [...select.options].some((o) => o.value === current)) {
        select.value = current;
      }
    });
  };

  document.querySelectorAll("[data-open-dialog]").forEach((btn) => {
    btn.addEventListener("click", () => {
      populateVehicleSelects();
      const dlg = document.getElementById(btn.dataset.openDialog);
      if (dlg && typeof dlg.showModal === "function") dlg.showModal();
    });
  });

  document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.closest("dialog")?.close();
    });
  });

  // Add Vehicle Form
  const addVehicleForm = document.getElementById("add-vehicle-form");
  addVehicleForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(addVehicleForm);
    const id = String(fd.get("id") || "").trim().toUpperCase();
    const soc = Math.max(5, Math.min(100, Number(fd.get("soc") || 80)));
    if (!id) return;
    state.vehicles.unshift({
      id,
      model: String(fd.get("model") || "Ford E-Transit"),
      depot: String(fd.get("depot") || "Depot A"),
      soc,
      rangeMi: Math.round(soc * 1.5),
      health: 98,
      assignment: "Unassigned",
      status: soc < 35 ? "Charging" : "Ready"
    });
    saveState();
    addVehicleForm.reset();
    document.getElementById("dialog-add-vehicle")?.close();
    renderCurrentPage();
    showToast(`Added vehicle ${id} to fleet roster.`);
  });

  // Add Delivery Route Form
  const addRouteForm = document.getElementById("add-route-form");
  addRouteForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(addRouteForm);
    const routeName = String(fd.get("routeName") || "").trim();
    const distanceMi = Math.max(5, Number(fd.get("distanceMi") || 30));
    const vehicleId = String(fd.get("vehicleId") || "EV-156");
    const veh = state.vehicles.find((v) => v.id === vehicleId);
    if (!routeName) return;
    state.deliveries.unshift({
      id: `R-${Date.now().toString().slice(-3)}`,
      routeName,
      routeCode: `E-${Math.floor(10 + Math.random() * 89)}`,
      departure: String(fd.get("departure") || "10:00 AM"),
      depot: veh?.depot || "Depot A",
      stops: Math.max(1, Number(fd.get("stops") || 10)),
      vehicleId,
      distanceMi,
      energyKwh: Math.round(distanceMi * 1.52),
      status: veh && veh.status === "Charging" ? "Charging Hold" : "Ready"
    });
    if (veh) veh.assignment = routeName;
    saveState();
    addRouteForm.reset();
    document.getElementById("dialog-add-route")?.close();
    renderCurrentPage();
    showToast(`Planned route "${routeName}" with ${vehicleId}.`);
  });

  // Add Charging Session Form
  const addChargeForm = document.getElementById("add-charge-form");
  addChargeForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(addChargeForm);
    const vehicleId = String(fd.get("vehicleId") || "EV-087");
    const veh = state.vehicles.find((v) => v.id === vehicleId);
    const windowVal = String(fd.get("window") || "10:00 PM – 12:00 AM");
    const isOffPeak = windowVal.includes("PM") || windowVal.includes("AM (Off-Peak)");
    state.chargingSessions.unshift({
      id: `CS-${Date.now().toString().slice(-3)}`,
      vehicleId,
      model: veh?.model || "Ford E-Transit",
      depot: String(fd.get("depot") || veh?.depot || "Depot A"),
      port: String(fd.get("port") || "Port 01"),
      window: windowVal.replace(" (Off-Peak)", ""),
      isOffPeak,
      soc: veh?.soc ?? 55,
      energyKwh: Math.max(8, Number(fd.get("energyKwh") || 30)),
      status: "Scheduled"
    });
    saveState();
    addChargeForm.reset();
    document.getElementById("dialog-add-charge")?.close();
    renderCurrentPage();
    showToast(`Scheduled charging session for ${vehicleId}.`);
  });

  // Add Maintenance Work Order Form
  const addMaintForm = document.getElementById("add-maint-form");
  addMaintForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(addMaintForm);
    const item = String(fd.get("item") || "").trim();
    const issue = String(fd.get("issue") || "").trim();
    if (!item || !issue) return;
    state.maintenance.unshift({
      id: `WO-${Date.now().toString().slice(-3)}`,
      item,
      sub: String(fd.get("type") || "Vehicle") === "Vehicle" ? "Fleet EV Unit" : "Depot Charger",
      type: String(fd.get("type") || "Vehicle"),
      depot: String(fd.get("depot") || "Depot A"),
      issue,
      due: String(fd.get("due") || "Today"),
      assignee: String(fd.get("assignee") || "Depot team"),
      priority: String(fd.get("priority") || "Normal"),
      status: "Open"
    });
    saveState();
    addMaintForm.reset();
    document.getElementById("dialog-add-maint")?.close();
    renderCurrentPage();
    showToast(`Logged work order for ${item}.`);
  });

  renderCurrentPage();
})();

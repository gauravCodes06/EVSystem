(() => {
  "use strict";

  // Conditional Popover polyfill for browsers lacking native support
  if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
    import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js").catch(() => {});
  }

  // Current copyright year
  document.querySelectorAll("[data-current-year]").forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });

  // Two-state color-scheme toggle (System default <-> explicit opposite)
  const THEME_KEY = "voltfleet-color-scheme";
  const colorMeta = document.querySelector('meta[name="color-scheme"]');
  const themeButtons = document.querySelectorAll("[data-theme-toggle]");
  const systemDarkQuery = window.matchMedia("(prefers-color-scheme: dark)");

  const getSystemScheme = () => (systemDarkQuery.matches ? "dark" : "light");

  const getRenderedScheme = () => {
    const metaVal = colorMeta?.getAttribute("content") || "light dark";
    if (metaVal === "light" || metaVal === "dark") return metaVal;
    return getSystemScheme();
  };

  const applyStoredScheme = (val) => {
    const next = val === "light" || val === "dark" ? val : "light dark";
    colorMeta?.setAttribute("content", next);
    const rendered = getRenderedScheme();
    themeButtons.forEach((btn) => {
      const nextLabel = rendered === "dark" ? "Switch to light theme" : "Switch to dark theme";
      btn.setAttribute("aria-label", nextLabel);
      btn.setAttribute("title", nextLabel);
    });
  };

  applyStoredScheme(colorMeta?.getAttribute("content"));

  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = getRenderedScheme() === "dark" ? "light" : "dark";
      try {
        if (target === getSystemScheme()) {
          localStorage.removeItem(THEME_KEY);
          applyStoredScheme("light dark");
        } else {
          localStorage.setItem(THEME_KEY, target);
          applyStoredScheme(target);
        }
      } catch {
        applyStoredScheme(target === getSystemScheme() ? "light dark" : target);
      }
    });
  });

  window.addEventListener("storage", (event) => {
    if (event.key === THEME_KEY) {
      applyStoredScheme(event.newValue);
    }
  });

  systemDarkQuery.addEventListener("change", () => {
    applyStoredScheme(colorMeta?.getAttribute("content"));
  });

  // Responsive Header Navigation (navbar guide)
  const header = document.querySelector(".site-header");
  const headerInner = header?.querySelector(".header-inner");
  const menu = document.getElementById("site-menu");

  if (header && headerInner && menu) {
    let lastCollapsedWidth = Infinity;
    let isWide = false;

    const syncNavbar = () => {
      const headerWidth = headerInner.clientWidth;
      if (!isWide && headerWidth <= lastCollapsedWidth && menu.hasAttribute("popover")) {
        return;
      }

      const wasOpen = !isWide && menu.matches(":popover-open");
      if (wasOpen) {
        try { menu.hidePopover(); } catch {}
      }

      header.classList.add("is-measuring", "is-wide");
      menu.removeAttribute("popover");

      const fits = headerInner.scrollWidth <= headerInner.clientWidth;
      isWide = fits;

      if (!fits) {
        header.classList.remove("is-wide");
        menu.setAttribute("popover", "auto");
        lastCollapsedWidth = headerWidth;
        if (wasOpen) {
          try { menu.showPopover(); } catch {}
        }
      } else {
        lastCollapsedWidth = Infinity;
      }

      requestAnimationFrame(() => {
        header.classList.remove("is-measuring");
      });
    };

    syncNavbar();
    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(syncNavbar);
      ro.observe(headerInner);
      ro.observe(menu);
    } else {
      window.addEventListener("resize", syncNavbar);
    }
  }

  // Site Page Quick Search
  const searchForm = document.querySelector(".site-search");
  if (searchForm) {
    const searchInput = searchForm.querySelector("input[type='search']");
    const results = searchForm.querySelector(".search-results");
    const destinations = [
      { label: "Operations Overview", detail: "Live KPIs, fleet status & dispatch plan", terms: "dashboard overview workspace home", url: "file.html" },
      { label: "Fleet Roster", detail: "Vehicles, SoC levels, range & status", terms: "fleet vehicles ev battery range", url: "fleet.html" },
      { label: "Delivery Planning", detail: "Routes, stops & vehicle matching", terms: "deliveries routes dispatch planning", url: "deliveries.html" },
      { label: "Charging Schedule", detail: "Active sessions & off-peak windows", terms: "charging charge schedule off-peak", url: "charging.html" },
      { label: "Charging Stations", detail: "Depot ports, map & road feedback", terms: "stations map ports chargers depot", url: "stations.html" },
      { label: "Analytics", detail: "Energy use, efficiency & CO2 savings", terms: "analytics charts energy efficiency", url: "analytics.html" },
      { label: "Maintenance", detail: "Work orders & service schedule", terms: "maintenance service work orders", url: "maintenance.html" },
      { label: "Reports", detail: "Downloadable CSV & JSON fleet exports", terms: "reports export csv download", url: "reports.html" },
      { label: "Platform Features", detail: "Capabilities across routing & energy", terms: "features capabilities platform", url: "features.html" },
      { label: "Services", detail: "Route, charging & fleet health workflows", terms: "services operations", url: "services.html" },
      { label: "About VoltFleet", detail: "Platform architecture & mission", terms: "about mission company", url: "about.html" },
      { label: "Contact", detail: "Reach the operations team", terms: "contact inquiry demo support", url: "contact.html" }
    ];

    const closeResults = () => {
      results?.classList.remove("is-open");
      searchInput?.setAttribute("aria-expanded", "false");
    };

    const renderResults = (query) => {
      if (!results || !searchInput) return;
      const q = query.trim().toLowerCase();
      if (!q) {
        results.replaceChildren();
        closeResults();
        return;
      }

      const matches = destinations.filter((item) =>
        `${item.label} ${item.detail} ${item.terms}`.toLowerCase().includes(q)
      ).slice(0, 6);

      results.replaceChildren();
      if (matches.length) {
        matches.forEach((item) => {
          const link = document.createElement("a");
          link.href = item.url;
          const title = document.createElement("span");
          title.textContent = item.label;
          const sub = document.createElement("small");
          sub.textContent = item.detail;
          link.append(title, sub);
          results.append(link);
        });
      } else {
        const empty = document.createElement("span");
        empty.className = "search-empty";
        empty.textContent = "No matching pages. Try fleet, charging, or routes.";
        results.append(empty);
      }

      results.classList.add("is-open");
      searchInput.setAttribute("aria-expanded", "true");
    };

    searchInput?.addEventListener("input", () => renderResults(searchInput.value));
    searchInput?.addEventListener("focus", () => {
      if (searchInput.value.trim()) renderResults(searchInput.value);
    });
    searchInput?.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeResults();
        searchInput.blur();
      }
    });

    searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const firstResult = results?.querySelector("a");
      if (firstResult) {
        window.location.href = firstResult.href;
      } else if (searchInput?.value.trim()) {
        renderResults(searchInput.value);
      }
    });

    document.addEventListener("click", (event) => {
      if (!searchForm.contains(event.target)) closeResults();
    });
  }

  // Gallery Filtering
  const filterButtons = document.querySelectorAll("[data-gallery-filter]");
  const galleryItems = document.querySelectorAll("[data-gallery-category]");
  if (filterButtons.length && galleryItems.length) {
    filterButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const filter = button.dataset.galleryFilter;
        filterButtons.forEach((btn) => {
          btn.setAttribute("aria-pressed", String(btn === button));
        });
        galleryItems.forEach((item) => {
          const visible = filter === "all" || item.dataset.galleryCategory === filter;
          item.classList.toggle("is-hidden", !visible);
          item.setAttribute("aria-hidden", String(!visible));
        });
        const countEl = document.querySelector("[data-gallery-count]");
        if (countEl) {
          const visibleCount = [...galleryItems].filter((item) => !item.classList.contains("is-hidden")).length;
          countEl.textContent = `${visibleCount} ${visibleCount === 1 ? "view" : "views"}`;
        }
      });
    });
  }

  // Contact Form — Deferred Validation & Accessible ARIA Sync
  const contactForm = document.getElementById("contact-form");
  if (contactForm) {
    const statusBox = contactForm.querySelector(".form-status");
    const supportsUserInvalid = CSS.supports("selector(:user-invalid)");
    const dirtyState = new WeakMap();
    const flagged = new WeakSet();
    const announced = new WeakSet();

    const announcer = document.createElement("div");
    announcer.setAttribute("aria-live", "polite");
    announcer.className = "visually-hidden";
    document.body.append(announcer);
    let announceTimer;
    let announcedField;

    const linkError = (el, shown) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
      else el.removeAttribute("aria-describedby");
    };

    const announceError = (el) => {
      const errorEl = document.getElementById(el.dataset.error);
      if (!errorEl) return;
      const label = el.labels?.[0]?.textContent?.replace("*", "").trim() || "";
      clearTimeout(announceTimer);
      announcer.textContent = "";
      announcedField = el;
      announceTimer = setTimeout(() => {
        announcer.textContent = label ? `${label}: ${errorEl.textContent.trim()}` : errorEl.textContent.trim();
      }, 400);
    };

    const syncFieldAria = (el, announce = false) => {
      if (!el.matches?.("input, select, textarea")) return;
      const invalid = supportsUserInvalid
        ? el.matches(":user-invalid")
        : el.classList.contains("user-invalid-fallback");
      if (invalid) {
        if (announce && !announced.has(el)) {
          announceError(el);
          announced.add(el);
        }
        el.setAttribute("aria-invalid", "true");
        linkError(el, true);
        flagged.add(el);
      } else if (flagged.has(el) || el.getAttribute("aria-invalid") !== "true") {
        el.setAttribute("aria-invalid", "false");
        linkError(el, false);
        flagged.delete(el);
        announced.delete(el);
        if (announcedField === el) {
          clearTimeout(announceTimer);
          announcer.textContent = "";
        }
      }
    };

    contactForm.querySelectorAll("input, select, textarea").forEach((el) => {
      el.setAttribute("aria-invalid", "false");
    });

    if (!supportsUserInvalid) {
      const updateFallback = (input) => {
        const isValid = input.validity.valid;
        input.classList.toggle("user-invalid-fallback", !isValid);
        input.classList.toggle("user-valid-fallback", isValid);
      };

      contactForm.addEventListener("blur", (e) => {
        const el = e.target;
        if (!el.checkValidity) return;
        const st = dirtyState.get(el) || { interacted: false, blurred: false };
        st.blurred = true;
        dirtyState.set(el, st);
        if (st.interacted) updateFallback(el);
        syncFieldAria(el, true);
      }, true);

      contactForm.addEventListener("input", (e) => {
        const el = e.target;
        if (!el.checkValidity) return;
        const st = dirtyState.get(el) || { interacted: false, blurred: false };
        st.interacted = true;
        dirtyState.set(el, st);
        if (st.blurred) updateFallback(el);
        if (el.hasAttribute("aria-invalid")) syncFieldAria(el);
      });
    } else {
      contactForm.addEventListener("blur", (e) => syncFieldAria(e.target, true), true);
      contactForm.addEventListener("input", (e) => {
        if (e.target.hasAttribute("aria-invalid")) syncFieldAria(e.target);
      });
      contactForm.addEventListener("change", (e) => syncFieldAria(e.target, true), true);
    }

    contactForm.addEventListener("submit", (event) => {
      event.preventDefault();
      let firstInvalid = null;

      contactForm.querySelectorAll("input, select, textarea").forEach((el) => {
        if (!el.checkValidity()) {
          if (!supportsUserInvalid) {
            el.classList.add("user-invalid-fallback");
            dirtyState.set(el, { interacted: true, blurred: true });
          }
          announced.add(el);
          el.setAttribute("aria-invalid", "true");
          linkError(el, true);
          flagged.add(el);
          if (!firstInvalid) firstInvalid = el;
        } else {
          if (!supportsUserInvalid) el.classList.remove("user-invalid-fallback");
          syncFieldAria(el, false);
        }
      });

      if (firstInvalid) {
        statusBox?.classList.remove("is-visible");
        firstInvalid.focus();
        return;
      }

      const nameVal = String(new FormData(contactForm).get("name") || "").trim();
      contactForm.reset();
      contactForm.querySelectorAll("input, select, textarea").forEach((el) => {
        el.classList.remove("user-invalid-fallback", "user-valid-fallback");
        dirtyState.delete(el);
        syncFieldAria(el, false);
      });

      if (statusBox) {
        statusBox.textContent = `Thanks${nameVal ? `, ${nameVal}` : ""}. Your inquiry passed validation and is saved locally for demo review.`;
        statusBox.classList.add("is-visible");
      }
    });
  }
})();

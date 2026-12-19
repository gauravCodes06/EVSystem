(() => {
  "use strict";

  document.documentElement.classList.remove("no-js");
  document.body.classList.add("page-enter");
  document.querySelectorAll("[data-current-year]").forEach((year) => {
    year.textContent = String(new Date().getFullYear());
  });

  const menuToggle = document.querySelector(".menu-toggle");
  const navLinks = document.querySelector(".site-nav-links");

  if (menuToggle && navLinks) {
    menuToggle.addEventListener("click", () => {
      const isOpen = navLinks.classList.toggle("is-open");
      menuToggle.setAttribute("aria-expanded", String(isOpen));
      menuToggle.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
    });

    navLinks.addEventListener("click", (event) => {
      if (event.target.closest("a")) {
        navLinks.classList.remove("is-open");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "Open menu");
      }
    });

    document.addEventListener("click", (event) => {
      if (!navLinks.contains(event.target) && !menuToggle.contains(event.target)) {
        navLinks.classList.remove("is-open");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "Open menu");
      }
    });
  }

  const searchForm = document.querySelector(".site-search");
  if (searchForm) {
    const searchInput = searchForm.querySelector("input[type='search']");
    const results = searchForm.querySelector(".search-results");
    const searchIcon = searchForm.querySelector(".site-search-icon");
    const destinations = [
      { label: "Home", detail: "VoltFleet overview", terms: "home overview platform", url: "index.html" },
      { label: "About us", detail: "Our mission and team", terms: "about team mission company", url: "about.html" },
      { label: "Charging schedule", detail: "Charging windows and station coordination", terms: "charging charge stations energy schedule", url: "charging.html" },
      { label: "Delivery planning", detail: "Route assignments and schedules", terms: "delivery routes dispatch planning", url: "deliveries.html" },
      { label: "Fleet services", detail: "Planning, charging, and fleet care", terms: "services fleet charging delivery", url: "services.html" },
      { label: "Platform features", detail: "See how fleet optimization works", terms: "features analytics route battery", url: "features.html" },
      { label: "Gallery", detail: "A look at electric fleet operations", terms: "gallery photos images vehicles", url: "gallery.html" },
      { label: "Contact", detail: "Talk to our fleet specialists", terms: "contact support demo", url: "contact.html" },
      { label: "Operations dashboard", detail: "Open the live fleet workspace", terms: "dashboard operations portal vehicles", url: "file.html" },
      { label: "Fleet analytics", detail: "Energy, battery, and efficiency data", terms: "analytics report energy utilization", url: "analytics.html" }
    ];

    const closeResults = () => {
      results?.classList.remove("is-open");
      searchInput?.setAttribute("aria-expanded", "false");
    };

    const renderResults = (query) => {
      if (!results || !searchInput) return;
      const normalizedQuery = query.trim().toLowerCase();
      if (!normalizedQuery) {
        results.replaceChildren();
        closeResults();
        return;
      }

      const matches = destinations.filter((item) =>
        `${item.label} ${item.detail} ${item.terms}`.toLowerCase().includes(normalizedQuery)
      ).slice(0, 5);

      results.replaceChildren();
      if (matches.length) {
        matches.forEach((item) => {
          const link = document.createElement("a");
          link.href = item.url;
          link.innerHTML = `${item.label}<small>${item.detail}</small>`;
          results.append(link);
        });
      } else {
        const empty = document.createElement("span");
        empty.className = "search-empty";
        empty.textContent = "No pages found. Try fleet, charging, or routes.";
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
      if (event.key === "Escape") closeResults();
      if (event.key === "Enter") {
        const firstResult = results?.querySelector("a");
        if (firstResult) {
          event.preventDefault();
          window.location.href = firstResult.href;
        }
      }
    });

    searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const firstResult = results?.querySelector("a");
      if (firstResult) window.location.href = firstResult.href;
      else if (searchInput?.value.trim()) renderResults(searchInput.value);
    });

    document.addEventListener("click", (event) => {
      if (!searchForm.contains(event.target)) closeResults();
    });

    searchIcon?.addEventListener("click", () => {
      if (window.matchMedia("(max-width: 560px)").matches) {
        searchForm.classList.toggle("is-active");
        if (searchForm.classList.contains("is-active")) searchInput?.focus();
      } else {
        searchInput?.focus();
      }
    });
  }

  const filterButtons = document.querySelectorAll("[data-gallery-filter]");
  const galleryItems = document.querySelectorAll("[data-gallery-category]");
  if (filterButtons.length && galleryItems.length) {
    filterButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const filter = button.dataset.galleryFilter;
        filterButtons.forEach((filterButton) => {
          filterButton.setAttribute("aria-pressed", String(filterButton === button));
        });
        galleryItems.forEach((item) => {
          const show = filter === "all" || item.dataset.galleryCategory === filter;
          item.classList.toggle("is-hidden", !show);
          item.setAttribute("aria-hidden", String(!show));
        });
        const count = document.querySelector("[data-gallery-count]");
        if (count) {
          const visibleCount = [...galleryItems].filter((item) => !item.classList.contains("is-hidden")).length;
          count.textContent = `${visibleCount} ${visibleCount === 1 ? "project" : "projects"}`;
        }
      });
    });
  }

  const contactForm = document.querySelector("#contact-form");
  if (contactForm) {
    const message = contactForm.querySelector(".form-message");
    contactForm.addEventListener("submit", (event) => {
      event.preventDefault();
      let firstInvalidField = null;
      contactForm.querySelectorAll("[required]").forEach((field) => {
        const error = contactForm.querySelector(`[data-error-for="${field.name}"]`);
        const isValid = field.checkValidity();
        field.setAttribute("aria-invalid", String(!isValid));
        if (error) error.textContent = isValid ? "" : field.validationMessage;
        if (!isValid && !firstInvalidField) firstInvalidField = field;
      });

      if (firstInvalidField) {
        message?.classList.remove("is-visible");
        firstInvalidField.focus();
        return;
      }

      contactForm.reset();
      contactForm.querySelectorAll("[aria-invalid]").forEach((field) => field.setAttribute("aria-invalid", "false"));
      contactForm.querySelectorAll(".field-error").forEach((error) => { error.textContent = ""; });
      if (message) {
        message.textContent = "Thanks for reaching out. Your details passed validation. This demo form is not connected to a mail service yet.";
        message.classList.add("is-visible");
      }
    });

    contactForm.querySelectorAll("input, select, textarea").forEach((field) => {
      field.addEventListener("input", () => {
        if (field.getAttribute("aria-invalid") === "true" && field.checkValidity()) {
          field.setAttribute("aria-invalid", "false");
          const error = contactForm.querySelector(`[data-error-for="${field.name}"]`);
          if (error) error.textContent = "";
        }
      });
    });
  }

  const revealItems = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          currentObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    revealItems.forEach((item) => observer.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add("is-visible"));
  }

  document.querySelectorAll("a[href]").forEach((link) => {
    link.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (link.target && link.target !== "_self" || link.hasAttribute("download")) return;
      const destination = new URL(link.href, window.location.href);
      if (destination.origin !== window.location.origin || destination.pathname === window.location.pathname && destination.hash) return;
      if (destination.pathname === window.location.pathname) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      event.preventDefault();
      document.body.classList.add("page-exit");
      window.setTimeout(() => { window.location.href = destination.href; }, 140);
    });
  });
})();

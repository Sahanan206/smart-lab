/**
 * SmartLab Pro — Application router and state controller.
 */

import { preloadConversionOptions } from "./api.js";
import { clearHistory, deleteHistoryEntry, listHistory, saveHistoryEntry } from "./auth.js";
import { destroyGrowthChart } from "./charts.js";
import { renderBuffer } from "./modules/buffer.js";
import { renderConverter } from "./modules/converter.js";
import { renderGrowth } from "./modules/growth.js";
import { renderHistory } from "./modules/history.js";
import { renderMedia } from "./modules/media.js";
import { renderOverview } from "./modules/overview.js";
import { showToast } from "./utils.js";

const ROUTE_META = {
  overview: { title: "Overview", render: renderOverview },
  buffer: { title: "Buffer Preparation", render: renderBuffer },
  converter: { title: "Unit Converter", render: renderConverter },
  media: { title: "Media Preparation", render: renderMedia },
  growth: { title: "Growth Simulator", render: renderGrowth },
  history: { title: "History", render: renderHistory },
};

const state = {
  route: "overview",
  history: [],
};

const mainEl = document.getElementById("app-main");
const topbarTitle = document.getElementById("topbar-title");
const sidebar = document.getElementById("sidebar");
const backdrop = document.getElementById("sidebar-backdrop");
const historyBadge = document.getElementById("history-count-badge");

function closeSidebar() {
  sidebar.classList.remove("open");
  backdrop.classList.remove("open");
}

function openSidebar() {
  sidebar.classList.add("open");
  backdrop.classList.add("open");
}

function syncHistory() {
  state.history = listHistory();
  if (historyBadge) {
    historyBadge.textContent = String(state.history.length);
  }
}

function buildContext() {
  return {
    history: state.history,
    navigate,
    saveToHistory: (type, inputs, result) => {
      saveHistoryEntry(type, inputs, result);
      syncHistory();
      showToast("Saved to history.");
    },
    removeHistory: (id) => {
      deleteHistoryEntry(id);
      syncHistory();
      showToast("Record deleted.");
      if (state.route === "history") renderRoute("history");
    },
    clearAllHistory: () => {
      clearHistory();
      syncHistory();
      showToast("History cleared.");
      if (state.route === "history") renderRoute("history");
    },
    loadFromHistory: (entry) => {
      const map = {
        buffer: "buffer",
        conversion: "converter",
        media: "media",
        growth: "growth",
      };
      const target = map[entry.calculation_type] || "overview";
      showToast(`Loaded ${entry.calculation_type} values.`);
      navigate(target, entry.inputs);
    },
  };
}

function renderRoute(route, presetInputs = null) {
  const safeRoute = ROUTE_META[route] ? route : "overview";
  state.route = safeRoute;

  destroyGrowthChart();

  document.querySelectorAll("#nav .nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.route === safeRoute);
  });
  topbarTitle.textContent = ROUTE_META[safeRoute].title;

  mainEl.classList.remove("view-enter");
  void mainEl.offsetWidth;
  mainEl.classList.add("view-enter");

  ROUTE_META[safeRoute].render(mainEl, buildContext(), presetInputs);
  window.scrollTo({ top: 0, behavior: "auto" });
  closeSidebar();
}

function navigate(route, presetInputs = null) {
  const safeRoute = ROUTE_META[route] ? route : "overview";
  const targetHash = `#${safeRoute}`;
  if (window.location.hash !== targetHash) {
    window.history.pushState(null, "", targetHash);
  }
  renderRoute(safeRoute, presetInputs);
}

function boot() {
  document.querySelectorAll("#nav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.route));
  });
  document.getElementById("menu-btn").addEventListener("click", openSidebar);
  document.getElementById("sidebar-close").addEventListener("click", closeSidebar);
  backdrop.addEventListener("click", closeSidebar);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSidebar();
  });

  window.addEventListener("hashchange", () => {
    const route = window.location.hash.replace(/^#/, "") || "overview";
    renderRoute(route);
  });

  syncHistory();
  const initialRoute = window.location.hash.replace(/^#/, "") || "overview";
  renderRoute(initialRoute);
  preloadConversionOptions();
}

boot();

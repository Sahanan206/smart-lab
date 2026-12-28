/**
 * Overview Dashboard — live KPIs, API status, module cards, recent activity.
 */

import { apiState } from "../api.js";
import { describeHistoryEntry, escapeHtml, formatTimestamp } from "../utils.js";

export function renderOverview(container, ctx) {
  const { history, historySource, navigate, openSettings } = ctx;
  const recent = history.slice(0, 5);

  const engineTitle =
    apiState.mode === "api"
      ? "FastAPI Live"
      : apiState.mode === "offline"
        ? "Fallback Local"
        : "Local Engine";
  const engineNote =
    apiState.mode === "api"
      ? `Connected${apiState.latencyMs != null ? ` · ${apiState.latencyMs} ms` : ""}`
      : apiState.mode === "offline"
        ? apiState.lastError || "Backend unreachable"
        : "Client-side validated math";

  const storageLabel = historySource === "supabase" ? "Cloud RLS" : "Browser";

  container.innerHTML = `
    <section class="hero">
      <div class="eyebrow">BIOTECHNOLOGY · DIGITAL LABORATORY</div>
      <h1>SmartLab Preparation System</h1>
      <p>A dynamic digital workspace for Henderson–Hasselbalch buffer calculations, scientific unit conversions, culture media planning, and theoretical microbial growth modeling — ready for GitHub Pages and optional FastAPI / Supabase sync.</p>
      <div class="hero-actions">
        <button class="btn" data-nav="buffer">Launch Buffer Calculator</button>
        <button class="btn btn-secondary" data-nav="growth">Open Growth Simulator</button>
        <button class="btn btn-ghost" id="overview-settings-btn">Configure Backend API</button>
      </div>
    </section>

    <section class="grid-4">
      <div class="metric-card">
        <div class="metric-label">Core Modules</div>
        <div class="metric-value accent">04</div>
        <div class="metric-note">Interactive lab tools</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Saved Calculations</div>
        <div class="metric-value">${history.length}</div>
        <div class="metric-note">Stored in ${escapeHtml(storageLabel)}</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Calculation Engine</div>
        <div class="metric-value" style="font-size:20px;">${escapeHtml(engineTitle)}</div>
        <div class="metric-note">${escapeHtml(engineNote)}</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Data Export</div>
        <div class="metric-value">CSV / JSON</div>
        <div class="metric-note">Reports &amp; full history</div>
      </div>
    </section>

    <div class="eyebrow" style="margin-top:6px;">LABORATORY TOOLS</div>
    <section class="grid-2">
      <button class="module-card" data-nav="buffer">
        <div class="module-icon mint">🧪</div>
        <div class="eyebrow">01 / FORMULATION</div>
        <div class="module-title">Buffer Preparation</div>
        <div class="module-desc">Estimate acid and conjugate-base masses using the Henderson–Hasselbalch equation with common lab presets and molar ratio visuals.</div>
        <div class="module-cta">Open module →</div>
      </button>

      <button class="module-card" data-nav="converter">
        <div class="module-icon blue">📐</div>
        <div class="eyebrow">02 / MEASUREMENTS</div>
        <div class="module-title">Unit Converter</div>
        <div class="module-desc">Instant conversions across Mass, Volume, Length, Amount, and Concentration with swap support and a live reference table.</div>
        <div class="module-cta">Open module →</div>
      </button>

      <button class="module-card" data-nav="media">
        <div class="module-icon amber">🧫</div>
        <div class="eyebrow">03 / CULTURE MEDIA</div>
        <div class="module-title">Media Preparation</div>
        <div class="module-desc">Calculate dehydrated culture-medium mass for LB Broth, Nutrient Broth, Nutrient Agar, or custom formulations and export preparation logs.</div>
        <div class="module-cta">Open module →</div>
      </button>

      <button class="module-card" data-nav="growth">
        <div class="module-icon violet">📈</div>
        <div class="eyebrow">04 / MODELING</div>
        <div class="module-title">Microbial Growth Simulator</div>
        <div class="module-desc">Simulate theoretical logistic OD600 growth curves with interactive Chart.js plots, linear/log scale switching, doubling time, and CSV export.</div>
        <div class="module-cta">Open module →</div>
      </button>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Recent Calculation Activity</h3>
          <div class="panel-sub">Reload any previous run directly into its calculator module</div>
        </div>
        ${history.length ? `<button class="btn btn-ghost btn-sm" data-nav="history">View all (${history.length})</button>` : ""}
      </div>
      ${
        recent.length
          ? `<div class="history-list">
              ${recent
                .map((entry) => {
                  const meta = describeHistoryEntry(entry);
                  return `
                    <div class="history-item">
                      <div class="history-item-main">
                        <div class="history-meta">
                          <span class="tag tag-${escapeHtml(entry.calculation_type)}">${escapeHtml(meta.label)}</span>
                          <span class="history-time">${escapeHtml(formatTimestamp(entry.created_at))}</span>
                        </div>
                        <div class="history-summary">${escapeHtml(meta.summary)}</div>
                        <div class="history-detail">${escapeHtml(meta.detail)}</div>
                      </div>
                      <div class="history-actions">
                        <button class="btn btn-secondary btn-sm" data-load-history="${escapeHtml(entry.id)}">Load</button>
                      </div>
                    </div>`;
                })
                .join("")}
            </div>`
          : `<div class="empty-state">
              <div style="font-size:24px;">🧬</div>
              <p>No saved calculations yet. Run any module and click <strong>Save to history</strong> to track your lab preparations here.</p>
            </div>`
      }
    </section>

    <div class="callout">
      <strong>Scientific use notice:</strong> SmartLab Pro provides educational estimates. Always confirm chemical forms, hydrate states, manufacturer labels, laboratory SOPs, and experimental measurements before preparing materials or drawing biological conclusions.
    </div>
  `;

  container.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => navigate(el.dataset.nav));
  });

  container.querySelector("#overview-settings-btn")?.addEventListener("click", openSettings);

  container.querySelectorAll("[data-load-history]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const entry = history.find((h) => h.id === btn.dataset.loadHistory);
      if (entry) ctx.loadFromHistory(entry);
    });
  });
}

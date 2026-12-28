/**
 * Overview Dashboard
 */

import { describeHistoryEntry, escapeHtml, formatTimestamp } from "../utils.js";

export function renderOverview(container, ctx) {
  const { history, navigate, user } = ctx;
  const recent = history.slice(0, 5);
  const firstName = (user?.displayName || user?.email?.split("@")[0] || "").split(/\s+/)[0];

  container.innerHTML = `
    <section class="hero">
      <div class="eyebrow">BIOTECHNOLOGY · DIGITAL LABORATORY</div>
      <h1>${firstName ? `Welcome back, ${escapeHtml(firstName)}` : "SmartLab Preparation System"}</h1>
      <p>A focused digital workspace for buffer preparation calculations, scientific unit conversions, culture media planning, and theoretical microbial growth modeling.</p>
      <div class="hero-actions">
        <button class="btn" data-nav="buffer">Buffer Preparation</button>
        <button class="btn btn-secondary" data-nav="growth">Growth Simulator</button>
      </div>
    </section>

    <section class="grid-4">
      <div class="metric-card">
        <div class="metric-label">Core Modules</div>
        <div class="metric-value accent">04</div>
        <div class="metric-note">Laboratory tools</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Buffer Presets</div>
        <div class="metric-value">05</div>
        <div class="metric-note">Common lab pairs</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Unit Categories</div>
        <div class="metric-value">05</div>
        <div class="metric-note">Mass to concentration</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Saved Records</div>
        <div class="metric-value">${history.length}</div>
        <div class="metric-note">Recent calculations</div>
      </div>
    </section>

    <div class="eyebrow" style="margin-top:6px;">LABORATORY TOOLS</div>
    <section class="grid-2">
      <button class="module-card" data-nav="buffer">
        <div class="module-icon mint">🧪</div>
        <div class="eyebrow">01 / FORMULATION</div>
        <div class="module-title">Buffer Preparation</div>
        <div class="module-desc">Estimate acid and conjugate-base masses using the Henderson–Hasselbalch equation with lab presets and molar ratio visuals.</div>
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
        <div class="module-desc">Simulate theoretical logistic OD600 growth curves with interactive plots, linear/log scale switching, doubling time, and CSV export.</div>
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
              <p>No saved calculations yet. Every calculation is encrypted with your vault key and saved automatically when you run it.</p>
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

  container.querySelectorAll("[data-load-history]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const entry = history.find((h) => h.id === btn.dataset.loadHistory);
      if (entry) ctx.loadFromHistory(entry);
    });
  });
}

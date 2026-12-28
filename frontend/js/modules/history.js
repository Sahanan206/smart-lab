/**
 * History View — live search, filters, counts, reload, delete, and CSV export.
 */

import {
  describeHistoryEntry,
  downloadCsv,
  escapeHtml,
  formatTimestamp,
  showToast,
} from "../utils.js";

export function renderHistory(container, ctx) {
  const { history } = ctx;
  let activeFilter = "all";
  let searchQuery = "";

  const counts = {
    all: history.length,
    buffer: history.filter((r) => r.calculation_type === "buffer").length,
    conversion: history.filter((r) => r.calculation_type === "conversion").length,
    media: history.filter((r) => r.calculation_type === "media").length,
    growth: history.filter((r) => r.calculation_type === "growth").length,
  };

  function render() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = history.filter((row) => {
      if (activeFilter !== "all" && row.calculation_type !== activeFilter) return false;
      if (!q) return true;
      const meta = describeHistoryEntry(row);
      const hay = `${row.calculation_type} ${meta.label} ${meta.summary} ${meta.detail} ${formatTimestamp(row.created_at)}`.toLowerCase();
      return hay.includes(q);
    });

    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="eyebrow">ACTIVITY &amp; RECORDS</div>
          <h1 class="page-title">Calculation History</h1>
          <p class="page-subtitle">All calculations are encrypted and saved automatically. View, search, reload, or export your records anytime.</p>
        </div>
        <div class="action-row" style="margin-top:0;">
          <button type="button" class="btn btn-secondary btn-sm" id="h-export-csv"${history.length ? "" : " disabled"}>Export CSV</button>
          ${
            history.length
              ? `<button type="button" class="btn btn-danger btn-sm" id="h-clear">Clear all</button>`
              : ""
          }
        </div>
      </div>

      ${
        ctx.authEnabled && !ctx.user
          ? `<div class="callout" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:0;">
               <span>Sign in to keep your encrypted calculations synced privately across devices.</span>
               <button type="button" class="btn btn-sm" id="h-signin-btn">Sign in</button>
             </div>`
          : ""
      }

      <section class="grid-4">
        <div class="metric-card"><div class="metric-label">Total Saved</div><div class="metric-value accent">${counts.all}</div></div>
        <div class="metric-card"><div class="metric-label">Buffers</div><div class="metric-value">${counts.buffer}</div></div>
        <div class="metric-card"><div class="metric-label">Conversions</div><div class="metric-value">${counts.conversion}</div></div>
        <div class="metric-card"><div class="metric-label">Media &amp; Growth</div><div class="metric-value">${counts.media + counts.growth}</div></div>
      </section>

      <section class="panel">
        <div class="field" style="margin-bottom:14px;">
          <label for="h-search" class="hidden">Search history</label>
          <input id="h-search" type="search" placeholder="Search calculations, media names, notes, pH, or dates…" value="${escapeHtml(searchQuery)}" />
        </div>

        <div class="preset-row" style="margin-bottom:14px;">
          <span class="preset-label">Filter:</span>
          ${["all", "buffer", "conversion", "media", "growth"]
            .map(
              (f) =>
                `<button type="button" class="preset-chip" data-filter="${f}" style="${
                  activeFilter === f ? "border-color:var(--accent);color:var(--accent);background:var(--accent-soft);" : ""
                }">${f === "all" ? `All (${counts.all})` : `${f[0].toUpperCase() + f.slice(1)} (${counts[f]})`}</button>`,
            )
            .join("")}
        </div>

        <div id="h-list-wrap"></div>
      </section>
    `;

    const listWrap = container.querySelector("#h-list-wrap");
    listWrap.innerHTML = filtered.length
      ? `<div class="history-list">
          ${filtered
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
                    <button type="button" class="btn btn-secondary btn-sm" data-load="${escapeHtml(entry.id)}">Load</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del="${escapeHtml(entry.id)}">Delete</button>
                  </div>
                </div>`;
            })
            .join("")}
        </div>`
      : `<div class="empty-state">
          <div style="font-size:24px;">🕘</div>
          <p>${history.length ? "No calculations match your search or filter." : "Your calculations will appear here automatically."}</p>
        </div>`;

    container.querySelector("#h-signin-btn")?.addEventListener("click", () => {
      ctx.openSignIn();
    });

    const searchInput = container.querySelector("#h-search");
    searchInput.addEventListener("input", () => {
      searchQuery = searchInput.value;
      const pos = searchInput.selectionStart;
      render();
      const nextInput = container.querySelector("#h-search");
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(pos, pos);
      }
    });

    container.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeFilter = btn.dataset.filter;
        render();
      });
    });

    container.querySelectorAll("[data-load]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const entry = history.find((r) => r.id === btn.dataset.load);
        if (entry) ctx.loadFromHistory(entry);
      });
    });

    container.querySelectorAll("[data-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ctx.removeHistory(btn.dataset.del);
      });
    });

    container.querySelector("#h-export-csv")?.addEventListener("click", () => {
      downloadCsv(
        "smartlab_history.csv",
        ["Timestamp", "Type", "Summary", "Detail"],
        filtered.map((e) => {
          const m = describeHistoryEntry(e);
          return [e.created_at, e.calculation_type, m.summary, m.detail];
        }),
      );
      showToast("History CSV downloaded.");
    });

    container.querySelector("#h-clear")?.addEventListener("click", () => {
      if (window.confirm("Clear all saved calculation history?")) {
        ctx.clearAllHistory();
      }
    });
  }

  render();
}

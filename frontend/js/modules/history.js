/**
 * History View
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

  function render() {
    const filtered =
      activeFilter === "all" ? history : history.filter((row) => row.calculation_type === activeFilter);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="eyebrow">ACTIVITY &amp; RECORDS</div>
          <h1 class="page-title">Calculation History</h1>
          <p class="page-subtitle">All calculations are saved automatically. View, filter, reload, or export your records anytime.</p>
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
               <span>Sign in to access your saved calculations from any device.</span>
               <button type="button" class="btn btn-sm" id="h-signin-btn">Sign in</button>
             </div>`
          : ""
      }

      <section class="panel">
        <div class="preset-row" style="margin-bottom:14px;">
          <span class="preset-label">Filter:</span>
          ${["all", "buffer", "conversion", "media", "growth"]
            .map(
              (f) =>
                `<button type="button" class="preset-chip" data-filter="${f}" style="${
                  activeFilter === f ? "border-color:var(--accent);color:var(--accent);background:var(--accent-soft);" : ""
                }">${f === "all" ? `All (${history.length})` : f[0].toUpperCase() + f.slice(1)}</button>`,
            )
            .join("")}
        </div>

        ${
          filtered.length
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
                <p>${history.length ? "No calculations match this filter." : "Your saved calculations will appear here."}</p>
              </div>`
        }
      </section>
    `;

    container.querySelector("#h-signin-btn")?.addEventListener("click", () => {
      ctx.openSignIn();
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
        history.map((e) => {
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

/**
 * History View — filter, reload, delete, and export saved calculations
 * (Supabase RLS when signed in, browser localStorage otherwise).
 */

import {
  describeHistoryEntry,
  downloadCsv,
  downloadFile,
  escapeHtml,
  formatTimestamp,
  showToast,
} from "../utils.js";

export function renderHistory(container, ctx) {
  const { history, historySource } = ctx;
  let activeFilter = "all";

  function render() {
    const filtered =
      activeFilter === "all" ? history : history.filter((row) => row.calculation_type === activeFilter);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="eyebrow">ACTIVITY &amp; RECORDS</div>
          <h1 class="page-title">Calculation History</h1>
          <p class="page-subtitle">
            ${
              historySource === "supabase"
                ? "Synced securely with your Supabase account using owner-scoped Row Level Security."
                : "Stored dynamically in this browser. Sign in with Supabase from Settings to sync across devices."
            }
          </p>
        </div>
        <div class="action-row" style="margin-top:0;">
          <button type="button" class="btn btn-secondary btn-sm" id="h-export-csv"${history.length ? "" : " disabled"}>Export CSV</button>
          <button type="button" class="btn btn-secondary btn-sm" id="h-export-json"${history.length ? "" : " disabled"}>Export JSON</button>
          ${
            historySource === "local" && history.length
              ? `<button type="button" class="btn btn-danger btn-sm" id="h-clear">Clear all</button>`
              : ""
          }
        </div>
      </div>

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
                            <span class="tag tag-source">${entry.source === "supabase" ? "Cloud" : "Local"}</span>
                            <span class="history-time">${escapeHtml(formatTimestamp(entry.created_at))}</span>
                          </div>
                          <div class="history-summary">${escapeHtml(meta.summary)}</div>
                          <div class="history-detail">${escapeHtml(meta.detail)}</div>
                        </div>
                        <div class="history-actions">
                          <button type="button" class="btn btn-secondary btn-sm" data-load="${escapeHtml(entry.id)}">Load</button>
                          <button type="button" class="btn btn-danger btn-sm" data-del="${escapeHtml(entry.id)}" data-src="${escapeHtml(entry.source || "local")}">Delete</button>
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
      btn.addEventListener("click", async () => {
        await ctx.removeHistory(btn.dataset.del, btn.dataset.src);
      });
    });

    container.querySelector("#h-export-csv")?.addEventListener("click", () => {
      downloadCsv(
        "smartlab_history.csv",
        ["Timestamp", "Type", "Source", "Summary", "Detail"],
        history.map((e) => {
          const m = describeHistoryEntry(e);
          return [e.created_at, e.calculation_type, e.source || "local", m.summary, m.detail];
        }),
      );
      showToast("History CSV downloaded.");
    });

    container.querySelector("#h-export-json")?.addEventListener("click", () => {
      downloadFile(
        "smartlab_history.json",
        JSON.stringify(history, null, 2),
        "application/json;charset=utf-8;",
      );
      showToast("History JSON downloaded.");
    });

    container.querySelector("#h-clear")?.addEventListener("click", async () => {
      if (window.confirm("Clear all locally saved calculation history?")) {
        await ctx.clearAllLocalHistory();
      }
    });
  }

  render();
}

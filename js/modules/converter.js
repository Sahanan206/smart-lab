/**
 * Module 02 — Scientific Unit Converter (live recalculation + swap + reference table)
 */

import { apiState, runCalculation } from "../api.js";
import { CONVERSIONS } from "../calculations.js";
import { escapeHtml, formatNumber } from "../utils.js";

export function renderConverter(container, ctx, presetInputs = null) {
  const options = apiState.conversionOptions || CONVERSIONS;
  const categories = Object.keys(options);
  const startCat = presetInputs?.category && options[presetInputs.category] ? presetInputs.category : categories[0];
  let latest = null;
  let calcToken = 0;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="eyebrow">MODULE 02 / MEASUREMENTS</div>
        <h1 class="page-title">Scientific Unit Converter</h1>
        <p class="page-subtitle">Convert common units used in biotechnology and laboratory preparation with instant recalculation.</p>
      </div>
    </div>

    <section class="panel">
      <div class="converter-grid">
        <div class="field">
          <label for="u-cat">Measurement category</label>
          <select id="u-cat">
            ${categories.map((cat) => `<option value="${escapeHtml(cat)}"${cat === startCat ? " selected" : ""}>${escapeHtml(cat)}</option>`).join("")}
          </select>
        </div>

        <button type="button" id="u-swap" class="swap-btn" title="Reverse conversion direction" aria-label="Swap units">⇄</button>

        <div class="field">
          <label for="u-conv">Conversion</label>
          <select id="u-conv"></select>
        </div>
      </div>

      <div class="grid-2" style="align-items:end;margin-bottom:0;">
        <div class="field" style="margin-bottom:0;">
          <label id="u-val-label" for="u-val">Value</label>
          <input id="u-val" type="number" step="any" value="${presetInputs?.value ?? 1}" />
        </div>
        <div class="action-row" style="margin-top:0;">
          <button type="button" class="btn btn-sm" id="u-save">Save conversion to history</button>
          <span id="u-engine-note" class="history-time"></span>
        </div>
      </div>
    </section>

    <div id="unit-output"></div>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Quick Reference Table</h3>
          <div class="panel-sub">All conversions in the selected category for your current input value</div>
        </div>
      </div>
      <div class="table-wrap" id="unit-ref-table"></div>
    </section>
  `;

  const catSel = container.querySelector("#u-cat");
  const convSel = container.querySelector("#u-conv");
  const valInput = container.querySelector("#u-val");
  const valLabel = container.querySelector("#u-val-label");
  const out = container.querySelector("#unit-output");
  const refTable = container.querySelector("#unit-ref-table");
  const engineNote = container.querySelector("#u-engine-note");

  function populateConversions(preferred = null) {
    const cat = catSel.value;
    const convs = Object.keys(options[cat] || {});
    convSel.innerHTML = convs
      .map((c) => `<option value="${escapeHtml(c)}"${c === preferred ? " selected" : ""}>${escapeHtml(c)}</option>`)
      .join("");
  }

  function updateReference(cat, value) {
    const entries = Object.entries(options[cat] || {});
    refTable.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Conversion</th>
            <th>Input</th>
            <th>Factor</th>
            <th>Result</th>
          </tr>
        </thead>
        <tbody>
          ${entries
            .map(([label, spec]) => {
              const res = Number.isFinite(value) ? value * spec.factor : NaN;
              return `
                <tr>
                  <td><strong>${escapeHtml(label)}</strong></td>
                  <td>${formatNumber(value)} ${escapeHtml(spec.source_unit)}</td>
                  <td>× ${formatNumber(spec.factor)}</td>
                  <td style="color:var(--accent);font-weight:700;">${formatNumber(res)} ${escapeHtml(spec.target_unit)}</td>
                </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    `;
  }

  async function calculate() {
    const token = ++calcToken;
    const cat = catSel.value;
    const conv = convSel.value;
    const spec = options[cat]?.[conv];
    if (spec) {
      valLabel.textContent = `Value (${spec.source_unit})`;
    }
    const value = parseFloat(valInput.value);
    if (!Number.isFinite(value)) {
      latest = null;
      out.innerHTML = `<div class="callout warn">Enter a valid numeric value to convert.</div>`;
      updateReference(cat, NaN);
      return;
    }

    try {
      const { data, engine, fallbackReason } = await runCalculation("conversions", {
        category: cat,
        conversion: conv,
        value,
      });
      if (token !== calcToken) return;
      latest = { inputs: { category: cat, conversion: conv, value }, result: data };
      engineNote.textContent = engine === "api" ? "FastAPI live" : fallbackReason || "Local engine";

      out.innerHTML = `
        <section class="grid-2">
          <div class="result-panel">
            <div class="result-label">Converted Result</div>
            <div class="result-value">${formatNumber(data.result)} ${escapeHtml(data.target_unit)}</div>
            <div class="result-note">${formatNumber(value)} ${escapeHtml(data.source_unit)} = ${formatNumber(data.result)} ${escapeHtml(data.target_unit)}</div>
          </div>
          <div class="result-panel">
            <div class="result-label">Conversion Factor</div>
            <div class="result-value">× ${formatNumber(data.factor)}</div>
            <div class="result-note">${escapeHtml(cat)} · ${escapeHtml(conv)}</div>
          </div>
        </section>
      `;
      updateReference(cat, value);
    } catch (err) {
      if (token !== calcToken) return;
      latest = null;
      out.innerHTML = `<div class="callout error">${escapeHtml(err.message)}</div>`;
    }
  }

  populateConversions(presetInputs?.conversion);

  catSel.addEventListener("change", () => {
    populateConversions();
    calculate();
  });
  convSel.addEventListener("change", calculate);
  valInput.addEventListener("input", calculate);

  container.querySelector("#u-swap").addEventListener("click", () => {
    const cat = catSel.value;
    const current = convSel.value;
    const spec = options[cat]?.[current];
    if (!spec) return;
    const reverse = Object.entries(options[cat]).find(
      ([, s]) => s.source_unit === spec.target_unit && s.target_unit === spec.source_unit,
    );
    if (reverse) {
      convSel.value = reverse[0];
      calculate();
    }
  });

  container.querySelector("#u-save").addEventListener("click", async () => {
    if (!latest) return;
    await ctx.saveToHistory("conversion", latest.inputs, latest.result);
  });

  calculate();
}

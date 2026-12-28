/**
 * Module 01 — Buffer Preparation (Henderson–Hasselbalch)
 */

import { runCalculation } from "../api.js";
import { BUFFER_PRESETS } from "../calculations.js";
import { copyToClipboard, downloadCsv, escapeHtml, formatRatio, showToast } from "../utils.js";

const DEFAULT_INPUTS = {
  target_ph: 7.4,
  pka: 7.2,
  concentration_mm: 100.0,
  volume_ml: 500.0,
  acid_mw: 120.0,
  base_mw: 142.0,
};

export function renderBuffer(container, ctx, presetInputs = null) {
  const initial = { ...DEFAULT_INPUTS, ...(presetInputs || {}) };
  let latest = null;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="eyebrow">MODULE 01 / FORMULATION</div>
        <h1 class="page-title">Buffer Preparation</h1>
        <p class="page-subtitle">Estimate weak-acid and conjugate-base quantities for a monoprotic buffer using the Henderson–Hasselbalch equation.</p>
      </div>
    </div>

    <section class="panel">
      <div class="preset-row">
        <span class="preset-label">Quick Presets:</span>
        ${BUFFER_PRESETS.map(
          (p, i) => `<button type="button" class="preset-chip" data-preset="${i}">${escapeHtml(p.name)}</button>`,
        ).join("")}
      </div>

      <form id="buffer-form" novalidate>
        <div class="grid-2">
          <div>
            <div class="field">
              <label for="b-ph">Target pH</label>
              <input id="b-ph" type="number" min="0" max="14" step="0.05" value="${initial.target_ph}" required />
            </div>
            <div class="field">
              <label for="b-pka">pKa of acid</label>
              <input id="b-pka" type="number" min="0" max="14" step="0.05" value="${initial.pka}" required />
            </div>
            <div class="field">
              <label for="b-conc">Total buffer concentration (mM)</label>
              <input id="b-conc" type="number" min="0.01" step="5" value="${initial.concentration_mm}" required />
            </div>
          </div>
          <div>
            <div class="field">
              <label for="b-vol">Final volume (mL)</label>
              <input id="b-vol" type="number" min="0.1" step="25" value="${initial.volume_ml}" required />
            </div>
            <div class="field">
              <label for="b-acid-mw">Acid-form molecular weight (g/mol)</label>
              <input id="b-acid-mw" type="number" min="0.01" step="0.5" value="${initial.acid_mw}" required />
            </div>
            <div class="field">
              <label for="b-base-mw">Base-form molecular weight (g/mol)</label>
              <input id="b-base-mw" type="number" min="0.01" step="0.5" value="${initial.base_mw}" required />
            </div>
          </div>
        </div>
        <div class="action-row">
          <button type="submit" class="btn" id="b-submit">Calculate buffer quantities</button>
          <button type="button" class="btn btn-ghost btn-sm" id="b-reset">Reset defaults</button>
        </div>
      </form>
    </section>

    <div id="buffer-output"></div>

    <div class="callout warn">
      <strong>Preparation caution:</strong> This simplified estimate assumes an ideal monoprotic pair. It does not account for activity coefficients, ionic strength, temperature, hydrate forms, or pH adjustment. Verify the final pH experimentally and follow your approved SOP.
    </div>
  `;

  const form = container.querySelector("#buffer-form");
  const out = container.querySelector("#buffer-output");
  const submitBtn = container.querySelector("#b-submit");

  function readInputs() {
    return {
      target_ph: parseFloat(container.querySelector("#b-ph").value),
      pka: parseFloat(container.querySelector("#b-pka").value),
      concentration_mm: parseFloat(container.querySelector("#b-conc").value),
      volume_ml: parseFloat(container.querySelector("#b-vol").value),
      acid_mw: parseFloat(container.querySelector("#b-acid-mw").value),
      base_mw: parseFloat(container.querySelector("#b-base-mw").value),
    };
  }

  function applyInputs(obj) {
    container.querySelector("#b-ph").value = obj.target_ph;
    container.querySelector("#b-pka").value = obj.pka;
    container.querySelector("#b-conc").value = obj.concentration_mm;
    container.querySelector("#b-vol").value = obj.volume_ml;
    container.querySelector("#b-acid-mw").value = obj.acid_mw;
    container.querySelector("#b-base-mw").value = obj.base_mw;
  }

  async function calculate(shouldSave = false) {
    const inputs = readInputs();
    if (Object.values(inputs).some((v) => !Number.isFinite(v))) {
      latest = null;
      out.innerHTML = `<div class="callout error"><strong>Validation error:</strong> Please enter valid numeric values in all fields.</div>`;
      return;
    }
    submitBtn.disabled = true;
    submitBtn.textContent = "Calculating…";
    try {
      const data = await runCalculation("calculations/buffer", inputs);
      latest = { inputs, result: data };
      if (shouldSave) {
        await ctx.autoSave("buffer", inputs, data);
      }

      const acidPct = data.acid_fraction * 100;
      const basePct = data.base_fraction * 100;
      const totalMass = data.acid_mass_g + data.base_mass_g;
      const delta = Math.abs(inputs.target_ph - inputs.pka);
      const capacityWarning =
        delta > 1.0
          ? `<div class="callout warn" style="margin-top:0;"><strong>Buffering range note:</strong> Target pH (${inputs.target_ph}) is ${delta.toFixed(2)} units away from pKa (${inputs.pka}). Buffers work best within pKa ± 1.0.</div>`
          : "";

      out.innerHTML = `
        ${capacityWarning}
        <section class="grid-3">
          <div class="result-panel">
            <div class="result-label">Base : Acid Molar Ratio</div>
            <div class="result-value">${formatRatio(data.base_to_acid_ratio)} : 1</div>
            <div class="result-note">10^(pH − pKa) = 10^(${(inputs.target_ph - inputs.pka).toFixed(2)})</div>
          </div>
          <div class="result-panel">
            <div class="result-label">Acid-Form Mass</div>
            <div class="result-value">${data.acid_mass_g.toFixed(4)} g</div>
            <div class="result-note">${acidPct.toFixed(2)}% · ${data.acid_amount_mmol.toFixed(3)} mmol</div>
          </div>
          <div class="result-panel">
            <div class="result-label">Conjugate-Base Mass</div>
            <div class="result-value">${data.base_mass_g.toFixed(4)} g</div>
            <div class="result-note">${basePct.toFixed(2)}% · ${data.base_amount_mmol.toFixed(3)} mmol</div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <h3 class="panel-title">Composition Breakdown</h3>
              <div class="panel-sub">Total solute mass: ${totalMass.toFixed(4)} g in ${inputs.volume_ml} mL</div>
            </div>
          </div>

          <div class="ratio-bar">
            <div class="ratio-track">
              <div class="ratio-acid" style="width:${acidPct.toFixed(2)}%"></div>
              <div class="ratio-base" style="width:${basePct.toFixed(2)}%"></div>
            </div>
            <div class="ratio-legend">
              <span><span class="legend-dot" style="background:var(--info)"></span>Acid form: ${acidPct.toFixed(2)}%</span>
              <span><span class="legend-dot" style="background:var(--accent)"></span>Conjugate base: ${basePct.toFixed(2)}%</span>
            </div>
          </div>

          <div class="table-wrap" style="margin-top:16px;">
            <table>
              <thead>
                <tr>
                  <th>Component</th>
                  <th>Mole Fraction (%)</th>
                  <th>Amount (mmol)</th>
                  <th>Molecular Weight (g/mol)</th>
                  <th>Estimated Mass (g)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Acid form</td>
                  <td>${acidPct.toFixed(2)}%</td>
                  <td>${data.acid_amount_mmol.toFixed(4)}</td>
                  <td>${inputs.acid_mw.toFixed(2)}</td>
                  <td><strong>${data.acid_mass_g.toFixed(4)}</strong></td>
                </tr>
                <tr>
                  <td>Conjugate-base form</td>
                  <td>${basePct.toFixed(2)}%</td>
                  <td>${data.base_amount_mmol.toFixed(4)}</td>
                  <td>${inputs.base_mw.toFixed(2)}</td>
                  <td><strong>${data.base_mass_g.toFixed(4)}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="action-row" style="margin-top:16px;">
            <button type="button" class="btn btn-secondary btn-sm" id="b-copy">Copy recipe</button>
            <button type="button" class="btn btn-secondary btn-sm" id="b-csv">Download CSV</button>
          </div>
        </section>
      `;

      out.querySelector("#b-copy").addEventListener("click", () => {
        const recipe = [
          `SmartLab Buffer Recipe (${inputs.concentration_mm} mM, ${inputs.volume_ml} mL, pH ${inputs.target_ph}, pKa ${inputs.pka})`,
          `Base:Acid ratio: ${formatRatio(data.base_to_acid_ratio)} : 1`,
          `Acid form: ${data.acid_mass_g.toFixed(4)} g (${data.acid_amount_mmol.toFixed(3)} mmol, ${acidPct.toFixed(2)}%)`,
          `Conjugate base: ${data.base_mass_g.toFixed(4)} g (${data.base_amount_mmol.toFixed(3)} mmol, ${basePct.toFixed(2)}%)`,
          `Total solute mass: ${totalMass.toFixed(4)} g`,
        ].join("\n");
        copyToClipboard(recipe, "Buffer recipe copied.");
      });

      out.querySelector("#b-csv").addEventListener("click", () => {
        downloadCsv(
          "smartlab_buffer_calculation.csv",
          ["Component", "Mole fraction (%)", "Amount (mmol)", "Estimated mass (g)"],
          [
            ["Acid form", acidPct.toFixed(2), data.acid_amount_mmol.toFixed(4), data.acid_mass_g.toFixed(4)],
            ["Conjugate-base form", basePct.toFixed(2), data.base_amount_mmol.toFixed(4), data.base_mass_g.toFixed(4)],
          ],
        );
        showToast("Buffer CSV downloaded.");
      });
    } catch (err) {
      latest = null;
      out.innerHTML = `<div class="callout error"><strong>Validation error:</strong> ${escapeHtml(err.message)}</div>`;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Calculate buffer quantities";
    }
  }

  container.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = BUFFER_PRESETS[Number(btn.dataset.preset)];
      if (preset) {
        applyInputs(preset);
        showToast(`Loaded ${preset.name} preset.`);
        calculate(true);
      }
    });
  });

  container.querySelector("#b-reset").addEventListener("click", () => {
    applyInputs(DEFAULT_INPUTS);
    calculate(false);
    showToast("Defaults restored.");
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    calculate(true);
  });

  calculate(false);
}

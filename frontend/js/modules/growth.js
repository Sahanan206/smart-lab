/**
 * Module 04 — Microbial Growth Simulator
 */

import { runCalculation } from "../api.js";
import { destroyGrowthChart, renderGrowthChart } from "../charts.js";
import { copyToClipboard, downloadCsv, escapeHtml, showToast } from "../utils.js";

const DEFAULT_INPUTS = {
  initial_od: 0.05,
  maximum_od: 2.0,
  growth_rate: 0.5,
  duration_hours: 24,
  interval_hours: 1.0,
  glucose_g_l: 10.0,
};

export function renderGrowth(container, ctx, presetInputs = null) {
  const initial = { ...DEFAULT_INPUTS, ...(presetInputs || {}) };
  let latest = null;
  let logScale = false;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="eyebrow">MODULE 04 / THEORETICAL MODELING</div>
        <h1 class="page-title">Microbial Growth Simulator</h1>
        <p class="page-subtitle">Explore a theoretical logistic OD600 growth profile using adjustable model parameters.</p>
      </div>
    </div>

    <section class="panel">
      <form id="growth-form" novalidate>
        <div class="grid-2">
          <div>
            <div class="field">
              <label for="g-n0">Initial OD600</label>
              <input id="g-n0" type="number" min="0.001" step="0.01" value="${initial.initial_od}" required />
            </div>
            <div class="field">
              <label for="g-k">Maximum OD600 (carrying capacity)</label>
              <input id="g-k" type="number" min="0.01" step="0.1" value="${initial.maximum_od}" required />
            </div>
            <div class="field">
              <label for="g-r">Specific growth rate (h⁻¹)</label>
              <input id="g-r" type="number" min="0.001" step="0.05" value="${initial.growth_rate}" required />
            </div>
          </div>
          <div>
            <div class="field">
              <label for="g-dur">Simulation duration (hours, max 240)</label>
              <input id="g-dur" type="number" min="1" max="240" step="1" value="${initial.duration_hours}" required />
            </div>
            <div class="field">
              <label for="g-int">Time interval (hours)</label>
              <input id="g-int" type="number" min="0.25" max="24" step="0.25" value="${initial.interval_hours}" required />
            </div>
            <div class="field">
              <label for="g-glu">Glucose input (g/L)</label>
              <input id="g-glu" type="number" min="0" step="1" value="${initial.glucose_g_l}" required />
            </div>
          </div>
        </div>
        <div id="g-inline-err"></div>
        <div class="action-row">
          <button type="submit" class="btn" id="g-submit">Simulate microbial growth</button>
        </div>
      </form>
    </section>

    <div id="growth-output"></div>

    <div class="callout warn">
      <strong>Model boundary:</strong> This is a mathematical logistic simulation, not a trained machine-learning model or experimentally validated prediction. Glucose is recorded in the dataset but does not alter the curve in this version.
    </div>
  `;

  const form = container.querySelector("#growth-form");
  const out = container.querySelector("#growth-output");
  const inlineErr = container.querySelector("#g-inline-err");
  const submitBtn = container.querySelector("#g-submit");

  function readInputs() {
    return {
      initial_od: parseFloat(container.querySelector("#g-n0").value),
      maximum_od: parseFloat(container.querySelector("#g-k").value),
      growth_rate: parseFloat(container.querySelector("#g-r").value),
      duration_hours: parseFloat(container.querySelector("#g-dur").value),
      interval_hours: parseFloat(container.querySelector("#g-int").value),
      glucose_g_l: parseFloat(container.querySelector("#g-glu").value),
    };
  }

  function validateLive() {
    const n0 = parseFloat(container.querySelector("#g-n0").value);
    const k = parseFloat(container.querySelector("#g-k").value);
    if (Number.isFinite(n0) && Number.isFinite(k) && n0 >= k) {
      inlineErr.innerHTML = `<div class="callout error" style="margin:6px 0 12px;">Initial OD600 must be lower than maximum OD600.</div>`;
      submitBtn.disabled = true;
      return false;
    }
    inlineErr.innerHTML = "";
    submitBtn.disabled = false;
    return true;
  }

  function drawChart(attempt = 0) {
    if (!latest) return;
    const canvas = out.querySelector("#g-canvas");
    if (!canvas) return;
    if (typeof window.Chart !== "undefined") {
      renderGrowthChart(canvas, latest.result.points, { logScale });
    } else if (attempt < 15) {
      setTimeout(() => drawChart(attempt + 1), 200);
    }
  }

  async function simulate(shouldSave = false) {
    if (!validateLive()) return;
    const inputs = readInputs();
    submitBtn.disabled = true;
    submitBtn.textContent = "Simulating…";

    try {
      const data = await runCalculation("calculations/growth", inputs);
      latest = { inputs, result: data };
      if (shouldSave) {
        await ctx.autoSave("growth", inputs, {
          final_od: data.final_od,
          point_count: data.points.length,
        });
      }

      const points = data.points;
      const finalPt = points[points.length - 1];
      const doublingTime = Math.LN2 / inputs.growth_rate;
      const t50 = points.find((p) => p.od600 >= 0.5 * inputs.maximum_od);
      const t90 = points.find((p) => p.od600 >= 0.9 * inputs.maximum_od);

      out.innerHTML = `
        <section class="grid-4">
          <div class="result-panel">
            <div class="result-label">Final Simulated OD600</div>
            <div class="result-value">${finalPt.od600.toFixed(4)}</div>
            <div class="result-note">At ${finalPt.time_hours.toFixed(2)} hours</div>
          </div>
          <div class="result-panel">
            <div class="result-label">Doubling Time (t<sub>d</sub>)</div>
            <div class="result-value">${doublingTime.toFixed(2)} h</div>
            <div class="result-note">ln(2) / r (exponential phase)</div>
          </div>
          <div class="result-panel">
            <div class="result-label">Midpoint (t<sub>50</sub>)</div>
            <div class="result-value">${t50 ? `${t50.time_hours.toFixed(1)} h` : "Not reached"}</div>
            <div class="result-note">50% of max (${(0.5 * inputs.maximum_od).toFixed(2)})</div>
          </div>
          <div class="result-panel">
            <div class="result-label">90% Carrying Capacity</div>
            <div class="result-value">${t90 ? `${t90.time_hours.toFixed(1)} h` : "Not reached"}</div>
            <div class="result-note">${points.length} data points</div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <h3 class="panel-title">Theoretical Logistic Growth Profile</h3>
              <div class="panel-sub">Hover over the curve to inspect exact OD600 values at each time step</div>
            </div>
            <div class="action-row" style="margin-top:0;">
              <div class="segmented" role="group" aria-label="Chart y-axis scale">
                <button type="button" data-scale="linear" class="${logScale ? "" : "active"}">Linear</button>
                <button type="button" data-scale="log" class="${logScale ? "active" : ""}">Log Scale</button>
              </div>
            </div>
          </div>
          <div class="chart-box">
            <canvas id="g-canvas"></canvas>
          </div>
          <div class="action-row" style="margin-top:16px;">
            <button type="button" class="btn btn-secondary btn-sm" id="g-copy">Copy summary</button>
            <button type="button" class="btn btn-secondary btn-sm" id="g-csv">Download simulation CSV</button>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <h3 class="panel-title">Simulation Time-Series Data</h3>
              <div class="panel-sub">Showing all ${points.length} simulated intervals</div>
            </div>
          </div>
          <div class="table-wrap table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Time (hours)</th>
                  <th>Simulated OD600</th>
                  <th>% of Carrying Capacity</th>
                  <th>Glucose input (g/L)</th>
                </tr>
              </thead>
              <tbody>
                ${points
                  .map(
                    (p) => `
                  <tr>
                    <td>${p.time_hours.toFixed(2)}</td>
                    <td style="color:var(--accent);font-weight:700;">${p.od600.toFixed(4)}</td>
                    <td>${((p.od600 / inputs.maximum_od) * 100).toFixed(1)}%</td>
                    <td>${p.glucose_g_l}</td>
                  </tr>`,
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </section>
      `;

      out.querySelectorAll("[data-scale]").forEach((btn) => {
        btn.addEventListener("click", () => {
          logScale = btn.dataset.scale === "log";
          out.querySelectorAll("[data-scale]").forEach((b) => b.classList.toggle("active", b === btn));
          drawChart();
        });
      });

      out.querySelector("#g-copy").addEventListener("click", () => {
        const text = [
          `SmartLab Microbial Growth Simulation`,
          `Initial OD600: ${inputs.initial_od} | Max OD600: ${inputs.maximum_od} | Rate: ${inputs.growth_rate} h⁻¹`,
          `Duration: ${inputs.duration_hours} h (interval ${inputs.interval_hours} h) | Glucose: ${inputs.glucose_g_l} g/L`,
          `Final OD600: ${finalPt.od600.toFixed(4)} | Doubling time: ${doublingTime.toFixed(2)} h`,
          `t50: ${t50 ? `${t50.time_hours.toFixed(1)} h` : "Not reached"} | t90: ${t90 ? `${t90.time_hours.toFixed(1)} h` : "Not reached"}`,
        ].join("\n");
        copyToClipboard(text, "Growth summary copied.");
      });

      out.querySelector("#g-csv").addEventListener("click", () => {
        downloadCsv(
          "smartlab_growth_simulation.csv",
          ["Time (hours)", "Simulated OD600", "Glucose input (g/L)"],
          points.map((p) => [p.time_hours.toFixed(2), p.od600.toFixed(4), p.glucose_g_l]),
        );
        showToast("Growth simulation CSV downloaded.");
      });

      drawChart(0);
    } catch (err) {
      latest = null;
      destroyGrowthChart();
      out.innerHTML = `<div class="callout error"><strong>Validation error:</strong> ${escapeHtml(err.message)}</div>`;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Simulate microbial growth";
    }
  }

  container.querySelector("#g-n0").addEventListener("input", validateLive);
  container.querySelector("#g-k").addEventListener("input", validateLive);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    simulate(true);
  });

  simulate(false);
}

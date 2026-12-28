/**
 * Module 04 — Microbial Growth Simulator
 * Features custom OD wavelength, initial/max OD, optional Target OD threshold,
 * live interactive SVG curve (linear/log), Time→OD slider, and CSV export.
 */

import { runCalculation } from "../api.js";
import { destroyGrowthChart, renderGrowthChart } from "../charts.js";
import { copyToClipboard, downloadCsv, escapeHtml, showToast } from "../utils.js";

const DEFAULT_INPUTS = {
  od_label: "OD600",
  initial_od: 0.05,
  maximum_od: 2.0,
  target_od: "",
  growth_rate: 0.5,
  duration_hours: 24,
  interval_hours: 1.0,
  glucose_g_l: 10.0,
};

const OD_OPTIONS = ["OD600", "OD595", "OD540", "OD420"];

export function renderGrowth(container, ctx, presetInputs = null) {
  const initial = { ...DEFAULT_INPUTS, ...(presetInputs || {}) };
  let latest = null;
  let logScale = false;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="eyebrow">MODULE 04 / THEORETICAL MODELING</div>
        <h1 class="page-title">Microbial Growth Simulator</h1>
        <p class="page-subtitle">Explore a theoretical logistic growth profile with custom OD parameters, target threshold line, and live time-to-OD lookup.</p>
      </div>
    </div>

    <section class="panel">
      <form id="growth-form" novalidate>
        <div class="grid-2">
          <div>
            <div class="field">
              <label for="g-od-label">Optical density metric</label>
              <select id="g-od-label">
                ${OD_OPTIONS.map((o) => `<option value="${o}"${o === initial.od_label ? " selected" : ""}>${o}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label for="g-n0" id="lbl-g-n0">Initial ${escapeHtml(initial.od_label)}</label>
              <input id="g-n0" type="number" min="0.0001" step="any" value="${initial.initial_od}" required />
            </div>
            <div class="field">
              <label for="g-k" id="lbl-g-k">Maximum ${escapeHtml(initial.od_label)} (carrying capacity)</label>
              <input id="g-k" type="number" min="0.001" step="any" value="${initial.maximum_od}" required />
            </div>
            <div class="field">
              <label for="g-target" id="lbl-g-target">Target ${escapeHtml(initial.od_label)} threshold (optional)</label>
              <input id="g-target" type="number" min="0.0001" step="any" placeholder="e.g., 1.00 — marks line on graph" value="${escapeHtml(initial.target_od)}" />
            </div>
          </div>
          <div>
            <div class="field">
              <label for="g-r">Specific growth rate (h⁻¹)</label>
              <input id="g-r" type="number" min="0.001" step="any" value="${initial.growth_rate}" required />
            </div>
            <div class="field">
              <label for="g-dur">Simulation duration (hours, max 240)</label>
              <input id="g-dur" type="number" min="0.5" max="240" step="any" value="${initial.duration_hours}" required />
            </div>
            <div class="field">
              <label for="g-int">Time interval (hours)</label>
              <input id="g-int" type="number" min="0.1" max="24" step="any" value="${initial.interval_hours}" required />
            </div>
            <div class="field">
              <label for="g-glu">Glucose input (g/L)</label>
              <input id="g-glu" type="number" min="0" step="any" value="${initial.glucose_g_l}" required />
            </div>
          </div>
        </div>
        <div id="g-inline-err"></div>
        <div class="action-row">
          <button type="submit" class="btn" id="g-submit">Simulate microbial growth</button>
          <button type="button" class="btn btn-ghost btn-sm" id="g-reset">Reset defaults</button>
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
  const odSel = container.querySelector("#g-od-label");

  function updateOdLabels() {
    const label = odSel.value;
    container.querySelector("#lbl-g-n0").textContent = `Initial ${label}`;
    container.querySelector("#lbl-g-k").textContent = `Maximum ${label} (carrying capacity)`;
    container.querySelector("#lbl-g-target").textContent = `Target ${label} threshold (optional)`;
  }

  function readInputs() {
    const targetRaw = container.querySelector("#g-target").value.trim();
    const targetParsed = targetRaw === "" ? null : parseFloat(targetRaw);
    return {
      od_label: odSel.value,
      initial_od: parseFloat(container.querySelector("#g-n0").value),
      maximum_od: parseFloat(container.querySelector("#g-k").value),
      target_od: Number.isFinite(targetParsed) && targetParsed > 0 ? targetParsed : null,
      growth_rate: parseFloat(container.querySelector("#g-r").value),
      duration_hours: parseFloat(container.querySelector("#g-dur").value),
      interval_hours: parseFloat(container.querySelector("#g-int").value),
      glucose_g_l: parseFloat(container.querySelector("#g-glu").value),
    };
  }

  function logisticOd(t, { initial_od: n0, maximum_od: k, growth_rate: r }) {
    return k / (1 + ((k - n0) / n0) * Math.exp(-r * t));
  }

  function timeToOd(target, { initial_od: n0, maximum_od: k, growth_rate: r }) {
    if (!Number.isFinite(target) || target <= n0 || target >= k) return null;
    return Math.log((k / n0 - 1) / (k / target - 1)) / r;
  }

  function validateLive() {
    const n0 = parseFloat(container.querySelector("#g-n0").value);
    const k = parseFloat(container.querySelector("#g-k").value);
    const label = odSel.value;
    if (Number.isFinite(n0) && Number.isFinite(k) && n0 >= k) {
      inlineErr.innerHTML = `<div class="callout error" style="margin:6px 0 12px;">Initial ${escapeHtml(label)} must be lower than Maximum ${escapeHtml(label)}.</div>`;
      submitBtn.disabled = true;
      return false;
    }
    inlineErr.innerHTML = "";
    submitBtn.disabled = false;
    return true;
  }

  function drawChart() {
    if (!latest) return;
    const chartWrap = out.querySelector("#g-chart-wrap");
    if (!chartWrap) return;
    renderGrowthChart(chartWrap, latest.result.points, {
      logScale,
      odLabel: latest.meta.od_label,
      targetOd: latest.meta.target_od,
      maximumOd: latest.meta.maximum_od,
    });
  }

  async function simulate(shouldSave = false) {
    if (!validateLive()) return;
    const allInputs = readInputs();
    const apiPayload = {
      initial_od: allInputs.initial_od,
      maximum_od: allInputs.maximum_od,
      growth_rate: allInputs.growth_rate,
      duration_hours: allInputs.duration_hours,
      interval_hours: allInputs.interval_hours,
      glucose_g_l: allInputs.glucose_g_l,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = "Simulating…";

    try {
      const data = await runCalculation("calculations/growth", apiPayload);
      latest = { meta: allInputs, result: data };

      if (shouldSave) {
        const savedInputs = {
          ...apiPayload,
          od_label: allInputs.od_label,
          ...(allInputs.target_od !== null ? { target_od: allInputs.target_od } : {}),
        };
        await ctx.autoSave("growth", savedInputs, {
          final_od: data.final_od,
          point_count: data.points.length,
        });
      }

      const points = data.points;
      const finalPt = points[points.length - 1];
      const doublingTime = Math.LN2 / allInputs.growth_rate;
      const t50 = timeToOd(0.5 * allInputs.maximum_od, allInputs);
      const tTarget = allInputs.target_od !== null ? timeToOd(allInputs.target_od, allInputs) : null;
      const t90 = timeToOd(0.9 * allInputs.maximum_od, allInputs);
      const odLabel = allInputs.od_label;

      const targetCard =
        allInputs.target_od !== null
          ? `<div class="result-panel">
               <div class="result-label">Time to Target (${allInputs.target_od})</div>
               <div class="result-value">${tTarget !== null ? `${tTarget.toFixed(2)} h` : allInputs.target_od <= allInputs.initial_od ? "Already reached" : "Above max"}</div>
               <div class="result-note">Exact logistic solution</div>
             </div>`
          : `<div class="result-panel">
               <div class="result-label">90% Carrying Capacity</div>
               <div class="result-value">${t90 !== null ? `${t90.toFixed(2)} h` : "Above initial"}</div>
               <div class="result-note">${odLabel} = ${(0.9 * allInputs.maximum_od).toFixed(2)}</div>
             </div>`;

      const midTime = Math.min(allInputs.duration_hours, Math.max(0, allInputs.duration_hours / 2));
      const midOd = logisticOd(midTime, allInputs);

      out.innerHTML = `
        <section class="grid-4">
          <div class="result-panel">
            <div class="result-label">Final Simulated ${escapeHtml(odLabel)}</div>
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
            <div class="result-value">${t50 !== null ? `${t50.toFixed(2)} h` : "Below initial"}</div>
            <div class="result-note">50% of max (${(0.5 * allInputs.maximum_od).toFixed(2)})</div>
          </div>
          ${targetCard}
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <h3 class="panel-title">Theoretical Logistic Growth Profile</h3>
              <div class="panel-sub">Hover or tap along the curve to inspect exact ${escapeHtml(odLabel)} values</div>
            </div>
            <div class="action-row" style="margin-top:0;">
              <div class="segmented" role="group" aria-label="Chart y-axis scale">
                <button type="button" data-scale="linear" class="${logScale ? "" : "active"}">Linear</button>
                <button type="button" data-scale="log" class="${logScale ? "active" : ""}">Log Scale</button>
              </div>
            </div>
          </div>

          <div class="chart-box" id="g-chart-wrap"></div>

          <div class="od-inspector">
            <div class="od-inspector-top">
              <label for="g-time-slider">Inspect ${escapeHtml(odLabel)} at time:</label>
              <span class="od-inspector-val">t = <strong id="g-slider-t">${midTime.toFixed(2)}</strong> h → <strong id="g-slider-od" style="color:var(--accent);">${midOd.toFixed(4)}</strong> ${escapeHtml(odLabel)}</span>
            </div>
            <input id="g-time-slider" type="range" min="0" max="${allInputs.duration_hours}" step="${Math.max(0.01, allInputs.duration_hours / 400).toFixed(3)}" value="${midTime}" />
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
                  <th>Simulated ${escapeHtml(odLabel)}</th>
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
                    <td>${((p.od600 / allInputs.maximum_od) * 100).toFixed(1)}%</td>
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

      const slider = out.querySelector("#g-time-slider");
      const sliderT = out.querySelector("#g-slider-t");
      const sliderOd = out.querySelector("#g-slider-od");
      slider.addEventListener("input", () => {
        const t = parseFloat(slider.value);
        sliderT.textContent = t.toFixed(2);
        sliderOd.textContent = logisticOd(t, allInputs).toFixed(4);
      });

      out.querySelector("#g-copy").addEventListener("click", () => {
        const text = [
          `SmartLab Microbial Growth Simulation (${odLabel})`,
          `Initial ${odLabel}: ${allInputs.initial_od} | Max ${odLabel}: ${allInputs.maximum_od} | Rate: ${allInputs.growth_rate} h⁻¹`,
          allInputs.target_od !== null
            ? `Target ${odLabel}: ${allInputs.target_od} (${tTarget !== null ? `reached at ${tTarget.toFixed(2)} h` : "outside curve range"})`
            : "",
          `Duration: ${allInputs.duration_hours} h (interval ${allInputs.interval_hours} h) | Glucose: ${allInputs.glucose_g_l} g/L`,
          `Final ${odLabel}: ${finalPt.od600.toFixed(4)} | Doubling time: ${doublingTime.toFixed(2)} h`,
        ]
          .filter(Boolean)
          .join("\n");
        copyToClipboard(text, "Growth summary copied.");
      });

      out.querySelector("#g-csv").addEventListener("click", () => {
        downloadCsv(
          `smartlab_growth_${odLabel.toLowerCase()}.csv`,
          ["Time (hours)", `Simulated ${odLabel}`, "Glucose input (g/L)"],
          points.map((p) => [p.time_hours.toFixed(2), p.od600.toFixed(4), p.glucose_g_l]),
        );
        showToast("Growth simulation CSV downloaded.");
      });

      drawChart();
    } catch (err) {
      latest = null;
      destroyGrowthChart();
      out.innerHTML = `<div class="callout error"><strong>Validation error:</strong> ${escapeHtml(err.message)}</div>`;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Simulate microbial growth";
    }
  }

  odSel.addEventListener("change", () => {
    updateOdLabels();
    validateLive();
  });
  container.querySelector("#g-n0").addEventListener("input", validateLive);
  container.querySelector("#g-k").addEventListener("input", validateLive);
  container.querySelector("#g-reset").addEventListener("click", () => {
    odSel.value = DEFAULT_INPUTS.od_label;
    container.querySelector("#g-n0").value = DEFAULT_INPUTS.initial_od;
    container.querySelector("#g-k").value = DEFAULT_INPUTS.maximum_od;
    container.querySelector("#g-target").value = "";
    container.querySelector("#g-r").value = DEFAULT_INPUTS.growth_rate;
    container.querySelector("#g-dur").value = DEFAULT_INPUTS.duration_hours;
    container.querySelector("#g-int").value = DEFAULT_INPUTS.interval_hours;
    container.querySelector("#g-glu").value = DEFAULT_INPUTS.glucose_g_l;
    updateOdLabels();
    simulate(false);
    showToast("Defaults restored.");
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    simulate(true);
  });

  simulate(false);
}

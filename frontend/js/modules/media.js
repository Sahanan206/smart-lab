/**
 * Module 03 — Culture Media Preparation
 */

import { runCalculation } from "../api.js";
import { MEDIA_PRESETS } from "../calculations.js";
import { copyToClipboard, downloadCsv, escapeHtml, formatTimestamp, showToast } from "../utils.js";

export function renderMedia(container, ctx, presetInputs = null) {
  const mediaNames = Object.keys(MEDIA_PRESETS);
  const startMedium = presetInputs?.medium && MEDIA_PRESETS[presetInputs.medium] !== undefined ? presetInputs.medium : mediaNames[0];
  const startConc = presetInputs?.concentration_g_l ?? MEDIA_PRESETS[startMedium];
  const startVol = presetInputs?.volume_l ?? 0.5;
  let latest = null;
  let createdRecords = [];

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="eyebrow">MODULE 03 / CULTURE MEDIA</div>
        <h1 class="page-title">Media Preparation</h1>
        <p class="page-subtitle">Calculate dehydrated culture-medium powder required for a selected volume and build exportable preparation records.</p>
      </div>
    </div>

    <section class="panel">
      <div class="grid-3">
        <div class="field">
          <label for="m-preset">Select medium</label>
          <select id="m-preset">
            ${mediaNames.map((m) => `<option value="${escapeHtml(m)}"${m === startMedium ? " selected" : ""}>${escapeHtml(m)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="m-conc">Required concentration (g/L)</label>
          <input id="m-conc" type="number" min="0.01" step="0.5" value="${startConc}" />
        </div>
        <div class="field">
          <label for="m-vol">Preparation volume (L)</label>
          <input id="m-vol" type="number" min="0.01" step="0.1" value="${startVol}" />
        </div>
      </div>

      <div class="field">
        <label for="m-notes">Batch note (optional)</label>
        <input id="m-notes" type="text" placeholder="e.g., Autoclave 121 °C for 15 min, store at 4 °C" />
      </div>

      <div class="action-row">
        <button type="button" class="btn" id="m-create">Create preparation record</button>
        <button type="button" class="btn btn-secondary btn-sm" id="m-copy">Copy recipe</button>
      </div>
    </section>

    <div id="media-live"></div>
    <div id="media-records"></div>

    <div class="callout">
      <strong>Calculation:</strong> Mass (g) = concentration (g/L) × volume (L).
    </div>
    <div class="callout warn">
      <strong>Important:</strong> Named-medium concentrations are illustrative defaults. Follow the manufacturer label and approved laboratory SOP for formulation, pH, sterilization, and storage.
    </div>
  `;

  const presetSel = container.querySelector("#m-preset");
  const concInput = container.querySelector("#m-conc");
  const volInput = container.querySelector("#m-vol");
  const notesInput = container.querySelector("#m-notes");
  const liveBox = container.querySelector("#media-live");
  const recordsBox = container.querySelector("#media-records");

  async function calculate() {
    const medium = presetSel.value;
    const concentration_g_l = parseFloat(concInput.value);
    const volume_l = parseFloat(volInput.value);
    try {
      const data = await runCalculation("calculations/media", {
        concentration_g_l,
        volume_l,
      });
      latest = {
        inputs: { medium, concentration_g_l, volume_l },
        result: data,
      };
      liveBox.innerHTML = `
        <section class="grid-3">
          <div class="result-panel">
            <div class="result-label">Required Dehydrated Medium</div>
            <div class="result-value">${data.required_mass_g.toFixed(3)} g</div>
            <div class="result-note">For ${volume_l} L at ${concentration_g_l} g/L</div>
          </div>
          <div class="result-panel">
            <div class="result-label">Target Volume</div>
            <div class="result-value">${volume_l.toFixed(2)} L</div>
            <div class="result-note">${(volume_l * 1000).toFixed(0)} mL final volume</div>
          </div>
          <div class="result-panel">
            <div class="result-label">Concentration</div>
            <div class="result-value">${concentration_g_l.toFixed(1)} g/L</div>
            <div class="result-note">${escapeHtml(medium)}</div>
          </div>
        </section>
      `;
    } catch (err) {
      latest = null;
      liveBox.innerHTML = `<div class="callout error">${escapeHtml(err.message)}</div>`;
    }
  }

  function renderRecords() {
    if (!createdRecords.length) {
      recordsBox.innerHTML = "";
      return;
    }
    recordsBox.innerHTML = `
      <section class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Preparation Records (${createdRecords.length})</h3>
            <div class="panel-sub">Session batch sheet ready to export as CSV</div>
          </div>
          <div class="action-row" style="margin-top:0;">
            <button type="button" class="btn btn-secondary btn-sm" id="m-csv">Download CSV</button>
            <button type="button" class="btn btn-ghost btn-sm" id="m-clear">Clear list</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
              <thead>
              <tr>
                <th>Created</th>
                <th>Medium</th>
                <th>Conc. (g/L)</th>
                <th>Volume (L)</th>
                <th>Required Mass (g)</th>
                <th>Notes</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${createdRecords
                .map(
                  (r, idx) => `
                <tr>
                  <td>${escapeHtml(formatTimestamp(r.created))}</td>
                  <td><strong>${escapeHtml(r.medium)}</strong></td>
                  <td>${r.concentration_g_l}</td>
                  <td>${r.volume_l}</td>
                  <td style="color:var(--accent);font-weight:700;">${r.required_mass_g.toFixed(3)}</td>
                  <td>${escapeHtml(r.notes || "—")}</td>
                  <td><button type="button" class="btn-link" data-rm-row="${idx}" style="color:var(--danger);">Remove</button></td>
                </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;

    recordsBox.querySelector("#m-csv").addEventListener("click", () => {
      downloadCsv(
        "smartlab_media_preparation.csv",
        ["Created", "Medium", "Concentration (g/L)", "Volume (L)", "Required mass (g)", "Notes"],
        createdRecords.map((r) => [
          r.created,
          r.medium,
          r.concentration_g_l,
          r.volume_l,
          r.required_mass_g.toFixed(3),
          r.notes,
        ]),
      );
      showToast("Media preparation CSV downloaded.");
    });

    recordsBox.querySelectorAll("[data-rm-row]").forEach((btn) => {
      btn.addEventListener("click", () => {
        createdRecords.splice(Number(btn.dataset.rmRow), 1);
        renderRecords();
      });
    });

    recordsBox.querySelector("#m-clear").addEventListener("click", () => {
      createdRecords = [];
      renderRecords();
    });
  }

  presetSel.addEventListener("change", () => {
    const val = MEDIA_PRESETS[presetSel.value];
    if (val !== undefined) concInput.value = val;
    calculate();
  });
  concInput.addEventListener("input", calculate);
  volInput.addEventListener("input", calculate);

  notesInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      container.querySelector("#m-create").click();
    }
  });

  container.querySelector("#m-copy").addEventListener("click", () => {
    if (!latest) return;
    const notes = notesInput.value.trim();
    const text = [
      `SmartLab Media Recipe — ${latest.inputs.medium}`,
      `Concentration: ${latest.inputs.concentration_g_l} g/L`,
      `Volume: ${latest.inputs.volume_l} L (${(latest.inputs.volume_l * 1000).toFixed(0)} mL)`,
      `Required dehydrated medium: ${latest.result.required_mass_g.toFixed(3)} g`,
      notes ? `Notes: ${notes}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    copyToClipboard(text, "Media recipe copied.");
  });

  container.querySelector("#m-create").addEventListener("click", async () => {
    if (!latest) return;
    const notes = notesInput.value.trim();
    createdRecords.unshift({
      created: new Date().toISOString(),
      medium: latest.inputs.medium,
      concentration_g_l: latest.inputs.concentration_g_l,
      volume_l: latest.inputs.volume_l,
      required_mass_g: latest.result.required_mass_g,
      notes,
    });
    renderRecords();
    await ctx.autoSave("media", { ...latest.inputs, notes }, latest.result);
    showToast("Media preparation record added.");
  });

  calculate();
}

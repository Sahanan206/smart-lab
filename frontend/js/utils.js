/**
 * Shared formatting, escaping, download, and toast utilities.
 */

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function csvCell(value) {
  let s = String(value ?? "");
  // Prevent CSV formula injection when opened in spreadsheet apps.
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(","));
  }
  return lines.join("\n") + "\n";
}

export function downloadFile(filename, content, mimeType = "text/plain;charset=utf-8;") {
  // Use native Android bridge when running inside the SmartLab Android app
  if (typeof window.SmartLabNative?.saveFile === "function") {
    try {
      window.SmartLabNative.saveFile(String(filename), String(content), String(mimeType));
      return;
    } catch {
      // fall through to browser download
    }
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(filename, headers, rows) {
  downloadFile(filename, buildCsv(headers, rows), "text/csv;charset=utf-8;");
}

export function formatNumber(value, maxDecimals = 6) {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "0";
  const abs = Math.abs(value);
  if (abs >= 1e6 || abs < 1e-4) {
    return value.toExponential(4);
  }
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: maxDecimals });
}

export function formatRatio(value) {
  if (!Number.isFinite(value)) return "—";
  if (value >= 1e5 || (value > 0 && value < 1e-4)) {
    return value.toExponential(3);
  }
  return value.toFixed(4);
}

export async function copyToClipboard(text, successMsg = "Copied to clipboard.") {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    showToast(successMsg);
  } catch {
    showToast("Could not copy to clipboard.", "error");
  }
}

export function formatTimestamp(iso) {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso ?? "").slice(0, 19);
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(iso ?? "").slice(0, 19);
  }
}

export function showToast(message, type = "success", durationMs = 3400) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast${type === "error" ? " error" : type === "warn" ? " warn" : ""}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(6px)";
    el.style.transition = "opacity 0.2s ease, transform 0.2s ease";
    setTimeout(() => el.remove(), 220);
  }, durationMs);
}

export function describeHistoryEntry(entry) {
  const { calculation_type: type, inputs = {}, result = {} } = entry;
  switch (type) {
    case "buffer":
      return {
        label: "Buffer",
        summary: `pH ${inputs.target_ph} · ${inputs.concentration_mm} mM · ${inputs.volume_ml} mL`,
        detail: `Acid: ${Number(result.acid_mass_g).toFixed(4)} g · Base: ${Number(result.base_mass_g).toFixed(4)} g (ratio ${Number(result.base_to_acid_ratio).toFixed(3)}:1)`,
      };
    case "conversion":
      return {
        label: "Conversion",
        summary: `${formatNumber(inputs.value)} ${result.source_unit ?? ""} → ${formatNumber(result.result)} ${result.target_unit ?? ""}`,
        detail: `${inputs.category ?? ""} · ${inputs.conversion ?? ""}`,
      };
    case "media":
      return {
        label: "Media",
        summary: `${inputs.medium ?? "Culture medium"} · ${Number(result.required_mass_g).toFixed(3)} g`,
        detail: `${inputs.volume_l} L at ${inputs.concentration_g_l} g/L${inputs.notes ? ` · ${inputs.notes}` : ""}`,
      };
    case "growth": {
      const label = inputs.od_label || "OD600";
      const targetNote = inputs.target_od ? ` · target ${inputs.target_od}` : "";
      return {
        label: "Growth",
        summary: `${label} ${Number(inputs.initial_od).toFixed(3)} → ${Number(result.final_od).toFixed(4)}`,
        detail: `K=${inputs.maximum_od}, r=${inputs.growth_rate} h⁻¹, ${inputs.duration_hours} h${targetNote}`,
      };
    }
    default:
      return { label: type || "Calc", summary: "Saved calculation", detail: "" };
  }
}

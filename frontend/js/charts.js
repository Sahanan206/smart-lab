/**
 * Zero-dependency interactive SVG chart for microbial growth curves.
 * Supports linear and logarithmic Y-axis scales, optional target OD line,
 * responsive crisp rendering, and smooth mouse/touch hover tooltips.
 */

export function destroyGrowthChart() {
  // SVG chart is self-contained inside its container and cleaned up automatically.
}

function niceLinearTicks(minVal, maxVal, count = 5) {
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || maxVal <= minVal) {
    return [0, 1];
  }
  const span = maxVal - minVal;
  const rawStep = span / Math.max(count, 1);
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  let step;
  if (norm <= 1) step = 1 * mag;
  else if (norm <= 2) step = 2 * mag;
  else if (norm <= 2.5) step = 2.5 * mag;
  else if (norm <= 5) step = 5 * mag;
  else step = 10 * mag;

  const start = Math.floor(minVal / step) * step;
  const end = Math.ceil(maxVal / step) * step;
  const ticks = [];
  for (let v = start; v <= end + step * 0.001 && ticks.length < 12; v += step) {
    ticks.push(Math.abs(v) < 1e-12 ? 0 : Number(v.toPrecision(10)));
  }
  return ticks;
}

function formatTick(val) {
  if (!Number.isFinite(val)) return "";
  if (val === 0) return "0";
  const abs = Math.abs(val);
  if (abs >= 1e5 || abs < 1e-3) return val.toExponential(1);
  if (abs >= 100) return val.toFixed(0);
  if (abs >= 10) return val.toFixed(1);
  return val.toFixed(2).replace(/\.?0+$/, "");
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderGrowthChart(
  container,
  points,
  { logScale = false, odLabel = "OD600", targetOd = null, maximumOd = null } = {},
) {
  if (!container || !Array.isArray(points) || points.length === 0) {
    return;
  }

  const W = 820;
  const H = 330;
  const M = { top: 24, right: 28, bottom: 52, left: 72 };
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;

  const xVals = points.map((p) => Number(p.time_hours));
  const yRaw = points.map((p) => Number(p.od600));
  const xMin = Math.min(...xVals);
  const xMax = Math.max(...xVals) > xMin ? Math.max(...xVals) : xMin + 1;

  const validTarget = Number.isFinite(targetOd) && targetOd > 0 ? targetOd : null;
  const allY = validTarget ? [...yRaw, validTarget] : [...yRaw];
  if (Number.isFinite(maximumOd) && maximumOd > 0) allY.push(maximumOd);

  let yMin;
  let yMax;
  let yTicks;
  let yToPx;

  if (logScale) {
    const positives = allY.filter((v) => v > 0);
    const minPos = positives.length ? Math.min(...positives) : 1e-3;
    const maxPos = positives.length ? Math.max(...positives) : 1;
    const logMin = Math.floor(Math.log10(minPos));
    const logMax = Math.ceil(Math.log10(maxPos));
    yMin = 10 ** logMin;
    yMax = 10 ** (logMax === logMin ? logMin + 1 : logMax);
    const span = Math.log10(yMax) - Math.log10(yMin);
    yTicks = [];
    for (let e = Math.log10(yMin); e <= Math.log10(yMax) + 1e-6; e++) {
      yTicks.push(10 ** Math.round(e));
    }
    yToPx = (v) => {
      const clamped = Math.max(v, yMin);
      const frac = (Math.log10(clamped) - Math.log10(yMin)) / span;
      return M.top + plotH - frac * plotH;
    };
  } else {
    const maxVal = Math.max(...allY, 0.1);
    yTicks = niceLinearTicks(0, maxVal * 1.05, 5);
    yMin = yTicks[0];
    yMax = yTicks[yTicks.length - 1];
    const span = yMax - yMin || 1;
    yToPx = (v) => M.top + plotH - ((v - yMin) / span) * plotH;
  }

  const xToPx = (t) => M.left + ((t - xMin) / (xMax - xMin)) * plotW;
  const xTicks = niceLinearTicks(xMin, xMax, 6).filter((t) => t >= xMin - 1e-9 && t <= xMax + 1e-9);
  if (!xTicks.length || xTicks[xTicks.length - 1] < xMax - (xMax - xMin) * 0.05) {
    xTicks.push(Number(xMax.toFixed(2)));
  }

  const coords = points.map((p) => ({
    x: xToPx(p.time_hours),
    y: yToPx(p.od600),
    t: p.time_hours,
    od: p.od600,
    glu: p.glucose_g_l,
  }));

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(2)},${c.y.toFixed(2)}`)
    .join(" ");
  const baselineY = M.top + plotH;
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(2)},${baselineY.toFixed(2)} L${coords[0].x.toFixed(2)},${baselineY.toFixed(2)} Z`;

  const gridSvg = yTicks
    .map((tick) => {
      const py = yToPx(tick);
      return `
        <line x1="${M.left}" y1="${py.toFixed(1)}" x2="${W - M.right}" y2="${py.toFixed(1)}" stroke="#293941" stroke-dasharray="3 4" />
        <text x="${M.left - 10}" y="${(py + 4).toFixed(1)}" text-anchor="end" fill="#B6C4CB" font-size="11.5" font-family="DM Sans, sans-serif">${formatTick(tick)}</text>
      `;
    })
    .join("");

  const xTicksSvg = xTicks
    .map((tick) => {
      const px = xToPx(tick);
      return `
        <line x1="${px.toFixed(1)}" y1="${baselineY}" x2="${px.toFixed(1)}" y2="${baselineY + 5}" stroke="#394E58" />
        <text x="${px.toFixed(1)}" y="${baselineY + 20}" text-anchor="middle" fill="#B6C4CB" font-size="11.5" font-family="DM Sans, sans-serif">${formatTick(tick)}</text>
      `;
    })
    .join("");

  let targetSvg = "";
  if (validTarget !== null && validTarget >= yMin && validTarget <= yMax) {
    const ty = yToPx(validTarget);
    const labelText = `Target: ${formatTick(validTarget)}`;
    targetSvg = `
      <line x1="${M.left}" y1="${ty.toFixed(1)}" x2="${W - M.right}" y2="${ty.toFixed(1)}" stroke="#F0B84C" stroke-width="1.6" stroke-dasharray="6 4" />
      <rect x="${W - M.right - 98}" y="${(ty - 21).toFixed(1)}" width="94" height="18" rx="9" fill="#17232B" stroke="#F0B84C" stroke-opacity="0.7" />
      <text x="${W - M.right - 51}" y="${(ty - 8.5).toFixed(1)}" text-anchor="middle" fill="#F0B84C" font-size="10.5" font-weight="700" font-family="DM Sans, sans-serif">${escapeXml(labelText)}</text>
    `;
  }

  const showDots = coords.length <= 60;
  const dotsSvg = showDots
    ? coords
        .map(
          (c) =>
            `<circle cx="${c.x.toFixed(2)}" cy="${c.y.toFixed(2)}" r="3.4" fill="#10221F" stroke="#39C6A0" stroke-width="1.8" />`,
        )
        .join("")
    : "";

  const gradId = `sl-grad-${Math.random().toString(36).slice(2, 8)}`;

  container.innerHTML = `
    <div class="svg-chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="${escapeXml(odLabel)} growth curve over time">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#39C6A0" stop-opacity="0.34" />
            <stop offset="100%" stop-color="#39C6A0" stop-opacity="0.01" />
          </linearGradient>
        </defs>

        ${gridSvg}
        ${xTicksSvg}

        <!-- Axes -->
        <line x1="${M.left}" y1="${M.top}" x2="${M.left}" y2="${baselineY}" stroke="#394E58" stroke-width="1.2" />
        <line x1="${M.left}" y1="${baselineY}" x2="${W - M.right}" y2="${baselineY}" stroke="#394E58" stroke-width="1.2" />

        <!-- Area & Curve -->
        ${!logScale ? `<path d="${areaPath}" fill="url(#${gradId})" />` : ""}
        <path d="${linePath}" fill="none" stroke="#39C6A0" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" />

        ${targetSvg}
        ${dotsSvg}

        <!-- Hover elements -->
        <line class="chart-crosshair" x1="0" y1="${M.top}" x2="0" y2="${baselineY}" stroke="#39C6A0" stroke-opacity="0.45" stroke-dasharray="3 3" visibility="hidden" />
        <circle class="chart-hover-ring" cx="0" cy="0" r="8" fill="#39C6A0" fill-opacity="0.22" visibility="hidden" />
        <circle class="chart-hover-dot" cx="0" cy="0" r="4.5" fill="#39C6A0" stroke="#090E12" stroke-width="1.8" visibility="hidden" />

        <!-- Axis Labels -->
        <text x="${M.left + plotW / 2}" y="${H - 12}" text-anchor="middle" fill="#F1F6F8" font-size="12.5" font-weight="600" font-family="DM Sans, sans-serif">Time (hours)</text>
        <text transform="rotate(-90)" x="${-(M.top + plotH / 2)}" y="18" text-anchor="middle" fill="#F1F6F8" font-size="12.5" font-weight="600" font-family="DM Sans, sans-serif">${escapeXml(logScale ? `${odLabel} (log scale)` : `Simulated ${odLabel}`)}</text>

        <!-- Invisible hit area -->
        <rect class="chart-hit" x="${M.left}" y="${M.top}" width="${plotW}" height="${plotH}" fill="transparent" />
      </svg>
      <div class="chart-tooltip hidden"></div>
    </div>
  `;

  const svg = container.querySelector("svg");
  const hit = container.querySelector(".chart-hit");
  const crosshair = container.querySelector(".chart-crosshair");
  const ring = container.querySelector(".chart-hover-ring");
  const dot = container.querySelector(".chart-hover-dot");
  const tooltip = container.querySelector(".chart-tooltip");

  function findNearest(clientX) {
    const rect = svg.getBoundingClientRect();
    const svgX = ((clientX - rect.left) / rect.width) * W;
    let best = coords[0];
    let bestDist = Infinity;
    for (const c of coords) {
      const d = Math.abs(c.x - svgX);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return { best, rect };
  }

  function handleMove(clientX) {
    const { best, rect } = findNearest(clientX);
    crosshair.setAttribute("x1", best.x.toFixed(2));
    crosshair.setAttribute("x2", best.x.toFixed(2));
    crosshair.setAttribute("visibility", "visible");
    ring.setAttribute("cx", best.x.toFixed(2));
    ring.setAttribute("cy", best.y.toFixed(2));
    ring.setAttribute("visibility", "visible");
    dot.setAttribute("cx", best.x.toFixed(2));
    dot.setAttribute("cy", best.y.toFixed(2));
    dot.setAttribute("visibility", "visible");

    const pctMax = Number.isFinite(maximumOd) && maximumOd > 0 ? ((best.od / maximumOd) * 100).toFixed(1) : null;
    tooltip.innerHTML = `
      <div class="tt-time">Time: ${best.t.toFixed(2)} h</div>
      <div class="tt-val">${escapeXml(odLabel)}: <strong>${best.od.toFixed(4)}</strong></div>
      ${pctMax ? `<div class="tt-sub">${pctMax}% of carrying capacity</div>` : ""}
    `;
    tooltip.classList.remove("hidden");

    const leftPx = (best.x / W) * rect.width;
    const topPx = (best.y / H) * rect.height;
    const flipLeft = leftPx > rect.width * 0.68;
    tooltip.style.left = `${flipLeft ? Math.max(8, leftPx - 156) : Math.min(rect.width - 150, leftPx + 14)}px`;
    tooltip.style.top = `${Math.max(8, topPx - 36)}px`;
  }

  function handleLeave() {
    crosshair.setAttribute("visibility", "hidden");
    ring.setAttribute("visibility", "hidden");
    dot.setAttribute("visibility", "hidden");
    tooltip.classList.add("hidden");
  }

  hit.addEventListener("pointermove", (e) => handleMove(e.clientX));
  hit.addEventListener("pointerdown", (e) => handleMove(e.clientX));
  hit.addEventListener("pointerleave", handleLeave);
}

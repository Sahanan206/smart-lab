/**
 * Interactive Chart.js helper for microbial growth curves (dark SmartLab theme).
 */

let activeGrowthChart = null;

export function destroyGrowthChart() {
  if (activeGrowthChart) {
    activeGrowthChart.destroy();
    activeGrowthChart = null;
  }
}

export function renderGrowthChart(canvas, points, { logScale = false } = {}) {
  destroyGrowthChart();
  if (!canvas || typeof window.Chart === "undefined") {
    return null;
  }

  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.parentElement?.clientHeight || 300);
  gradient.addColorStop(0, "rgba(57, 198, 160, 0.30)");
  gradient.addColorStop(1, "rgba(57, 198, 160, 0.01)");

  activeGrowthChart = new window.Chart(ctx, {
    type: "line",
    data: {
      labels: points.map((p) => Number(p.time_hours.toFixed(2))),
      datasets: [
        {
          label: "Simulated OD600",
          data: points.map((p) => (logScale ? Math.max(p.od600, 1e-6) : p.od600)),
          borderColor: "#39C6A0",
          backgroundColor: gradient,
          borderWidth: 2.5,
          pointRadius: points.length > 60 ? 0 : 3.5,
          pointHoverRadius: 6,
          pointBackgroundColor: "#1B8F76",
          pointBorderColor: "#39C6A0",
          pointBorderWidth: 1.5,
          fill: !logScale,
          tension: 0.28,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          display: false,
        },
        tooltip: {
          backgroundColor: "#17232B",
          titleColor: "#F1F6F8",
          bodyColor: "#39C6A0",
          borderColor: "#34434A",
          borderWidth: 1,
          padding: 10,
          callbacks: {
            title: (items) => `Time: ${items[0]?.label ?? ""} h`,
            label: (item) => `OD600: ${Number(item.raw).toFixed(4)}`,
          },
        },
      },
      scales: {
        x: {
          title: {
            display: true,
            text: "Time (hours)",
            color: "#F1F6F8",
            font: { family: "DM Sans", size: 13, weight: "600" },
          },
          ticks: { color: "#B6C4CB", maxTicksLimit: 12 },
          grid: { color: "rgba(52, 67, 74, 0.55)" },
          border: { color: "#394E58" },
        },
        y: {
          type: logScale ? "logarithmic" : "linear",
          beginAtZero: !logScale,
          title: {
            display: true,
            text: logScale ? "Simulated OD600 (log scale)" : "Simulated OD600",
            color: "#F1F6F8",
            font: { family: "DM Sans", size: 13, weight: "600" },
          },
          ticks: {
            color: "#B6C4CB",
            callback: (val) => {
              const num = Number(val);
              return Number.isFinite(num) ? (num < 0.01 ? num.toExponential(1) : num.toFixed(2)) : val;
            },
          },
          grid: { color: "rgba(52, 67, 74, 0.55)" },
          border: { color: "#394E58" },
        },
      },
    },
  });

  return activeGrowthChart;
}

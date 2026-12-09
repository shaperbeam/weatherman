/**
 * charts.js - Light Theme Chart.js configuration
 */

let comparisonChartInstance = null;
let tenYearChartInstance = null;
let monthlyClimateChartInstance = null;
let liveForecastChartInstance = null;

// Light theme defaults
Chart.defaults.color = "#475569";
Chart.defaults.font.family = "'Plus Jakarta Sans', sans-serif";
Chart.defaults.plugins.tooltip.backgroundColor = "#0f172a";
Chart.defaults.plugins.tooltip.titleColor = "#ffffff";
Chart.defaults.plugins.tooltip.bodyColor = "#e2e8f0";
Chart.defaults.plugins.tooltip.padding = 10;
Chart.defaults.plugins.tooltip.cornerRadius = 6;

/**
 * Renders or updates the main Actual vs Predicted comparison line chart.
 */
function renderComparisonChart(canvasId, seriesData, selectedVariable = "temp_max") {
  const el = document.getElementById(canvasId);
  if (!el) return;
  const ctx = el.getContext("2d");

  const labels = seriesData.map(d => d.date);
  let actualValues = [];
  let predValues = [];
  let yAxisLabel = "Temperature (°C)";

  if (selectedVariable === "temp_max") {
    actualValues = seriesData.map(d => d.actual_max);
    predValues = seriesData.map(d => d.pred_max);
    yAxisLabel = "Max Temperature (°C)";
  } else if (selectedVariable === "temp_min") {
    actualValues = seriesData.map(d => d.actual_min ?? d.actual_max - 8);
    predValues = seriesData.map(d => d.pred_min ?? d.pred_max - 8);
    yAxisLabel = "Min Temperature (°C)";
  } else if (selectedVariable === "precip") {
    actualValues = seriesData.map(d => d.actual_precip ?? 0);
    predValues = seriesData.map(d => d.pred_precip ?? 0);
    yAxisLabel = "Daily Precipitation (mm)";
  }

  const datasets = [
    {
      label: "Actual Recorded Ground Truth",
      data: actualValues,
      borderColor: "#0284c7",
      backgroundColor: "rgba(2, 132, 199, 0.06)",
      borderWidth: 2,
      pointRadius: seriesData.length > 90 ? 0 : 3,
      pointHoverRadius: 6,
      tension: 0.2,
      fill: true
    },
    {
      label: "AI Model Prediction",
      data: predValues,
      borderColor: "#7c3aed",
      backgroundColor: "transparent",
      borderWidth: 2.2,
      borderDash: [4, 4],
      pointRadius: seriesData.length > 90 ? 0 : 3,
      pointHoverRadius: 6,
      tension: 0.2
    }
  ];

  if (comparisonChartInstance) {
    comparisonChartInstance.destroy();
  }

  comparisonChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels,
      datasets: datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "index",
        intersect: false
      },
      plugins: {
        legend: { display: false }
      },
      scales: {
        x: {
          grid: { color: "rgba(0, 0, 0, 0.04)" },
          ticks: {
            maxTicksLimit: 12,
            font: { size: 11 },
            color: "#64748b"
          }
        },
        y: {
          title: {
            display: true,
            text: yAxisLabel,
            color: "#475569",
            font: { size: 11, weight: "bold" }
          },
          grid: { color: "rgba(0, 0, 0, 0.05)" },
          ticks: {
            color: "#64748b"
          }
        }
      }
    }
  });
}

/**
 * 10-Year Historical Climate Trend Chart (2015-2024)
 */
function renderTenYearTrendChart(canvasId, trendData) {
  const el = document.getElementById(canvasId);
  if (!el) return;
  const ctx = el.getContext("2d");

  if (tenYearChartInstance) {
    tenYearChartInstance.destroy();
  }

  tenYearChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: trendData.years,
      datasets: [
        {
          label: "Annual Avg High (°C)",
          data: trendData.avg_max,
          borderColor: "#e11d48",
          backgroundColor: "rgba(225, 29, 72, 0.08)",
          borderWidth: 2.5,
          tension: 0.3,
          fill: true
        },
        {
          label: "Annual Avg Low (°C)",
          data: trendData.avg_min,
          borderColor: "#2563eb",
          backgroundColor: "transparent",
          borderWidth: 2.5,
          tension: 0.3
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "top",
          labels: { boxWidth: 12, font: { size: 12 } }
        }
      },
      scales: {
        x: { grid: { color: "rgba(0, 0, 0, 0.04)" } },
        y: {
          title: { display: true, text: "Temperature (°C)", font: { size: 11, weight: "bold" } },
          grid: { color: "rgba(0, 0, 0, 0.05)" }
        }
      }
    }
  });
}

/**
 * 12-Month Climate Normals Chart (Jan-Dec)
 */
function renderMonthlyClimateChart(canvasId, monthlyData) {
  const el = document.getElementById(canvasId);
  if (!el) return;
  const ctx = el.getContext("2d");

  if (monthlyClimateChartInstance) {
    monthlyClimateChartInstance.destroy();
  }

  monthlyClimateChartInstance = new Chart(ctx, {
    data: {
      labels: monthlyData.months,
      datasets: [
        {
          type: "bar",
          label: "Monthly Rainfall (mm)",
          data: monthlyData.avg_rain,
          backgroundColor: "rgba(2, 132, 199, 0.25)",
          borderColor: "#0284c7",
          borderWidth: 1,
          borderRadius: 4,
          yAxisID: "yRain"
        },
        {
          type: "line",
          label: "Avg Max Temp (°C)",
          data: monthlyData.avg_max,
          borderColor: "#d97706",
          backgroundColor: "transparent",
          borderWidth: 2.5,
          tension: 0.3,
          yAxisID: "yTemp"
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "top",
          labels: { boxWidth: 12, font: { size: 12 } }
        }
      },
      scales: {
        x: { grid: { display: false } },
        yTemp: {
          type: "linear",
          position: "left",
          title: { display: true, text: "Temperature (°C)", font: { size: 11, weight: "bold" } },
          grid: { color: "rgba(0, 0, 0, 0.05)" }
        },
        yRain: {
          type: "linear",
          position: "right",
          title: { display: true, text: "Precipitation (mm)", font: { size: 11, weight: "bold" } },
          grid: { display: false }
        }
      }
    }
  });
}

/**
 * 7-Day Live Forward AI Forecast Trajectory Chart
 */
function renderLiveForecastChart(canvasId, forecast7d) {
  const el = document.getElementById(canvasId);
  if (!el) return;
  const ctx = el.getContext("2d");

  if (liveForecastChartInstance) {
    liveForecastChartInstance.destroy();
  }

  const labels = forecast7d.map(d => `${d.day_name} (${d.date.slice(5)})`);
  const maxTemps = forecast7d.map(d => d.temp_max);
  const minTemps = forecast7d.map(d => d.temp_min);
  const confHigh = forecast7d.map(d => d.confidence_band[1]);
  const confLow = forecast7d.map(d => d.confidence_band[0]);

  liveForecastChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Predicted High (°C)",
          data: maxTemps,
          borderColor: "#e11d48",
          backgroundColor: "rgba(225, 29, 72, 0.08)",
          borderWidth: 2.5,
          tension: 0.3,
          pointRadius: 4,
          pointHoverRadius: 6,
          fill: true
        },
        {
          label: "Predicted Low (°C)",
          data: minTemps,
          borderColor: "#2563eb",
          backgroundColor: "transparent",
          borderWidth: 2.5,
          tension: 0.3,
          pointRadius: 4,
          pointHoverRadius: 6
        },
        {
          label: "Upper 95% Confidence",
          data: confHigh,
          borderColor: "rgba(225, 29, 72, 0.3)",
          borderDash: [3, 3],
          borderWidth: 1.2,
          pointRadius: 0,
          backgroundColor: "transparent",
          tension: 0.3
        },
        {
          label: "Lower 95% Confidence",
          data: confLow,
          borderColor: "rgba(225, 29, 72, 0.3)",
          borderDash: [3, 3],
          borderWidth: 1.2,
          pointRadius: 0,
          backgroundColor: "transparent",
          tension: 0.3
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "top",
          labels: {
            filter: item => !item.text.includes("Confidence"),
            boxWidth: 12,
            font: { size: 12 }
          }
        },
        tooltip: {
          callbacks: {
            title: items => items[0].label,
            label: item => `${item.dataset.label}: ${item.raw}°C`
          }
        }
      },
      scales: {
        x: { grid: { color: "rgba(0, 0, 0, 0.04)" } },
        y: {
          title: { display: true, text: "Temperature (°C)", font: { size: 11, weight: "bold" } },
          grid: { color: "rgba(0, 0, 0, 0.05)" }
        }
      }
    }
  });
}

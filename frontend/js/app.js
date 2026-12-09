/**
 * app.js - Controller for Clean Light Theme with Compact Live Widget on Main Dashboard
 */

const state = {
  currentCity: "delhi",
  currentModel: "gradient_boosting",
  currentVariable: "temp_max",
  currentSeason: "all",
  liveData: null,
  backtestData: null,
  datasetAnalytics: null,
  citiesMetadata: null,
  weatherMap: null,
  stationMarkers: {},
  tableOffset: 0,
  tableLimit: 20,
  tableTotal: 0
};

// Page Switcher Elements
const pageButtons = document.querySelectorAll(".page-btn");
const pageViews = document.querySelectorAll(".page-view");
const citySelect = document.getElementById("citySelect");

// Live Widget Elements on Main Dashboard
const widgetIcon = document.getElementById("widgetIcon");
const widgetTemp = document.getElementById("widgetTemp");
const widgetCity = document.getElementById("widgetCity");
const widgetCond = document.getElementById("widgetCond");
const widgetHumidity = document.getElementById("widgetHumidity");
const widgetWind = document.getElementById("widgetWind");
const widgetPrecip = document.getElementById("widgetPrecip");
const widgetAiHigh = document.getElementById("widgetAiHigh");
const widgetAiLow = document.getElementById("widgetAiLow");
const widgetAiBadge = document.getElementById("widgetAiBadge");
const widgetAiRain = document.getElementById("widgetAiRain");
const widgetAiWind = document.getElementById("widgetAiWind");
const widgetAiConf = document.getElementById("widgetAiConf");
const widgetMiniStrip = document.getElementById("widgetMiniStrip");
const btnRefreshLive = document.getElementById("btnRefreshLive");

// Integrated Date Selection in Live Widget
const liveDateInput = document.getElementById("liveDateInput");
const btnPredictDate = document.getElementById("btnPredictDate");
const presetChips = document.querySelectorAll(".preset-chip");
const widgetPredDateBadge = document.getElementById("widgetPredDateBadge");
const widgetGtAudit = document.getElementById("widgetGtAudit");
const widgetAuditGrade = document.getElementById("widgetAuditGrade");
const widgetAuditActual = document.getElementById("widgetAuditActual");
const widgetAuditPred = document.getElementById("widgetAuditPred");
const widgetAuditDelta = document.getElementById("widgetAuditDelta");
const widgetFutureBadge = document.getElementById("widgetFutureBadge");

// Main Dashboard KPI Elements
const valR2 = document.getElementById("valR2");
const baseR2 = document.getElementById("baseR2");
const valMAE = document.getElementById("valMAE");
const tagMAE = document.getElementById("tagMAE");
const valTol = document.getElementById("valTol");
const valTol3 = document.getElementById("valTol3");

const variableButtons = document.querySelectorAll("#variableFilter .pill");
const seasonButtons = document.querySelectorAll("#seasonFilter .pill");
const mapCityMeta = document.getElementById("mapCityMeta");
const btnMapWorld = document.getElementById("btnMapWorld");

// Page 2 Elements (Dataset Explorer)
const dsTotalDays = document.getElementById("dsTotalDays");
const dsDateRange = document.getElementById("dsDateRange");
const dsExtremes = document.getElementById("dsExtremes");
const dsAnnualRain = document.getElementById("dsAnnualRain");
const dataTableBody = document.getElementById("dataTableBody");
const btnDownloadCsv = document.getElementById("btnDownloadCsv");
const btnPrevPage = document.getElementById("btnPrevPage");
const btnNextPage = document.getElementById("btnNextPage");
const pageInfo = document.getElementById("pageInfo");

document.addEventListener("DOMContentLoaded", async () => {
  setupNavigation();
  setupEventListeners();
  await initWeatherMap();
  await loadMainDashboard();
});

/**
 * Multi-Page Switcher Logic
 */
function setupNavigation() {
  pageButtons.forEach(btn => {
    btn.addEventListener("click", async () => {
      pageButtons.forEach(b => b.classList.remove("active"));
      pageViews.forEach(v => v.classList.remove("active"));

      btn.classList.add("active");
      const targetId = btn.dataset.page;
      const targetView = document.getElementById(targetId);
      if (targetView) {
        targetView.classList.add("active");

        if (targetId === "view-main") {
          await loadMainDashboard();
          if (state.weatherMap) {
            setTimeout(() => state.weatherMap.invalidateSize(), 100);
          }
        } else if (targetId === "view-dataset") {
          await loadDatasetView();
        } else if (targetId === "view-marine") {
          await initMarineView();
        }
      }
    });
  });
}

function setupEventListeners() {
  // City dropdown switch (if present)
  citySelect?.addEventListener("change", async (e) => {
    state.currentCity = e.target.value;
    state.tableOffset = 0;

    const activePage = document.querySelector(".page-btn.active")?.dataset.page;
    if (activePage === "view-main") {
      await loadMainDashboard();
    } else if (activePage === "view-dataset") {
      await loadDatasetView();
    }
  });

  // Chart variable switch
  variableButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      variableButtons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.currentVariable = btn.dataset.var;
      updateComparisonChart();
    });
  });

  // Chart season switch
  seasonButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      seasonButtons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.currentSeason = btn.dataset.season;
      updateComparisonChart();
    });
  });

  // Refresh live data button
  btnRefreshLive?.addEventListener("click", async () => {
    btnRefreshLive.disabled = true;
    btnRefreshLive.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Refreshing...`;
    await loadMainDashboard();
    btnRefreshLive.disabled = false;
    btnRefreshLive.innerHTML = `<i class="fa-solid fa-rotate"></i> Refresh Live`;
  });

  // Reset map to India view
  btnMapWorld?.addEventListener("click", () => {
    if (state.windyMap) {
      state.windyMap.resetIndiaView();
    } else if (state.weatherMap) {
      state.weatherMap.flyTo([20.5, 79.0], 5, { duration: 0.8 });
    }
  });

  // Windy map layer mode pills
  document.querySelectorAll("[data-windy-mode]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-windy-mode]").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      if (state.windyMap) {
        state.windyMap.setMode(btn.dataset.windyMode);
      }
    });
  });

  // Live Date Picker: Input change event
  liveDateInput?.addEventListener("change", async (e) => {
    if (e.target.value) {
      presetChips.forEach(c => c.classList.remove("active"));
      await predictForDate(e.target.value);
    }
  });

  // Live Date Picker: Predict Button click
  btnPredictDate?.addEventListener("click", async () => {
    if (liveDateInput && liveDateInput.value) {
      await predictForDate(liveDateInput.value);
    }
  });

  // Quick Preset Date Chips in Live Widget
  presetChips.forEach(chip => {
    chip.addEventListener("click", async () => {
      presetChips.forEach(c => c.classList.remove("active"));
      chip.classList.add("active");

      const preset = chip.dataset.preset;
      let targetDateStr = "";
      const now = new Date();

      if (preset === "today") {
        targetDateStr = now.toISOString().split("T")[0];
      } else if (preset === "tomorrow") {
        const tmr = new Date();
        tmr.setDate(tmr.getDate() + 1);
        targetDateStr = tmr.toISOString().split("T")[0];
      } else if (preset === "next-week") {
        const nw = new Date();
        nw.setDate(nw.getDate() + 7);
        targetDateStr = nw.toISOString().split("T")[0];
      } else {
        targetDateStr = preset;
      }

      if (liveDateInput) liveDateInput.value = targetDateStr;
      await predictForDate(targetDateStr);
    });
  });

  // Pagination buttons for dataset table
  btnPrevPage?.addEventListener("click", async () => {
    if (state.tableOffset > 0) {
      state.tableOffset = Math.max(0, state.tableOffset - state.tableLimit);
      await loadTableRecords();
    }
  });

  btnNextPage?.addEventListener("click", async () => {
    if (state.tableOffset + state.tableLimit < state.tableTotal) {
      state.tableOffset += state.tableLimit;
      await loadTableRecords();
    }
  });
}

/**
 * Loads Main Dashboard: Compact Live Widget + KPIs + Comparison Chart + Simulator
 */
async function loadMainDashboard() {
  try {
    // 1. Fetch live telemetry for the compact widget
    const livePromise = API.getLiveForecast(state.currentCity).catch(err => {
      console.warn("Live forecast load warning:", err);
      return null;
    });

    // 2. Fetch backtest data for accuracy KPIs & chart
    const backtestPromise = API.getBacktestResults(state.currentCity, state.currentModel);

    const [liveData, backtestData] = await Promise.all([livePromise, backtestPromise]);
    state.liveData = liveData;
    state.backtestData = backtestData;

    // Populate Featured Live Prediction Widget
    if (liveData) {
      const curr = liveData.current;
      if (widgetTemp) widgetTemp.textContent = `${curr.temperature_c}°C`;
      if (widgetCity) widgetCity.textContent = liveData.city_name;
      if (widgetCond) widgetCond.textContent = `${curr.condition} • Feels like ${curr.feels_like_c}°C`;
      if (widgetHumidity) widgetHumidity.textContent = `${curr.humidity_pct}%`;
      if (widgetWind) widgetWind.textContent = `${curr.wind_speed_kmh} km/h`;
      if (widgetPrecip) widgetPrecip.textContent = `${curr.precipitation_mm} mm`;

      if (widgetIcon) {
        widgetIcon.innerHTML = `<i class="fa-solid fa-${curr.icon}"></i>`;
        if (curr.condition.includes("Rain")) {
          widgetIcon.style.background = "#e0f2fe";
          widgetIcon.style.color = "#0284c7";
        } else {
          widgetIcon.style.background = "#fef3c7";
          widgetIcon.style.color = "#d97706";
        }
      }

      // Populate Column 2: Tomorrow's AI Model Prediction
      if (liveData.forecast_7d && liveData.forecast_7d.length > 0) {
        const tmr = liveData.forecast_7d[0];
        if (widgetAiHigh) widgetAiHigh.textContent = `${tmr.temp_max}°C`;
        if (widgetAiLow) widgetAiLow.textContent = `Low: ${tmr.temp_min}°C`;
        if (widgetAiBadge) widgetAiBadge.innerHTML = `<i class="fa-solid fa-${tmr.icon} text-amber"></i> ${tmr.condition}`;
        if (widgetAiRain) widgetAiRain.textContent = `${tmr.rain_prob_pct}%`;
        if (widgetAiConf) widgetAiConf.textContent = `[${tmr.confidence_band[0]}°C – ${tmr.confidence_band[1]}°C]`;
      }

      // Populate Column 3: Mini 5-Day Strip inside the widget
      if (widgetMiniStrip && liveData.forecast_7d) {
        widgetMiniStrip.innerHTML = liveData.forecast_7d.slice(0, 5).map(day => `
          <div class="mini-day-pill">
            <span class="mini-day-name">${day.day_name}</span>
            <div class="mini-day-icon">
              <i class="fa-solid fa-${day.icon}"></i>
            </div>
            <span class="mini-day-temp">${day.temp_max}°</span>
            <span class="mini-day-rain">${day.rain_prob_pct}%</span>
          </div>
        `).join("");
      }
    }

    // Initialize Date in Live Widget if not set
    if (liveDateInput && !liveDateInput.value) {
      const tmr = new Date();
      tmr.setDate(tmr.getDate() + 1);
      liveDateInput.value = tmr.toISOString().split("T")[0];
    }

    // Update KPIs, Chart & Map Focus
    updateMetrics(backtestData);
    updateComparisonChart();
    updateMapFocus(state.currentCity);

    // Run AI prediction for the chosen date in the Live Widget
    if (liveDateInput && liveDateInput.value) {
      await predictForDate(liveDateInput.value);
    }

  } catch (err) {
    console.error("Main dashboard load error:", err);
  }
}

/**
 * Loads Page 2: Dataset Explorer & Graphs
 */
async function loadDatasetView() {
  // Always load Simple AI Prediction & Fisherman Sea sections independently
  initSimpleDatasetPredictor();
  loadDatasetFishermanSection();
  try {
    const [analytics, backtestData] = await Promise.all([
      API.getDatasetAnalytics(state.currentCity),
      state.backtestData && state.backtestData.city === state.currentCity
        ? Promise.resolve(state.backtestData)
        : API.getBacktestResults(state.currentCity, state.currentModel)
    ]);
    state.datasetAnalytics = analytics;
    state.backtestData = backtestData;

    updateMetrics(backtestData);
    updateComparisonChart();

    const s = analytics.summary;
    if (dsTotalDays) dsTotalDays.textContent = s.total_days.toLocaleString();
    if (dsDateRange) dsDateRange.textContent = s.date_range;
    if (dsExtremes) dsExtremes.textContent = `${s.record_high}°C / ${s.record_low}°C`;
    if (dsAnnualRain) dsAnnualRain.textContent = `${Math.round(s.total_precipitation / s.total_years)} mm / yr`;

    if (btnDownloadCsv) {
      btnDownloadCsv.href = `/api/download-dataset-csv?city=${state.currentCity}`;
    }

    renderTenYearTrendChart("tenYearChart", analytics.yearly_trend);
    renderMonthlyClimateChart("monthlyClimateChart", analytics.monthly_climate);

    await loadTableRecords();
  } catch (err) {
    console.error("Dataset load error:", err);
  }
}

let dsVessel = "small_boat";
let dsMarineBound = false;
let dsAiBound = false;

async function initSimpleDatasetPredictor() {
  const dateInput = document.getElementById("dsAiDateInput");
  const citySel = document.getElementById("dsAiCitySelect");
  const btn = document.getElementById("btnDsAiPredict");

  if (dateInput && !dateInput.value) {
    // Default to a 2024 date so Predicted vs Actual comparison is immediately visible
    dateInput.value = "2024-07-14";
  }

  if (!dsAiBound) {
    dsAiBound = true;
    btn?.addEventListener("click", () => runSimpleDatasetPrediction());
    document.getElementById("btnDsAi2024")?.addEventListener("click", () => {
      if (dateInput) dateInput.value = "2024-07-14";
      runSimpleDatasetPrediction();
    });
    citySel?.addEventListener("change", async () => {
      state.currentCity = citySel.value;
      state.tableOffset = 0;
      await loadDatasetView();
    });
  }

  await runSimpleDatasetPrediction();
}

async function runSimpleDatasetPrediction() {
  const dateInput = document.getElementById("dsAiDateInput");
  const citySel = document.getElementById("dsAiCitySelect");
  const condEl = document.getElementById("dsAiCond");
  const tempEl = document.getElementById("dsAiTemp");
  const rainEl = document.getElementById("dsAiRain");
  const windEl = document.getElementById("dsAiWind");
  const predMaxEl = document.getElementById("dsAiPredMax");
  const actMaxEl = document.getElementById("dsAiActMax");
  const deltaEl = document.getElementById("dsAiDelta");
  const statusEl = document.getElementById("dsAiCompareStatus");

  const city = citySel ? citySel.value : state.currentCity;
  const targetDate = dateInput ? dateInput.value : null;
  if (!targetDate) return;

  try {
    const res = await API.predict({ city, targetDate, modelType: state.currentModel });
    const p = res.predictions;
    if (condEl) condEl.textContent = p.weather_condition;
    if (tempEl) tempEl.textContent = `${p.temperature_max_c.toFixed(1)}° / ${p.temperature_min_c.toFixed(1)}°C`;
    if (rainEl) rainEl.textContent = `${p.precipitation_sum_mm.toFixed(1)} mm`;
    if (windEl) windEl.textContent = `${p.wind_speed_max_kmh.toFixed(1)} km/h`;
    if (predMaxEl) predMaxEl.textContent = `${p.temperature_max_c.toFixed(1)}°C`;

    if (res.is_historical && res.actual_ground_truth) {
      const actMax = res.actual_ground_truth.temperature_2m_max;
      const diff = p.temperature_max_c - actMax;
      const absDiff = Math.abs(diff);
      const grade = absDiff <= 1.0 ? "Excellent" : (absDiff <= 2.5 ? "Close Match" : "Moderate Diff");
      if (actMaxEl) actMaxEl.textContent = `${actMax.toFixed(1)}°C`;
      if (deltaEl) deltaEl.textContent = `${diff >= 0 ? "+" : ""}${diff.toFixed(1)}°C (${grade})`;
      if (statusEl) statusEl.textContent = `Verified against ${targetDate} Real Weather`;
    } else {
      if (actMaxEl) actMaxEl.textContent = "Future Date";
      if (deltaEl) deltaEl.textContent = "No actual data yet";
      if (statusEl) statusEl.textContent = "Pick a 2015–2024 date (or Jul 14, 2024) to compare";
    }
  } catch (err) {
    console.warn("Simple AI prediction warning:", err);
  }
}

async function loadDatasetFishermanSection() {
  if (!dsMarineBound) {
    dsMarineBound = true;
    document.querySelectorAll("[data-ds-vessel]").forEach(btn => {
      btn.addEventListener("click", async () => {
        document.querySelectorAll("[data-ds-vessel]").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        dsVessel = btn.dataset.dsVessel;
        await loadDatasetFishermanSection();
      });
    });
    const portSel = document.getElementById("dsPortSelect");
    if (portSel) {
      portSel.addEventListener("change", () => loadDatasetHarborOutlook());
    }
  }

  const tbody = document.getElementById("dsFishermanTableBody");
  if (tbody) {
    try {
      const res = await fetch(`/api/best-fishing-zones?vessel=${encodeURIComponent(dsVessel)}`);
      const data = await res.json();
      const zones = data.zones || [];
      tbody.innerHTML = zones.map((z, idx) => {
        const isTop = idx === 0 && z.safety_level === "GO";
        const aiText = z.ai_prediction
          ? `${z.ai_prediction.temp_max_c}°C • ${z.ai_prediction.wind_kmh} km/h (${z.ai_prediction.safety_level})`
          : "N/A";
        return `
          <tr>
            <td><strong>${isTop ? "🐟 " : ""}${z.name}</strong></td>
            <td><span class="fz-pill ${z.safety_color}">${z.safety_level}</span></td>
            <td>${z.wave_height_m ?? "--"} m</td>
            <td>${z.sea_surface_temp_c ?? "--"}°C</td>
            <td>Δ${z.sst_break_c ?? 0}°C</td>
            <td><strong>${z.fish_score}/100</strong></td>
            <td>${aiText}</td>
          </tr>
        `;
      }).join("");
    } catch (err) {
      console.warn("Dataset fisherman table load warning:", err);
    }
  }

  await loadDatasetHarborOutlook();
}

async function loadDatasetHarborOutlook() {
  const portSel = document.getElementById("dsPortSelect");
  const grid = document.getElementById("dsMarineOutlookGrid");
  if (!grid) return;
  const port = portSel ? portSel.value : "mangaluru";
  try {
    const data = await API.getMarineForecast({ port, vessel: dsVessel });
    grid.innerHTML = (data.outlook_5d || []).map(day => `
      <div class="marine-day-card">
        <div class="marine-day-top">
          <span>${day.day}</span>
          <span class="marine-day-pill ${day.safety_color}">${day.safety_level}</span>
        </div>
        <div class="marine-day-metrics">
          Waves: <strong>${day.wave_max_m !== null ? day.wave_max_m + " m" : "N/A"}</strong><br/>
          Wind: <strong>${day.wind_max_kmh} km/h</strong> (Gusts ${day.gust_max_kmh})<br/>
          Rain: <strong>${day.rain_mm} mm</strong>
        </div>
      </div>
    `).join("");
  } catch (err) {
    console.warn("Dataset harbor outlook warning:", err);
  }
}

/**
 * Loads paginated table rows for Dataset view
 */
async function loadTableRecords() {
  if (!dataTableBody) return;
  try {
    const res = await API.getHistoricalData(state.currentCity, state.tableLimit, state.tableOffset);
    state.tableTotal = res.total_records;

    dataTableBody.innerHTML = res.records.map(r => `
      <tr>
        <td><strong>${r.date}</strong></td>
        <td>${r.temperature_2m_max != null ? r.temperature_2m_max.toFixed(1) + '°C' : '-'}</td>
        <td>${r.temperature_2m_min != null ? r.temperature_2m_min.toFixed(1) + '°C' : '-'}</td>
        <td>${r.temperature_2m_mean != null ? r.temperature_2m_mean.toFixed(1) + '°C' : '-'}</td>
        <td>${r.precipitation_sum != null ? r.precipitation_sum.toFixed(1) + ' mm' : '-'}</td>
        <td>${r.wind_speed_10m_max != null ? r.wind_speed_10m_max.toFixed(1) + ' km/h' : '-'}</td>
      </tr>
    `).join("");

    const start = state.tableOffset + 1;
    const end = Math.min(state.tableOffset + state.tableLimit, state.tableTotal);
    pageInfo.textContent = `Showing records ${start}–${end} of ${state.tableTotal.toLocaleString()}`;

    btnPrevPage.disabled = state.tableOffset === 0;
    btnNextPage.disabled = end >= state.tableTotal;
  } catch (err) {
    console.error("Table records error:", err);
  }
}

/**
 * Updates 3 main KPI metric cards
 */
function updateMetrics(data) {
  const m = data.metrics_temp_max;
  const base = data.baseline_comparison;

  valR2.textContent = m.r2_score.toFixed(3);
  baseR2.textContent = `vs ${base.r2_score.toFixed(3)} Persistence Baseline`;

  valMAE.textContent = `${m.mae}°C`;
  const improvement = Math.round(((base.mae - m.mae) / base.mae) * 100);
  tagMAE.textContent = `-${improvement}% Error vs Baseline`;

  valTol.textContent = `${m.accuracy_within_2c}%`;
  valTol3.textContent = `${m.accuracy_within_3c}%`;
}

/**
 * Filters main timeline comparison chart
 */
function updateComparisonChart() {
  if (!state.backtestData || !state.backtestData.timeseries_preview) return;

  let series = state.backtestData.timeseries_preview;

  if (state.currentSeason === "q1") {
    series = series.filter(d => d.date >= "2024-01-01" && d.date <= "2024-03-31");
  } else if (state.currentSeason === "q2") {
    series = series.filter(d => d.date >= "2024-04-01" && d.date <= "2024-06-30");
  } else if (state.currentSeason === "q3") {
    series = series.filter(d => d.date >= "2024-07-01" && d.date <= "2024-09-30");
  } else if (state.currentSeason === "q4") {
    series = series.filter(d => d.date >= "2024-10-01" && d.date <= "2024-12-31");
  }

  renderComparisonChart("comparisonChart", series, state.currentVariable);
}

/**
 * Predicts weather for any user-inputted date directly inside the Live Prediction widget
 */
async function predictForDate(targetDateStr) {
  if (!targetDateStr) return;

  if (btnPredictDate) {
    btnPredictDate.disabled = true;
    btnPredictDate.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }

  try {
    const res = await API.predict({
      city: state.currentCity,
      leadDays: 1,
      targetDate: targetDateStr,
      modelType: state.currentModel
    });

    const pred = res.predictions;
    if (widgetAiHigh) widgetAiHigh.textContent = `${pred.temperature_max_c}°C`;
    if (widgetAiLow) widgetAiLow.textContent = `Low: ${pred.temperature_min_c}°C`;
    if (widgetAiBadge) {
      widgetAiBadge.innerHTML = `<i class="fa-solid fa-${pred.icon} text-amber"></i> ${pred.weather_condition}`;
    }
    if (widgetAiRain) widgetAiRain.textContent = `${pred.precipitation_sum_mm} mm`;
    if (widgetAiWind) widgetAiWind.textContent = `${pred.wind_speed_max_kmh} km/h`;
    if (widgetAiConf) {
      widgetAiConf.textContent = `[${pred.confidence_interval_95[0]}°C – ${pred.confidence_interval_95[1]}°C]`;
    }

    if (widgetPredDateBadge) {
      // Short friendly date badge
      const dt = new Date(targetDateStr + "T00:00:00");
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const dayName = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dt.getDay()];
      widgetPredDateBadge.textContent = `${dayName}, ${monthNames[dt.getMonth()]} ${dt.getDate()}`;
      widgetPredDateBadge.title = res.formatted_date || targetDateStr;
    }

    // Historical Ground Truth Comparison
    if (res.is_historical && res.actual_ground_truth && res.comparison && widgetGtAudit) {
      widgetGtAudit.style.display = "flex";
      const act = res.actual_ground_truth;
      const comp = res.comparison;

      if (widgetAuditActual) widgetAuditActual.textContent = `${act.temperature_2m_max}°C`;
      if (widgetAuditPred) widgetAuditPred.textContent = `${pred.temperature_max_c}°C`;

      const deltaSign = comp.error_temp_max > 0 ? "+" : "";
      if (widgetAuditDelta) {
        widgetAuditDelta.textContent = `${deltaSign}${comp.error_temp_max}°C`;
        if (Math.abs(comp.error_temp_max) <= 1.5) {
          widgetAuditDelta.className = "text-emerald";
        } else {
          widgetAuditDelta.className = "text-amber";
        }
      }

      if (widgetAuditGrade) {
        widgetAuditGrade.textContent = `Audit: ${comp.accuracy_grade}`;
      }

      if (widgetFutureBadge) widgetFutureBadge.style.display = "none";
    } else {
      if (widgetGtAudit) widgetGtAudit.style.display = "none";
      if (widgetFutureBadge) {
        widgetFutureBadge.style.display = "flex";
        widgetFutureBadge.innerHTML = `<i class="fa-solid fa-microchip text-purple"></i> Multi-target Gradient Boosting Projection`;
      }
    }

  } catch (err) {
    console.error("Live widget date prediction error:", err);
  } finally {
    if (btnPredictDate) {
      btnPredictDate.disabled = false;
      btnPredictDate.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles"></i> Predict`;
    }
  }
}

/**
 * Initializes the interactive Leaflet weather stations map
 */
async function initWeatherMap() {
  const mapEl = document.getElementById("weatherMap");
  if (!mapEl || typeof L === "undefined" || typeof WindyIndiaMap === "undefined") return;

  try {
    state.citiesMetadata = await API.getCities();

    const windy = new WindyIndiaMap("weatherMap", {
      onLocationSelect: (loc) => {
        if (widgetCity) widgetCity.textContent = loc.name;
        if (widgetTemp && loc.temp !== undefined) widgetTemp.textContent = `${Number(loc.temp).toFixed(1)}°C`;
        if (widgetHumidity && loc.humidity !== undefined) widgetHumidity.textContent = `${loc.humidity}%`;
        if (widgetWind && loc.windSpeed !== undefined) widgetWind.textContent = `${Number(loc.windSpeed).toFixed(1)} km/h`;
        if (widgetPrecip && loc.rain !== undefined) widgetPrecip.textContent = `${loc.rain} mm`;
        if (mapCityMeta) mapCityMeta.textContent = `${loc.name} • ${loc.lat.toFixed(2)}°N, ${loc.lon.toFixed(2)}°E`;
      }
    });

    await windy.init();
    state.windyMap = windy;
    state.weatherMap = windy.map;
  } catch (err) {
    console.warn("Windy map init warning:", err);
  }
}

/**
 * Updates active metadata pill and map center when dropdown city changes
 */
function updateMapFocus(cityKey) {
  if (!state.citiesMetadata || !state.weatherMap) return;
  const info = state.citiesMetadata[cityKey];
  if (!info) return;

  if (mapCityMeta) {
    mapCityMeta.textContent = `${info.latitude.toFixed(2)}°, ${info.longitude.toFixed(2)}° • ${info.climate}`;
  }

  if (cityKey === "delhi") {
    state.weatherMap.flyTo([20.5, 79.0], 5, { duration: 0.7 });
  } else {
    state.weatherMap.flyTo([info.latitude, info.longitude], 5, { duration: 0.7 });
  }
}

// ==========================================================================
// Fisherman & Sea Safety Mode (Marine + Satellite SST)
// ==========================================================================
const marineState = {
  port: "mangaluru",
  customLat: null,
  customLon: null,
  map: null,
  activeMarker: null,
  satLayer: null,
  initialized: false,
};

async function initMarineView() {
  if (!marineState.initialized) {
    marineState.initialized = true;
    setupMarineControls();
    await initMarineMap();
  }
  if (marineState.map) {
    setTimeout(() => marineState.map.invalidateSize(), 120);
  }
  await loadMarineForecast();
}

function setupMarineControls() {
  const portSelect = document.getElementById("marinePortSelect");
  const btnRefresh = document.getElementById("btnMarineRefresh");
  const layerBtns = document.querySelectorAll("[data-sat-layer]");

  if (portSelect) {
    portSelect.addEventListener("change", async (e) => {
      marineState.port = e.target.value;
      marineState.customLat = null;
      marineState.customLon = null;
      await loadMarineForecast();
    });
  }

  if (btnRefresh) {
    btnRefresh.addEventListener("click", async () => {
      await loadMarineForecast();
    });
  }

  layerBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      layerBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      setMarineSatelliteLayer(btn.dataset.satLayer);
    });
  });
}

async function initMarineMap() {
  const container = document.getElementById("marineMapContainer");
  if (!container || typeof L === "undefined") return;

  marineState.map = L.map("marineMapContainer", {
    center: [12.87, 74.65],
    zoom: 6,
    minZoom: 3,
  });

  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 18,
  }).addTo(marineState.map);

  // Add clickable coastal fishing ports
  try {
    const res = await API.getMarinePorts();
    const ports = res.ports || {};
    Object.entries(ports).forEach(([key, p]) => {
      const m = L.circleMarker([p.sea_lat, p.sea_lon], {
        radius: 8,
        color: "#0284c7",
        fillColor: "#38bdf8",
        fillOpacity: 0.85,
        weight: 2,
      }).addTo(marineState.map);

      m.bindTooltip(`⚓ ${p.name}`, { direction: "top" });
      m.on("click", async (ev) => {
        L.DomEvent.stopPropagation(ev);
        marineState.port = key;
        marineState.customLat = null;
        marineState.customLon = null;
        const portSelect = document.getElementById("marinePortSelect");
        if (portSelect) portSelect.value = key;
        await loadMarineForecast();
      });
    });
  } catch (err) {
    console.warn("Marine ports load warning:", err);
  }

  // Click anywhere in the sea to inspect live wave + satellite SST
  marineState.map.on("click", async (e) => {
    marineState.customLat = e.latlng.lat;
    marineState.customLon = e.latlng.lng;
    await loadMarineForecast();
  });
}

function setMarineSatelliteLayer(layerKey) {
  if (!marineState.map) return;
  if (marineState.satLayer) {
    marineState.map.removeLayer(marineState.satLayer);
    marineState.satLayer = null;
  }

  if (layerKey === "clouds") {
    marineState.satLayer = L.tileLayer(
      `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/default/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
      { opacity: 0.72, maxNativeZoom: 9, maxZoom: 18, attribution: "NASA GIBS MODIS" }
    ).addTo(marineState.map);
  } else if (layerKey === "sst") {
    marineState.satLayer = L.tileLayer(
      `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GHRSST_L4_MUR_Sea_Surface_Temperature/default/default/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`,
      { opacity: 0.75, maxNativeZoom: 7, maxZoom: 18, attribution: "NASA GIBS GHRSST" }
    ).addTo(marineState.map);
  } else if (layerKey === "seamark") {
    marineState.satLayer = L.tileLayer(
      "https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png",
      { opacity: 0.9, maxZoom: 18, attribution: "&copy; OpenSeaMap" }
    ).addTo(marineState.map);
  }
}

async function loadMarineForecast() {
  try {
    const data = await API.getMarineForecast({
      port: marineState.port,
      lat: marineState.customLat,
      lon: marineState.customLon,
    });

    // Update safety banner
    const banner = document.getElementById("marineSafetyBanner");
    const dot = document.getElementById("marineSafetyDot");
    const headline = document.getElementById("marineSafetyHeadline");
    const coords = document.getElementById("marineCoordsLabel");
    const smallBoat = document.getElementById("marineSmallBoat");
    const trawler = document.getElementById("marineTrawler");
    const bestWin = document.getElementById("marineBestWindow");

    if (banner) {
      banner.classList.remove("safe", "caution", "danger");
      const lvl = data.safety.level.toLowerCase();
      banner.classList.add(lvl === "danger" ? "danger" : (lvl === "caution" ? "caution" : "safe"));
    }
    if (dot) dot.textContent = data.safety.level;
    if (headline) headline.textContent = `${data.location_name} — ${data.safety.headline}`;
    if (coords) coords.textContent = `${data.latitude.toFixed(2)}°, ${data.longitude.toFixed(2)}°`;
    if (smallBoat) smallBoat.textContent = data.safety.small_boat_advice;
    if (trawler) trawler.textContent = data.safety.trawler_advice;
    if (bestWin) bestWin.textContent = data.best_window_24h;

    // Update KPIs
    const c = data.current;
    document.getElementById("marineWaveVal").textContent = c.wave_height_m !== null ? `${c.wave_height_m.toFixed(2)} m` : "Land";
    document.getElementById("marineWaveSub").textContent = c.swell_height_m !== null
      ? `Swell: ${c.swell_height_m.toFixed(2)} m • Period: ${c.wave_period_s} s (${c.wave_direction})`
      : "Click offshore in the sea for wave height";

    document.getElementById("marineWindVal").textContent = `${c.wind_speed_kmh.toFixed(1)} km/h`;
    document.getElementById("marineWindSub").textContent = `Gusts: ${c.wind_gusts_kmh.toFixed(1)} km/h • Dir: ${c.wind_direction}`;

    document.getElementById("marineSstVal").textContent = c.sea_surface_temp_c !== null ? `${c.sea_surface_temp_c.toFixed(1)} °C` : "N/A";
    document.getElementById("marineFishBadge").textContent = data.fish_zone.label;

    document.getElementById("marineCurrentVal").textContent = c.ocean_current_ms !== null ? `${c.ocean_current_ms.toFixed(2)} m/s` : "N/A";
    document.getElementById("marineRainSub").textContent = `Rain: ${c.rain_mm.toFixed(1)} mm • Air: ${c.air_temp_c}°C`;

    // Fish Zone card
    document.getElementById("marineFishScoreBadge").textContent = `Catch Score: ${data.fish_zone.score}/100`;
    document.getElementById("marineFishDetail").textContent = data.fish_zone.detail;

    // Update active marker on sea map
    if (marineState.map) {
      if (marineState.activeMarker) marineState.map.removeLayer(marineState.activeMarker);
      marineState.activeMarker = L.marker([data.latitude, data.longitude]).addTo(marineState.map)
        .bindPopup(`<strong>${data.location_name}</strong><br/>Safety: ${data.safety.level}<br/>Waves: ${c.wave_height_m ?? "N/A"} m<br/>SST: ${c.sea_surface_temp_c ?? "N/A"} °C`)
        .openPopup();
      marineState.map.flyTo([data.latitude, data.longitude], 7, { duration: 0.6 });
    }

    // Render 5-day outlook
    const grid = document.getElementById("marineOutlookGrid");
    if (grid) {
      grid.innerHTML = data.outlook_5d.map(day => `
        <div class="marine-day-card">
          <div class="marine-day-top">
            <span>${day.day}</span>
            <span class="marine-day-pill ${day.safety_color}">${day.safety_level}</span>
          </div>
          <div class="marine-day-metrics">
            Waves: <strong>${day.wave_max_m !== null ? day.wave_max_m + " m" : "N/A"}</strong><br/>
            Wind: <strong>${day.wind_max_kmh} km/h</strong> (Gusts ${day.gust_max_kmh})<br/>
            Rain: <strong>${day.rain_mm} mm</strong>
          </div>
        </div>
      `).join("");
    }
  } catch (err) {
    console.error("Failed to load marine forecast:", err);
  }
}

/**
 * api.js - REST API Client for Atmospheric AI Backend
 */

const API = {
  baseUrl: window.location.origin,

  async getStatus() {
    const res = await fetch(`${this.baseUrl}/api/status`);
    if (!res.ok) throw new Error("Failed to fetch system status");
    return res.json();
  },

  async getCities() {
    const res = await fetch(`${this.baseUrl}/api/cities`);
    if (!res.ok) throw new Error("Failed to fetch cities list");
    return res.json();
  },

  async getBacktestResults(city = "london", modelType = "gradient_boosting") {
    const url = `${this.baseUrl}/api/backtest-results?city=${encodeURIComponent(city)}&model_type=${encodeURIComponent(modelType)}`;
    const res = await fetch(url);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Network error" }));
      throw new Error(err.detail || "Failed to load backtest results");
    }
    return res.json();
  },

  async getLiveForecast(city = "london") {
    const res = await fetch(`${this.baseUrl}/api/live-forecast?city=${encodeURIComponent(city)}`);
    if (!res.ok) throw new Error("Failed to load live forecast");
    return res.json();
  },

  async predict({ city, leadDays = 1, targetDate = null, modelType = "gradient_boosting" }) {
    const res = await fetch(`${this.baseUrl}/api/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        city,
        lead_days: parseInt(leadDays, 10),
        target_date: targetDate,
        model_type: modelType
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Prediction failed" }));
      throw new Error(err.detail || "Prediction request failed");
    }
    return res.json();
  },

  async getDatasetAnalytics(city = "london") {
    const res = await fetch(`${this.baseUrl}/api/dataset-analytics?city=${encodeURIComponent(city)}`);
    if (!res.ok) throw new Error("Failed to load dataset analytics");
    return res.json();
  },

  async getHistoricalData(city = "london", limit = 50, offset = 0) {
    const res = await fetch(`${this.baseUrl}/api/historical-data?city=${encodeURIComponent(city)}&limit=${limit}&offset=${offset}`);
    if (!res.ok) throw new Error("Failed to load historical data");
    return res.json();
  },

  async retrain({ city, modelType = "gradient_boosting", splitDate = "2024-01-01" }) {
    const res = await fetch(`${this.baseUrl}/api/train`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        city,
        model_type: modelType,
        split_date: splitDate
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Training failed" }));
      throw new Error(err.detail || "Retrain request failed");
    }
    return res.json();
  },

  async getMarinePorts() {
    const res = await fetch(`${this.baseUrl}/api/marine-ports`);
    if (!res.ok) throw new Error("Failed to load fishing ports");
    return res.json();
  },

  async getMarineForecast({ port = "mangaluru", lat = null, lon = null } = {}) {
    let url = `${this.baseUrl}/api/marine-forecast`;
    if (lat !== null && lon !== null) {
      url += `?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`;
    } else {
      url += `?port=${encodeURIComponent(port)}`;
    }
    const res = await fetch(url);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Marine forecast error" }));
      throw new Error(err.detail || "Failed to load marine forecast");
    }
    return res.json();
  }
};

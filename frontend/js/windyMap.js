/**
 * windyMap.js - Interactive Windy-style India Live Weather Map
 * Renders a smooth IDW temperature heatmap, animated wind particle streaks,
 * crisp city temperature labels, live hover HUD, and click-anywhere lookup
 * using 100% free Open-Meteo & OpenStreetMap data (zero API keys).
 */

const INDIA_STATIONS = [
  { name: "Delhi",     lat: 28.6139, lon: 77.2090, major: true },
  { name: "Ahmedabad", lat: 23.0225, lon: 72.5714, major: true },
  { name: "Kolkata",   lat: 22.5726, lon: 88.3639, major: true },
  { name: "Guwahati",  lat: 26.1445, lon: 91.7362, major: true },
  { name: "Mumbai",    lat: 19.0760, lon: 72.8777, major: true },
  { name: "Hyderabad", lat: 17.3850, lon: 78.4867, major: true },
  { name: "Chennai",   lat: 13.0827, lon: 80.2707, major: true },
  { name: "Bengaluru", lat: 12.9716, lon: 77.5946, major: true },
  // Smaller cities: tiny dot by default, highlight with name + temp on hover
  { name: "Chandigarh",    lat: 30.7333, lon: 76.7794, major: false },
  { name: "Jaipur",        lat: 26.9124, lon: 75.7873, major: false },
  { name: "Lucknow",       lat: 26.8467, lon: 80.9462, major: false },
  { name: "Patna",         lat: 25.5941, lon: 85.1376, major: false },
  { name: "Bhopal",        lat: 23.2599, lon: 77.4126, major: false },
  { name: "Surat",         lat: 21.1702, lon: 72.8311, major: false },
  { name: "Nagpur",        lat: 21.1458, lon: 79.0882, major: false },
  { name: "Bhubaneswar",   lat: 20.2961, lon: 85.8245, major: false },
  { name: "Pune",          lat: 18.5204, lon: 73.8567, major: false },
  { name: "Visakhapatnam", lat: 17.6868, lon: 83.2185, major: false },
  { name: "Belagavi",      lat: 15.8497, lon: 74.4977, major: false },
  { name: "Mangaluru",     lat: 12.9141, lon: 74.8560, major: false },
  { name: "Kochi",         lat: 9.9312,  lon: 76.2673, major: false },
  { name: "Madurai",       lat: 9.9252,  lon: 78.1198, major: false },
];

class WindyIndiaMap {
  constructor(containerId, options = {}) {
    this.containerId = containerId;
    this.onLocationSelect = options.onLocationSelect || (() => {});
    this.mode = "temp_wind"; // "temp_wind" | "wind_only" | "clean"
    this.vessel = "small_boat"; // "small_boat" | "medium_boat" | "trawler"
    this.gradientTheme = "viridis"; // "viridis" | "classic" | "aurora" | "thermal_ir"
    this.stations = [];
    this.map = null;
    this.heatCanvas = null;
    this.windCanvas = null;
    this.particles = [];
    this.animFrame = null;
    this.labelMarkers = [];
    this.portMarkers = [];
    this.fishingZones = [];
    this.fishCanvas = null;
    this.fishAnimFrame = null;
    this.customMarker = null;
    this.seamarkLayer = null;
  }

  async init() {
    const el = document.getElementById(this.containerId);
    if (!el || typeof L === "undefined") return;

    this.map = L.map(this.containerId, {
      center: [20.0, 79.0],
      zoom: 5.5,
      zoomSnap: 0.5,
      minZoom: 4,
      maxZoom: 12,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    // Clean label-free dark base map (Esri World Dark Gray Base — zero API key, zero duplicate city labels)
    this.baseTile = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      attribution: '&copy; Esri &bull; Open-Meteo',
      maxZoom: 16,
      className: "windy-base-tiles"
    }).addTo(this.map);

    // Label-free 3D Shaded Relief Terrain layer (Himalayas, Western Ghats, plateaus)
    this.terrainTile = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 13,
      opacity: 0.35,
      className: "windy-terrain-tiles"
    }).addTo(this.map);

    this._createCanvases();
    this._bindMapEvents();
    await Promise.all([this.refreshData(), this._loadFishingPorts()]);
    this._startWindAnimation();
    this._startFishAnimation();
  }

  _createCanvases() {
    const overlayPane = this.map.getPanes().overlayPane;

    this.heatCanvas = document.createElement("canvas");
    this.heatCanvas.className = "windy-canvas-overlay windy-heat-canvas";
    overlayPane.appendChild(this.heatCanvas);

    this.windCanvas = document.createElement("canvas");
    this.windCanvas.className = "windy-canvas-overlay windy-wind-canvas";
    overlayPane.appendChild(this.windCanvas);

    this.fishCanvas = document.createElement("canvas");
    this.fishCanvas.className = "windy-canvas-overlay windy-fish-canvas";
    this.fishCanvas.style.zIndex = "30";
    overlayPane.appendChild(this.fishCanvas);

    this._resizeCanvases();
  }

  _syncCanvasOffset() {
    if (!this.map || !this.heatCanvas || !this.windCanvas || !this.fishCanvas) return;
    const topLeft = this.map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(this.heatCanvas, topLeft);
    L.DomUtil.setPosition(this.windCanvas, topLeft);
    L.DomUtil.setPosition(this.fishCanvas, topLeft);
  }

  _resizeCanvases() {
    if (!this.map || !this.heatCanvas || !this.windCanvas || !this.fishCanvas) return;
    const size = this.map.getSize();
    this.heatCanvas.width = size.x;
    this.heatCanvas.height = size.y;
    this.windCanvas.width = size.x;
    this.windCanvas.height = size.y;
    this.fishCanvas.width = size.x;
    this.fishCanvas.height = size.y;
    this._syncCanvasOffset();
    this._initParticles();
    this._renderHeatmap();
  }

  _bindMapEvents() {
    this.map.on("resize", () => this._resizeCanvases());
    this.map.on("move", () => this._syncCanvasOffset());
    this.map.on("moveend zoomend", () => {
      this._syncCanvasOffset();
      this._renderHeatmap();
      this._initParticles();
      const el = this.map.getContainer();
      if (this.map.getZoom() >= 7) {
        el.classList.add("map-zoomed");
      } else {
        el.classList.remove("map-zoomed");
      }
    });

    // Live cursor hover readout
    const hud = document.getElementById("windyCursorHud");
    this.map.on("mousemove", (e) => {
      if (!hud || this.stations.length === 0) return;
      const val = this._interpolateAtLatLon(e.latlng.lat, e.latlng.lng);
      const speed = Math.hypot(val.u, val.v);
      const deg = ((Math.atan2(val.u, val.v) * 180) / Math.PI + 360) % 360;
      const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
      const dirLabel = dirs[Math.round(deg / 45) % 8];
      hud.innerHTML = `
        <span><i class="fa-solid fa-temperature-half"></i> <strong>${val.temp.toFixed(1)}°C</strong></span>
        <span><i class="fa-solid fa-wind"></i> <strong>${speed.toFixed(0)} km/h</strong> ${dirLabel}</span>
        <span class="hud-coords">${e.latlng.lat.toFixed(2)}°, ${e.latlng.lng.toFixed(2)}°</span>
      `;
    });

    // Click anywhere on map -> exact Open-Meteo live weather (+ marine if sea/fisherman)
    this.map.on("click", async (e) => {
      await this.inspectPoint(e.latlng.lat, e.latlng.lng, null);
    });

    // Vessel size selector (SeaLegs-style GO / CAUTION / AVOID)
    document.querySelectorAll("[data-vessel]").forEach(btn => {
      btn.addEventListener("click", async () => {
        document.querySelectorAll("[data-vessel]").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this.vessel = btn.dataset.vessel;
        await this._loadFishingPorts();
      });
    });

    // Gradient style selector
    const gradSelect = document.getElementById("gradientStyleSelect");
    if (gradSelect) {
      gradSelect.addEventListener("change", (e) => {
        this.gradientTheme = e.target.value;
        this._updateLegendBar();
        this._renderHeatmap();
      });
    }
  }

  _updateLegendBar() {
    const bar = document.getElementById("windyLegendBar");
    if (!bar) return;
    const cssGradients = {
      viridis:    "linear-gradient(90deg, #3b82f6, #10b981, #eab308, #f97316, #ef4444)",
      classic:    "linear-gradient(90deg, #0ea5e9, #22d3ee, #fde047, #fb923c, #dc2626)",
      aurora:     "linear-gradient(90deg, #4f46e5, #0284c7, #06b6d4, #f59e0b, #f43f5e)",
      thermal_ir: "linear-gradient(90deg, #1e1b4b, #7e22ce, #db2777, #f97316, #fef08a)",
    };
    bar.style.background = cssGradients[this.gradientTheme] || cssGradients.viridis;
  }

  async _loadFishingPorts() {
    try {
      const res = await fetch(`/api/best-fishing-zones?vessel=${encodeURIComponent(this.vessel)}`);
      const data = await res.json();
      const zones = data.zones || [];
      this.fishingZones = zones;

      this.portMarkers.forEach(m => this.map.removeLayer(m));
      this.portMarkers = [];
      if (this.breakLines) this.breakLines.forEach(l => this.map.removeLayer(l));
      this.breakLines = [];

      zones.forEach((z, idx) => {
        const isTop = idx === 0 && z.safety_level === "GO";
        const bgColor = z.safety_color === "red" ? "#dc2626" : (z.safety_color === "amber" ? "#d97706" : (isTop ? "#10b981" : "#0284c7"));
        const iconHtml = isTop
          ? `<div class="windy-port-pin" style="background:${bgColor};width:18px;height:18px;font-size:9px;" title="Best Fishing Spot (Temp Break): ${z.name}"><i class="fa-solid fa-fish"></i></div>`
          : `<div class="windy-port-pin" style="background:${bgColor};" title="${z.name}"><i class="fa-solid fa-anchor"></i></div>`;

        const icon = L.divIcon({
          className: "windy-port-pin-wrap",
          html: iconHtml,
          iconSize: isTop ? [18, 18] : [16, 16],
          iconAnchor: isTop ? [9, 9] : [8, 8],
        });

        const marker = L.marker([z.lat, z.lon], { icon }).addTo(this.map);
        marker.bindTooltip(
          `${isTop ? "🐟 #1 Best Spot: " : "⚓ "}${z.name} • ${z.safety_level} • SST ${z.sea_surface_temp_c ?? "--"}°C (Break Δ${z.sst_break_c ?? 0}°C)`,
          { direction: "top" }
        );
        marker.on("click", async (ev) => {
          L.DomEvent.stopPropagation(ev);
          await this.inspectMarinePort(z.port_id, z.lat, z.lon, z.name);
        });
        this.portMarkers.push(marker);

        // Draw an organic shaded Temperature Break Fishing Zone where warm & cool sea water meet
        if (z.neighbor_lat && z.neighbor_lon && (z.sst_break_c >= 0.15 || isTop)) {
          const midLat = (z.lat + z.neighbor_lat) / 2;
          const midLon = (z.lon + z.neighbor_lon) / 2;
          const rx = isTop ? 0.48 : 0.36;
          const ry = isTop ? 0.34 : 0.25;
          const pts = [];
          for (let a = 0; a < 16; a++) {
            const ang = (a / 16) * Math.PI * 2;
            const wobble = 1 + 0.14 * Math.sin(ang * 3 + idx);
            pts.push([
              midLat + Math.sin(ang) * ry * wobble,
              midLon + Math.cos(ang) * rx * wobble,
            ]);
          }
          const zoneColor = isTop ? "#10b981" : "#38bdf8";
          const zonePoly = L.polygon(pts, {
            color: zoneColor,
            weight: isTop ? 2 : 1.5,
            dashArray: "4, 4",
            fillColor: zoneColor,
            fillOpacity: isTop ? 0.24 : 0.16,
          }).addTo(this.map);

          zonePoly.bindTooltip(
            `🐟 Temp Break Zone (Δ${z.sst_break_c}°C) — Fish Likely Here (${z.sea_surface_temp_c}°C vs ${z.neighbor_sst_c}°C)`,
            { sticky: true }
          );
          zonePoly.on("click", async (ev) => {
            L.DomEvent.stopPropagation(ev);
            await this.inspectMarinePort(z.port_id, midLat, midLon, `${z.name} Temp Break Zone`);
          });
          this.breakLines.push(zonePoly);
        }
      });

      this._renderFishingZonesGrid(zones);
    } catch (err) {
      console.warn("Fishing zones load warning:", err);
    }
  }

  _renderFishingZonesGrid(zones) {
    const grid = document.getElementById("fishermanZonesGrid");
    if (!grid) return;
    if (!zones.length) {
      grid.innerHTML = `<div class="fz-sub">No fishing zone data available.</div>`;
      return;
    }

    grid.innerHTML = zones.map((z, idx) => {
      const isTop = idx === 0 && z.safety_level === "GO";
      return `
        <div class="fz-card ${isTop ? "top-pick" : ""}" data-fz-port="${z.port_id}" data-fz-lat="${z.lat}" data-fz-lon="${z.lon}">
          <div class="fz-top">
            <span class="fz-name">${isTop ? "🐟 #1 Best: " : ""}${z.name}</span>
            <span class="fz-pill ${z.safety_color}">${z.safety_level}</span>
          </div>
          <div class="fz-metrics">
            <span>SST: <strong>${z.sea_surface_temp_c ?? "--"}°C</strong></span>
            <span>Break: <strong>Δ${z.sst_break_c ?? 0}°C</strong></span>
            <span>Waves: <strong>${z.wave_height_m ?? "--"}m</strong></span>
            <span>Fish: <strong>${z.fish_score}/100</strong></span>
          </div>
          ${z.ai_prediction ? `<div class="fz-sub" style="color:#0369a1;font-weight:600;">WeatherMan AI (Tmrw): ${z.ai_prediction.temp_max_c}°C &bull; Wind ${z.ai_prediction.wind_kmh} km/h (${z.ai_prediction.safety_level})</div>` : ""}
          <div class="fz-sub">${z.small_boat_advice}</div>
        </div>
      `;
    }).join("");

    grid.querySelectorAll(".fz-card").forEach(card => {
      card.addEventListener("click", async () => {
        const portId = card.dataset.fzPort;
        const lat = parseFloat(card.dataset.fzLat);
        const lon = parseFloat(card.dataset.fzLon);
        if (this.map) this.map.flyTo([lat, lon], 7, { duration: 0.6 });
        await this.inspectMarinePort(portId, lat, lon, portId);
      });
    });
  }

  async inspectMarinePort(portKey, lat, lon, label) {
    try {
      const url = portKey
        ? `/api/marine-forecast?port=${encodeURIComponent(portKey)}&vessel=${encodeURIComponent(this.vessel)}`
        : `/api/marine-forecast?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&vessel=${encodeURIComponent(this.vessel)}`;
      const res = await fetch(url);
      const m = await res.json();

      // Only show Fisherman Sea popup when the clicked point is actually in water/sea!
      if (!m.has_marine_data) {
        await this.inspectPoint(lat, lon, null, null, true);
        return;
      }

      const c = m.current || {};
      const s = m.safety || {};
      const f = m.fish_zone || {};

      const badgeColor = s.level === "AVOID" ? "#dc2626" : (s.level === "CAUTION" ? "#d97706" : "#16a34a");
      if (this.customMarker) this.map.removeLayer(this.customMarker);
      this.customMarker = L.popup({ closeButton: true, offset: [0, -10], maxWidth: 320 })
        .setLatLng([lat, lon])
        .setContent(`
          <div class="map-popup-title">⚓ ${m.location_name || label}</div>
          <div style="margin: 4px 0 6px;">
            <span style="background:${badgeColor};color:#fff;padding:2px 8px;border-radius:999px;font-weight:700;font-size:11px;">
              ${s.level} — ${s.level === "GO" ? "Safe to Sail" : (s.level === "CAUTION" ? "Stay Near Coast" : "Avoid Sailing")}
            </span>
          </div>
          <div class="map-popup-sub">
            Waves: <strong>${c.wave_height_m ?? "--"} m</strong> (Period ${c.wave_period_s ?? "--"} s)<br/>
            Wind: <strong>${c.wind_speed_kmh ?? "--"} km/h</strong> (Gusts ${c.wind_gusts_kmh ?? "--"})<br/>
            Sea Surface Temp: <strong>${c.sea_surface_temp_c ?? "--"} °C</strong><br/>
            DeepCast Fish: <strong>${f.label ?? "--"} (${f.score ?? "--"}/100)</strong><br/>
            ${m.ai_prediction ? `WeatherMan AI (Tmrw): <strong>${m.ai_prediction.temp_max_c}°C, ${m.ai_prediction.wind_kmh} km/h</strong> <span style="background:${m.ai_prediction.safety_level === 'AVOID' ? '#dc2626' : (m.ai_prediction.safety_level === 'CAUTION' ? '#d97706' : '#16a34a')};color:#fff;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;">${m.ai_prediction.safety_level}</span><br/>` : ""}
            <span style="color:#475569;font-size:11px;">Best Window: ${m.best_window_24h}</span>
          </div>
        `)
        .openOn(this.map);

      this._updateFishermanStrip(m);
    } catch (err) {
      console.warn("Marine port inspect failed:", err);
    }
  }

  _updateFishermanStrip(m) {
    const strip = document.getElementById("windyFishermanStrip");
    if (!strip) return;
    const c = m.current || {};
    const s = m.safety || {};
    const f = m.fish_zone || {};
    const tripHtml = (m.trip_cast_12h || []).map(t =>
      `<span class="tc-pill ${t.color}" title="Waves ${t.wave_m}m, Wind ${t.wind_kmh} km/h">${t.time_label}: ${t.status}</span>`
    ).join("");
    const trip3dHtml = (m.outlook_5d || []).slice(0, 3).map(d =>
      `<span class="tc-pill ${d.safety_color}" title="Max Waves ${d.wave_max_m ?? '--'}m, Wind ${d.wind_max_kmh} km/h, Rain ${d.rain_mm}mm">${d.day}: ${d.safety_level} (${d.wave_max_m ?? "--"}m, ${d.wind_max_kmh} km/h)</span>`
    ).join("");
    strip.style.display = "flex";
    strip.className = `windy-fisherman-strip ${s.level === "AVOID" ? "danger" : (s.level === "CAUTION" ? "caution" : "safe")}`;
    strip.innerHTML = `
      <span class="wf-badge">${s.level}</span>
      <span><strong>⚓ ${m.location_name}</strong></span>
      <span>Waves: <strong>${c.wave_height_m ?? "--"} m</strong></span>
      <span>Gusts: <strong>${c.wind_gusts_kmh ?? "--"} km/h</strong></span>
      <span>SST: <strong>${c.sea_surface_temp_c ?? "--"}°C</strong></span>
      <span>Fish: <strong>${f.score ?? "--"}/100</strong></span>
      ${m.ai_prediction ? `<span>AI Tmrw: <strong>${m.ai_prediction.temp_max_c}°C, ${m.ai_prediction.wind_kmh} km/h (${m.ai_prediction.safety_level})</strong></span>` : ""}
      <span class="wf-advice">${s.small_boat_advice}</span>
      ${tripHtml ? `<div class="wf-tripcast"><strong>12h TripCast:</strong> ${tripHtml}</div>` : ""}
      ${trip3dHtml ? `<div class="wf-tripcast"><strong>3-Day TripCast:</strong> ${trip3dHtml}</div>` : ""}
    `;
  }

  async refreshData() {
    const lats = INDIA_STATIONS.map(s => s.lat).join(",");
    const lons = INDIA_STATIONS.map(s => s.lon).join(",");
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,wind_speed_10m,wind_direction_10m,precipitation,relative_humidity_2m,pressure_msl&timezone=auto`;
      const res = await fetch(url);
      const json = await res.json();
      const arr = Array.isArray(json) ? json : [json];

      this.stations = INDIA_STATIONS.map((st, i) => {
        const cur = (arr[i] && arr[i].current) || {};
        const speed = cur.wind_speed_10m ?? 10;
        const dirDeg = cur.wind_direction_10m ?? 250;
        // Convert meteorological wind direction (coming FROM) to flow vector (going TO)
        const rad = ((dirDeg + 180) * Math.PI) / 180;
        return {
          ...st,
          temp: cur.temperature_2m ?? 26,
          windSpeed: speed,
          windDir: dirDeg,
          u: speed * Math.sin(rad),
          v: speed * Math.cos(rad),
          humidity: cur.relative_humidity_2m ?? 60,
          rain: cur.precipitation ?? 0,
          pressure: cur.pressure_msl ?? 1013,
        };
      });

      this._renderCityLabels();
      this._renderHeatmap();
      this._initParticles();
    } catch (err) {
      console.warn("WindyIndiaMap data fetch warning:", err);
    }
  }

  _renderCityLabels() {
    this.labelMarkers.forEach(m => this.map.removeLayer(m));
    this.labelMarkers = [];

    this.stations.forEach(st => {
      const cls = st.major ? "windy-city-label" : "windy-city-label small-city";
      const icon = L.divIcon({
        className: "windy-city-label-wrap",
        html: `
          <div class="${cls}">
            <span class="wc-dot"></span>
            <span class="wc-name">${st.name}</span>
            <span class="wc-temp">${Math.round(st.temp)}°C</span>
          </div>
        `,
        iconSize: st.major ? [80, 22] : [18, 18],
        iconAnchor: st.major ? [40, 11] : [9, 9],
      });

      const marker = L.marker([st.lat, st.lon], { icon }).addTo(this.map);
      marker.on("click", async (ev) => {
        L.DomEvent.stopPropagation(ev);
        await this.inspectPoint(st.lat, st.lon, st.name, st);
      });
      this.labelMarkers.push(marker);
    });
  }

  async inspectPoint(lat, lon, knownName = null, cachedStation = null, forceLand = false) {
    // In Fisherman mode, clicking on water inspects marine waves + SST; land falls back to weather popup
    if (this.mode === "fisherman" && !forceLand) {
      await this.inspectMarinePort(null, lat, lon, `Sea Point (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`);
      return;
    }
    try {
      let cur = cachedStation;
      if (!cur) {
        const res = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation,pressure_msl&timezone=auto`
        );
        const w = await res.json();
        const c = w.current || {};
        cur = {
          temp: c.temperature_2m ?? 0,
          windSpeed: c.wind_speed_10m ?? 0,
          windDir: c.wind_direction_10m ?? 0,
          humidity: c.relative_humidity_2m ?? 0,
          rain: c.precipitation ?? 0,
          pressure: c.pressure_msl ?? 1013,
        };
      }

      const title = knownName ? `${knownName}, India` : `Point (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`;
      if (this.customMarker) this.map.removeLayer(this.customMarker);
      this.customMarker = L.popup({ closeButton: true, offset: [0, -8] })
        .setLatLng([lat, lon])
        .setContent(`
          <div class="map-popup-title">${title}</div>
          <div class="map-popup-sub">
            Temp: <strong>${Number(cur.temp).toFixed(1)}°C</strong> &bull;
            Pressure: <strong>${Math.round(cur.pressure)} hPa</strong><br/>
            Wind: <strong>${Number(cur.windSpeed).toFixed(1)} km/h</strong> &bull;
            Humidity: <strong>${cur.humidity}%</strong><br/>
            Rain: <strong>${cur.rain} mm</strong>
          </div>
        `)
        .openOn(this.map);

      this.onLocationSelect({
        name: title,
        lat,
        lon,
        temp: cur.temp,
        windSpeed: cur.windSpeed,
        humidity: cur.humidity,
        rain: cur.rain,
      });
    } catch (err) {
      console.warn("Inspect point failed:", err);
    }
  }

  _interpolateAtLatLon(lat, lon) {
    let wSum = 0, tSum = 0, uSum = 0, vSum = 0;
    for (let i = 0; i < this.stations.length; i++) {
      const s = this.stations[i];
      const d2 = (lat - s.lat) * (lat - s.lat) + (lon - s.lon) * (lon - s.lon);
      if (d2 < 0.0001) return { temp: s.temp, u: s.u, v: s.v };
      const w = 1 / (d2 * d2 + 0.5);
      wSum += w;
      tSum += w * s.temp;
      uSum += w * s.u;
      vSum += w * s.v;
    }
    return {
      temp: tSum / wSum,
      u: uSum / wSum,
      v: vSum / wSum,
    };
  }

  _tempToRgba(t) {
    const palettes = {
      viridis: [
        { t: 10, r: 59,  g: 130, b: 246 }, // Blue
        { t: 17, r: 16,  g: 185, b: 129 }, // Emerald
        { t: 22, r: 234, g: 179, b: 8   }, // Gold
        { t: 27, r: 249, g: 115, b: 22  }, // Orange
        { t: 33, r: 239, g: 68,  b: 68  }, // Red
      ],
      classic: [
        { t: 10, r: 14,  g: 165, b: 233 }, // Sky
        { t: 17, r: 34,  g: 211, b: 238 }, // Cyan
        { t: 22, r: 253, g: 224, b: 71  }, // Yellow
        { t: 27, r: 251, g: 146, b: 60  }, // Peach/Orange
        { t: 33, r: 220, g: 38,  b: 38  }, // Red
      ],
      aurora: [
        { t: 10, r: 79,  g: 70,  b: 229 }, // Indigo
        { t: 17, r: 2,   g: 132, b: 199 }, // Ocean
        { t: 22, r: 6,   g: 182, b: 212 }, // Cyan
        { t: 27, r: 245, g: 158, b: 11  }, // Amber
        { t: 33, r: 244, g: 63,  b: 94  }, // Rose
      ],
      thermal_ir: [
        { t: 10, r: 30,  g: 27,  b: 75  }, // Deep Violet
        { t: 17, r: 126, g: 34,  b: 206 }, // Purple
        { t: 22, r: 219, g: 39,  b: 119 }, // Magenta
        { t: 27, r: 249, g: 115, b: 22  }, // Hot Orange
        { t: 33, r: 254, g: 240, b: 138 }, // White-Hot Yellow
      ],
    };
    const stops = palettes[this.gradientTheme] || palettes.viridis;
    const alpha = 82;
    if (t <= stops[0].t) return [stops[0].r, stops[0].g, stops[0].b, alpha];
    if (t >= stops[stops.length - 1].t) {
      const last = stops[stops.length - 1];
      return [last.r, last.g, last.b, alpha + 8];
    }
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], b = stops[i + 1];
      if (t >= a.t && t <= b.t) {
        const f = (t - a.t) / (b.t - a.t);
        return [
          Math.round(a.r + (b.r - a.r) * f),
          Math.round(a.g + (b.g - a.g) * f),
          Math.round(a.b + (b.b - a.b) * f),
          alpha,
        ];
      }
    }
    return [249, 115, 22, alpha];
  }

  _renderHeatmap() {
    if (!this.heatCanvas || !this.map) return;
    const ctx = this.heatCanvas.getContext("2d");
    const w = this.heatCanvas.width;
    const h = this.heatCanvas.height;
    ctx.clearRect(0, 0, w, h);

    if (this.mode !== "temp_wind" || this.stations.length === 0 || w === 0 || h === 0) return;

    // Render onto a fast coarse grid (step = 8px) and scale up smoothly
    const step = 8;
    const gw = Math.ceil(w / step);
    const gh = Math.ceil(h / step);
    const off = document.createElement("canvas");
    off.width = gw;
    off.height = gh;
    const octx = off.getContext("2d");
    const img = octx.createImageData(gw, gh);

    for (let gy = 0; gy < gh; gy++) {
      const py = gy * step;
      for (let gx = 0; gx < gw; gx++) {
        const px = gx * step;
        const ll = this.map.containerPointToLatLng([px, py]);
        const { temp } = this._interpolateAtLatLon(ll.lat, ll.lng);
        const [r, g, b, a] = this._tempToRgba(temp);
        const idx = (gy * gw + gx) * 4;
        img.data[idx] = r;
        img.data[idx + 1] = g;
        img.data[idx + 2] = b;
        img.data[idx + 3] = a;
      }
    }
    octx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, w, h);
  }

  _initParticles() {
    if (!this.windCanvas) return;
    const w = this.windCanvas.width;
    const h = this.windCanvas.height;
    const count = 420;
    this.particles = [];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        age: Math.floor(Math.random() * 60),
        maxAge: 45 + Math.floor(Math.random() * 35),
      });
    }
  }

  _startWindAnimation() {
    if (this.animFrame) cancelAnimationFrame(this.animFrame);

    const tick = () => {
      this.animFrame = requestAnimationFrame(tick);
      if (!this.windCanvas || !this.map) return;
      const ctx = this.windCanvas.getContext("2d");
      const w = this.windCanvas.width;
      const h = this.windCanvas.height;

      if (this.mode === "clean" || this.stations.length === 0 || w === 0 || h === 0) {
        ctx.clearRect(0, 0, w, h);
        return;
      }

      // Fade previous trails smoothly (sleek thin wind streamlines)
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";

      ctx.strokeStyle = this.mode === "wind_only" ? "rgba(56, 189, 248, 0.85)" : "rgba(255, 255, 255, 0.78)";
      ctx.lineWidth = 1.4;
      ctx.lineCap = "round";
      ctx.beginPath();

      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        if (p.age >= p.maxAge || p.x < 0 || p.x > w || p.y < 0 || p.y > h) {
          p.x = Math.random() * w;
          p.y = Math.random() * h;
          p.age = 0;
        }

        const ll = this.map.containerPointToLatLng([p.x, p.y]);
        const { u, v } = this._interpolateAtLatLon(ll.lat, ll.lng);
        const speedFactor = 0.14;
        const nx = p.x + u * speedFactor;
        const ny = p.y - v * speedFactor; // screen y goes down, northward v goes up

        ctx.moveTo(p.x, p.y);
        ctx.lineTo(nx, ny);
        p.x = nx;
        p.y = ny;
        p.age++;
      }
      ctx.stroke();
    };

    tick();
  }

  _startFishAnimation() {
    if (this.fishAnimFrame) cancelAnimationFrame(this.fishAnimFrame);

    const drawFish = (ctx, x, y, angle, scale, color) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(scale, scale);

      // Sleek fish body
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 3.3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Forked tail
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-11, -3.5);
      ctx.lineTo(-9.5, 0);
      ctx.lineTo(-11, 3.5);
      ctx.closePath();
      ctx.fill();

      // Tiny eye
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(4, -0.8, 0.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const tick = (now) => {
      this.fishAnimFrame = requestAnimationFrame(tick);
      if (!this.fishCanvas || !this.map) return;
      const ctx = this.fishCanvas.getContext("2d");
      const w = this.fishCanvas.width;
      const h = this.fishCanvas.height;
      ctx.clearRect(0, 0, w, h);

      if (this.mode === "clean" || !this.fishingZones.length) return;
      const t = (now || performance.now()) * 0.001;

      this.fishingZones.forEach((z, idx) => {
        if (z.safety_level === "AVOID") return;
        const pt = this.map.latLngToContainerPoint([z.lat, z.lon]);
        if (pt.x < -60 || pt.x > w + 60 || pt.y < -60 || pt.y > h + 60) return;

        const isTop = idx === 0 && z.safety_level === "GO";
        const baseRadius = isTop ? 34 : 24;

        // 1. Pulsing sonar / thermal fishing zone ripples
        for (let rIdx = 0; rIdx < 2; rIdx++) {
          const phase = ((t * 0.45) + rIdx * 0.5 + idx * 0.2) % 1;
          const rad = 12 + phase * baseRadius;
          const alpha = (1 - phase) * (isTop ? 0.65 : 0.42);
          ctx.strokeStyle = isTop ? `rgba(16, 185, 129, ${alpha})` : `rgba(14, 165, 233, ${alpha})`;
          ctx.lineWidth = isTop ? 2.2 : 1.5;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 2. Soft glowing fishing zone halo
        ctx.fillStyle = isTop ? "rgba(16, 185, 129, 0.14)" : "rgba(14, 165, 233, 0.09)";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, baseRadius * 0.85, 0, Math.PI * 2);
        ctx.fill();

        // 3. Swimming fish shoal orbiting gently inside the fishing zone
        const fishCount = isTop ? 5 : 3;
        for (let f = 0; f < fishCount; f++) {
          const orbitAngle = t * (isTop ? 1.15 : 0.85) + (f * Math.PI * 2) / fishCount + idx;
          const orbitR = (isTop ? 20 : 15) + Math.sin(t * 2 + f) * 3;
          const fx = pt.x + Math.cos(orbitAngle) * orbitR;
          const fy = pt.y + Math.sin(orbitAngle) * orbitR * 0.72;
          const swimAngle = orbitAngle + Math.PI / 2 + Math.sin(t * 7 + f) * 0.18;
          const fishColor = isTop ? "#a7f3d0" : "#bae6fd";
          drawFish(ctx, fx, fy, swimAngle, isTop ? 0.95 : 0.75, fishColor);
        }
      });
    };

    tick(performance.now());
  }

  setMode(mode) {
    this.mode = mode;
    if (this.seamarkLayer && this.map) {
      this.map.removeLayer(this.seamarkLayer);
      this.seamarkLayer = null;
    }
    if (this.satSstLayer && this.map) {
      this.map.removeLayer(this.satSstLayer);
      this.satSstLayer = null;
    }
    if (mode === "fisherman" && this.map) {
      // Combine NASA GIBS Satellite Sea Surface Temp (latest 'default') + OpenSeaMap Nautical Seamarks right on the main map!
      this.satSstLayer = L.tileLayer(
        `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GHRSST_L4_MUR_Sea_Surface_Temperature/default/default/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`,
        { opacity: 0.72, maxNativeZoom: 7, maxZoom: 18, attribution: "NASA GIBS GHRSST" }
      ).addTo(this.map);
      this.seamarkLayer = L.tileLayer("https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png", {
        opacity: 0.9,
        maxZoom: 18,
        attribution: "&copy; OpenSeaMap"
      }).addTo(this.map);
    }
    this._renderHeatmap();
  }

  resetIndiaView() {
    if (this.map) {
      this.map.flyTo([20.5, 79.0], 5, { duration: 0.7 });
    }
  }
}

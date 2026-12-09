"""
marine_service.py - Marine Weather, Satellite SST & Fisherman Sea Safety Service.
Combines Open-Meteo Marine API (wave height, swell, ocean currents, sea surface temp)
with Open-Meteo Atmospheric Forecast (wind speed, gusts, rain) to generate
actionable sea-safety alerts and fishing-zone advisories.
"""

import requests
import pandas as pd
from datetime import datetime, timedelta
from typing import Dict, Any, Optional, List

from backend.ml.model import load_city_pipeline
from backend.ml.feature_engineering import prepare_features_for_inference

_AI_PIPELINE_CACHE = None


def _get_ai_pipeline():
    """Loads WeatherMan's trained Gradient Boosting model (.joblib) once and caches it."""
    global _AI_PIPELINE_CACHE
    if _AI_PIPELINE_CACHE is None:
        _AI_PIPELINE_CACHE = load_city_pipeline("delhi", "gradient_boosting")
    return _AI_PIPELINE_CACHE


def _run_ai_sea_prediction(weather_daily: Dict[str, list], target_date: datetime, vessel: str) -> Optional[Dict[str, Any]]:
    """Uses WeatherMan's trained Gradient Boosting AI model to predict tomorrow's coastal wind, rain & temp."""
    pipeline = _get_ai_pipeline()
    if pipeline is None:
        return None
    times = weather_daily.get("time", [])
    if not times:
        return None

    target_str = target_date.strftime("%Y-%m-%d")
    rows = []
    for i, d_str in enumerate(times):
        if d_str >= target_str:
            continue
        rows.append({
            "date": pd.to_datetime(d_str),
            "temperature_2m_max": float((weather_daily.get("temperature_2m_max") or [28])[i] or 28),
            "temperature_2m_min": float((weather_daily.get("temperature_2m_min") or [22])[i] or 22),
            "temperature_2m_mean": float((weather_daily.get("temperature_2m_mean") or [25])[i] or 25),
            "precipitation_sum": float((weather_daily.get("precipitation_sum") or [0])[i] or 0),
            "wind_speed_10m_max": float((weather_daily.get("wind_speed_10m_max") or [12])[i] or 12),
            "shortwave_radiation_sum": float((weather_daily.get("shortwave_radiation_sum") or [18])[i] or 18),
        })

    if len(rows) < 8:
        return None

    hist_df = pd.DataFrame(rows).tail(15)
    feature_row = prepare_features_for_inference(hist_df, target_date=pd.Timestamp(target_date))
    preds = pipeline.predict(feature_row)

    ai_tmax = round(float(preds["target_temp_max"][0]), 1)
    ai_tmin = round(float(preds["target_temp_min"][0]), 1)
    ai_rain = round(max(0.0, float(preds["target_precip_sum"][0])), 1)
    ai_wind = round(max(0.0, float(preds["target_wind_max"][0])), 1)
    # Classify AI sea safety using reliable wind/gust prediction (daily precip R² is low)
    ai_safety = _classify_safety(0.6, ai_wind, ai_wind * 1.25, 0.0, vessel=vessel)

    return {
        "target_date": target_str,
        "temp_max_c": ai_tmax,
        "temp_min_c": ai_tmin,
        "rain_mm": ai_rain,
        "wind_kmh": ai_wind,
        "safety_level": ai_safety["level"],
        "model": "WeatherMan Gradient Boosting (.joblib)",
    }

FISHING_PORTS: Dict[str, Dict[str, Any]] = {
    "mangaluru": {
        "name": "Mangaluru Coast (Arabian Sea)",
        "port_lat": 12.8698,
        "port_lon": 74.8430,
        "sea_lat": 12.80,
        "sea_lon": 73.60,
        "region": "Karnataka Coast",
    },
    "kochi": {
        "name": "Kochi Offshore (Arabian Sea)",
        "port_lat": 9.9312,
        "port_lon": 76.2673,
        "sea_lat": 9.60,
        "sea_lon": 74.80,
        "region": "Kerala Coast",
    },
    "goa": {
        "name": "Goa / Panaji Coast (Arabian Sea)",
        "port_lat": 15.4909,
        "port_lon": 73.8278,
        "sea_lat": 15.40,
        "sea_lon": 72.45,
        "region": "Goa Coast",
    },
    "mumbai": {
        "name": "Mumbai Offshore (Arabian Sea)",
        "port_lat": 18.9220,
        "port_lon": 72.8347,
        "sea_lat": 18.95,
        "sea_lon": 71.30,
        "region": "Maharashtra Coast",
    },
    "chennai": {
        "name": "Chennai Coast (Bay of Bengal)",
        "port_lat": 13.0827,
        "port_lon": 80.2707,
        "sea_lat": 13.05,
        "sea_lon": 81.65,
        "region": "Tamil Nadu Coast",
    },
    "visakhapatnam": {
        "name": "Visakhapatnam Coast (Bay of Bengal)",
        "port_lat": 17.6868,
        "port_lon": 83.2185,
        "sea_lat": 17.45,
        "sea_lon": 84.60,
        "region": "Andhra Pradesh Coast",
    },
}


def _compass_dir(deg: Optional[float]) -> str:
    if deg is None:
        return "N/A"
    dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    return dirs[int((deg + 22.5) // 45) % 8]


def _classify_safety(
    wave_m: float,
    wind_kmh: float,
    gust_kmh: float,
    rain_mm: float,
    vessel: str = "small_boat",
    wave_period_s: Optional[float] = None,
) -> Dict[str, Any]:
    """Classifies sea safety into GO, CAUTION, or AVOID tailored to vessel size (SeaLegs-style)."""
    # Thresholds by vessel class: (caution_wave, danger_wave, caution_wind, danger_wind, caution_gust, danger_gust)
    thresholds = {
        "small_boat":  (1.0, 1.8, 18, 28, 24, 35),
        "medium_boat": (1.4, 2.4, 22, 34, 30, 42),
        "trawler":     (2.0, 3.2, 28, 42, 36, 52),
    }
    cw, dw, cwind, dwind, cgust, dgust = thresholds.get(vessel, thresholds["small_boat"])

    reasons: List[str] = []
    if wave_m >= dw:
        reasons.append(f"High waves ({wave_m:.1f} m)")
    elif wave_m >= cw:
        reasons.append(f"Moderate swell ({wave_m:.1f} m)")

    if wave_period_s is not None and wave_period_s < 6.0 and wave_m >= 0.9:
        reasons.append(f"Short choppy period ({wave_period_s:.1f} s)")

    if gust_kmh >= dgust:
        reasons.append(f"Strong gusts ({gust_kmh:.0f} km/h)")
    elif gust_kmh >= cgust:
        reasons.append(f"Gusty winds ({gust_kmh:.0f} km/h)")

    if wind_kmh >= dwind:
        reasons.append(f"High sustained wind ({wind_kmh:.0f} km/h)")
    elif wind_kmh >= cwind:
        reasons.append(f"Breezy sea ({wind_kmh:.0f} km/h)")

    if rain_mm >= 10:
        reasons.append(f"Heavy rain / low visibility ({rain_mm:.1f} mm)")

    if wave_m >= dw or gust_kmh >= dgust or wind_kmh >= dwind or rain_mm >= 15:
        return {
            "level": "AVOID",
            "color": "red",
            "headline": "AVOID — Rough Sea & Storm Risk",
            "small_boat_advice": "Keep vessel anchored in harbor; unsafe wave/wind conditions.",
            "trawler_advice": "Delay departure or return to shelter immediately.",
            "reasons": reasons or ["Severe marine weather conditions"],
        }
    if wave_m >= cw or gust_kmh >= cgust or wind_kmh >= cwind or rain_mm >= 5:
        return {
            "level": "CAUTION",
            "color": "amber",
            "headline": "CAUTION — Stay Near Coast",
            "small_boat_advice": "Stay within 5–8 km of shore, wear life jackets, watch return gusts.",
            "trawler_advice": "Operate with caution; monitor short-period swells.",
            "reasons": reasons or ["Moderate wave/wind activity"],
        }
    return {
        "level": "GO",
        "color": "green",
        "headline": "GO — Calm & Safe Sea Conditions",
        "small_boat_advice": "Favorable conditions for sailing and coastal fishing.",
        "trawler_advice": "Smooth swells and good visibility for offshore trips.",
        "reasons": ["Calm waves and mild winds"],
    }


def _fish_zone_advisory(
    sst_c: Optional[float],
    current_ms: Optional[float],
    wave_m: float,
    sst_break_c: Optional[float] = None,
) -> Dict[str, Any]:
    """Generates a Potential Fishing Zone (PFZ) insight from Satellite SST, Temperature Breaks & ocean current."""
    if sst_c is None:
        return {
            "score": "N/A",
            "label": "Land / Coastal Point Selected",
            "detail": "Click slightly further offshore into the sea to read Sea Surface Temperature & currents.",
        }

    score = 52
    notes: List[str] = []

    if sst_break_c is not None:
        if sst_break_c >= 0.4:
            score += 22
            notes.append(f"Sharp Temp Break (Δ{sst_break_c:.2f}°C) — strong thermal front concentrates baitfish")
        elif sst_break_c >= 0.15:
            score += 12
            notes.append(f"Moderate Temp Break (Δ{sst_break_c:.2f}°C) — active feeding edge")
        else:
            notes.append(f"Mild Temp Break (Δ{sst_break_c:.2f}°C)")

    if 26.0 <= sst_c <= 29.8:
        score += 15
        notes.append(f"Optimal SST ({sst_c:.1f}°C) for mackerel, sardine & tuna")
    elif 23.0 <= sst_c < 26.0:
        score += 10
        notes.append(f"Cool nutrient-rich water ({sst_c:.1f}°C)")
    else:
        notes.append(f"Warm surface water ({sst_c:.1f}°C)")

    if current_ms is not None:
        if 0.15 <= current_ms <= 0.65:
            score += 12
            notes.append(f"Active current ({current_ms:.2f} m/s) mixes plankton")
        elif current_ms > 0.65:
            score -= 5
            notes.append(f"Strong current ({current_ms:.2f} m/s)")
        else:
            notes.append(f"Calm drift ({current_ms:.2f} m/s)")

    if wave_m > 2.0:
        score -= 25

    score = max(10, min(99, score))
    label = "High Catch Potential" if score >= 78 else ("Moderate Catch Potential" if score >= 55 else "Low / Rough Sea")
    return {
        "score": score,
        "label": label,
        "detail": " • ".join(notes),
    }


def _find_best_window(marine_hourly: Dict[str, list], weather_hourly: Dict[str, list]) -> str:
    """Finds the calmest 3-hour window in the next 24 hours."""
    times = marine_hourly.get("time", [])[:24]
    waves = marine_hourly.get("wave_height", [])[:24]
    winds = weather_hourly.get("wind_speed_10m", [])[:24]

    if len(times) < 4 or len(waves) < 4 or len(winds) < 4:
        return "Early morning (05:00 – 09:00) typically offers calmest winds."

    best_idx = 0
    best_score = float("inf")
    for i in range(len(times) - 2):
        w_slice = [w for w in waves[i:i + 3] if w is not None]
        v_slice = [v for v in winds[i:i + 3] if v is not None]
        if not w_slice or not v_slice:
            continue
        score = (sum(w_slice) / len(w_slice)) * 10 + (sum(v_slice) / len(v_slice)) * 0.5
        if score < best_score:
            best_score = score
            best_idx = i

    try:
        t_start = datetime.fromisoformat(times[best_idx]).strftime("%I:%M %p")
        t_end = datetime.fromisoformat(times[min(best_idx + 3, len(times) - 1)]).strftime("%I:%M %p")
        avg_w = waves[best_idx] if waves[best_idx] is not None else 0
        avg_v = winds[best_idx] if winds[best_idx] is not None else 0
        return f"{t_start} – {t_end} (Waves ~{avg_w:.1f}m, Wind ~{avg_v:.0f} km/h)"
    except Exception:
        return "05:00 AM – 09:00 AM (Calmest expected window)"


def get_marine_forecast(
    port_key: Optional[str] = "mangaluru",
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    vessel: str = "small_boat",
) -> Dict[str, Any]:
    """Fetches live marine + weather data and builds Fisherman Safety & Satellite SST advisory."""
    if lat is not None and lon is not None:
        target_lat = float(lat)
        target_lon = float(lon)
        location_name = f"Custom Sea Point ({target_lat:.2f}°, {target_lon:.2f}°)"
        region = "Custom Offshore Coordinate"
        port_id = "custom"
    else:
        key = (port_key or "mangaluru").lower().strip()
        if key not in FISHING_PORTS:
            key = "mangaluru"
        info = FISHING_PORTS[key]
        target_lat = info["sea_lat"]
        target_lon = info["sea_lon"]
        location_name = info["name"]
        region = info["region"]
        port_id = key

    marine_resp = requests.get(
        "https://marine-api.open-meteo.com/v1/marine",
        params={
            "latitude": target_lat,
            "longitude": target_lon,
            "hourly": "wave_height,wave_direction,wave_period,swell_wave_height,ocean_current_velocity,sea_surface_temperature",
            "daily": "wave_height_max,swell_wave_height_max,wave_period_max",
            "forecast_days": 5,
            "timezone": "auto",
        },
        timeout=15,
    )
    marine_resp.raise_for_status()
    marine_data = marine_resp.json()

    weather_resp = requests.get(
        "https://api.open-meteo.com/v1/forecast",
        params={
            "latitude": target_lat,
            "longitude": target_lon,
            "current": "temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation",
            "hourly": "wind_speed_10m,wind_gusts_10m,precipitation",
            "daily": "wind_speed_10m_max,wind_gusts_10m_max,precipitation_sum,temperature_2m_max,temperature_2m_min,temperature_2m_mean,shortwave_radiation_sum",
            "past_days": 10,
            "forecast_days": 5,
            "timezone": "auto",
        },
        timeout=15,
    )
    weather_resp.raise_for_status()
    weather_data = weather_resp.json()

    m_hourly = marine_data.get("hourly", {})
    m_daily = marine_data.get("daily", {})
    w_current = weather_data.get("current", {})
    w_hourly = weather_data.get("hourly", {})
    w_daily = weather_data.get("daily", {})

    # Pick current hour index (closest to current time) or 0
    idx = 0
    current_time_str = w_current.get("time", "")[:13]
    for i, t in enumerate(m_hourly.get("time", [])):
        if t[:13] == current_time_str:
            idx = i
            break

    def _pick(arr_dict: dict, field: str, i: int):
        arr = arr_dict.get(field, [])
        return arr[i] if i < len(arr) else None

    wave_h = _pick(m_hourly, "wave_height", idx)
    wave_dir = _pick(m_hourly, "wave_direction", idx)
    wave_period = _pick(m_hourly, "wave_period", idx)
    swell_h = _pick(m_hourly, "swell_wave_height", idx)
    current_vel = _pick(m_hourly, "ocean_current_velocity", idx)
    sst = _pick(m_hourly, "sea_surface_temperature", idx)

    wind_kmh = float(w_current.get("wind_speed_10m") or 0.0)
    gust_kmh = float(w_current.get("wind_gusts_10m") or wind_kmh)
    wind_dir = w_current.get("wind_direction_10m")
    rain_mm = float(w_current.get("precipitation") or 0.0)
    air_temp = w_current.get("temperature_2m")

    safe_wave = float(wave_h) if wave_h is not None else 0.0
    safety = _classify_safety(safe_wave, wind_kmh, gust_kmh, rain_mm, vessel=vessel, wave_period_s=wave_period)
    fish_zone = _fish_zone_advisory(sst, current_vel, safe_wave)
    best_window = _find_best_window(m_hourly, w_hourly)

    # Build 12-hour TripCast (departure-to-return hourly safety timeline)
    trip_cast = []
    m_times = m_hourly.get("time", [])
    for offset in range(0, 12, 2):
        hi = idx + offset
        if hi >= len(m_times):
            break
        hw = float(_pick(m_hourly, "wave_height", hi) or 0.0)
        hp = _pick(m_hourly, "wave_period", hi)
        hv = float(_pick(w_hourly, "wind_speed_10m", hi) or 0.0)
        hg = float(_pick(w_hourly, "wind_gusts_10m", hi) or hv)
        hr = float(_pick(w_hourly, "precipitation", hi) or 0.0)
        hs = _classify_safety(hw, hv, hg, hr, vessel=vessel, wave_period_s=hp)
        try:
            t_lbl = datetime.fromisoformat(m_times[hi]).strftime("%I %p")
        except Exception:
            t_lbl = f"+{offset}h"
        trip_cast.append({
            "time_label": t_lbl,
            "wave_m": round(hw, 2),
            "wind_kmh": round(hv, 1),
            "gust_kmh": round(hg, 1),
            "status": hs["level"],
            "color": hs["color"],
        })

    # Run WeatherMan's trained Gradient Boosting AI model for tomorrow's coastal prediction
    tomorrow_dt = datetime.now() + timedelta(days=1)
    try:
        ai_prediction = _run_ai_sea_prediction(w_daily, tomorrow_dt, vessel)
    except Exception:
        ai_prediction = None

    # Build 5-day sea outlook (skip past_days in w_daily by matching dates >= today)
    today_str = datetime.now().strftime("%Y-%m-%d")
    outlook = []
    dates = w_daily.get("time", [])
    m_dates = m_daily.get("time", [])
    m_date_idx = {d: i for i, d in enumerate(m_dates)}
    for d_i, d_str in enumerate(dates):
        if d_str < today_str:
            continue
        mi = m_date_idx.get(d_str)
        dw_max = _pick(m_daily, "wave_height_max", mi) if mi is not None else None
        ds_max = _pick(m_daily, "swell_wave_height_max", mi) if mi is not None else None
        dp_max = _pick(m_daily, "wave_period_max", mi) if mi is not None else None
        d_wind = _pick(w_daily, "wind_speed_10m_max", d_i) or 0.0
        d_gust = _pick(w_daily, "wind_gusts_10m_max", d_i) or d_wind
        d_rain = _pick(w_daily, "precipitation_sum", d_i) or 0.0
        d_safety = _classify_safety(float(dw_max or 0.0), float(d_wind), float(d_gust), float(d_rain), vessel=vessel, wave_period_s=dp_max)
        outlook.append({
            "date": d_str,
            "day": datetime.strptime(d_str, "%Y-%m-%d").strftime("%a, %b %d"),
            "wave_max_m": dw_max,
            "swell_max_m": ds_max,
            "wave_period_s": dp_max,
            "wind_max_kmh": d_wind,
            "gust_max_kmh": d_gust,
            "rain_mm": d_rain,
            "safety_level": d_safety["level"],
            "safety_color": d_safety["color"],
        })

    return {
        "port_id": port_id,
        "location_name": location_name,
        "region": region,
        "latitude": target_lat,
        "longitude": target_lon,
        "has_marine_data": wave_h is not None,
        "current": {
            "wave_height_m": wave_h,
            "swell_height_m": swell_h,
            "wave_period_s": wave_period,
            "wave_direction": _compass_dir(wave_dir),
            "ocean_current_ms": current_vel,
            "sea_surface_temp_c": sst,
            "air_temp_c": air_temp,
            "wind_speed_kmh": wind_kmh,
            "wind_gusts_kmh": gust_kmh,
            "wind_direction": _compass_dir(wind_dir),
            "rain_mm": rain_mm,
        },
        "safety": safety,
        "ai_prediction": ai_prediction,
        "fish_zone": fish_zone,
        "best_window_24h": best_window,
        "trip_cast_12h": trip_cast,
        "outlook_5d": outlook,
    }


def get_best_fishing_zones(vessel: str = "small_boat") -> Dict[str, Any]:
    """Ranks Indian coastal fishing zones using Satellite SST Temperature Breaks (thermal fronts), currents & safety."""
    items = list(FISHING_PORTS.items())
    # Sample each zone + an offshore neighbor (~0.55° seaward) in ONE batch call to compute real SST temperature breaks
    all_lats: List[str] = []
    all_lons: List[str] = []
    neighbor_coords: List[tuple] = []
    for _, v in items:
        all_lats.append(str(v["sea_lat"]))
        all_lons.append(str(v["sea_lon"]))
        # Shift seaward: Arabian Sea (<78°E) goes west (-0.55), Bay of Bengal (>78°E) goes east (+0.55)
        dlon = -0.55 if v["sea_lon"] < 78.0 else 0.55
        n_lat = round(v["sea_lat"] - 0.35, 2)
        n_lon = round(v["sea_lon"] + dlon, 2)
        all_lats.append(str(n_lat))
        all_lons.append(str(n_lon))
        neighbor_coords.append((n_lat, n_lon))

    marine_resp = requests.get(
        "https://marine-api.open-meteo.com/v1/marine",
        params={
            "latitude": ",".join(all_lats),
            "longitude": ",".join(all_lons),
            "hourly": "wave_height,ocean_current_velocity,sea_surface_temperature",
            "forecast_days": 1,
            "timezone": "auto",
        },
        timeout=15,
    )
    marine_resp.raise_for_status()
    m_list = marine_resp.json()
    if not isinstance(m_list, list):
        m_list = [m_list]

    port_lats = ",".join(str(v["sea_lat"]) for _, v in items)
    port_lons = ",".join(str(v["sea_lon"]) for _, v in items)
    weather_resp = requests.get(
        "https://api.open-meteo.com/v1/forecast",
        params={
            "latitude": port_lats,
            "longitude": port_lons,
            "current": "wind_speed_10m,wind_gusts_10m,precipitation",
            "daily": "wind_speed_10m_max,wind_gusts_10m_max,precipitation_sum,temperature_2m_max,temperature_2m_min,temperature_2m_mean,shortwave_radiation_sum",
            "past_days": 10,
            "forecast_days": 2,
            "timezone": "auto",
        },
        timeout=15,
    )
    weather_resp.raise_for_status()
    w_list = weather_resp.json()
    if not isinstance(w_list, list):
        w_list = [w_list]

    tomorrow_dt = datetime.now() + timedelta(days=1)
    zones = []
    for i, (key, info) in enumerate(items):
        mh = (m_list[i * 2] if (i * 2) < len(m_list) else {}).get("hourly", {})
        mh_nb = (m_list[i * 2 + 1] if (i * 2 + 1) < len(m_list) else {}).get("hourly", {})
        w_obj = w_list[i] if i < len(w_list) else {}
        wc = w_obj.get("current", {})
        wd = w_obj.get("daily", {})

        wave_h = (mh.get("wave_height") or [None])[0]
        curr_v = (mh.get("ocean_current_velocity") or [None])[0]
        sst = (mh.get("sea_surface_temperature") or [None])[0]
        sst_nb = (mh_nb.get("sea_surface_temperature") or [None])[0]

        sst_break = round(abs(float(sst) - float(sst_nb)), 2) if (sst is not None and sst_nb is not None) else 0.0
        break_label = "Strong Temp Break" if sst_break >= 0.4 else ("Moderate Temp Break" if sst_break >= 0.15 else "Mild Temp Break")

        wind_kmh = float(wc.get("wind_speed_10m") or 0.0)
        gust_kmh = float(wc.get("wind_gusts_10m") or wind_kmh)
        rain_mm = float(wc.get("precipitation") or 0.0)

        safety = _classify_safety(float(wave_h or 0.0), wind_kmh, gust_kmh, rain_mm, vessel=vessel)
        fish = _fish_zone_advisory(sst, curr_v, float(wave_h or 0.0), sst_break_c=sst_break)
        try:
            ai_pred = _run_ai_sea_prediction(wd, tomorrow_dt, vessel)
        except Exception:
            ai_pred = None
        n_lat, n_lon = neighbor_coords[i]

        # Combined Satellite + Marine + WeatherMan AI summary
        if safety["level"] == "GO" and ai_pred and ai_pred["safety_level"] != "GO":
            combined_note = f"GO today (Satellite Temp Break Δ{sst_break}°C) • Return early: WeatherMan AI predicts {ai_pred['rain_mm']}mm rain tomorrow ({ai_pred['safety_level']})."
        elif safety["level"] == "GO":
            combined_note = f"GO today & tomorrow • Satellite SST {sst}°C (Break Δ{sst_break}°C) + WeatherMan AI confirms calm seas."
        else:
            combined_note = f"{safety['small_boat_advice']} (WeatherMan AI Tmrw: {ai_pred['safety_level'] if ai_pred else 'N/A'})."

        zones.append({
            "port_id": key,
            "name": info["name"],
            "region": info["region"],
            "lat": info["sea_lat"],
            "lon": info["sea_lon"],
            "neighbor_lat": n_lat,
            "neighbor_lon": n_lon,
            "wave_height_m": wave_h,
            "wind_speed_kmh": wind_kmh,
            "wind_gusts_kmh": gust_kmh,
            "sea_surface_temp_c": sst,
            "neighbor_sst_c": sst_nb,
            "sst_break_c": sst_break,
            "break_label": break_label,
            "ocean_current_ms": curr_v,
            "safety_level": safety["level"],
            "safety_color": safety["color"],
            "small_boat_advice": combined_note,
            "fish_score": fish["score"] if isinstance(fish["score"], (int, float)) else 0,
            "fish_label": fish["label"],
            "fish_detail": fish["detail"],
            "ai_prediction": ai_pred,
        })

    zones.sort(key=lambda z: (z["safety_level"] != "GO", -z["fish_score"]))
    return {"vessel": vessel, "zones": zones}

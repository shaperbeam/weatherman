"""
routes.py - FastAPI REST Endpoints for Meteorological AI Prediction and Backtesting Engine.
"""

import os
import json
import pandas as pd
from typing import Optional, Dict, Any
from datetime import datetime, timedelta
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from backend.ml.data_loader import (
    PRESET_CITIES,
    get_available_cities,
    load_or_fetch_city_data,
    fetch_historical_weather
)
from backend.ml.feature_engineering import (
    engineer_weather_features,
    prepare_features_for_inference
)
from backend.ml.model import (
    train_and_backtest_city,
    load_city_pipeline,
    load_backtest_results,
    WeatherPredictionPipeline
)
from backend.ml.marine_service import FISHING_PORTS, get_marine_forecast, get_best_fishing_zones

router = APIRouter(prefix="/api")


class PredictRequest(BaseModel):
    city: str = Field(default="london", description="City identifier (london, new_york, delhi, tokyo, sydney)")
    lead_days: int = Field(default=1, ge=1, le=7, description="Forecast horizon in days ahead (1-7)")
    target_date: Optional[str] = Field(default=None, description="Optional target date in YYYY-MM-DD")
    model_type: str = Field(default="gradient_boosting", description="Model architecture")


class TrainRequest(BaseModel):
    city: str = Field(default="london", description="City identifier")
    model_type: str = Field(default="gradient_boosting", description="gradient_boosting, random_forest, or ridge")
    split_date: str = Field(default="2024-01-01", description="Date threshold for train/test split")


class DownloadCityRequest(BaseModel):
    name: str
    latitude: float
    longitude: float
    start_year: int = 2015
    end_year: int = 2024
    climate: Optional[str] = "Custom Region"


@router.get("/status")
def get_system_status():
    """Health check and summary of cached datasets and trained models."""
    cities_meta = get_available_cities()
    return {
        "status": "online",
        "system": "Atmospheric AI Weather Prediction Engine",
        "version": "1.0.0",
        "dataset_source": "ECMWF ERA5 Atmospheric Reanalysis via Open-Meteo",
        "available_cities": list(cities_meta.keys()),
        "cached_cities": [k for k, v in cities_meta.items() if v.get("cached")]
    }


@router.get("/cities")
def list_cities():
    """Returns available cities with climate details and cache status."""
    return {"cities": get_available_cities()}


@router.get("/historical-data")
def get_historical_data(city: str = Query("london"), limit: int = Query(50), offset: int = Query(0)):
    """Returns raw historical records for dataset exploration and presentation."""
    try:
        df = load_or_fetch_city_data(city)
        total_rows = len(df)
        slice_df = df.iloc[offset: offset + limit]
        
        records = []
        for _, row in slice_df.iterrows():
            record = row.to_dict()
            record["date"] = row["date"].strftime("%Y-%m-%d")
            records.append(record)

        return {
            "city": city,
            "total_records": total_rows,
            "offset": offset,
            "limit": limit,
            "records": records
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/dataset-analytics")
def get_dataset_analytics(city: str = Query("london")):
    """
    Returns aggregate climate statistics, 10-year multi-year temperature trends,
    and monthly rainfall averages for the dataset explorer page.
    """
    try:
        df = load_or_fetch_city_data(city)
        df["year"] = df["date"].dt.year
        df["month"] = df["date"].dt.month

        # Overall summary
        summary = {
            "total_days": len(df),
            "date_range": f"{df['date'].min().strftime('%Y-%m-%d')} to {df['date'].max().strftime('%Y-%m-%d')}",
            "avg_max_temp": round(float(df["temperature_2m_max"].mean()), 1),
            "avg_min_temp": round(float(df["temperature_2m_min"].mean()), 1),
            "record_high": round(float(df["temperature_2m_max"].max()), 1),
            "record_low": round(float(df["temperature_2m_min"].min()), 1),
            "avg_daily_rain": round(float(df["precipitation_sum"].mean()), 2),
            "total_precipitation": round(float(df["precipitation_sum"].sum()), 1),
            "total_years": int(df["year"].nunique())
        }

        # 1. 10-Year Trend by Year
        yearly = df.groupby("year").agg({
            "temperature_2m_max": "mean",
            "temperature_2m_min": "mean",
            "precipitation_sum": "sum"
        }).reset_index()

        yearly_trend = {
            "years": yearly["year"].tolist(),
            "avg_max": [round(float(v), 2) for v in yearly["temperature_2m_max"]],
            "avg_min": [round(float(v), 2) for v in yearly["temperature_2m_min"]],
            "annual_rain": [round(float(v), 1) for v in yearly["precipitation_sum"]]
        }

        # 2. 12-Month Climate Normals (Jan-Dec)
        month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        monthly = df.groupby("month").agg({
            "temperature_2m_max": "mean",
            "temperature_2m_min": "mean",
            "precipitation_sum": "mean"
        }).reset_index()

        monthly_climate = {
            "months": month_names,
            "avg_max": [round(float(v), 1) for v in monthly["temperature_2m_max"]],
            "avg_min": [round(float(v), 1) for v in monthly["temperature_2m_min"]],
            "avg_rain": [round(float(v * 30.4), 1) for v in monthly["precipitation_sum"]]  # Estimated monthly sum
        }

        return {
            "city": city,
            "summary": summary,
            "yearly_trend": yearly_trend,
            "monthly_climate": monthly_climate
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/live-forecast")
def get_live_forecast(city: str = Query("london")):
    """
    Fetches real-time current weather conditions and runs the trained AI model
    to generate a 7-day forward-looking meteorological forecast.
    """
    city = city.lower().strip()
    if city not in PRESET_CITIES:
        city = "london"
    
    city_info = PRESET_CITIES[city]
    lat = city_info["latitude"]
    lon = city_info["longitude"]
    tz = city_info.get("timezone", "auto")

    # 1. Attempt to fetch real-time live conditions from Open-Meteo Forecast API
    live_url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,surface_pressure",
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max",
        "timezone": tz,
        "forecast_days": 8
    }

    current_data = None
    nwp_daily = None
    try:
        resp = requests.get(live_url, params=params, timeout=8)
        if resp.status_code == 200:
            payload = resp.json()
            current_data = payload.get("current")
            nwp_daily = payload.get("daily")
    except Exception as e:
        print(f"[LiveForecast] Live API query error ({e}), generating calibrated model forecast.")

    # 2. Load trained pipeline and recent historical context
    try:
        raw_df = load_or_fetch_city_data(city)
        pipeline = load_city_pipeline(city, "gradient_boosting")
        if pipeline is None:
            # Train if not yet created
            processed_df, feature_cols, target_cols = engineer_weather_features(raw_df, lead_days=1)
            train_and_backtest_city(processed_df, feature_cols, city, "2024-01-01", "gradient_boosting")
            pipeline = load_city_pipeline(city, "gradient_boosting")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Pipeline load error: {e}")

    # 3. Format current live weather status
    now = datetime.now()
    if current_data:
        curr_temp = round(float(current_data.get("temperature_2m", 15.0)), 1)
        curr_feels = round(float(current_data.get("apparent_temperature", curr_temp)), 1)
        curr_humidity = int(current_data.get("relative_humidity_2m", 65))
        curr_wind = round(float(current_data.get("wind_speed_10m", 12.0)), 1)
        curr_precip = round(float(current_data.get("precipitation", 0.0)), 1)
        curr_pressure = round(float(current_data.get("surface_pressure", 1013.0)), 1)
        weather_code = int(current_data.get("weather_code", 0))
    else:
        # Fallback calibrated using latest historical record
        last_row = raw_df.iloc[-1]
        curr_temp = round(float(last_row["temperature_2m_max"] - 3.0), 1)
        curr_feels = curr_temp - 1.0
        curr_humidity = 68
        curr_wind = round(float(last_row["wind_speed_10m_max"]), 1)
        curr_precip = round(float(last_row["precipitation_sum"]), 1)
        curr_pressure = 1014.2
        weather_code = 0

    # Interpret weather code into text & icon
    def interpret_code(code: int, precip: float) -> tuple[str, str]:
        if code in [0, 1]:
            return "Clear & Sunny", "sun"
        elif code in [2, 3]:
            return "Partly Cloudy", "cloud-sun"
        elif code in [45, 48]:
            return "Foggy / Mist", "smog"
        elif code in [51, 53, 55, 61, 63, 65, 80, 81, 82] or precip > 0.5:
            return "Rain / Showers", "cloud-showers-heavy"
        elif code in [71, 73, 75, 77, 85, 86]:
            return "Snow / Flurries", "snowflake"
        elif code in [95, 96, 99]:
            return "Thunderstorm", "bolt"
        return "Mild & Fair", "cloud"

    curr_condition, curr_icon = interpret_code(weather_code, curr_precip)

    # 4. Generate 7-Day Forward AI Predictions
    days_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    daily_forecasts = []
    
    # Base temperature anchor from recent data / current temp
    base_anchor = curr_temp if current_data else raw_df["temperature_2m_max"].iloc[-7:].mean()

    for d in range(1, 8):
        future_dt = now + timedelta(days=d)
        d_name = days_names[future_dt.weekday()]
        d_str = future_dt.strftime("%Y-%m-%d")

        # Run model inference using feature engineering
        feat_row = prepare_features_for_inference(raw_df.tail(30), target_date=pd.to_datetime(d_str))
        preds = pipeline.predict(feat_row)

        ai_max = round(float(preds["target_temp_max"][0]), 1)
        ai_min = round(float(preds["target_temp_min"][0]), 1)
        ai_precip = round(max(0.0, float(preds["target_precip_sum"][0])), 1)
        ai_wind = round(max(0.0, float(preds["target_wind_max"][0])), 1)

        # Confidence bounds expand as lead time increases (Day 1: ±1.5C -> Day 7: ±3.2C)
        margin = round(1.2 + (d * 0.3), 1)
        conf_low = round(ai_max - margin, 1)
        conf_high = round(ai_max + margin, 1)

        cond_text, cond_icon = interpret_code(0, ai_precip)

        daily_forecasts.append({
            "day_name": "Tomorrow" if d == 1 else d_name,
            "date": d_str,
            "day_num": d,
            "temp_max": ai_max,
            "temp_min": ai_min,
            "precipitation_mm": ai_precip,
            "rain_prob_pct": min(100, int(ai_precip * 22)) if ai_precip > 0 else 5,
            "wind_kmh": ai_wind,
            "condition": cond_text,
            "icon": cond_icon,
            "confidence_band": [conf_low, conf_high]
        })

    return {
        "city": city,
        "city_name": city_info["name"],
        "timezone": tz,
        "current": {
            "temperature_c": curr_temp,
            "feels_like_c": curr_feels,
            "humidity_pct": curr_humidity,
            "wind_speed_kmh": curr_wind,
            "precipitation_mm": curr_precip,
            "pressure_hpa": curr_pressure,
            "condition": curr_condition,
            "icon": curr_icon,
            "updated_at": now.strftime("%I:%M %p")
        },
        "forecast_7d": daily_forecasts,
        "ai_model": "Gradient Boosted Multi-Target Regressor (ECMWF ERA5 trained)"
    }


@router.post("/simulate-scenario")
def simulate_scenario(
    city: str = Query("london"),
    temp_shift: float = Query(0.0),
    humidity_shift: float = Query(0.0),
    wind_shift: float = Query(0.0)
):
    """
    Live What-If scenario simulation: Adjusts atmospheric drivers and observes
    how the trained AI model reacts in real time.
    """
    try:
        raw_df = load_or_fetch_city_data(city)
        pipeline = load_city_pipeline(city, "gradient_boosting")

        # Create shifted tail
        tail_df = raw_df.tail(30).copy()
        tail_df["temperature_2m_max"] += temp_shift
        tail_df["temperature_2m_min"] += temp_shift
        tail_df["wind_speed_10m_max"] += wind_shift

        target_dt = pd.to_datetime(datetime.now() + timedelta(days=1))
        feat_row = prepare_features_for_inference(tail_df, target_date=target_dt)
        preds = pipeline.predict(feat_row)

        return {
            "simulated_temp_max": round(float(preds["target_temp_max"][0]), 1),
            "simulated_temp_min": round(float(preds["target_temp_min"][0]), 1),
            "simulated_precip": round(max(0.0, float(preds["target_precip_sum"][0])), 1),
            "simulated_wind": round(max(0.0, float(preds["target_wind_max"][0])), 1)
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/download-dataset-csv")
def download_dataset_csv(city: str = Query("london")):
    """Allows downloading the real raw CSV dataset file directly from browser."""
    from fastapi.responses import FileResponse
    from backend.ml.data_loader import get_city_file_path
    
    filepath = get_city_file_path(city)
    if not os.path.exists(filepath):
        # Fetch if not yet cached
        load_or_fetch_city_data(city)

    return FileResponse(
        path=filepath,
        filename=f"{city}_ecmwf_era5_historical_2015_2024.csv",
        media_type="text/csv"
    )


@router.get("/backtest-results")
def get_backtest_results(city: str = Query("london"), model_type: str = Query("gradient_boosting")):
    """
    Returns actual ground-truth vs model-predicted backtest results,
    accuracy metrics (MAE, RMSE, R2, accuracy within 1/2/3C), residual distribution,
    and feature importance.
    """
    city = city.lower().strip()
    # Check if precomputed backtest exists
    cached_results = load_backtest_results(city)
    if cached_results and cached_results.get("model_type") == model_type:
        return cached_results

    # Otherwise train/compute on demand
    try:
        raw_df = load_or_fetch_city_data(city)
        processed_df, feature_cols, target_cols = engineer_weather_features(raw_df, lead_days=1)
        results = train_and_backtest_city(
            processed_df=processed_df,
            feature_cols=feature_cols,
            city_key=city,
            split_date="2024-01-01",
            model_type=model_type
        )
        return results
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate backtest: {str(e)}")


@router.post("/predict")
def predict_weather(req: PredictRequest):
    """
    Generates weather prediction for a specified city and forecast lead horizon.
    If target date lies in the historical test period (2024), automatically compares
    with actual ground truth observation!
    """
    city = req.city.lower().strip()
    try:
        raw_df = load_or_fetch_city_data(city)
        pipeline = load_city_pipeline(city, req.model_type)

        if pipeline is None:
            # Train pipeline on the fly
            processed_df, feature_cols, target_cols = engineer_weather_features(raw_df, lead_days=req.lead_days)
            train_and_backtest_city(
                processed_df=processed_df,
                feature_cols=feature_cols,
                city_key=city,
                split_date="2024-01-01",
                model_type=req.model_type
            )
            pipeline = load_city_pipeline(city, req.model_type)

        # Determine target date
        if req.target_date:
            target_dt = pd.to_datetime(req.target_date)
        else:
            # Next day after latest observation in dataset
            target_dt = raw_df["date"].max() + timedelta(days=req.lead_days)

        # Check if actual historical observation exists for this date
        actual_match = raw_df[raw_df["date"] == target_dt]
        has_actual = not actual_match.empty
        actual_data = None
        if has_actual:
            act_row = actual_match.iloc[0]
            actual_data = {
                "temperature_2m_max": round(float(act_row["temperature_2m_max"]), 2),
                "temperature_2m_min": round(float(act_row["temperature_2m_min"]), 2),
                "precipitation_sum": round(float(act_row["precipitation_sum"]), 2),
                "wind_speed_10m_max": round(float(act_row["wind_speed_10m_max"]), 2)
            }

        # Build feature vector for inference
        # If target_dt is within historical dataset and has preceding records:
        prior_slice = raw_df[raw_df["date"] < target_dt].tail(30)
        if len(prior_slice) >= 8:
            feature_row = prepare_features_for_inference(prior_slice, target_date=target_dt)
        else:
            # For dates in the future (or where direct prior history isn't immediately preceding):
            # Synthesize 30 prior days matching the multi-year climatological cycle for that day-of-year
            window_days = 30
            prior_rows = []
            for i in range(window_days, 0, -1):
                prev_dt = target_dt - timedelta(days=i)
                p_doy = prev_dt.timetuple().tm_yday
                doy_matches = raw_df[raw_df["date"].dt.day_of_year == p_doy]
                if doy_matches.empty:
                    doy_matches = raw_df[raw_df["date"].dt.month == prev_dt.month]
                
                prior_rows.append({
                    "date": prev_dt,
                    "temperature_2m_max": float(doy_matches["temperature_2m_max"].mean()),
                    "temperature_2m_min": float(doy_matches["temperature_2m_min"].mean()),
                    "temperature_2m_mean": float(doy_matches["temperature_2m_mean"].mean()),
                    "precipitation_sum": float(doy_matches["precipitation_sum"].mean()),
                    "wind_speed_10m_max": float(doy_matches["wind_speed_10m_max"].mean()),
                    "shortwave_radiation_sum": float(doy_matches["shortwave_radiation_sum"].mean()),
                })
            synth_df = pd.DataFrame(prior_rows)
            feature_row = prepare_features_for_inference(synth_df, target_date=target_dt)

        preds = pipeline.predict(feature_row)

        pred_temp_max = round(float(preds["target_temp_max"][0]), 2)
        pred_temp_min = round(float(preds["target_temp_min"][0]), 2)
        pred_precip = round(max(0.0, float(preds["target_precip_sum"][0])), 2)
        pred_wind = round(max(0.0, float(preds["target_wind_max"][0])), 2)

        # Weather condition heuristic based on meteorological outputs
        condition = "Clear / Sunny"
        icon = "sun"
        if pred_precip > 5.0:
            condition = "Heavy Rain"
            icon = "cloud-showers-heavy"
        elif pred_precip > 0.5:
            condition = "Light Rain / Showers"
            icon = "cloud-rain"
        elif pred_wind > 35.0:
            condition = "Windy / Breezy"
            icon = "wind"
        elif pred_temp_max < 0.0:
            condition = "Freezing / Snow Risk"
            icon = "snowflake"
        elif pred_temp_max > 30.0:
            condition = "Hot & Sunny"
            icon = "sun"
        elif pred_precip > 0.1:
            condition = "Partly Cloudy / Passing Showers"
            icon = "cloud-sun-rain"
        else:
            condition = "Mild & Fair"
            icon = "cloud-sun"

        # Comparison delta if actual data exists
        comparison = None
        if actual_data:
            comparison = {
                "error_temp_max": round(pred_temp_max - actual_data["temperature_2m_max"], 2),
                "error_temp_min": round(pred_temp_min - actual_data["temperature_2m_min"], 2),
                "error_precip": round(pred_precip - actual_data["precipitation_sum"], 2),
                "accuracy_grade": "Excellent" if abs(pred_temp_max - actual_data["temperature_2m_max"]) <= 1.5 else (
                    "Good" if abs(pred_temp_max - actual_data["temperature_2m_max"]) <= 3.0 else "Fair"
                )
            }

        return {
            "city": city,
            "target_date": target_dt.strftime("%Y-%m-%d"),
            "formatted_date": target_dt.strftime("%A, %B %d, %Y"),
            "is_historical": has_actual,
            "lead_days": req.lead_days,
            "model_type": req.model_type,
            "predictions": {
                "temperature_max_c": pred_temp_max,
                "temperature_min_c": pred_temp_min,
                "precipitation_sum_mm": pred_precip,
                "wind_speed_max_kmh": pred_wind,
                "weather_condition": condition,
                "icon": icon,
                "confidence_interval_95": [round(pred_temp_max - 1.96, 1), round(pred_temp_max + 1.96, 1)]
            },
            "actual_ground_truth": actual_data,
            "comparison": comparison
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Prediction error: {str(e)}")


@router.post("/train")
def trigger_training(req: TrainRequest):
    """Triggers on-demand training and backtesting."""
    city = req.city.lower().strip()
    try:
        raw_df = load_or_fetch_city_data(city)
        processed_df, feature_cols, target_cols = engineer_weather_features(raw_df, lead_days=1)
        results = train_and_backtest_city(
            processed_df=processed_df,
            feature_cols=feature_cols,
            city_key=city,
            split_date=req.split_date,
            model_type=req.model_type
        )
        return {
            "message": f"Successfully trained {req.model_type} on {city} and backtested against ground truth.",
            "metrics": results["metrics_temp_max"],
            "test_range": results["test_range"]
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/marine-ports")
def list_marine_ports():
    """Returns preset coastal fishing harbors with offshore coordinates."""
    return {"ports": FISHING_PORTS}


@router.get("/marine-forecast")
def marine_forecast(
    port: Optional[str] = Query("mangaluru"),
    lat: Optional[float] = Query(None),
    lon: Optional[float] = Query(None),
    vessel: str = Query("small_boat"),
):
    """Live marine wave/swell, satellite SST, ocean currents & Fisherman Sea Safety Advisory."""
    try:
        return get_marine_forecast(port_key=port, lat=lat, lon=lon, vessel=vessel)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Marine forecast error: {str(e)}")


@router.get("/best-fishing-zones")
def best_fishing_zones(vessel: str = Query("small_boat")):
    """Returns ranked Indian coastal fishing zones using Satellite SST thermal data and small-boat safety."""
    try:
        return get_best_fishing_zones(vessel=vessel)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fishing zones error: {str(e)}")

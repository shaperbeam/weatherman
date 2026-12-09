"""
data_loader.py - Real Meteorological Dataset Ingestion and Preprocessing.
Fetches real historical weather data from Open-Meteo's ERA5 / ECMWF Archive API
and manages local caching for offline presentation and fast training.
"""

import os
import time
import requests
import pandas as pd
import numpy as np
from datetime import datetime, date
from typing import Dict, Any, Optional

DATA_RAW_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "data", "raw"))

PRESET_CITIES = {
    "london": {
        "name": "London, UK",
        "latitude": 51.5074,
        "longitude": -0.1278,
        "climate": "Temperate Oceanic (Marine)",
        "elevation": 25,
        "timezone": "Europe/London",
        "default": True
    },
    "new_york": {
        "name": "New York, USA",
        "latitude": 40.7128,
        "longitude": -74.0060,
        "climate": "Humid Continental / Coastal",
        "elevation": 10,
        "timezone": "America/New_York",
        "default": False
    },
    "delhi": {
        "name": "Delhi, India",
        "latitude": 28.6139,
        "longitude": 77.2090,
        "climate": "Monsoon-influenced Humid Subtropical",
        "elevation": 216,
        "timezone": "Asia/Kolkata",
        "default": False
    },
    "tokyo": {
        "name": "Tokyo, Japan",
        "latitude": 35.6762,
        "longitude": 139.6503,
        "climate": "Humid Subtropical (Typhoon/Rain Season)",
        "elevation": 40,
        "timezone": "Asia/Tokyo",
        "default": False
    },
    "sydney": {
        "name": "Sydney, Australia",
        "latitude": -33.8688,
        "longitude": 151.2093,
        "climate": "Southern Hemisphere Temperate / Oceanic",
        "elevation": 19,
        "timezone": "Australia/Sydney",
        "default": False
    }
}

DAILY_VARIABLES = [
    "temperature_2m_max",
    "temperature_2m_min",
    "temperature_2m_mean",
    "apparent_temperature_max",
    "apparent_temperature_min",
    "precipitation_sum",
    "rain_sum",
    "precipitation_hours",
    "wind_speed_10m_max",
    "wind_gusts_10m_max",
    "shortwave_radiation_sum",
    "et0_fao_evapotranspiration"
]


def get_city_file_path(city_key: str, start_year: int = 2015, end_year: int = 2024) -> str:
    """Returns local raw CSV file path for given city."""
    os.makedirs(DATA_RAW_DIR, exist_ok=True)
    return os.path.join(DATA_RAW_DIR, f"{city_key}_historical_{start_year}_{end_year}.csv")


def fetch_historical_weather(
    latitude: float,
    longitude: float,
    start_date: str = "2015-01-01",
    end_date: str = "2024-12-31",
    timezone: str = "auto"
) -> pd.DataFrame:
    """
    Fetches real ERA5 historical reanalysis data from Open-Meteo Archive API.
    Does not require an API key; fully open access to verified meteorological records.
    """
    url = "https://archive-api.open-meteo.com/v1/archive"
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "start_date": start_date,
        "end_date": end_date,
        "daily": ",".join(DAILY_VARIABLES),
        "timezone": timezone
    }

    max_retries = 4
    for attempt in range(max_retries):
        try:
            response = requests.get(url, params=params, timeout=35)
            if response.status_code == 429:
                wait_time = (attempt + 1) * 4
                print(f"[DataLoader] Rate limit encountered. Pausing {wait_time}s before retry (attempt {attempt + 1}/{max_retries})...")
                time.sleep(wait_time)
                continue

            response.raise_for_status()
            data = response.json()

            if "daily" not in data:
                raise ValueError(f"API response missing 'daily' section: {data}")

            df = pd.DataFrame(data["daily"])
            df["date"] = pd.to_datetime(df["time"])
            df = df.drop(columns=["time"])
            df = df.sort_values("date").reset_index(drop=True)
            return df
        except requests.exceptions.RequestException as e:
            if attempt == max_retries - 1:
                print(f"[DataLoader] Warning: Could not fetch from Open-Meteo API ({e}).")
                raise
            time.sleep(3)
    raise RuntimeError("Failed to fetch historical weather after multiple attempts.")


def load_or_fetch_city_data(
    city_key: str,
    start_year: int = 2015,
    end_year: int = 2024,
    force_refresh: bool = False
) -> pd.DataFrame:
    """
    Loads historical dataset from local CSV cache or downloads it from Open-Meteo.
    """
    city_key = city_key.lower().strip()
    if city_key not in PRESET_CITIES:
        raise ValueError(f"Unknown city '{city_key}'. Choose from: {list(PRESET_CITIES.keys())}")

    filepath = get_city_file_path(city_key, start_year, end_year)

    if os.path.exists(filepath) and not force_refresh:
        df = pd.read_csv(filepath)
        df["date"] = pd.to_datetime(df["date"])
        return df

    city_info = PRESET_CITIES[city_key]
    print(f"[DataLoader] Downloading 10 years of real ERA5 historical data for {city_info['name']}...")
    df = fetch_historical_weather(
        latitude=city_info["latitude"],
        longitude=city_info["longitude"],
        start_date=f"{start_year}-01-01",
        end_date=f"{end_year}-12-31",
        timezone=city_info.get("timezone", "auto")
    )

    # Clean and forward-fill any rare null readings
    df = df.ffill().bfill()
    df.to_csv(filepath, index=False)
    print(f"[DataLoader] Saved {len(df)} daily observations to {filepath}")
    return df


def get_available_cities() -> Dict[str, Any]:
    """Returns metadata for all supported cities including local cache status."""
    result = {}
    for key, info in PRESET_CITIES.items():
        filepath = get_city_file_path(key)
        has_cache = os.path.exists(filepath)
        row_count = 0
        date_range = "2015-01-01 to 2024-12-31"
        if has_cache:
            try:
                df = pd.read_csv(filepath, usecols=["date"])
                row_count = len(df)
                date_range = f"{df['date'].iloc[0]} to {df['date'].iloc[-1]}"
            except Exception:
                pass

        result[key] = {
            **info,
            "cached": has_cache,
            "observations_count": row_count,
            "date_range": date_range
        }
    return result

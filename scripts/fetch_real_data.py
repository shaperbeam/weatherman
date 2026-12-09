"""
fetch_real_data.py - Downloads real ERA5 historical weather datasets from Open-Meteo.
Provides 10 full years of meteorological daily records (2015-01-01 to 2024-12-31)
for London, New York, Delhi, Tokyo, and Sydney.
"""

import sys
import os

# Add parent directory to path so we can import backend.ml
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from backend.ml.data_loader import PRESET_CITIES, load_or_fetch_city_data


def main():
    print("=" * 70)
    print("  METEOROLOGICAL DATASET INGESTION (ECMWF ERA5 via Open-Meteo)")
    print("=" * 70)
    print("Target period: 2015-01-01 to 2024-12-31 (10 Consecutive Years)\n")

    for city_key, info in PRESET_CITIES.items():
        print(f"[*] Fetching real meteorological data for {info['name']}...")
        try:
            df = load_or_fetch_city_data(city_key, start_year=2015, end_year=2024, force_refresh=False)
            print(f"    -> [SUCCESS] Loaded {len(df)} daily observations. Date range: {df['date'].min().strftime('%Y-%m-%d')} to {df['date'].max().strftime('%Y-%m-%d')}")
            print(f"    -> Sample record: Max Temp = {df['temperature_2m_max'].iloc[-1]}°C, Min Temp = {df['temperature_2m_min'].iloc[-1]}°C, Precip = {df['precipitation_sum'].iloc[-1]} mm\n")
            import time
            time.sleep(2)
        except Exception as e:
            print(f"    -> [ERROR] Failed to fetch for {city_key}: {e}\n")

    print("[*] All datasets are ready in data/raw/")


if __name__ == "__main__":
    main()

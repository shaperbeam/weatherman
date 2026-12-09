"""
feature_engineering.py - Domain-specific time-series feature engineering for meteorological AI.
Extracts cyclical calendar embeddings, historical lag variables, rolling window momentum,
and atmospheric temperature differentials with strict avoidance of data leakage.
"""

import pandas as pd
import numpy as np
from typing import Tuple, List, Dict, Any


def extract_cyclical_features(df: pd.DataFrame) -> pd.DataFrame:
    """Computes harmonic sine and cosine encodings for day-of-year and month."""
    doy = df["date"].dt.dayofyear
    month = df["date"].dt.month

    df["sin_doy"] = np.sin(2 * np.pi * doy / 365.25)
    df["cos_doy"] = np.cos(2 * np.pi * doy / 365.25)
    df["sin_month"] = np.sin(2 * np.pi * month / 12.0)
    df["cos_month"] = np.cos(2 * np.pi * month / 12.0)
    return df


def engineer_weather_features(
    raw_df: pd.DataFrame,
    lead_days: int = 1
) -> Tuple[pd.DataFrame, List[str], List[str]]:
    """
    Transforms raw daily meteorological time series into ML feature matrix and targets.
    
    Parameters:
    - raw_df: Cleaned dataframe containing date and daily weather variables.
    - lead_days: Target forecast horizon in days (e.g. 1 for tomorrow, 3 for 3 days out).
    
    Returns:
    - processed_df: Dataframe with features and lead targets.
    - feature_cols: List of column names used as inputs.
    - target_cols: List of target column names.
    """
    df = raw_df.copy().sort_values("date").reset_index(drop=True)
    df["date"] = pd.to_datetime(df["date"])

    # 1. Cyclical calendar encodings (smooth annual solar cycle)
    df = extract_cyclical_features(df)

    # 2. Historical Lag variables (strictly using past observations)
    # Target variables to lag
    lag_vars = [
        "temperature_2m_max",
        "temperature_2m_min",
        "temperature_2m_mean",
        "precipitation_sum",
        "wind_speed_10m_max",
        "shortwave_radiation_sum"
    ]

    for col in lag_vars:
        if col in df.columns:
            # 1, 2, 3, and 7 day lags
            df[f"{col}_lag_1"] = df[col].shift(1)
            df[f"{col}_lag_2"] = df[col].shift(2)
            df[f"{col}_lag_3"] = df[col].shift(3)
            df[f"{col}_lag_7"] = df[col].shift(7)

    # 3. Rolling Window Momentum & Moving Averages (shifted by 1 to prevent leakage)
    if "temperature_2m_max" in df.columns:
        df["temp_max_roll_mean_3"] = df["temperature_2m_max"].shift(1).rolling(window=3).mean()
        df["temp_max_roll_mean_7"] = df["temperature_2m_max"].shift(1).rolling(window=7).mean()
        df["temp_max_roll_std_7"] = df["temperature_2m_max"].shift(1).rolling(window=7).std()

    if "temperature_2m_min" in df.columns:
        df["temp_min_roll_mean_3"] = df["temperature_2m_min"].shift(1).rolling(window=3).mean()
        df["temp_min_roll_mean_7"] = df["temperature_2m_min"].shift(1).rolling(window=7).mean()

    if "precipitation_sum" in df.columns:
        df["precip_roll_sum_3"] = df["precipitation_sum"].shift(1).rolling(window=3).sum()
        df["precip_roll_sum_7"] = df["precipitation_sum"].shift(1).rolling(window=7).sum()

    if "shortwave_radiation_sum" in df.columns:
        df["radiation_roll_mean_7"] = df["shortwave_radiation_sum"].shift(1).rolling(window=7).mean()

    # 4. Differentials & Atmospheric Momentum
    if "temperature_2m_max_lag_1" in df.columns and "temperature_2m_max_lag_2" in df.columns:
        df["temp_max_diff_1d"] = df["temperature_2m_max_lag_1"] - df["temperature_2m_max_lag_2"]
        df["temp_max_diff_3d"] = df["temperature_2m_max_lag_1"] - df["temperature_2m_max_lag_3"]

    if "temperature_2m_max_lag_1" in df.columns and "temperature_2m_min_lag_1" in df.columns:
        # Diurnal range: indicates cloud cover / humidity vs clear desert/ocean air
        df["diurnal_range_lag_1"] = df["temperature_2m_max_lag_1"] - df["temperature_2m_min_lag_1"]

    # 5. Define Targets for the chosen lead horizon
    # If lead_days = 1, we predict tomorrow's values using features available today.
    # We shift future values back so that row t contains features at t and target at t + lead_days.
    target_cols = [
        "target_temp_max",
        "target_temp_min",
        "target_precip_sum",
        "target_wind_max"
    ]

    df["target_temp_max"] = df["temperature_2m_max"].shift(-lead_days)
    df["target_temp_min"] = df["temperature_2m_min"].shift(-lead_days)
    df["target_precip_sum"] = df["precipitation_sum"].shift(-lead_days)
    df["target_wind_max"] = df["wind_speed_10m_max"].shift(-lead_days)
    df["target_date"] = df["date"].shift(-lead_days)

    # 6. Drop NaNs caused by lags (first 7 days) and target shifts (last lead_days)
    feature_cols = [
        c for c in df.columns
        if ("_lag_" in c or "_roll_" in c or "_diff_" in c or "sin_" in c or "cos_" in c or "diurnal_" in c)
    ]

    clean_df = df.dropna(subset=feature_cols + target_cols).copy().reset_index(drop=True)
    return clean_df, feature_cols, target_cols


def prepare_features_for_inference(
    historical_tail_df: pd.DataFrame,
    target_date: pd.Timestamp
) -> pd.DataFrame:
    """
    Given recent consecutive historical daily records (at least 8 days),
    builds the exact feature row required for generating a prediction for target_date.
    """
    df = historical_tail_df.copy().sort_values("date").reset_index(drop=True)
    df["date"] = pd.to_datetime(df["date"])

    # Append a placeholder row for inference
    placeholder_row = {col: np.nan for col in df.columns}
    placeholder_row["date"] = target_date
    df = pd.concat([df, pd.DataFrame([placeholder_row])], ignore_index=True)

    df = extract_cyclical_features(df)

    lag_vars = [
        "temperature_2m_max",
        "temperature_2m_min",
        "temperature_2m_mean",
        "precipitation_sum",
        "wind_speed_10m_max",
        "shortwave_radiation_sum"
    ]

    for col in lag_vars:
        if col in df.columns:
            df[f"{col}_lag_1"] = df[col].shift(1)
            df[f"{col}_lag_2"] = df[col].shift(2)
            df[f"{col}_lag_3"] = df[col].shift(3)
            df[f"{col}_lag_7"] = df[col].shift(7)

    if "temperature_2m_max" in df.columns:
        df["temp_max_roll_mean_3"] = df["temperature_2m_max"].shift(1).rolling(window=3).mean()
        df["temp_max_roll_mean_7"] = df["temperature_2m_max"].shift(1).rolling(window=7).mean()
        df["temp_max_roll_std_7"] = df["temperature_2m_max"].shift(1).rolling(window=7).std()

    if "temperature_2m_min" in df.columns:
        df["temp_min_roll_mean_3"] = df["temperature_2m_min"].shift(1).rolling(window=3).mean()
        df["temp_min_roll_mean_7"] = df["temperature_2m_min"].shift(1).rolling(window=7).mean()

    if "precipitation_sum" in df.columns:
        df["precip_roll_sum_3"] = df["precipitation_sum"].shift(1).rolling(window=3).sum()
        df["precip_roll_sum_7"] = df["precipitation_sum"].shift(1).rolling(window=7).sum()

    if "shortwave_radiation_sum" in df.columns:
        df["radiation_roll_mean_7"] = df["shortwave_radiation_sum"].shift(1).rolling(window=7).mean()

    if "temperature_2m_max_lag_1" in df.columns and "temperature_2m_max_lag_2" in df.columns:
        df["temp_max_diff_1d"] = df["temperature_2m_max_lag_1"] - df["temperature_2m_max_lag_2"]
        df["temp_max_diff_3d"] = df["temperature_2m_max_lag_1"] - df["temperature_2m_max_lag_3"]

    if "temperature_2m_max_lag_1" in df.columns and "temperature_2m_min_lag_1" in df.columns:
        df["diurnal_range_lag_1"] = df["temperature_2m_max_lag_1"] - df["temperature_2m_min_lag_1"]

    # The last row contains our feature vector for inference
    feature_row = df.iloc[[-1]].copy()
    feature_cols = [
        c for c in df.columns
        if ("_lag_" in c or "_roll_" in c or "_diff_" in c or "sin_" in c or "cos_" in c or "diurnal_" in c)
    ]
    return feature_row[feature_cols]

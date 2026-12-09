"""
evaluator.py - Rigorous meteorological model evaluation and historical backtesting engine.
Compares predictions generated on historical test periods against verified ground-truth actual observations.
Computes MAE, RMSE, R2, directional accuracy, threshold tolerances, and residual distributions.
"""

import numpy as np
import pandas as pd
from typing import Dict, Any, List
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score


def calculate_metrics(y_true: np.ndarray, y_pred: np.ndarray, y_prev: np.ndarray = None) -> Dict[str, float]:
    """
    Computes comprehensive accuracy metrics for regression and meteorological forecasting.
    """
    residuals = y_pred - y_true
    abs_errors = np.abs(residuals)

    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred))

    # Avoid zero division in MAPE
    non_zero_mask = np.abs(y_true) > 0.5
    if np.any(non_zero_mask):
        mape = float(np.mean(abs_errors[non_zero_mask] / np.abs(y_true[non_zero_mask])) * 100)
    else:
        mape = 0.0

    # Tolerance thresholds (% of predictions within ±1°C, ±2°C, ±3°C)
    pct_within_1c = float(np.mean(abs_errors <= 1.0) * 100)
    pct_within_2c = float(np.mean(abs_errors <= 2.0) * 100)
    pct_within_3c = float(np.mean(abs_errors <= 3.0) * 100)

    # Directional accuracy: did the model predict the correct direction of change vs previous day?
    directional_acc = None
    if y_prev is not None and len(y_prev) == len(y_true):
        actual_diff = y_true - y_prev
        predicted_diff = y_pred - y_prev
        # Correct if sign matches or both are near zero
        correct_direction = np.sign(actual_diff) == np.sign(predicted_diff)
        directional_acc = float(np.mean(correct_direction) * 100)

    return {
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "r2_score": round(r2, 4),
        "mape_percent": round(mape, 2),
        "accuracy_within_1c": round(pct_within_1c, 1),
        "accuracy_within_2c": round(pct_within_2c, 1),
        "accuracy_within_3c": round(pct_within_3c, 1),
        "directional_accuracy": round(directional_acc, 1) if directional_acc is not None else None,
        "mean_bias": round(float(np.mean(residuals)), 3),
        "max_error": round(float(np.max(abs_errors)), 2)
    }


def compute_residual_distribution(residuals: np.ndarray, bins: int = 15) -> Dict[str, Any]:
    """Generates histogram bin counts and edges for residual error visualization."""
    counts, bin_edges = np.histogram(residuals, bins=bins)
    bin_labels = [f"{(bin_edges[i] + bin_edges[i+1])/2:.1f}°C" for i in range(len(counts))]
    return {
        "counts": counts.tolist(),
        "bin_edges": [round(float(b), 2) for b in bin_edges],
        "bin_labels": bin_labels
    }


def format_backtest_series(
    df: pd.DataFrame,
    date_col: str,
    actual_max_col: str,
    pred_max_col: str,
    actual_min_col: str = None,
    pred_min_col: str = None,
    actual_precip_col: str = None,
    pred_precip_col: str = None
) -> List[Dict[str, Any]]:
    """Formats daily backtest records for frontend chart visualization."""
    records = []
    for _, row in df.iterrows():
        item = {
            "date": pd.to_datetime(row[date_col]).strftime("%Y-%m-%d"),
            "actual_max": round(float(row[actual_max_col]), 2),
            "pred_max": round(float(row[pred_max_col]), 2),
            "error_max": round(float(row[pred_max_col] - row[actual_max_col]), 2)
        }
        if actual_min_col and pred_min_col and actual_min_col in row and pred_min_col in row:
            item["actual_min"] = round(float(row[actual_min_col]), 2)
            item["pred_min"] = round(float(row[pred_min_col]), 2)
            item["error_min"] = round(float(row[pred_min_col] - row[actual_min_col]), 2)

        if actual_precip_col and pred_precip_col and actual_precip_col in row and pred_precip_col in row:
            item["actual_precip"] = round(float(row[actual_precip_col]), 2)
            item["pred_precip"] = round(max(0.0, float(row[pred_precip_col])), 2)

        records.append(item)
    return records

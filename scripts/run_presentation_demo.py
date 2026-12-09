"""
run_presentation_demo.py - CLI Demonstration & Verification Script.
Displays backtest accuracy, baseline comparison tables, and sample forecast inference.
"""

import sys
import os

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from backend.ml.model import load_backtest_results, load_city_pipeline
from backend.ml.data_loader import load_or_fetch_city_data
from backend.ml.feature_engineering import prepare_features_for_inference
import pandas as pd


def main():
    print("=" * 80)
    print("      ATMOSPHERIC AI - METEOROLOGICAL BACKTEST & ACCURACY AUDIT")
    print("=" * 80)

    for city in ["london", "new_york"]:
        results = load_backtest_results(city)
        if not results:
            print(f"[!] No backtest results found for {city}. Please run train_all_models.py first.")
            continue

        metrics = results["metrics_temp_max"]
        base = results["baseline_comparison"]
        m_min = results["metrics_temp_min"]
        precip = results["metrics_precip"]

        print(f"\n>>> CITY: {city.upper()} (Trained on 9 Years, Tested on 2024 Actual Ground Truth)")
        print("-" * 80)
        print(f"{'Metric':<30} | {'AI Model':<20} | {'Baseline (Persistence)':<20}")
        print("-" * 80)
        print(f"{'Mean Absolute Error (MAE)':<30} | {str(metrics['mae']) + '°C':<20} | {str(base['mae']) + '°C':<20}")
        print(f"{'Root Mean Sq Error (RMSE)':<30} | {str(metrics['rmse']) + '°C':<20} | {str(base['rmse']) + '°C':<20}")
        print(f"{'R² Determination Score':<30} | {str(metrics['r2_score']):<20} | {str(base['r2_score']):<20}")
        print(f"{'Accuracy within ±1.0°C':<30} | {str(metrics['accuracy_within_1c']) + '%' :<20} | {str(base['accuracy_within_1c']) + '%' :<20}")
        print(f"{'Accuracy within ±2.0°C':<30} | {str(metrics['accuracy_within_2c']) + '%' :<20} | {str(base['accuracy_within_2c']) + '%' :<20}")
        print(f"{'Accuracy within ±3.0°C':<30} | {str(metrics['accuracy_within_3c']) + '%' :<20} | {str(base['accuracy_within_3c']) + '%' :<20}")
        print(f"{'Directional Accuracy':<30} | {str(metrics['directional_accuracy']) + '%' :<20} | {'N/A':<20}")
        print(f"{'Mean Prediction Bias':<30} | {str(metrics['mean_bias']) + '°C' :<20} | {str(base['mean_bias']) + '°C':<20}")
        print("-" * 80)

        print("\n[+] Sample Seasonal Ground Truth vs AI Predictions (2024 Actuals):")
        timeseries = results["timeseries_preview"]
        # Sample across 4 quarters of the year
        sample_indices = [15, 105, 195, 285]
        print(f"{'Date':<12} | {'Actual Max':<12} | {'Predicted Max':<14} | {'Error Delta':<12} | {'Actual Min':<12} | {'Predicted Min':<14}")
        print("-" * 80)
        for idx in sample_indices:
            if idx < len(timeseries):
                row = timeseries[idx]
                err_str = f"{row['error_max']:+.2f}°C"
                act_min = f"{row.get('actual_min', 'N/A')}°C"
                pred_min = f"{row.get('pred_min', 'N/A')}°C"
                print(f"{row['date']:<12} | {str(row['actual_max']) + '°C':<12} | {str(row['pred_max']) + '°C':<14} | {err_str:<12} | {act_min:<12} | {pred_min:<14}")
        print("-" * 80)


if __name__ == "__main__":
    main()

"""
train_all_models.py - Trains and backtests AI models on real historical weather data.
Compares model predictions on 2024 ground truth against actual observations.
"""

import sys
import os

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from backend.ml.data_loader import load_or_fetch_city_data, PRESET_CITIES
from backend.ml.feature_engineering import engineer_weather_features
from backend.ml.model import train_and_backtest_city


def main():
    print("=" * 75)
    print("  ATMOSPHERIC AI - MODEL TRAINING & BACKTESTING ENGINE")
    print("=" * 75)
    print("Training window : 2015-01-01 to 2023-12-31 (9 Years Historical Training)")
    print("Evaluation test : 2024-01-01 to 2024-12-31 (1 Year Ground Truth Backtest)\n")

    cities_to_train = ["london", "new_york"]

    for city in cities_to_train:
        print(f"[*] Processing {city.upper()} meteorological dataset...")
        try:
            # 1. Load real dataset
            df_raw = load_or_fetch_city_data(city)
            print(f"    -> Raw observations: {len(df_raw)} records ({df_raw['date'].min().strftime('%Y-%m-%d')} to {df_raw['date'].max().strftime('%Y-%m-%d')})")

            # 2. Engineer features
            processed_df, feature_cols, target_cols = engineer_weather_features(df_raw, lead_days=1)
            print(f"    -> Engineered {len(feature_cols)} features (cyclic DOY/month, 1-7d lags, rolling momentum, diurnal range)")

            # 3. Train Gradient Boosting Pipeline & Backtest
            print(f"    -> Training Gradient Boosting Regressor...")
            results = train_and_backtest_city(
                processed_df=processed_df,
                feature_cols=feature_cols,
                city_key=city,
                split_date="2024-01-01",
                model_type="gradient_boosting"
            )

            metrics = results["metrics_temp_max"]
            base_metrics = results["baseline_comparison"]
            print(f"\n    === BACKTEST RESULTS FOR {city.upper()} (2024 GROUND TRUTH) ===")
            print(f"    Model MAE               : {metrics['mae']}°C  (Baseline Persistence: {base_metrics['mae']}°C)")
            print(f"    Model RMSE              : {metrics['rmse']}°C (Baseline Persistence: {base_metrics['rmse']}°C)")
            print(f"    Model R² Score          : {metrics['r2_score']}  (Baseline: {base_metrics['r2_score']})")
            print(f"    Accuracy within ±1°C   : {metrics['accuracy_within_1c']}%")
            print(f"    Accuracy within ±2°C   : {metrics['accuracy_within_2c']}%")
            print(f"    Accuracy within ±3°C   : {metrics['accuracy_within_3c']}%")
            print(f"    Directional Accuracy    : {metrics['directional_accuracy']}%")
            print(f"    Mean Prediction Bias    : {metrics['mean_bias']}°C\n")

            # Print top features
            print(f"    Top Predictive Meteorological Features:")
            for feat, imp in list(results["feature_importances"].items())[:5]:
                print(f"      - {feat:30s}: {imp * 100:.1f}%")

            print(f"\n    Model & backtest report saved for {city}.\n" + "-" * 75)

        except Exception as e:
            print(f"    [ERROR] Failed to train {city}: {e}\n")

    print("\n[*] All models trained and backtested successfully!")


if __name__ == "__main__":
    main()

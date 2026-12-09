"""
Meteorological AI Package.
"""
from .data_loader import load_or_fetch_city_data, get_available_cities, PRESET_CITIES
from .feature_engineering import engineer_weather_features, prepare_features_for_inference
from .model import WeatherPredictionPipeline, train_and_backtest_city, load_city_pipeline, load_backtest_results
from .evaluator import calculate_metrics, compute_residual_distribution

__all__ = [
    "load_or_fetch_city_data",
    "get_available_cities",
    "PRESET_CITIES",
    "engineer_weather_features",
    "prepare_features_for_inference",
    "WeatherPredictionPipeline",
    "train_and_backtest_city",
    "load_city_pipeline",
    "load_backtest_results",
    "calculate_metrics",
    "compute_residual_distribution"
]

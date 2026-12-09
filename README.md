# Atmospheric AI: Meteorological Weather Prediction & Ground-Truth Backtest Platform

An end-to-end Machine Learning and Deep Meteorological Forecasting system that predicts multi-target weather variables using real historical reanalysis observations, with a strict chronological ground-truth backtesting engine and an interactive web dashboard.

---

## 🌟 Key Highlights

- **Real World Dataset**: Trained on 10 consecutive years (2015–2024, **3,650+ daily observations per city**) from the **European Centre for Medium-Range Weather Forecasts (ECMWF ERA5)** archive via Open-Meteo.
- **Strict Ground-Truth Backtesting**: The model is trained purely on historical data (2015–2023) and strictly evaluated against unseen actual observations throughout 2024 to measure true predictive skill with zero data leakage.
- **Multi-Target Forecasting**: Predicts Daily High ($T_{\max}$), Daily Low ($T_{\min}$), Precipitation ($mm$), and Peak Wind Speed ($km/h$).
- **Explainable Feature Engineering**: Incorporates harmonic cyclical solar day-of-year embeddings ($\sin / \cos$), 1-to-7 day lag variables, 3-day & 7-day rolling atmospheric momentum, and diurnal temperature ranges.
- **Interactive Presentation Dashboard**: Modern dark-mode web application featuring real-time Chart.js dual line comparisons (Actual vs Predicted), residual distribution histograms, lead horizon decay curves, and an interactive prediction simulator with side-by-side ground truth verification.

---

## 📁 Structured Project Organization

```
weather man/
├── backend/
│   ├── api/
│   │   ├── __init__.py
│   │   └── routes.py             # FastAPI REST endpoints (/status, /backtest, /predict, /train)
│   ├── ml/
│   │   ├── __init__.py
│   │   ├── data_loader.py        # Real ECMWF ERA5 ingestion & local CSV caching
│   │   ├── feature_engineering.py# Cyclical DOY/month encodings, lags, rolling momentum
│   │   ├── model.py              # Gradient Boosting, Random Forest, Ridge, Persistence baselines
│   │   └── evaluator.py          # Backtesting engine, MAE, RMSE, R², residual distributions
│   ├── saved_models/             # Serialized pipelines (.joblib) and backtest results (.json)
│   ├── __init__.py
│   └── main.py                   # FastAPI server & static frontend mount
├── frontend/
│   ├── css/
│   │   └── styles.css            # Dark glassmorphism, responsive grid layout, glowing radar animations
│   ├── js/
│   │   ├── api.js                # REST API connector
│   │   ├── charts.js             # Chart.js visualization engine (Dual line, histogram, decay curve)
│   │   └── app.js                # Dashboard controller, filter state, and simulation auditor
│   └── index.html                # Main presentation dashboard UI
├── data/
│   ├── raw/                      # Verified 10-year CSV meteorological datasets
│   │   ├── london_historical_2015_2024.csv
│   │   └── new_york_historical_2015_2024.csv
│   └── processed/                # Processed feature-engineered matrices
├── scripts/
│   ├── fetch_real_data.py        # CLI script to download historical datasets for all cities
│   ├── train_all_models.py       # CLI script to train models and generate backtest reports
│   └── run_presentation_demo.py  # CLI terminal verification & presentation summary
├── venv/                         # Python virtual environment
├── requirements.txt              # Production dependencies
├── run.bat                       # 1-Click Windows Batch launcher
├── run.ps1                       # 1-Click Windows PowerShell launcher
└── README.md                     # Documentation & presentation guide
```

---

## 📊 Real Dataset Details

The system uses meteorological data compiled by the **European Centre for Medium-Range Weather Forecasts (ECMWF)** from the **ERA5 atmospheric reanalysis model**:

| Variable | Description | Units | Role |
| :--- | :--- | :--- | :--- |
| `temperature_2m_max` | Maximum air temperature at 2m height | °C | Primary Target |
| `temperature_2m_min` | Minimum air temperature at 2m height | °C | Secondary Target |
| `temperature_2m_mean`| Daily mean temperature | °C | Historical Lag Feature |
| `precipitation_sum`  | Total daily rainfall & snowfall | mm | Secondary Target |
| `wind_speed_10m_max` | Peak sustained wind speed at 10m height| km/h | Secondary Target |
| `shortwave_radiation`| Solar energy reaching ground surface | MJ/m² | Cyclical Feature |
| `et0_fao_evapotranspiration` | Daily reference evapotranspiration | mm | Moisture Metric |

---

## 🧠 Machine Learning & Backtesting Methodology

### 1. Feature Engineering
- **Cyclical Solar Declination**: $\sin(2\pi \cdot \text{DOY} / 365.25)$ and $\cos(2\pi \cdot \text{DOY} / 365.25)$ smoothly bridge Dec 31 to Jan 1.
- **Autoregressive Lags**: $t-1, t-2, t-3, t-7$ day lags capture air mass inertia.
- **Rolling Momentum**: 3-day and 7-day rolling means and standard deviations identify cold fronts and heatwaves.
- **Diurnal Range**: $T_{\max}(t-1) - T_{\min}(t-1)$ proxies cloud cover and atmospheric humidity.

### 2. Time-Based Train/Test Split
- **Training Window**: 2015-01-01 to 2023-12-31 (**3,287 daily observations**).
- **Backtesting Window**: 2024-01-01 to 2024-12-31 (**366 daily observations**).

### 3. Accuracy Comparison Results (2024 Actual Ground Truth)

#### London, UK
| Metric | AI Model (Gradient Boosting) | Baseline Persistence ($t-1$) | Improvement |
| :--- | :---: | :---: | :---: |
| **Mean Absolute Error (MAE)** | **2.17°C** | 2.43°C | **-11% Error** |
| **Root Mean Squared Error (RMSE)**| **2.78°C** | 3.11°C | **-11% Error** |
| **$R^2$ Determination Score** | **0.761** | 0.700 | **+8.7% Skill** |
| **Within $\pm 2.0$°C Tolerance** | **54.9%** | 50.3% | **+4.6% More Days** |
| **Within $\pm 3.0$°C Tolerance** | **74.0%** | 70.2% | **+3.8% More Days** |
| **Directional Trend Accuracy**| **66.7%** | N/A | Correct Trend |

#### New York, USA
| Metric | AI Model (Gradient Boosting) | Baseline Persistence ($t-1$) | Improvement |
| :--- | :---: | :---: | :---: |
| **Mean Absolute Error (MAE)** | **3.44°C** | 4.08°C | **-16% Error** |
| **Root Mean Squared Error (RMSE)**| **4.36°C** | 5.23°C | **-17% Error** |
| **$R^2$ Determination Score** | **0.810** | 0.726 | **+11.6% Skill** |
| **Within $\pm 3.0$°C Tolerance** | **51.6%** | 45.4% | **+6.2% More Days** |
| **Directional Trend Accuracy**| **66.7%** | N/A | Correct Trend |

---

## 🚀 How to Run the Application

### Option A: 1-Click Launch (Windows)
Double-click `run.bat` or run:
```powershell
.\run.ps1
```

### Option B: Terminal Command
```powershell
.\venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

Once running:
- Open your browser at: **`http://localhost:8000`**
- Interactive Swagger API Documentation: **`http://localhost:8000/docs`**

---

## 🎤 Presentation Demo Guide

When demonstrating this project:
1. **Explain the Real Dataset**: Mention that this isn't toy synthetic data; it uses 10 years of verified **ECMWF ERA5 reanalysis data**, the world's most cited climate dataset.
2. **Highlight the Backtest Rigor**: Show the dual-line chart where 2024 was completely hidden during training. Zoom in on seasonal transitions (e.g. Summer vs Winter) to show how closely the AI's predicted purple line tracks the actual cyan line.
3. **Show the Residual Histogram**: Point out that the errors form a normal bell curve centered at $\approx 0$°C, demonstrating the model is unbiased.
4. **Use the Live Forecast Simulator**: Pick a date like `2024-07-14`, click *Generate AI Forecast*, and show the audit box where the predicted temperature ($20.95$°C) is compared directly to the actual recorded temperature ($20.90$°C), showing an error of just **$0.05$°C**!

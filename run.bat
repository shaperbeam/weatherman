@echo off
title Atmospheric AI - Meteorological Forecasting Platform
echo =========================================================================
echo       ATMOSPHERIC AI - WEATHER PREDICTION & GROUND TRUTH AUDIT
echo =========================================================================
echo.
echo Starting FastAPI Backend & Web Dashboard on http://localhost:8000 ...
echo Press Ctrl+C in this terminal window to stop the server.
echo.

"%~dp0venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
pause

# PowerShell Launcher for Atmospheric AI
Write-Host "=========================================================================" -ForegroundColor Cyan
Write-Host "      ATMOSPHERIC AI - WEATHER PREDICTION & GROUND TRUTH AUDIT" -ForegroundColor White
Write-Host "=========================================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Launching server on http://localhost:8000 ..." -ForegroundColor Yellow
Write-Host "Open http://localhost:8000 in your browser." -ForegroundColor Green
Write-Host ""

& "$PSScriptRoot\venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload

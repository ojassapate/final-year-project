@echo off
title CV-CAD Inspector
cd /d "%~dp0backend"
start "CV-CAD Backend" /min .\.venv\Scripts\uvicorn.exe app.main:app --port 8000
timeout /t 2 /nobreak >nul
start "" "%~dp0frontend\index.html"

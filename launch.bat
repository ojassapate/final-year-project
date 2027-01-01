@echo off
title CV-CAD Inspector
cd /d "%~dp0backend"
start "CV-CAD Backend" /min .\.venv\Scripts\uvicorn.exe app.main:app --port 8000
timeout /t 2 /nobreak >nul
cd /d "%~dp0frontend"
start "CV-CAD Frontend" /min npm run dev -- --host 127.0.0.1
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5173/"

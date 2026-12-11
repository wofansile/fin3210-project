@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Run setup first: py -m venv .venv ^&^& .venv\Scripts\python.exe -m pip install -r backend\requirements.txt
  exit /b 1
)
if not exist "frontend\node_modules\.bin\vite.cmd" (
  echo Install frontend dependencies first: cd frontend ^&^& npm.cmd install
  exit /b 1
)
set OMP_NUM_THREADS=1
set OPENBLAS_NUM_THREADS=1
set MKL_NUM_THREADS=1
if "%FINPILOT_PORT%"=="" set FINPILOT_PORT=8000
if "%FINPILOT_WEB_PORT%"=="" set FINPILOT_WEB_PORT=5173
start "FinPilot API" cmd /k ".venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port %FINPILOT_PORT%"
start "FinPilot Web" cmd /k "cd frontend && npm.cmd run dev -- --port %FINPILOT_WEB_PORT% --strictPort"
ping 127.0.0.1 -n 5 >nul
start "" "http://127.0.0.1:%FINPILOT_WEB_PORT%/"
endlocal

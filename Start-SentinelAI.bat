@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Run scripts\setup.ps1 first to create the Python environment.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" "scripts\launch.py" %*
if errorlevel 1 (
  echo Sentinel AI could not start. Review the message above.
  pause
  exit /b 1
)
endlocal

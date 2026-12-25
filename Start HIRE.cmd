@echo off
setlocal
cd /d "%~dp0" || goto fail
title H.I.R.E. - local resume explorer
if exist ".venv\Scripts\python.exe" goto deps
echo Setting up H.I.R.E. for the first time...
py -3.14 -V >nul 2>&1
if errorlevel 1 (
    python -m venv .venv || goto fail
) else (
    py -3.14 -m venv .venv || goto fail
)
:deps
if exist ".venv\hire-ready" goto run
echo Installing the required packages. This step needs internet access.
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt || goto fail
echo ready>".venv\hire-ready"
:run
".venv\Scripts\python.exe" launch.py || goto fail
exit /b 0
:fail
echo H.I.R.E. could not start. Check the error above and make sure Python 3.14 is installed.
pause
exit /b 1

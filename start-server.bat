@echo off
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python 3 is required to run the portal.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:8080/ in your browser.
echo If this is the first run, start setup-admin.bat first.
python -c "import cryptography" >nul 2>nul
if errorlevel 1 (
  echo Missing dependency. Run: python -m pip install -r requirements.txt
  pause
  exit /b 1
)
python scripts\install_scratch.py || exit /b 1
python server\portal.py --port 8080
pause

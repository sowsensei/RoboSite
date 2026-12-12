@echo off
cd /d "%~dp0"
echo The administrator code is shown only once. Save it securely.
python server\portal.py --init-admin
pause

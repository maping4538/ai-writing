@echo off
cd /d "%~dp0"
echo =========================================
echo    AI Book Writer - Web Application
echo =========================================
echo.
echo Installing dependencies...
python -m pip install flask -q
echo.
echo Starting server...
echo Open your browser: http://localhost:5000
echo.
python app.py
pause

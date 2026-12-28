@echo off
cd /d "%~dp0"
set "PYTHON=%USERPROFILE%\.platformio\penv\Scripts\python.exe"
if not exist "%PYTHON%" set "PYTHON=python"
"%PYTHON%" -u capture_serial.py
pause

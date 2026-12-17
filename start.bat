@echo off
rem Christmas Card Creator - double-click to start (builds the app if needed, starts the AI backend, opens the window)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
if errorlevel 1 pause

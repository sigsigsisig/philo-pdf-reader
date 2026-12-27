@echo off
title PhiloPDF Reader
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" %*
if errorlevel 1 (
  echo.
  echo Failed to start PhiloPDF Reader. See the error above.
  pause
)

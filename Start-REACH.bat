@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\reach.ps1" -Action Menu
if errorlevel 1 (
  pause
  exit /b 1
)

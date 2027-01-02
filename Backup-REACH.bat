@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\reach.ps1" -Action Backup
if errorlevel 1 (
  pause
  exit /b 1
)
pause

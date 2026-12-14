@echo off
setlocal
powershell.exe -NoProfile -File "%~dp0Demarrer-Axone-3D.ps1" -Laboratoire
if errorlevel 1 pause

@echo off
cd /d "%~dp0"
if not exist "runtime\Twine Collaboration.exe" (
  echo Run npm install and npm run build first.
  pause
  exit /b 1
)
start "" "runtime\Twine Collaboration.exe"

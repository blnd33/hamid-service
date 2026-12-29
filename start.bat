@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 24 or newer from https://nodejs.org first. & pause & exit /b 1)
if not exist node_modules call npm install || (pause & exit /b 1)
rem Rebuild every time so an updated copy never shows an old website. New updates may need new packages.
call npm run build || (call npm install && call npm run build) || (pause & exit /b 1)
start "" http://localhost:4300
npm start
pause

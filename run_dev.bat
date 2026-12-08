@echo off
setlocal enabledelayedexpansion

REM ============================================================
REM Orcanos Gap Scanner - Dev Runner
REM Builds the UI, then runs server.js = UI + /api routes + SQLite
REM Kills whatever is already on the port, then opens the browser
REM
REM NOTE: keep this file pure ASCII. Box-drawing/arrow characters
REM get mangled by the console codepage and corrupt the parser.
REM ============================================================

title Orcanos Gap Scanner

echo.
echo ============================================================
echo  Orcanos Gap Scanner - Compliance Gap Analysis
echo ============================================================
echo.

REM Define ports
set DEV_PORT=3000
set VITE_PORT=5173
set APP_URL=http://localhost:%DEV_PORT%

REM Change to project root
cd /d "%~dp0"

REM ---- Cleanup ------------------------------------------------
echo [*] Cleaning up existing processes...

REM Step 1 - kill by window title (takes down the cmd shells)
taskkill /F /FI "WINDOWTITLE eq Gap Scanner Dev" >nul 2>&1
taskkill /F /FI "WINDOWTITLE eq Gap Scanner Vite" >nul 2>&1

REM Brief pause so child processes can react to parent termination
ping -n 2 127.0.0.1 >nul

REM Step 2 - force-kill anything still holding either port
for /f "tokens=5" %%p in ('netstat -ano 2^>nul ^| findstr ":%DEV_PORT% " ^| findstr "LISTENING"') do (
    if not "%%p"=="0" taskkill /F /PID %%p >nul 2>&1
)
for /f "tokens=5" %%p in ('netstat -ano 2^>nul ^| findstr ":%VITE_PORT% " ^| findstr "LISTENING"') do (
    if not "%%p"=="0" taskkill /F /PID %%p >nul 2>&1
)

REM Wait for ports to be released
ping -n 3 127.0.0.1 >nul

REM ---- Preflight ----------------------------------------------
if not exist node_modules (
    echo [*] node_modules missing - running npm install...
    call npm install
    if errorlevel 1 (
        echo [!] npm install failed. Fix the errors above and re-run.
        pause
        exit /b 1
    )
)

if not exist .env (
    echo [!] No .env file found.
    echo     The UI and scoring will work, but the AI written assessment
    echo     will return an error. Create .env containing:
    echo         ANTHROPIC_API_KEY=sk-ant-...
    echo     Copy .env.example as a starting point.
    echo.
)

REM One Node process serves the built UI and the /api routes, with the
REM leads in a local SQLite file (data\gap-scanner.db). Same server as Fly.
echo [1/2] Building the UI...
call npm run build
if errorlevel 1 (
    echo [!] Build failed. Fix the errors above and re-run.
    pause
    exit /b 1
)
echo [2/2] Starting the server on port %DEV_PORT% ^(UI + API + SQLite^)...
set "PORT=%DEV_PORT%"
start "Gap Scanner Dev" cmd /k "node server.js"

REM ---- Wait for the server to answer --------------------------
echo.
echo [*] Waiting for the dev server...
set "max_retries=45"
set "retry_count=0"

:check_server
if !retry_count! geq %max_retries% (
    echo [!] Server did not respond after %max_retries% attempts.
    echo [*] Check the dev window for errors.
    goto open_browser
)

ping -n 2 127.0.0.1 >nul
curl -s -o nul "%APP_URL%/" >nul 2>&1
if errorlevel 1 (
    set /a retry_count+=1
    echo [*] Waiting... !retry_count!/%max_retries%
    goto check_server
)

echo [OK] Dev server is up at %APP_URL%

:open_browser
echo.
echo [*] Opening browser to %APP_URL%...
echo.

tasklist /FI "IMAGENAME eq chrome.exe" 2>NUL | find /I /N "chrome.exe" >NUL
if "%ERRORLEVEL%"=="0" (
    powershell -Command "Start-Process 'chrome' -ArgumentList '--profile-directory=Default', '%APP_URL%'" >nul 2>&1
) else (
    start %APP_URL%
)

echo ============================================================
echo [OK] Gap Scanner Started
echo ============================================================
echo.
echo App:            %APP_URL%
echo Report API:     %APP_URL%/api/report   (POST)
echo Lead API:       %APP_URL%/api/lead     (POST)
echo Social card:    %APP_URL%/og.png
echo.
echo Tips:
echo   - Assessment questions live in src\data\questions.js
echo   - Leads are stored in data\gap-scanner.db (SQLite)
echo   - UI-only work with hot reload: npm run dev (proxies /api here)
echo   - Deploy with:  fly deploy  (see FLY.md)
echo.
echo To stop:
echo   - Close the dev window, or press Ctrl+C in it
echo   - Or just re-run this script; it kills the old one first
echo.
echo ============================================================
echo.

pause

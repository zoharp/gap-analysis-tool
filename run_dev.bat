@echo off
setlocal enabledelayedexpansion

REM ============================================================
REM Orcanos Gap Scanner - Dev Runner
REM Starts `vercel dev` = Vite UI + /api serverless routes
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

REM Is the Vercel CLI available? Without it there are no /api routes.
set "USE_VERCEL=1"
where vercel >nul 2>&1
if errorlevel 1 set "USE_VERCEL=0"

if "%USE_VERCEL%"=="0" (
    echo [!] Vercel CLI not found - falling back to Vite only.
    echo     UI and scoring will work, but /api/report and /api/lead
    echo     will 404, so no written assessment.
    echo     For the full stack run:  npm i -g vercel
    echo.
    set "APP_URL=http://localhost:%VITE_PORT%"
    echo [1/1] Starting Vite on port %VITE_PORT%...
    start "Gap Scanner Vite" cmd /k "npm run dev"
) else (
    echo [1/1] Starting vercel dev on port %DEV_PORT% ^(UI + API^)...
    start "Gap Scanner Dev" cmd /k "vercel dev --listen %DEV_PORT% --yes"
)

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
echo   - Leads go nowhere until a destination is set in .env
echo     (LEAD_WEBHOOK_URL / SUPABASE_* / HUBSPOT_TOKEN).
echo     Until then, watch the dev window for: [lead] NOT DELIVERED
echo   - Deploy with:  vercel --prod
echo.
echo To stop:
echo   - Close the dev window, or press Ctrl+C in it
echo   - Or just re-run this script; it kills the old one first
echo.
echo ============================================================
echo.

pause

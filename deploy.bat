@echo off
setlocal
cd /d "%~dp0"

REM ============================================================
REM Orcanos Gap Scanner - Deploy to Fly.io
REM   build -> commit -> push to GitHub -> fly deploy -> verify
REM
REM Production is the Fly app orcanos-gap-scanner, serving
REM https://gap-analysis.orcanos.ai, with the leads in a SQLite
REM file on its volume (see FLY.md). A green `fly deploy` proves
REM the machine is healthy, not that the domain serves the new
REM build, so the last step checks the live domain.
REM
REM Never deploy this project to Vercel: SQLite cannot run there
REM and a Vercel deploy would store no leads.
REM
REM NOTE: keep this file pure ASCII with CRLF. Box-drawing/arrow
REM characters get mangled by the console codepage and corrupt
REM the parser (see CLAUDE.md rule 9).
REM ============================================================

set "FLY_APP=orcanos-gap-scanner"
set "LIVE_URL=https://gap-analysis.orcanos.ai"

title Gap Scanner Deploy

echo.
echo ============================================================
echo  Orcanos Gap Scanner - Deploy to production (Fly.io)
echo ============================================================

REM ---- Preflight ---------------------------------------------
where fly >nul 2>&1
if errorlevel 1 (
    echo.
    echo [!] Fly CLI not found. Install it:
    echo     powershell -Command "iwr https://fly.io/install.ps1 -useb | iex"
    pause
    exit /b 1
)

fly auth whoami >nul 2>&1
if errorlevel 1 (
    echo.
    echo [!] Not logged in to Fly. Run:  fly auth login
    pause
    exit /b 1
)

where python >nul 2>&1
if errorlevel 1 (
    echo.
    echo [!] Python not found - the live verification step needs it.
    echo     Install Python 3, or deploy by hand with:  fly deploy
    pause
    exit /b 1
)

if not exist node_modules (
    echo.
    echo === node_modules missing - running npm install ===
    call npm install
    if errorlevel 1 (
        echo [!] npm install failed.
        pause
        exit /b 1
    )
)

REM Build locally first. A broken build must never reach GitHub,
REM and dist/ is what the verifier compares production against.
echo.
echo === Building ===
call npm run build
if errorlevel 1 (
    echo.
    echo [!] Build failed. Nothing was committed, pushed or deployed.
    pause
    exit /b 1
)

REM Audit is a warning, not a gate: a new advisory in a dev-only
REM tool should not block an urgent fix. CLAUDE.md wants it at 0.
echo.
echo === npm audit ===
call npm audit --audit-level=high >nul 2>&1
if errorlevel 1 (
    echo [!] npm audit reports high-severity issues. Deploying anyway;
    echo     run "npm audit fix" afterwards and redeploy.
) else (
    echo [OK] no high-severity vulnerabilities
)

REM ---- Commit ------------------------------------------------
set "HAS_CHANGES="
for /f "delims=" %%s in ('git status --porcelain') do set "HAS_CHANGES=1"

if not defined HAS_CHANGES (
    echo.
    echo === No uncommitted changes - deploying current HEAD ===
    goto push
)

echo.
git status --short
echo.
set "MSG="
set /p MSG="Commit message: "
if not defined MSG (
    echo No message provided, aborting. Nothing was deployed.
    pause
    exit /b 1
)

echo.
echo === Committing ===
git add -A
git commit -m "%MSG%"
if errorlevel 1 (
    echo [!] Commit failed. Nothing was deployed.
    pause
    exit /b 1
)

:push
echo.
echo === Pushing to GitHub ===
git push
if errorlevel 1 (
    echo [!] Push failed. Nothing was deployed.
    pause
    exit /b 1
)

REM ---- Deploy ------------------------------------------------
REM Remote build on Fly's builder - no local Docker needed. This
REM restarts the single machine: a few seconds of downtime, and
REM a report streaming at that moment is cut off.
echo.
echo === Deploying to Fly ^(%FLY_APP%^) ===
call fly deploy --app %FLY_APP% --remote-only
if errorlevel 1 (
    echo.
    echo [!] DEPLOY FAILED. Code is on GitHub; production still runs the
    echo     previous release. See the output above, or: fly logs
    pause
    exit /b 1
)

REM ---- Verify ------------------------------------------------
python "%~dp0verify_deploy.py" --url %LIVE_URL% --app %FLY_APP%
if errorlevel 1 (
    echo.
    echo [!] DEPLOYED BUT NOT VERIFIED. See the failed checks above.
    echo     Roll back if needed:  fly releases, then
    echo     fly deploy --image registry.fly.io/%FLY_APP%:^<tag^>
    pause
    exit /b 1
)

echo.
echo === Done! Deployed and verified live at %LIVE_URL% ===
echo.
echo Reminders:
echo   - Secrets change with: fly secrets set NAME=value  ^(no redeploy^)
echo   - If og.png changed, re-crawl it with the LinkedIn Post Inspector.
pause

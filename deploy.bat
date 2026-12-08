@echo off
REM ============================================================
REM RETIRED 2026-12-08. Production moved to Fly.io with a SQLite
REM lead store, which cannot run on Vercel - a Vercel deploy would
REM go green and then store no leads. Deploy with:  fly deploy
REM The old script is kept below until it is rewritten for Fly.
REM ============================================================
echo.
echo [!] deploy.bat is retired - production runs on Fly.io now.
echo     Deploy with:  npm run build, then fly deploy
echo     See FLY.md. Nothing was deployed.
echo.
pause
exit /b 1

cd /d "%~dp0"

REM ============================================================
REM Orcanos Gap Scanner - Deploy
REM   build -> commit -> push to GitHub -> vercel --prod -> verify
REM
REM A push alone does NOT deploy this project and `vercel --prod`
REM printing a URL does NOT prove the domain serves it, so the
REM last step checks the live production domain.
REM
REM NOTE: keep this file pure ASCII with CRLF. Box-drawing/arrow
REM characters get mangled by the console codepage and corrupt
REM the parser (see CLAUDE.md rule 7).
REM ============================================================

title Gap Scanner Deploy

echo.
echo ============================================================
echo  Orcanos Gap Scanner - Deploy to production
echo ============================================================

REM ---- Preflight ---------------------------------------------
where vercel >nul 2>&1
if errorlevel 1 (
    echo.
    echo Vercel CLI not found. Install it first:  npm i -g vercel
    pause
    exit /b 1
)

if not exist node_modules (
    echo.
    echo === node_modules missing - running npm install ===
    call npm install
    if errorlevel 1 (
        echo npm install failed.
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
    echo Build failed. Nothing was committed, pushed or deployed.
    pause
    exit /b 1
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
set /p MSG="Commit message: "
if "%MSG%"=="" (
    echo No message provided, aborting.
    exit /b 1
)

echo.
echo === Staging changes ===
git add -A
git status --short

echo.
echo === Committing ===
git commit -m "%MSG%"
if errorlevel 1 (
    echo Commit failed.
    pause
    exit /b 1
)

:push
echo.
echo === Pushing to GitHub ===
git push
if errorlevel 1 (
    echo Push failed. Nothing was deployed.
    pause
    exit /b 1
)

REM ---- Deploy ------------------------------------------------
REM What production serves right now, so the verifier can tell
REM whether the new build actually replaced it.
set "BEFORE=UNKNOWN"
where python >nul 2>&1
if not errorlevel 1 (
    for /f "delims=" %%v in ('python "%~dp0verify_deploy.py" --snapshot') do set "BEFORE=%%v"
)

echo.
echo === Deploying to production ^(vercel --prod^) ===
call vercel --prod --yes
if errorlevel 1 (
    echo.
    echo === DEPLOY FAILED. Code is on GitHub; production still runs old code. ===
    pause
    exit /b 1
)

REM ---- Verify ------------------------------------------------
where python >nul 2>&1
if errorlevel 1 (
    echo.
    echo === Python not found - skipping live verification. ===
    echo === Deploy was submitted, but production status is UNKNOWN. ===
    echo === Check https://gapscanner.orcanos.com/ manually. ===
    pause
    exit /b 1
)

python "%~dp0verify_deploy.py" --before "%BEFORE%"
if errorlevel 1 (
    echo.
    echo === DEPLOY SUBMITTED BUT NOT VERIFIED LIVE. See warnings above. ===
    echo === Check Vercel - Deployments, and Settings - Domains. ===
    pause
    exit /b 1
)

echo.
echo === Done! Deployed and verified live at https://gapscanner.orcanos.com/ ===
echo.
echo Reminders:
echo   - ANTHROPIC_API_KEY must be set in Vercel Environment Variables.
echo   - If og.png changed, re-crawl it with the LinkedIn Post Inspector.
pause

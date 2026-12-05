@echo off
setlocal DisableDelayedExpansion
rem Keep this bootstrap ASCII-only with CRLF line endings.
if not exist "%~dp0install.cjs" goto incomplete
set "academyApp=%QICHENG_HARNESS_APP%"
if defined academyApp goto found
if exist "%LOCALAPPDATA%\Programs\DeepSeek Harness\DeepSeek Harness.exe" set "academyApp=%LOCALAPPDATA%\Programs\DeepSeek Harness\DeepSeek Harness.exe"
if defined academyApp goto found
if exist "%LOCALAPPDATA%\DeepSeek Harness\DeepSeek Harness.exe" set "academyApp=%LOCALAPPDATA%\DeepSeek Harness\DeepSeek Harness.exe"
if defined academyApp goto found
if exist "%PROGRAMFILES%\DeepSeek Harness\DeepSeek Harness.exe" set "academyApp=%PROGRAMFILES%\DeepSeek Harness\DeepSeek Harness.exe"
if defined academyApp goto found
if exist "%PROGRAMFILES(X86)%\DeepSeek Harness\DeepSeek Harness.exe" set "academyApp=%PROGRAMFILES(X86)%\DeepSeek Harness\DeepSeek Harness.exe"
:found
if not defined academyApp goto missing
if not exist "%academyApp%" goto missing
set "ELECTRON_RUN_AS_NODE=1"
"%academyApp%" --expose-internals "%~dp0install.cjs" --app "%academyApp%" --kit "%~dp0."
set "academyExit=%errorlevel%"
goto done
:missing
echo Official DeepSeek Harness was not found.
echo Install it from https://www.deepseek.com/download/ and extract the full Academy ZIP.
echo No separate Node installation is required.
set "academyExit=1"
goto done
:incomplete
echo The Academy ZIP is incomplete. Extract all files before running Install.cmd.
set "academyExit=1"
:done
echo.
echo Press any key to close this window.
pause
exit /b %academyExit%

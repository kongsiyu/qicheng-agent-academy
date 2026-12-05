@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
set "academyApp=%QICHENG_HARNESS_APP%"
if defined academyApp goto found
if exist "%LOCALAPPDATA%\Programs\DeepSeek Harness\DeepSeek Harness.exe" set "academyApp=%LOCALAPPDATA%\Programs\DeepSeek Harness\DeepSeek Harness.exe"
if defined academyApp goto found
if exist "%LOCALAPPDATA%\DeepSeek Harness\DeepSeek Harness.exe" set "academyApp=%LOCALAPPDATA%\DeepSeek Harness\DeepSeek Harness.exe"
if defined academyApp goto found
if exist "%PROGRAMFILES%\DeepSeek Harness\DeepSeek Harness.exe" set "academyApp=%PROGRAMFILES%\DeepSeek Harness\DeepSeek Harness.exe"
:found
if not defined academyApp goto missing
if not exist "%academyApp%" goto missing
set "ELECTRON_RUN_AS_NODE=1"
"%academyApp%" --expose-internals "%~dp0install.cjs" --app "%academyApp%" --kit "%~dp0."
set "academyExit=%errorlevel%"
goto done
:missing
echo 没有找到官方 DeepSeek Harness。请先从 https://www.deepseek.com/download/ 安装客户端，再完整解压本包重试。无需另装 Node。
set "academyExit=1"
:done
echo.
echo Windows 安装入口尚未经过实机验收；遇到系统提示请按官方流程处理，不要关闭安全保护。
pause
exit /b %academyExit%

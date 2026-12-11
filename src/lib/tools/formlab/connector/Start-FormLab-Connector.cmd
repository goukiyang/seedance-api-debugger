@echo off
setlocal DisableDelayedExpansion
where.exe node.exe >nul 2>&1
if errorlevel 1 goto noNode
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) < 22 ? 1 : 0)" >nul 2>&1
if errorlevel 1 goto noNode
node.exe "%~dp0formlab-tuanjie-connector.mjs"
if errorlevel 1 pause
exit /b

:noNode
echo Install Node.js 22 or newer, then reopen this file from the extracted FormLab Connector folder.
pause
exit /b 1

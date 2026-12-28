@echo off
title Family Videoke - keep this window open
cd /d "%~dp0"
set "NODE=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" --version >nul 2>nul
if errorlevel 1 goto missing
set OPEN_SCREEN=1
"%NODE%" server.js
pause
exit /b
:missing
echo Node.js is needed. Get it from https://nodejs.org then run this again.
pause

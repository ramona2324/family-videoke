@echo off
title Let phones reach the videoke
set "SELF=%~f0"
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
"%PS%" -NoProfile -Command "if (([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { exit 0 } else { exit 1 }"
if errorlevel 1 (
  echo This marks the Wi-Fi you are on now as a private home network,
  echo and lets devices on it open the videoke on port 7464.
  echo Only do this on Wi-Fi you trust. Close this window to cancel.
  echo.
  pause
  "%PS%" -NoProfile -Command "Start-Process -FilePath $env:SELF -Verb RunAs"
  exit /b
)
"%PS%" -NoProfile -Command "$ErrorActionPreference='Stop'; try { Get-NetConnectionProfile -InterfaceAlias 'Wi-Fi' | Set-NetConnectionProfile -NetworkCategory Private; if (-not (Get-NetFirewallRule -DisplayName 'Family Videoke' -ErrorAction Ignore)) { New-NetFirewallRule -DisplayName 'Family Videoke' -Direction Inbound -Protocol TCP -LocalPort 7464 -Profile Private -RemoteAddress LocalSubnet -Action Allow | Out-Null }; 'Done. Phones on this Wi-Fi can now open the videoke.' } catch { 'That did not work: ' + $_.Exception.Message }"
pause

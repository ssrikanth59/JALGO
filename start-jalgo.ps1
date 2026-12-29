# JalGo One-Click Local Dev Launcher
# Starts FastAPI backend (port 8000, LAN-accessible for APK testing) and React web app (port 5173).

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

# Detect LAN IP so physical Android phones can connect to the same backend
$LanIP = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias "Wi-Fi*","Ethernet*" -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike "169.254.*" -and $_.IPAddress -ne "127.0.0.1" } |
  Select-Object -First 1 -ExpandProperty IPAddress)
if (-not $LanIP) { $LanIP = "<YOUR-PC-LAN-IP>" }

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  JalGo - Water Delivered. Business Connected." -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "Web App:          http://localhost:5173"
Write-Host "Shop Signup:      http://localhost:5173/register/shop"
Write-Host "Driver Signup:    http://localhost:5173/register/driver"
Write-Host "Super Admin:      http://localhost:5173/admin"
Write-Host "Track Order:      http://localhost:5173/track"
Write-Host "API Docs:         http://localhost:8000/docs"
Write-Host "APK (Emulator):   http://10.0.2.2:8000/api/v1" -ForegroundColor Yellow
Write-Host "APK (Real Phone): http://${LanIP}:8000/api/v1" -ForegroundColor Yellow
Write-Host "=====================================================" -ForegroundColor Cyan

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\backend'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\web'; npm run dev"

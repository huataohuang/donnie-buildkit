# Donnie 托盘图标修复脚本
# 功能：停止 Donnie → 确保 tray.ico 已替换 → 重启 Donnie
# 使用方法：右键此文件 → "使用 PowerShell 运行"

$dshRoot = if ($env:DSH_ROOT) { $env:DSH_ROOT } else { (Get-Location).Path }
$ErrorActionPreference = "Stop"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Donnie 托盘图标修复" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$donnieExe = "$env:LOCALAPPDATA\Programs\Donnie\Donnie.exe"
$trayIco   = "$env:LOCALAPPDATA\Programs\Donnie\resources\tray.ico"
$donnieIco = "$dshRoot\donnie-tray.ico"

# Step 1: 停止 Donnie
Write-Host "[1/3] 停止 Donnie..." -ForegroundColor Yellow
$proc = Get-Process -Name "Donnie" -ErrorAction SilentlyContinue
if ($proc) {
    Stop-Process -Name "Donnie" -Force
    Start-Sleep -Seconds 3
    Write-Host "  已停止。" -ForegroundColor Green
} else {
    Write-Host "  未在运行。" -ForegroundColor Green
}

# Step 2: 替换 tray.ico
Write-Host "[2/3] 替换 tray.ico..." -ForegroundColor Yellow
if (Test-Path $donnieIco) {
    Copy-Item $donnieIco $trayIco -Force
    Write-Host "  tray.ico 已替换为 Donnie 图标。" -ForegroundColor Green
} else {
    Write-Host "  找不到 donnie-tray.ico！" -ForegroundColor Red
    exit 1
}

# Step 3: 重启 Donnie
Write-Host "[3/3] 重启 Donnie..." -ForegroundColor Yellow
Start-Process $donnieExe
Start-Sleep -Seconds 2
Write-Host "  已启动。" -ForegroundColor Green

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  完成！请检查右下角托盘图标。" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "按任意键退出..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown')

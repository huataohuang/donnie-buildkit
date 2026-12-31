# Donnie app.asar 替换脚本
# 功能：停止 Donnie → 备份原 asar → 替换为修改版 → 复制 donnie-tray.ico → 重启
# 使用方法：右键此文件 → "使用 PowerShell 运行"

$dshRoot = if ($env:DSH_ROOT) { $env:DSH_ROOT } else { (Get-Location).Path }
$ErrorActionPreference = "Stop"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Donnie app.asar 替换脚本" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$donnieExe   = "$env:LOCALAPPDATA\Programs\Donnie\Donnie.exe"
$resourcesDir = "$env:LOCALAPPDATA\Programs\Donnie\resources"
$origAsar     = "$resourcesDir\app.asar"
$newAsar      = "$dshRoot\app.asar.new"
$donnieIco    = "$dshRoot\donnie-tray.ico"
$targetIco    = "$resourcesDir\donnie-tray.ico"

# Step 1: 停止 Donnie
Write-Host "[1/5] 停止 Donnie..." -ForegroundColor Yellow
$proc = Get-Process -Name "Donnie" -ErrorAction SilentlyContinue
if ($proc) {
    Stop-Process -Name "Donnie" -Force
    Start-Sleep -Seconds 3
    Write-Host "  已停止。" -ForegroundColor Green
} else {
    Write-Host "  未在运行。" -ForegroundColor Green
}

# Step 2: 备份原 app.asar
Write-Host "[2/5] 备份原 app.asar..." -ForegroundColor Yellow
if (Test-Path "$origAsar.bak") {
    Write-Host "  备份已存在，跳过。" -ForegroundColor Gray
} else {
    Copy-Item $origAsar "$origAsar.bak" -Force
    Write-Host "  已备份为 app.asar.bak" -ForegroundColor Green
}

# Step 3: 替换 app.asar
Write-Host "[3/5] 替换 app.asar..." -ForegroundColor Yellow
if (Test-Path $newAsar) {
    Copy-Item $newAsar $origAsar -Force
    Write-Host "  app.asar 已替换。" -ForegroundColor Green
} else {
    Write-Host "  找不到 app.asar.new！" -ForegroundColor Red
    exit 1
}

# Step 4: 复制 donnie-tray.ico
Write-Host "[4/5] 复制 donnie-tray.ico..." -ForegroundColor Yellow
if (Test-Path $donnieIco) {
    Copy-Item $donnieIco $targetIco -Force
    Write-Host "  donnie-tray.ico 已复制到 resources 目录。" -ForegroundColor Green
} else {
    Write-Host "  找不到 donnie-tray.ico！" -ForegroundColor Red
    exit 1
}

# Step 5: 重启 Donnie
Write-Host "[5/5] 重启 Donnie..." -ForegroundColor Yellow
Start-Process $donnieExe
Start-Sleep -Seconds 2
Write-Host "  已启动。" -ForegroundColor Green

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  完成！" -ForegroundColor Cyan
Write-Host "  - tray.ico 已替换为 Donnie 图标" -ForegroundColor White
Write-Host "  - app.asar 代码已改为加载 donnie-tray.ico" -ForegroundColor White
Write-Host "  - donnie-tray.ico 已放到 resources 目录" -ForegroundColor White
Write-Host "  - Donnie 升级不会覆盖 donnie-tray.ico" -ForegroundColor White
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "按任意键退出..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown')

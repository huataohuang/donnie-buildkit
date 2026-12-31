# Donnie 用户面板收缩态 · 账户卡 rail 适配部署
# 前置：tools/repack-sidebar.js 已生成 app.asar.sidebar-v09（含全部自校验）
# 行为：Donnie 运行中则中止（本脚本不杀进程，由用户手动退出 Donnie 后重跑）；
#       备份当前 app.asar（时间戳）→ 替换 → 哈希校验。替换后不自动启动 Donnie，
#       由用户手动启动并做实机验证（Ctrl+B 收缩 → rail 账户卡 + hover 气泡）。
# 回滚：复制 $resourcesDir\app.asar.bak-<ts> 回 app.asar。
# 使用方法：右键此文件 → "使用 PowerShell 运行"

$dshRoot = if ($env:DSH_ROOT) { $env:DSH_ROOT } else { (Get-Location).Path }
$ErrorActionPreference = "Stop"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Donnie 收缩态账户卡 v0.9 · 部署" -ForegroundColor Cyan
Write-Host "  仅替换 asar 内 @donnie/brand/client.js 单文件" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$resourcesDir = "$env:LOCALAPPDATA\Programs\Donnie\resources"
$origAsar     = "$resourcesDir\app.asar"
$newAsar      = "$dshRoot\app.asar.sidebar-v09"

if (-not (Test-Path $newAsar)) {
    Write-Host "找不到 $newAsar —— 请先运行: node donnie-shell\tools\repack-sidebar.js" -ForegroundColor Red
    exit 1
}

# Step 1: Donnie 运行检测（不杀进程）
Write-Host "[1/4] 检测 Donnie 进程..." -ForegroundColor Yellow
$proc = Get-Process -Name "Donnie" -ErrorAction SilentlyContinue
if ($proc) {
    Write-Host "  Donnie 正在运行——本部署不杀进程。请手动退出 Donnie 后重跑本脚本。" -ForegroundColor Red
    exit 1
}
Write-Host "  未在运行，可以部署。" -ForegroundColor Green

# Step 2: 备份当前 app.asar（按时间戳）
Write-Host "[2/4] 备份当前 app.asar..." -ForegroundColor Yellow
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
Copy-Item $origAsar "$origAsar.bak-$stamp" -Force
Write-Host "  已备份为 app.asar.bak-$stamp" -ForegroundColor Green

# Step 3: 替换
Write-Host "[3/4] 替换 app.asar..." -ForegroundColor Yellow
Copy-Item $newAsar $origAsar -Force
Write-Host "  已替换。" -ForegroundColor Green

# Step 4: 校验（替换后哈希比对）
Write-Host "[4/4] 校验..." -ForegroundColor Yellow
$h1 = (Get-FileHash $newAsar -Algorithm SHA256).Hash
$h2 = (Get-FileHash $origAsar -Algorithm SHA256).Hash
if ($h1 -ne $h2) {
    Write-Host "  校验失败！哈希不一致，请用备份恢复后重跑。" -ForegroundColor Red
    exit 1
}
Write-Host "  校验通过：部署文件与补丁产物一致。" -ForegroundColor Green

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  完成！请手动启动 Donnie 并验证：" -ForegroundColor White
Write-Host "    Ctrl+B 收缩 → 56px rail → 底部账户位 = 头像 + 用量色点" -ForegroundColor White
Write-Host "    hover 色点 250ms → 余额气泡（不被裁切、贴边翻转）" -ForegroundColor White
Write-Host "    再按 Ctrl+B → 展开恢复，账户卡与 v0.8 完全一致" -ForegroundColor White
Write-Host "  回滚：复制 $origAsar.bak-$stamp 回 app.asar" -ForegroundColor Gray
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "按任意键退出..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown')

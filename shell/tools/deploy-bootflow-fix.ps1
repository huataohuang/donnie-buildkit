# Donnie 开屏修复 · 部署脚本
# 流程：欢迎页纯动画（Donnie + 口号，3s）→ 自动结束 → 应用登录框（原样不动）
# 前置：donnie-shell/tools/repack-bootflow.js 已生成 app.asar.new
# 使用方法：右键此文件 → "使用 PowerShell 运行"
# 注意：运行后 Donnie 重启，当前 DSH 会话会中断（预期行为）

$dshRoot = if ($env:DSH_ROOT) { $env:DSH_ROOT } else { (Get-Location).Path }
$ErrorActionPreference = "Stop"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Donnie 开屏修复 · 部署" -ForegroundColor Cyan
Write-Host "  欢迎页：纯动画（Donnie + 口号）3s → 自动结束 → 登录框原样" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$donnieExe    = "$env:LOCALAPPDATA\Programs\Donnie\Donnie.exe"
$resourcesDir = "$env:LOCALAPPDATA\Programs\Donnie\resources"
$origAsar     = "$resourcesDir\app.asar"
$newAsar      = "$dshRoot\app.asar.new"

if (-not (Test-Path $newAsar)) {
    Write-Host "找不到 $newAsar —— 请先运行 donnie-shell\tools\repack-bootflow.js" -ForegroundColor Red
    exit 1
}

# Step 1: 停止 Donnie（等待进程完全退出，文件锁释放）
Write-Host "[1/5] 停止 Donnie..." -ForegroundColor Yellow
$proc = Get-Process -Name "Donnie" -ErrorAction SilentlyContinue
if ($proc) {
    Stop-Process -Name "Donnie" -Force
    $waited = 0
    while ((Get-Process -Name "Donnie" -ErrorAction SilentlyContinue) -and $waited -lt 15) {
        Start-Sleep -Milliseconds 500
        $waited += 0.5
    }
    if (Get-Process -Name "Donnie" -ErrorAction SilentlyContinue) {
        Write-Host "  Donnie 未在 15s 内退出，请手动关闭后重跑本脚本" -ForegroundColor Red
        exit 1
    }
    Write-Host "  已停止（等待 ${waited}s）。" -ForegroundColor Green
} else {
    Write-Host "  未在运行。" -ForegroundColor Green
}

# Step 2: 备份当前 app.asar（按时间戳）
Write-Host "[2/5] 备份当前 app.asar..." -ForegroundColor Yellow
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
Copy-Item $origAsar "$origAsar.bak-$stamp" -Force
Write-Host "  已备份为 app.asar.bak-$stamp" -ForegroundColor Green

# Step 3: 替换
Write-Host "[3/5] 替换 app.asar..." -ForegroundColor Yellow
Copy-Item $newAsar $origAsar -Force
Write-Host "  已替换。" -ForegroundColor Green

# Step 4: 校验（替换后哈希比对）
Write-Host "[4/5] 校验..." -ForegroundColor Yellow
$h1 = (Get-FileHash $newAsar -Algorithm SHA256).Hash
$h2 = (Get-FileHash $origAsar -Algorithm SHA256).Hash
if ($h1 -eq $h2) {
    Write-Host "  校验通过：部署文件与补丁产物一致。" -ForegroundColor Green
} else {
    Write-Host "  校验失败！哈希不一致，请检查磁盘后重跑。" -ForegroundColor Red
    exit 1
}

# Step 5: 重启
Write-Host "[5/5] 重启 Donnie..." -ForegroundColor Yellow
Start-Process $donnieExe
Start-Sleep -Seconds 2
Write-Host "  已启动。" -ForegroundColor Green

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  完成！开屏流程：" -ForegroundColor White
Write-Host "    1. 欢迎页：动画甜甜圈 + Donnie + 口号「甜一点，强很多！」（3 秒，无按钮）" -ForegroundColor White
Write-Host "    2. 欢迎页结束 → 主窗口 → 应用登录框（原样不动）" -ForegroundColor White
Write-Host "  回滚：复制 $resourcesDir\app.asar.bak-$stamp 回 app.asar" -ForegroundColor Gray
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "按任意键退出..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown')

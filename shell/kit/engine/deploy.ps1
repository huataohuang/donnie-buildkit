# engine/deploy.ps1 —— 备份 → 替换 → SHA256 复核（不自动启动 Donnie，绝不杀进程）。
# 用法：powershell -ExecutionPolicy Bypass -File deploy.ps1 [-NewAsar <out.asar>] [-KitDir <dir>]
# 系统执行策略禁止 .ps1 时，按文件内注释逐条使用内联命令。
param(
    [string]$NewAsar = "",
    [string]$KitDir = ""
)
$ErrorActionPreference = "Stop"

if (-not $KitDir) { $KitDir = Split-Path -Parent $PSScriptRoot }   # mod-kit/
if (-not $NewAsar) { $NewAsar = Join-Path $KitDir "reports\app.asar.kit-latest" }

$resources = Join-Path $env:LOCALAPPDATA "Programs\Donnie\resources"
$realAsar  = Join-Path $resources "app.asar"

Write-Host "=== Donnie Mod-Kit 部署 ==="
Write-Host "产物:   $NewAsar"
Write-Host "目标:   $realAsar"

# 1) 守卫：Donnie 运行中即中止（绝不杀进程）
$proc = Get-Process -Name "Donnie" -ErrorAction SilentlyContinue
if ($proc) {
    Write-Host "ABORT: Donnie 正在运行（pid $($proc.Id -join ', ')）。请退出 Donnie 后重跑（本脚本不杀进程）。" -ForegroundColor Red
    exit 2
}
Write-Host "[1/4] Donnie 未运行 ✓"

# 2) 产物存在性 + 体积守卫
if (-not (Test-Path $NewAsar)) { Write-Host "ABORT: 产物不存在: $NewAsar" -ForegroundColor Red; exit 1 }
$newSize = (Get-Item $NewAsar).Length
$oldSize = (Get-Item $realAsar).Length
# 实机 asar 含 unpacked 数据在磁盘目录，体积守卫只要求量级一致（±5%）
if ([Math]::Abs($newSize - $oldSize) / $oldSize -gt 0.05) {
    Write-Host "ABORT: 产物体积异常 (new=$newSize old=$oldSize)" -ForegroundColor Red; exit 1
}
Write-Host "[2/4] 产物体积守卫 ✓ ($newSize / $oldSize)"

# 3) 时间戳备份（bak 不自动清理，保留 ≥3 代由人工管理）
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$bak = Join-Path $resources "app.asar.bak-$ts"
Copy-Item $realAsar $bak -Force
Write-Host "[3/4] 已备份: $bak ($((Get-Item $bak).Length) bytes)"

# 4) 替换 + SHA256 复核
Copy-Item $NewAsar $realAsar -Force
$srcHash = (Get-FileHash $NewAsar -Algorithm SHA256).Hash
$dstHash = (Get-FileHash $realAsar -Algorithm SHA256).Hash
if ($srcHash -ne $dstHash) {
    Write-Host "FATAL: 替换后 SHA256 不一致！" -ForegroundColor Red
    Write-Host "  恢复命令: Copy-Item `"$bak`" `"$realAsar`" -Force"
    exit 1
}
Write-Host "[4/4] SHA256 复核 ✓ $dstHash"
Write-Host ""
Write-Host "部署完成。回滚: powershell -File rollback.ps1  （或手动 Copy-Item `"$bak`" `"$realAsar`"）"
Write-Host "提示：本脚本不自动启动 Donnie，请自行启动验证。"

# engine/rollback.ps1 —— 按 bak-<ts> 恢复 app.asar + 事后校验。
# 用法：powershell -ExecutionPolicy Bypass -File rollback.ps1 [-Backup <path>] [-List]
# 不带 -Backup 时自动选最新的 app.asar.bak-<ts>。
param(
    [string]$Backup = "",
    [switch]$List
)
$ErrorActionPreference = "Stop"

$resources = Join-Path $env:LOCALAPPDATA "Programs\Donnie\resources"
$realAsar  = Join-Path $resources "app.asar"

# 守卫：Donnie 运行中即中止
$proc = Get-Process -Name "Donnie" -ErrorAction SilentlyContinue
if ($proc) {
    Write-Host "ABORT: Donnie 正在运行。请退出后重跑（本脚本不杀进程）。" -ForegroundColor Red
    exit 2
}

$baks = Get-ChildItem -Path $resources -Filter "app.asar.bak-*" | Sort-Object Name -Descending
if ($List -or (-not $Backup -and $baks.Count -eq 0)) {
    Write-Host "可用备份（新→旧）："
    $baks | ForEach-Object { Write-Host ("  {0}  {1} bytes" -f $_.Name, $_.Length) }
    if (-not $Backup) { exit 0 }
}
if (-not $Backup) { $Backup = $baks[0].FullName }
if (-not (Test-Path $Backup)) { Write-Host "ABORT: 备份不存在: $Backup" -ForegroundColor Red; exit 1 }

Write-Host "回滚: $Backup → $realAsar"
Copy-Item $Backup $realAsar -Force
$srcHash = (Get-FileHash $Backup -Algorithm SHA256).Hash
$dstHash = (Get-FileHash $realAsar -Algorithm SHA256).Hash
if ($srcHash -ne $dstHash) {
    Write-Host "FATAL: 恢复后 SHA256 不一致！" -ForegroundColor Red; exit 1
}
Write-Host "回滚完成，SHA256 复核 ✓ $dstHash"
Write-Host "提示：本脚本不自动启动 Donnie。"

# 裁切 $dshRoot\Donnie 透明.png 中的甜甜圈图形（去掉下部英文字样）
# 策略：逐行扫描 alpha>0 的像素 → 行占用表 → 按"最大连续透明间隔"切成若干块，
#       取最大块（甜甜圈）→ 在该行范围内扫描列求包围盒 → 留 24px 边距裁切 →
#       等比缩放到最大边 480px → 输出 $dshRoot\donnie-logo.png（保留 Alpha）
$dshRoot = if ($env:DSH_ROOT) { $env:DSH_ROOT } else { (Get-Location).Path }
Add-Type -AssemblyName System.Drawing

$srcPath = '$dshRoot\Donnie 透明.png'
$outPath = '$dshRoot\donnie-logo.png'
$margin  = 24
$maxSide = 480

$bmp = New-Object System.Drawing.Bitmap($srcPath)
Write-Host ("source: {0}x{1} format={2}" -f $bmp.Width, $bmp.Height, $bmp.PixelFormat)

# 角点 alpha 诊断
$c = $bmp.GetPixel(0, 0); $c2 = $bmp.GetPixel(511, 5)
Write-Host ("corner(0,0) A={0} R={1} G={2} B={3}" -f $c.A, $c.R, $c.G, $c.B)
Write-Host ("top(511,5)  A={0} R={1} G={2} B={3}" -f $c2.A, $c2.R, $c2.G, $c2.B)

# 逐行扫描：记录每行是否有非透明像素（alpha 阈值 8），及该行的 min/max 列
$h = $bmp.Height; $w = $bmp.Width
$rowHas = New-Object 'bool[]' $h
$rowMin = New-Object 'int[]' $h
$rowMax = New-Object 'int[]' $h
for ($y = 0; $y -lt $h; $y++) {
  $min = -1; $max = -1
  for ($x = 0; $x -lt $w; $x++) {
    if ($bmp.GetPixel($x, $y).A -gt 8) {
      if ($min -lt 0) { $min = $x }
      $max = $x
    }
  }
  if ($min -ge 0) { $rowHas[$y] = $true; $rowMin[$y] = $min; $rowMax[$y] = $max }
}

# 找出连续非透明行块（块间至少 8 行全透明才算分隔，抗噪）
$blocks = @()
$inBlock = $false; $start = 0
for ($y = 0; $y -lt $h; $y++) {
  if ($rowHas[$y]) {
    if (-not $inBlock) { $inBlock = $true; $start = $y }
  } else {
    if ($inBlock) {
      # 检查后续 8 行是否也全透明，是则块结束
      $end = $y - 1
      $gap = $true
      for ($k = $y; $k -lt [Math]::Min($y + 8, $h); $k++) { if ($rowHas[$k]) { $gap = $false; break } }
      if ($gap) { $blocks += ,@($start, $end); $inBlock = $false }
    }
  }
}
if ($inBlock) { $blocks += ,@($start, $h - 1) }

Write-Host ("content blocks: " + $blocks.Count)
for ($i = 0; $i -lt $blocks.Count; $i++) { Write-Host ("  block {0}: rows {1}-{2} (h={3})" -f $i, $blocks[$i][0], $blocks[$i][1], ($blocks[$i][1] - $blocks[$i][0] + 1)) }

# 取最高的块（甜甜圈主体，文字块应更矮）
$best = $blocks | Sort-Object { $_[1] - $_[0] } -Descending | Select-Object -First 1
if (-not $best) { Write-Error 'no content found'; exit 1 }
$top = [Math]::Max(0, $best[0] - $margin)
$bot = [Math]::Min($h - 1, $best[1] + $margin)

# 在该行范围内求列包围盒
$colMin = $w; $colMax = -1
for ($y = $best[0]; $y -le $best[1]; $y++) {
  if ($rowHas[$y]) {
    if ($rowMin[$y] -lt $colMin) { $colMin = $rowMin[$y] }
    if ($rowMax[$y] -gt $colMax) { $colMax = $rowMax[$y] }
  }
}
$left  = [Math]::Max(0, $colMin - $margin)
$right = [Math]::Min($w - 1, $colMax + $margin)
$cw = $right - $left + 1; $ch = $bot - $top + 1
Write-Host ("crop rect: x={0} y={1} w={2} h={3}" -f $left, $top, $cw, $ch)

# 等比缩放到最大边 maxSide（高质量双三次插值）
$scale = [Math]::Min(1.0, $maxSide / [Math]::Max($cw, $ch))
$nw = [Math]::Max(1, [int][Math]::Round($cw * $scale))
$nh = [Math]::Max(1, [int][Math]::Round($ch * $scale))

$dst = New-Object System.Drawing.Bitmap($nw, $nh, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($dst)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
$g.DrawImage($bmp, (New-Object System.Drawing.Rectangle(0, 0, $nw, $nh)),
             (New-Object System.Drawing.Rectangle($left, $top, $cw, $ch)),
             [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose()

$bmp.Dispose()
$dst.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
$dst.Dispose()

$outBmp = New-Object System.Drawing.Bitmap($outPath)
$sizeKB = [Math]::Round((Get-Item $outPath).Length / 1KB, 1)
Write-Host ("output: {0}x{1} {2}KB format={3}" -f $outBmp.Width, $outBmp.Height, $sizeKB, $outBmp.PixelFormat)
$o = $outBmp.GetPixel(0, 0)
Write-Host ("output corner alpha = {0} (0 = 透明背景，正确)" -f $o.A)
$outBmp.Dispose()

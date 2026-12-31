# -*- coding: utf-8 -*-
"""裁切 %DSH_ROOT%/Donnie 透明.png 中的甜甜圈图形（去掉下部英文字样）。

策略：逐行扫描 alpha>8 的像素 -> 行占用表 -> 按连续非透明行分块（块间需 >=8 行
全透明分隔，抗噪）-> 取最高的块（甜甜圈主体，文字块更矮）-> 块内扫描列求包围盒
-> 留 24px 边距裁切 -> LANCZOS 等比缩放到最大边 480px -> 输出带 Alpha 的 PNG。
"""
import os
from PIL import Image

DSH_ROOT = os.environ.get("DSH_ROOT", ".")
SRC = os.path.join(DSH_ROOT, "Donnie 透明.png")
OUT = os.path.join(DSH_ROOT, "donnie-logo.png")
MARGIN = 24
MAX_SIDE = 480
ALPHA_THRESHOLD = 8
BLOCK_GAP = 8  # 块分隔所需的最小全透明行数

img = Image.open(SRC)
print("source:", img.size, "mode:", img.mode, "format:", img.format)
img = img.convert("RGBA")
w, h = img.size
alpha = img.getchannel("A")
px = alpha.load()

# 逐行扫描
row_has = [False] * h
row_min = [-1] * h
row_max = [-1] * h
for y in range(h):
    mn, mx = -1, -1
    for x in range(w):
        if px[x, y] > ALPHA_THRESHOLD:
            if mn < 0:
                mn = x
            mx = x
    if mn >= 0:
        row_has[y] = True
        row_min[y], row_max[y] = mn, mx

# 分块（块间至少 BLOCK_GAP 行全透明）
blocks = []
in_block = False
start = 0
for y in range(h):
    if row_has[y]:
        if not in_block:
            in_block = True
            start = y
    else:
        if in_block:
            end = y - 1
            gap = all(not row_has[k] for k in range(y, min(y + BLOCK_GAP, h)))
            if gap:
                blocks.append((start, end))
                in_block = False
if in_block:
    blocks.append((start, h - 1))

print("content blocks:", len(blocks))
for i, (a, b) in enumerate(blocks):
    print("  block %d: rows %d-%d (h=%d)" % (i, a, b, b - a + 1))

if not blocks:
    raise SystemExit("ERROR: no content found")

# 取最高的块 = 甜甜圈主体
top_block = max(blocks, key=lambda blk: blk[1] - blk[0])
b_top, b_bot = top_block
top = max(0, b_top - MARGIN)
bot = min(h - 1, b_bot + MARGIN)

col_min = min(row_min[y] for y in range(b_top, b_bot + 1) if row_has[y])
col_max = max(row_max[y] for y in range(b_top, b_bot + 1) if row_has[y])
left = max(0, col_min - MARGIN)
right = min(w - 1, col_max + MARGIN)
cw, ch = right - left + 1, bot - top + 1
print("crop rect: x=%d y=%d w=%d h=%d" % (left, top, cw, ch))

# 等比缩放
scale = min(1.0, MAX_SIDE / max(cw, ch))
nw, nh = max(1, round(cw * scale)), max(1, round(ch * scale))
crop = img.crop((left, top, right + 1, bot + 1))
out = crop.resize((nw, nh), Image.LANCZOS)
out.save(OUT, "PNG")

print("output: %dx%d %.1fKB" % (out.width, out.height, os.path.getsize(OUT) / 1024))
corner = out.getpixel((0, 0))
print("output corner RGBA =", corner)

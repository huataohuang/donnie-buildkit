# -*- coding: utf-8 -*-
"""从 donnie-logo.png 生成 Donnie 品牌圆角图标集（任务 #3 步骤 3）。

产物（写入 %DSH_ROOT%/_icon-out/）：
  - donnie-rounded.ico   多尺寸 ICO（256/128/64/48/32/24/16，全 BMP-DIB 帧，
                          奶油底圆角矩形 rx≈22%，四角透明，Lanczos 缩放，小尺寸主体放大）
  - donnie-rounded-512.png  512x512 RGBA 圆角卡（BrowserWindow icon.png 用）
  - _icon-preview.png    深浅双底拼图预览

视觉基准：donnie-logo.png（甜甜圈 + 透明底）/ 插件 DonutMark（奶油圆角卡）。
"""
import os
import struct

from PIL import Image, ImageDraw

DSH_ROOT = os.environ.get("DSH_ROOT", ".")

SRC_LOGO = os.path.join(DSH_ROOT, "donnie-logo.png")
OUT_DIR = os.path.join(DSH_ROOT, "_icon-out")
ICO_OUT = os.path.join(OUT_DIR, "donnie-rounded.ico")
PNG_OUT = os.path.join(OUT_DIR, "donnie-rounded-512.png")
PREVIEW_OUT = os.path.join(DSH_ROOT, "_icon-preview.png")

MASTER = 512
RX_RATIO = 0.22                      # 圆角半径 = 22% 边长
CREAM = (251, 248, 243, 255)         # 奶油底（取自现有品牌卡）
ICO_SIZES = [256, 128, 64, 48, 32, 24, 16]


def donut_frac(size):
    """各尺寸下甜甜圈主体占卡面比例；小尺寸放大主体防细节糊掉。"""
    if size <= 24:
        return 0.92
    if size <= 32:
        return 0.88
    if size <= 64:
        return 0.84
    return 0.80


def render_card(size):
    """渲染 size x size 奶油圆角卡 + 居中甜甜圈，四角透明。"""
    rx = max(1, round(size * RX_RATIO))
    card = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(card)
    draw.rounded_rectangle([0, 0, size - 1, size - 1], radius=rx, fill=CREAM)

    frac = donut_frac(size)
    dsize = round(size * frac)
    donut = LOGO.resize((dsize, round(dsize * LOGO.height / LOGO.width)), Image.LANCZOS)
    dx = (size - donut.width) // 2
    dy = (size - donut.height) // 2
    card.alpha_composite(donut, (dx, dy))
    return card


def encode_bmp_dib(img):
    """RGBA 图 -> ICO 专用 BMP-DIB（BITMAPINFOHEADER + 像素 XOR + AND 掩码）。"""
    w, h = img.size
    px = img.load()
    # BITMAPINFOHEADER：高度双倍（XOR + AND），32bpp BI_RGB
    header = struct.pack("<IiiHHIIiiII", 40, w, h * 2, 1, 32, 0, 0, 0, 0, 0, 0)
    xor = bytearray()
    for y in range(h - 1, -1, -1):          # 自底向上
        for x in range(w):
            r, g, b, a = px[x, y]
            xor += struct.pack("<BBBB", b, g, r, a)
    row_bytes = ((w + 31) // 32) * 4        # AND 掩码 1bpp，按 32bit 对齐
    and_mask = bytearray()
    for y in range(h - 1, -1, -1):
        row = bytearray(row_bytes)
        for x in range(w):
            if px[x, y][3] < 128:
                row[x // 8] |= 0x80 >> (x % 8)
        and_mask += row
    return bytes(header) + bytes(xor) + bytes(and_mask)


def build_ico(sizes):
    """按帧序手写 ICO 文件（PNG 帧在部分老上下文兼容差，统一 BMP 帧）。"""
    frames = [(s, encode_bmp_dib(render_card(s))) for s in sizes]
    ico = bytearray()
    ico += struct.pack("<HHH", 0, 1, len(frames))
    offset = 6 + 16 * len(frames)
    for s, blob in frames:
        ico += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(blob), offset)
        offset += len(blob)
    for _, blob in frames:
        ico += blob
    return bytes(ico)


def build_preview():
    """深浅双底拼图：每尺寸渲染到深灰/白色底上，标注尺寸。"""
    from PIL import ImageFont
    cols = len(ICO_SIZES)
    cell = 280          # 容纳最大 256px 帧按原尺寸展示
    gap = 8
    margin = 24
    W = margin * 2 + cols * (cell + gap)
    H = margin * 2 + 2 * (cell + 32)
    canvas = Image.new("RGB", (W, H), (245, 242, 238))
    draw = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.truetype("arial.ttf", 16)
    except OSError:
        font = ImageFont.load_default()
    for row, bg in enumerate([(64, 62, 60), (255, 255, 255)]):
        y0 = margin + row * (cell + 32)
        draw.rectangle([margin, y0, W - margin, y0 + cell], fill=bg)
        for col, s in enumerate(ICO_SIZES):
            icon = render_card(s)
            x = margin + col * (cell + gap) + (cell - s) // 2
            y = y0 + (cell - s) // 2
            canvas.paste(icon, (x, y), icon)
            draw.text((margin + col * (cell + gap) + cell // 2 - 14, y0 + cell + 6),
                      str(s), fill=(90, 85, 80), font=font)
    canvas.save(PREVIEW_OUT)
    print("preview ->", PREVIEW_OUT, canvas.size)


if __name__ == "__main__":
    os.makedirs(OUT_DIR, exist_ok=True)
    LOGO = Image.open(SRC_LOGO).convert("RGBA")
    print("logo:", LOGO.size)

    # 512 RGBA 圆角卡 PNG（窗口图标）
    master = render_card(MASTER)
    master.save(PNG_OUT)
    print("png ->", PNG_OUT, master.size)

    # 多尺寸 ICO
    ico_bytes = build_ico(ICO_SIZES)
    with open(ICO_OUT, "wb") as f:
        f.write(ico_bytes)
    print("ico ->", ICO_OUT, "%.1f KB, %d frames" % (len(ico_bytes) / 1024, len(ICO_SIZES)))

    # 自校验：PIL 重读
    chk = Image.open(ICO_OUT)
    print("verify frames:", sorted(chk.info.get("sizes", [])))

    build_preview()

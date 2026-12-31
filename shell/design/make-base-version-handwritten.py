# -*- coding: utf-8 -*-
"""Donnie Hero「Base Version」第三轮：在 D 基础上换成真手写拉丁体（仅生成预览图，不改任何代码/资产）。

输出：
  ./_base-version-badge-handwritten.png              主对比图（第二轮 D 对照 + 4 套手写候选）
  ./_base-version-badge-handwritten-recommended.png  唯一推荐 H1 的 1:1 大图（明暗 + ×2.5 细节）

保持不变：全红 #DA3426 / 暗色 #F06A5F、0.5px 全红下划线、裸标、下缘偏移 +0.8px、
标题-字标 7px、真实 hero 构图（DPR 1.882×、图标 55px、中文标题 26px/32px/500）。
唯一变化：D 的 cambriai.ttf（Cambria Italic 印刷衬线）→ 真手写 / 书法体拉丁字形。
用法：python assets/make-base-version-handwritten.py
"""
import os

DSH_ROOT = os.environ.get('DSH_ROOT', '.')
from PIL import Image, ImageDraw, ImageFont

FONTDIR = os.path.join(os.environ.get('WINDIR', 'C:\\Windows'), 'Fonts')
DPR = 1.882          # 用户截图实测 50 物理 px 字面高 / 26.6 CSS px
SS = 3               # 相对物理像素的超采样倍数（抗锯齿）
K = SS

FONT_CJK = os.path.join(FONTDIR, 'msyh.ttc')         # 微软雅黑 Regular（中文标题）
FONT_CJK_B = os.path.join(FONTDIR, 'msyhbd.ttc')     # 微软雅黑 Bold（图注）

# 第二轮 D 与手写体候选（均经 %WINDIR%\Fonts 探测 + 缺字豆腐块自检）
FONT_D = os.path.join(FONTDIR, 'cambriai.ttf')       # Cambria Italic（第二轮 D 基线对照）
FONT_H1 = os.path.join(FONTDIR, 'segoescb.ttf')      # Segoe Script Bold（连笔书法，唯一推荐）
FONT_H2 = os.path.join(FONTDIR, 'segoesc.ttf')       # Segoe Script Regular（连笔书法，细体）
FONT_H3 = os.path.join(FONTDIR, 'inkfree.ttf')       # Ink Free（随性手写笔迹，非连笔）
FONT_H4 = os.path.join(FONTDIR, 'segoepr.ttf')       # Segoe Print（手写印刷体，非连笔）

CHOCO, CREAM = '#6E4526', '#F2E8D9'
TITLE = '甜一点，强很多！'
BADGE_TEXT = 'Base Version'
TITLE_CSS = 26.0
LINE_CSS = 32.0
MARK_CSS = 55.0
GAP_ICON_CSS = 10.0
GAP_BADGE_CSS = 7.0

RED = '#DA3426'          # 亮色全红（对白底 4.67:1），严格不变
RED_DARK = '#F06A5F'     # 暗色全红（对 #1E1E1E 5.50:1），严格不变
CARD_CSS_REAL = 477.0    # 真实 hero 卡片宽度（CSS px）


def P(v):
    """物理/图纸像素 → 超采样工作像素。"""
    return int(round(v * K))


def css(c):
    """CSS 像素 → 超采样工作像素（含 DPR）。"""
    return int(round(c * DPR * K))


def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def font(path, css_px):
    return ImageFont.truetype(path, max(1, css(css_px)))


def sfont(path, sheet_px):
    """图纸注释字体：参数直接为物理像素。"""
    return ImageFont.truetype(path, max(1, P(sheet_px)))


def swidth(draw, text, fnt):
    """图纸文字宽度（物理像素）。"""
    b = draw.textbbox((0, 0), text, font=fnt)
    return (b[2] - b[0]) / K


def tracked_width(draw, text, fnt, tracking_css):
    """CSS px 宽度（含字距，字距作用于每字之后，末字不计）。"""
    w = sum(fnt.getlength(c) for c in text)
    w += css(tracking_css) * max(0, len(text) - 1)
    return w / (DPR * K)


def draw_tracked(draw, x, y, text, fnt, color, tracking_css):
    """在 (x, y) 处按字距绘制（工作坐标），返回结束 x。"""
    step = css(tracking_css)
    fill = color if isinstance(color, int) else rgb(color)
    cx = x
    for c in text:
        draw.text((cx, y), c, font=fnt, fill=fill)
        cx += fnt.getlength(c) + step
    return cx - step


def tight_ink(text, fnt, tracking_css):
    """返回 (left, top, right, bottom) 紧致墨迹边界，CSS px，相对绘制原点。"""
    w = int(css(tracked_width(_probe, text, fnt, tracking_css) + 24))
    h = int(css(56))
    im = Image.new('L', (w, h), 0)
    draw_tracked(ImageDraw.Draw(im), css(12), css(12), text, fnt, 255, tracking_css)
    b = im.getbbox()
    if b is None:
        return (0.0, 0.0, 0.0, 0.0)
    return tuple((v - css(12)) / (DPR * K) for v in b)


def draw_dashed_h(draw, x0, x1, y, color, dash=5, gap=5, width=1):
    """工作坐标下的水平虚线。"""
    x = x0
    step = P(dash + gap)
    while x < x1:
        draw.line([(x, y), (min(x + P(dash), x1), y)], fill=color, width=P(width))
        x += step


def make_donut_mark(size_css):
    """按 client.js DonutMark / icon.svg 的 viewBox 0 0 64 64 精确等价绘制。"""
    u = css(size_css) / 64.0
    pad = P(6)  # 旋转糖粒安全边距（工作坐标）

    def X(v):
        return int(round(v * u)) + pad

    def Y(v):
        return int(round(v * u)) + pad

    def R(v):
        return int(round(v * u))

    cw, ch = R(64) + 2 * pad, R(64) + 2 * pad
    layer = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle([X(2), Y(2), X(62), Y(62)], radius=R(14), fill=rgb(CREAM))
    d.ellipse([X(10), Y(10), X(54), Y(54)], fill=rgb(CHOCO))
    d.ellipse([X(24), Y(24), X(40), Y(40)], fill=rgb(CREAM))
    for cx, cy, r, col in [(20, 24, 2, '#F09595'), (44, 21, 2, '#97C459'),
                           (47, 38, 2, '#EF9F27'), (18, 40, 2, '#85B7EB')]:
        d.ellipse([X(cx - r), Y(cy - r), X(cx + r), Y(cy + r)], fill=rgb(col))
    for cx, cy, ww, hh, deg, col in [(41, 15.3, 6, 2.6, 30, '#F0997B'),
                                     (16, 32.3, 6, 2.6, -40, '#5DCAA5'),
                                     (44, 48.3, 6, 2.6, 20, '#ED93B1')]:
        sw, sh = R(ww + 12), R(hh + 12)
        s = Image.new('RGBA', (sw, sh), (0, 0, 0, 0))
        ImageDraw.Draw(s).rounded_rectangle(
            [pad, pad, pad + R(ww), pad + R(hh)], radius=R(1.3), fill=rgb(col))
        rot = s.rotate(-deg, resample=Image.BICUBIC, expand=True)
        layer.alpha_composite(rot, (X(cx) - rot.width // 2, Y(cy) - rot.height // 2))
    d = ImageDraw.Draw(layer)
    for cx, cy, px, col in [(28, 27, 3.4, '#FFFFFF'), (37, 27, 3.4, '#FFFFFF'),
                            (28.9, 27.6, 1.7, '#3A2A1E'), (36.1, 27.6, 1.7, '#3A2A1E')]:
        d.ellipse([X(cx - px), Y(cy - px), X(cx + px), Y(cy + px)], fill=rgb(col))
    pts = []
    for i in range(21):
        t = i / 20.0
        bx = (1 - t) ** 2 * 30 + 2 * (1 - t) * t * 32.4 + t ** 2 * 34.8
        by = (1 - t) ** 2 * 33.4 + 2 * (1 - t) * t * 35.6 + t ** 2 * 33.4
        pts.append((X(bx), Y(by)))
    d.line(pts, fill=rgb('#3A2A1E'), width=max(1, R(1.4)), joint='curve')
    return layer, pad


MARK, MARK_PAD = make_donut_mark(MARK_CSS)

_probe = ImageDraw.Draw(Image.new('RGB', (10, 10)))
F_TITLE = font(FONT_CJK, TITLE_CSS)
TITLE_BOX = _probe.textbbox((0, 0), TITLE, font=F_TITLE)
TITLE_W = (TITLE_BOX[2] - TITLE_BOX[0]) / (DPR * K)
TITLE_INK = (TITLE_BOX[3] - TITLE_BOX[1]) / (DPR * K)


def contrast(h1, h2):
    def lum(h):
        c = [v / 255.0 for v in rgb(h)]
        c = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    a, b = sorted([lum(h1), lum(h2)], reverse=True)
    return (a + 0.05) / (b + 0.05)


# ---------------------------------------------------------------- 候选方案
# 全部满足：整串统一红 + 0.5px 全红下划线 + 裸标 + 下缘 +0.8px + 7px 标题间距。
# 连笔手写（H1/H2）字距设 0em，避免 +0.02em 拆断连笔；H3/H4 非连笔沿用 +0.02em。
# underline.gap 以第二轮 D 的 2.2 为基线适度加大，避开手写体下伸环笔与基线起伏；
# underline.extend 把下划线补到连笔收笔 overhang 之外，避免右端短一截。
OPTIONS = [
    {
        'id': 'D', 'name': '第二轮 D（基线对照）', 'sub': 'Cambria Italic',
        'tag': '保持不变', 'recommended': False, 'handwritten': False,
        'font_file': 'cambriai.ttf',
        'size': 12.5, 'tracking': 0.02, 'ink_delta': 0.8,
        'underline': {'gap': 2.2, 'width': 0.5, 'extend': 0.0},
        'spec': 'cambriai.ttf 12.5px · +0.02em · 全红 + 0.5px 下划线（印刷斜体）',
    },
    {
        'id': 'H1', 'name': 'Segoe Script Bold · 连笔书法', 'sub': '唯一推荐',
        'tag': '唯一推荐', 'recommended': True, 'handwritten': True,
        'font_file': 'segoescb.ttf',
        'size': 12.5, 'tracking': 0.0, 'ink_delta': 0.8,
        'underline': {'gap': 3.0, 'width': 0.5, 'extend': 2.2},
        'spec': 'segoescb.ttf 12.5px · 0em 保连笔 · 全红 + 0.5px 下划线（间距 3.0 / 右补 +2.2）',
    },
    {
        'id': 'H2', 'name': 'Segoe Script Regular · 细连笔', 'sub': '同字形轻体',
        'tag': '轻体备选', 'recommended': False, 'handwritten': True,
        'font_file': 'segoesc.ttf',
        'size': 12.5, 'tracking': 0.0, 'ink_delta': 0.8,
        'underline': {'gap': 3.0, 'width': 0.5, 'extend': 2.2},
        'spec': 'segoesc.ttf 12.5px · 0em 保连笔 · 全红 + 0.5px 下划线（细体发虚）',
    },
    {
        'id': 'H3', 'name': 'Ink Free · 随性手写笔迹', 'sub': '非连笔手写',
        'tag': '随性手写', 'recommended': False, 'handwritten': True,
        'font_file': 'inkfree.ttf',
        'size': 13.5, 'tracking': 0.02, 'ink_delta': 0.8,
        'underline': {'gap': 2.6, 'width': 0.5, 'extend': 0.0},
        'spec': 'inkfree.ttf 13.5px · +0.02em · 全红 + 0.5px 下划线（手绘笔迹，无连笔）',
    },
    {
        'id': 'H4', 'name': 'Segoe Print · 手写印刷体', 'sub': '最高易读性',
        'tag': '易读备选', 'recommended': False, 'handwritten': True,
        'font_file': 'segoepr.ttf',
        'size': 12.0, 'tracking': 0.02, 'ink_delta': 0.8,
        'underline': {'gap': 2.6, 'width': 0.5, 'extend': 0.0},
        'spec': 'segoepr.ttf 12.0px · +0.02em · 全红 + 0.5px 下划线（手写印刷，无连笔）',
    },
]


def badge_metrics(opt):
    """计算字标布局尺寸（CSS px）、紧致墨迹高与左右 overhang（CSS px）。"""
    f = font(os.path.join(FONTDIR, opt['font_file']), opt['size'])
    tr = opt['tracking']
    b = tight_ink(BADGE_TEXT, f, tr)
    w = tracked_width(_probe, BADGE_TEXT, f, tr)
    return f, w, b[3] - b[1], b[0], b[2] - w, b[3]


def draw_badge(canvas, opt, x_phys, ink_bottom_phys, dark=False):
    """按给定 ink 底线绘制字标（与 D 完全同一基线与下缘 +0.8px）。"""
    d = ImageDraw.Draw(canvas)
    f, w_css, ink_h, ink_left, ink_right_over, max_bottom = badge_metrics(opt)
    col = RED_DARK if dark else RED
    y_work = P(ink_bottom_phys - (opt['ink_delta'] + max_bottom) * DPR)
    x_work = P(x_phys)
    draw_tracked(d, x_work, y_work, BADGE_TEXT, f, col, opt['tracking'])
    ul = opt['underline']
    if ul:
        yy = P(ink_bottom_phys + (opt['ink_delta'] + ul['gap']) * DPR)
        ul_w = w_css + max(0.0, ink_right_over) + ul['extend']
        d.line([(x_work, yy), (x_work + P(ul_w * DPR), yy)],
               fill=rgb(col), width=max(1, P(ul['width'] * DPR)))
    return w_css, ul_w


def draw_hero(canvas, opt, left_x_phys, center_y_phys, dark=False, guides=False):
    """按真实 hero 构图绘制：55px DonutMark + 10px + 26px 标题 + 7px + 字标。"""
    d = ImageDraw.Draw(canvas)
    _, w_badge, ink_h, _, _, _ = badge_metrics(opt)
    total_css = MARK_CSS + GAP_ICON_CSS + TITLE_W + GAP_BADGE_CSS + w_badge
    total_phys = total_css * DPR
    x = left_x_phys
    cy = center_y_phys

    canvas.paste(MARK, (P(x) - MARK_PAD, P(cy - MARK_CSS * DPR / 2.0) - MARK_PAD), MARK)

    tx = x + (MARK_CSS + GAP_ICON_CSS) * DPR
    ty = cy - (TITLE_BOX[1] + TITLE_BOX[3]) / (2.0 * K)
    d.text((P(tx) - TITLE_BOX[0], P(ty)), TITLE, font=F_TITLE,
           fill=rgb('#F2EFEA' if dark else '#1F1F1F'))

    ink_bottom = cy + TITLE_INK * DPR / 2.0
    bx = tx + (TITLE_W + GAP_BADGE_CSS) * DPR
    draw_badge(canvas, opt, bx, ink_bottom, dark=dark)

    if guides:
        gc = rgb('#5A524B' if dark else '#E0D8CC')
        g2 = rgb('#8A7060' if dark else '#D5BFA8')
        for yy in (cy - LINE_CSS * DPR / 2.0, cy + LINE_CSS * DPR / 2.0):
            draw_dashed_h(d, P(x), P(x + total_phys), P(yy), gc)
        for yy in (cy - TITLE_INK * DPR / 2.0, cy + TITLE_INK * DPR / 2.0):
            draw_dashed_h(d, P(x), P(x + total_phys), P(yy), g2)
    return total_css


def check_no_tofu(path, chars):
    """确认每个字符在给定字体中都有独立字形（非 .notdef 豆腐块）。"""
    f = ImageFont.truetype(path, css(40))
    missing = Image.new('L', (css(48), css(48)), 0)
    ImageDraw.Draw(missing).text((css(8), css(8)), '\uFFFF', font=f, fill=255)
    ref = missing.tobytes()
    bad = []
    for ch in chars:
        im = Image.new('L', (css(48), css(48)), 0)
        ImageDraw.Draw(im).text((css(8), css(8)), ch, font=f, fill=255)
        if im.tobytes() == ref:
            bad.append(ch)
    return bad


def main():
    # ------------------------------------------------------------ 字体与字形自检
    files = [FONT_CJK, FONT_CJK_B] + [os.path.join(FONTDIR, o['font_file']) for o in OPTIONS]
    assert all(os.path.isfile(p) for p in files), '缺少字体文件: %s' % [p for p in files if not os.path.isfile(p)]
    for o in OPTIONS:
        bad = check_no_tofu(os.path.join(FONTDIR, o['font_file']), BADGE_TEXT)
        assert not bad, '%s 缺字豆腐块: %s' % (o['font_file'], ''.join(bad))
    tofu = check_no_tofu(FONT_CJK, TITLE)
    assert not tofu, '中文标题出现缺字豆腐块: %s' % ''.join(tofu)
    print('handwritten fonts OK:', ', '.join(os.path.basename(o['font_file']) for o in OPTIONS))
    print('all "Base Version" glyphs OK (no tofu); CJK title glyphs OK: no tofu')

    # ------------------------------------------------------------ 主对比图
    W, MARGIN = 1180, 24
    ROW_W = W - 2 * MARGIN
    INNER_PAD = 16
    CARD_W = ROW_W - 2 * INNER_PAD
    CARD_H = 118
    ROW_H = 40 + CARD_H + 38 + 2 * INNER_PAD
    ROW_GAP = 12
    HEAD_H = 110
    FOOT_H = 370
    H = HEAD_H + len(OPTIONS) * ROW_H + (len(OPTIONS) - 1) * ROW_GAP + FOOT_H + MARGIN

    canvas = Image.new('RGB', (P(W), P(H)), rgb('#F6F4F0'))
    d = ImageDraw.Draw(canvas)
    f_h1 = sfont(FONT_CJK_B, 30)
    f_sub = sfont(FONT_CJK, 18)
    f_row = sfont(FONT_CJK_B, 22)
    f_spec = sfont(FONT_CJK, 16)
    f_tag = sfont(FONT_CJK_B, 14)
    f_note_s = sfont(FONT_CJK, 16)

    d.text((P(MARGIN), P(18)), 'Donnie Hero · 「Base Version」第三轮：手写拉丁风格 · 颜色与下划线不变',
           font=f_h1, fill=rgb('#2B211A'))
    d.text((P(MARGIN), P(58)),
           'DPR 1.882× ｜ 图标 55px ｜ 标题 26px / 32px / 500（字面高 25.3px）｜ 图标-标题 10px ｜ 标题-字标 7px ｜ 首行为第二轮 D 对照',
           font=f_sub, fill=rgb('#7A6C60'))
    d.text((P(MARGIN), P(82)),
           '全红 #DA3426 / 暗色 #F06A5F + 0.5px 全红下划线 + 下缘 +0.8px 全部保持；仅将 D 的 Cambria Italic 换成真手写/书法体。',
           font=f_sub, fill=rgb('#9B8E82'))

    y = HEAD_H
    for opt in OPTIONS:
        rec = opt['recommended']
        bg = '#FFFDF8' if rec else '#FFFFFF'
        bd = RED if rec else '#E6E0D8'
        bw = 2.5 if rec else 1.0
        d.rounded_rectangle([P(MARGIN), P(y), P(MARGIN + ROW_W), P(y + ROW_H)],
                            radius=P(14), fill=rgb(bg), outline=rgb(bd), width=P(bw))

        row_title = '%s · %s' % (opt['id'], opt['name'])
        d.text((P(MARGIN + INNER_PAD), P(y + 8)),
               row_title, font=f_row, fill=rgb(RED if rec else '#2B211A'))
        d.text((P(MARGIN + INNER_PAD + swidth(d, row_title, f_row) + 16), P(y + 12)),
               '「%s」' % opt['sub'], font=f_spec, fill=rgb('#8A7C70'))
        tag = opt['tag']
        tw = swidth(d, tag, f_tag)
        tx = MARGIN + ROW_W - INNER_PAD - tw - 22
        d.rounded_rectangle([P(tx), P(y + 8), P(tx + tw + 22), P(y + 34)],
                            radius=P(9), fill=rgb(RED if rec else '#F0ECE6'))
        d.text((P(tx + 11), P(y + 11)), tag, font=f_tag,
               fill=rgb('#FFFDF8' if rec else '#7A6C60'))

        cy0 = y + 40
        d.rounded_rectangle(
            [P(MARGIN + INNER_PAD), P(cy0), P(MARGIN + INNER_PAD + CARD_W), P(cy0 + CARD_H)],
            radius=P(16), fill=rgb('#FFFFFF'), outline=rgb('#ECE7DF'), width=P(1))
        _, w_badge, ink_h, ink_left, ink_over, _ = badge_metrics(opt)
        hero_w = MARK_CSS + GAP_ICON_CSS + TITLE_W + GAP_BADGE_CSS + w_badge
        left_x = MARGIN + INNER_PAD + (CARD_W - hero_w * DPR) / 2.0
        draw_hero(canvas, opt, left_x, cy0 + CARD_H / 2.0)

        sy = cy0 + CARD_H + 12
        d.text((P(MARGIN + INNER_PAD), P(sy)), opt['spec'], font=f_spec,
               fill=rgb(RED if rec else '#6B5E53'))
        m = '宽 %.1f · 字面高 %.1f（%.0f%%）· 整行 %.0f/477 · over %+.2f' % (
            w_badge, ink_h, ink_h / TITLE_INK * 100, hero_w, ink_over)
        mw = swidth(d, m, f_tag)
        d.text((P(MARGIN + ROW_W - INNER_PAD - mw), P(sy + 2)), m, font=f_tag, fill=rgb('#9B8E82'))

        y += ROW_H + ROW_GAP

    # ------------------------------------------------------------ 底部说明 + 暗色实演
    fy = y + 2
    d.rounded_rectangle([P(MARGIN), P(fy), P(W - MARGIN), P(H - MARGIN)],
                        radius=P(12), fill=rgb('#EFE7DB'), outline=rgb('#DECDB8'), width=P(1))
    opt_h1 = OPTIONS[1]
    _, w_h1, h_h1, il_h1, ov_h1, _ = badge_metrics(opt_h1)
    row_h1 = MARK_CSS + GAP_ICON_CSS + TITLE_W + GAP_BADGE_CSS + w_h1
    c_light = contrast(RED, '#FFFFFF')
    c_dark = contrast(RED_DARK, '#1E1E1E')

    d.text((P(MARGIN + 18), P(fy + 12)),
           '唯一推荐 H1（segoescb.ttf）：12.5/26 = 0.48，字面高 %.1fpx = 标题 %.1fpx 的 %.0f%%，'
           '落在 35–42%% 从属区间上沿，明显弱于中文标题。' % (h_h1, TITLE_INK, h_h1 / TITLE_INK * 100),
           font=f_note_s, fill=rgb('#3A2A1E'))
    d.text((P(MARGIN + 18), P(fy + 38)),
           '宽 %.1fpx（D 66.6px），整行 %.0fpx < 约 %.0fpx 卡片宽，留白 %.0fpx；'
           '亮 #DA3426 %.1f:1 / 暗 #F06A5F %.1f:1（颜色不变）。' % (
               w_h1, row_h1, CARD_CSS_REAL, CARD_CSS_REAL - row_h1, c_light, c_dark),
           font=f_note_s, fill=rgb('#6B5846'))
    d.text((P(MARGIN + 18), P(fy + 64)),
           '连笔与字距：手写连笔用 0em（不能沿用 +0.02em，否则拆断笔画）；首字「B」起笔墨迹 +%.2fpx，光学间距 %.2fpx，不挤压感叹号。' % (
               il_h1, GAP_BADGE_CSS + il_h1),
           font=f_note_s, fill=rgb('#8A7C70'))
    d.text((P(MARGIN + 18), P(fy + 90)),
           '下划线关系：末字「n」收笔右 overhang +%.2fpx，下划线右端补 +2.2px 覆盖；间距 2.2→3.0（距字标墨迹 4.6px），不与下伸环笔打架。' % ov_h1,
           font=f_note_s, fill=rgb('#8A7C70'))
    d.text((P(MARGIN + 18), P(fy + 116)),
           '小尺寸可读性：H1 粗笔画连笔在 12.5px 可辨；H2 细体发虚，H3 手绘笔迹 / H4 手写印刷体易读但无连笔。',
           font=f_note_s, fill=rgb('#8A7C70'))
    d.text((P(MARGIN + 18), P(fy + 140)),
           '剔除：Gabriola（发丝细+过窄）、Comic Sans / MV Boli（卡通不符）；edwardi / brushsc / lhnd / fressc / mistral 本机未安装。',
           font=f_note_s, fill=rgb('#8A7C70'))

    dy = fy + 170
    d.rounded_rectangle([P(MARGIN + 18), P(dy), P(W - MARGIN - 18), P(H - MARGIN - 12)],
                        radius=P(10), fill=rgb('#1E1E1E'), outline=rgb('#33302C'), width=P(1))
    d.text((P(MARGIN + 32), P(dy + 12)), '暗色主题实演 · 全红 #F06A5F（D 与 4 套手写候选同框）',
           font=f_tag, fill=rgb(RED_DARK))
    draw_hero(canvas, opt_h1, MARGIN + 150, dy + 84, dark=True)
    mini_x = MARGIN + 32
    mini_y = dy + 152
    for o in OPTIONS:
        d.text((P(mini_x), P(mini_y - 20)), '%s · %s' % (o['id'], o['font_file']),
               font=sfont(FONT_CJK_B, 13), fill=rgb(RED_DARK if o['recommended'] else '#8A7060'))
        draw_badge(canvas, o, mini_x, mini_y + 22, dark=True)
        mini_x += 218

    out = canvas.resize((W, H), Image.LANCZOS)
    dest = os.path.join(DSH_ROOT, '_base-version-badge-handwritten.png')
    out.save(dest, 'PNG', optimize=True)
    print('saved:', dest, out.size)

    # ------------------------------------------------------------ 推荐方案 1:1 大图
    RW, RM = 1080, 28
    RH = 690
    rc = Image.new('RGB', (P(RW), P(RH)), rgb('#F6F4F0'))
    rd = ImageDraw.Draw(rc)
    rd.text((P(RM), P(18)), '唯一推荐 H1 · Segoe Script Bold 手写连笔全红（1:1 观感）',
            font=f_h1, fill=rgb('#2B211A'))
    rd.text((P(RM), P(58)),
           '「Base Version」segoescb.ttf 12.5px / 16px · 0em 保连笔 · 全红 #DA3426 + 0.5px 全红下划线 · 下缘 +0.8px',
           font=f_sub, fill=rgb('#7A6C60'))

    card_x, card_y, card_w, card_h = RM, 96, RW - 2 * RM, 168
    rd.rounded_rectangle([P(card_x), P(card_y), P(card_x + card_w), P(card_y + card_h)],
                         radius=P(28), fill=rgb('#FFFFFF'), outline=rgb('#E6E0D8'), width=P(1))
    lx = card_x + (card_w - row_h1 * DPR) / 2.0
    draw_hero(rc, opt_h1, lx, card_y + card_h / 2.0, guides=True)
    rd.text((P(card_x + 20), P(card_y + card_h - 26)),
            '辅助线：32px 行高（灰）· %.1fpx 标题字面高（棕）· 字标下缘 +0.8px' % TITLE_INK,
            font=f_tag, fill=rgb('#A29589'))

    dcard_y = card_y + card_h + 24
    rd.rounded_rectangle([P(card_x), P(dcard_y), P(card_x + card_w), P(dcard_y + card_h)],
                         radius=P(28), fill=rgb('#1E1E1E'), outline=rgb('#33302C'), width=P(1))
    draw_hero(rc, opt_h1, lx, dcard_y + card_h / 2.0, dark=True)
    rd.text((P(card_x + 20), P(dcard_y + card_h - 26)),
            '暗色主题：全红 #F06A5F，对比度 %.1f:1' % c_dark,
            font=f_tag, fill=rgb('#8E857D'))

    zy = dcard_y + card_h + 26
    zw, zh = 505, 118
    rd.rounded_rectangle([P(RM), P(zy), P(RM + zw), P(zy + zh)],
                         radius=P(12), fill=rgb('#FFFDF8'), outline=rgb('#DECDB8'), width=P(1))
    rd.text((P(RM + 16), P(zy + 10)), '字标细节 ×2.5', font=f_tag, fill=rgb('#8A7C70'))
    detail = Image.new('RGB', (P(190), P(34)), rgb('#FFFDF8'))
    draw_badge(detail, opt_h1, 8, 24)
    rc.paste(detail.resize((P(475), P(85)), Image.LANCZOS), (P(RM + 15), P(zy + 28)))

    rd.text((P(RM + zw + 24), P(zy + 18)),
            '参数：12.5px / 16px · 字距 0em（保连笔）',
            font=f_spec, fill=rgb('#3A2A1E'))
    rd.text((P(RM + zw + 24), P(zy + 50)),
            '宽 %.1fpx · 字面高 %.1fpx · 与标题间距 7px' % (w_h1, h_h1),
            font=f_spec, fill=rgb('#6B5846'))
    rd.text((P(RM + zw + 24), P(zy + 82)),
            '整行 %.0fpx · 亮 %.1f:1 / 暗 %.1f:1' % (row_h1, c_light, c_dark),
            font=f_spec, fill=rgb('#8A7C70'))

    out2 = rc.resize((RW, RH), Image.LANCZOS)
    dest2 = os.path.join(DSH_ROOT, '_base-version-badge-handwritten-recommended.png')
    out2.save(dest2, 'PNG', optimize=True)
    print('saved:', dest2, out2.size)

    # ------------------------------------------------------------ 定量报表
    print('\n%-3s %-14s %5s %6s %7s %7s %7s %7s %7s %7s %8s' % (
        'ID', 'font', 'size', 'track', 'w_css', 'ink_h', 'ink%', 'row', 'L_ink', 'overR', 'ul_w'))
    for o in OPTIONS:
        _, bw, ih, il, ov, _ = badge_metrics(o)
        ul_w = bw + max(0.0, ov) + o['underline']['extend']
        row = MARK_CSS + GAP_ICON_CSS + TITLE_W + GAP_BADGE_CSS + bw
        print('%-3s %-14s %5.1f %+6.3f %7.1f %7.1f %6.0f%% %7.1f %+7.2f %+7.2f %8.2f' % (
            o['id'], o['font_file'], o['size'], o['tracking'],
            bw, ih, ih / TITLE_INK * 100, row, il, ov, ul_w))
    print('title ink %.2f CSS px, width %.2f CSS px; light red contrast %.2f:1, dark red contrast %.2f:1' % (
        TITLE_INK, TITLE_W, c_light, c_dark))


if __name__ == '__main__':
    main()

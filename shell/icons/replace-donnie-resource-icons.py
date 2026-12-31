# -*- coding: utf-8 -*-
"""替换 Donnie 安装目录 resources 下的图标文件（任务 #3 步骤 3-4）。

规则：时间戳备份 -> 替换 -> 回读校验（尺寸/角点 alpha/帧集）。
exe 资源不在本脚本范围（Donnie 运行守卫，见 replace-exe-icon.py）。
"""
import os
import shutil

from PIL import Image

DSH_ROOT = os.environ.get("DSH_ROOT", ".")
LOCALAPPDATA = os.environ.get("LOCALAPPDATA", "")

RES = os.path.join(LOCALAPPDATA, "Programs", "Donnie", "resources")
NEW_ICO = os.path.join(DSH_ROOT, "_icon-out", "donnie-rounded.ico")
NEW_PNG = os.path.join(DSH_ROOT, "_icon-out", "donnie-rounded-512.png")

TS = "20261230-1605"
JOBS = [
    # (新文件, 目标, 目标备份名)
    (NEW_ICO, os.path.join(RES, "tray.ico"), "tray.ico.bak-" + TS),
    (NEW_ICO, os.path.join(RES, "donnie-tray.ico"), "donnie-tray.ico.bak-" + TS),
    (NEW_PNG, os.path.join(RES, "icon.png"), "icon.png.bak-" + TS),
]


def verify(path):
    img = Image.open(path)
    if path.endswith(".ico"):
        frames = sorted(img.info.get("sizes", []))
        img.size = (256, 256)
        corner = img.load()[0, 0]
        print("  verify %s: frames=%s corner256=%s" % (os.path.basename(path), frames, corner))
        assert corner[3] == 0, "256 帧角点未透明"
        assert (256, 256) in frames and (16, 16) in frames, "帧集缺失"
    else:
        corner = img.convert("RGBA").load()[0, 0]
        print("  verify %s: %s mode=%s corner=%s" % (os.path.basename(path), img.size, img.mode, corner))
        assert corner[3] == 0, "PNG 角点未透明"
        assert img.size == (512, 512), "PNG 尺寸异常"


def main():
    for src, dst, bak in JOBS:
        print("-> %s" % os.path.basename(dst))
        if os.path.exists(dst) and not os.path.exists(os.path.join(RES, bak)):
            shutil.copy2(dst, os.path.join(RES, bak))
            print("   backup -> %s (%d bytes)" % (bak, os.path.getsize(os.path.join(RES, bak))))
        try:
            shutil.copy2(src, dst)
        except PermissionError as exc:
            print("   !! 目标被占用（Donnie 运行中？）: %s" % exc)
            continue
        verify(dst)
        print("   replaced (%d bytes)" % os.path.getsize(dst))
    print("done")


if __name__ == "__main__":
    main()

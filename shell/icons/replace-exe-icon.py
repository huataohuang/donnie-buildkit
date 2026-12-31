# -*- coding: utf-8 -*-
"""Donnie.exe PE 资源图标替换（任务 #3 步骤 3 - exe 部分，v2 修复版）。

v2 修复（err=87 根因）：
  原实现对 RT_ICON/RT_GROUP_ICON 用 LANG_NEUTRAL(0) 盲删——Electron exe 的资源条目
  实际语言由链接器决定（常见 0x0409 或 0x0804），lang 不匹配时 UpdateResourceW
  按 (type,name,lang) 三元组定位失败 → ERROR_INVALID_PARAMETER(87)。
  v2 改为「枚举实际语言 + 同 id 覆盖」：
    1) LoadLibraryEx(LOAD_LIBRARY_AS_DATAFILE) 枚举 RT_ICON / RT_GROUP_ICON 的
       实际 (name_id, lang) 组合（EnumResourceNamesW + EnumResourceLanguagesW）；
    2) BeginUpdateResource 后按枚举到的 (id, lang) 精确覆盖 RT_ICON 帧数据与
       RT_GROUP_ICON 目录——同 id 覆盖合法，无删除、无孤立帧（新旧帧数一致时）。

流程：Donnie 运行守卫 -> 备份核对 -> 枚举 -> 覆盖 -> EndUpdateResource ->
  重新提取校验（帧集 / 尺寸 / 256 帧角点 alpha）。

用法：python replace-exe-icon.py           # 正常执行（需 Donnie 已退出）
      python replace-exe-icon.py --check   # 仅检测守卫状态
"""
import ctypes
import os
import struct
import sys

from ctypes import wintypes

DSH_ROOT = os.environ.get("DSH_ROOT", ".")
LOCALAPPDATA = os.environ.get("LOCALAPPDATA", "")

EXE = os.path.join(LOCALAPPDATA, "Programs", "Donnie", "Donnie.exe")
BACKUP = EXE + ".bak-20261230-1605"
NEW_ICO = os.path.join(DSH_ROOT, "_icon-out", "donnie-rounded.ico")
RT_ICON = 3
RT_GROUP_ICON = 14
LOAD_LIBRARY_AS_DATAFILE = 0x2

kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
kernel32.BeginUpdateResourceW.restype = wintypes.HANDLE
kernel32.BeginUpdateResourceW.argtypes = [wintypes.LPCWSTR, wintypes.BOOL]
kernel32.UpdateResourceW.restype = wintypes.BOOL
# lpType/lpName 用 c_void_p：整数资源 id 以 MAKEINTRESOURCE 形态（裸指针值）传入
kernel32.UpdateResourceW.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p,
                                     wintypes.WORD, ctypes.c_void_p, wintypes.DWORD]
kernel32.EndUpdateResourceW.restype = wintypes.BOOL
kernel32.EndUpdateResourceW.argtypes = [wintypes.HANDLE, wintypes.BOOL]
kernel32.LoadLibraryExW.restype = wintypes.HANDLE
kernel32.LoadLibraryExW.argtypes = [wintypes.LPCWSTR, wintypes.HANDLE, wintypes.DWORD]
kernel32.FreeLibrary.argtypes = [wintypes.HANDLE]
kernel32.FindResourceW.restype = wintypes.HRSRC
kernel32.FindResourceW.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p]
kernel32.SizeofResource.restype = wintypes.DWORD
kernel32.SizeofResource.argtypes = [wintypes.HANDLE, wintypes.HRSRC]

ENUMRESNAMEPROCW = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HANDLE,
                                      ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)
ENUMRESLANGPROCW = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HANDLE,
                                      ctypes.c_void_p, ctypes.c_void_p,
                                      wintypes.WORD, ctypes.c_void_p)
kernel32.EnumResourceNamesW.argtypes = [wintypes.HANDLE, ctypes.c_void_p,
                                        ENUMRESNAMEPROCW, ctypes.c_void_p]
kernel32.EnumResourceLanguagesW.argtypes = [wintypes.HANDLE, ctypes.c_void_p,
                                            ctypes.c_void_p, ENUMRESLANGPROCW,
                                            ctypes.c_void_p]


def donnie_running():
    """运行守卫：tasklist 检测 Donnie.exe（不杀进程，只报告）。
    中文 Windows tasklist 输出为 GBK/ANSI 编码，按字节读入后宽松解码，
    避免 os.popen 默认 UTF-8 解码在非 ASCII 输出（如进程名/路径）上崩溃。"""
    import subprocess
    p = subprocess.run(["tasklist", "/FI", "IMAGENAME eq Donnie.exe", "/NH"],
                       capture_output=True)
    out = (p.stdout or b"").decode("utf-8", errors="ignore") + " " + \
          (p.stdout or b"").decode("gbk", errors="ignore")
    return "Donnie.exe" in out


def load_frames(ico_path):
    """读取新 ICO 的帧数据，返回 [(width, height, bytes)]。"""
    with open(ico_path, "rb") as f:
        d = f.read()
    _res, _typ, count = struct.unpack_from("<HHH", d, 0)
    frames = []
    for i in range(count):
        e = 6 + i * 16
        w, h = d[e], d[e + 1]
        size, off = struct.unpack_from("<II", d, e + 8)
        if w == 0:
            w = 256
        if h == 0:
            h = 256
        frames.append((w, h, d[off:off + size]))
    return frames


def build_group(frames):
    """构造 RT_GROUP_ICON 数据（GRPICONDIR + GRPICONDIRENTRY，nID 1..n）。"""
    grp = struct.pack("<HHH", 0, 1, len(frames))
    for i, (w, h, blob) in enumerate(frames, start=1):
        grp += struct.pack("<BBBBHHIH", w % 256, h % 256, 0, 0, 1, 32, len(blob), i)
    return grp


def _int_or_none(ptr):
    """IS_INTRESOURCE 判定：裸指针值 < 0x10000 即整数资源 id。"""
    v = ctypes.cast(ptr, ctypes.c_void_p).value
    if v is None:
        return None
    return v if v < 0x10000 else None


def enum_ids(hmod, restype):
    """枚举某资源类型下全部整数 name id。"""
    ids = []

    def on_name(_h, _type, name, _param):
        nid = _int_or_none(name)
        if nid is not None:
            ids.append(nid)
        return True

    cb = ENUMRESNAMEPROCW(on_name)
    if not kernel32.EnumResourceNamesW(hmod, ctypes.c_void_p(restype), cb, None):
        err = ctypes.get_last_error()
        if err != 1814:  # ERROR_RESOURCE_TYPE_NOT_FOUND：无该类资源
            print("  EnumResourceNames(type=%d) err=%d" % (restype, err))
    return ids


def enum_langs(hmod, restype, name_id):
    """枚举某 (type, name) 下全部语言 id。"""
    langs = []

    def on_lang(_h, _type, _name, lang, _param):
        langs.append(lang)
        return True

    cb = ENUMRESLANGPROCW(on_lang)
    if not kernel32.EnumResourceLanguagesW(hmod, ctypes.c_void_p(restype),
                                           ctypes.c_void_p(name_id), cb, None):
        print("  EnumResourceLanguages(type=%d, id=%d) err=%d"
              % (restype, name_id, ctypes.get_last_error()))
    return langs


def survey():
    """枚举 exe 中 RT_ICON / RT_GROUP_ICON 的 (id, lang) 现状。"""
    hmod = kernel32.LoadLibraryExW(EXE, None, LOAD_LIBRARY_AS_DATAFILE)
    if not hmod:
        print("LoadLibraryEx(datafile) 失败 err=%d" % ctypes.get_last_error())
        return None
    try:
        info = {"icons": {}, "groups": {}}
        for gid in enum_ids(hmod, RT_ICON):
            info["icons"][gid] = enum_langs(hmod, RT_ICON, gid)
        for gid in enum_ids(hmod, RT_GROUP_ICON):
            info["groups"][gid] = enum_langs(hmod, RT_GROUP_ICON, gid)
        return info
    finally:
        kernel32.FreeLibrary(hmod)


def replace():
    frames = load_frames(NEW_ICO)
    print("新 ICO 帧:", [w for w, _, _ in frames])

    info = survey()
    if info is None:
        return 1
    icon_ids = sorted(info["icons"])
    group_ids = sorted(info["groups"])
    print("exe 现状 RT_ICON ids=%s langs=%s | RT_GROUP_ICON ids=%s langs=%s"
          % (icon_ids, info["icons"], group_ids, info["groups"]))
    if not group_ids:
        print("!! exe 无 RT_GROUP_ICON，中止")
        return 1
    if len(icon_ids) < len(frames):
        print("!! 原 RT_ICON 帧数(%d) < 新帧数(%d)，中止（需人工处理）"
              % (len(icon_ids), len(frames)))
        return 1
    # 帧映射：新第 i 帧 → 原 id 第 i 个（同 id 覆盖，无孤立帧；多余旧 id 报告保留）
    mapping = dict(zip(icon_ids, frames))
    orphan = icon_ids[len(frames):]
    if orphan:
        print("NOTE: 旧 id %s 将成为孤立帧（group 不再引用，可接受）" % orphan)

    h = kernel32.BeginUpdateResourceW(EXE, False)
    if not h:
        print("BeginUpdateResource 失败 err=%d（exe 被占用？）" % ctypes.get_last_error())
        return 1
    try:
        # 按 (id, lang) 精确覆盖每一帧 RT_ICON
        for rid, (w, _hh, blob) in mapping.items():
            for lang in info["icons"][rid]:
                buf = ctypes.create_string_buffer(blob, len(blob))
                if not kernel32.UpdateResourceW(h, ctypes.c_void_p(RT_ICON),
                                                ctypes.c_void_p(rid), lang, buf, len(blob)):
                    raise RuntimeError("覆盖 RT_ICON id=%d lang=0x%x 失败 err=%d"
                                       % (rid, lang, ctypes.get_last_error()))
        # 覆盖全部 group 条目（实际 lang）
        grp = build_group(frames)
        for gid in group_ids:
            for lang in info["groups"][gid]:
                buf = ctypes.create_string_buffer(grp, len(grp))
                if not kernel32.UpdateResourceW(h, ctypes.c_void_p(RT_GROUP_ICON),
                                                ctypes.c_void_p(gid), lang, buf, len(grp)):
                    raise RuntimeError("覆盖 RT_GROUP_ICON id=%d lang=0x%x 失败 err=%d"
                                       % (gid, lang, ctypes.get_last_error()))
    except RuntimeError as exc:
        print("!! %s，回滚" % exc)
        kernel32.EndUpdateResourceW(h, True)
        return 1
    if not kernel32.EndUpdateResourceW(h, False):
        print("EndUpdateResource 失败 err=%d" % ctypes.get_last_error())
        return 1
    print("exe 资源替换完成: %s (%d bytes)" % (EXE, os.path.getsize(EXE)))
    return 0


def verify():
    """替换后重新提取校验：帧集 / 尺寸 / 256 帧角点 alpha。"""
    from PIL import Image
    rc = os.system('python "%s"' % os.path.join(DSH_ROOT, "icon-audit.py"))
    ico_path = os.path.join(DSH_ROOT, "_icon-audit", "exe-group-1.ico")
    if not os.path.exists(ico_path):
        print("!! 重提取失败：未生成 %s" % ico_path)
        return 1
    img = Image.open(ico_path)
    frames = sorted(img.info.get("sizes", []))
    print("重提取帧集:", frames)
    ok = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)] == frames
    img.size = (256, 256)
    corner = img.load()[0, 0]
    print("256 帧角点 RGBA:", corner, "→", "透明 OK" if corner[3] == 0 else "!! 未透明")
    ok = ok and corner[3] == 0
    print("重提取 rc=%d，校验=%s" % (rc, "PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    if "--check" in sys.argv:
        print("Donnie 运行中" if donnie_running() else "Donnie 未运行，可执行替换")
        sys.exit(0)
    if donnie_running():
        print("!! Donnie.exe 正在运行，按守卫规则不杀进程、不替换。请退出 Donnie 后重试。")
        sys.exit(2)
    if not os.path.exists(BACKUP):
        print("!! 备份缺失:", BACKUP)
        sys.exit(1)
    size_before = os.path.getsize(EXE)
    rc = replace()
    if rc == 0:
        print("大小变化: %d -> %d bytes" % (size_before, os.path.getsize(EXE)))
        rc = verify()
        if rc == 0:
            print("提示：如任务栏/桌面图标未刷新，请执行 ie4uinit.exe -show 或注销重登。")
    sys.exit(rc)

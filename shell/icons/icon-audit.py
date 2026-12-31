# -*- coding: utf-8 -*-
"""Donnie 图标圆角化盘点脚本（任务 #3 步骤 1）。

产出：
  1. 从 Donnie.exe PE 资源中提取 RT_GROUP_ICON，重建为 .ico 并导出最大尺寸 PNG 预览；
  2. 解析桌面/开始菜单 .lnk 的 IconLocation（纯 python 解析，不依赖 COM）；
  3. 打印 resources 下各图标文件的尺寸/格式信息。
所有输出写入 %DSH_ROOT%/_icon-audit/ 目录。
"""
import os
import struct
import sys

DSH_ROOT = os.environ.get("DSH_ROOT", ".")
LOCALAPPDATA = os.environ.get("LOCALAPPDATA", "")

OUT_DIR = os.path.join(DSH_ROOT, "_icon-audit")
EXE_PATH = os.path.join(LOCALAPPDATA, "Programs", "Donnie", "Donnie.exe")
RES_DIR = os.path.join(LOCALAPPDATA, "Programs", "Donnie", "resources")
LNK_DIRS = [
    os.path.join(os.environ["USERPROFILE"], "Desktop"),
    os.path.join(os.environ["PUBLIC"], "Desktop"),
    os.path.join(os.environ["APPDATA"], r"Microsoft\Windows\Start Menu\Programs"),
    os.path.join(os.environ["PROGRAMDATA"], r"Microsoft\Windows\Start Menu\Programs"),
]
RT_GROUP_ICON = 14
RT_ICON = 3

os.makedirs(OUT_DIR, exist_ok=True)


# ---------------------------------------------------------------- PE 解析 ---
def rva_to_offset(sections, rva):
    # 以 vsize 优先判定（rawsize 可能把相邻 RVA 误吞，如 .rdata）
    for va, vsize, raw, rawsize in sections:
        if va <= rva < va + (vsize or rawsize):
            return raw + (rva - va)
    raise ValueError("RVA 0x%x 不在任何 section 内" % rva)


def walk_dir(data, base_off, node_off):
    """遍历资源目录，产出 (id, data_rva, data_size) 列表（叶子数据条目）。"""
    result = []
    num_named = struct.unpack_from("<H", data, node_off + 12)[0]
    num_id = struct.unpack_from("<H", data, node_off + 14)[0]
    for i in range(num_named + num_id):
        entry_off = node_off + 16 + i * 8
        name_or_id, offset_field = struct.unpack_from("<II", data, entry_off)
        name = name_or_id & 0xFFFF  # 整数 id（忽略命名条目）
        if offset_field & 0x8000:
            sub_off = base_off + (offset_field & 0x7FFFFFFF)
            result.extend((name,) + rest for rest in walk_dir(data, base_off, sub_off))
        else:
            data_rva, data_size = struct.unpack_from("<II", data, base_off + offset_field)
            result.append((name, data_rva, data_size))
    return result


def extract_exe_icons(exe_path):
    """提取全部 RT_GROUP_ICON，重建为 ICO 文件。返回 [(group_id, ico_path)]。"""
    with open(exe_path, "rb") as f:
        data = f.read()
    e_lfanew = struct.unpack_from("<I", data, 0x3C)[0]
    assert data[e_lfanew:e_lfanew + 4] == b"PE\0\0", "非 PE 文件"
    num_sections = struct.unpack_from("<H", data, e_lfanew + 6)[0]
    opt_size = struct.unpack_from("<H", data, e_lfanew + 20)[0]
    opt_magic = struct.unpack_from("<H", data, e_lfanew + 24)[0]
    sec_table = e_lfanew + 24 + opt_size
    sections = []
    for i in range(num_sections):
        off = sec_table + i * 40
        vsize, va, rawsize, raw = struct.unpack_from("<IIII", data, off + 8)
        sections.append((va, vsize, raw, rawsize))
    res_rva_off = e_lfanew + 24 + 96 if opt_magic == 0x10B else e_lfanew + 24 + 112
    res_rva = struct.unpack_from("<I", data, res_rva_off + 16)[0]  # DataDirectory[2]
    if res_rva == 0:
        raise RuntimeError("exe 无资源目录")
    res_base = rva_to_offset(sections, res_rva)

    # 三层遍历资源目录：type -> name -> lang
    def dir_entries(off):
        out = []
        num_named = struct.unpack_from("<H", data, off + 12)[0]
        num_id = struct.unpack_from("<H", data, off + 14)[0]
        for i in range(num_named + num_id):
            e = off + 16 + i * 8
            name_or_id, offset_field = struct.unpack_from("<II", data, e)
            if offset_field & 0x80000000:
                out.append((name_or_id & 0xFFFF, res_base + (offset_field & 0x7FFFFFFF), True))
            else:
                rva, size = struct.unpack_from("<II", data, res_base + offset_field)
                out.append((name_or_id & 0xFFFF, (rva, size), False))
        return out

    icon_map = {}
    icon_map = {}
    groups = {}
    for tid, sub, is_dir in dir_entries(res_base):
        if not is_dir:
            continue
        for nid, sub2, is_dir2 in dir_entries(sub):
            if not is_dir2:
                continue
            for lid, leaf, is_dir3 in dir_entries(sub2):
                if is_dir3:
                    continue
                if tid == RT_ICON:
                    icon_map[nid] = leaf  # (rva, size)
                elif tid == RT_GROUP_ICON:
                    groups.setdefault(nid, leaf)

    results = []
    for gid, (group_rva, size) in groups.items():
        group_off = rva_to_offset(sections, group_rva)
        reserved, icon_type, count = struct.unpack_from("<HHH", data, group_off)
        if icon_type != 1 or count == 0:
            continue
        # 解析 GRPICONDIRENTRY，重建 ICO 目录
        entries = []
        icons_blob = []
        for i in range(count):
            e_off = group_off + 6 + i * 14
            width = data[e_off]
            height = data[e_off + 1]
            bytes_in_res, image_id = struct.unpack_from("<IH", data, e_off + 8)
            icon_rva, _size = icon_map.get(image_id, (0, 0))
            if icon_rva == 0:
                continue
            icon_off = rva_to_offset(sections, icon_rva)
            icon_data = bytearray(data[icon_off:icon_off + bytes_in_res])
            # ICO 条目本身无 ID 字段，RT_ICON 数据体原样搬入即可
            if width == 0:
                width = 256
            if height == 0:
                height = 256
            entries.append((width, height, bytes_in_res, icon_data))
        if not entries:
            continue
        # 写 ICO
        ico = bytearray()
        ico += struct.pack("<HHH", 0, 1, len(entries))
        cur = 6 + 16 * len(entries)
        for width, height, bytes_in_res, icon_data in entries:
            ico += struct.pack("<BBBBHHII", width % 256, height % 256, 0, 0, 1, 32,
                               bytes_in_res, cur)
            icons_blob.append(bytes(icon_data))
            cur += bytes_in_res
        for blob in icons_blob:
            ico += blob
        ico_path = os.path.join(OUT_DIR, "exe-group-%d.ico" % gid)
        with open(ico_path, "wb") as f:
            f.write(ico)
        results.append((gid, ico_path, len(entries)))
    return results


# ---------------------------------------------------------------- LNK 解析 ---
def parse_lnk_icon(path):
    """解析 .lnk 的 IconLocation（Shell Link 二进制格式，最小实现）。"""
    with open(path, "rb") as f:
        d = f.read()
    if d[:4] != b"L\0\0\0":
        return None
    flags = struct.unpack_from("<I", d, 20)[0]
    off = 76  # ShellLinkHeader 76 字节
    if flags & 0x01:  # HasLinkTargetIDList
        id_list_size = struct.unpack_from("<H", d, off)[0]
        off += 2 + id_list_size
    if flags & 0x02:  # HasLinkInfo
        li_size = struct.unpack_from("<I", d, off)[0]
        off += li_size
    icon_location = None
    target = None
    # StringData 按 LinkFlags 固定顺序出现（无统一 flags 字段）：
    # NAME_STRING(0x04), RELATIVE_PATH(0x08), WORKING_DIR(0x10),
    # COMMAND_LINE_ARGUMENTS(0x20), ICON_LOCATION(0x40)
    for bit, key in zip([0x04, 0x08, 0x10, 0x20, 0x40],
                        ["name", "relpath", "workdir", "args", "icon"]):
        if flags & bit:
            cc = struct.unpack_from("<H", d, off)[0]
            if flags & 0x0040:  # IsUnicode
                val = d[off + 2:off + 2 + cc * 2].decode("utf-16-le", "replace").rstrip("\x00")
                off += 2 + cc * 2
            else:
                val = d[off + 2:off + 2 + cc].decode("mbcs", "replace").rstrip("\x00")
                off += 2 + cc
            if key == "icon":
                icon_location = val
            elif key == "relpath":
                target = val
    return {"target": target, "icon": icon_location}


def find_donnie_lnks():
    found = []
    for root_dir in LNK_DIRS:
        if not os.path.isdir(root_dir):
            continue
        for dirpath, _, filenames in os.walk(root_dir):
            for fn in filenames:
                if not fn.lower().endswith(".lnk"):
                    continue
                full = os.path.join(dirpath, fn)
                try:
                    with open(full, "rb") as f:
                        blob = f.read()
                except OSError:
                    continue
                if b"D o n n i e" in blob or b"Donnie" in blob:
                    found.append(full)
    return found


# ---------------------------------------------------------------- 主流程 ---
def main():
    print("=== 1. Donnie.exe PE 图标资源 ===")
    try:
        groups = extract_exe_icons(EXE_PATH)
        for gid, path, count in groups:
            print("  group id=%d frames=%d -> %s (%d bytes)" % (gid, count, path, os.path.getsize(path)))
    except Exception as exc:  # noqa: BLE001
        print("  提取失败:", exc)

    print()
    print("=== 2. resources 目录图标文件 ===")
    from PIL import Image
    for fn in ["icon.png", "tray.ico", "donnie-tray.ico", "icon-windows.png"]:
        full = os.path.join(RES_DIR, fn)
        if not os.path.exists(full):
            print("  %-16s 不存在" % fn)
            continue
        try:
            img = Image.open(full)
            if fn.endswith(".ico"):
                sizes = sorted(img.info.get("sizes") or [], reverse=True)
                print("  %-16s %sx%s ico frames=%s (%d bytes)" %
                      (fn, img.width, img.height, sizes or [img.size], os.path.getsize(full)))
            else:
                print("  %-16s %dx%d %s (%d bytes)" %
                      (fn, img.width, img.height, img.mode, os.path.getsize(full)))
            img.convert("RGBA").resize((256, 256)).save(
                os.path.join(OUT_DIR, "cur-" + fn.rsplit(".", 1)[0] + ".png"))
        except Exception as exc:  # noqa: BLE001
            print("  %-16s 读取失败: %s" % (fn, exc))

    print()
    print("=== 3. Donnie 相关 .lnk ===")
    import subprocess
    for lnk in find_donnie_lnks():
        info = parse_lnk_icon(lnk) or {}
        print("  LNK: %s" % lnk)
        print("    Target: %s" % info.get("target"))
        print("    IconLoc: %s" % info.get("icon"))


if __name__ == "__main__":
    main()

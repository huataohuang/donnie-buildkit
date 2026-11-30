#!/usr/bin/env python3
"""从 app.asar 中提取 @donnie/brand 的 index.js / client.js 作为门禁源码参照。

x64 封装包已通过 59 条门禁断言「包内 brand 文件与源码逐字节一致」，
因此从 x64 包提出的文件等价于仓库源码，可直接供 smoke-proxy.mjs 的
字节一致性断言使用。

用法: python3 extract-brand.py <app.asar> <输出目录>
"""
import json
import os
import struct
import sys


def main() -> None:
    asar_path, outdir = sys.argv[1], sys.argv[2]
    with open(asar_path, 'rb') as f:
        head = f.read(16)
        header_block_len = struct.unpack('<I', head[4:8])[0]
        json_len = struct.unpack('<I', head[12:16])[0]
        f.seek(16)
        header = json.loads(f.read(json_len).decode('utf8'))
        base = 8 + header_block_len
        brand = (header['files']['dsh']['files']['node_modules']['files']
                 ['@donnie']['files']['brand']['files'])
        for name in ('index.js', 'client.js'):
            entry = brand[name]
            f.seek(base + int(entry['offset']))
            data = f.read(int(entry['size']))
            out = os.path.join(outdir, name)
            with open(out, 'wb') as w:
                w.write(data)
            print(f'{out}: {len(data)} bytes')


if __name__ == '__&#8203;main__':
    main()

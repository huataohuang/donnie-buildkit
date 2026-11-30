#!/usr/bin/env python3
"""从 app.asar 中提取 @donnie/brand 的 index.js / client.js 作为门禁源码参照。"""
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

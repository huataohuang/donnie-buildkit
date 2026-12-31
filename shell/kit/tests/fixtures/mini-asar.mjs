// tests/fixtures/mini-asar.mjs —— 合成 mini-asar 构造器（K5 单测用，零第三方依赖）。
// 按 pickle-4field-v1 公式构造：[0]=4, [4]=8+jsonPadded, [8]=4+jsonPadded, [12]=jsonLen。
import { integrityOf } from '../../engine/asar-lib.mjs';

/**
 * 构造合成 asar。
 * @param {Array<{path: string, data: Buffer|string}>} packed packed 条目（按给出序写入数据区）
 * @param {Array<{path: string, size?: number}>} unpacked unpacked 条目（节点无 offset，
 *        与原始基线 asar 的 unpacked 节点形态一致；size 缺省取 path 长度占位）
 * @returns {Buffer}
 */
export function buildMiniAsar(packed, unpacked = []) {
  const header = { files: {} };
  const ensureDir = (p) => {
    const parts = p.split('/');
    const name = parts.pop();
    let dir = header;
    for (const part of parts) {
      if (!dir.files[part]) dir.files[part] = { files: {} };
      dir = dir.files[part];
    }
    return [dir, name];
  };
  let cur = 0;
  const chunks = [];
  for (const e of packed) {
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, 'utf-8');
    const [dir, name] = ensureDir(e.path);
    dir.files[name] = { size: data.length, offset: String(cur), integrity: integrityOf(data) };
    chunks.push(data);
    cur += data.length;
  }
  for (const e of unpacked) {
    const [dir, name] = ensureDir(e.path);
    dir.files[name] = { size: e.size ?? e.path.length, unpacked: true };
  }
  const jsonBuf = Buffer.from(JSON.stringify(header), 'utf-8');
  const padded = (jsonBuf.length + 3) & ~3;
  const paddedBuf = Buffer.alloc(padded);
  jsonBuf.copy(paddedBuf);
  const head = Buffer.alloc(16);
  head.writeUInt32LE(4, 0);
  head.writeUInt32LE(8 + padded, 4);
  head.writeUInt32LE(4 + padded, 8);
  head.writeUInt32LE(jsonBuf.length, 12);
  return Buffer.concat([head, paddedBuf, ...chunks]);
}

/** 与 buildMiniAsar 对偶：从 asar Buffer 解析出 {header, DS, read(path)}。 */
export function openMiniAsar(buf) {
  const headerSize = buf.readUInt32LE(4);
  const jsonLen = buf.readUInt32LE(12);
  const header = JSON.parse(buf.slice(16, 16 + jsonLen).toString('utf-8'));
  const DS = 8 + headerSize;
  return {
    header,
    dataStart: DS,
    read(path) {
      let n = header;
      for (const x of path.split('/')) {
        if (!n.files || !n.files[x]) return null;
        n = n.files[x];
      }
      if (n.files || n.unpacked) return null;
      return buf.subarray(DS + parseInt(n.offset), DS + parseInt(n.offset) + n.size);
    },
  };
}

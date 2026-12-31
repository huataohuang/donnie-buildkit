// engine/asar-lib.mjs —— asar 头/数据区/integrity/自校验共享库。
// 从 tools/repack-sidebar.js（已实测 11 轮零回归）提取的机制层，kit 各环节复用。
// 公式（已实测，勿改）：
//   读取侧：数据区起点 = 8 + u32@4；JSON 从 offset 16 起，长 jsonLen，尾部补零到 4 字节对齐
//   写入侧：[0]=4, [4]=8+jsonPadded, [8]=4+jsonPadded, [12]=jsonLen（未 padding）
// unpacked 条目：数据在磁盘 app.asar.unpacked/，头部节点（含占位 offset）必须逐字节保留，
//   重建时整体排除出数据区。
// 历史兼容模式（placeholderOffsets）：原始基线 asar 的 unpacked 节点无 offset 字段，
//   历史 patch-bootflow-fixed.js 重建时给全部叶子节点统一赋占位 offset（排序按
//   parseInt→NaN，ECMAScript 规定 SortCompare NaN→+0，稳定排序）——复现 v13 字节必须
//   精确复制该行为。默认关闭（repack-sidebar 干净语义），仅全量迁移干跑开启。
import fs from 'node:fs';
import crypto from 'node:crypto';

export const BLOCK_SIZE = 4194304;

export function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function integrityOf(data) {
  const hash = crypto.createHash('sha256').update(data).digest('hex');
  const blocks = [];
  for (let i = 0; i < data.length; i += BLOCK_SIZE) {
    blocks.push(crypto.createHash('sha256')
      .update(data.subarray(i, Math.min(i + BLOCK_SIZE, data.length))).digest('hex'));
  }
  return { algorithm: 'SHA256', hash, blockSize: BLOCK_SIZE, blocks };
}

/** original-fs 仅存在于 Electron；纯 node 下无 asar 拦截，fs 即原版语义。 */
import { createRequire } from 'node:module';
const _fs = (() => {
  try {
    const req = createRequire(import.meta.url);
    return req('original-fs');
  } catch {
    return fs;
  }
})();

export class AsarError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export class AsarImage {
  /** @param {Buffer} buf 原始 asar 字节 @param {string} path 来源路径 */
  constructor(buf, path) {
    this.path = path;
    this.buf = buf;
    const headerSize = buf.readUInt32LE(4);
    const picklePayloadSize = buf.readUInt32LE(8);
    const jsonLen = buf.readUInt32LE(12);
    this.headerSize = headerSize;
    this.picklePayloadSize = picklePayloadSize;
    this.jsonLen = jsonLen;
    this.dataStart = 8 + headerSize;
    this.header = null;
    /** @type {Map<string, Entry>} path -> entry */
    this.entries = new Map();
    this.parseError = null;
    try {
      const jsonPadded = headerSize - 8;
      if (jsonPadded !== ((jsonLen + 3) & ~3)) {
        throw new AsarError('E_HEADER_FORMULA',
          'jsonPadded mismatch: ' + jsonPadded + ' != align(' + jsonLen + ')');
      }
      this.header = JSON.parse(buf.slice(16, 16 + jsonLen).toString('utf-8'));
      this.#walkIndex(this.header, '');
    } catch (e) {
      this.parseError = e;
    }
  }

  static open(path) {
    return new AsarImage(fs.readFileSync(path), path);
  }

  #walkIndex(obj, prefix) {
    for (const [name, child] of Object.entries(obj.files || {})) {
      const p = prefix ? prefix + '/' + name : name;
      if (child.files) {
        this.#walkIndex(child, p);
      } else {
        const offset = parseInt(child.offset); // unpacked 原始节点无 offset → NaN
        const entry = {
          path: p,
          node: child,
          offset,
          size: child.size,
          origSize: child.size, // 原始尺寸（compat 占位计算基准，见 buildPackedOnly）
          unpacked: !!child.unpacked,
          added: false,
          data: null,          // 修改后的新数据（packed 专用）
          nodeSnapshot: child.unpacked ? JSON.stringify(child) : null,
        };
        this.entries.set(p, entry);
      }
    }
  }

  entryExists(path) {
    const e = this.entries.get(path);
    return !!e && !e.unpacked;
  }

  hasUnpacked(path) {
    const e = this.entries.get(path);
    return !!e && e.unpacked;
  }

  readEntry(path) {
    const e = this.entries.get(path);
    if (!e) throw new AsarError('E_NO_ENTRY', 'entry not found: ' + path);
    if (e.unpacked) throw new AsarError('E_UNPACKED', 'refuse to read unpacked entry: ' + path);
    if (e.data) return Buffer.from(e.data);
    return this.buf.subarray(this.dataStart + e.offset, this.dataStart + e.offset + e.size);
  }

  readEntryText(path) {
    return this.readEntry(path).toString('utf-8');
  }

  /** 修改既有 packed 条目（暂存内存，integrity 在 build 时统一重算）。 */
  setEntry(path, data) {
    const e = this.entries.get(path);
    if (!e) throw new AsarError('E_NO_ENTRY', 'entry not found: ' + path);
    if (e.unpacked) throw new AsarError('E_UNPACKED', 'cannot set unpacked entry: ' + path);
    e.data = Buffer.from(data);
    e.modified = true;
    return e;
  }

  /** 新增 packed 条目（中间目录自动创建，数据追加在末尾）。 */
  addEntry(path, data) {
    if (this.entries.has(path)) throw new AsarError('E_EXISTS', 'entry already exists: ' + path);
    const parts = path.split('/');
    const name = parts.pop();
    let dir = this.header;
    for (const part of parts) {
      if (!dir.files) throw new AsarError('E_NO_DIR', 'parent is not a dir: ' + part);
      if (!dir.files[part]) dir.files[part] = { files: {} }; // 中间目录自动创建
      dir = dir.files[part];
      if (!dir.files) throw new AsarError('E_NO_DIR', 'parent is not a dir: ' + part);
    }
    const node = { size: data.length }; // 与历史链一致：integrity/offset 由 build 统一处理
    dir.files[name] = node;
    const entry = {
      path, node, offset: -1, size: data.length, unpacked: false,
      added: true, data: Buffer.from(data), nodeSnapshot: null,
    };
    this.entries.set(path, entry);
    return entry;
  }

  /** D15：头部四字段自洽 + JSON 可解析 + 条目数下限。返回 {ok, details}。 */
  headerSelfCheck({ minEntries = 0 } = {}) {
    const b = this.buf;
    const o0 = b.readUInt32LE(0), o4 = b.readUInt32LE(4);
    const o8 = b.readUInt32LE(8), o12 = b.readUInt32LE(12);
    const jsonPadded = o4 - 8;
    const details = {
      u32_0: o0, u32_4: o4, u32_8: o8, u32_12: o12,
      jsonPadded, entries: this.entries.size,
      checks: {
        magic4: o0 === 4,
        headerSize: o4 === 8 + jsonPadded,
        payload: o8 === 4 + jsonPadded,
        paddingAlign: jsonPadded === ((this.jsonLen + 3) & ~3),
        jsonParsed: !!this.header,
        minEntries: this.entries.size >= minEntries,
      },
    };
    details.ok = Object.values(details.checks).every(Boolean);
    if (this.parseError && !this.header) details.parseError = String(this.parseError.message);
    return details;
  }

  /** 版本识别：dsh/package.json → 降级 grep lib/main.js 版本常量 → null。 */
  detectDshVersion() {
    try {
      if (this.entryExists('dsh/package.json')) {
        const pkg = JSON.parse(this.readEntryText('dsh/package.json'));
        if (pkg && typeof pkg.version === 'string') return pkg.version;
      }
    } catch { /* 降级 */ }
    try {
      if (this.entryExists('lib/main.js')) {
        const m = this.readEntryText('lib/main.js')
          .match(/\bversion\b[^"'\n]{0,40}["'](\d+\.\d+\.\d+[-\w.]*)["']/);
        if (m) return m[1];
      }
    } catch { /* 放弃 */ }
    return null;
  }

  counts() {
    let packed = 0, unpacked = 0;
    for (const e of this.entries.values()) (e.unpacked ? unpacked++ : packed++);
    return { packed, unpacked, total: packed + unpacked };
  }

  /**
   * packed-only 重建，返回完整输出 Buffer。
   * @param {object} opts
   * @param {boolean} opts.placeholderOffsets 历史兼容模式：给无 offset 的 unpacked
   *   节点按历史排序规则赋占位 offset（复现 v13 字节用，默认 false）。
   */
  buildPackedOnly({ placeholderOffsets = false } = {}) {
    if (!this.header) throw new AsarError('E_HEADER', 'header not parsed');
    // 1) 被修改/新增条目：integrity 重算 + size 更新 + 旧 offset 删除（键序复现历史链）
    for (const e of this.entries.values()) {
      if (e.added || e.modified) {
        e.node.integrity = integrityOf(e.data);
        e.node.size = e.data.length;
        delete e.node.offset;
        e.size = e.data.length;
      }
    }
    // 2) 排序：复刻历史比较器（parseInt offset；NaN 按 ECMAScript SortCompare → +0，稳定排序）
    const existing = [...this.entries.values()].filter((e) => !e.added)
      .sort((a, b) => a.offset - b.offset);
    const added = [...this.entries.values()].filter((e) => e.added); // 新条目按添加序追加在末尾
    const ordered = [...existing, ...added];
    // 2b) compat 占位基准：历史链（bootflow）赋占位 offset 时的 cur 序列基于**当时**
    //     的条目尺寸——rail 补丁在其之后才打，故该基准 = 源 asar 原始尺寸（实机
    //     1567/1567 验证）。packed 新尺寸只影响数据区布局，不影响占位值。
    let curOrig = 0;
    if (placeholderOffsets) {
      for (const f of ordered) {
        if (f.unpacked && !f.added) { f.newOffset = curOrig; continue; }
        if (f.added) continue; // 新条目在排序序末尾，其后无 unpacked，不影响占位
        curOrig += f.origSize ?? f.size;
      }
    }
    // 3) 数据区新 offset 分配 + 数据收集（unpacked 不占数据区）
    let cur = 0;
    const chunks = [];
    for (const f of ordered) {
      if (f.unpacked && !f.added) {
        if (placeholderOffsets) {
          // 历史兼容：给节点补占位 offset 键（无 offset 键 → 追加在键序末尾）
          f.node.offset = String(f.newOffset);
        }
        continue; // 数据区跳过（两种模式一致）
      }
      f.newOffset = cur;
      const data = f.data || this.readEntry(f.path);
      chunks.push(data);
      cur += data.length;
    }
    const packedSum = cur;
    // 4) 头部 offset/size 回写（unpacked 节点在默认模式下原样保留）
    const assign = (obj) => {
      for (const child of Object.values(obj.files || {})) {
        if (child.files) { assign(child); continue; }
        const e = this.#nodeEntry.get(child);
        if (!e) continue;
        if (e.unpacked && !e.added && !placeholderOffsets) continue;
        child.offset = String(e.newOffset);
        child.size = e.size;
      }
    };
    this.#nodeEntry = new Map();
    for (const e of this.entries.values()) this.#nodeEntry.set(e.node, e);
    assign(this.header);
    // 5) 头部序列化 + pickle 四字段
    const jsonBuf = Buffer.from(JSON.stringify(this.header), 'utf-8');
    const jsonLen = jsonBuf.length;
    const padded = (jsonLen + 3) & ~3;
    const paddedBuf = Buffer.alloc(padded);
    jsonBuf.copy(paddedBuf);
    const headBin = Buffer.alloc(16);
    headBin.writeUInt32LE(4, 0);
    headBin.writeUInt32LE(8 + padded, 4);
    headBin.writeUInt32LE(4 + padded, 8);
    headBin.writeUInt32LE(jsonLen, 12);
    // 6) 拼装
    const out = Buffer.concat([headBin, paddedBuf, ...chunks]);
    return { buffer: out, packedSum, jsonLen, entryOrder: ordered };
  }

  /** 便捷：直接写出旁路文件。 */
  writePackedOnly(outPath, opts = {}) {
    const { buffer, packedSum } = this.buildPackedOnly(opts);
    const fd = _fs.openSync(outPath, 'w');
    try {
      let written = 0;
      while (written < buffer.length) {
        written += _fs.writeSync(fd, buffer, written, buffer.length - written);
      }
    } finally {
      _fs.closeSync(fd);
    }
    return { path: outPath, size: buffer.length, packedSum };
  }

  #nodeEntry = new Map();
}

/** 全量自校验（verify.mjs 复用）：输出 asar 相对源 asar 的零回归检查。 */
export function selfCheckAgainst(outImage, srcImage, { changedPaths = [], expectedSize = null, unpackedIgnoreOffset = false } = {}) {
  const results = [];
  const add = (name, ok, details) => results.push({ name, ok, details });
  // 新增条目自动识别（add-entry：源里没有的新 packed 条目）
  const addedPaths = [...outImage.entries.keys()]
    .filter((p) => !srcImage.entries.has(p) && !outImage.entries.get(p).unpacked);
  const changedAll = [...new Set([...changedPaths, ...addedPaths])];
  // 1) 头部四字段自洽
  const hdr = outImage.headerSelfCheck({});
  add('header-formula', hdr.ok, hdr);
  // 2) 条目总数与 unpacked 计数一致（允许 + 新增条目数）
  const cOut = outImage.counts(), cSrc = srcImage.counts();
  add('entry-count', cOut.total === cSrc.total + addedPaths.length && cOut.unpacked === cSrc.unpacked,
    { out: cOut, src: cSrc, added: addedPaths });
  // 3) unpacked 节点逐字节不变（unpackedIgnoreOffset=true 时允许补占位 offset 键，
  //    用于历史兼容模式的原始基线迁移干跑——v13 的 unpacked 节点即携带占位 offset）
  const stripOffset = (node) => {
    const c = { ...node };
    delete c.offset;
    return JSON.stringify(c);
  };
  const unpackedChanged = [];
  for (const [p, e] of srcImage.entries) {
    if (!e.unpacked) continue;
    const on = outImage.entries.get(p);
    if (!on) { unpackedChanged.push(p); continue; }
    const same = unpackedIgnoreOffset
      ? stripOffset(on.node) === stripOffset(JSON.parse(e.nodeSnapshot))
      : JSON.stringify(on.node) === e.nodeSnapshot;
    if (!same) unpackedChanged.push(p);
  }
  add('unpacked-nodes-identical', unpackedChanged.length === 0, { changed: unpackedChanged });
  // 4) 全部未改 packed 条目内容零差异（新增条目单独由 integrity 项覆盖）
  const mismatches = [];
  for (const [p, e] of srcImage.entries) {
    if (e.unpacked || changedAll.includes(p)) continue;
    const oe = outImage.entries.get(p);
    if (!oe) { mismatches.push(p + ' (missing)'); continue; }
    const a = outImage.readEntry(p);
    const b = srcImage.readEntry(p);
    if (!a.equals(b)) mismatches.push(p);
  }
  add('packed-zero-diff', mismatches.length === 0, { mismatches: mismatches.slice(0, 20) });
  // 5) 被改/新增条目 integrity 自洽
  const badIntegrity = [];
  for (const p of changedAll) {
    const oe = outImage.entries.get(p);
    if (!oe) { badIntegrity.push(p + ' (missing)'); continue; }
    if (sha256(outImage.readEntry(p)) !== oe.node.integrity?.hash) badIntegrity.push(p);
  }
  add('integrity-recomputed', badIntegrity.length === 0, { bad: badIntegrity });
  // 6) 体积守卫：输出 = 数据区起点 + packed 数据总和
  let packedSum = 0;
  for (const e of outImage.entries.values()) if (!e.unpacked) packedSum += e.size;
  const sizeOk = expectedSize === null
    ? outImage.buf.length === outImage.dataStart + packedSum
    : outImage.buf.length === expectedSize;
  add('size-guard', sizeOk, { actual: outImage.buf.length, dataStart: outImage.dataStart, packedSum });
  return { ok: results.every((r) => r.ok), results };
}

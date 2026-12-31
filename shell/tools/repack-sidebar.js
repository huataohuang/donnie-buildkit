// donnie-shell: 用户面板收缩态 · 账户卡 rail 适配部署（client.js v0.8 → v0.9 单文件手术）
// 对照 03 号设计 §九 T2；asar pickle 布局公式沿用已实测正确的 patch-bootflow-fixed.js：
//   读取侧：数据区起点 = 8 + u32@4；写入侧：[0]=4, [4]=8+jsonPadded, [8]=4+jsonPadded, [12]=jsonLen
// ⚠ unpacked 条目：本 asar 含 32 个 unpacked:true 条目（合计 ~226MB，如 libreoffice-kit.exe），
//   数据在磁盘 app.asar.unpacked/ 目录而非 asar 内，且头部 offset 仅为占位——
//   重建数据区时必须整体排除、头部节点原样保留，否则产物体积爆炸且条目损坏。
// 流程：
//   1) 守卫：Donnie 运行中即中止（本脚本绝不杀进程，由用户退出后重跑）
//   2) 读取当前 app.asar（保留既有补丁：开屏流程/托盘图标等均不受影响）
//   3) 仅替换 dsh/node_modules/@donnie/brand/client.js 为工作区 v0.9 版本（整文件替换，幂等）
//   4) 该文件 integrity 重算（SHA256 全文 + 4MB 分块），其余 packed 文件原样保留
//   5) 写出 app.asar.sidebar-v09 并全量自校验：头部自洽 / 目标命中新版 / 条目总数与
//      unpacked 节点逐字节不变 / 全部 packed 条目内容与原版一致
// 部署：由 tools/deploy-sidebar.ps1 备份后替换 app.asar；回滚 = 恢复 .bak-<ts>。
const fs = require('fs');
const crypto = require('crypto');
const { execSync } = require('child_process');
// original-fs 仅存在于 Electron 环境；纯 node 下无 asar 拦截，fs 即原版语义，回退使用
const originalFs = (() => { try { return require('original-fs'); } catch (e) { return fs; } })();

// 源 asar / 输出路径可用环境变量覆写（仅用于流水线自测，正常部署无需设置）：
//   DSH_ASAR_SRC=...  DSH_ASAR_OUT=...（输出为旁路文件时源只读，Donnie 运行期可安全执行）
const ASAR = process.env.DSH_ASAR_SRC || (process.env.LOCALAPPDATA + '\\Programs\\Donnie\\resources\\app.asar');
const SRC = process.env.DSH_CLIENT_SRC || 'plugin/client.js';
const OUT = process.env.DSH_ASAR_OUT || 'app.asar.sidebar-v13';
const TARGET = 'dsh/node_modules/@donnie/brand/client.js';
const log = (m) => console.log(m);
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ── 守卫：输出为实机 asar 原位时要求 Donnie 已退出（绝不杀进程；旁路输出仅只读源） ──
const realAsar = process.env.LOCALAPPDATA + '\\Programs\\Donnie\\resources\\app.asar';
if (require('path').resolve(OUT) === require('path').resolve(realAsar)) {
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq Donnie.exe" /FO CSV /NH', { encoding: 'utf-8' });
    if (out.includes('Donnie.exe')) {
      log('ABORT: 输出目标为实机 asar 且 Donnie 正在运行。请先退出 Donnie（本脚本不杀进程）。');
      process.exit(2);
    }
  } catch (e) { /* tasklist 不可用则跳过，写锁探测兜底 */ }
  try {
    const fd = fs.openSync(ASAR, 'r+');
    fs.closeSync(fd);
  } catch (e) {
    log('ABORT: app.asar 被占用（' + e.code + '）。请确认 Donnie 已完全退出后重试。');
    process.exit(2);
  }
} else {
  log('NOTE: 输出为旁路文件（' + OUT + '），源 asar 只读，Donnie 运行期可安全执行。');
}

if (!fs.existsSync(SRC)) { log('ERROR: 工作区 client.js 不存在: ' + SRC); process.exit(1); }
const newClient = fs.readFileSync(SRC);
// 版本标记守卫：动态解析 client plugin (vX.Y)，拒绝空标记/过旧版本（≥ v0.9）
const verMatch = newClient.toString('utf-8').match(/client plugin \(v(\d+)\.(\d+)\)/);
if (!verMatch) {
  log('ERROR: 工作区 client.js 缺少版本标记（client plugin vX.Y），拒绝部署。');
  process.exit(1);
}
const verNum = Number(verMatch[1]) * 1000 + Number(verMatch[2]);
if (verNum < 9) {
  log('ERROR: 工作区 client.js 版本过旧（v' + verMatch[1] + '.' + verMatch[2] + '，需 ≥ v0.9），拒绝部署。');
  process.exit(1);
}
log('workspace client.js: v' + verMatch[1] + '.' + verMatch[2] + ' ' + newClient.length + 'B sha256=' + sha256(newClient));

// ── 读取当前 asar（读取侧公式已实测正确） ───────────────────────────────────
const buf = originalFs.readFileSync(ASAR);
const headerSize = buf.readUInt32LE(4);
const picklePayloadSize = buf.readUInt32LE(8);
const jsonLen = buf.readUInt32LE(12);
const jsonPadded = headerSize - 8;
if (jsonPadded !== (jsonLen + 3 & ~3)) { log('ERROR: original header jsonPadded mismatch'); process.exit(1); }
const header = JSON.parse(buf.slice(16, 16 + jsonLen).toString('utf-8'));
log('original header ok: headerSize=' + headerSize + ' payload=' + picklePayloadSize + ' jsonLen=' + jsonLen);
const ORIG_DS = 8 + headerSize;

const fileList = [];
(function walk(obj, prefix) {
  for (const [name, child] of Object.entries(obj.files || {})) {
    const p = prefix ? prefix + '/' + name : name;
    if (child.files) walk(child, p);
    else fileList.push({
      path: p, offset: parseInt(child.offset), size: child.size, node: child,
      unpacked: !!child.unpacked,
      // unpacked 节点快照：重建后逐字节比对，保证头部元数据未被触碰
      nodeSnapshot: child.unpacked ? JSON.stringify(child) : null,
    });
  }
})(header, '');
fileList.sort((a, b) => a.offset - b.offset);
const origCount = fileList.length;
const unpackedList = fileList.filter(f => f.unpacked);
const packedList = fileList.filter(f => !f.unpacked);
log('files: ' + origCount + ' (packed: ' + packedList.length + ', unpacked: ' + unpackedList.length + ')');

function readFileData(f) {
  if (f.unpacked) throw new Error('refuse to read unpacked entry: ' + f.path);
  return buf.slice(ORIG_DS + f.offset, ORIG_DS + f.offset + f.size);
}

// ── 单文件替换：@donnie/brand/client.js v0.8 → v0.9 ────────────────────────
const jsFile = packedList.find(f => f.path === TARGET);
if (!jsFile) { log('ERROR: ' + TARGET + ' not found (packed)'); process.exit(1); }
const oldClient = readFileData(jsFile);
log('deployed client.js (old): ' + oldClient.length + 'B sha256=' + sha256(oldClient));
if (oldClient.equals(newClient)) log('NOTE: 目标已是 v0.9，整文件替换幂等，继续执行。');
jsFile.data = newClient;
jsFile.size = newClient.length;

// ── integrity 重算（仅被替换的 packed 文件；其余内容不变故 integrity 仍有效） ──
const BLOCK = 4194304;
function integrityOf(data) {
  const hash = crypto.createHash('sha256').update(data).digest('hex');
  const blocks = [];
  for (let i = 0; i < data.length; i += BLOCK) {
    blocks.push(crypto.createHash('sha256').update(data.subarray(i, Math.min(i + BLOCK, data.length))).digest('hex'));
  }
  return { algorithm: 'SHA256', hash, blockSize: BLOCK, blocks };
}
jsFile.node.integrity = integrityOf(jsFile.data);
jsFile.node.size = jsFile.size;
delete jsFile.node.offset;
log('integrity recomputed for ' + TARGET);

// ── 重写数据区（仅 packed 文件参与；unpacked 节点与数据完全不动） ─────────────
let cur = 0;
for (const f of packedList) {
  if (!f.data) f.data = readFileData(f);
  f.newOffset = cur;
  cur += f.data.length;
}
const packedSum = cur;
function rebuildHeader(obj) {
  for (const [, child] of Object.entries(obj.files || {})) {
    if (child.files) rebuildHeader(child);
    else if (child.unpacked) { /* unpacked：节点原样保留（offset 为占位值，读取走 app.asar.unpacked/） */ }
    else {
      const f = fileList.find(x => x.node === child);
      if (f) { child.offset = String(f.newOffset); child.size = f.size; }
    }
  }
}
rebuildHeader(header);
const newJsonBuf = Buffer.from(JSON.stringify(header), 'utf-8');
const newJsonLen = newJsonBuf.length;
const newPadded = (newJsonLen + 3) & ~3;
const newPaddedBuf = Buffer.alloc(newPadded);
newJsonBuf.copy(newPaddedBuf);
const headerBin = Buffer.alloc(16);
headerBin.writeUInt32LE(4, 0);
headerBin.writeUInt32LE(8 + newPadded, 4);        // headerSize
headerBin.writeUInt32LE(4 + newPadded, 8);        // picklePayloadSize
headerBin.writeUInt32LE(newJsonLen, 12);          // jsonLen（未 padding）

const outFd = originalFs.openSync(OUT, 'w');
originalFs.writeSync(outFd, headerBin);
originalFs.writeSync(outFd, newPaddedBuf);
for (const f of packedList) originalFs.writeSync(outFd, f.data);
originalFs.closeSync(outFd);
log('written: ' + OUT + ' (packed data ' + packedSum + 'B)');

// ── 自校验（按正确读取公式重新解析输出文件） ────────────────────────────────
const outBuf = originalFs.readFileSync(OUT);
let ok = true;
const o0 = outBuf.readUInt32LE(0), o4 = outBuf.readUInt32LE(4), o8 = outBuf.readUInt32LE(8), o12 = outBuf.readUInt32LE(12);
const oJsonPadded = o4 - 8;
const c0 = o0 === 4, c4 = o4 === 8 + oJsonPadded, c8 = o8 === 4 + oJsonPadded, c12 = o12 === newJsonLen;
const cPad = oJsonPadded === (newJsonLen + 3 & ~3);
log('header fields: u32@0=' + o0 + ' u32@4=' + o4 + ' u32@8=' + o8 + ' u32@12=' + o12);
log('check [0]=4: ' + c0 + ' | [4]=8+jsonPadded: ' + c4 + ' | [8]=4+jsonPadded: ' + c8 + ' | [12]=jsonLen: ' + c12 + ' | padding align: ' + cPad);
if (!c0 || !c4 || !c8 || !c12 || !cPad) ok = false;

const outHeaderStr = outBuf.slice(16, 16 + o12).toString('utf-8');
let outHeader = null;
try { outHeader = JSON.parse(outHeaderStr); } catch (e) { log('ERROR: JSON.parse of new header FAILED: ' + e.message); ok = false; }
if (outHeader) {
  log('new header JSON.parse OK (len=' + o12 + ')');
  const outDS = 8 + o4;
  function findIn(obj, path) {
    const parts = path.split('/');
    let node = obj;
    for (const p of parts) { if (!node.files || !node.files[p]) return null; node = node.files[p]; }
    return node;
  }
  // 1) 目标文件内容命中新版 + integrity 自洽
  const node = findIn(outHeader, TARGET);
  if (!node) { log('verify ' + TARGET + ': NOT FOUND in header'); ok = false; }
  else {
    const content = outBuf.slice(outDS + parseInt(node.offset), outDS + parseInt(node.offset) + node.size);
    const match = content.equals(newClient);
    const hashOk = sha256(content) === node.integrity.hash;
    log('verify ' + TARGET + ': content=workspace版 (' + node.size + 'B, offset=' + node.offset + ') integrity=' + hashOk);
    if (!match || !hashOk) ok = false;
  }
  // 2) 条目总数不变（packed + unpacked）
  let outCount = 0, outUnpacked = 0;
  (function walk(o) { for (const c of Object.values(o.files || {})) { if (c.files) walk(c); else { outCount++; if (c.unpacked) outUnpacked++; } } })(outHeader);
  const countOk = outCount === origCount && outUnpacked === unpackedList.length;
  log('verify entry count: ' + outCount + ' (orig ' + origCount + '), unpacked ' + outUnpacked + '/' + unpackedList.length + ' → ' + countOk);
  if (!countOk) ok = false;
  // 3) unpacked 节点逐字节不变（含占位 offset / integrity / unpacked 标记）
  let unpackedOk = true;
  for (const f of unpackedList) {
    const on = findIn(outHeader, f.path);
    if (!on || JSON.stringify(on) !== f.nodeSnapshot) { unpackedOk = false; log('verify unpacked node CHANGED: ' + f.path); break; }
  }
  log('verify unpacked nodes byte-identical: ' + unpackedOk);
  if (!unpackedOk) ok = false;
  // 4) 全部 packed 条目内容与原版一致（含被替换目标：目标在下方单独断言 v0.9）
  let mismatch = 0, checked = 0;
  for (const f of packedList) {
    const on = findIn(outHeader, f.path);
    if (!on) { mismatch++; log('verify packed NOT FOUND: ' + f.path); continue; }
    const newData = outBuf.slice(outDS + parseInt(on.offset), outDS + parseInt(on.offset) + on.size);
    checked++;
    if (f.path === TARGET) continue; // 目标已在第 1 步按 v0.9 断言
    if (!newData.equals(f.data)) { mismatch++; if (mismatch <= 5) log('verify packed MISMATCH: ' + f.path); }
  }
  log('verify packed content: ' + checked + ' checked, mismatches(除目标外)=' + mismatch + ' → ' + (mismatch === 0));
  if (mismatch !== 0) ok = false;
  // 5) 体积守卫：输出 = 新头部区 + packed 数据总和（unpacked 不占数据区）
  const expectSize = outDS + packedSum;
  const sizeOk = outBuf.length === expectSize;
  log('verify total size: ' + outBuf.length + ' (expected ' + expectSize + ', orig ' + buf.length + ') → ' + sizeOk);
  if (!sizeOk) ok = false;
}

log(ok ? 'REPACK OK → ' + OUT : 'REPACK FAILED');
process.exit(ok ? 0 : 1);

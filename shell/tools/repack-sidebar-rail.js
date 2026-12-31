// donnie-shell: 收缩 rail 在 Windows 标题栏模式下显示修复（asar 双文件手术）
// 任务 #5 BugFix：titlebar 模式下 Ctrl+B 收缩后 56px rail 不出现。
// 根因（lead 已查证）：布局层 titlebar 时 collapsedWidth=0 + 侧边栏 CSS 隐藏
//   panelList/regionArea/footArea。手术两文件三锚点（锚点已在实机 asar 唯一命中验证）：
//   1) dsh-client-ui-layout/lib/client.js：
//      `const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : 56;`
//      → `const collapsedWidth = drawer || darwin ? 0 : 56;`
//   2) dsh-client-ui-sidebar/lib/client.js（CSS 字符串）：
//      a. 删除 `[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_panelList,
//         [data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_regionArea,
//         [data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_footArea{display:none}`
//      b. `[data-windows-titlebar] .z2y6OW_root.z2y6OW_collapsed{padding:0}`
//         → `{padding:10px 8px 6px}`（rail 顶部留白，对齐非 titlebar rail 观感）
//   影响面：仅 Windows 标题栏模式的 collapsed 态。expanded 态、drawer 态、darwin 态、
//   非 titlebar Windows 态均不受影响——锚点只命中上述 titlebar collapsed 规则，
//   其余 13 条 titlebar 规则（toggle/newSession 标题栏固定、menu-start:84px、
//   logoRow height:0 等）原样保留。
// 工程约束（沿用 repack-sidebar.js 已验证的流水线）：packed-only 数据区重建、
//   unpacked 1567 条目节点逐字节保留、双文件 integrity 重算（SHA256 全文 + 4MB 分块）、
//   全量自校验（全部 packed 条目零差异 + 头部四项 + JSON parse + 总体积守卫）。
// 产出：app.asar.sidebar-rail（或由 `DSH_ASAR_OUT` 指定）（不触碰实机 asar；部署由 lead 用 PowerShell 内联做）。
// 守卫：仅当输出目标为实机 asar 原位时要求 Donnie 已退出（绝不杀进程）；
//   读取实机 asar 产出旁路文件在 Donnie 运行期是安全的（源只读）。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
// original-fs 仅存在于 Electron 环境；纯 node 下无 asar 拦截，fs 即原版语义，回退使用
const originalFs = (() => { try { return require('original-fs'); } catch (e) { return fs; } })();

// 源 asar / 输出路径可用环境变量覆写（仅用于流水线自测）：DSH_ASAR_SRC=... DSH_ASAR_OUT=...
const ASAR = process.env.DSH_ASAR_SRC || (process.env.LOCALAPPDATA + '\\Programs\\Donnie\\resources\\app.asar');
const OUT = process.env.DSH_ASAR_OUT || 'app.asar.sidebar-rail';
const LAYOUT = 'dsh/node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js';
const SIDEBAR = 'dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js';
const log = (m) => console.log(m);
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ── 守卫：输出为实机 asar 原位时要求 Donnie 已退出（绝不杀进程） ─────────────
const realAsar = process.env.LOCALAPPDATA + '\\Programs\\Donnie\\resources\\app.asar';
if (path.resolve(OUT) === path.resolve(realAsar)) {
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq Donnie.exe" /FO CSV /NH', { encoding: 'utf-8' });
    if (out.includes('Donnie.exe')) {
      log('ABORT: 输出目标为实机 asar 且 Donnie 正在运行。请先退出 Donnie（本脚本不杀进程）。');
      process.exit(2);
    }
  } catch (e) { /* tasklist 不可用则跳过，写锁探测兜底 */ }
  try { const fd = fs.openSync(ASAR, 'r+'); fs.closeSync(fd); } catch (e) {
    log('ABORT: app.asar 被占用（' + e.code + '）。请确认 Donnie 已完全退出后重试。');
    process.exit(2);
  }
} else {
  log('NOTE: 输出为旁路文件（' + OUT + '），源 asar 只读，Donnie 运行期可安全执行。');
}

// ── 锚点定义（已对实机 asar 验证唯一命中） ──────────────────────────────────
const A1_OLD = 'const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : 56;';
const A1_NEW = 'const collapsedWidth = drawer || darwin ? 0 : 56;';
const A2A_OLD = '[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_panelList,[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_regionArea,[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_footArea{display:none}';
const A2A_NEW = '';
const A2B_OLD = '[data-windows-titlebar] .z2y6OW_root.z2y6OW_collapsed{padding:0}';
const A2B_NEW = '[data-windows-titlebar] .z2y6OW_root.z2y6OW_collapsed{padding:10px 8px 6px}';

// mustReplace：锚点必须唯一命中；幂等宽容——旧锚点 0 次且新锚点已存在时跳过
function mustReplace(src, oldStr, newStr, label, newStrForIdem) {
  const c = src.split(oldStr).length - 1;
  if (c === 1) {
    log('replace ' + label + ': 1 hit → replaced');
    return src.replace(oldStr, newStr);
  }
  if (c === 0 && newStrForIdem && src.includes(newStrForIdem) && newStrForIdem !== '') {
    log('replace ' + label + ': already patched (idempotent skip)');
    return src;
  }
  if (c === 0 && newStrForIdem === '' && !src.includes(oldStr)) {
    log('replace ' + label + ': already removed (idempotent skip)');
    return src;
  }
  log('ERROR: anchor not unique (' + c + ' hits): ' + label);
  process.exit(1);
}

// ── 读取 asar（读取侧公式已实测正确） ───────────────────────────────────────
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

// ── 双文件手术 ──────────────────────────────────────────────────────────────
const layFile = packedList.find(f => f.path === LAYOUT);
if (!layFile) { log('ERROR: ' + LAYOUT + ' not found'); process.exit(1); }
let lay = readFileData(layFile).toString('utf-8');
lay = mustReplace(lay, A1_OLD, A1_NEW, 'layout collapsedWidth', A1_NEW);
layFile.data = Buffer.from(lay, 'utf-8');
layFile.size = layFile.data.length;

const sbFile = packedList.find(f => f.path === SIDEBAR);
if (!sbFile) { log('ERROR: ' + SIDEBAR + ' not found'); process.exit(1); }
let sb = readFileData(sbFile).toString('utf-8');
sb = mustReplace(sb, A2B_OLD, A2B_NEW, 'sidebar titlebar collapsed padding', A2B_NEW);
sb = mustReplace(sb, A2A_OLD, A2A_NEW, 'sidebar titlebar display:none rule', A2A_NEW);
sbFile.data = Buffer.from(sb, 'utf-8');
sbFile.size = sbFile.data.length;

// ── integrity 重算（仅两个被替换的 packed 文件；其余内容不变 integrity 仍有效） ──
const BLOCK = 4194304;
function integrityOf(data) {
  const hash = crypto.createHash('sha256').update(data).digest('hex');
  const blocks = [];
  for (let i = 0; i < data.length; i += BLOCK) {
    blocks.push(crypto.createHash('sha256').update(data.subarray(i, Math.min(i + BLOCK, data.length))).digest('hex'));
  }
  return { algorithm: 'SHA256', hash, blockSize: BLOCK, blocks };
}
for (const f of [layFile, sbFile]) {
  f.node.integrity = integrityOf(f.data);
  f.node.size = f.size;
  delete f.node.offset;
}
log('integrity recomputed for ' + LAYOUT + ' (' + layFile.size + 'B) and ' + SIDEBAR + ' (' + sbFile.size + 'B)');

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
    else if (child.unpacked) { /* unpacked：节点原样保留（数据走 app.asar.unpacked/） */ }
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
  function findIn(obj, p) {
    let node = obj;
    for (const x of p.split('/')) { if (!node.files || !node.files[x]) return null; node = node.files[x]; }
    return node;
  }
  // 1) 两个被手术文件：内容命中新版 + integrity 自洽 + 旧锚点已消失/新锚点恰一次
  for (const [p, expect] of [[LAYOUT, lay], [SIDEBAR, sb]]) {
    const node = findIn(outHeader, p);
    if (!node) { log('verify ' + p + ': NOT FOUND in header'); ok = false; continue; }
    const content = outBuf.slice(outDS + parseInt(node.offset), outDS + parseInt(node.offset) + node.size).toString('utf-8');
    const match = content === expect;
    const hashOk = sha256(Buffer.from(content, 'utf-8')) === node.integrity.hash;
    log('verify ' + p + ': content=' + match + ' (' + node.size + 'B, offset=' + node.offset + ') integrity=' + hashOk);
    if (!match || !hashOk) ok = false;
  }
  const layOut = outBuf.slice(outDS + parseInt(findIn(outHeader, LAYOUT).offset), outDS + parseInt(findIn(outHeader, LAYOUT).offset) + findIn(outHeader, LAYOUT).size).toString('utf-8');
  const sbOut = outBuf.slice(outDS + parseInt(findIn(outHeader, SIDEBAR).offset), outDS + parseInt(findIn(outHeader, SIDEBAR).offset) + findIn(outHeader, SIDEBAR).size).toString('utf-8');
  const anchorsOk = layOut.split(A1_OLD).length - 1 === 0
    && layOut.split(A1_NEW).length - 1 === 1
    && sbOut.includes(A2B_NEW) && !sbOut.includes(A2B_OLD)
    && !sbOut.includes(A2A_OLD);
  log('verify anchors in output: old gone & new exactly-once → ' + anchorsOk);
  if (!anchorsOk) ok = false;
  // 2) 条目总数不变（packed + unpacked）
  let outCount = 0, outUnpacked = 0;
  (function walk(o) { for (const c of Object.values(o.files || {})) { if (c.files) walk(c); else { outCount++; if (c.unpacked) outUnpacked++; } } })(outHeader);
  const countOk = outCount === origCount && outUnpacked === unpackedList.length;
  log('verify entry count: ' + outCount + ' (orig ' + origCount + '), unpacked ' + outUnpacked + '/' + unpackedList.length + ' → ' + countOk);
  if (!countOk) ok = false;
  // 3) unpacked 节点逐字节不变
  let unpackedOk = true;
  for (const f of unpackedList) {
    const on = findIn(outHeader, f.path);
    if (!on || JSON.stringify(on) !== f.nodeSnapshot) { unpackedOk = false; log('verify unpacked node CHANGED: ' + f.path); break; }
  }
  log('verify unpacked nodes byte-identical: ' + unpackedOk);
  if (!unpackedOk) ok = false;
  // 4) 全部 packed 条目内容与原版一致（两个手术文件已在第 1 步单独断言）
  let mismatch = 0, checked = 0;
  for (const f of packedList) {
    const on = findIn(outHeader, f.path);
    if (!on) { mismatch++; log('verify packed NOT FOUND: ' + f.path); continue; }
    const newData = outBuf.slice(outDS + parseInt(on.offset), outDS + parseInt(on.offset) + on.size);
    checked++;
    if (f.path === LAYOUT || f.path === SIDEBAR) continue;
    if (!newData.equals(f.data)) { mismatch++; if (mismatch <= 5) log('verify packed MISMATCH: ' + f.path); }
  }
  log('verify packed content: ' + checked + ' checked, mismatches(除两个手术文件外)=' + mismatch + ' → ' + (mismatch === 0));
  if (mismatch !== 0) ok = false;
  // 5) 体积守卫
  const expectSize = outDS + packedSum;
  const sizeOk = outBuf.length === expectSize;
  log('verify total size: ' + outBuf.length + ' (expected ' + expectSize + ', orig ' + buf.length + ') → ' + sizeOk);
  if (!sizeOk) ok = false;
}

log(ok ? 'REPACK OK → ' + OUT : 'REPACK FAILED');
process.exit(ok ? 0 : 1);

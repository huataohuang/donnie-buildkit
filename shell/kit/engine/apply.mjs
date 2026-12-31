// engine/apply.mjs —— 补丁应用流水线（CLI 入口）。
// 总序（design/04 §6）：① precheck 硬门禁 → ② 原生补丁（按 target 分组顺序应用）
// → ③ 插件整替 → ④ 图标 reserved（disabled 跳过）→ ⑤ integrity 重算 + 旁路输出
// → ⑥ 全量自校验。任何 abort 级失败即停、不写产物（内存累积，最后一次性落盘）。
// CLI：node mod-kit/engine/apply.mjs <src.asar> [--out <out.asar>] [--allow-warn]
//      [--force] [--placeholder-offsets] [--kit <kitDir>]
// 守卫：--out 指向实机 asar 原位时要求 Donnie 已退出（绝不杀进程）；旁路输出源只读安全。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AsarImage, sha256, selfCheckAgainst } from './asar-lib.mjs';
import { loadKit, anchorOf, KitError } from './kit.mjs';
import { resolveAnchor, isIdempotent } from './anchor-engine.mjs';
import { runPrecheck } from './precheck.mjs';

const DEFAULT_KIT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const REAL_ASAR = process.env.LOCALAPPDATA + '\\Programs\\Donnie\\resources\\app.asar';

function log(m) { console.log(m); }

function donnieRunning() {
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq Donnie.exe" /FO CSV /NH', { encoding: 'utf-8' });
    return out.includes('Donnie.exe');
  } catch { return false; }
}

function resolveSource(kitDir, source) {
  const full = path.resolve(kitDir, source);
  if (!fs.existsSync(full)) throw new KitError('kit 资产缺失: ' + source);
  return fs.readFileSync(full);
}

function checkVersionMarker(kitDir, patch) {
  for (const g of patch.guards || []) {
    if (g.type !== 'version-marker') continue;
    const data = resolveSource(kitDir, patch.source).toString('utf-8');
    const m = data.match(new RegExp(g.pattern));
    if (!m) throw new KitError(patch.id + ': 源资产缺版本标记（' + g.pattern + '），拒绝部署');
    const ver = Number(m[1]) * 1000 + Number(m[2]);
    const min = String(g.minVersion).split('.').map(Number);
    const minNum = (min[0] || 0) * 1000 + (min[1] || 0);
    if (ver < minNum) {
      throw new KitError(patch.id + ': 源资产版本 v' + m[1] + '.' + m[2] +
        ' 低于要求 minVersion ' + g.minVersion + '，拒绝部署');
    }
  }
}

/**
 * 应用单条补丁到 image（内存内）。
 * @returns {{status: 'applied'|'idempotent'|'skipped', detail: object}}
 */
function applyPatch(image, kit, kitDir, patch) {
  if (patch.enabled === false) {
    return { status: 'skipped', detail: { reason: 'reserved/disabled' } };
  }
  if (patch.kind === 'reserved') {
    return { status: 'skipped', detail: { reason: 'reserved' } };
  }
  if (patch.kind === 'add-entry') {
    const newData = resolveSource(kitDir, patch.source);
    if (image.entryExists(patch.target)) {
      const current = image.readEntry(patch.target);
      if (current.equals(newData)) {
        return { status: 'idempotent', detail: { note: '条目已存在且内容一致，跳过' } };
      }
      throw new KitError('ABORT[' + patch.id + ']: 条目已存在但内容不一致 — ' +
        (patch.onMiss.reason || '') + '\n  人工指引: ' + (patch.onMiss.manual || ''));
    }
    image.addEntry(patch.target, newData);
    return { status: 'applied', detail: { note: '新增条目 ' + newData.length + 'B' } };
  }
  if (!image.entryExists(patch.target)) {
    const action = patch.onMiss?.action;
    if (action === 'stop') {
      throw new KitError('ABORT[' + patch.id + ']: 目标条目不存在 ' + patch.target +
        ' — ' + (patch.onMiss.reason || '') + '\n  人工指引: ' + (patch.onMiss.manual || ''));
    }
    return { status: 'skipped', detail: { reason: 'target missing (warn-skip): ' + patch.target } };
  }

  if (patch.kind === 'replace') {
    const ao = anchorOf(kit, patch);
    const content = image.readEntryText(patch.target);
    const r = resolveAnchor(content, ao.group, ao.hashProbe);
    if (r.status === 'applied') {
      image.setEntry(patch.target, Buffer.from(r.result, 'utf-8'));
      return { status: 'applied', detail: { tier: r.tier, hits: r.hits } };
    }
    if (r.status === 'rejected') {
      throw new KitError('ABORT[' + patch.id + ']: 锚点多命中 (' + r.hits + ' hits, tier ' + r.tier +
        ')——语义已变化，盲替换危险。' + (patch.onMiss.manual || ''));
    }
    // miss → 幂等判定 → onMiss
    if (isIdempotent(content, patch.idempotentWith)) {
      return { status: 'idempotent', detail: { note: '补丁已应用（新签名在位），跳过' } };
    }
    if (patch.onMiss?.action === 'stop') {
      throw new KitError('ABORT[' + patch.id + ']: 锚点三级均未命中 — ' +
        (patch.onMiss.reason || '') + '\n  人工指引: ' + (patch.onMiss.manual || ''));
    }
    return { status: 'skipped', detail: { reason: 'anchor miss (warn-skip)', onMiss: patch.onMiss } };
  }

  if (patch.kind === 'replace-file') {
    checkVersionMarker(kitDir, patch);
    const newData = resolveSource(kitDir, patch.source);
    const current = image.readEntry(patch.target);
    if (current.equals(newData)) {
      return { status: 'idempotent', detail: { note: '目标内容与 kit 资产一致，跳过' } };
    }
    image.setEntry(patch.target, newData);
    return { status: 'applied', detail: { note: '整文件替换 ' + newData.length + 'B' } };
  }

  if (patch.kind === 'append-block') {
    const content = image.readEntryText(patch.target);
    const sigs = patch.idempotentWith || [];
    if (sigs.length > 0 && sigs.every((s) => content.includes(s))) {
      return { status: 'idempotent', detail: { note: '追加块守卫标记已存在，跳过' } };
    }
    const block = resolveSource(kitDir, patch.source).toString('utf-8');
    // 历史链语义：strip 尾部空白 + 追加块（块自带前置换行）
    const updated = content.replace(/\s*$/, '') + block;
    image.setEntry(patch.target, Buffer.from(updated, 'utf-8'));
    return { status: 'applied', detail: { note: '追加 ' + block.length + 'B' } };
  }

  if (patch.kind === 'add-entry') {
    throw new KitError('不可达：add-entry 已在通用 target 检查前处理');
  }

  throw new KitError('未知补丁 kind: ' + patch.kind);
}

/** 全流水线（engine.test.mjs 复用）。 */
export function runApply(srcAsar, {
  kitDir = DEFAULT_KIT, out = null, force = false, allowWarn = false,
  placeholderOffsets = false, skipPrecheck = false, writeReport = true, log: _log = log,
} = {}) {
  const log2 = _log;
  // ① precheck 硬门禁
  let precheck = null;
  if (!skipPrecheck) {
    const pc = runPrecheck(srcAsar, { kitDir, force, writeReport });
    precheck = pc.report;
    if (pc.hasFail) {
      throw new KitError('ABORT: 预检存在 FAIL（exit 2）' + (force ? '' : '；仅 D14 版本区间 FAIL 可 --force') +
        (pc.reportPath ? '\n  报告: ' + pc.reportPath : ''));
    }
    if (pc.hasWarn && !allowWarn) {
      throw new KitError('ABORT: 预检存在 WARN（--allow-warn 才继续）' +
        (pc.reportPath ? '\n  报告: ' + pc.reportPath : ''));
    }
  }

  const kit = loadKit(kitDir);
  const image = AsarImage.open(srcAsar);
  const changed = [];
  const patchLog = [];

  // ②③④ 按清单序应用（同 target 文件读一次改多次；requires 已由 precheck 保证）
  for (const patch of kit.patches) {
    const r = applyPatch(image, kit, kitDir, patch);
    if (r.status === 'applied' && !changed.includes(patch.target)) changed.push(patch.target);
    patchLog.push({ id: patch.id, status: r.status, ...r.detail });
    log2('  [' + r.status + '] ' + patch.id + (r.detail.tier ? ' tier=' + r.detail.tier : '') +
      (r.detail.note ? ' — ' + r.detail.note : '') +
      (r.detail.reason ? ' — ' + r.detail.reason : ''));
  }

  // ⑤ 旁路输出（任何 abort 已在上面抛出，不会写盘）
  if (!out) throw new KitError('未指定 --out');
  if (path.resolve(out) === path.resolve(REAL_ASAR)) {
    if (donnieRunning()) {
      throw new KitError('ABORT: 输出目标为实机 asar 且 Donnie 正在运行。请先退出 Donnie（本工具不杀进程）。');
    }
    try {
      const fd = fs.openSync(REAL_ASAR, 'r+');
      fs.closeSync(fd);
    } catch (e) {
      throw new KitError('ABORT: app.asar 被占用（' + e.code + '）。请确认 Donnie 已完全退出。');
    }
  } else {
    log2('NOTE: 输出为旁路文件（' + out + '），源 asar 只读。');
  }
  const { buffer, packedSum } = image.buildPackedOnly({ placeholderOffsets });
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, buffer);
  log2('written: ' + out + ' (' + buffer.length + 'B, packed ' + packedSum + 'B)');

  // ⑥ 全量自校验
  const outImage = AsarImage.open(out);
  const check = selfCheckAgainst(outImage, AsarImage.open(srcAsar),
    { changedPaths: [...new Set(changed)], unpackedIgnoreOffset: placeholderOffsets });
  if (!check.ok) {
    const bad = check.results.filter((r) => !r.ok);
    throw new KitError('ABORT: 自校验失败: ' + bad.map((r) => r.name).join(', ') +
      '（半成品已写出，请删除: ' + out + '）');
  }

  const report = {
    src: srcAsar, out, startedAt: precheck?.startedAt ?? null,
    finishedAt: new Date().toISOString(),
    dshVersion: precheck?.dshVersion ?? image.detectDshVersion(),
    patches: patchLog,
    changed,
    outputSha256: sha256(buffer),
    outputSize: buffer.length,
    selfCheck: check.results,
  };
  if (writeReport) {
    const dir = path.join(kitDir, 'reports');
    fs.mkdirSync(dir, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const rp = path.join(dir, 'apply-' + ts + '.json');
    fs.writeFileSync(rp, JSON.stringify(report, null, 2), 'utf-8');
    report.reportPath = rp;
    log2('apply 报告: ' + rp + '（含逐补丁 post-state，可支撑补丁层回滚）');
  }
  log2('APPLY OK → ' + out + ' sha256=' + report.outputSha256);
  return report;
}

export function main(argv) {
  const args = argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : null;
  };
  const src = args.find((a) => !a.startsWith('--'));
  const out = opt('--out');
  if (!src || !out) {
    console.error('用法: node apply.mjs <src.asar> --out <out.asar> [--allow-warn] [--force] [--placeholder-offsets] [--kit <dir>]');
    return 1;
  }
  try {
    runApply(src, {
      out,
      force: args.includes('--force'),
      allowWarn: args.includes('--allow-warn'),
      placeholderOffsets: args.includes('--placeholder-offsets'),
      kitDir: opt('--kit') || DEFAULT_KIT,
    });
    return 0;
  } catch (e) {
    log((e && e.message || String(e)));
    return e instanceof KitError ? 2 : 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith('apply.mjs')) {
  process.exit(main(process.argv));
}

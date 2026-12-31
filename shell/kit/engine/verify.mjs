// engine/verify.mjs —— 全量自校验（独立可跑）。
// 检查：头部四项 / 条目总数 / unpacked 节点逐字节 / 全部未改 packed 条目零差异 /
//       每条补丁 verify 断言 / 体积守卫 / 被改条目 integrity 自洽。
// CLI：node mod-kit/engine/verify.mjs <out.asar> --src <src.asar> [--kit <dir>] [--json]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AsarImage, sha256, selfCheckAgainst } from './asar-lib.mjs';
import { loadKit, anchorOf } from './kit.mjs';

const DEFAULT_KIT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** 执行单条 verify 断言。 */
function assertVerify(image, kitDir, patch, assertion) {
  const target = patch.target;
  if (assertion.type === 'entry-sha256') {
    const expected = crypto.createHash('sha256')
      .update(fs.readFileSync(path.join(kitDir, assertion.of))).digest('hex');
    const e = image.entries.get(target);
    if (!e) return { ok: false, note: 'entry missing: ' + target };
    return { ok: sha256(image.readEntry(target)) === expected, note: 'entry-sha256 ' + target };
  }
  if (!image.entryExists(target)) return { ok: false, note: 'entry missing: ' + target };
  const content = image.readEntryText(target);
  switch (assertion.type) {
    case 'contains':
      return { ok: content.includes(assertion.value), note: 'contains ' + JSON.stringify(assertion.value.slice(0, 40)) };
    case 'not-contains':
      return { ok: !content.includes(assertion.value), note: 'not-contains ' + JSON.stringify(assertion.value.slice(0, 40)) };
    case 'not-regex':
      return { ok: !new RegExp(assertion.value).test(content), note: 'not-regex ' + assertion.value.slice(0, 40) };
    case 'sha256': {
      const expected = crypto.createHash('sha256')
        .update(fs.readFileSync(path.join(kitDir, assertion.of))).digest('hex');
      return { ok: sha256(Buffer.from(content, 'utf-8')) === expected, note: 'sha256 vs ' + assertion.of };
    }
    default:
      return { ok: false, note: '未知断言类型: ' + assertion.type };
  }
}

/** 独立全量自校验（engine.test.mjs 复用）。 */
export function runVerify(outAsar, srcAsar, { kitDir = DEFAULT_KIT, skipAssetChecks = false, unpackedIgnoreOffset = false } = {}) {
  const outImage = AsarImage.open(outAsar);
  const srcImage = AsarImage.open(srcAsar);
  const kit = loadKit(kitDir);
  const changed = kit.patches
    .filter((p) => p.enabled !== false && p.kind !== 'reserved' && p.kind !== 'add-entry')
    .map((p) => p.target);
  // add-entry 的目标（新条目）不在源里，selfCheckAgainst 的 changed 路径要求两边都有——单独处理
  const report = selfCheckAgainst(outImage, srcImage,
    { changedPaths: [...new Set(changed)], unpackedIgnoreOffset });
  const assetChecks = [];
  if (!skipAssetChecks) {
    for (const patch of kit.patches) {
      if (patch.enabled === false || patch.kind === 'reserved') continue;
      for (const a of patch.verify || []) {
        const r = assertVerify(outImage, kitDir, patch, a);
        assetChecks.push({ patchId: patch.id, ...r });
      }
    }
  }
  const ok = report.ok && assetChecks.every((c) => c.ok);
  return { ok, checks: report.results, assetChecks };
}

export function main(argv) {
  const args = argv.slice(2);
  const asJson = args.includes('--json');
  const unpackedIgnoreOffset = args.includes('--placeholder-offsets');
  const out = args.find((a) => !a.startsWith('--'));
  const si = args.indexOf('--src');
  const src = si >= 0 ? args[si + 1] : null;
  const ki = args.indexOf('--kit');
  const kitDir = ki >= 0 ? args[ki + 1] : DEFAULT_KIT;
  if (!out || !src) {
    console.error('用法: node verify.mjs <out.asar> --src <src.asar> [--kit <dir>] [--json] [--placeholder-offsets]');
    return 1;
  }
  try {
    const r = runVerify(out, src, { kitDir, unpackedIgnoreOffset });
    if (asJson) {
      console.log(JSON.stringify(r, null, 2));
    } else {
      console.log('=== 全量自校验 ===');
      for (const c of r.checks) {
        console.log('  ' + (c.ok ? 'PASS' : 'FAIL').padEnd(6) + c.name);
      }
      for (const c of r.assetChecks) {
        console.log('  ' + (c.ok ? 'PASS' : 'FAIL').padEnd(6) + c.patchId + ': ' + c.note);
      }
      console.log(r.ok ? 'VERIFY OK' : 'VERIFY FAILED');
    }
    return r.ok ? 0 : 1;
  } catch (e) {
    console.error('ERROR: ' + (e && e.message || e));
    return 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith('verify.mjs')) {
  process.exit(main(process.argv));
}

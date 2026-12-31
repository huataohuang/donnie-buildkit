// tests/engine.test.mjs —— asar-lib + 全流水线端到端（对应设计 §14 套件 4）。
// 覆盖：mini-asar 头部四字段往返一致；unpacked 节点快照逐字节不变；replace/
// append-block/add-entry 三 kind 端到端；integrity 重算后 verify 全过；体积守卫；
// 实机干跑：v13 旁路产物 → v0.17（hero 55px + 跳动不受系统 reduced-motion 关闭）SHA256 对齐（替换路径）+ 原始基线全量迁移 SHA256 对齐
//（迁移路径，--placeholder-offsets）——两条硬验收线；漂移变体 B/C 级命中。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildMiniAsar, openMiniAsar } from './fixtures/mini-asar.mjs';
import { AsarImage, sha256, integrityOf, selfCheckAgainst } from '../engine/asar-lib.mjs';
import { runApply } from '../engine/apply.mjs';
import { runVerify } from '../engine/verify.mjs';
import { loadKit, anchorOf } from '../engine/kit.mjs';
import { resolveAnchor } from '../engine/anchor-engine.mjs';

const KIT_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const V13 = process.env.DSH_ASAR_V13 || 'app.asar.sidebar-v13';
const ORIG = process.env.LOCALAPPDATA + '\\Programs\\Donnie\\resources\\app.asar.bak-20261230-111822';
const V13_SHA = 'db6d6724a5eeac9314a710b46f27022632bb7c44a828ccc089eef1b88099f085';
// v0.17 仅替换 @donnie/brand/client.js（hero 55px + donnieHeroBounce 不受系统 reduced-motion 关闭，SHA256 3ab5b8cb…4cc），其余补丁与 v13 一致
const V17_SHA = '34cef3e79ebad7e047829cd34d8b04ab92019cf3f69c94706e3ca992e1887b5a';

const tmpDirs = [];
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-engine-'));
  tmpDirs.push(d);
  return d;
}
test.after(() => { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }); });

// ── mini-asar 头部公式往返 ──────────────────────────────────────────────────
test('mini-asar 头部四字段往返一致（pickle-4field-v1）', () => {
  const buf = buildMiniAsar([
    { path: 'a/b/one.js', data: 'one' },
    { path: 'a/two.txt', data: Buffer.from([1, 2, 3, 4, 5]) },
  ], [{ path: 'a/unpacked.bin', size: 42 }]);
  const img = AsarImage.open(buf === undefined ? '' : writeBuf(buf));
  const chk = img.headerSelfCheck({ minEntries: 2 });
  assert.equal(chk.ok, true, JSON.stringify(chk));
  const o0 = buf.readUInt32LE(0), o4 = buf.readUInt32LE(4);
  const o8 = buf.readUInt32LE(8), o12 = buf.readUInt32LE(12);
  assert.equal(o0, 4);
  assert.equal(o4, 8 + (o4 - 8));
  assert.equal(o8, 4 + (o4 - 8));
  assert.equal(o4 - 8, (o12 + 3) & ~3);
  const open = openMiniAsar(buf);
  assert.equal(open.read('a/b/one.js').toString(), 'one');
  assert.deepEqual([...open.read('a/two.txt')], [1, 2, 3, 4, 5]);
  assert.equal(open.read('a/unpacked.bin'), null); // unpacked 不可从数据区读
});

function writeBuf(buf) {
  const d = tmpDir();
  const p = path.join(d, 'mini.asar');
  fs.writeFileSync(p, buf);
  return p;
}

// ── 三 kind 端到端（mini-asar 上的真实 kit 子集） ───────────────────────────
test('replace + append-block + add-entry 三 kind 端到端（mini-asar）', () => {
  const work = tmpDir();
  // 构造 mini kit：只含 3 个补丁（replace/append-block/add-entry），依赖最小化
  const kit = {
    kitVersion: '0.0.1',
    verifiedDsh: [{ version: '0.0.1' }],
    supportedTargets: [],
    patches: ['p-replace', 'p-append', 'p-add'],
    engineCompat: {},
  };
  fs.writeFileSync(path.join(work, 'kit.json'), JSON.stringify(kit));
  fs.mkdirSync(path.join(work, 'manifest'), { recursive: true });
  fs.writeFileSync(path.join(work, 'manifest', 'dependencies.json'), JSON.stringify({
    dependencies: [
      { id: 'd:base', kind: 'x', probe: { method: 'entry-exists', path: 'lib/main.js' }, onMissing: 'abort', appliesTo: [] },
      { id: 'd:ver', kind: 'x', probe: { method: 'version-range' }, onMissing: 'fail', appliesTo: [] },
      { id: 'd:hdr', kind: 'x', probe: { method: 'header-self-check' }, onMissing: 'abort', appliesTo: [] },
    ],
  }));
  fs.writeFileSync(path.join(work, 'manifest', 'patches.json'), JSON.stringify({
    patches: [
      { id: 'p-replace', target: 'lib/main.js', kind: 'replace',
        anchorGroup: 'bootflow.json#g1',
        requires: ['d:base', 'd:ver', 'd:hdr'],
        onMiss: { level: 'warn', action: 'skip', reason: '', manual: '' },
        idempotentWith: ['GATE=true'],
        verify: [{ type: 'contains', value: 'GATE=true' }] },
      { id: 'p-append', target: 'lib/main.js', kind: 'append-block',
        source: 'blocks/tail.js',
        requires: ['d:base', 'd:ver', 'd:hdr'],
        onMiss: { level: 'warn', action: 'skip', reason: '', manual: '' },
        idempotentWith: ['APPENDED-TAIL'],
        verify: [{ type: 'contains', value: 'APPENDED-TAIL' }] },
      { id: 'p-add', target: 'renderer/new-logo.png', kind: 'add-entry',
        source: 'assets/logo.bin',
        requires: ['d:base', 'd:ver', 'd:hdr'],
        onMiss: { level: 'fail', action: 'abort', reason: '', manual: '' },
        idempotentWith: [],
        verify: [{ type: 'entry-sha256', of: 'assets/logo.bin' }] },
    ],
  }));
  fs.mkdirSync(path.join(work, 'manifest', 'anchors'), { recursive: true });
  fs.mkdirSync(path.join(work, 'blocks'), { recursive: true });
  fs.writeFileSync(path.join(work, 'manifest', 'anchors', 'bootflow.json'), JSON.stringify({
    id: 'bootflow', anchors: [{ id: 'g1', tiers: [{ tier: 'exact', find: 'GATE=false', replace: 'GATE=true' }] }],
  }));
  fs.writeFileSync(path.join(work, 'blocks', 'tail.js'), '\nAPPENDED-TAIL');
  const logo = crypto.randomBytes(1024);
  fs.mkdirSync(path.join(work, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(work, 'assets', 'logo.bin'), logo);

  // 版本标记对齐 kit.verifiedDsh
  const srcAsar = writeBuf(buildMiniAsar([
    { path: 'lib/main.js', data: 'GATE=false' },
    { path: 'dsh/package.json', data: JSON.stringify({ version: '0.0.1' }) },
  ]));
  const out = path.join(work, 'out.asar');
  const report = runApply(srcAsar, { kitDir: work, out, skipPrecheck: false, writeReport: false });
  assert.deepEqual(report.changed.sort(), ['lib/main.js', 'renderer/new-logo.png']);
  const open = openMiniAsar(fs.readFileSync(out));
  const main = open.read('lib/main.js').toString();
  assert.ok(main.includes('GATE=true'), 'replace 生效');
  assert.ok(main.includes('APPENDED-TAIL'), 'append 生效');
  assert.deepEqual([...open.read('renderer/new-logo.png')], [...logo], 'add-entry 字节一致');
  // 独立 verify 全过
  const v = runVerify(out, srcAsar, { kitDir: work });
  assert.equal(v.ok, true, JSON.stringify(v.checks) + JSON.stringify(v.assetChecks));

  // 幂等重跑：以产物为源再跑一遍 → 全部 skip，产物 SHA256 一致
  const out2 = path.join(work, 'out2.asar');
  const report2 = runApply(out, { kitDir: work, out: out2, writeReport: false });
  assert.ok(report2.patches.every((p) => p.status === 'idempotent' || p.status === 'skipped'),
    JSON.stringify(report2.patches));
  assert.equal(sha256(fs.readFileSync(out2)), sha256(fs.readFileSync(out)), '幂等重跑字节一致');
});

// ── 实机硬验收（文件在位才跑） ──────────────────────────────────────────────
const v13Ready = fs.existsSync(V13);
const origReady = fs.existsSync(ORIG);

test('硬验收 1：实机 v13 asar 干跑升级 v0.17 → SHA256 与 v17 一致', { skip: !v13Ready && 'v13 基线不在位' }, () => {
  const work = tmpDir();
  const out = path.join(work, 'app.asar.kit-dryrun');
  const report = runApply(V13, { kitDir: KIT_DIR, out, allowWarn: true, writeReport: false });
  assert.equal(report.outputSha256, V17_SHA);
  assert.ok(report.patches.filter((p) => p.status === 'applied').length === 2,
    'brand-plugin-replace 由 v0.13 升级至 v0.17 + hero-badge-base-version 落地 H1');
});

test('硬验收 2：原始基线全量迁移干跑（15 补丁全落地）→ SHA256 与 v17 完全一致', { skip: !origReady && '原始基线不在位' }, () => {
  const work = tmpDir();
  const out = path.join(work, 'app.asar.kit-migrate');
  const report = runApply(ORIG, { kitDir: KIT_DIR, out, allowWarn: true, placeholderOffsets: true, writeReport: false });
  assert.equal(report.outputSha256, V17_SHA);
  assert.equal(report.patches.filter((p) => p.status === 'applied').length, 15,
    '15 个启用补丁全部落地');
  // 迁移产物通过独立 verify（compat 模式下 unpacked 占位 offset 为有意变更）
  const v = runVerify(out, ORIG, { kitDir: KIT_DIR, unpackedIgnoreOffset: true });
  assert.equal(v.ok, true, JSON.stringify(v.checks.filter((c) => !c.ok)));
});

test('硬验收 2b：迁移产物 = v13 干跑升级产物（文件级 SHA256，含 git 无关字节）', { skip: !origReady && '原始基线不在位' }, () => {
  const work = tmpDir();
  const out = path.join(work, 'migrate.asar');
  runApply(ORIG, { kitDir: KIT_DIR, out, allowWarn: true, placeholderOffsets: true, writeReport: false });
  const a = crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex');
  assert.equal(a, V17_SHA);
});

// ── 漂移变体：B/C 级锚点在模拟新版 DSH 上仍命中 ─────────────────────────────
test('漂移变体：hash 改名后 B 级命中、拆规则后 C 级命中（fixture 纪律）', () => {
  const kit = loadKit(KIT_DIR);
  const HERE = path.dirname(fileURLToPath(import.meta.url));
  const mutated = (f) => fs.readFileSync(path.join(HERE, 'fixtures', 'mutated', f), 'utf-8')
    .replace(/^\/\/[^\n]*\n/, '');
  // sidebar display-none：hash 改名 → semantic 命中
  const patchDn = kit.patches.find((p) => p.id === 'sidebar-css-titlebar-collapsed-display-none');
  const aoDn = anchorOf(kit, patchDn);
  const rDn = resolveAnchor(mutated('sidebar-hash-mutated.txt'), aoDn.group, aoDn.hashProbe);
  assert.equal(rDn.status, 'applied');
  assert.equal(rDn.tier, 'semantic');
  // padding：hash 改名 → semantic 命中（padding 摘录派生的独立 fixture）
  const patchPad = kit.patches.find((p) => p.id === 'sidebar-css-titlebar-collapsed-padding');
  const aoPad = anchorOf(kit, patchPad);
  const rPad = resolveAnchor(mutated('sidebar-padding-hash-mutated.txt'), aoPad.group, aoPad.hashProbe);
  assert.equal(rPad.status, 'applied');
  assert.equal(rPad.tier, 'semantic');
  // 拆三条规则 + hash 改名 → structural loop 命中 3 次
  const rSplit = resolveAnchor(mutated('sidebar-css-split-mutated.txt'), aoDn.group, aoDn.hashProbe);
  assert.equal(rSplit.status, 'applied');
  assert.equal(rSplit.tier, 'structural');
  assert.equal(rSplit.hits, 3);
  // 格式化变体 → layout semantic 命中
  const patchLay = kit.patches.find((p) => p.id === 'rail-layout-collapsed-width');
  const aoLay = anchorOf(kit, patchLay);
  const rFmt = resolveAnchor(mutated('layout-format-mutated.txt'), aoLay.group, aoLay.hashProbe);
  assert.equal(rFmt.status, 'applied');
  assert.equal(rFmt.tier, 'semantic');
});

// ── integrity / 体积守卫细节 ────────────────────────────────────────────────
test('integrityOf：全文 hash + 4MB 分块', () => {
  const data = crypto.randomBytes(5 * 1024 * 1024 + 11);
  const ig = integrityOf(data);
  assert.equal(ig.algorithm, 'SHA256');
  assert.equal(ig.blockSize, 4194304);
  assert.equal(ig.blocks.length, 2); // 5MB+11 → 2 块
  assert.equal(ig.hash, sha256(data));
  assert.equal(ig.blocks[0], sha256(data.subarray(0, 4194304)));
  assert.equal(ig.blocks[1], sha256(data.subarray(4194304)));
});

test('体积守卫：产物 = 数据区起点 + packed 总和（unpacked 不占数据区）', () => {
  const buf = buildMiniAsar([
    { path: 'x/one.js', data: 'a'.repeat(1000) },
    { path: 'x/two.js', data: 'b'.repeat(2000) },
  ], [{ path: 'x/big.bin', size: 100000000 }]);
  const img = AsarImage.open(writeBuf(buf));
  const { buffer, packedSum } = img.buildPackedOnly();
  assert.equal(buffer.length, img.dataStart + packedSum);
  assert.equal(packedSum, 3000);
});

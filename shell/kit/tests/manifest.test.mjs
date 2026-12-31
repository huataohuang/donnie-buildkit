// tests/manifest.test.mjs —— kit 数据 schema 校验（对应设计 §14 套件 2）。
// 真实 kit 数据必须零错误；再以故意破坏的副本验证校验器确实会拦。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadKit, validateManifest, KitError, anchorOf } from '../engine/kit.mjs';
import { makeTestKit } from './helpers/make-test-kit.mjs';

const KIT_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // mod-kit/

test('真实 kit manifest 校验零错误', () => {
  const m = validateManifest(KIT_DIR);
  assert.deepEqual(m.errors, [], 'schema errors: ' + m.errors.join('; '));
});

test('loadKit 成功且依赖/补丁索引完备', () => {
  const kit = loadKit(KIT_DIR);
  assert.equal(kit.kit.kitVersion, '1.0.0');
  assert.equal(kit.dependencies.length, 16, 'D01-D16 全量');
  const depIds = new Set(kit.dependencies.map((d) => d.id));
  for (const p of kit.patches) {
    for (const r of p.requires) assert.ok(depIds.has(r), p.id + ' requires ' + r);
  }
});

test('kit.json.patches 索引与 patches.json 一致', () => {
  const kit = loadKit(KIT_DIR);
  assert.deepEqual(kit.patches.map((p) => p.id).sort(), [...kit.kit.patches].sort());
});

test('icon-rounding 必须为 reserved + enabled:false', () => {
  const kit = loadKit(KIT_DIR);
  const p = kit.patches.find((x) => x.id === 'icon-rounding');
  assert.equal(p.kind, 'reserved');
  assert.equal(p.enabled, false);
});

test('replace 补丁的锚点组可解析且带 tiers', () => {
  const kit = loadKit(KIT_DIR);
  for (const p of kit.patches.filter((x) => x.kind === 'replace' && x.enabled !== false)) {
    const ao = anchorOf(kit, p);
    assert.ok(ao.group, p.id + ' 缺锚点组');
    assert.ok(ao.group.tiers.length >= 1, p.id + ' 锚点组缺 tiers');
  }
});

test('kind 枚举外的 kind 会被拦截', () => {
  const t = makeTestKit({ patches: (doc) => { doc.patches[0].kind = 'magic'; } });
  try {
    const m = validateManifest(t.dir);
    assert.ok(m.errors.some((e) => e.includes('kind 非法')), m.errors.join('; '));
  } finally { t.cleanup(); }
});

test('requires 引用不存在的依赖 id 会被拦截', () => {
  const t = makeTestKit({ patches: (doc) => { doc.patches[0].requires.push('dep:nonexistent'); } });
  try {
    const m = validateManifest(t.dir);
    assert.ok(m.errors.some((e) => e.includes('dep:nonexistent')));
  } finally { t.cleanup(); }
});

test('reserved 条目 enabled:true 会被拦截', () => {
  const t = makeTestKit({ patches: (doc) => {
    doc.patches.find((x) => x.id === 'icon-rounding').enabled = true;
  } });
  try {
    const m = validateManifest(t.dir);
    assert.ok(m.errors.some((e) => e.includes('enabled:false')));
  } finally { t.cleanup(); }
});

test('loadKit 对损坏 manifest 抛 KitError', () => {
  const t = makeTestKit({ patches: (doc) => { doc.patches[0].kind = 'magic'; } });
  try {
    assert.throws(() => loadKit(t.dir), KitError);
  } finally { t.cleanup(); }
});

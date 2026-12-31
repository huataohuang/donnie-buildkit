// tests/anchor.test.mjs —— 三级锚点引擎单测（对应设计 §14 套件 1）。
// ① 摘录快照原文：A 级命中；② hash 改名变体：A 失败→B 经 hashProbeClass 命中；
// ③ 格式化变体：A 失败→B 命中；④ 变量改名：0 命中→onMiss 策略；⑤ 双命中拒绝；
// ⑥ 幂等：新签名已存在→skip；⑦ C 级 loop：合并规则拆三条 + hash 改名→3 命中。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAnchor, isIdempotent, dryRun } from '../engine/anchor-engine.mjs';
import { loadKit, anchorOf } from '../engine/kit.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXCERPTS = path.join(HERE, 'fixtures', 'bundle-excerpts');
const MUTATED = path.join(HERE, 'fixtures', 'mutated');
const read = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf-8')
  .replace(/^\/\/[^\n]*\n/, ''); // 去掉冻结注释行

// 与 manifest/anchors/*.json 一致的锚点组定义（单测直接构造，manifest 一致性由 manifest.test 覆盖）
const SIDEBAR_HASH_PROBE = { pattern: '\\.(\\w{4,8})_(root|collapsed)\\b', group: 1 };

const DISPLAY_NONE_GROUP = {
  id: 'sidebar-titlebar-collapsed-display-none',
  tiers: [
    { tier: 'exact', find: '[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_panelList,[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_regionArea,[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_footArea{display:none}', replace: '' },
    {
      tier: 'semantic',
      find: '\\[data-windows-titlebar\\]\\s*\\.{H}_collapsed\\s+\\.{H}_panelList\\s*,\\s*\\[data-windows-titlebar\\]\\s*\\.{H}_collapsed\\s+\\.{H}_regionArea\\s*,\\s*\\[data-windows-titlebar\\]\\s*\\.{H}_collapsed\\s+\\.{H}_footArea\\{display:none\\}',
      replace: '',
    },
    {
      tier: 'structural',
      find: '\\[data-windows-titlebar\\]\\s*\\.(\\w+)_collapsed\\s+\\.\\1_(panelList|regionArea|footArea)[\\s\\S]{0,200}?display:\\s*none\\}',
      replace: '',
      loop: true,
      maxHits: 3,
    },
  ],
};

const PADDING_GROUP = {
  id: 'sidebar-titlebar-collapsed-padding',
  tiers: [
    { tier: 'exact', find: '[data-windows-titlebar] .z2y6OW_root.z2y6OW_collapsed{padding:0}', replace: '[data-windows-titlebar] .z2y6OW_root.z2y6OW_collapsed{padding:10px 8px 6px}' },
    {
      tier: 'semantic',
      find: '\\[data-windows-titlebar\\]\\s*\\.{H}_root\\.{H}_collapsed\\{padding:0\\}',
      replace: '[data-windows-titlebar] .{H}_root.{H}_collapsed{padding:10px 8px 6px}',
    },
    {
      tier: 'structural',
      find: '\\[data-windows-titlebar\\]\\s*\\.(\\w+)_root\\.\\1_collapsed\\{padding:0\\}',
      replace: '[data-windows-titlebar] .$1_root.$1_collapsed{padding:10px 8px 6px}',
      useBackrefs: true,
    },
  ],
};

const LAYOUT_GROUP = {
  id: 'rail-collapsed-width',
  tiers: [
    { tier: 'exact', find: 'const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : 56;', replace: 'const collapsedWidth = drawer || darwin ? 0 : 56;' },
    { tier: 'semantic', find: 'const\\s+collapsedWidth\\s*=\\s*drawer\\s*\\|\\|\\s*darwin\\s*\\|\\|\\s*windowsTitlebar\\s*\\?\\s*0\\s*:\\s*56\\s*;', replace: 'const collapsedWidth = drawer || darwin ? 0 : 56;' },
  ],
};

const NEEDS_WELCOME_GROUP = {
  id: 'needs-welcome-gate',
  tiers: [
    { tier: 'exact', find: 'function needsWelcome(_authentication) {\n\treturn false;\n}', replace: 'function needsWelcome(_authentication) {\n\treturn true;\n}' },
    { tier: 'semantic', find: 'function\\s+needsWelcome\\s*\\(\\s*_?\\w+\\s*\\)\\s*\\{\\s*return\\s+false\\s*;', replace: 'function needsWelcome(_authentication) {\n\treturn true;\n}' },
  ],
};

test('① 摘录快照原文：A 级（exact）命中', () => {
  const r = resolveAnchor(read(EXCERPTS, 'layout-collapsed-width.txt'), LAYOUT_GROUP);
  assert.equal(r.status, 'applied');
  assert.equal(r.tier, 'exact');
  assert.ok(r.result.includes('const collapsedWidth = drawer || darwin ? 0 : 56;'));
});

test('①b sidebar display-none 摘录：A 级命中并删除规则', () => {
  const src = read(EXCERPTS, 'sidebar-css-display-none.txt');
  const r = resolveAnchor(src, DISPLAY_NONE_GROUP, SIDEBAR_HASH_PROBE);
  assert.equal(r.status, 'applied');
  assert.equal(r.tier, 'exact');
  assert.ok(!r.result.includes('z2y6OW_collapsed .z2y6OW_panelList,[data-windows-titlebar]'));
});

test('①c sidebar padding 摘录：A 级命中', () => {
  const r = resolveAnchor(read(EXCERPTS, 'sidebar-css-padding.txt'), PADDING_GROUP, SIDEBAR_HASH_PROBE);
  assert.equal(r.status, 'applied');
  assert.equal(r.tier, 'exact');
  assert.ok(r.result.includes('{padding:10px 8px 6px}'));
});

test('①d needsWelcome 摘录：A 级命中（门控反转）', () => {
  const r = resolveAnchor(read(EXCERPTS, 'main-needs-welcome.txt'), NEEDS_WELCOME_GROUP);
  assert.equal(r.status, 'applied');
  assert.ok(r.result.includes('return true;'));
});

test('② hash 改名变体：A 失败 → B 经 hashProbe 捕获命中', () => {
  const src = read(MUTATED, 'sidebar-hash-mutated.txt');
  const r = resolveAnchor(src, DISPLAY_NONE_GROUP, SIDEBAR_HASH_PROBE);
  assert.equal(r.status, 'applied');
  assert.equal(r.tier, 'semantic');
  assert.equal(r.evidence.hashCaptured, 'q8XkQ1');
  // 替换后原语义规则消失
  assert.ok(!r.result.includes('display:none}'));
});

test('②b padding hash 改名：B 级命中且 {H} 注入替换文本', () => {
  const src = read(MUTATED, 'sidebar-padding-hash-mutated.txt');
  const r = resolveAnchor(src, PADDING_GROUP, SIDEBAR_HASH_PROBE);
  assert.equal(r.status, 'applied');
  assert.equal(r.tier, 'semantic');
  assert.ok(r.result.includes('.q8XkQ1_root.q8XkQ1_collapsed{padding:10px 8px 6px}'));
});

test('③ 格式化变体：A 失败 → B 语义正则命中', () => {
  const src = read(MUTATED, 'layout-format-mutated.txt');
  const r = resolveAnchor(src, LAYOUT_GROUP);
  assert.equal(r.status, 'applied');
  assert.equal(r.tier, 'semantic');
  assert.ok(r.result.includes('const collapsedWidth = drawer || darwin ? 0 : 56;'));
});

test('④ 变量改名变体：三级全 miss → 走 onMiss（warn-skip 场景）', () => {
  const src = read(MUTATED, 'layout-rename-mutated.txt');
  const r = resolveAnchor(src, LAYOUT_GROUP);
  assert.equal(r.status, 'miss');
  // 幂等判定：新签名不在位 → 非幂等 → apply 层走 onMiss.skip
  assert.equal(isIdempotent(src, ['const collapsedWidth = drawer || darwin ? 0 : 56;']), false);
});

test('④b needsWelcome 上游已改（true/false 均无）：miss 且非幂等 → abort 场景', () => {
  const src = 'function needsWelcome(_authentication) {\n\treturn session.isReturning();\n}';
  const r = resolveAnchor(src, NEEDS_WELCOME_GROUP);
  assert.equal(r.status, 'miss');
  assert.equal(isIdempotent(src, ['function needsWelcome(_authentication) {\n\treturn true;\n}']), false);
});

test('⑤ 双命中：拒绝替换（rejected）', () => {
  const one = read(EXCERPTS, 'layout-collapsed-width.txt').replace(/^\/\/[^\n]*\n/, '');
  const doubled = one + '\n' + one;
  const r = resolveAnchor(doubled, LAYOUT_GROUP);
  assert.equal(r.status, 'rejected');
  assert.equal(r.hits, 2);
});

test('⑥ 幂等：旧锚 0 次且新签名已存在 → idempotent', () => {
  const patched = read(EXCERPTS, 'layout-collapsed-width.txt')
    .replace(/^\/\/[^\n]*\n/, '')
    .replace('const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : 56;',
      'const collapsedWidth = drawer || darwin ? 0 : 56;');
  const r = resolveAnchor(patched, LAYOUT_GROUP);
  assert.equal(r.status, 'miss');
  assert.ok(isIdempotent(patched, LAYOUT_GROUP && ['const collapsedWidth = drawer || darwin ? 0 : 56;']));
  const d = dryRun(patched, { ...LAYOUT_GROUP, idempotentWith: ['const collapsedWidth = drawer || darwin ? 0 : 56;'] });
  assert.equal(d.idempotent, true);
});

test('⑥b 删除型补丁幂等（idempotentWith: []）：规则已消失即跳过', () => {
  const src = read(MUTATED, 'sidebar-hash-mutated.txt');
  // 模拟上游已自行删除该规则
  const upstreamFixed = src.replace(/\[data-windows-titlebar\]\s*\.q8XkQ1_collapsed[\s\S]{0,200}?display:\s*none\}/g, '');
  assert.equal(isIdempotent(upstreamFixed, []), true);
});

test('⑦ C 级 loop：合并规则拆三条 + hash 改名 → 恰好 3 命中（≤maxHits）', () => {
  const src = read(MUTATED, 'sidebar-css-split-mutated.txt');
  const r = resolveAnchor(src, DISPLAY_NONE_GROUP, SIDEBAR_HASH_PROBE);
  assert.equal(r.status, 'applied');
  assert.equal(r.tier, 'structural');
  assert.equal(r.hits, 3);
  assert.ok(!r.result.includes('display:none}'));
});

test('⑦b C 级 loop 超限：4 条规则 > maxHits=3 → 漂移拒绝', () => {
  const src = read(MUTATED, 'sidebar-css-split-mutated.txt')
    + '\n[data-windows-titlebar] .q8XkQ1_collapsed .q8XkQ1_footArea2{display:none}';
  const r = resolveAnchor(src, DISPLAY_NONE_GROUP, SIDEBAR_HASH_PROBE);
  assert.equal(r.status, 'rejected');
});

test('⑧ 无 hashProbe 时 {H} 锚点不盲猜：B 级直接 0 命中降级', () => {
  const src = read(MUTATED, 'sidebar-hash-mutated.txt');
  const r = resolveAnchor(src, DISPLAY_NONE_GROUP, null);
  assert.equal(r.status, 'applied'); // 应由 C 级（structural）兜底命中
  assert.equal(r.tier, 'structural');
});

// ── 16th 补丁：hero-badge-base-version（H1 Base Version 手写体字标） ─────────
const KIT_DIR = path.dirname(HERE);
const heroBadge = (() => {
  const kit = loadKit(KIT_DIR);
  const patch = kit.patches.find((p) => p.id === 'hero-badge-base-version');
  return { patch, ...anchorOf(kit, patch) };
})();

test('⑨ hero-badge 摘录原文：B 级唯一命中且 CSS/JSX 同步替换', () => {
  const src = read(EXCERPTS, 'hero-badge-for-base.txt');
  const r = resolveAnchor(src, heroBadge.group, heroBadge.hashProbe);
  assert.equal(r.status, 'applied');
  assert.equal(r.tier, 'semantic');
  assert.equal(r.hits, 1);
  assert.equal(r.evidence.hashCaptured, 'u9aQzG');
  for (const v of heroBadge.patch.verify) {
    assert.equal(v.type === 'contains' ? r.result.includes(v.value) : !r.result.includes(v.value),
      true, 'verify failed: ' + v.type + ' ' + v.value);
  }
  assert.ok(r.result.includes('font-family:\\"Segoe Script\\"'), 'JS 字符串内引号必须保留反斜杠转义');
  assert.ok(r.result.includes('children: "Base Version"'));
  assert.ok(!r.result.includes('children: "for"'));
  assert.ok(!r.result.includes('children: "base"'));
  assert.ok(r.result.includes('"aria-hidden": "true"'));
  // CSS 与 JSX 之间的原始字节零改动
  const marker = '/* ... intervening bundle bytes omitted ... */';
  assert.ok(r.result.indexOf(marker) > r.result.indexOf('transform:translateY(.8px)'));
  assert.ok(r.result.indexOf(marker) < r.result.indexOf('children: "Base Version"'));
});

test('⑨b hero-badge hash 漂移变体：B 级经 hashProbe 捕获 q8XkQ1 唯一命中', () => {
  const src = read(MUTATED, 'hero-badge-hash-mutated.txt');
  const r = resolveAnchor(src, heroBadge.group, heroBadge.hashProbe);
  assert.equal(r.status, 'applied');
  assert.equal(r.tier, 'semantic');
  assert.equal(r.hits, 1);
  assert.equal(r.evidence.hashCaptured, 'q8XkQ1');
  assert.ok(r.result.includes('font-family:\\"Segoe Script\\"'), 'JS 字符串内引号必须保留反斜杠转义');
  assert.ok(r.result.includes('children: "Base Version"'));
  assert.ok(!r.result.includes('q8XkQ1_variantPrep'));
});

test('⑨c hero-badge hash 漂移且 hashProbe 缺失：C 级反向引用兜底命中', () => {
  const src = read(MUTATED, 'hero-badge-hash-mutated.txt');
  const r = resolveAnchor(src, heroBadge.group, null);
  assert.equal(r.status, 'applied');
  assert.equal(r.tier, 'structural');
  assert.equal(r.hits, 1);
  assert.ok(r.result.includes('font-family:\\"Segoe Script\\"'), 'JS 字符串内引号必须保留反斜杠转义');
});

test('⑨d hero-badge 双命中拒绝 + 已应用幂等', () => {
  const one = read(EXCERPTS, 'hero-badge-for-base.txt');
  const doubled = one + '\n' + one;
  const rej = resolveAnchor(doubled, heroBadge.group, heroBadge.hashProbe);
  assert.equal(rej.status, 'rejected');
  assert.equal(rej.hits, 2);
  const applied = resolveAnchor(one, heroBadge.group, heroBadge.hashProbe).result;
  const again = resolveAnchor(applied, heroBadge.group, heroBadge.hashProbe);
  assert.equal(again.status, 'miss');
  assert.equal(isIdempotent(applied, heroBadge.patch.idempotentWith), true);
});

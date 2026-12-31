// tests/fixtures/derive-mutated.mjs —— 从冻结摘录程序化派生漂移变体（K5 fixture）。
// 变体纪律：由脚本派生，禁止手写臆造"上游长什么样"（设计 §14）。
// 派生规则：
//   1) sidebar-hash-mutated.txt：class-hash 前缀 z2y6OW_ → q8XkQ1_（模拟新版构建 CSS hash 漂移）
//   2) layout-format-mutated.txt：collapsedWidth 行加空格/换行格式化（模拟 formatter 输出）
//   3) sidebar-css-split-mutated.txt：三选一合并 display:none 规则拆成三条独立规则 + hash 改名
//      （模拟上游重构，验证 C 级 loop 命中）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXCERPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bundle-excerpts');
const OUT = path.join(path.dirname(EXCERPTS), 'mutated');
fs.mkdirSync(OUT, { recursive: true });

const read = (f) => fs.readFileSync(path.join(EXCERPTS, f), 'utf-8');
const write = (f, s) => {
  fs.writeFileSync(path.join(OUT, f), s, 'utf-8');
  console.log('written:', f, s.length + 'B');
};

// 1) hash 改名（摘录首行为冻结注释，保留）
{
  const s = read('sidebar-css-display-none.txt');
  write('sidebar-hash-mutated.txt', s.split('z2y6OW_').join('q8XkQ1_'));
}
// 1b) padding 规则 hash 改名（单独摘录派生，供 ②b 用例）
{
  const s = read('sidebar-css-padding.txt');
  write('sidebar-padding-hash-mutated.txt', s.split('z2y6OW_').join('q8XkQ1_'));
}
// 2) 格式化变体：collapsedWidth 行改为多空格 + 换行（B 级语义正则应命中）
{
  const s = read('layout-collapsed-width.txt');
  const mutated = s.replace(
    'const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : 56;',
    'const\n  collapsedWidth  =  drawer || darwin || windowsTitlebar\n    ? 0\n    : 56;');
  write('layout-format-mutated.txt', mutated);
}
// 3) 变量改名（B 级失效、预期 warn-skip；用于验证降级策略而非 C 级命中）
{
  const s = read('layout-collapsed-width.txt');
  write('layout-rename-mutated.txt', s.split('collapsedWidth').join('sidebarCollapsedWidth'));
}
// 4) 合并规则拆三条 + hash 改名（C 级 loop 应命中 3 次）
{
  const s = read('sidebar-css-display-none.txt');
  const oldRule = '[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_panelList,[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_regionArea,[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_footArea{display:none}';
  const newRules = [
    '[data-windows-titlebar] .q8XkQ1_collapsed .q8XkQ1_panelList{display:none}',
    '[data-windows-titlebar] .q8XkQ1_collapsed .q8XkQ1_regionArea{display:none}',
    '[data-windows-titlebar] .q8XkQ1_collapsed .q8XkQ1_footArea{display:none}',
  ].join('');
  if (!s.includes(oldRule)) throw new Error('old merged rule not found in excerpt');
  write('sidebar-css-split-mutated.txt', s.replace(oldRule, newRules));
}
console.log('MUTANTS OK');

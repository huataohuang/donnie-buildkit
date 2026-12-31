// tests/fixtures/extract-excerpts.mjs —— 从实机 asar 冻结 bundle 摘录（K5 fixture）。
// 来源：原始基线 asar（未打补丁状态），附来源 offset 注释；禁止手写臆造（设计 §14）。
// 用法：node tests/fixtures/extract-excerpts.mjs [origAsarPath]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AsarImage } from '../../engine/asar-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ORIG = process.argv[2] ||
  process.env.LOCALAPPDATA + '\\Programs\\Donnie\\resources\\app.asar.bak-20261230-111822';
const OUT = path.join(HERE, 'bundle-excerpts');

const LAYOUT = 'dsh/node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js';
const SIDEBAR = 'dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js';

const img = AsarImage.open(ORIG);
fs.mkdirSync(OUT, { recursive: true });

function excerpt(entry, needle, before, after) {
  const content = img.readEntryText(entry);
  const i = content.indexOf(needle);
  if (i < 0) throw new Error('needle not found in ' + entry + ': ' + needle.slice(0, 60));
  const start = Math.max(0, i - before);
  return content.slice(start, Math.min(content.length, i + needle.length + after));
}

const jobs = [
  ['layout-collapsed-width.txt', LAYOUT, 'const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : 56;', 300, 300],
  ['sidebar-css-display-none.txt', SIDEBAR, '[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_panelList', 0, 700],
  ['sidebar-css-padding.txt', SIDEBAR, '[data-windows-titlebar] .z2y6OW_root.z2y6OW_collapsed{padding:0}', 200, 200],
  ['main-needs-welcome.txt', 'lib/main.js', 'function needsWelcome(_authentication) {', 200, 200],
  ['welcome-tagline.txt', 'lib/welcome/welcome.js', 'P.jsxs("div",{id:"tagline"', 100, 700],
];
for (const [file, entry, needle, before, after] of jobs) {
  const text = excerpt(entry, needle, before, after);
  fs.writeFileSync(path.join(OUT, file),
    '// frozen excerpt from ' + entry + ' (offset ' + img.entries.get(entry).offset +
    ', needle @' + img.readEntryText(entry).indexOf(needle) + ', source: app.asar.bak-<ts>)\n' + text,
    'utf-8');
  console.log('written:', file, text.length + 'B');
}
console.log('EXCERPTS OK');

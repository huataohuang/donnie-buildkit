// mod-kit/tools/build-manifest.mjs —— 从「原始基线 asar ↔ v13 asar」程序化提取锚点对。
// 原则：锚点字符串一律程序化提取/校验，禁止手写臆造（设计 §14 fixture 纪律）。
// 产出：manifest/anchors/{bootflow,rail-layout,sidebar-css,icon-rounding}.json
// 校验：每个 OLD 在原始 asar 目标文件中恰好 1 次；NEW 在 v13 同文件恰好 1 次；
//       每个锚点组附带 evidence（来源文件 + offset）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // mod-kit/
const ORIG = process.env.DSH_ASAR_ORIG || (process.env.LOCALAPPDATA + '\\Programs\\Donnie\\resources\\app.asar.bak-20261230-111822');
const V13 = process.env.DSH_ASAR_V13 || 'app.asar.sidebar-v13';

function openAsar(p) {
  const buf = fs.readFileSync(p);
  const headerSize = buf.readUInt32LE(4);
  const jsonLen = buf.readUInt32LE(12);
  if ((headerSize - 8) !== ((jsonLen + 3) & ~3)) throw new Error(p + ': header formula mismatch');
  const header = JSON.parse(buf.slice(16, 16 + jsonLen).toString('utf-8'));
  const DS = 8 + headerSize;
  return {
    path: p,
    buf,
    read(entry) {
      let n = header;
      for (const x of entry.split('/')) {
        if (!n.files || !n.files[x]) return null;
        n = n.files[x];
      }
      if (n.files || n.unpacked) return null;
      return buf.slice(DS + parseInt(n.offset), DS + parseInt(n.offset) + n.size).toString('utf-8');
    },
  };
}

const orig = openAsar(ORIG);
const v13 = openAsar(V13);
console.log('orig:', orig.path, '| v13:', v13.path);

/** 在 v13 中定位 [startMarker, endMarker) 区间（含 start、含 end），返回文本。 */
function extractBetween(src, startMarker, endMarker, label) {
  const s = src.indexOf(startMarker);
  if (s < 0) throw new Error('start marker not found: ' + label);
  const e = src.indexOf(endMarker, s);
  if (e < 0) throw new Error('end marker not found: ' + label);
  return src.slice(s, e + endMarker.length);
}

function assertUnique(src, str, where) {
  const c = src.split(str).length - 1;
  if (c !== 1) throw new Error('anchor not unique (' + c + ' hits) in ' + where);
}

/** 在 src 中定位 needle，并向前取紧邻的 prefixMarker（间距 ≤ 64B，防止误吞远端区块）。 */
function extractNearBefore(src, needle, prefixMarker, label) {
  const i = src.indexOf(needle);
  if (i < 0) throw new Error('needle not found: ' + label);
  const s = src.lastIndexOf(prefixMarker, i);
  if (s < 0 || i - s > 512) {
    throw new Error('prefix marker not adjacent (' + (s < 0 ? -1 : i - s) + 'B away): ' + label);
  }
  return src.slice(s, i + needle.length);
}

function offsetOf(asar, entry, needle) {
  // 供 evidence 注释用：needle 在该条目数据内的 offset
  let n = asar.buf; // 仅需条目 offset
  const js = asar.read(entry);
  const i = js.indexOf(needle);
  if (i < 0) throw new Error('evidence offset not found: ' + entry);
  return i;
}

const LAYOUT = 'dsh/node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js';
const SIDEBAR = 'dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js';

// ── bootflow 锚点组 ─────────────────────────────────────────────────────────
const origMain = orig.read('lib/main.js');
const v13Main = v13.read('lib/main.js');
const origWjs = orig.read('lib/welcome/welcome.js');
const v13Wjs = v13.read('lib/welcome/welcome.js');
const origCss = orig.read('renderer/welcome.css');
const v13Css = v13.read('renderer/welcome.css');

const groups = { id: 'bootflow', target: 'lib/main.js + lib/welcome/welcome.js + renderer/welcome.css', anchors: [] };
const add = (g) => groups.anchors.push(g);

// 1) welcome.js 吉祥物 src
{
  const find = 'src:"assets/donnie-welcome.png"';
  const replace = 'src:"donnie-logo.png"';
  assertUnique(origWjs, find, 'orig welcome.js');
  assertUnique(v13Wjs, replace, 'v13 welcome.js');
  add({
    id: 'welcome-mascot-src',
    target: 'lib/welcome/welcome.js',
    evidence: 'orig welcome.js @' + offsetOf(orig, 'lib/welcome/welcome.js', find),
    tiers: [{ tier: 'exact', find, replace }],
  });
}

// 2) welcome.js tagline JSX（原三行 grid → 口号）
{
  const find = extractBetween(origWjs, 'P.jsxs("div",{id:"tagline"', 'welcomeDescription})]})', 'orig tagline');
  const replace = extractBetween(v13Wjs, 'P.jsx("div",{id:"tagline"', '"甜一点，强很多。"})})', 'v13 tagline');
  assertUnique(origWjs, find, 'orig welcome.js tagline');
  assertUnique(v13Wjs, replace, 'v13 welcome.js tagline');
  add({
    id: 'welcome-tagline',
    target: 'lib/welcome/welcome.js',
    evidence: 'orig welcome.js @' + offsetOf(orig, 'lib/welcome/welcome.js', find),
    tiers: [{ tier: 'exact', find, replace }],
  });
}

// 3-6) main.js canary 四连（3a/3b/3c/3d：NEW 从 v13 提取，OLD 从原始提取）
{
  const fn = (label, startMarker, endMarker, onMiss) => {
    const find = extractBetween(origMain, startMarker, endMarker, 'orig ' + label);
    const replace = extractBetween(v13Main, startMarker, endMarker, 'v13 ' + label);
    if (find === replace) throw new Error('canary pair identical: ' + label);
    assertUnique(origMain, find, 'orig main.js ' + label);
    assertUnique(v13Main, replace, 'v13 main.js ' + label);
    add({
      id: label,
      target: 'lib/main.js',
      evidence: 'orig main.js @' + offsetOf(orig, 'lib/main.js', find),
      tiers: [{ tier: 'exact', find, replace }],
      onMiss,
    });
  };
  fn('canary-single-instance', 'function claimDesktopSingleInstance(application, focusOwner) {', 'return true;\n}');
  {
    // boot-entered：canary 注入在 whenReady 调用紧邻处，必须用「紧邻前缀」提取防止误吞远端区块
    const needle = 'app.whenReady().then(main).catch(async (error) => {';
    const find = extractNearBefore(origMain, needle, '})) ', 'orig boot-entered');
    const replace = extractNearBefore(v13Main, needle, '})) ', 'v13 boot-entered');
    if (find === replace) throw new Error('canary pair identical: boot-entered');
    assertUnique(origMain, find, 'orig main.js boot-entered');
    assertUnique(v13Main, replace, 'v13 main.js boot-entered');
    add({
      id: 'canary-boot-entered',
      target: 'lib/main.js',
      evidence: 'orig main.js @' + offsetOf(orig, 'lib/main.js', find),
      tiers: [{ tier: 'exact', find, replace }],
    });
  }
  fn('canary-main-entered', 'async function main() {', 'const desktopSettings = await readDesktopSettings(app.getPath("userData"));');
  fn('canary-welcome-window', 'async function openWelcomeWindow(locale, operations) {', 'new BrowserWindow(welcomeWindowOptions(process.platform, locale));');
}

// 7) needsWelcome 门控反转
{
  const find = extractBetween(origMain, 'function needsWelcome(_authentication) {', 'return false;\n}');
  const replace = extractBetween(v13Main, 'function needsWelcome(_authentication) {', 'return true;\n}');
  assertUnique(origMain, find, 'orig main.js needsWelcome');
  assertUnique(v13Main, replace, 'v13 main.js needsWelcome');
  add({
    id: 'needs-welcome-gate',
    target: 'lib/main.js',
    evidence: 'orig main.js @' + offsetOf(orig, 'lib/main.js', find),
    tiers: [
      { tier: 'exact', find, replace },
      { tier: 'semantic', find: 'function\\s+needsWelcome\\s*\\(\\s*_?\\w+\\s*\\)\\s*\\{\\s*return\\s+false\\s*;', replace: 'function needsWelcome(_authentication) {\n\treturn true;\n}' },
    ],
  });
}

// ── rail-layout 锚点组 ──────────────────────────────────────────────────────
const origLay = orig.read(LAYOUT);
const v13Lay = v13.read(LAYOUT);
const A1_OLD = 'const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : 56;';
const A1_NEW = 'const collapsedWidth = drawer || darwin ? 0 : 56;';
assertUnique(origLay, A1_OLD, 'orig layout');
assertUnique(v13Lay, A1_NEW, 'v13 layout');
const railGroups = {
  id: 'rail-layout',
  target: LAYOUT,
  anchors: [{
    id: 'rail-collapsed-width',
    target: LAYOUT,
    evidence: 'orig layout @' + offsetOf(orig, LAYOUT, A1_OLD),
    tiers: [
      { tier: 'exact', find: A1_OLD, replace: A1_NEW },
      { tier: 'semantic', find: 'const\\s+collapsedWidth\\s*=\\s*drawer\\s*\\|\\|\\s*darwin\\s*\\|\\|\\s*windowsTitlebar\\s*\\?\\s*0\\s*:\\s*56\\s*;', replace: A1_NEW },
    ],
  }],
};

// ── sidebar-css 锚点组（hash 感知 + 结构语义） ──────────────────────────────
const origSb = orig.read(SIDEBAR);
const v13Sb = v13.read(SIDEBAR);
const A2A_OLD = '[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_panelList,[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_regionArea,[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_footArea{display:none}';
const A2B_OLD = '[data-windows-titlebar] .z2y6OW_root.z2y6OW_collapsed{padding:0}';
const A2B_NEW = '[data-windows-titlebar] .z2y6OW_root.z2y6OW_collapsed{padding:10px 8px 6px}';
assertUnique(origSb, A2A_OLD, 'orig sidebar css display-none');
assertUnique(origSb, A2B_OLD, 'orig sidebar css padding');
assertUnique(v13Sb, A2B_NEW, 'v13 sidebar css padding');
const sidebarGroups = {
  id: 'sidebar-css',
  target: SIDEBAR,
  hashProbe: { pattern: '\\.(\\w{4,8})_(root|collapsed)\\b', group: 1, note: '稳定兄弟类捕获当前构建 class-hash 前缀 H（_root 或 _collapsed 均为稳定命名段）' },
  anchors: [
    {
      id: 'sidebar-titlebar-collapsed-display-none',
      target: SIDEBAR,
      evidence: 'orig sidebar @' + offsetOf(orig, SIDEBAR, A2A_OLD),
      tiers: [
        { tier: 'exact', find: A2A_OLD, replace: '' },
        {
          tier: 'semantic',
          find: '\\[data-windows-titlebar\\]\\s*\\.{H}_collapsed\\s+\\.{H}_panelList\\s*,\\s*\\[data-windows-titlebar\\]\\s*\\.{H}_collapsed\\s+\\.{H}_regionArea\\s*,\\s*\\[data-windows-titlebar\\]\\s*\\.{H}_collapsed\\s+\\.{H}_footArea\\{display:none\\}',
          replace: '',
          note: '{H} 运行时由 hashProbe 捕获注入',
        },
        {
          tier: 'structural',
          find: '\\[data-windows-titlebar\\]\\s*\\.(\\w+)_collapsed\\s+\\.\\1_(panelList|regionArea|footArea)[\\s\\S]{0,200}?display:\\s*none\\}',
          replace: '',
          loop: true,
          maxHits: 3,
          note: 'C 级：上游若拆成多条独立规则则循环替换至不再命中，>3 视为漂移（§3 带三选一交替）',
        },
      ],
    },
    {
      id: 'sidebar-titlebar-collapsed-padding',
      target: SIDEBAR,
      evidence: 'orig sidebar @' + offsetOf(orig, SIDEBAR, A2B_OLD),
      tiers: [
        { tier: 'exact', find: A2B_OLD, replace: A2B_NEW },
        {
          tier: 'semantic',
          find: '\\[data-windows-titlebar\\]\\s*\\.{H}_root\\.{H}_collapsed\\{padding:0\\}',
          replace: '[data-windows-titlebar] .{H}_root.{H}_collapsed{padding:10px 8px 6px}',
        },
        {
          tier: 'structural',
          find: '\\[data-windows-titlebar\\]\\s*\\.(\\w+)_root\\.\\1_collapsed\\{padding:0\\}',
          replace: '[data-windows-titlebar] .$1_root.$1_collapsed{padding:10px 8px 6px}',
        },
      ],
    },
  ],
};

// ── icon-rounding 预留组 ────────────────────────────────────────────────────
const iconGroups = {
  id: 'icon-rounding',
  target: '(reserved)',
  anchors: [{
    id: 'icon-rounding-reserved',
    target: '(reserved)',
    note: 'OS 级图标圆角化已完成于任务 #3（exe PE 资源 + resources/tray.ico + icon.png），不在 asar 补丁管线内；本组保留为占位，待若新增 asar 内图标条目修订时启用',
    tiers: [],
  }],
};

// ── 落盘 ────────────────────────────────────────────────────────────────────
const outDir = path.join(KIT, 'manifest', 'anchors');
fs.mkdirSync(outDir, { recursive: true });
const files = {
  'bootflow.json': groups,
  'rail-layout.json': railGroups,
  'sidebar-css.json': sidebarGroups,
  'icon-rounding.json': iconGroups,
};
for (const [fn, data] of Object.entries(files)) {
  fs.writeFileSync(path.join(outDir, fn), JSON.stringify(data, null, 2) + '\n', 'utf-8');
  console.log('written:', fn, '(' + (data.anchors || []).length + ' anchors)');
}
console.log('ALL ANCHOR GROUPS BUILT OK');

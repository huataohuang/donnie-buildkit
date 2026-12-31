// donnie-shell: 开屏流程手术（fixed 版）
// 基于历史 bootflow 补丁脚本：
//   1. 修正 asar 头部 pickle 布局写入：
//        [0]=4, [4]=8+jsonPadded(headerSize), [8]=4+jsonPadded(picklePayloadSize), [12]=jsonLen
//      数据区起点 = 16 + jsonPadded = 8 + headerSize
//   2. lib/main.js 注入写文件启动金丝雀（appendFileSync → _boot-canary.log，
//      不用 console.error，Windows GUI 抓不到 stdout）：
//        - boot 进入（含 pid）
//        - 单实例锁结果
//        - main() 进入
//        - 欢迎窗口创建
//   3. 自校验：按正确读取公式（数据区起点 = 8 + u32@4）重新解析输出文件，
//      校验被改文件内容/integrity、未改文件与原版 sha256 一致、头部字段自洽。
// 基底：原版 asar（app.asar.bak-<ts>，读取侧公式已实测正确）。
const fs = require('fs');
// original-fs 仅存在于 Electron 环境；纯 node 下无 asar 拦截，fs 即原版语义，回退使用
const originalFs = (() => { try { return require('original-fs'); } catch (e) { return fs; } })();
const crypto = require('crypto');

const asarPath = process.env.DSH_ASAR_ORIG || (process.env.LOCALAPPDATA + '\\Programs\\Donnie\\resources\\app.asar.bak-20261230-111822');
const outputPath = process.env.DSH_ASAR_OUT || 'app.asar.fixed';
const canaryLog = process.env.DSH_CANARY_LOG || '_boot-canary.log';
const log = (m) => { console.log(m); try { fs.appendFileSync(process.env.DSH_LOG || 'patch-fixed.log', m + '\n'); } catch (e) {} };

// ── 读取原版 asar（读取侧：数据区起点 = 8 + u32@4，实测正确，不改） ────────
const buf = originalFs.readFileSync(asarPath);
const headerSize = buf.readUInt32LE(4);       // u32@4 = 6071268
const picklePayloadSize = buf.readUInt32LE(8); // u32@8 = 6071264
const jsonLen = buf.readUInt32LE(12);          // u32@12 = 6071258（未含 padding）
const jsonPadded = headerSize - 8;             // 6071260
if (jsonPadded !== (jsonLen + 3 & ~3)) { log('ERROR: original header jsonPadded mismatch'); process.exit(1); }
const headerStr = buf.slice(16, 16 + jsonLen).toString('utf-8');
const header = JSON.parse(headerStr);
log('original header ok: headerSize=' + headerSize + ' payload=' + picklePayloadSize + ' jsonLen=' + jsonLen);

const ORIG_DS = 8 + headerSize; // = 16 + jsonPadded = 6071276
function readFileData(f) {
  return buf.slice(ORIG_DS + f.offset, ORIG_DS + f.offset + f.size);
}

const fileList = [];
(function walk(obj, prefix) {
  for (const [name, child] of Object.entries(obj.files || {})) {
    const p = prefix ? prefix + '/' + name : name;
    if (child.files) walk(child, p);
    else fileList.push({ path: p, offset: parseInt(child.offset), size: child.size, node: child });
  }
})(header, '');
fileList.sort((a, b) => a.offset - b.offset);
log('files: ' + fileList.length);

const patched = {};
function mustReplace(s, oldStr, newStr, label) {
  if (!s.includes(oldStr)) { log('ERROR: anchor not found: ' + label); process.exit(1); }
  return s.replace(oldStr, newStr);
}

// ── 补丁 0：welcome.js（吉祥物 logo 改为真实 PNG 相对路径） ────────────────
// 根因：renderer/welcome.html CSP 为 img-src 'self'（无 data:），上一轮注入的
// 内联 SVG data URI 必然被 CSP 拦截导致裂图。修复：甜甜圈 logo 以
// renderer/donnie-logo.png 打进 asar，与 welcome.html 同目录，相对路径引用。
const wjsFile = fileList.find(f => f.path === 'lib/welcome/welcome.js');
if (!wjsFile) { log('ERROR: lib/welcome/welcome.js not found'); process.exit(1); }
let wjs = readFileData(wjsFile).toString('utf-8');
const WJS_OLD = 'src:"assets/donnie-welcome.png"';
wjs = mustReplace(wjs, WJS_OLD, 'src:"donnie-logo.png"', 'welcome.js mascot src');
// 2. tagline → 纯口号「甜一点，强很多！」
const TAGLINE_OLD = 'P.jsxs("div",{id:"tagline",className:"tagline",hidden:j!=="entry",children:[P.jsxs("h1",{id:"welcome-heading",children:[P.jsx("span",{children:x.welcomeTaglineBefore}),P.jsx("em",{children:x.welcomeTaglineBrand}),P.jsx("span",{children:x.welcomeTaglineAfter})]}),P.jsx("p",{id:"welcome-description",children:x.welcomeDescription})]})';
const TAGLINE_NEW = 'P.jsx("div",{id:"tagline",className:"tagline",children:P.jsx("span",{className:"tagline-slogan",children:"甜一点，强很多。"})})';
wjs = mustReplace(wjs, TAGLINE_OLD, TAGLINE_NEW, 'welcome.js tagline JSX');
// 3. 3.2s 后自动离开欢迎页
wjs = wjs.replace(/\s*$/, '') + `\nsetTimeout(function(){try{window.dshWelcome&&window.dshWelcome.skip()}catch(e){}},3200);`;
wjsFile.data = Buffer.from(wjs, 'utf-8');
wjsFile.size = wjsFile.data.length;
patched['lib/welcome/welcome.js'] = true;
log('welcome.js patched: ' + wjsFile.size);

// ── 补丁 1：welcome.css（整块替换为 Apple 官网风格覆盖块） ─────────────────
const cssFile = fileList.find(f => f.path === 'renderer/welcome.css');
if (!cssFile) { log('ERROR: renderer/welcome.css not found'); process.exit(1); }
let css = readFileData(cssFile).toString('utf-8');
if (css.includes('donnie-shell')) {
  log('ERROR: welcome.css already contains donnie-shell block (base should be original asar)');
  process.exit(1);
}
css = css.replace(/\s*$/, '') + `
/* ===== donnie-shell v2: Apple 官网风格欢迎页 —— 极简、留白、克制的入场动画 ===== */
#root {
  background: #fbfbfd !important;
  color: #1d1d1f !important;
}
@media (prefers-color-scheme: dark) {
  #root {
    background: #0b0b0d !important;
    color: #f5f5f7 !important;
  }
}

/* 构图：放弃三行 grid，改为垂直居中的纵向流（大量留白）；.titlebar 在 #root
   内、.welcome 外，拖拽区不受影响；#entry-actions 继续隐藏 */
.welcome {
  display: flex !important;
  flex-direction: column !important;
  align-items: center !important;
  justify-content: center !important;
  gap: 0;
  padding: 24px 48px 48px !important;
}

/* 品牌块：甜甜圈 logo 居中 200px（PNG 自带透明，去掉圆角与阴影），
   下方 Donnie 字标 */
.brand {
  flex-direction: column !important;
  gap: 26px;
}
.brand-logo {
  width: 200px !important;
  height: 200px !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  /* 入场：opacity 0→1 + translateY 16px→0 + scale 0.96→1，0.9s；
     1.2s 后叠加轻微浮动；动画总时长约 1.2s，3.2s 自动进工作区前完成 */
  animation: dshLogoIn 0.9s cubic-bezier(0.16, 1, 0.3, 1) both,
             donnieFloat 4.2s ease-in-out 1.2s infinite;
}
.brand-text {
  gap: 0;
}
.brand-name {
  color: #1d1d1f;
  font-size: 44px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1;
  animation: dshRise 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.15s backwards;
}
.brand-slogan {
  display: none !important;
}
@media (prefers-color-scheme: dark) {
  .brand-name { color: #f5f5f7; }
  .tagline-slogan { color: #a1a1a6; }
}

/* 口号「甜一点，强很多。」 */
.tagline {
  display: flex !important;
  margin-top: 14px;
}
.tagline-slogan {
  font-family: var(--dsw-font-family-brand);
  font-size: 20px;
  font-weight: 400;
  line-height: 1.4;
  color: #6e6e73;
  animation: dshRise 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.3s backwards;
}

/* 极简：无按钮、无横幅、无多余装饰 */
#entry-actions { display: none !important; }

@keyframes dshLogoIn {
  from { opacity: 0; transform: translateY(16px) scale(0.96); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes dshRise {
  from { opacity: 0; transform: translateY(16px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes donnieFloat {
  0%, 100% { transform: translateY(0); }
  50%      { transform: translateY(-6px); }
}
@media (prefers-reduced-motion: reduce) {
  .brand-logo, .brand-name, .tagline-slogan { animation: none !important; }
}
/* ===== end donnie-shell v2 ===== */
`;
cssFile.data = Buffer.from(css, 'utf-8');
cssFile.size = cssFile.data.length;
patched['renderer/welcome.css'] = true;
log('welcome.css patched: ' + cssFile.size);

// ── 补丁 2：client.js（style 注入 + HeroDonutMark + hero slot 替换） ────────
const jsFile = fileList.find(f => f.path === 'dsh/node_modules/@donnie/brand/client.js');
if (!jsFile) { log('ERROR: client.js not found'); process.exit(1); }
let js = readFileData(jsFile).toString('utf-8');

// 2a. 注入 keyframes 样式（hero 浮动动画）
js = mustReplace(js,
  "    const h = React.createElement;\n",
  `    const h = React.createElement;
    if (typeof document !== 'undefined' && !document.getElementById('donnie-anim-style')) {
      const st = document.createElement('style');
      st.id = 'donnie-anim-style';
      st.textContent = '.donnie-hero-mark { animation: donnieFloat 3s ease-in-out infinite; } @keyframes donnieFloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } } @media (prefers-reduced-motion: reduce) { .donnie-hero-mark { animation: none; } }';
      document.head.appendChild(st);
    }
`,
  'client.js style inject');

// 2b. HeroDonutMark 组件（hero 品牌位浮动动画）
js = mustReplace(js,
  '    function BrandName() {',
  `    function HeroDonutMark(props) {
      return h('span', { className: 'donnie-hero-mark', style: { display: 'inline-block' } }, h(DonutMark, props));
    }

    function BrandName() {`,
  'client.js HeroDonutMark');

// 2c. hero slot 改用 HeroDonutMark
js = mustReplace(js,
  "ctx.slots.register({ name: 'conversation.hero.brand.mark' }, DonutMark));",
  "ctx.slots.register({ name: 'conversation.hero.brand.mark' }, HeroDonutMark));",
  'client.js hero slot');

jsFile.data = Buffer.from(js, 'utf-8');
jsFile.size = jsFile.data.length;
patched['dsh/node_modules/@donnie/brand/client.js'] = true;
log('client.js patched: ' + jsFile.size);

// ── 补丁 3：lib/main.js 启动金丝雀（写文件，不用 console.error） ───────────
const mainFile = fileList.find(f => f.path === 'lib/main.js');
if (!mainFile) { log('ERROR: lib/main.js not found'); process.exit(1); }
let mainJs = readFileData(mainFile).toString('utf-8');

// 金丝雀依赖检查：main.js 顶部已 import appendFileSync（ESM import from node:fs）
if (!/import\s+fs,\s*\{\s*appendFileSync/.test(mainJs.substring(0, 500))) {
  log('ERROR: main.js top import appendFileSync not found'); process.exit(1);
}

// 3a. 单实例锁结果（成功 / 失败两条标记）
mainJs = mustReplace(mainJs,
  'function claimDesktopSingleInstance(application, focusOwner) {\n\tif (!application.requestSingleInstanceLock()) {\n\t\tapplication.quit();\n\t\treturn false;\n\t}\n\tapplication.on("second-instance", focusOwner);\n\treturn true;\n}',
  'function claimDesktopSingleInstance(application, focusOwner) {\n\tif (!application.requestSingleInstanceLock()) {\n\t\ttry { appendFileSync("' + canaryLog.replace(/\\/g, '\\\\') + '", "[" + new Date().toISOString() + "] single-instance FAILED (another instance running), pid=" + process.pid + "\\n"); } catch (e) {}\n\t\tapplication.quit();\n\t\treturn false;\n\t}\n\ttry { appendFileSync("' + canaryLog.replace(/\\/g, '\\\\') + '", "[" + new Date().toISOString() + "] single-instance OK, pid=" + process.pid + "\\n"); } catch (e) {}\n\tapplication.on("second-instance", focusOwner);\n\treturn true;\n}',
  'main.js claimDesktopSingleInstance');

// 3b. boot 进入（含 pid）
mainJs = mustReplace(mainJs,
  '})) app.whenReady().then(main).catch(async (error) => {',
  '})) (function() { try { appendFileSync("' + canaryLog.replace(/\\/g, '\\\\') + '", "[" + new Date().toISOString() + "] boot entered, pid=" + process.pid + "\\n"); } catch (e) {} })(), app.whenReady().then(main).catch(async (error) => {',
  'main.js boot entry');

// 3c. main() 进入
mainJs = mustReplace(mainJs,
  'async function main() {\n\tconst desktopSettings = await readDesktopSettings(app.getPath("userData"));',
  'async function main() {\n\ttry { appendFileSync("' + canaryLog.replace(/\\/g, '\\\\') + '", "[" + new Date().toISOString() + "] main() entered\\n"); } catch (e) {}\n\tconst desktopSettings = await readDesktopSettings(app.getPath("userData"));',
  'main.js main() entry');

// 3d. 欢迎窗口创建标记
if (mainJs.includes('async function openWelcomeWindow(locale, operations) {\n\tconst window = new BrowserWindow(welcomeWindowOptions(process.platform, locale));')) {
  mainJs = mainJs.replace(
    'async function openWelcomeWindow(locale, operations) {\n\tconst window = new BrowserWindow(welcomeWindowOptions(process.platform, locale));',
    'async function openWelcomeWindow(locale, operations) {\n\ttry { appendFileSync("' + canaryLog.replace(/\\/g, '\\\\') + '", "[" + new Date().toISOString() + "] welcome window created\\n"); } catch (e) {}\n\tconst window = new BrowserWindow(welcomeWindowOptions(process.platform, locale));');
  log('welcome-window canary injected');
} else {
  log('WARN: openWelcomeWindow anchor not found, welcome-window canary skipped (non-fatal)');
}

// 3e. needsWelcome 门控反转：false → true（欢迎窗由此才会被创建，之前恒 return false 是死代码根因）
// 锚点已从原版 asar 提取确认（offset 672755 处，tab 缩进）："\n*/\nfunction needsWelcome(_authentication) {\n\treturn false;\n}\n//#endregion"
mainJs = mustReplace(mainJs,
  'function needsWelcome(_authentication) {\n\treturn false;\n}',
  'function needsWelcome(_authentication) {\n\treturn true;\n}',
  'main.js needsWelcome gate');

mainFile.data = Buffer.from(mainJs, 'utf-8');
mainFile.size = mainFile.data.length;
patched['lib/main.js'] = true;
log('main.js patched: ' + mainFile.size);

// ── 新增 asar 文件条目：renderer/donnie-logo.png（真实 PNG，CSP img-src 'self' 可过） ──
const logoPath = process.env.DSH_LOGO || 'donnie-logo.png';
const logoData = fs.readFileSync(logoPath);
log('logo loaded: ' + logoData.length + ' bytes');
const rendererNode = header.files && header.files.renderer;
if (!rendererNode || !rendererNode.files) { log('ERROR: renderer dir not found in header'); process.exit(1); }
if (rendererNode.files['donnie-logo.png']) { log('ERROR: renderer/donnie-logo.png already exists in original header'); process.exit(1); }
const logoNode = { size: logoData.length };  // integrity 在下方统一重算
rendererNode.files['donnie-logo.png'] = logoNode;
const logoFile = { path: 'renderer/donnie-logo.png', offset: -1, size: logoData.length, node: logoNode, data: logoData };
// 注意：fileList 已按原 offset 排序，logo 无原 offset，追加在末尾（数据区按新 offset 顺序写入）
fileList.push(logoFile);
log('header entry added: renderer/donnie-logo.png');

// ── integrity 重算 ────────────────────────────────────────────────────────
const BLOCK = 4194304;
function integrityOf(data) {
  const hash = crypto.createHash('sha256').update(data).digest('hex');
  const blocks = [];
  for (let i = 0; i < data.length; i += BLOCK) {
    blocks.push(crypto.createHash('sha256').update(data.subarray(i, Math.min(i + BLOCK, data.length))).digest('hex'));
  }
  return { algorithm: 'SHA256', hash, blockSize: BLOCK, blocks };
}
const changed = [wjsFile, cssFile, jsFile, mainFile, logoFile];
for (const f of changed) {
  f.node.integrity = integrityOf(f.data);
  f.node.size = f.size;
  delete f.node.offset;
}
log('integrity recomputed for ' + changed.length + ' files');

// ── 重写数据区 + 修正后的头部 pickle 布局 ─────────────────────────────────
let cur = 0;
for (const f of fileList) {
  if (!f.data) f.data = readFileData(f);
  f.newOffset = cur;
  cur += f.data.length;
}
function rebuildHeader(obj) {
  for (const [, child] of Object.entries(obj.files || {})) {
    if (child.files) rebuildHeader(child);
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

// 标准 asar pickle 头部布局：
//   [0]=4, [4]=8+jsonPadded(headerSize), [8]=4+jsonPadded(picklePayloadSize), [12]=jsonLen
// JSON 从 offset 16 开始，尾部补零到 4 字节对齐；数据区起点 = 16 + jsonPadded
const headerBin = Buffer.alloc(16);
headerBin.writeUInt32LE(4, 0);
headerBin.writeUInt32LE(8 + newPadded, 4);        // headerSize
headerBin.writeUInt32LE(4 + newPadded, 8);        // picklePayloadSize
headerBin.writeUInt32LE(newJsonLen, 12);          // jsonLen（未 padding）
const newDS = 16 + newPadded;                     // = 8 + headerSize

const outFd = originalFs.openSync(outputPath, 'w');
originalFs.writeSync(outFd, headerBin);
originalFs.writeSync(outFd, newPaddedBuf);
for (const f of fileList) originalFs.writeSync(outFd, f.data);
originalFs.closeSync(outFd);
log('written: ' + outputPath);

// ── 自校验（按正确读取公式重新解析输出文件） ───────────────────────────────
const outBuf = originalFs.readFileSync(outputPath);
let ok = true;

// 1) 头部字段自洽
const o0 = outBuf.readUInt32LE(0);
const o4 = outBuf.readUInt32LE(4);
const o8 = outBuf.readUInt32LE(8);
const o12 = outBuf.readUInt32LE(12);
const oJsonPadded = o4 - 8;
log('header fields: u32@0=' + o0 + ' u32@4=' + o4 + ' u32@8=' + o8 + ' u32@12=' + o12);
const c0 = o0 === 4;
const c4 = o4 === 8 + oJsonPadded;
const c8 = o8 === 4 + oJsonPadded;
const c12 = o12 === newJsonLen;
const cPad = oJsonPadded === (newJsonLen + 3 & ~3);
log('check [0]=4: ' + c0 + ' | [4]=8+jsonPadded: ' + c4 + ' | [8]=4+jsonPadded: ' + c8 + ' | [12]=jsonLen: ' + c12 + ' | padding align: ' + cPad);
if (!c0 || !c4 || !c8 || !c12 || !cPad) ok = false;

// 2) 按正确读取公式（数据区起点 = 8 + u32@4）重新解析
const outHeaderStr = outBuf.slice(16, 16 + o12).toString('utf-8');
let outHeader = null;
try { outHeader = JSON.parse(outHeaderStr); } catch (e) {
  log('ERROR: JSON.parse of new header FAILED: ' + e.message);
  ok = false;
}
if (outHeader) {
  log('new header JSON.parse OK (len=' + o12 + ')');
  const outDS = 8 + o4;
  function findIn(obj, path) {
    const parts = path.split('/');
    let node = obj;
    for (const p of parts) { if (!node.files || !node.files[p]) return null; node = node.files[p]; }
    return node;
  }
  // 3) 被改文件内容 + integrity 校验
  const expects = { 'renderer/welcome.css': css, 'lib/welcome/welcome.js': wjs, 'dsh/node_modules/@donnie/brand/client.js': js, 'lib/main.js': mainJs };
  for (const p of Object.keys(expects)) {
    const node = findIn(outHeader, p);
    if (!node) { log('verify ' + p + ': NOT FOUND in header'); ok = false; continue; }
    const content = outBuf.slice(outDS + parseInt(node.offset), outDS + parseInt(node.offset) + node.size).toString('utf-8');
    const match = content === expects[p];
    const hashOk = crypto.createHash('sha256').update(content).digest('hex') === node.integrity.hash;
    log('verify ' + p + ': content=' + match + ' integrity=' + hashOk);
    if (!match || !hashOk) ok = false;
  }
  // 4) 新增 logo 条目：按 offset 读回与磁盘文件逐字节一致 + integrity 自洽
  const outLogoNode = findIn(outHeader, 'renderer/donnie-logo.png');
  if (!outLogoNode) { log('verify renderer/donnie-logo.png: NOT FOUND in new header'); ok = false; }
  else {
    const outLogo = outBuf.slice(outDS + parseInt(outLogoNode.offset), outDS + parseInt(outLogoNode.offset) + outLogoNode.size);
    const diskLogo = fs.readFileSync(logoPath);
    const logoBytes = outLogo.equals(diskLogo);
    const logoHash = crypto.createHash('sha256').update(outLogo).digest('hex') === outLogoNode.integrity.hash;
    log('verify renderer/donnie-logo.png (' + diskLogo.length + 'B, offset=' + outLogoNode.offset + '): bytes=' + logoBytes + ' integrity=' + logoHash);
    if (!logoBytes || !logoHash) ok = false;
  }
  // 5) needsWelcome 门控反转确认（本轮修复核心）
  const gateOk = mainJs.includes('function needsWelcome(_authentication) {\n\treturn true;\n}')
    && !mainJs.includes('function needsWelcome(_authentication) {\n\treturn false;\n}');
  log('verify needsWelcome gate now true: ' + gateOk);
  if (!gateOk) ok = false;
  // 6) 未改动文件与原版 sha256 对比（package.json + renderer/mandatory-update.js）
  const unpatched = fileList.filter(f => !patched[f.path] && f !== logoFile);
  const pkg = unpatched.find(f => f.path === 'package.json');
  const other = unpatched.find(f => f.path === 'renderer/mandatory-update.js');
  const sample = [pkg, other].filter(Boolean).slice(0, 2);
  for (const f of sample) {
    const node = findIn(outHeader, f.path);
    if (!node) { log('verify ' + f.path + ': NOT FOUND in new header'); ok = false; continue; }
    const newData = outBuf.slice(outDS + parseInt(node.offset), outDS + parseInt(node.offset) + node.size);
    const origData = readFileData(f);
    const same = newData.equals(origData) &&
      crypto.createHash('sha256').update(newData).digest('hex') === crypto.createHash('sha256').update(origData).digest('hex');
    log('verify unchanged ' + f.path + ' (' + f.size + 'B): sha256 identical=' + same);
    if (!same) ok = false;
  }
}

log('total size: ' + outBuf.length + ' (orig ' + buf.length + ')');
log(ok ? 'PATCH OK' : 'PATCH FAILED');
process.exit(ok ? 0 : 1);

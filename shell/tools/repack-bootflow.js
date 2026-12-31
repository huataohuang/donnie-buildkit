// donnie-shell: 开屏流程手术
// 流程：开机动画（甜甜圈 + Donnie，3s）→ 登录框淡入
// 1) renderer/welcome.css: 入口按钮延迟 3s 淡入
// 2) dsh/node_modules/@donnie/brand/client.js:
//    - AuthOverlay 登录墙延迟 3s 挂载 + opacity 淡入（登录框 = 邮箱/密码样式）
//    - hero 品牌位甜甜圈浮动动画（开屏期间的动画）
// 重算 integrity；镜像原 asar 头部布局写回。
const fs = require('fs');
const originalFs = require('original-fs');
const crypto = require('crypto');

const asarPath = process.env.DSH_ASAR_SRC || (process.env.LOCALAPPDATA + '\\Programs\\Donnie\\resources\\app.asar');
const outputPath = process.env.DSH_ASAR_OUT || 'app.asar.new';
const log = (m) => console.log(m);

const buf = originalFs.readFileSync(asarPath);
const jsonSizePadded = buf.readUInt32LE(4);
const headerStr = buf.slice(16, 16 + jsonSizePadded).toString('utf-8');
const header = JSON.parse(headerStr.substring(0, headerStr.lastIndexOf('}') + 1));
log('header ok, padded=' + jsonSizePadded);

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

const ORIG_DS = 16 + jsonSizePadded - 8;
function readFileData(f) {
  return buf.slice(ORIG_DS + f.offset, ORIG_DS + f.offset + f.size);
}

const patched = {};

// ── 补丁 0：welcome.js（吉祥物 PNG src → 内联 SVG 甜甜圈） ─────────────────
const DONUT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="96" height="96">
<rect x="2" y="2" width="60" height="60" rx="14" fill="#F2E8D9"/>
<path fill-rule="evenodd" fill="#6E4526" d="M32 10c12.15 0 22 9.85 22 22s-9.85 22-22 22-22-9.85-22-22 9.85-22 22-22zm0 14a8 8 0 100 16 8 8 0 000-16z"/>
<circle cx="20" cy="24" r="2" fill="#F09595"/><circle cx="44" cy="21" r="2" fill="#97C459"/>
<circle cx="47" cy="38" r="2" fill="#EF9F27"/><circle cx="18" cy="40" r="2" fill="#85B7EB"/>
<rect x="38" y="14" width="6" height="2.6" rx="1.3" transform="rotate(30 41 15.3)" fill="#F0997B"/>
<rect x="13" y="31" width="6" height="2.6" rx="1.3" transform="rotate(-40 16 32.3)" fill="#5DCAA5"/>
<rect x="41" y="47" width="6" height="2.6" rx="1.3" transform="rotate(20 44 48.3)" fill="#ED93B1"/>
<circle cx="28" cy="27" r="3.4" fill="#FFFFFF"/><circle cx="28.9" cy="27.6" r="1.7" fill="#3A2A1E"/>
<circle cx="37" cy="27" r="3.4" fill="#FFFFFF"/><circle cx="36.1" cy="27.6" r="1.7" fill="#3A2A1E"/>
<path d="M30 33.4q2.4 2.2 4.8 0" stroke="#3A2A1E" stroke-width="1.4" fill="none" stroke-linecap="round"/>
</svg>`;
const DATA_URI = 'data:image/svg+xml,' + encodeURIComponent(DONUT_SVG);

const wjsFile = fileList.find(f => f.path === 'lib/welcome/welcome.js');
if (!wjsFile) { log('ERROR: lib/welcome/welcome.js not found'); process.exit(1); }
let wjs = readFileData(wjsFile).toString('utf-8');
const WJS_OLD = 'src:"assets/donnie-welcome.png"';
if (wjs.includes(WJS_OLD)) {
  wjs = wjs.replace(WJS_OLD, 'src:"' + DATA_URI + '"');
}
// 2. tagline → 纯口号「甜一点，强很多！」（去掉官方 tagline/description 结构）
const TAGLINE_OLD = 'P.jsxs("div",{id:"tagline",className:"tagline",hidden:j!=="entry",children:[P.jsxs("h1",{id:"welcome-heading",children:[P.jsx("span",{children:x.welcomeTaglineBefore}),P.jsx("em",{children:x.welcomeTaglineBrand}),P.jsx("span",{children:x.welcomeTaglineAfter})]}),P.jsx("p",{id:"welcome-description",children:x.welcomeDescription})]})';
const TAGLINE_NEW = 'P.jsx("div",{id:"tagline",className:"tagline",children:P.jsx("span",{className:"tagline-slogan",children:"甜一点，强很多！"})})';
if (wjs.includes(TAGLINE_OLD)) {
  wjs = wjs.replace(TAGLINE_OLD, TAGLINE_NEW);
} else {
  log('ERROR: tagline JSX not found'); process.exit(1);
}
// 3. 3.2s 后自动离开欢迎页（skip → 主窗口 → 登录框原样出现）
wjs = wjs.replace(/\s*$/, '') + `\nsetTimeout(function(){try{window.dshWelcome&&window.dshWelcome.skip()}catch(e){}},3200);`;
wjsFile.data = Buffer.from(wjs, 'utf-8');
wjsFile.size = wjsFile.data.length;
patched['lib/welcome/welcome.js'] = true;
log('welcome.js patched: ' + wjsFile.size);

// ── 补丁 1：welcome.css（品牌块隐藏 + 入口按钮延迟 3s 淡入） ──────────────
const cssFile = fileList.find(f => f.path === 'renderer/welcome.css');
if (!cssFile) { log('ERROR: renderer/welcome.css not found'); process.exit(1); }
let css = readFileData(cssFile).toString('utf-8');
if (!css.includes('donnieFloat')) {
  css = css.replace(/\s*$/, '') + `
/* donnie-shell: 开屏品牌块 —— 吉祥物插画与营销文案删除，动画甜甜圈 + Donnie */
.brand-slogan, .tagline { display: none !important; }
.brand-logo { animation: donnieFloat 3s ease-in-out infinite; }
@keyframes donnieFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
@media (prefers-reduced-motion: reduce) { .brand-logo { animation: none; } }
`;
}
if (!css.includes('tagline-slogan')) {
  css = css.replace(/\s*$/, '') + `
/* donnie-shell: 欢迎页 = 纯动画（Donnie + 口号），无登录/API Key */
#entry-actions { display: none !important; }
.tagline { display: flex !important; }
.tagline-slogan { font-size: 18px; font-weight: 500; color: var(--dsw-alias-label-secondary); }
`;
}
cssFile.data = Buffer.from(css, 'utf-8');
cssFile.size = cssFile.data.length;
patched['renderer/welcome.css'] = true;
log('welcome.css patched: ' + cssFile.size);

// ── 补丁 2：client.js（登录墙 3s 延迟 + hero 动画） ────────────────────────
const jsFile = fileList.find(f => f.path === 'dsh/node_modules/@donnie/brand/client.js');
if (!jsFile) { log('ERROR: client.js not found'); process.exit(1); }
let js = readFileData(jsFile).toString('utf-8');

function mustReplace(s, oldStr, newStr, label) {
  if (!s.includes(oldStr)) { log('ERROR: anchor not found: ' + label); process.exit(1); }
  return s.replace(oldStr, newStr);
}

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
  'style inject');

// 2b. HeroDonutMark 组件（hero 品牌位浮动动画）
js = mustReplace(js,
  '    function BrandName() {',
  `    function HeroDonutMark(props) {
      return h('span', { className: 'donnie-hero-mark', style: { display: 'inline-block' } }, h(DonutMark, props));
    }

    function BrandName() {`,
  'HeroDonutMark');

// 2c. hero slot 改用 HeroDonutMark
js = mustReplace(js,
  "ctx.slots.register({ name: 'conversation.hero.brand.mark' }, DonutMark));",
  "ctx.slots.register({ name: 'conversation.hero.brand.mark' }, HeroDonutMark));",
  'hero slot');

jsFile.data = Buffer.from(js, 'utf-8');
jsFile.size = jsFile.data.length;
patched['dsh/node_modules/@donnie/brand/client.js'] = true;
log('client.js patched: ' + jsFile.size);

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
const changed = [cssFile, jsFile].concat(wjsFile.data ? [wjsFile] : []);
for (const f of changed) {
  f.node.integrity = integrityOf(f.data);
  f.node.size = f.size;
  delete f.node.offset;
}
log('integrity recomputed');

// ── 重写数据区 ────────────────────────────────────────────────────────────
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
const newPadded = (newJsonBuf.length + 3) & ~3;
const newPaddedBuf = Buffer.alloc(newPadded);
newJsonBuf.copy(newPaddedBuf);

const headerBin = Buffer.alloc(16);
headerBin.writeUInt32LE(4, 0);
headerBin.writeUInt32LE(newPadded, 4);
headerBin.writeUInt32LE(newPadded, 8);
headerBin.writeUInt32LE(newJsonBuf.length, 12);
const newDS = 16 + newPadded;

const outFd = originalFs.openSync(outputPath, 'w');
originalFs.writeSync(outFd, headerBin);
originalFs.writeSync(outFd, newPaddedBuf);
for (const f of fileList) originalFs.writeSync(outFd, f.data);
originalFs.closeSync(outFd);

// ── 自校验 ────────────────────────────────────────────────────────────────
const outBuf = originalFs.readFileSync(outputPath);
const outJson = outBuf.slice(16, 16 + newPadded).toString('utf-8');
const outHeader = JSON.parse(outJson.substring(0, outJson.lastIndexOf('}') + 1));
function findIn(obj, path) {
  const parts = path.split('/');
  let cur = obj;
  for (const p of parts) { if (!cur.files?.[p]) return null; cur = cur.files[p]; }
  return cur;
}
let ok = true;
for (const p of Object.keys(patched)) {
  const node = findIn(outHeader, p);
  const content = outBuf.slice(newDS + parseInt(node.offset), newDS + parseInt(node.offset) + node.size).toString('utf-8');
  const expect = (p === 'renderer/welcome.css') ? css : (p === 'lib/welcome/welcome.js') ? wjs : js;
  const match = content === expect;
  const hashOk = crypto.createHash('sha256').update(content).digest('hex') === node.integrity.hash;
  log(`verify ${p}: content=${match} integrity=${hashOk}`);
  if (!match || !hashOk) ok = false;
}
log('total size: ' + outBuf.length + ' (orig ' + buf.length + ')');
log(ok ? 'PATCH OK' : 'PATCH FAILED');
process.exit(ok ? 0 : 1);

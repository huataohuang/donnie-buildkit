// tests/precheck.test.mjs —— 预检探测器单测（对应设计 §14 套件 3）。
// mini-asar 注入/剔除依赖证据 → PASS/WARN/FAIL 判级；D14 区间边界；D15 头部破坏；
// 报告 JSON 可序列化、退出码正确。
// 说明：真实 kit 的 D15 minEntries=20000 对 mini-asar 过大，测试用临时 kit 副本
//（改 minEntries=4）——机制与真实预检完全一致，仅阈值适配合成数据。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildMiniAsar, openMiniAsar } from './fixtures/mini-asar.mjs';
import { makeTestKit } from './helpers/make-test-kit.mjs';
import { runPrecheck, compareVersions } from '../engine/precheck.mjs';

const tmpFiles = [];

/** 建临时 kit 副本：D15 minEntries 适配 mini-asar。 */
const testKitHandle = makeTestKit({
  dependencies: (doc) => {
    doc.dependencies.find((d) => d.id === 'asar:header-formula').probe.minEntries = 4;
  },
});
const testKit = testKitHandle.dir;

/** 构造带全部依赖证据的 mini-asar。 */
function makeEvidenceAsar({ omit = [] } = {}) {
  const packed = [];
  const has = (id) => !omit.includes(id);
  // D10 welcome.files
  if (has('entry:welcome.files')) {
    packed.push({ path: 'lib/main.js', data: 'function needsWelcome(_authentication) {\n\treturn false;\n}' });
    packed.push({ path: 'lib/welcome/welcome.js', data: 'placeholder' });
    packed.push({ path: 'renderer/welcome.css', data: 'body{}' });
    packed.push({ path: 'renderer/welcome.html', data: '<html></html>' });
  }
  // D01/D02 sidebar bundle
  if (has('slot:sidebar.footer.action')) {
    packed.push({ path: 'dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js',
      data: 'renderSlot("sidebar.footer.action", {wide} ) sidebar.brand.mark' });
  }
  // D03 shell.overlay
  if (has('slot:shell.overlay')) {
    packed.push({ path: 'dsh/node_modules/@deepseek-ai/dsh-client-ui-agent-team/lib/client.js',
      data: 'register("shell.overlay")' });
  }
  // D04 workspace shape
  if (has('svc:uiWorkspace.shape')) {
    packed.push({ path: 'dsh/node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js',
      data: 'workspaceId pinnedSessionIds displayTitle retainedBy' });
  }
  // D05 layout
  if (has('svc:layout.toggleSidebar') || has('plat:windows-titlebar-collapsed') || has('plat:SIDEBAR_AUTO_COLLAPSE')) {
    packed.push({ path: 'dsh/node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js',
      data: 'toggleSidebar SIDEBAR_AUTO_COLLAPSE const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : 56;' });
  }
  // D06/D07 web-frontend chunk
  if (has('api:react-dom.root') || has('api:react-dom.legacy')) {
    packed.push({ path: 'dsh/node_modules/@deepseek-ai/dsh-web-frontend/dist/assets/index-x.js',
      data: 'createRoot unmountComponentAtNode' });
  }
  // D09 brand entry
  if (has('entry:@donnie/brand/client.js')) {
    packed.push({ path: 'dsh/node_modules/@donnie/brand/client.js', data: 'client plugin (v0.13) createRoot unmountComponentAtNode donnie.hint.ctrlb' });
  }
  // D14 版本
  packed.push({ path: 'dsh/package.json', data: JSON.stringify({ name: 'dsh', version: '0.2.2-alpha.3' }) });
  return buildMiniAsar(packed, [{ path: 'some/unpacked/file.bin', size: 10 }]);
}

function writeAsar(buf) {
  const p = path.join(os.tmpdir(), 'kit-asar-' + Math.random().toString(36).slice(2) + '.asar');
  fs.writeFileSync(p, buf);
  tmpFiles.push(p);
  return p;
}

test.after(() => {
  for (const f of tmpFiles) fs.rmSync(f, { force: true });
  testKitHandle.cleanup();
});

test('证据齐全的 mini-asar：D01-D13 全 PASS/DECLARED，exit 0', () => {
  const p = writeAsar(makeEvidenceAsar());
  const { report, exitCode, hasFail, hasWarn } = runPrecheck(p, { kitDir: testKit, writeReport: false });
  assert.equal(exitCode, 0);
  assert.equal(hasFail, false);
  assert.equal(report.dshVersion, '0.2.2-alpha.3');
  const byId = Object.fromEntries(report.results.map((r) => [r.id, r.level]));
  assert.equal(byId['slot:sidebar.footer.action'], 'PASS');
  assert.equal(byId['slot:sidebar.brand.mark'], 'PASS');
  assert.equal(byId['slot:shell.overlay'], 'PASS');
  assert.equal(byId['svc:uiWorkspace.shape'], 'PASS');
  assert.equal(byId['svc:layout.toggleSidebar'], 'PASS');
  assert.equal(byId['api:react-dom.root'], 'PASS');
  assert.equal(byId['api:react-dom.legacy'], 'PASS');
  assert.equal(byId['entry:@donnie/brand/client.js'], 'PASS');
  assert.equal(byId['entry:welcome.files'], 'PASS');
  assert.equal(byId['anchor:needsWelcome'], 'PASS');
  assert.equal(byId['dsh:version-range'], 'PASS');
  assert.equal(byId['integrity:fuse'], 'DECLARED');
  // 锚点 dry-run：needsWelcome 应 A 级命中
  const dr = report.anchorDryRun.find((x) => x.patchId === 'needs-welcome-gate');
  assert.equal(dr.status, 'applied');
  assert.equal(dr.tier, 'exact');
});

test('剔除 D04 证据：svc:uiWorkspace.shape → WARN（warn-skip），关联补丁 skip-likely', () => {
  const p = writeAsar(makeEvidenceAsar({ omit: ['svc:uiWorkspace.shape'] }));
  const { report, exitCode, hasFail } = runPrecheck(p, { kitDir: testKit, writeReport: false });
  assert.equal(hasFail, false);
  assert.equal(exitCode, 0);
  const r = report.results.find((x) => x.id === 'svc:uiWorkspace.shape');
  assert.equal(r.level, 'WARN');
  assert.ok(r.missing.length > 0);
  assert.equal(report.patchPlan['brand-plugin-replace'].will, 'skip-likely');
});

test('剔除 D09（brand entry）：entry:@donnie/brand → FAIL（abort），brand 补丁 blocked', () => {
  const p = writeAsar(makeEvidenceAsar({ omit: ['entry:@donnie/brand/client.js'] }));
  const { report, hasFail } = runPrecheck(p, { kitDir: testKit, writeReport: false });
  assert.equal(hasFail, true);
  assert.equal(report.results.find((x) => x.id === 'entry:@donnie/brand/client.js').level, 'FAIL');
  assert.equal(report.patchPlan['brand-plugin-replace'].will, 'blocked');
});

test('剔除 D10（welcome.files）：FAIL 且 welcome 系补丁全部 blocked', () => {
  const p = writeAsar(makeEvidenceAsar({ omit: ['entry:welcome.files'] }));
  const { report, hasFail } = runPrecheck(p, { kitDir: testKit, writeReport: false });
  assert.equal(hasFail, true);
  for (const id of ['welcome-mascot-src', 'welcome-tagline', 'needs-welcome-gate', 'welcome-logo-entry']) {
    assert.equal(report.patchPlan[id].will, 'blocked', id);
  }
});

test('D14 版本区间外：FAIL；--force 降为 WARN', () => {
  const mutated = makeEvidenceAsar();
  const open = openMiniAsar(mutated);
  // 改版本号为未验证版本
  const json = JSON.parse(open.read('dsh/package.json').toString('utf-8'));
  json.version = '9.9.9-beta.1';
  // 直接重建 mini-asar（替换 dsh/package.json 条目）
  const buf2 = makeEvidenceAsar().toString('latin1').replace('0.2.2-alpha.3', '9.9.9-beta.1');
  const p1 = writeAsar(Buffer.from(buf2, 'latin1'));
  const r1 = runPrecheck(p1, { kitDir: testKit, writeReport: false });
  assert.equal(r1.hasFail, true);
  assert.equal(r1.report.results.find((x) => x.id === 'dsh:version-range').version, '9.9.9-beta.1');
  const p2 = writeAsar(Buffer.from(buf2, 'latin1'));
  const r2 = runPrecheck(p2, { kitDir: testKit, force: true, writeReport: false });
  assert.equal(r2.hasFail, false);
  assert.equal(r2.report.results.find((x) => x.id === 'dsh:version-range').level, 'WARN');
});

test('D14 版本识别双降级：无 dsh/package.json 且 main.js 无版本常量 → FAIL（版本未知）', () => {
  const buf = buildMiniAsar([
    { path: 'lib/main.js', data: 'console.log(1)' },
    { path: 'lib/welcome/welcome.js', data: 'x' },
    { path: 'renderer/welcome.css', data: 'x' },
    { path: 'renderer/welcome.html', data: 'x' },
  ]);
  const p = writeAsar(buf);
  const r = runPrecheck(p, { kitDir: testKit, writeReport: false });
  assert.equal(r.hasFail, true);
  const d14 = r.report.results.find((x) => x.id === 'dsh:version-range');
  assert.equal(d14.version, null);
  assert.equal(d14.level, 'FAIL');
});

test('D15 头部破坏（公式字段篡改）→ FAIL', () => {
  const buf = Buffer.from(makeEvidenceAsar());
  buf.writeUInt32LE(999999, 8); // 破坏 picklePayloadSize 自洽
  const p = writeAsar(buf);
  const r = runPrecheck(p, { kitDir: testKit, writeReport: false });
  assert.equal(r.hasFail, true);
  assert.equal(r.report.results.find((x) => x.id === 'asar:header-formula').level, 'FAIL');
});

test('报告 JSON 可序列化 + 报告文件落盘', () => {
  const p = writeAsar(makeEvidenceAsar());
  const { report, reportPath } = runPrecheck(p, { kitDir: testKit, writeReport: true });
  const json = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
  assert.equal(json.asar, p);
  assert.ok(Array.isArray(json.results));
  assert.ok(json.patchPlan);
});

test('compareVersions semver 比较（含预发布序）', () => {
  assert.ok(compareVersions('0.2.2-alpha.3', '0.2.2-alpha.2') > 0);
  assert.ok(compareVersions('0.2.2-alpha.3', '0.2.2') < 0);       // 预发布 < 正式
  assert.ok(compareVersions('0.2.2', '0.2.10') < 0);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.ok(compareVersions('0.3.0', '0.2.9') > 0);
});

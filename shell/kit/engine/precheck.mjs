// engine/precheck.mjs —— 预检探测器（D01-D16 逐条探测 + 锚点 dry-run → 四级报告）。
// CLI：node mod-kit/engine/precheck.mjs <app.asar路径> [--json] [--force]
// 退出码：0 = 全 PASS/WARN/DECLARED（可打补丁）；2 = 存在 FAIL（禁止打补丁，
//         仅 D14 版本区间 FAIL 可 --force 降级）；1 = 脚本自身错误。
// 级别语义：PASS（证据充分）/ WARN（缺失但可降级）/ FAIL（缺失且不可降级或区间外）/
//           DECLARED（纯运行时声明，无静态判据）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AsarImage, sha256 } from './asar-lib.mjs';
import { loadKit, anchorOf } from './kit.mjs';
import { dryRun } from './anchor-engine.mjs';

const KIT_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** 简单 semver 比较：主.次.修-预发布；预发布按 semver 规则小于正式版。 */
export function compareVersions(a, b) {
  const parse = (v) => {
    const [core, pre] = v.split('-');
    const nums = core.split('.').map(Number);
    return { nums, pre: pre ? pre.split('.') : [] };
  };
  const pa = parse(a), pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if ((pa.nums[i] || 0) !== (pb.nums[i] || 0)) return (pa.nums[i] || 0) - (pb.nums[i] || 0);
  }
  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1;
  if (pb.pre.length === 0) return -1;
  for (let i = 0; i < Math.max(pa.pre.length, pb.pre.length); i++) {
    const x = pa.pre[i], y = pb.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const nx = Number(x), ny = Number(y);
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) {
      if (nx !== ny) return nx - ny;
    } else if (!Number.isNaN(nx)) return -1;
    else if (!Number.isNaN(ny)) return 1;
    else if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

function contextAround(content, index, span = 80) {
  const start = Math.max(0, index - span / 2);
  return content.slice(start, start + span).replace(/\s+/g, ' ');
}

/** 缺失判级：由依赖声明的 onMissing 映射（abort/fail→FAIL，warn-skip→WARN，其余→DECLARED）。 */
function levelFromMissing(onMissing) {
  if (onMissing === 'abort' || onMissing === 'fail') return 'FAIL';
  if (onMissing === 'warn-skip') return 'WARN';
  return 'DECLARED';
}

/** content-regex 探测：target 为文件（单文件）或目录前缀（扫描其下全部 packed 条目）。 */
function probeContent(image, dep) {
  const { target, patterns, anyMatch } = dep.probe;
  const files = target.endsWith('/')
    ? [...image.entries.keys()].filter((p) => p.startsWith(target) && !image.entries.get(p).unpacked)
    : [target];
  const evidence = [];
  const missing = [];
  for (const pattern of patterns) {
    const re = new RegExp(pattern);
    let found = false;
    for (const f of files) {
      const e = image.entries.get(f);
      if (!e || e.unpacked) continue;
      if (e.size > 64 * 1024 * 1024) continue; // 超大条目跳过
      const content = image.readEntryText(f);
      const m = re.exec(content);
      if (m) {
        found = true;
        evidence.push({
          pattern, file: f, line: content.slice(0, m.index).split('\n').length,
          context: contextAround(content, m.index),
        });
        break;
      }
    }
    if (found && anyMatch) return { level: 'PASS', evidence, missing: [] };
    if (!found) missing.push(pattern);
  }
  if (missing.length === 0) return { level: 'PASS', evidence, missing: [] };
  return { level: levelFromMissing(dep.onMissing), evidence, missing };
}

function probeEntry(image, dep) {
  const paths = [dep.probe.path, ...(dep.probe.also || [])];
  const missing = paths.filter((p) => !image.entryExists(p));
  const evidence = paths.filter((p) => image.entryExists(p))
    .map((p) => ({ path: p, size: image.entries.get(p).size }));
  return missing.length === 0
    ? { level: 'PASS', evidence, missing: [] }
    : { level: levelFromMissing(dep.onMissing), evidence, missing };
}

function probeSelfCheck(kitDir, dep) {
  const checks = dep.probe.checks || [];
  const missing = [];
  const evidence = [];
  for (const c of checks) {
    // 两种形态：<rel> 存在 | <rel> 包含 <needle>
    let m = c.match(/^(.+?) 存在$/);
    if (m) {
      const full = path.join(kitDir, m[1]);
      if (fs.existsSync(full)) evidence.push({ check: c, sha256: shaOf(full) });
      else missing.push(c);
      continue;
    }
    m = c.match(/^(.+?) 包含 (.+)$/);
    if (m) {
      const full = path.join(kitDir, m[1]);
      if (!fs.existsSync(full)) { missing.push(c); continue; }
      if (fs.readFileSync(full, 'utf-8').includes(m[2])) evidence.push({ check: c });
      else missing.push(c);
      continue;
    }
    missing.push(c + ' (无法解析的 check 形态)');
  }
  return missing.length === 0
    ? { level: 'PASS', evidence, missing: [] }
    : { level: 'FAIL', evidence, missing };
}

function shaOf(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function probeVersion(image, kit, force) {
  const version = image.detectDshVersion();
  const allowed = kit.kit.verifiedDsh.map((v) => v.version);
  if (version === null) {
    return { level: 'FAIL', version, allowed, note: '版本识别失败（双降级均未命中）' };
  }
  if (allowed.includes(version)) {
    return { level: 'PASS', version, allowed };
  }
  return {
    level: force ? 'WARN' : 'FAIL',
    version, allowed,
    note: force ? '版本区间外（--force 已放行，风险自负）' : '版本区间外：未验证过的 DSH 版本，拒绝安装（--force 可越过此条）',
  };
}

/** 对全部补丁做只读锚点 dry-run（replace 走锚点引擎；append/整替/新增走签名/资产比对）。 */
function anchorDryRun(image, kit, kitDir) {
  const out = [];
  for (const patch of kit.patches) {
    if (patch.enabled === false) continue;
    if (patch.kind === 'replace') {
      const ao = anchorOf(kit, patch);
      if (!ao) continue;
      if (!image.entryExists(patch.target)) {
        out.push({ patchId: patch.id, status: 'miss', note: 'target entry missing: ' + patch.target });
        continue;
      }
      const content = image.readEntryText(patch.target);
      const g = { ...ao.group, idempotentWith: patch.idempotentWith };
      const r = dryRun(content, g, ao.hashProbe);
      out.push({ patchId: patch.id, ...r });
      continue;
    }
    if (patch.kind === 'append-block') {
      if (!image.entryExists(patch.target)) {
        out.push({ patchId: patch.id, status: 'miss', note: 'target entry missing' });
        continue;
      }
      const content = image.readEntryText(patch.target);
      const sigs = patch.idempotentWith || [];
      const idem = sigs.length > 0 && sigs.every((s) => content.includes(s));
      out.push({ patchId: patch.id, status: idem ? 'miss' : 'pending', idempotent: idem, tier: null });
      continue;
    }
    if (patch.kind === 'replace-file') {
      if (!image.entryExists(patch.target)) {
        out.push({ patchId: patch.id, status: 'miss', note: 'target entry missing' });
        continue;
      }
      const asset = path.join(kitDir, patch.source);
      const same = fs.existsSync(asset) &&
        image.readEntry(patch.target).equals(fs.readFileSync(asset));
      out.push({ patchId: patch.id, status: same ? 'miss' : 'pending', idempotent: same, tier: null });
      continue;
    }
    if (patch.kind === 'add-entry') {
      const asset = path.join(kitDir, patch.source);
      if (!image.entryExists(patch.target)) {
        out.push({ patchId: patch.id, status: 'pending', idempotent: false, tier: null, note: 'entry absent → will add' });
        continue;
      }
      const same = fs.existsSync(asset) &&
        sha256(image.readEntry(patch.target)) === shaOf(asset);
      out.push({ patchId: patch.id, status: same ? 'miss' : 'pending', idempotent: same, tier: null });
      continue;
    }
  }
  return out;
}

/** 预检主入口（apply.mjs 复用）。返回 {report, exitCode, hasFail, hasWarn}。 */
export function runPrecheck(asarPath, { kitDir = KIT_DIR, force = false, writeReport = true } = {}) {
  const kit = loadKit(kitDir);
  const image = AsarImage.open(asarPath);
  const report = {
    asar: asarPath,
    startedAt: new Date().toISOString(),
    dshVersion: null,
    results: [],
    patchPlan: {},
    anchorDryRun: [],
  };

  // D15 工具链自洽最先（失败即终止）
  const d15 = kit.dependencies.find((d) => d.id === 'asar:header-formula');
  const hdr = image.headerSelfCheck({ minEntries: d15?.probe?.minEntries ?? 0 });
  report.results.push({
    id: 'asar:header-formula', level: hdr.ok ? 'PASS' : 'FAIL', requires: [],
    evidence: hdr, note: hdr.ok ? '头部四字段自洽' : '非标准 asar：' + JSON.stringify(hdr.checks),
  });
  if (!hdr.ok) {
    report.finishedAt = new Date().toISOString();
    return finish(report, { hasFail: true, hasWarn: false }, writeReport, kitDir);
  }

  report.dshVersion = image.detectDshVersion();

  for (const dep of kit.dependencies) {
    const r = { id: dep.id, requires: dep.appliesTo || [], impact: dep.impact };
    try {
      switch (dep.probe.method) {
        case 'entry-exists': {
          const pr = probeEntry(image, dep);
          r.level = pr.level; r.evidence = pr.evidence; r.missing = pr.missing;
          break;
        }
        case 'content-regex': {
          const pr = probeContent(image, dep);
          r.level = pr.level; r.evidence = pr.evidence; r.missing = pr.missing;
          break;
        }
        case 'self-check': {
          const pr = probeSelfCheck(kitDir, dep);
          r.level = pr.level; r.evidence = pr.evidence; r.missing = pr.missing;
          break;
        }
        case 'version-range': {
          const pr = probeVersion(image, kit, force);
          r.level = pr.level; r.version = pr.version; r.allowed = pr.allowed; r.note = pr.note;
          break;
        }
        case 'header-self-check': {
          r.level = hdr.ok ? 'PASS' : 'FAIL'; r.evidence = hdr;
          break;
        }
        case 'declared': {
          r.level = 'DECLARED'; r.note = dep.probe.note || '运行时降级由 plugin 承担';
          break;
        }
        default:
          r.level = 'FAIL'; r.note = '未知探测方法: ' + dep.probe.method;
      }
    } catch (e) {
      r.level = 'FAIL'; r.note = '探测异常: ' + e.message;
    }
    report.results.push(r);
  }

  // 汇总：每条补丁的可行性 = 其 requires 中最差级别 + 自身锚点 dry-run
  report.anchorDryRun = anchorDryRun(image, kit, kitDir);
  const levelRank = { PASS: 0, DECLARED: 1, WARN: 2, FAIL: 3 };
  const levelOf = (id) => report.results.find((x) => x.id === id)?.level ?? 'PASS';
  for (const patch of kit.patches) {
    if (patch.enabled === false) { report.patchPlan[patch.id] = { will: 'disabled' }; continue; }
    let worst = 'PASS';
    for (const req of patch.requires) {
      const lv = levelOf(req);
      if (levelRank[lv] > levelRank[worst]) worst = lv;
    }
    const dr = report.anchorDryRun.find((x) => x.patchId === patch.id);
    let will;
    if (worst === 'FAIL') will = 'blocked';
    else if (worst === 'WARN') will = 'skip-likely';
    else if (dr && dr.status === 'applied') will = 'apply';
    else if (dr && dr.idempotent) will = 'idempotent-skip';
    else will = 'apply';
    report.patchPlan[patch.id] = { will, worstDep: worst, anchor: dr?.status ?? null, tier: dr?.tier ?? null };
  }

  report.finishedAt = new Date().toISOString();
  const hasFail = report.results.some((r) => r.level === 'FAIL');
  const hasWarn = report.results.some((r) => r.level === 'WARN');
  return finish(report, { hasFail, hasWarn }, writeReport, kitDir);
}

function finish(report, { hasFail, hasWarn }, writeReport, kitDir) {
  let reportPath = null;
  if (writeReport) {
    const dir = path.join(kitDir, 'reports');
    fs.mkdirSync(dir, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    reportPath = path.join(dir, 'precheck-' + ts + '.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8');
    report.reportPath = reportPath;
  }
  const exitCode = hasFail ? 2 : hasWarn ? 0 : 0; // §6：PASS/WARN 均可打补丁；FAIL=2
  return { report, exitCode, hasFail, hasWarn, reportPath };
}

/** 人类可读表格输出。 */
export function printHuman(report, log = console.log) {
  log('=== Donnie Mod-Kit 预检报告 ===');
  log('asar: ' + report.asar);
  log('dshVersion: ' + (report.dshVersion ?? '(未知)'));
  log('');
  log('ID'.padEnd(34) + '级别'.padEnd(9) + '证据 / 说明');
  for (const r of report.results) {
    const note = r.note || (r.missing && r.missing.length ? '缺失: ' + r.missing.join(', ') : '') ||
      (r.evidence && r.evidence[0] ? r.evidence[0].file + ':' + r.evidence[0].line : '');
    log(r.id.padEnd(34) + r.level.padEnd(9) + String(note).slice(0, 90));
  }
  log('');
  log('补丁计划：');
  for (const [id, plan] of Object.entries(report.patchPlan)) {
    log('  ' + id.padEnd(42) + plan.will + (plan.tier ? ' (tier:' + plan.tier + ')' : ''));
  }
  log('');
  log('锚点 dry-run：');
  for (const d of report.anchorDryRun) {
    log('  ' + d.patchId.padEnd(42) + d.status + (d.tier ? '/' + d.tier : '') +
      (d.idempotent ? ' [幂等已应用]' : ''));
  }
  if (report.reportPath) log('报告: ' + report.reportPath);
}

// ── CLI ─────────────────────────────────────────────────────────────────────
export function main(argv) {
  const args = argv.slice(2);
  const force = args.includes('--force');
  const asJson = args.includes('--json');
  const asarPath = args.find((a) => !a.startsWith('--'));
  if (!asarPath) {
    console.error('用法: node precheck.mjs <app.asar路径> [--json] [--force]');
    return 1;
  }
  if (!fs.existsSync(asarPath)) {
    console.error('ERROR: asar 不存在: ' + asarPath);
    return 1;
  }
  try {
    const { report, exitCode } = runPrecheck(asarPath, { force });
    if (asJson) console.log(JSON.stringify(report, null, 2));
    else printHuman(report);
    return exitCode;
  } catch (e) {
    console.error('ERROR: ' + (e && e.message || e));
    return 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith('precheck.mjs')) {
  process.exit(main(process.argv));
}

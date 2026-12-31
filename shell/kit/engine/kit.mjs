// engine/kit.mjs —— kit 数据装载与 schema 校验（零第三方依赖，manifest.test.mjs 复用）。
import fs from 'node:fs';
import path from 'node:path';

export class KitError extends Error {}

const KINDS = ['replace', 'replace-file', 'append-block', 'add-entry', 'reserved'];
const TIER_NAMES = ['exact', 'semantic', 'structural'];
const MISS_ACTIONS = ['stop', 'skip', 'abort']; // abort = stop 的别名（设计文档两种写法兼容）
const MISS_LEVELS = ['fail', 'warn'];
const DEP_METHODS = ['entry-exists', 'content-regex', 'self-check', 'version-range',
  'header-self-check', 'declared'];
const ON_MISSING = ['abort', 'warn-skip', 'runtime-degrade', 'fail', 'none'];

function assert(cond, msg) {
  if (!cond) throw new KitError(msg);
}

export function loadJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

/** 校验 patches.json + anchors/*.json + dependencies.json 的结构契约。 */
export function validateManifest(kitDir) {
  const errors = [];
  const kit = loadJson(path.join(kitDir, 'kit.json'));
  const depsDoc = loadJson(path.join(kitDir, 'manifest', 'dependencies.json'));
  const patchesDoc = loadJson(path.join(kitDir, 'manifest', 'patches.json'));

  assert(kit.kitVersion && /^\d+\.\d+\.\d+$/.test(kit.kitVersion), 'kit.json.kitVersion 非法');
  assert(Array.isArray(kit.verifiedDsh) && kit.verifiedDsh.length > 0, 'kit.json.verifiedDsh 不能为空');
  assert(Array.isArray(depsDoc.dependencies), 'dependencies.json 缺 dependencies 数组');
  assert(Array.isArray(patchesDoc.patches), 'patches.json 缺 patches 数组');

  const depIds = new Set();
  for (const d of depsDoc.dependencies) {
    try {
      assert(d.id && typeof d.id === 'string', '依赖缺 id');
      assert(!depIds.has(d.id), '依赖 id 重复: ' + d.id);
      depIds.add(d.id);
      assert(DEP_METHODS.includes(d.probe?.method), d.id + ' probe.method 非法: ' + d.probe?.method);
      assert(ON_MISSING.includes(d.onMissing), d.id + ' onMissing 非法: ' + d.onMissing);
      if (d.probe.method === 'content-regex') {
        assert(typeof d.probe.target === 'string' && d.probe.target, d.id + ' content-regex 缺 target');
        assert(Array.isArray(d.probe.patterns) && d.probe.patterns.length > 0, d.id + ' 缺 patterns');
        for (const p of d.probe.patterns) new RegExp(p); // 可解析性
      }
      if (d.probe.method === 'entry-exists') {
        assert(typeof d.probe.path === 'string', d.id + ' entry-exists 缺 path');
      }
    } catch (e) {
      errors.push('deps[' + d.id + ']: ' + e.message);
    }
  }

  // anchors/*.json：组 id 全局唯一，tier 名合法
  const anchorsDir = path.join(kitDir, 'manifest', 'anchors');
  const anchorGroups = new Map(); // "file#id" -> group
  const groupHashProbe = new Map(); // "file#id" -> hashProbe
  if (fs.existsSync(anchorsDir)) {
    for (const fn of fs.readdirSync(anchorsDir).filter((f) => f.endsWith('.json'))) {
      const doc = loadJson(path.join(anchorsDir, fn));
      for (const g of doc.anchors || []) {
        try {
          assert(g.id, fn + ' 锚点组缺 id');
          const key = fn + '#' + g.id;
          assert(!anchorGroups.has(key), '锚点组 id 重复: ' + key);
          anchorGroups.set(key, g);
          groupHashProbe.set(key, doc.hashProbe ?? null);
          for (const t of g.tiers || []) {
            assert(TIER_NAMES.includes(t.tier), g.id + ' tier 非法: ' + t.tier);
            assert(typeof t.find === 'string', g.id + ' tier 缺 find');
            if (t.tier !== 'exact') new RegExp(t.find); // 可解析性（{H} 占位注入后仍需合法，此处仅查基础语法）
          }
        } catch (e) {
          errors.push('anchors[' + fn + '#' + (g.id || '?') + ']: ' + e.message);
        }
      }
    }
  }

  const patchIds = new Set();
  for (const p of patchesDoc.patches) {
    try {
      assert(p.id && typeof p.id === 'string', '补丁缺 id');
      assert(!patchIds.has(p.id), '补丁 id 重复: ' + p.id);
      patchIds.add(p.id);
      assert(KINDS.includes(p.kind), p.id + ' kind 非法: ' + p.kind);
      assert(p.onMiss && MISS_ACTIONS.includes(p.onMiss.action), p.id + ' onMiss.action 非法');
      assert(p.onMiss && MISS_LEVELS.includes(p.onMiss.level), p.id + ' onMiss.level 非法');
      assert(Array.isArray(p.requires), p.id + ' 缺 requires 数组');
      for (const r of p.requires) {
        assert(depIds.has(r), p.id + ' requires 引用不存在的依赖: ' + r);
      }
      for (const v of p.verify || []) {
        assert(['contains', 'not-contains', 'not-regex', 'sha256', 'entry-sha256']
          .includes(v.type), p.id + ' verify.type 非法: ' + v.type);
        if (v.type === 'not-regex') new RegExp(v.value);
      }
      if (p.kind === 'replace') {
        assert(typeof p.anchorGroup === 'string', p.id + ' replace 缺 anchorGroup');
        // 兼容 "anchors/<file>#<id>" 与 "<file>#<id>" 两种写法
        const norm = p.anchorGroup.replace(/^anchors\//, '');
        assert(anchorGroups.has(norm), p.id + ' anchorGroup 不存在: ' + p.anchorGroup);
        p.anchorGroup = norm;
      }
      if (p.kind === 'replace-file' || p.kind === 'add-entry' || p.kind === 'append-block') {
        assert(typeof p.source === 'string', p.id + ' 缺 source');
      }
      if (p.kind === 'reserved') {
        assert(p.enabled === false, p.id + ' reserved 条目必须 enabled:false');
      }
      if (p.enabled !== false) {
        assert(typeof p.target === 'string', p.id + ' 缺 target');
      }
    } catch (e) {
      errors.push('patches[' + p.id + ']: ' + e.message);
    }
  }

  // kit.json.patches 索引与清单一致
  const manifestIds = patchesDoc.patches.map((p) => p.id).sort();
  const kitIds = [...kit.patches].sort();
  if (JSON.stringify(manifestIds) !== JSON.stringify(kitIds)) {
    errors.push('kit.json.patches 与 patches.json 不一致');
  }

  return {
    errors,
    kit,
    dependencies: depsDoc.dependencies,
    patches: patchesDoc.patches,
    anchorGroups,
    groupHashProbe,
  };
}

/** 装载 kit（校验失败抛 KitError）。 */
export function loadKit(kitDir) {
  const m = validateManifest(kitDir);
  if (m.errors.length > 0) {
    throw new KitError('manifest 校验失败:\n  ' + m.errors.join('\n  '));
  }
  m.kitDir = kitDir;
  return m;
}

/** 解析补丁引用的锚点组（含组级 hashProbe）。 */
export function anchorOf(kit, patch) {
  if (!patch.anchorGroup) return null;
  const g = kit.anchorGroups.get(patch.anchorGroup);
  if (!g) throw new KitError('anchorGroup 不存在: ' + patch.anchorGroup);
  return { group: g, hashProbe: kit.groupHashProbe.get(patch.anchorGroup) ?? null };
}

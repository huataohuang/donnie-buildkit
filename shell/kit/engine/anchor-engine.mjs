// engine/anchor-engine.mjs —— 三级锚点匹配 + 幂等判定 + 降级策略执行。
// 级别：A 精确字节 → B hash 感知语义正则 → C 结构语义正则。
// 命中纪律：每级恰好 1 命中；0 降下一级；≥2 拒绝（onMiss）。structural+loop 例外：
//   循环替换至不再命中，1..maxHits 视为命中，>maxHits 视为漂移拒绝。
// 幂等宽容：仅限「各级 0 命中 + idempotentWith 签名已存在」（签名 [] = 旧锚已消失即可）。

/** 将锚点文本中的 {H} 占位替换为捕获的 class-hash 前缀。 */
function interpolateHash(text, H) {
  return text.split('{H}').join(H);
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countOccurrences(src, find) {
  return find === '' ? 0 : src.split(find).length - 1;
}

/** 捕获 hash 前缀（hashProbe.pattern 第一捕获组，取首个命中）。 */
function captureHash(content, hashProbe) {
  if (!hashProbe || !hashProbe.pattern) return null;
  const m = content.match(new RegExp(hashProbe.pattern));
  if (!m) return null;
  return m[hashProbe.group ?? 1];
}

function tryExactTier(src, tier) {
  const hits = countOccurrences(src, tier.find);
  if (hits !== 1) return { hits, result: null };
  return { hits: 1, result: src.replace(tier.find, () => tier.replace) };
}

function tryRegexTier(src, tier, H) {
  let pattern = tier.find;
  let replacement = tier.replace ?? '';
  if (pattern.includes('{H}') || replacement.includes('{H}')) {
    if (H == null) return { hits: 0, result: null, reason: 'no-hash-captured' };
    pattern = interpolateHash(pattern, H);
    replacement = interpolateHash(replacement, H);
  }
  let re;
  try {
    re = new RegExp(pattern, 'g');
  } catch (e) {
    return { hits: 0, result: null, reason: 'bad-regex: ' + e.message };
  }
  const matches = src.match(re);
  const hits = matches ? matches.length : 0;
  if (hits === 0) return { hits: 0, result: null };
  // loop（C 级多段 CSS）：允许 1..maxHits 次循环替换
  const maxHits = tier.loop ? (tier.maxHits ?? 3) : 1;
  if (hits > maxHits) return { hits, result: null, reason: 'multi-hit (' + hits + ' > ' + maxHits + ')' };
  const result = src.replace(re, (...args) => {
    // 避免替换串中的 $ 语义；structural 层 $N 反向引用由调用方显式声明 useBackrefs
    if (tier.useBackrefs) return replacement.replace(/\$(\d)/g, (_, d) => args[Number(d)] ?? '');
    return replacement;
  });
  return { hits, result };
}

/**
 * 解析锚点组并返回判定结果。
 * @param {string} content 目标文件当前内容
 * @param {object} group 锚点组（anchors/*.json 的单个 anchor 元素）
 * @param {object} [groupHashProbe] 组级 hashProbe（anchors/*.json 组级字段）
 * @returns {{ status: 'applied'|'idempotent'|'miss'|'rejected', tier?: string,
 *            hits?: number, result?: string, evidence?: object }}
 */
export function resolveAnchor(content, group, groupHashProbe = null) {
  const hashProbe = group.hashProbe || groupHashProbe;
  const H = captureHash(content, hashProbe);
  const evidence = { hashCaptured: H, tiers: [] };
  for (const tier of group.tiers || []) {
    let r;
    if (tier.tier === 'exact') {
      r = tryExactTier(content, tier);
    } else if (tier.tier === 'semantic' || tier.tier === 'structural') {
      r = tryRegexTier(content, tier, H);
    } else {
      r = { hits: 0, result: null, reason: 'unknown-tier: ' + tier.tier };
    }
    evidence.tiers.push({ tier: tier.tier, hits: r.hits, reason: r.reason ?? null });
    if (r.hits === 1 || (tier.loop && r.hits >= 1 && !r.reason)) {
      return { status: 'applied', tier: tier.tier, hits: r.hits, result: r.result, evidence };
    }
    if (r.hits > 1) {
      return { status: 'rejected', tier: tier.tier, hits: r.hits, evidence, reason: r.reason };
    }
    // 0 命中 → 降下一级
  }
  return { status: 'miss', evidence };
}

/**
 * 幂等判定（各级 0 命中后调用）。
 * @param {string} content
 * @param {string[]|undefined} idempotentWith 签名数组；undefined = 不做幂等宽容；
 *   [] = 旧锚已消失即可跳过；非空 = 全部签名存在才跳过
 */
export function isIdempotent(content, idempotentWith) {
  if (idempotentWith === undefined || idempotentWith === null) return false;
  if (idempotentWith.length === 0) return true; // 旧锚消失即视为已应用
  return idempotentWith.every((sig) => content.includes(sig));
}

/** 锚点 dry-run（预检用，只读不替换）。 */
export function dryRun(content, group, groupHashProbe = null) {
  const r = resolveAnchor(content, group, groupHashProbe);
  const idem = isIdempotent(content, group.idempotentWith);
  return {
    anchorId: group.id,
    status: r.status,
    tier: r.tier ?? null,
    hits: r.hits ?? 0,
    idempotent: r.status === 'miss' && idem,
    evidence: r.evidence,
  };
}

export { interpolateHash, escapeRegExp };

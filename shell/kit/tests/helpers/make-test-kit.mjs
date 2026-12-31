// tests/helpers/make-test-kit.mjs —— 构造临时 kit 副本（测试专用）。
// 注意：本环境 fs.cpSync 递归复制 mod-kit 全目录会触发 0xC0000409 fail-fast，
// 故逐文件复制测试所需最小集（manifest 数据 + D08 self-check 资产）。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const KIT_DIR = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

const MIN_FILES = [
  'kit.json',
  'manifest/dependencies.json',
  'manifest/patches.json',
  'manifest/anchors/bootflow.json',
  'manifest/anchors/rail-layout.json',
  'manifest/anchors/sidebar-css.json',
  'manifest/anchors/icon-rounding.json',
  'manifest/anchors/hero-badge.json',
  'plugin/client.js',
  'assets/donnie-logo.png',
  'assets/blocks/welcome-apple.css',
  'assets/blocks/welcome-autoskip.js',
];

/**
 * 复制最小 kit 副本到临时目录。
 * @param {object} [mutate] { dependencies?: (doc)=>void, patches?: (doc)=>void, kit?: (doc)=>void }
 * @returns {{dir: string, cleanup: () => void}}
 */
export function makeTestKit(mutate = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-test-'));
  for (const rel of MIN_FILES) {
    const dst = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(KIT_DIR, rel), dst);
  }
  const patchJson = (rel, fn) => {
    const p = path.join(dir, rel);
    const doc = JSON.parse(fs.readFileSync(p, 'utf-8'));
    fn(doc);
    fs.writeFileSync(p, JSON.stringify(doc));
  };
  if (mutate.kit) patchJson('kit.json', mutate.kit);
  if (mutate.dependencies) patchJson('manifest/dependencies.json', mutate.dependencies);
  if (mutate.patches) patchJson('manifest/patches.json', mutate.patches);
  return {
    dir,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
    kitDir: KIT_DIR,
  };
}

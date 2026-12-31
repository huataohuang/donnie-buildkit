// tools/dump-entry.mjs —— 人工介入指引配套：解包 asar 单条目到 stdout/文件。
// 用法：node mod-kit/tools/dump-entry.mjs <asar> <entryPath> [--out <file>]
import fs from 'node:fs';
import { AsarImage } from '../engine/asar-lib.mjs';

const args = process.argv.slice(2);
const asar = args[0];
const entry = args[1];
const oi = args.indexOf('--out');
const out = oi >= 0 ? args[oi + 1] : null;
if (!asar || !entry) {
  console.error('用法: node dump-entry.mjs <asar> <entryPath> [--out <file>]');
  process.exit(1);
}
const image = AsarImage.open(asar);
if (!image.entryExists(entry)) {
  console.error('entry 不存在（或为 unpacked）: ' + entry);
  process.exit(1);
}
const data = image.readEntry(entry);
if (out) {
  fs.writeFileSync(out, data);
  console.log('written: ' + out + ' (' + data.length + 'B)');
} else {
  process.stdout.write(data);
}

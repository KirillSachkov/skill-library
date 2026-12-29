// The test files, and how they are divided for machines that run them side by side.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const FILES = fs.readdirSync(here).filter(f => f.endsWith('.test.mjs')).sort();

// All files in count parts, each file in one. The largest file goes first, into the part that has the least so far: a longer file
// takes longer, and nobody has to keep a list of times.
export function parts(count, files = FILES, size = f => fs.statSync(path.join(here, f)).size) {
  const all = Array.from({ length: count }, () => ({ size: 0, files: [] }));
  for (const f of [...files].sort((a, b) => size(b) - size(a) || (a < b ? -1 : 1))) {
    const least = all.reduce((x, y) => (y.size < x.size ? y : x));
    least.files.push(f);
    least.size += size(f);
  }
  return all.map(p => p.files);
}

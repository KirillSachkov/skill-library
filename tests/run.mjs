// Runs the test files and names them itself: Node 20 and the Windows shell do not expand patterns.
//   node tests/run.mjs [2/3]   the second part of three. Windows is slow, so GitHub runs its parts side by side.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { here, parts } from './parts.mjs';

const [, number, count] = (process.argv[2] ?? '1/1').match(/^([1-9]\d*)\/([1-9]\d*)$/) ?? [];
const files = count ? parts(Number(count))[number - 1] : null;
if (!files?.length) throw new Error(`No part ${process.argv[2]}`);
console.log(files.join(' '));
process.exit(spawnSync(process.execPath, ['--test', ...files.map(f => path.join(here, f))], { stdio: 'inherit' }).status ?? 1);

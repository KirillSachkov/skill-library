// The parts in which GitHub runs the tests: together they are all the tests, and the merge waits for every one of them.
import test from 'node:test';
import { assert, fs, PACKAGE, path, read } from './world.mjs';
import { FILES, parts } from './parts.mjs';

const { deepEqual, ok, match } = assert;
const workflow = read(path.join(PACKAGE, '.github/workflows/test.yml')).replaceAll('\r\n', '\n');

test('every test file is in one part, whatever the number of parts', () => {
  deepEqual(FILES, fs.readdirSync(path.join(PACKAGE, 'tests')).filter(f => f.endsWith('.test.mjs')).sort());
  for (const count of [1, 2, 3, 4]) {
    const all = parts(count);
    ok(all.every(p => p.length));
    deepEqual(all.flat().sort(), FILES);
  }
});

test('GitHub runs every part of every system, for both versions of Node', () => {
  const places = [...workflow.matchAll(/- \{ os: ([\w-]+), part: (\d+)\/(\d+) \}/g)].map(([, os, part, count]) => ({ os, part: Number(part), count: Number(count) }));
  deepEqual([...new Set(places.map(p => p.os))], ['ubuntu-latest', 'windows-latest']);
  for (const os of new Set(places.map(p => p.os))) {
    const mine = places.filter(p => p.os === os);
    deepEqual(mine.map(p => p.part), Array.from({ length: mine[0].count }, (_, i) => i + 1), os);
    ok(mine.every(p => p.count === mine[0].count), os);
  }
  match(workflow, /node: \[20, 24\]/);
  match(workflow, /node tests\/run\.mjs \$\{\{ matrix\.place\.part \}\}/);
});

test('one job answers for all the others, and only it is asked before a merge', () => {
  const jobs = Object.fromEntries(workflow.split(/^jobs:\n/m)[1].split(/^(?= {2}\w+:\n)/m).map(text => [text.match(/^ {2}(\w+):/)[1], text]));
  const needs = name => jobs[name].match(/^ {4}needs: \[?(.+?)\]?$/m)[1].split(', ');
  deepEqual(needs('all').sort(), Object.keys(jobs).filter(name => !['all', 'release'].includes(name)).sort());
  match(jobs.all, /^ {4}if: always\(\)$/m);
  deepEqual(needs('release'), ['all']);
  deepEqual(JSON.parse(read(path.join(PACKAGE, 'docs/agents/pipeline.json'))).checks, ['all']);
});

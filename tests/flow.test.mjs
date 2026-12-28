// How the skills of a pack make up the order of work: the description, the picture and the places that show it.
import test from 'node:test';
import { assert, exists, FLOW, flowText, fs, path, read, skill, team, world, write } from './world.mjs';
import { drawFlow, WIDTH } from '../src/flow-picture.mjs';

const { deepEqual, equal, match, ok } = assert;
const copy = change => {
  const flow = structuredClone(FLOW);
  change(flow);
  return flow;
};
const flowOf = w => JSON.parse(read(path.join(w.lib, 'packs/team/flow.json')));
const skillsOf = w => flowOf(w).steps.map(s => s.skills ?? null);
const seen = w => w.data(['pack', 'flow', 'team']);

test('pack flow tells the order in words of both languages', t => {
  const w = team(t);
  w.flow();
  const text = w.skl(['pack', 'flow', 'team']);
  match(text, /Full \(full\) – everything that is not small/);
  match(text, /5\. Read the code with fresh eyes – subagent\n   wiki, build\n   Back to step 3: a mistake is found\n   Only on the route: Full/);
  match(text, /6\. Wait for green checks – agent\n   Straight to step 9: only a text has changed\n   Back to step 3: a check is red/);
  match(text, /7\. .+\n   If the change reaches the program/);
  match(text, /Called when needed: test/);
  ok(!/fresh eyes/.test(w.skl(['pack', 'flow', 'team', '--route', 'small'])));
  match(w.skl(['pack', 'flow', 'team', '--route', 'fast'], 2), /No route fast\. There are: full, small/);
  w.lang = 'ru';
  match(w.skl(['pack', 'flow', 'team']), /5\. Прочитать код свежим взглядом – субагент[\s\S]*Назад к шагу 3: нашлась ошибка[\s\S]*Зовут по случаю: test/);
});

test('a pack without a description shows who calls whom and says that it is not an order', t => {
  const w = team(t);
  const text = w.skl(['pack', 'flow', 'team']);
  match(text, /These are links, not an order of work[\s\S]*build → test[\s\S]*On their own: wiki[\s\S]*packs\/team\/flow\.json/);
  const { order, links, loose } = seen(w);
  deepEqual([order, links, loose], [false, [['build', ['test']]], []]);
  const svg = path.join(w.root, 'links.svg');
  w.skl(['pack', 'flow', 'team', '--svg', svg]);
  match(read(svg), />These are links, not an order of work<[\s\S]*>calls<[\s\S]*data-skill="build"[\s\S]*data-skill="test"/);
});

test('--svg saves the picture and replaces only a picture', t => {
  const w = team(t);
  w.flow();
  const svg = path.join(w.root, 'team.svg');
  w.skl(['pack', 'flow', 'team', '--svg', svg]);
  const light = read(svg);
  match(light, /^<svg xmlns[^>]+viewBox="0 0 360 \d+"/);
  w.skl(['pack', 'flow', 'team', '--svg', svg, '--dark', '--route', 'small']);
  ok(read(svg) !== light);
  match(read(svg), /data-step="review" opacity="0\.35"/);
  const notes = path.join(w.root, 'notes.txt');
  write(notes, 'mine');
  match(w.skl(['pack', 'flow', 'team', '--svg', notes], 2), /is not a picture/);
  equal(read(notes), 'mine');
});

test('a mistake is named with the line and the step', t => {
  const w = team(t);
  const says = (flow, said) => {
    w.flow(flow);
    const text = w.skl(['pack', 'flow', 'team'], 1);
    match(text, said);
    return text;
  };
  // The first step stands on line 8.
  says(copy(f => f.steps[1].skills.push('deploy')), /flow\.json:9, step 2 “Write the task down”: the pack has no skill deploy/);
  says(copy(f => (f.steps[4].back.to = 'gate')), /flow\.json:12, step 5 .+: "back" leads to an earlier step/);
  says(copy(f => (f.steps[5].next.to = 'nowhere')), /flow\.json:13, step 6 .+: there is no step with "id" nowhere/);
  says(copy(f => (f.steps[2].routes = ['full'])), /flow\.json:13, step 6 .+: step 3 is not on the route small, and this step is/);
  says(copy(f => (f.steps[2].who = 'robot')), /flow\.json:10, step 3 .+: "who" says who does it: agent, subagent, person/);
  says(copy(f => (f.steps[2].routes = ['quick'])), /flow\.json:10, step 3 .+: there is no route with "id" quick/);
  says(copy(f => (f.steps[3].id = 'task')), /flow\.json:11, step 4 .+: "id" task is taken already/);
  says(copy(f => delete f.steps[3].name.ru), /flow\.json:11, step 4 .+: no text in "ru"/);
  says(copy(f => (f.steps[3].skils = [])), /flow\.json:11, step 4 .+: unknown field "skils"/);
  says(copy(f => (f.format = 2)), /flow\.json:2: written for a newer version/);
  says(copy(f => (f.steps = [])), /flow\.json:\d+: no steps/);
  says(flowText(FLOW).replace('"id":"look",', '"id":"look"'), /flow\.json:11: not JSON/);
  says('{\n"format": 1,\n"steps": [null, 5, {"id": 7, "name": "x", "skills": "wiki", "next": []}]\n}', /flow\.json:3, step 1: an object/);
  says('[]', /flow\.json:1: an object/);
  says('', /flow\.json:1: not JSON/);
  const both = says(copy(f => ((f.steps[1].skills = ['deploy']), (f.steps[2].who = 'robot'))), /step 2/);
  match(both, /step 3/);
});

test('the order follows the skills of the pack: a rename, a removal, a skill that leaves the pack', t => {
  const w = team(t);
  w.flow();
  const before = read(path.join(w.lib, 'packs/team/flow.json'));
  w.skl(['rename', 'wiki', 'notes']);
  equal(read(path.join(w.lib, 'packs/team/flow.json')), before);
  w.skl(['rename', 'wiki', 'notes', '--apply']);
  deepEqual(skillsOf(w), [null, ['notes'], ['build'], null, ['notes', 'build'], null, ['notes'], null, null, ['notes']]);
  // The rest of the text stays as the person wrote it.
  equal(read(path.join(w.lib, 'packs/team/flow.json')).replaceAll('notes', 'wiki').replaceAll('", "', '","'), before);
  equal(seen(w).problems.length, 0);
  w.skl(['pack', 'drop', 'team', 'build', '--apply']);
  deepEqual(skillsOf(w)[4], ['notes']);
  w.skl(['undo', '--apply']);
  deepEqual(skillsOf(w)[4], ['notes', 'build']);
  w.skl(['remove', 'notes', '--apply']);
  deepEqual(skillsOf(w).flat().filter(Boolean), ['build', 'build']);
  equal(seen(w).problems.length, 0);
  w.skl(['pack', 'rename', 'team', 'crew', '--apply']);
  ok(exists(path.join(w.lib, 'packs/crew/flow.json')) && !exists(path.join(w.lib, 'packs/team')));
});

test('a description with a mistake does not stop a change of the pack', t => {
  const w = team(t);
  for (const broken of ['{', '{ "format": 1, "steps": 5 }', '{ "format": 1, "steps": [null, 7, { "skills": "build" }] }']) {
    w.flow(broken);
    w.skl(['pack', 'drop', 'team', 'build', '--apply']);
    equal(read(path.join(w.lib, 'packs/team/flow.json')), broken);
    w.skl(['pack', 'add', 'team', 'build', '--apply']);
  }
});

test('one version of a skill leaves the pack, the other keeps its place in the order', t => {
  const w = team(t);
  skill(path.join(w.lib, 'skills/wiki@shop'), 'v2');
  w.settings.packs.team.skills = ['wiki', 'wiki@shop', 'build', 'test'];
  w.save();
  w.flow();
  w.skl(['pack', 'drop', 'team', 'wiki@shop', '--apply']);
  deepEqual(skillsOf(w)[1], ['wiki']);
});

test('a published pack shows the picture in both README, in both themes, and a new one after a save', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  w.flow();
  w.pub('--to', r.to, '--apply');
  const pictures = ['en-dark', 'en-light', 'ru-dark', 'ru-light'].map(n => `flow/${n}.svg`);
  deepEqual(r.list().filter(f => f.startsWith('flow')), ['flow.json', ...pictures]);
  match(r.read('README.md'), /<source media="\(prefers-color-scheme: dark\)" srcset="flow\/en-dark\.svg">\s+<img alt="The order of work: 1\. Agree[^"]+" src="flow\/en-light\.svg"/);
  match(r.read('README.ru.md'), /srcset="flow\/ru-dark\.svg"[\s\S]+Порядок работы[\s\S]+src="flow\/ru-light\.svg"/);
  match(r.read('flow/ru-light.svg'), /Записать задачу/);
  w.flow(copy(f => (f.steps[1].name = { en: 'Open an issue', ru: 'Завести задачу' })));
  match(w.skl(['save', '--apply']), /team/);
  match(r.read('flow/en-dark.svg'), /Open an issue/);
  match(r.read('README.md'), /2\. Open an issue/);
  // The order is gone, and so are its pictures.
  fs.rmSync(path.join(w.lib, 'packs/team/flow.json'));
  w.skl(['save', '--apply']);
  deepEqual(r.list().filter(f => f.startsWith('flow')), []);
  match(r.read('README.md'), /<!-- skl:flow -->\n<!-- \/skl:flow -->/);
});

test('a README without the mark is said, a pack without an order hears nothing of it', t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  const file = path.join(w.lib, 'packs/team/README.md');
  write(file, read(file).replace(/<!-- skl:flow -->\n<!-- \/skl:flow -->\n\n/, ''));
  ok(!/no marks for/.test(w.pub()));
  w.flow();
  match(w.pub(), /README\.md has no marks for: flow/);
});

test('a mistake in the order and a file in place of a picture stop the publication', t => {
  const w = team(t);
  const r = w.remote();
  w.flow(copy(f => f.steps[1].skills.push('deploy')));
  match(w.stop('--to', r.to), /packs\/team\/flow\.json:9, step 2 “Write the task down”: the pack has no skill deploy/);
  w.flow();
  write(path.join(w.lib, 'packs/team/flow/en-light.svg'), '<svg/>');
  match(w.stop('--to', r.to), /packs\/team\/flow\/en-light\.svg: the program writes this file itself/);
  ok(!exists(path.join(r.dir, 'refs/heads/main')));
});

test('what is private in the order is found once, in the file where a person corrects it', t => {
  const w = team(t);
  w.flow(copy(f => (f.steps[1].name.en = 'Look into /Users/ann/notes')));
  const { findings } = w.data(['pack', 'publish', 'team', '--to', w.remote().to], 1);
  deepEqual([...new Set(findings.map(f => f.at))], ['packs/team/flow.json']);
});

// --- The picture itself

// Every element with its place, as a browser would put it. The width of a letter is taken from a wide font.
const boxes = svg => [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="(\d+)"/g)].map(([, x, y, w, h, rx]) => ({ x: +x, y: +y, w: +w, h: +h, rx: +rx }));
test('no card leaves the picture or runs into the next one, also with the longest words', () => {
  const long = n => 'очень длинное слово '.repeat(20).slice(0, n).trim();
  const T = n => ({ en: 'W'.repeat(n), ru: long(n) });
  const names = ['a'.repeat(64), 'wiki', 'improve-codebase-architecture', 'b'.repeat(30)];
  const steps = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: T(60), who: ['agent', 'subagent', 'person'][i % 3], skills: names, if: T(140), routes: i % 2 ? ['r1'] : null, next: i < 9 ? { to: i + 3, when: T(140) } : null, back: i > 2 ? { to: i - 3, when: T(140) } : null }));
  const flow = { order: true, routes: [{ id: 'r1', name: T(60), about: T(140) }, { id: 'r2', name: T(60), about: null }], steps, loose: names, links: [], skills: names };
  for (const lang of ['en', 'ru']) {
    const svg = drawFlow(flow, { lang });
    const height = Number(svg.match(/viewBox="0 0 360 (\d+)"/)[1]);
    const all = boxes(svg);
    ok(all.every(b => b.x >= 0 && b.x + b.w <= WIDTH && b.y + b.h <= height), 'inside the picture');
    const cards = all.filter(b => b.rx === 10).sort((a, b) => a.y - b.y);
    equal(cards.length, 12);
    ok(cards.slice(1).every((b, i) => b.y >= cards[i].y + cards[i].h), 'cards stand apart');
    for (const chip of all.filter(b => b.rx === 6)) {
      const others = all.filter(b => b.rx === 6 && b !== chip);
      ok(others.every(o => o.x >= chip.x + chip.w || chip.x >= o.x + o.w || o.y >= chip.y + chip.h || chip.y >= o.y + o.h), 'skills stand apart');
    }
  }
});

test('words of a person cannot become a part of the drawing', () => {
  const T = text => ({ en: text, ru: text });
  const svg = drawFlow({ order: true, routes: [], loose: ['"><script>'], links: [], skills: [], steps: [{ id: 'a', name: T('<script>alert(1)</script>'), who: 'agent', skills: ['x" onload="y'], if: null, routes: null, next: null, back: null }] });
  ok(!/<script|" onload="/.test(svg));
});

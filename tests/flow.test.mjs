// How the skills of a pack make up the order of work: the description, the picture and the places that show it.
import test from 'node:test';
import { assert, exists, FLOW, flowText, fs, path, read, skill, team, world, write } from './world.mjs';

const { deepEqual, doesNotMatch, equal, match, ok } = assert;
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
  match(text, /These are links, not an order of work[\s\S]*build → test[\s\S]*On their own: wiki[\s\S]*packs[\\/]team[\\/]flow\.json/);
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
  for (const mine of ['mine', '<svg xmlns="http://www.w3.org/2000/svg"></svg>']) {
    write(notes, mine);
    match(w.skl(['pack', 'flow', 'team', '--svg', notes], 2), /is not a scheme drawn by this program/);
    equal(read(notes), mine);
  }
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
  says(`{"format":1,"steps":${'['.repeat(9000)}${']'.repeat(9000)}}`, /flow\.json:1: nested too deep/);
  says('{\n"format": 1,\n"steps": [{"skills": [{"toString": 1}], "back": {"to": {"toString": 1}}}]\n}', /flow\.json:3, step 1: the pack has no skill \{"toString":1\}/);
  says('[]', /flow\.json:1: an object/);
  says('', /flow\.json:1: not JSON/);
  // Node.js does not tell the place of these itself.
  const good = flowText(FLOW);
  says(good.replace('"skills":["wiki"]', '"skills":["wiki",]'), /flow\.json:9: not JSON/);
  says(good.replace('"who":"agent"', "\"who\":'agent'"), /flow\.json:9: not JSON/);
  says(good.replace('"who":"agent"', '"who":agent'), /flow\.json:9: not JSON/);
  says(`${good}}`, /flow\.json:20: not JSON/);
  match(w.skl(['pack', 'flow', 'team', '--route', 'full'], 1), /not JSON/);
  says(copy(f => (f.steps[2].skills = ['biuld'])), /no skill biuld\. No step names test/);
  says(copy(f => f.steps.push(...Array.from({ length: 9 }, (_, i) => ({ ...f.steps[0], id: `x${i}`, back: { to: f.steps[i].id, when: f.steps[0].name } })))), /lead to 10 different steps, more than 8/);
  const both = says(copy(f => ((f.steps[1].skills = ['deploy']), (f.steps[2].who = 'robot'))), /step 2/);
  match(both, /step 3/);
  // Nothing is drawn, and the lists of skills are edited all the same: the plan says so.
  match(w.skl(['remove', 'build']), /follows the change: packs\/team\/flow\.json/);
});

test('the order follows the skills of the pack: a rename, a removal, a skill that leaves the pack', t => {
  const w = team(t);
  w.flow();
  const before = read(path.join(w.lib, 'packs/team/flow.json'));
  match(w.skl(['rename', 'wiki', 'notes']), /packs\/team\/flow\.json: the order of work follows the change/);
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
  match(w.skl(['remove', 'notes']), /Leaves the packs: team\nThe order of work follows the change: packs\/team\/flow\.json/);
  w.skl(['remove', 'notes', '--apply']);
  deepEqual(skillsOf(w).flat().filter(Boolean), ['build', 'build']);
  equal(seen(w).problems.length, 0);
  // A skill that comes back takes its places again.
  w.skl(['restore', 'notes', '--apply']);
  deepEqual(skillsOf(w), [null, ['notes'], ['build'], null, ['notes', 'build'], null, ['notes'], null, null, ['notes']]);
  w.skl(['pack', 'rename', 'team', 'crew', '--apply']);
  ok(exists(path.join(w.lib, 'packs/crew/flow.json')) && !exists(path.join(w.lib, 'packs/team')));
});

test('skills of one step that were deleted come back in their order, whichever returns first', t => {
  const w = team(t);
  for (const name of ['lint', 'plan']) skill(path.join(w.lib, 'skills', name));
  w.settings.packs.team.skills = ['wiki', 'build', 'lint', 'plan', 'test'];
  w.save();
  const all = ['wiki', 'build', 'lint', 'plan'];
  w.flow(copy(f => (f.steps[1].skills = all)));
  const turn = (gone, back) => {
    for (const name of gone) w.skl(['remove', name, '--apply']);
    for (const name of back) w.skl(['restore', name, '--apply']);
    deepEqual(skillsOf(w)[1], all, `${gone} / ${back}`);
  };
  turn(['wiki', 'build'], ['wiki', 'build']);
  turn(['wiki', 'build'], ['build', 'wiki']);
  turn(['build', 'plan', 'wiki', 'lint'], ['lint', 'plan', 'wiki', 'build']);
  // A neighbour that has stayed away does not matter.
  for (const name of ['wiki', 'build', 'lint']) w.skl(['remove', name, '--apply']);
  for (const name of ['lint', 'wiki']) w.skl(['restore', name, '--apply']);
  deepEqual(skillsOf(w)[1], ['wiki', 'lint', 'plan']);
});

test('an order that is a link or belongs to a newer version stays as it is, and the plan says so', t => {
  const w = team(t);
  const file = path.join(w.lib, 'packs/team/flow.json');
  const same = why => {
    const before = read(file);
    for (const args of [['remove', 'wiki'], ['rename', 'wiki', 'notes'], ['pack', 'drop', 'team', 'wiki']]) {
      const plan = w.skl(args);
      match(plan, new RegExp(`packs/team/flow\\.json stays as it is: ${why}[^\\n]*names wiki, correct it yourself`), args.join(' '));
      doesNotMatch(plan, /follows the change/);
    }
    w.skl(['pack', 'drop', 'team', 'wiki', '--apply']);
    equal(read(file), before);
    w.skl(['undo', '--apply']);
  };
  w.flow({ ...FLOW, format: 2 });
  same('it is written for a newer version');
  const far = path.join(w.root, 'elsewhere.json');
  write(far, flowText(FLOW));
  fs.rmSync(file);
  try {
    fs.symlinkSync(far, file);
  } catch {
    return;
  }
  same('it is a link');
});

test('a description with a mistake does not stop a change of the pack', t => {
  const w = team(t);
  for (const broken of ['{', '{ "format": 1, "steps": 5 }', '{ "format": 1, "steps": [null, 7, { "skills": "build" }] }', '{ "steps.0.skills": 1, "steps": [{ "id": "a" }] }']) {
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
  ok(!/no marks for|not seen/.test(w.pub()));
  w.flow();
  match(w.pub(), /The scheme is not seen in README\.md/);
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

test('what a step says is searched as it is drawn, and a description that Git ignores is not drawn for others', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  const file = path.join(w.lib, 'packs/team/flow.json');
  w.flow(copy(f => (f.steps[1].name.en = 'Look into HOME/notes')));
  write(file, read(file).replace('HOME', '\\/Users\\/\\u0061nn'));
  const { findings } = w.data(['pack', 'publish', 'team', '--to', r.to], 1);
  deepEqual([...new Set(findings.map(f => `${f.at}:${f.line}`))], ['packs/team/flow.json:9']);
  // Any run of spaces is drawn as one, and it is searched so.
  for (const [gap, listed] of [['  ', ' '], ['\u00a0', ' '], ['\\u00a0', ' '], ['\\r\\n', ' '], [' ', '\u00a0'], ['\u00a0', '\u00a0']]) {
    w.settings.private = [`Acme${listed}Corp`];
    w.save();
    w.flow(copy(f => (f.steps[1].name.en = 'Call AcmeGAPCorp')));
    write(file, read(file).replace('GAP', gap));
    equal(w.data(['pack', 'publish', 'team', '--to', r.to], 1).findings.length, 1, JSON.stringify(gap));
  }
  // A link would be searched as a link and drawn as what it leads to.
  if (process.platform !== 'win32') {
    fs.renameSync(file, path.join(w.root, 'elsewhere.json'));
    fs.symlinkSync(path.join(w.root, 'elsewhere.json'), file);
    match(w.skl(['pack', 'flow', 'team'], 1), /this is a link/);
    ok(w.data(['pack', 'publish', 'team', '--to', r.to], 1).stops.some(x => x.code === 'flow'));
    fs.rmSync(file);
    w.flow(copy(f => (f.steps[1].name.en = 'Look into /Users/ann')));
  }
  write(path.join(w.lib, '.gitignore'), 'packs/team/flow.json\n');
  w.pub('--to', r.to, '--apply');
  deepEqual(r.list().filter(f => f.startsWith('flow')), []);
  ok(!/Users\/ann|<picture>/.test(r.read('README.md')));
});

test('a README without a place for the scheme is told by the order itself and by a save', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  const at = path.join(w.lib, 'packs/team/README.md');
  write(at, read(at).replace(/<!-- \/?skl:flow -->\n?/g, ''));
  w.skl(['save', '--apply']);
  w.flow();
  const said = /The scheme is not seen in README\.md\. Put these two lines where it belongs: <!-- skl:flow --> <!-- \/skl:flow -->/;
  match(w.skl(['pack', 'flow', 'team']), said);
  match(w.skl(['save', '--apply']), said);
  ok(!/<picture>/.test(r.read('README.md')) && /<picture>/.test(r.read('README.ru.md')));
});

// --- The picture itself

// Every element with its place, as a browser would put it. The width of a letter is taken from a wide font.
const boxes = svg => [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="(\d+)"/g)].map(([, x, y, w, h, rx]) => ({ x: +x, y: +y, w: +w, h: +h, rx: +rx }));
const draw = (w, lang = 'en') => {
  const at = path.join(w.root, `${lang}.svg`);
  w.lang = lang;
  w.skl(['pack', 'flow', 'team', '--svg', at]);
  return read(at);
};
test('no card leaves the picture or runs into the next one, also with the longest words', t => {
  const w = team(t);
  const T = n => ({ en: 'W'.repeat(n), ru: 'очень длинное слово '.repeat(20).slice(0, n).trim() });
  const names = ['a'.repeat(64), 'wiki', 'improve-codebase-architecture', 'b'.repeat(30)];
  for (const name of names) skill(path.join(w.lib, 'skills', name));
  w.settings.packs.team.skills = names;
  w.save();
  // Eight lines beside the cards are the most there can be.
  const to = [[4, 0], [5, 1], [6, 2], [7, 3]];
  const jump = (from, target) => to.filter(([a]) => a === from).map(() => ({ to: `s${target}`, when: T(140) }))[0];
  const steps = Array.from({ length: 12 }, (_, i) => ({
    id: `s${i}`, name: T(60), who: ['agent', 'subagent', 'person'][i % 3], skills: names, if: T(140),
    back: jump(i, i - 4), next: jump(i + 4, i + 4), ...(i > 8 && { routes: ['r1'] }),
  }));
  w.flow({ format: 1, routes: [{ id: 'r1', name: T(60), about: T(140) }, { id: 'r2', name: T(60) }], steps });
  for (const lang of ['en', 'ru']) {
    const svg = draw(w, lang);
    const [, width, height] = svg.match(/viewBox="0 0 (\d+) (\d+)"/).map(Number);
    const all = boxes(svg);
    equal(width, 360);
    ok(all.every(b => b.x >= 0 && b.w > 0 && b.x + b.w <= width && b.y + b.h <= height), 'inside the picture');
    const cards = all.filter(b => b.rx === 10).sort((a, b) => a.y - b.y);
    equal(cards.length, 12);
    ok(cards.slice(1).every((b, i) => b.y >= cards[i].y + cards[i].h), 'cards stand apart');
    for (const chip of all.filter(b => b.rx === 6)) {
      const others = all.filter(b => b.rx === 6 && b !== chip);
      ok(others.every(o => o.x >= chip.x + chip.w || chip.x >= o.x + o.w || o.y >= chip.y + chip.h || chip.y >= o.y + o.h), 'skills stand apart');
      ok(cards.some(b => chip.x >= b.x && chip.x + chip.w <= b.x + b.w && chip.y >= b.y && chip.y + chip.h <= b.y + b.h), 'a skill stays in its card');
    }
    // The whole name is there, in as many lines as it takes.
    ok([...svg.matchAll(/data-skill="improve-codebase-architecture">(.*?)<\/g>/g)].every(([, chip]) => chip.replace(/<[^>]+>/g, '') === 'improve-codebase-architecture'));
  }
});

test('a long name of a route without spaces is broken before the edge, also of the widest letters', t => {
  const w = team(t);
  // In the fonts of the window and of a browser these letters take a whole em, bold ones a little more.
  const [size, left, right] = [13, 14, 346];
  w.flow(copy(f => (f.routes[0].name = { en: 'W'.repeat(60), ru: 'Щ'.repeat(60) })));
  for (const [lang, c] of [['en', 'W'], ['ru', 'Щ']]) {
    const lines = [...draw(w, lang).matchAll(new RegExp(`<text x="${left}"[^>]*>(${c}+)`, 'g'))].map(m => m[1].length);
    equal(lines.reduce((a, b) => a + b), 60);
    ok(lines.every(n => left + n * size * 1.03 <= right), lines.join());
  }
});

test('words of a person cannot become a part of the drawing', t => {
  const w = team(t);
  w.flow(copy(f => (f.steps[1].name = { en: '<script>alert(1)</script>', ru: '" onload="y' })));
  ok(!/<script|" onload="/.test(draw(w) + draw(w, 'ru')));
  match(draw(w), /&#60;script&#62;/);
});

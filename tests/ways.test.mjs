// Every way out that stands beside a stop or a finding of a published pack leads out: the commands are taken from the text
// and run as they are, one after another. Only a placeholder gets what a person would put there.
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { assert, commit, exists, fs, MIT, path, repository, skill, team, write } from './world.mjs';

const { deepEqual, equal, match, ok } = assert;
const commandsIn = text => [...text.matchAll(/skl [a-z].*?(?=; |, |\. |\.?$)/gm)].map(m => m[0]);
const plan = (w, r, code) => w.data(['pack', 'publish', 'team', '--to', r.to], code);

// Another author on GitHub with one skill, and a license for everybody.
function author(w, name, skillName, body) {
  const at = repository(path.join(w.root, name.replace('/', '-')));
  skill(path.join(at, 'skills', skillName), body);
  write(path.join(at, 'LICENSE'), MIT);
  commit(at);
  w.github[name] = pathToFileURL(at).href;
}
const lockOf = (w, change) => {
  const lock = w.lock();
  change(lock);
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
};
const LONG = 'Read the whole file before a change.\nName the reason of every change.\nRun the checks and show what they say.';

const WAYS = {
  empty: {
    set: w => w.skl(['pack', 'drop', 'team', 'wiki', 'build', 'test', '--apply']),
    put: { '<skill>': 'wiki' },
    commands: ['skl pack add team wiki --apply'],
  },
  versions: {
    set(w) {
      skill(path.join(w.lib, 'skills/wiki@shop'), 'v2');
      w.made('wiki@shop');
      w.settings.packs.team.skills = ['wiki@shop', 'wiki', 'build', 'test'];
      w.save();
    },
    commands: ['skl pack drop team wiki --apply'],
    left: ['wiki@shop', 'build', 'test'],
  },
  'no-skill': {
    set(w) {
      w.settings.packs.team.skills.push('gone');
      w.save();
    },
    commands: ['skl pack drop team gone --apply'],
  },
  needs: {
    // The library has the needed skill as a version, so its plain name would not do.
    set(w) {
      fs.renameSync(path.join(w.lib, 'skills/test'), path.join(w.lib, 'skills/test@ann'));
      lockOf(w, lock => {
        lock.origins['test@ann'] = lock.origins.test;
        delete lock.origins.test;
      });
      skill(path.join(w.lib, 'skills/test'), 'my own');
      w.settings.needs = { build: ['test@ann'] };
      w.settings.packs.team.skills = ['wiki', 'build'];
      w.save();
    },
    commands: ['skl pack add team test@ann --apply'],
  },
  flow: {
    // The order names a skill that the pack has lost by hand.
    set(w) {
      w.flow();
      w.settings.packs.team.skills = ['wiki', 'test'];
      w.save();
    },
    commands: ['skl pack add team build --apply'],
  },
  held: {
    set: w => write(path.join(w.lib, '.gitignore'), 'skills/wiki/\n'),
    commands: ['skl pack drop team wiki --apply'],
  },
  'held, by the list': {
    set: w => lockOf(w, lock => (lock.hidden = { 'skills/wiki': ['SKILL.md'] })),
    commands: ['skl pack drop team wiki --apply'],
  },
  'closed-author': {
    set(w) {
      const at = `https://bob:Zx8vB2nM${'4kL6jH1g'}@github.com/ann/skills`;
      lockOf(w, lock => {
        lock.sources[at] = lock.sources[w.src];
        lock.origins.build.from = `${at}@build`;
      });
    },
    commands: ['skl pack drop team build --apply', 'skl get ann/skills@build', 'skl pack add team ann/skills@build --apply'],
  },
  'no-license': {
    set(w) {
      fs.rmSync(path.join(w.author, 'LICENSE'));
      const now = commit(w.author);
      lockOf(w, lock => (lock.origins.test.commit = now));
    },
    commands: ['skl pack drop team test --apply'],
    // build needs it, and that is another question.
    next: 'needs',
  },
  // --- Findings
  open: {
    set(w, r) {
      w.skl(['variant', 'wiki', 'public', '--apply']);
      w.pub('--to', r.to, '--apply');
      fs.rmSync(path.join(w.lib, 'skills/wiki@public'), { recursive: true });
    },
    commands: ['skl variant wiki public --apply'],
  },
  author: {
    set(w) {
      author(w, 'someone/skills', 'tdd', LONG);
      skill(path.join(w.shop, '.agents/skills/tdd'), LONG);
      write(path.join(w.shop, 'skills-lock.json'), JSON.stringify({ version: 1, skills: { tdd: { source: 'someone/skills' } } }));
      w.skl(['adopt', 'shop', 'tdd', '--apply']);
      w.skl(['pack', 'add', 'team', 'tdd', '--apply']);
    },
    commands: ['skl pack drop team tdd --apply', 'skl get someone/skills@tdd', 'skl pack add team someone/skills@tdd --apply'],
    left: ['wiki', 'build', 'test', 'tdd@someone'],
  },
  'author, a doubt': {
    set(w) {
      author(w, 'someone/skills', 'tdd', LONG);
      w.skl(['get', 'someone/skills@tdd']);
      w.skl(['add', 'hub', 'someone/skills@tdd', '--apply']);
      skill(path.join(w.lib, 'skills/checks'), `${LONG}\nAnd one line more.`);
      w.skl(['pack', 'add', 'team', 'checks', '--apply']);
    },
    commands: ['skl pack drop team checks --apply', 'skl get someone/skills@tdd', 'skl pack add team someone/skills@tdd --apply'],
    left: ['wiki', 'build', 'test', 'tdd'],
  },
  'author, by hand': {
    set(w) {
      author(w, 'someone/skills', 'tdd', LONG);
      skill(path.join(w.lib, 'skills/tdd'), LONG);
      w.skl(['pack', 'add', 'team', 'tdd', '--apply']);
    },
    put: { 'owner/repo@name': 'someone/skills@tdd' },
    commands: ['skl pack drop team tdd --apply', 'skl get someone/skills@tdd', 'skl pack add team someone/skills@tdd --apply'],
    left: ['wiki', 'build', 'test', 'tdd@someone'],
  },
  'author, a folder': {
    set(w) {
      const at = pathToFileURL(w.author).href;
      lockOf(w, lock => {
        lock.sources[at] = lock.sources[w.src];
        lock.origins.build.from = `${at}@build`;
      });
    },
    put: { 'owner/repo@name': 'ann/skills@build' },
    commands: ['skl pack drop team build --apply', 'skl get ann/skills@build', 'skl pack add team ann/skills@build --apply'],
  },
};

for (const [name, { set, put = {}, commands, left, next }] of Object.entries(WAYS))
  test(`the way out of “${name}” leads out`, t => {
    const w = team(t);
    const r = w.remote();
    const code = name.split(',')[0];
    set(w, r);
    const about = answer => [...answer.stops.map(s => [s.code, `${s.text}\n${s.fix ?? ''}`]), ...answer.findings.map(f => [f.rule, f.text])];
    const found = about(plan(w, r, 1)).find(([c]) => c === code);
    ok(found, `${code} is not found`);
    const said = commandsIn(found[1]).map(c => Object.entries(put).reduce((text, [from, to]) => text.replaceAll(from, to), c));
    deepEqual(said, commands);
    for (const command of said) w.skl(command.split(' ').slice(1));
    const after = about(plan(w, r, next ? 1 : 0)).map(([c]) => c);
    deepEqual(after, next ? [next] : []);
    if (left) deepEqual(w.json().packs.team.skills, left);
  });

test('the way out of a pack without a license leads out', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  fs.rmSync(path.join(w.lib, 'packs/team/LICENSE'));
  // Only "save" meets it: the publication itself writes the license.
  const { stops } = w.data(['save'], 1).packs[0].job;
  deepEqual(stops.map(s => [s.code, s.fix]), [['license', 'skl pack publish team --license MIT --apply']]);
  w.skl(stops[0].fix.split(' ').slice(1));
  ok(exists(path.join(w.lib, 'packs/team/LICENSE')));
  equal(w.data(['status']).published[0].behind, false);
});

test('a finding of any rule is let out by the command the plan names', t => {
  const w = team(t);
  const r = w.remote();
  w.wiki('write to alice@corp.io');
  match(w.stop('--to', r.to), /let it out as it is: the same command with --accept/);
  w.pub('--to', r.to, '--accept', '--apply');
  match(r.read('skills/wiki/SKILL.md'), /alice/);
});

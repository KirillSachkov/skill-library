import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const source = fileURLToPath(new URL('../skills/', import.meta.url));
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const skill = (dir, name) => path.join(dir, '.agents', 'skills', name, 'SKILL.md');
const fixture = (name, body) => `---\nname: ${name}\ndescription: Example\n---\n${body}\n`;

function device(t, copy = source) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'skill-test-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const lib = path.join(root, 'Мой дом', 'skills'), app = path.join(root, 'My app');
  fs.cpSync(copy, lib, { recursive: true });
  const config = path.join(lib, 'skills.json');
  function run(cmd, args, expected = 0, cwd = root, extra = {}) {
    const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env,
      SKILLS_USER_DIR: root, SKILLS_LANG: 'en', HOME: root, USERPROFILE: root, TMPDIR: root, TEMP: root, TMP: root, ...extra } });
    assert.equal(r.status, expected, [r.error, r.stdout, r.stderr].join('\n'));
    return r.stdout + (expected ? r.stderr : '');
  }
  const git = (...args) => run('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args]);
  const cli = (args, code, env) => run(process.execPath, [path.join(lib, 'skills.mjs'), ...args], code, app, env);
  git('init', '-q', app);
  return { root, lib, app, config, git, cli };
}

test('one manager, no selected content, preview, install, repeat, remove', t => {
  const { root, config, lib, cli } = device(t);
  const initial = json(config);
  assert.deepEqual(initial.global, []);
  assert.deepEqual(initial.packs, {});
  assert.deepEqual(fs.readdirSync(path.join(lib, 'own')), ['skill-library']);
  const add = ['add', 'global', 'own/skill-library'];
  cli(add);
  assert.deepEqual(json(config), initial);
  assert.ok(!fs.existsSync(skill(root, 'skill-library')));
  cli([...add, '--apply']);
  const manager = path.join(lib, 'own', 'skill-library', 'SKILL.md');
  for (const dir of ['.agents', '.claude'])
    assert.equal(fs.realpathSync(path.join(root, dir, 'skills', 'skill-library', 'SKILL.md')), fs.realpathSync(manager));
  cli(['status', '--check']);
  assert.match(cli(['sync']), /Nothing to change/);
  const map = path.join(root, 'map.html');
  cli(['map', map, '--fast']);
  assert.match(fs.readFileSync(map, 'utf8'), /skill-library/);
  cli(['drop', 'global', 'skill-library', '--apply']);
  assert.ok(!fs.existsSync(skill(root, 'skill-library')));
  assert.ok(fs.existsSync(manager));
});

test('custom pack, dependencies, directory alias, second device and local edits', t => {
  const a = device(t);
  for (const n of ['one', 'two']) put(path.join(a.lib, 'own', n, 'SKILL.md'), fixture(n, 'v1'));
  put(a.config, JSON.stringify({ ...json(a.config), agents: ['codex'],
    packs: { custom: { skills: ['own/one'] } }, needs: { 'own/one': ['own/two'] } }));
  const alias = path.join(a.root, 'Alias');
  fs.symlinkSync(a.app, alias, 'junction');
  a.cli(['add', alias, 'custom', '--apply']);
  assert.deepEqual(json(a.config).projects['../My app'], ['custom']);
  assert.ok(!fs.existsSync(path.join(a.app, '.claude')));
  const b = device(t, a.lib);
  b.cli(['sync', '--apply']);
  b.cli(['status', '--check']);
  assert.ok(fs.existsSync(skill(b.app, 'two')));
  put(skill(b.app, 'one'), 'local');
  b.cli(['sync', '--apply'], 1);
  assert.equal(fs.readFileSync(skill(b.app, 'one'), 'utf8'), 'local');
  assert.match(fs.readFileSync(skill(a.app, 'one'), 'utf8'), /v1/);
});

test('local Git author, pinned update, license, rollback', t => {
  const { root, app, git, cli } = device(t);
  const repo = path.join(root, 'author');
  git('init', '-q', repo);
  const source = pathToFileURL(repo).href;
  const publish = body => {
    put(path.join(repo, 'dev', 'sample', 'SKILL.md'), fixture('sample', body));
    git('-C', repo, 'add', '.');
    git('-C', repo, 'commit', '-qm', body);
  };
  put(path.join(repo, 'LICENSE'), 'Sample license');
  publish('first');
  cli(['get', source + '@sample']);
  cli(['add', app, source + '@sample', '--apply']);
  const read = () => fs.readFileSync(skill(app, 'sample'), 'utf8');
  assert.ok(fs.existsSync(path.join(path.dirname(skill(app, 'sample')), 'LICENSE')));
  publish('second');
  cli(['update']);
  cli(['update', '--apply']);
  assert.match(read(), /first/);
  cli(['sync', '--apply']);
  assert.match(read(), /second/);
  cli(['update', source, '--back']);
  cli(['update', '--apply']);
  cli(['sync', '--apply']);
  assert.match(read(), /first/);
});

test('detect a client on PATH, distinguish missing clients', t => {
  const { root, cli, config } = device(t);
  put(config, JSON.stringify({ ...json(config), agents: ['codex'] }));
  cli(['add', 'global', 'own/skill-library', '--apply']);
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  cli(['agents', 'global'], 1, { PATH: bin });
  const windows = process.platform === 'win32';
  const exe = path.join(bin, windows ? 'codex.cmd' : 'codex');
  const data = JSON.stringify(['<skills_instructions>\n- skill-library: manager\n</skills_instructions>']);
  put(path.join(bin, 'response'), data);
  put(exe, windows ? '@type "%~dp0response"\r\n' : '#!/bin/sh\n/bin/cat "' + bin + '/response"\n');
  fs.chmodSync(exe, 0o755);
  assert.match(cli(['agents', 'global'], 0, { PATH: bin }), /sees 1/);
});

test('foreign skill and unrelated project files survive a name conflict', t => {
  const { root, cli } = device(t);
  const local = skill(root, 'skill-library');
  put(local, 'user copy');
  cli(['add', 'global', 'own/skill-library'], 1);
  assert.equal(fs.readFileSync(local, 'utf8'), 'user copy');
});

test('project-only installation, transfer to global scope, remove duplicates', t => {
  const { root, app, lib, cli } = device(t);
  const name = 'example';
  put(path.join(lib, 'own', name, 'SKILL.md'), fixture(name, 'local'));
  const local = skill(app, name);
  cli(['add', app, 'own/example', '--apply']);
  assert.ok(fs.existsSync(local));
  assert.ok(!fs.existsSync(skill(root, name)));
  cli(['add', 'global', 'own/example', '--apply']);
  assert.ok(fs.existsSync(skill(root, name)));
  assert.ok(!fs.existsSync(local));
  cli(['drop', 'global', name, '--apply']);
  assert.ok(fs.existsSync(local));
  cli(['status', '--check']);
});

test('ambiguous short names stop before writing, full paths target a single project', t => {
  const { root, app, lib, git, cli, config } = device(t);
  const second = path.join(root, 'other', 'My app');
  git('init', '-q', second);
  put(path.join(lib, 'own', 'demo', 'SKILL.md'), fixture('demo', 'test'));
  for (const dir of [app, second]) cli(['add', dir, 'own/demo', '--apply']);
  const before = json(config);
  cli(['drop', 'My app', 'demo', '--apply'], 2);
  assert.deepEqual(json(config), before);
  cli(['sync', 'My app', '--apply'], 2);
  cli(['drop', second, 'demo', '--apply']);
  assert.ok(fs.existsSync(skill(app, 'demo')));
  assert.ok(!fs.existsSync(skill(second, 'demo')));
});

test('preserve unrelated staging directory and project-only procedures', t => {
  const { app, lib, cli } = device(t);
  const note = path.join(app, '.agents', 'skills', '.demo.new', 'draft.txt');
  put(note, 'keep');
  put(skill(app, 'private'), fixture('private', 'project only'));
  put(path.join(lib, 'own', 'demo', 'SKILL.md'), fixture('demo', 'test'));
  cli(['add', app, 'own/demo', '--apply']);
  cli(['drop', app, 'demo', '--apply']);
  assert.equal(fs.readFileSync(note, 'utf8'), 'keep');
  assert.match(fs.readFileSync(skill(app, 'private'), 'utf8'), /project only/);
});

test('messages and the map follow the chosen language', t => {
  const { root, cli, config } = device(t);
  assert.match(cli(['status'], 0, { SKILLS_LANG: 'ru' }), /Всё совпадает/);
  assert.doesNotMatch(cli(['status']) + cli(['help']), /[а-я]/i);
  put(config, JSON.stringify({ ...json(config), lang: 'ru' }));
  assert.match(cli(['status'], 0, { SKILLS_LANG: '' }), /Всё совпадает/);
  const map = path.join(root, 'map.html');
  cli(['map', map, '--fast'], 0, { SKILLS_LANG: '' });
  assert.match(fs.readFileSync(map, 'utf8'), /"lang":"ru"/);
  put(config, JSON.stringify({ ...json(config), lang: 'de' }));
  assert.match(cli(['status'], 2), /lang is "en" or "ru"/);
});

test('both languages of the guides say the same', () => {
  const root = path.join(source, '..');
  const shape = file => {
    const text = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
    const code = [...text.matchAll(/```(?:bash|sh|json)\n([\s\S]*?)```/g)].map(m => m[1].replace(/\s+# .*$/gm, '').replace(/<[^>]+>|\[(?!-)[^\]]+\]|\S+\/\S+@\S+/g, '_'));
    const links = [...text.matchAll(/\]\(([^)#]+)\)/g)].map(m => m[1].replace('.ru.md', '.md')).slice(1);
    for (const link of [...text.matchAll(/\]\(([^):#]+)(?:#[^)]*)?\)/g)].map(m => m[1])) assert.ok(fs.existsSync(path.join(path.dirname(file), link)), `${file}: ${link}`);
    return { code, links, headings: [...text.matchAll(/^(#+) /gm)].map(m => m[1]), items: text.match(/^(?:- |\d\. |\| )/gm)?.length };
  };
  for (const name of ['README', 'INSTALL', 'skills/README'])
    assert.deepEqual(shape(path.join(root, `${name}.ru.md`)), shape(path.join(root, `${name}.md`)), name);
});

test('clients with a shared folder, with their own folder and unknown ones', t => {
  const { root, app, lib, cli, config } = device(t);
  const setup = extra => put(config, JSON.stringify({ ...json(config), ...extra }));
  put(path.join(lib, 'own', 'demo', 'SKILL.md'), fixture('demo', 'test'));
  setup({ agents: ['cursor', 'trae', 'antigravity'], folders: { trae: '.trae/skills', antigravity: { global: '.gemini/config/skills' } } });
  cli(['add', app, 'own/demo', '--apply']);
  cli(['add', 'global', 'own/skill-library', '--apply']);
  const at = (...parts) => fs.existsSync(path.join(...parts, 'SKILL.md'));
  assert.ok(at(app, '.trae/skills/demo') && at(root, '.trae/skills/skill-library') && at(root, '.gemini/config/skills/skill-library'));
  assert.ok(!fs.existsSync(path.join(app, '.gemini')) && !fs.existsSync(path.join(app, '.claude')));
  cli(['status', '--check']);
  assert.match(cli(['agents']), /Cursor +sees 2 \(by folders, not asked\)/);
  fs.rmSync(path.join(app, '.trae', 'skills', 'demo'), { recursive: true });
  assert.match(cli(['agents', app], 1), /trae .*DOES NOT SEE: demo/);
  cli(['sync', '--apply']);
  cli(['drop', app, 'demo', '--apply']);
  assert.ok(!fs.existsSync(path.join(app, '.trae', 'skills', 'demo')) && !at(app, '.agents/skills/demo'));
  setup({ folders: { trae: '../outside', antigravity: '.x' } });
  assert.match(cli(['status'], 2), /must stay inside/);
  setup({ folders: {} });
  assert.match(cli(['status'], 2), /unknown agent trae/);
});

test('a skill that strict clients would skip is reported before and after installing', t => {
  const { app, lib, cli } = device(t);
  put(path.join(lib, 'own', 'demo', 'SKILL.md'), '---\nname: other\n---\nbody\n');
  assert.match(cli(['add', app, 'own/demo']), /some agents will skip it: name is other, the folder is demo; no description/);
  cli(['add', app, 'own/demo', '--apply']);
  assert.match(cli(['status', '--check'], 1), /some agents will skip it/);
  put(path.join(lib, 'own', 'demo', 'SKILL.md'), fixture('demo', 'test'));
  cli(['sync', '--apply']);
  cli(['status', '--check']);
});

test('author keeps mirrors for clients and links inside a skill', t => {
  const { root, app, git, cli } = device(t);
  const repo = path.join(root, 'author'), link = pathToFileURL(repo).href;
  git('init', '-q', repo);
  put(path.join(repo, 'skills', 'sample', 'SKILL.md'), fixture('sample', 'original'));
  put(path.join(repo, '.claude', 'skills', 'sample', 'SKILL.md'), fixture('sample', 'mirror'));
  put(path.join(repo, 'shared.md'), 'shared text');
  git('-C', repo, 'add', '.');
  // Ссылки пишем прямо в индекс: в Windows их нельзя создать без прав.
  const linked = (at, to) => {
    put(path.join(root, 'target'), to);
    const id = git('-C', repo, 'hash-object', '-w', path.join(root, 'target')).trim();
    git('-C', repo, 'update-index', '--add', '--cacheinfo', `120000,${id},skills/sample/${at}`);
  };
  linked('shared.md', '../../shared.md');
  linked('outside.md', '../../../target');
  git('-C', repo, 'commit', '-qm', 'first');
  cli(['get', link + '@sample']);
  cli(['add', app, link + '@sample', '--apply']);
  const dir = path.dirname(skill(app, 'sample'));
  assert.match(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'), /original/);
  assert.equal(fs.readFileSync(path.join(dir, 'shared.md'), 'utf8'), 'shared text');
  assert.equal(fs.readFileSync(path.join(dir, 'outside.md'), 'utf8'), '../../../target');
  assert.match(cli(['get', link + '@absent'], 2), /at the recorded version/);
});

test('a global change leaves other pending project updates for their own sync', t => {
  const { root, app, lib, cli } = device(t);
  for (const n of ['one', 'two']) put(path.join(lib, 'own', n, 'SKILL.md'), fixture(n, 'v1'));
  cli(['add', app, 'own/one', '--apply']);
  put(path.join(lib, 'own', 'one', 'SKILL.md'), fixture('one', 'v2'));
  cli(['add', 'global', 'own/two', '--apply']);
  assert.ok(fs.existsSync(skill(root, 'two')));
  assert.match(fs.readFileSync(skill(app, 'one'), 'utf8'), /v1/);
  cli(['sync', app, '--apply']);
  assert.match(fs.readFileSync(skill(app, 'one'), 'utf8'), /v2/);
});

test('a skill only in the Claude Code folder is reported as hidden from the others', t => {
  const { app, cli } = device(t);
  put(path.join(app, '.claude', 'skills', 'mine', 'SKILL.md'), fixture('mine', 'test'));
  cli(['add', app, 'own/skill-library', '--apply']);
  assert.match(cli(['status', app]), /mine .*not visible to Codex, OpenCode, DeepSeek Harness/);
});

test('mistakes in a command or a file end with a short message', t => {
  const { cli, config } = device(t);
  assert.match(cli(['stat'], 2), /no command stat/);
  assert.match(cli(['sync', '--aply'], 2), /no option --aply/);
  put(config, '{');
  const out = cli(['status'], 2);
  assert.match(out, /^Failed: .*skills\.json/);
  assert.doesNotMatch(out, /at readJson/);
});

test('workspace keeps original resources, aliases, manual mode and local changes', t => {
  const {root,app,cli,config,lib} = device(t);
  const projects = {'../My app': [], '../editor': [], '../site': []};
  const configure = includes => put(config, JSON.stringify({...json(config),projects,
    workspaces: {'../My app': {includes}}}));
  const owners = ['../editor','../site'];
  configure(owners);
  const header = fixture('sample','Original').replace('description:', 'disable-model-invocation: true\ndescription:');
  for (const dir of ['editor','site']) {
    const folder = path.join(root,dir);
    put(path.join(folder,'AGENTS.md'),'Rules');
    put(skill(folder,'sample'),header);
    put(path.join(path.dirname(skill(folder,'sample')),'agents/openai.yaml'),'policy:\n  allow_implicit_invocation: false\n');
  }
  const file = skill(app,'sample');
  put(skill(app,'local'),'local');
  const sync = ['sync', app, '--apply'];
  cli(['sync',app]);
  assert.ok(!fs.existsSync(file));
  cli(sync);
  const entry = fs.readFileSync(file,'utf8');
  assert.match(entry,/disable-model-invocation: true/);
  assert.doesNotMatch(entry,/Original/);
  for (const [,url] of entry.matchAll(/\]\(([^)]+)\)/g))
    assert.ok(fs.existsSync(path.resolve(path.dirname(file),decodeURIComponent(url))));
  assert.ok(fs.existsSync(path.join(path.dirname(file),'agents/openai.yaml')));
  assert.equal(fs.realpathSync(path.join(app,'.claude/skills/sample/SKILL.md')),file);
  const rows = JSON.parse(cli(['status',app,'--check','--json'])).targets[0].skills;
  assert.deepEqual(rows.find(s=>s.name==='sample').owners.map(o=>o.id),owners);
  assert.match(cli(sync),/Nothing to change/);
  put(path.join(lib,'own/sample/SKILL.md'),header);
  const before = json(config);
  assert.match(cli(['add',app,'own/sample','--apply'],2),/Already supplied/);
  assert.deepEqual(json(config),before);
  const map = path.join(root,'map.html');
  cli(['map',map,'--fast']);
  const html = fs.readFileSync(map,'utf8');
  assert.match(html,/"owners":\[\{"id":"\.\.\/editor"/);
  const helper = path.join(path.dirname(skill(path.join(root,'site'),'sample')),'extra.txt');
  put(helper,'changed');
  assert.match(cli(sync,1),/Different implementations/);
  assert.equal(fs.readFileSync(file,'utf8'),entry);
  configure(['../editor']);
  cli(sync);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/site\//);
  const saved = fs.readFileSync(file,'utf8');
  put(file,saved+'edited');
  configure([]);
  cli(sync,1);
  assert.equal(fs.readFileSync(file,'utf8'),saved+'edited');
  put(file,saved);
  cli(sync);
  assert.ok(!fs.existsSync(file));
  assert.equal(fs.readFileSync(skill(app,'local'),'utf8'),'local');
  configure(['../My app']);
  assert.match(cli(sync,2),/Invalid workspace/);
});

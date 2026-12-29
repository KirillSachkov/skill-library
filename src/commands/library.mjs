// init, connect, use, leave, locate, pull, save, log, undo: the library and this computer.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { sync } from '../apply.mjs';
import { title } from '../clients.mjs';
import * as cfg from '../config.mjs';
import * as dev from '../device.mjs';
import { fail } from '../errors.mjs';
import * as herdr from '../herdr/place.mjs';
import * as journal from '../journal.mjs';
import { L } from '../lang.mjs';
import * as repo from '../library-git.mjs';
import { validate } from '../packs.mjs';
import { table } from '../print.mjs';
import { remains } from '../publish.mjs';
import { named, visible } from '../safe.mjs';
import * as saving from '../save.mjs';
import { sayPacks } from './publish.mjs';

const again = () => L('Repeat with --apply', 'Повтори с --apply');
const list = value => value?.split(',').map(s => s.trim()).filter(Boolean);
const talk = () => process.stdin.isTTY && process.stdout.isTTY;
async function askLine(question) {
  const io = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await io.question(question)).trim();
  } finally {
    io.close();
  }
}

export async function init([folder], on) {
  if (cfg.device.library && fs.existsSync(cfg.device.library) && !folder)
    fail(L(`This computer already uses ${cfg.device.library}. Name a folder for another library`, `Этот компьютер уже использует ${cfg.device.library}. Для другой библиотеки назови папку`));
  let at = folder;
  if (!at && talk() && !on.apply) at = await askLine(L(`Folder for your library [${dev.defaultFolder()}]: `, `Папка для библиотеки [${dev.defaultFolder()}]: `));
  at = path.resolve((at || dev.defaultFolder()).replace(/^~(?=\/|$)/, cfg.USER));
  if (fs.existsSync(path.join(at, 'skills.json'))) return connect([at], on);
  const agents = dev.checkAgents(list(on.agents) ?? cfg.device.agents ?? dev.findAgents());
  const there = dev.standing();
  // Said before and after the creation, so it is found out once: afterwards the computer knows the new library only.
  const { left, library: lost } = cfg.device;
  const former = left ? L(`This creates a new, empty library. To bring the former one back: skl connect ${cfg.wayBack()}\n`, `Это новая, пустая библиотека. Вернуть прежнюю: skl connect ${cfg.wayBack()}\n`)
    : lost ? L(`This creates a new, empty library. The former one was in ${lost}; to bring it back: skl connect <repository>\n`, `Это новая, пустая библиотека. Прежняя была в ${lost}; вернуть её: skl connect <репозиторий>\n`) : null;
  const data = { library: at, agents, standing: there };
  const about = () => {
    if (former) console.log(former);
    console.log(`${L('Library', 'Библиотека')}: ${cfg.short(at)}\n${L('Agents', 'Агенты')}: ${agents.map(title).join(', ')}`);
    if (there.length) {
      console.log(L(`\nAlready installed globally, the program leaves them alone (${there.length}):`, `\nУже стоят глобально, программа их не трогает (${there.length}):`));
      table(there.map(s => [s.name, s.folders.join(', '), !s.texts ? L('a link that leads nowhere', 'ссылка в никуда') : s.texts > 1 ? L('different texts', 'разные тексты') : (s.source ?? '')]));
      console.log(L('  What to do with them: skl scan', '  Что с ними делать: skl scan'));
    }
  };
  let go = on.apply;
  if (!go && talk() && !on.json) {
    about();
    go = /^(y|yes|д|да|)$/i.test(await askLine(L('\nCreate? [Y/n] ', '\nСоздать? [Д/н] ')));
    if (!go) return { data, say() {} };
  }
  if (!go) return { data, say: () => (about(), console.log(`\n${again()}`)) };
  dev.create(at, agents);
  const answer = sync('global', { apply: true, concerns: (_, name) => name === 'skill-library' });
  return {
    code: answer.code,
    data: { ...data, applied: true },
    say() {
      if (on.apply) about();
      answer.say();
      console.log(L('\nNext: open a new chat with your agent and say “set up my skill library”.\nIt will connect your projects and sort the skills you have. To look yourself: skl ui', '\nДальше: открой новый чат с агентом и скажи «настрой библиотеку скиллов».\nОн подключит проекты и разберёт скиллы, которые уже есть. Посмотреть самому: skl ui'));
    },
  };
}

export function connect([named], on) {
  // After "skl leave" the way back is known.
  const where = named ?? (cfg.device.left && !cfg.wayBack().startsWith('<') ? cfg.wayBack() : null);
  if (!where) fail(L('Name a repository or a folder: skl connect <repository or folder>', 'Назови репозиторий или папку: skl connect <репозиторий или папка>'));
  if (!on.apply) {
    const to = dev.isFolder(where) ? where : cfg.short(path.resolve(on.to ?? dev.defaultFolder()));
    const cloned = to === where ? '' : L(` It will be cloned into ${to}.`, ` Она ляжет в ${to}.`);
    return { data: { from: where, to }, say: () => console.log(`${L(`${where} becomes the library of this computer.${cloned} Only the global set will be installed`, `${where} станет библиотекой этого компьютера.${cloned} Поставится только глобальный набор`)}\n${again()}`) };
  }
  const tab = cfg.device.left?.herdr;
  dev.connect(where, { to: on.to, agents: list(on.agents) });
  validate();
  if (tab && herdr.herdr() !== 'none') herdr.put();
  const projects = dev.findProjects(list(on.projects) ?? []);
  cfg.saveDevice({ projects: { ...cfg.device.projects, ...projects.found } });
  const answer = sync('global', { apply: true });
  return { code: answer.code, data: { library: cfg.LIB, projects, ...answer.data }, say: () => (console.log(`${L('Library', 'Библиотека')}: ${cfg.short(cfg.LIB)}\n${L('Agents', 'Агенты')}: ${cfg.AGENTS.map(title).join(', ')}`), sayProjects(projects), answer.say()) };
}

function sayProjects({ found, several, absent }) {
  if (Object.keys(found).length) table(Object.entries(found).map(([n, at]) => [n, cfg.short(at)]));
  for (const [name, places] of Object.entries(several)) console.log(L(`  ${name}: several copies, choose one: skl locate ${name} <folder>\n    `, `  ${name}: несколько копий, выбери: skl locate ${name} <папка>\n    `) + places.map(cfg.short).join('\n    '));
  if (absent.length) console.log(L(`  Not found: ${absent.join(', ')}. Search in a folder: skl locate --projects ~/Work`, `  Не найдены: ${absent.join(', ')}. Искать в папке: skl locate --projects ~/Work`));
}

export function locate([name, folder], on) {
  if (name && on.skip) {
    cfg.saveDevice({ skip: [...new Set([...(cfg.device.skip ?? []), name])] });
    return { data: { skipped: name }, say: () => console.log(L(`${name} is not expected here`, `${name} здесь не нужен`)) };
  }
  if (name) {
    if (!folder) fail(L('skl locate <project> <folder>', 'skl locate <проект> <папка>'));
    dev.place(name, folder);
    return { data: { [name]: cfg.rootOf(name) }, say: () => console.log(`${name}: ${cfg.short(cfg.rootOf(name))}`) };
  }
  const projects = dev.findProjects(list(on.projects) ?? []);
  cfg.saveDevice({ projects: { ...cfg.device.projects, ...projects.found } });
  return { data: projects, say: () => sayProjects(projects) };
}

export function use([folder], on) {
  const at = path.resolve((folder ?? cfg.device.library ?? fail(L('Name the library folder: skl use <folder>', 'Назови папку библиотеки: skl use <папка>'))).replace(/^~(?=\/|$)/, cfg.USER));
  const old = fs.existsSync(path.join(at, 'skills.json')) && dev.isOld(at);
  const format = old ? L('\nIts format is converted: every skill, also those of authors and of single projects, becomes a folder of the library. The agents keep what they have', '\nФормат обновится: каждый скилл, в том числе чужие и проектные, станет папкой библиотеки. У агентов всё останется на местах') : '';
  if (!on.apply) return { data: { library: at, old }, say: () => console.log(`${L(`${cfg.short(at)} becomes the library of this computer`, `${cfg.short(at)} станет библиотекой этого компьютера`)}${format}\n${again()}`) };
  const converted = journal.exclusive(() => {
    const was = dev.move(at, list(on.agents));
    dev.refreshOwnSkill();
    herdr.refresh();
    return was;
  });
  validate();
  const answer = sync(undefined, { follow: true });
  return { code: answer.code, data: { library: cfg.LIB, converted, ...answer.data }, say: () => (console.log(`${L('Library', 'Библиотека')}: ${cfg.short(cfg.LIB)}${converted ? L(' (converted to the new format)', ' (переведена в новый формат)') : ''}`), answer.say()) };
}

// --- Leave

// Whether the folder may be deleted: "saved" in a repository elsewhere, "changed" since then, or "local" – it exists only here.
function safety() {
  const now = repo.state();
  if (!now?.remote) return 'local';
  return now.ahead || now.dirty.length || now.asks.length ? 'changed' : 'saved';
}

// The rule about the library that the setup puts into the agents' common instructions: only the person may take it out.
const RULES = ['.claude/CLAUDE.md', '.codex/AGENTS.md', '.config/opencode/AGENTS.md', '.dsh/AGENTS.md', '.gemini/GEMINI.md', '.agents/AGENTS.md'];
const claudeRules = () => {
  const dir = path.join(cfg.USER, '.claude', 'rules');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => `.claude/rules/${f}`) : [];
};
const mentions = () => [...RULES, ...claudeRules()].map(f => path.join(cfg.USER, f)).filter(f => fs.existsSync(f) && /`skl`|skill-library/.test(fs.readFileSync(f, 'utf8')));

// What leaving means now: with a library, after its folder was deleted, or when it was left before.
export function goodbye() {
  const { library } = cfg.device;
  const gone = Boolean(library && !fs.existsSync(path.join(library, 'skills.json')));
  if (library && !gone) cfg.open();
  const links = !library ? [] : gone ? dev.deadLinks() : dev.links();
  const copies = gone ? [] : links.filter(l => !l.manager).map(l => l.at);
  const data = { library: library ?? cfg.device.left?.library ?? null, gone, copies, removed: gone ? links : links.filter(l => l.manager).map(l => l.at), folder: library && !gone ? safety() : null, only: library && !gone && repo.state()?.own ? repo.onlyHere() : [], mentions: mentions(), herdr: ['on', 'old'].includes(herdr.herdr()) };
  return {
    data,
    plan() {
      if (gone) table([[L('deleted', 'удалится'), L(`links that lead nowhere: ${links.length}. The folder ${cfg.short(library)} is already gone`, `ссылки в никуда: ${links.length}. Папки ${cfg.short(library)} уже нет`)]]);
      else if (library) table([
        [L('stays', 'останется'), L(`every skill of the agents and projects; links become copies: ${copies.length}`, `все скиллы у агентов и в проектах; ссылки станут копиями: ${copies.length}`)],
        [L('deleted', 'удалится'), L(`the skill ${dev.MANAGER}: it serves only this program`, `скилл ${dev.MANAGER}: он нужен только этой программе`)],
        ...(data.herdr ? [[L('deleted', 'удалится'), L('the Skills tab in Herdr', 'вкладка «Скиллы» в Herdr')]] : []),
      ]);
    },
    keeps() {
      if (!gone && data.library && fs.existsSync(data.library)) {
        console.log(L(`\nThe library folder stays, it is yours: ${cfg.short(data.library)}`, `\nПапка библиотеки останется, она твоя: ${cfg.short(data.library)}`));
        if (data.folder === 'local') console.log(L('Do not delete it if you want to come back: it exists only here, there is no copy in a repository elsewhere', 'Не удаляй её, если захочешь вернуться: она есть только здесь, копии в удалённом репозитории нет'));
        else if (data.folder === 'changed') console.log(L('Do not delete it yet: it holds changes that its repository does not. Commit and push them first', 'Пока не удаляй её: в ней есть изменения, которых нет в репозитории. Сначала закоммить и отправь их'));
        else console.log(L('Delete it yourself when you do not need it', 'Удали её сам, если не нужна'));
        if (data.folder !== 'local' && data.only.length) console.log(L(`These files are only in it, no repository holds them: ${named(data.only)}`, `Эти файлы есть только в ней, ни в одном репозитории их нет: ${named(data.only)}`));
      }
      if (data.mentions.length) console.log(L(`Take the rule about the library out of: ${data.mentions.map(cfg.short).join(', ')}`, `Убери правило о библиотеке из: ${data.mentions.map(cfg.short).join(', ')}`));
    },
  };
}
export function finish({ data }) {
  if (!cfg.device.library) return;
  if (data.gone) dev.leaveGone();
  else dev.leave();
  // Without the library the tab has nothing to show. It comes back with it.
  if (!data.herdr) return;
  herdr.take();
  cfg.saveDevice({ left: { ...cfg.device.left, herdr: true } });
}

export function leave(_, on) {
  if (!cfg.device.library) cfg.open();
  const bye = goodbye();
  if (!on.apply) return { data: bye.data, say: () => (bye.plan(), bye.keeps(), console.log(again())) };
  journal.exclusive(() => finish(bye));
  return { data: { ...bye.data, applied: true }, say: () => (console.log(L(`Done. The agents see the same skills, the program no longer manages them.\nTo bring the library back: skl connect ${cfg.wayBack()}`, `Готово. Агенты видят те же скиллы, программа ими больше не управляет.\nВернуть библиотеку: skl connect ${cfg.wayBack()}`)), bye.keeps()) };
}

export function pull() {
  const now = repo.pull();
  cfg.open();
  const answer = sync(undefined, { follow: true });
  return { code: answer.code, data: { git: now, ...answer.data }, say: () => (console.log(L('The library is up to date', 'Библиотека свежая')), answer.say()) };
}

export function save(_, on) {
  if (!on.apply) {
    const data = saving.look();
    return {
      code: data.asks.length || data.packs.some(p => p.held) ? 1 : 0,
      data,
      say() {
        if (data.dirty.length) data.dirty.forEach(f => console.log(`  ${f}`));
        else console.log(L('No changed files', 'Изменённых файлов нет'));
        console.log(data.remote ? L('Commit and push', 'Коммит и отправка') : L('Commit; there is no remote yet', 'Коммит; удалённого репозитория пока нет'));
        sayAsks(data.asks);
        sayKept(data.kept);
        sayPacks(data.packs, L('Then the published packs go out', 'Затем уйдут опубликованные паки'));
        console.log(again());
      },
    };
  }
  const shown = on.accept ? repo.shownKeys() : [];
  const data = saving.save(on.message, shown);
  return {
    code: data.asks.length || data.unrecorded || data.packs.some(p => p.held) ? 1 : 0,
    data,
    say() {
      console.log(L('Saved', 'Сохранено'));
      sayAsks(data.asks);
      if (on.accept && data.asks.length) console.log(L('  --accept lets in only the text that a plan has shown on this computer. Now you have seen it: repeat the command', '  --accept пропускает только тот текст, который план уже показал на этом компьютере. Теперь ты его видел: повтори команду'));
      sayPacks(data.packs, L('Published packs', 'Опубликованные паки'));
      if (data.unrecorded) console.log(`\n${data.unrecorded}`);
    },
  };
}

// Files with keys that wait for the person's word.
const inLibrary = args => `git -C "${cfg.LIB}" ${args}`;
const takeOut = list => list.forEach(f => console.log(`    ${visible(inLibrary(`rm -q --cached -- "${f}"`))}`));
function sayAsks(asks) {
  if (!asks.length) return;
  const held = asks.filter(a => a.held).map(a => a.file);
  console.log(L('\nNot saved without your word, they may hold keys:', '\nБез твоего слова не сохранятся, в них могут быть ключи:'));
  asks.forEach(a => console.log(`  ${visible(a.file)}${a.held ? L('  the repository has its earlier text, without a key', '  в репозитории есть прежний текст, без ключа') : ''}`));
  console.log(L(`  They go to the repository of the library and to your other computers: skl save --accept --apply\n  They stay on this computer only: add to .gitignore in ${cfg.short(cfg.LIB)}`, `  Уйдут в репозиторий библиотеки и на другие твои компьютеры: skl save --accept --apply\n  Останутся только на этом компьютере: добавь в .gitignore в ${cfg.short(cfg.LIB)}`));
  asks.forEach(a => console.log(`    ${visible(a.ignore)}`));
  if (held.length) console.log(L('  and take the earlier text out of the repository:', '  и убери из репозитория прежний текст:'));
  takeOut(held);
}
function sayKept(kept) {
  if (!kept.length) return;
  console.log(L(`\nThe repository of the library holds files with keys: ${named(kept)}. If one should not be there, add its line to .gitignore in ${cfg.short(cfg.LIB)}, take it out and make a new key, because the old one stays in the history:`, `\nВ репозитории библиотеки лежат файлы с ключами: ${named(kept)}. Лишний добавь строкой в .gitignore в ${cfg.short(cfg.LIB)}, убери оттуда и заведи новый ключ, потому что прежний останется в истории:`));
  takeOut(kept);
  console.log(L('  Your other computers lose the file from the library with their next pull, a project keeps its copy', '  На других компьютерах файл уйдёт из библиотеки со следующим pull, в проекте его копия останется'));
}

export function log([amount]) {
  const all = journal.entries().filter(e => e.library === cfg.LIB).slice(-(Number(amount) || 20)).reverse();
  return { data: all, say: () => (table(all.map(e => [e.id, e.at.slice(0, 16).replace('T', ' '), `${e.what} ${e.detail}`.trim(), e.undone ? L('undone', 'возвращено') : journal.canUndo(e) ? '' : '·']), ''), all.length || console.log(L('The journal is empty', 'Журнал пуст'))) };
}

export function undo([id], on) {
  const all = journal.entries();
  const entry = id ? all.find(e => e.id === Number(id)) : all.findLast(journal.canUndo);
  if (!entry) fail(L('Nothing to undo', 'Возвращать нечего'));
  if (!on.apply) return { data: entry, say: () => console.log(`${entry.id}  ${entry.what} ${entry.detail}\n${again()}`) };
  return journal.exclusive(() => {
    journal.undo(entry.id, 'skl');
    const answer = sync(undefined, { follow: true });
    const left = remains(entry);
    return { code: answer.code, data: { undone: entry.id, remains: left, ...answer.data }, say: () => (console.log(`${L('Undone', 'Возвращено')}: ${entry.what} ${entry.detail}`), left.forEach(l => console.log(l)), answer.say()) };
  });
}

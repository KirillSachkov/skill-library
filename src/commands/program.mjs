// doctor, upgrade, uninstall: the program on this computer, from the first check to the removal.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { title } from '../clients.mjs';
import * as cfg from '../config.mjs';
import * as dev from '../device.mjs';
import { skillAt } from '../files.mjs';
import { mainFolder, ownFolder } from '../folders.mjs';
import { herdr } from '../herdr/place.mjs';
import { decide, exclusive } from '../journal.mjs';
import { L } from '../lang.mjs';
import * as repo from '../library-git.mjs';
import { validate } from '../packs.mjs';
import { plan } from '../plan.mjs';
import { table } from '../print.mjs';
import * as program from '../program.mjs';
import { clearPasswords, cures, standing } from '../publish.mjs';
import { named } from '../safe.mjs';
import { clashes } from '../store.mjs';
import { finish, goodbye } from './library.mjs';
import { standingLine } from './publish.mjs';

const again = () => L('Repeat with --apply', 'Повтори с --apply');

// --- doctor: what is where, what is wrong and what repairs it. With --apply it takes passwords out of the written addresses, otherwise it only reads.

function look() {
  const checks = [];
  const add = (level, id, text, fix) => checks.push({ id, level, text, ...(fix && { fix }) });
  try {
    add('ok', 'git', execFileSync('git', ['--version'], { encoding: 'utf8' }).trim());
  } catch {
    add('bad', 'git', L('Git is not installed', 'Git не установлен'), 'https://git-scm.com');
  }
  const copies = program.copies();
  if (copies.length > 1) add('warn', 'copies', L(`Several copies of skl: ${copies.map(cfg.short).join(', ')}. The first one works`, `Несколько копий skl: ${copies.map(cfg.short).join(', ')}. Работает первая`), L('remove the others with the npm that installed them', 'лишние удали тем npm, которым ставились'));
  try {
    cfg.open();
    validate();
  } catch (e) {
    add('bad', 'library', e.message);
    return checks;
  }
  add('ok', 'library', L(`Library: ${cfg.short(cfg.LIB)}`, `Библиотека: ${cfg.short(cfg.LIB)}`));
  const git = repo.state();
  if (!git) add('warn', 'saved', L('The library has no Git, it lives only here', 'Библиотека без Git, она есть только здесь'), 'git init');
  else if (git.own && !git.remote) add('warn', 'saved', L('The library lives only on this computer', 'Библиотека есть только на этом компьютере'), L('give it a private repository, then: skl save --apply', 'заведи приватный репозиторий, затем: skl save --apply'));
  else if (git.dirty.length || git.ahead) add('warn', 'saved', L('The library has unsaved changes', 'В библиотеке есть несохранённое'), git.own ? 'skl save --apply' : L(`save it with ${git.project}`, `сохрани вместе с ${git.project}`));
  else add('ok', 'saved', L('A copy of the library is in its repository', 'Копия библиотеки есть в репозитории'));

  if (git?.asks.length) add('warn', 'keys', L(`Files with keys wait for your word, they are not saved: ${named(git.asks.map(a => a.file))}`, `Файлы с ключами ждут твоего слова, они не сохранены: ${named(git.asks.map(a => a.file))}`), 'skl save');
  const kept = git?.own ? repo.keptKeys(git.asks) : [];
  if (kept.length) add('ok', 'kept', L(`Files with keys that its repository holds by your word or since long ago: ${named(kept)}. How to take one out: skl save`, `Файлы с ключами, которые лежат в её репозитории с твоего согласия или с давних пор: ${named(kept)}. Как убрать: skl save`));

  for (const far of standing()) add(far.behind ? 'warn' : 'ok', 'pack', L(`Published pack ${standingLine(far)}`, `Опубликованный пак ${standingLine(far)}`), far.fix);

  for (const { what, fix, advice } of cures()) add('warn', 'password', `${what}. ${advice}`, fix);

  const blind = cfg.AGENTS.filter(id => !skillAt(path.join(ownFolder(id, 'global') ? path.join(cfg.USER, ownFolder(id, 'global')) : mainFolder(cfg.USER), dev.MANAGER)));
  if (blind.length) add('warn', 'agents', L(`${blind.map(title).join(', ')}: no managing skill, so requests in plain words will not reach the library`, `${blind.map(title).join(', ')}: нет управляющего скилла, просьбы обычными словами до библиотеки не дойдут`), `skl add global ${dev.MANAGER} --apply`);
  else add('ok', 'agents', L(`Agents: ${cfg.AGENTS.map(title).join(', ')}`, `Агенты: ${cfg.AGENTS.map(title).join(', ')}`));

  const places = plan();
  const absent = places.filter(p => !p.exists && !cfg.device.skip?.includes(p.target.id)).map(p => p.target.id);
  const known = places.filter(p => p.exists && p.target.id !== 'global').length;
  if (absent.length) add('warn', 'projects', L(`Projects not found here: ${absent.join(', ')}`, `Не найдены проекты: ${absent.join(', ')}`), L('skl locate --projects <folder with projects>', 'skl locate --projects <папка с проектами>'));
  else if (known) add('ok', 'projects', L(`Projects: ${known}`, `Проекты: ${known}`));
  else add('warn', 'projects', L('No project is connected yet', 'Ни одного проекта ещё нет'), L('say to your agent “set up my skill library”, or: skl add <project folder>', 'скажи агенту «настрой библиотеку скиллов» или: skl add <папка проекта>'));
  const waiting = places.reduce((n, p) => n + p.todo.length, 0);
  const stopped = places.reduce((n, p) => n + p.stop.length, 0);
  if (stopped) add('bad', 'skills', L(`Skills that wait for your decision: ${stopped}`, `Ждут твоего решения: ${stopped}`), 'skl status');
  if (waiting) add('bad', 'skills', L(`Skills that differ from the library: ${waiting}`, `Расходятся с библиотекой: ${waiting}`), 'skl sync');
  const open = clashes();
  if (open.length) add('warn', 'merge', L(`Texts to finish by hand: ${open.map(c => c.key).join(', ')}`, `Тексты, которые надо закончить вручную: ${open.map(c => c.key).join(', ')}`), 'skl resolve');
  const tab = herdr();
  if (tab === 'on') add('ok', 'herdr', L('The Skills tab stands in Herdr', 'Вкладка «Скиллы» стоит в Herdr'));
  if (tab === 'old') add('warn', 'herdr', L('The Skills tab in Herdr is of another version', 'Вкладка «Скиллы» в Herdr от другой версии'), 'skl herdr --apply');
  if (!stopped && !waiting) add('ok', 'skills', L('Every skill stands where it should', 'Все скиллы на своих местах'));
  return checks;
}

export function doctor(_, on) {
  let checks = look();
  const cured = on.apply && checks.some(c => c.id === 'password');
  if (cured) {
    exclusive(() => decide({ what: L('Addresses', 'Адреса'), detail: L('written without passwords', 'записаны без паролей'), undo: false }, clearPasswords));
    checks = look();
  }
  const bad = checks.some(c => c.level === 'bad');
  const places = dev.storage();
  return {
    code: bad ? 1 : 0,
    data: { version: dev.packageVersion(), node: process.version, ok: !bad, checks, storage: places },
    say() {
      console.log(`Skill Library ${dev.packageVersion()}, Node.js ${process.version}\n`);
      if (cured) console.log(L('The addresses are written without passwords now. Replace the passwords themselves: they stand in the history of the library and in the journal of this computer\n', 'Адреса теперь записаны без паролей. Сами пароли смени: они остались в истории библиотеки и в журнале этого компьютера\n'));
      for (const c of checks) {
        console.log(`${{ ok: '✓', warn: '!', bad: '✗' }[c.level]} ${c.text}`);
        if (c.fix) console.log(`    → ${c.fix}`);
      }
      console.log(L('\nWhat is where', '\nЧто где лежит'));
      table(places.map(p => [p.path, p.what]));
    },
  };
}

// --- upgrade

export async function upgrade(_, on) {
  const [now, next] = [dev.packageVersion(), await program.latest()];
  const data = { version: now, latest: next, newer: program.newer(next, now) };
  if (!data.newer) return { data, say: () => console.log(L(`${now} is the latest version`, `${now} – последняя версия`)) };
  if (!on.apply) return { data, say: () => console.log(`${now} → ${next}\n${again()}`) };
  program.upgrade();
  // The new version brings the library to its format and shows what changed for the skills.
  const run = cfg.device.library && fs.existsSync(cfg.device.library) ? spawnSync(process.execPath, [path.join(dev.PACKAGE, 'bin', 'skl.mjs'), 'use', '--apply'], { encoding: 'utf8' }) : null;
  return { code: run?.status ?? 0, data: { ...data, applied: true }, say: () => (console.log(`${now} → ${next}`), run && console.log(`${run.stdout}${run.stderr}`.trim())) };
}

// --- uninstall: leave, then nothing of the program stays. The library folder belongs to the person.

export function uninstall(_, on) {
  const bye = goodbye();
  const command = program.removal();
  const services = [cfg.DEVICE_DIR, cfg.CACHE_DIR].filter(dir => fs.existsSync(dir)).map(cfg.short);
  const trash = path.join(cfg.DEVICE_DIR, 'trash');
  const waiting = fs.existsSync(trash) ? fs.readdirSync(trash).length : 0;
  const data = { ...bye.data, removes: services, trash: waiting, program: command };
  const rows = () => [
    ...(services.length ? [[L('deleted', 'удалится'), `${services.join(', ')}: ${L('settings, journal, downloaded skills', 'настройки, журнал, скачанные скиллы')}${waiting ? L(`, trash with ${waiting} items`, `, корзина, в ней: ${waiting}`) : ''}`]] : []),
    [L('deleted', 'удалится'), command ? L('the skl program', 'программа skl') : L(`nothing: the program runs from ${dev.PACKAGE}, delete it yourself`, `ничего: программа работает из ${dev.PACKAGE}, её удали сам`)],
  ];
  if (!on.apply) return { data, say: () => (bye.plan(), table(rows()), bye.keeps(), console.log(again())) };
  exclusive(() => finish(bye));
  dev.forgetComputer();
  if (command) program.uninstall();
  return { data: { ...data, applied: true }, say: () => (console.log(L('Done. The program is gone, the agents keep their skills', 'Готово. Программы больше нет, скиллы у агентов остались')), bye.keeps()) };
}

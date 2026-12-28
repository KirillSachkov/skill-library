// Someone's work comes to the library: one skill by its address, or a whole pack by the address of its repository.
//   take   – a pack comes for the first time: packs.<pack>.from remembers the repository, its skills are ordinary skills of that author
//   news   – how the author has changed the pack between two versions, follow – the same is accepted
// The person decides what the pack holds here: only the difference between two versions is offered, and nothing leaves by itself.
import path from 'node:path';
import { config, DEVICE_DIR, LIB, lock, readJson } from './config.mjs';
import { fail } from './errors.mjs';
import { hash, writeJson } from './files.mjs';
import { same } from './github.mjs';
import { L } from './lang.mjs';
import { readDescription } from './pack-files.mjs';
import { address, isMinus } from './packs.mjs';
import { accept, open, scan } from './scan.mjs';
import { description } from './skill-file.mjs';
import { fetchSource, head, readAddress, withNotices } from './sources.mjs';
import { draft, freeKey, has, keys, stage } from './store.mjs';
import { msg } from './texts.mjs';

// --- One skill

// Someone's skill is read first and taken after: a copy of the author's version comes to the library.
export function bring(text, agree) {
  const { source, name } = address(text);
  const there = keys().find(key => lock.origins[key]?.from === text);
  if (there) return there;
  const commit = lock.sources[source] ?? fail(msg.readSourceFirst(source, text));
  const dir = withNotices(source, commit, name);
  const stops = open(text, dir).filter(f => f.level === 'stop');
  if (stops.length && !agree)
    fail(
      L(`${text} is stopped by the check: skl check ${text}. Read it; to install it anyway add --accept`, `${text} остановлен проверкой: skl check ${text}. Прочитай его; поставить всё равно – с --accept`),
      'findings',
    );
  const key = has(name) ? freeKey(name, source.split('/').at(-2) ?? source) : name;
  // What the person has already accepted for this address stays accepted for the skill.
  accept(key, scan(key, dir).filter(f => agree || !open(text, dir).some(o => o.rule === f.rule && o.file === f.file)));
  stage(key, draft(key, dir));
  lock.origins[key] = { from: text, commit, base: hash(dir) };
  return key;
}

// --- The address of a pack

// One repository has many spellings. The library keeps the first it has met, the addresses of skills are built from it.
const recorded = source => Object.keys(lock.sources).find(s => same(s, source)) ?? source;

// The repository when the text names it whole: owner/repo, its page, file://… null – a skill, a pack of the library or a folder.
export function repository(text) {
  // skills/wiki is a folder of the library, ./wiki any other one.
  if (!/^([\w.-]+\/[\w.-]+|\w+:\/\/\S+)$/.test(text) || /^(skills|\.\.?)\//.test(text) || isMinus(text)) return null;
  const { source, name } = readAddress(text);
  if (name) return null;
  const plain = address(`${source}@x`).source;
  const own = Object.keys(config.packs).find(p => config.packs[p].publish && same(config.packs[p].publish, plain));
  if (own) fail(L(`${plain} is your own pack ${own}, this library publishes it. Name it: ${own}`, `${plain} – твой же пак ${own}, его публикует эта библиотека. Назови его: ${own}`), 'own-pack');
  return recorded(plain);
}
// The pack that came from this repository, whatever it is called here.
export const packFrom = source => Object.keys(config.packs).find(p => config.packs[p].from && same(config.packs[p].from, source));

// What a plan has shown is what --apply brings, however late: the version waits on this computer until the library has it.
const SEEN = path.join(DEVICE_DIR, 'seen.json');
export const seen = source => readJson(SEEN, {})[LIB]?.[source];
export function setSeen(source, commit) {
  const all = readJson(SEEN, {});
  if (all[LIB]?.[source] !== commit) writeJson(SEEN, { ...all, [LIB]: { ...all[LIB], [source]: commit } });
}

export function latest(source) {
  try {
    return lock.sources[source] ?? head(source);
  } catch (e) {
    return fail(L(`${source} did not answer: ${lastLine(e)}. Check the address and your access to it`, `${source} не ответил: ${lastLine(e)}. Проверь адрес и доступ к нему`), 'network');
  }
}
const lastLine = e => String(e.stderr || e.message).trim().split('\n').at(-1);

// { pack } – the description is good or absent, { flaw } – it cannot be used. The skills of the repository can be used either way.
export function describedIn(repo) {
  try {
    return { pack: readDescription(repo) };
  } catch (e) {
    return { pack: null, flaw: e.message };
  }
}

// --- A pack comes

// The name it gets here. Another pack is never replaced.
export function nameFor({ source, pack }, as) {
  const name = as ?? pack.name;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) fail(L(`${name}: a name of a pack is made of a–z, 0–9 and hyphens`, `${name}: в имени пака допустимы a–z, 0–9 и дефисы`));
  if (!Object.hasOwn(config.packs, name)) return name;
  const { from } = config.packs[name];
  return fail(
    L(`You already have a pack ${name}${from ? `, it came from ${from}` : ''}. It stays as it is. Give the one from ${source} another name: the same command with --as <name>`, `Пак ${name} у тебя уже есть${from ? `, он пришёл из ${from}` : ''}. Он останется как есть. Дай паку из ${source} другое имя: та же команда с --as <имя>`),
    'pack-name',
  );
}

// found – what look() of install.mjs has read, so exactly the version the person has seen comes.
export function take(found, { as, agree }) {
  const { source, commit, pack, skills } = found;
  const name = nameFor(found, as);
  lock.sources[source] = commit;
  const taken = skills.map(s => ({ name: s.name, key: bring(s.ref, agree) }));
  config.packs[name] = { when: pack.when, from: source, skills: taken.map(s => s.key) };
  joined(name, taken.map(s => s.key));
  return { name, skills: taken };
}

// --- What the skills of a pack need

// name in the author's repository → key in this library
const here = source => new Map(keys().filter(key => lock.origins[key]?.from.startsWith(`${source}@`)).map(key => [address(lock.origins[key].from).name, key]));
const pairs = needs => Object.entries(needs).flatMap(([who, list]) => list.map(need => [who, need]));

// The needs of the author join those the person has written.
function tie(key, other) {
  config.needs = { ...config.needs, [key]: [...new Set([...(config.needs?.[key] ?? []), other])] };
}
function untie(key, other) {
  const left = (config.needs?.[key] ?? []).filter(k => k !== other);
  config.needs = { ...config.needs, [key]: left };
  if (!left.length) delete config.needs[key];
}
// Skills of the author have joined the pack, at once or one by one: what they need and who needs them comes along.
export function joined(pack, fresh) {
  const { from } = config.packs[pack];
  if (!from || !lock.sources[from] || !fresh.length) return;
  const mine = here(from);
  const { pack: theirs } = describedIn(fetchSource(from, lock.sources[from]));
  for (const [who, need] of pairs(theirs?.needs ?? {})) {
    const [key, other] = [mine.get(who), mine.get(need)];
    if (key && other && (fresh.includes(key) || fresh.includes(other))) tie(key, other);
  }
}

// --- The pack has changed

// null – no pack of this library came from the source, or nothing in it has changed but the texts.
// { name, flaw, when, added: [{ name, ref, description, findings, needs, neededBy }], gone: [{ name, key }], needs: [{ name, need, on }] }
export function news(source, from, to) {
  const name = packFrom(source);
  if (!name) return null;
  const [before, after] = [compose(source, from), compose(source, to)];
  if (after.flaw) return { name, flaw: after.flaw, when: null, added: [], gone: [], needs: [] };
  const mine = here(source);
  const inPack = n => config.packs[name].skills.includes(mine.get(n));
  const added = after.skills.filter(n => !before.skills.includes(n) && !inPack(n)).map(n => {
    const [ref, dir] = [`${source}@${n}`, withNotices(source, to, n)];
    return { name: n, ref, description: description(dir), findings: open(ref, dir), needs: after.needs[n] ?? [], neededBy: pairs(after.needs).filter(([who, need]) => need === n && inPack(who)).map(([who]) => who) };
  });
  const gone = before.skills.filter(n => !after.skills.includes(n) && inPack(n)).map(n => ({ name: n, key: mine.get(n) }));
  // What a new skill needs is said beside it.
  const moved = (a, b, on) => pairs(a.needs).filter(([who, need]) => !b.needs[who]?.includes(need) && mine.has(who) && mine.has(need)).map(([who, need]) => ({ name: who, need, on }));
  const needs = [...moved(after, before, true), ...moved(before, after, false)];
  const when = after.when !== before.when && config.packs[name].when === before.when ? after.when : null;
  return added.length || gone.length || needs.length || when !== null ? { name, flaw: null, when, added, gone, needs } : null;
}
// A skill that is named in the description and does not lie in the repository is counted from the day it appears there.
function compose(source, commit) {
  const { pack, flaw } = describedIn(fetchSource(source, commit));
  if (!pack) return { when: null, skills: [], needs: {}, flaw: flaw ?? L('the author has taken skill-pack.json away, the repository is no longer a pack', 'автор убрал skill-pack.json, репозиторий больше не пак') };
  const there = n => {
    try {
      return Boolean(withNotices(source, commit, n));
    } catch {
      return false;
    }
  };
  return { ...pack, skills: pack.skills.map(s => s.name).filter(there) };
}

// The texts have come already and lock.sources holds the new version. all: the new skills of the author join the pack:
// true – those the check does not stop, a list of addresses – the ones the person has chosen, with what the check has shown about them.
// { name, flaw, joined: [keys], added: [{ name, ref, stopped, command }], gone: [{ name, key, command }] }
export function follow(source, from, to, all) {
  const change = news(source, from, to);
  if (!change) return null;
  const { name, flaw, when, added, gone, needs } = change;
  const stopped = s => s.findings.some(f => f.level === 'stop');
  const chosen = Array.isArray(all);
  const fresh = all ? added.filter(s => (chosen ? all.includes(s.ref) : !stopped(s))) : [];
  const mine = here(source);
  for (const n of needs) (n.on ? tie : untie)(mine.get(n.name), mine.get(n.need));
  if (when !== null) config.packs[name].when = when;
  const keysOfNew = fresh.map(s => bring(s.ref, chosen));
  config.packs[name].skills = [...config.packs[name].skills, ...keysOfNew];
  joined(name, keysOfNew);
  return {
    name,
    flaw,
    joined: keysOfNew,
    added: added.filter(s => !fresh.includes(s)).map(s => ({ name: s.name, ref: s.ref, stopped: stopped(s), command: `skl pack add ${name} ${s.ref}${stopped(s) ? ' --accept' : ''} --apply` })),
    gone: gone.map(s => ({ ...s, command: `skl pack drop ${name} ${s.key} --apply` })),
  };
}

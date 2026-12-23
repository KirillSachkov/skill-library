// Читает skills.json: какие скиллы нужны каждому проекту, если раскрыть паки, связи и минусы.
import path from 'node:path';
import { config, HOME, lock, USER } from './config.mjs';
import { fail } from './errors.mjs';
import { real } from './files.mjs';
import { msg } from './texts.mjs';

const flat = lists => Object.values(lists ?? {}).flat();
export const isRef = item => /[/@]/.test(item);
const isMinus = item => item.startsWith('-');

// --- Одна запись: own/имя или источник@имя

function checkSource(source) {
  const key = value =>
    value
      .toLowerCase()
      .replace(/^(https|ssh):\/\/(git@)?github\.com\//, '')
      .replace(/\/$/, '')
      .replace(/\.git$/, '');
  if (config.retiredSources?.some(old => key(old) === key(source))) fail(msg.retiredSource(source));
}

export function parse(ref) {
  const at = ref.lastIndexOf('@');
  const own = ref.startsWith('own/');
  const name = own ? ref.slice(4) : ref.slice(at + 1);
  const source = own ? null : ref.slice(0, at);
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name)) fail(msg.notASkill(ref));
  if (!own && !/^([\w.-]+\/[\w.-]+|(https|ssh|file):\/\/\S+)$/.test(source)) fail(msg.notASource(ref));
  if (source) checkSource(source);
  return { ref, own, name, source };
}

// Источники, от которых отказались, не должны остаться нигде в записях.
export function checkRetired() {
  if (!config.retiredSources?.length) return;
  Object.keys(lock.sources).forEach(checkSource);
  const refs = [
    ...Object.keys(lock.skills),
    ...Object.keys(config.needs ?? {}),
    ...flat(config.needs),
    ...Object.values(config.packs ?? {}).flatMap(p => p.skills),
    ...(config.global ?? []),
    ...flat(config.projects),
  ];
  for (const ref of refs) if (ref.includes('@')) parse(ref.replace(/^-/, ''));
}

// --- Строка проекта: паки, скиллы и минусы

// Раскрывает паки и добавляет скиллы, без которых выбранные не работают.
// "-имя" или "-ссылка" убирает скилл: у проекта свой вариант или два пака спорят за имя.
//   skills – что поставить, rivals – разные скиллы с одним именем,
//   needed – убранные минусом, но нужные другому скиллу, idle – минусы, которые ничего не убрали.
export function expand(items) {
  const skills = new Map();
  const needed = new Map();
  const minuses = new Map(items.filter(isMinus).map(item => [item.slice(1), { used: false }]));

  const add = (ref, pack, by) => {
    const skill = parse(ref);
    const minus = minuses.get(ref) ?? minuses.get(skill.name);
    if (minus) {
      minus.used = true;
      if (by) needed.set(skill.name, parse(by).name);
      return;
    }
    if (skills.has(ref)) {
      if (pack) skills.get(ref).packs.add(pack);
      return;
    }
    skills.set(ref, { ...skill, packs: new Set(pack ? [pack] : []) });
    for (const need of config.needs?.[ref] ?? []) add(need, pack, ref);
  };

  for (const item of items.filter(i => !isMinus(i))) {
    if (isRef(item)) add(item, null);
    else for (const ref of (config.packs?.[item] ?? fail(msg.noPack(item))).skills) add(ref, item);
  }

  // Первым идёт пак, где скилл назван прямо, а не пришёл по связи.
  const direct = (pack, ref) => config.packs[pack].skills.includes(ref);
  for (const s of skills.values()) {
    s.packs = new Set([...s.packs].sort((a, b) => direct(b, s.ref) - direct(a, s.ref)));
  }

  const rivals = separateRivals(skills);
  const idle = [...minuses].filter(([, minus]) => !minus.used).map(([key]) => key);
  return { skills, rivals, needed, idle };
}

// Два разных скилла с одним именем не ставим: решает человек.
function separateRivals(skills) {
  const rivals = new Map();
  for (const name of new Set([...skills.values()].map(s => s.name))) {
    const same = [...skills.values()].filter(s => s.name === name);
    if (same.length < 2) continue;
    rivals.set(name, same);
    same.forEach(s => skills.delete(s.ref));
  }
  return rivals;
}

// --- Цели: глобальная папка и проекты

// Находит цель по пути или по имени папки.
export function targetId(only) {
  const ids = Object.keys(config.projects ?? {});
  if (only === 'global' || ids.includes(only)) return only;
  const isPath = path.isAbsolute(only) || /[\\/]/.test(only);
  const root = isPath && (real(path.resolve(only)) ?? path.resolve(only));
  const matches = ids.filter(id => {
    const dir = path.resolve(HOME, id);
    return isPath ? (real(dir) ?? dir) === root : path.basename(dir) === only;
  });
  if (matches.length > 1) fail(msg.severalProjects(only, matches.join(', ')));
  return matches[0];
}

export const GLOBAL = Symbol('global');

export function targets(only) {
  const all = [
    { id: 'global', root: USER, items: config.global ?? [] },
    ...Object.entries(config.projects ?? {}).map(([id, items]) => ({
      id,
      root: path.resolve(HOME, id),
      items,
    })),
  ];
  const id = only && targetId(only);
  const chosen = only ? all.filter(t => t.id === id) : all;
  if (!chosen.length) fail(msg.noTarget(only, all.map(t => t.id).join(', ')));

  const everywhere = expand(config.global ?? []).skills;
  return chosen.map(t => {
    const { skills: want, ...rest } = expand(t.items);
    if (t.id !== 'global') withoutGlobal(want, rest.rivals, everywhere);
    return { ...t, want, everywhere, ...rest };
  });
}

// Глобальный скилл в проекте не повторяем, а другой с тем же именем агент увидел бы вторым.
function withoutGlobal(want, rivals, everywhere) {
  for (const s of everywhere.values()) {
    want.delete(s.ref);
    const other = [...want.values()].find(w => w.name === s.name);
    if (!other) continue;
    rivals.set(s.name, [{ ...s, packs: new Set([GLOBAL]) }, other]);
    want.delete(other.ref);
  }
}

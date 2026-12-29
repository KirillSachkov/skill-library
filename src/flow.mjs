// How the skills of a pack make up the order of work. The person or an agent writes it in packs/<pack>/flow.json of the library:
//   { "format": 1,
//     "routes": [{ "id", "name", "about"? }],
//     "steps": [{ "id", "name", "who": "agent"|"subagent"|"person", "skills"?: [names], "if"?, "routes"?: [ids],
//                 "next"?: { "to": id of a later step, "when" }, "back"?: { "to": id of an earlier one, "when" } }] }
// Every text is { "en", "ru" }. Steps go one after another; a step without "routes" belongs to all of them.
// The picture is made from it by src/flow-picture.mjs, the same for every place.
import fs from 'node:fs';
import path from 'node:path';
import { config, LIB } from './config.mjs';
import { stat } from './files.mjs';
import { L } from './lang.mjs';
import { visible } from './safe.mjs';
import { draft, nameOf, packDir, PACKS, stagePack } from './store.mjs';

export const FLOW = 'flow.json';
export const WHO = ['agent', 'subagent', 'person'];
const FORMAT = 1;
const LIMITS = { file: 1 << 18, steps: 40, routes: 6, jumps: 8, id: 40, name: 60, text: 140 };
const FIELDS = { flow: ['format', 'routes', 'steps'], route: ['id', 'name', 'about'], step: ['id', 'name', 'who', 'skills', 'if', 'routes', 'next', 'back'], jump: ['to', 'when'], text: ['en', 'ru'] };

export const flowFile = pack => path.join(LIB, PACKS, pack, FLOW);
const textIn = pack => {
  const at = packDir(pack) && path.join(packDir(pack), FLOW);
  return at && fs.existsSync(at) ? fs.readFileSync(at, 'utf8').replace(/^\uFEFF/, '') : null;
};

const isLink = pack => stat(path.join(packDir(pack), FLOW)).isSymbolicLink();
// The text as a person reads it in the picture: "\u0430" and "\/" are letters there, and any run of spaces is one. Lines stay where they are.
export const plainFlow = text => text.replace(/\\(?:u([0-9a-fA-F]{4})|([^\n]))/g, (_, code, sign) => {
  const said = code ? String.fromCharCode(parseInt(code, 16)) : 'bfnrt'.includes(sign) ? ' ' : sign;
  return /[\p{Cc}\u2028\u2029]/u.test(said) ? ' ' : said;
}).replace(/(?:(?!\n)[\p{C}\s])+/gu, ' ');

// { order: whether the pack has a description, steps, routes, problems, loose, links }
// problems – what is wrong, each with its line, and the skill when the pack does not have it; with any of them there are no steps to draw.
// loose – skills of the pack that no step names. links – who calls whom, from "needs", alone – the rest: all there is to show without a description.
// text: the description, when it is not the one that lies in the library; null: as if there were none.
export function flowOf(pack, text = textIn(pack)) {
  const { skills } = config.packs[pack];
  const names = [...new Set(skills.map(nameOf))];
  const links = names.map(name => [name, [...new Set(skills.filter(k => nameOf(k) === name).flatMap(k => config.needs?.[k] ?? []).map(nameOf))]]).filter(([, to]) => to.length);
  const linked = new Set(links.flat(2));
  const common = { links, alone: names.filter(n => !linked.has(n)), skills: names };
  // What the search for private things reads has to be what is drawn.
  if (text !== null && isLink(pack)) return { order: true, steps: [], routes: [], problems: [{ line: 1, step: null, text: L('this is a link, and a plain file is needed here', 'это ссылка, а нужен обычный файл') }], loose: [], ...common };
  if (text === null) return { order: false, steps: [], routes: [], problems: [], loose: [], ...common };
  const { steps, routes, problems } = read(text, new Set(names));
  const used = new Set(steps.flatMap(s => s?.skills ?? []));
  const loose = names.filter(n => !used.has(n));
  // A skill that nobody knows is often another one under a wrong name.
  const strange = problems.find(p => p.skill);
  if (strange && loose.length) strange.text += L(`. No step names ${loose.join(', ')}`, `. Ни в одном шаге нет: ${loose.join(', ')}`);
  return { order: true, steps: problems.length ? [] : steps, routes: problems.length ? [] : routes, problems, loose, ...common };
}

// "flow.json:12, step 3 “Review”: …"
export const problemText = ({ line, step, text }) => `${FLOW}:${line}${step ? `, ${step}` : ''}: ${text}`;

function read(text, names) {
  const problems = [];
  const none = { steps: [], routes: [], problems };
  if (text.length > LIMITS.file) return problems.push({ line: 1, step: null, text: L('too big for a description', 'слишком большой для описания') }), none;
  let flow;
  let at;
  try {
    flow = JSON.parse(text);
    at = places(text);
  } catch (e) {
    if (e.deep) return problems.push({ line: lineOf(text, e.wrong), step: null, text: L('nested too deep', 'слишком глубокая вложенность') }), none;
    problems.push({ line: lineOf(text, wrongAt(text)), step: null, text: L(`not JSON: ${visible(e.message)}`, `это не JSON: ${visible(e.message)}`) });
    return none;
  }
  const lines = where => lineOf(text, (at.get(where) ?? at.get(where.replace(/\.[^.]*$/, '')) ?? { start: 0 }).start);
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  // Everything about one step is said with its number and name.
  let step = null;
  const bad = (where, said, more) => problems.push({ line: lines(where), step, text: said, ...more });
  const known = (value, kind, where) => {
    if (!record(value)) return bad(where, L('an object in braces is expected here', 'здесь нужен объект в фигурных скобках')), false;
    for (const key of Object.keys(value)) if (!FIELDS[kind].includes(key)) bad(`${where ? `${where}.` : ''}${inPath(key)}`, L(`unknown field "${visible(key)}". Known: ${FIELDS[kind].join(', ')}`, `незнакомое поле "${visible(key)}". Есть: ${FIELDS[kind].join(', ')}`));
    return true;
  };
  const words = (value, where, limit = LIMITS.text) => {
    if (!known(value, 'text', where)) return null;
    const said = {};
    for (const lang of FIELDS.text) {
      said[lang] = typeof value[lang] === 'string' ? value[lang].replace(/[\p{C}\s]+/gu, ' ').trim() : '';
      if (!said[lang]) bad(where, L(`no text in "${lang}"`, `нет текста "${lang}"`));
      if (said[lang].length > limit) bad(`${where}.${lang}`, L(`longer than ${limit} characters, it will not fit the picture`, `длиннее ${limit} знаков, на рисунок не поместится`));
    }
    return said;
  };
  const idOf = (value, where, taken) => {
    if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(value) || value.length > LIMITS.id) bad(where, L('"id" is a short name of Latin letters, digits and hyphens', '"id" – короткое имя из латинских букв, цифр и дефисов'));
    else if (taken.has(value)) bad(where, L(`"id" ${value} is taken already`, `"id" ${value} уже занят`));
    else taken.add(value);
    return value;
  };
  const list = (value, where, limit) => {
    if (!Array.isArray(value)) return bad(where, L('a list in square brackets is expected here', 'здесь нужен список в квадратных скобках')), [];
    if (value.length > limit) bad(where, L(`more than ${limit}, the picture will not be readable`, `больше ${limit}, рисунок будет не прочесть`));
    return value;
  };

  if (!known(flow, 'flow', '')) return none;
  if (flow.format > FORMAT) return bad('format', L('written for a newer version of the program. Update it: skl upgrade --apply', 'записано для более новой программы. Обнови свою: skl upgrade --apply')), none;
  if (flow.format !== FORMAT) bad('format', L(`"format": ${FORMAT} is missing`, `нет "format": ${FORMAT}`));
  const routeIds = new Set();
  const routes = (flow.routes === undefined ? [] : list(flow.routes, 'routes', LIMITS.routes)).map((r, i) => {
    const where = `routes.${i}`;
    if (!known(r, 'route', where)) return null;
    return { id: idOf(r.id, `${where}.id`, routeIds), name: words(r.name, `${where}.name`, LIMITS.name), about: r.about === undefined ? null : words(r.about, `${where}.about`) };
  });
  const raw = list(flow.steps, 'steps', LIMITS.steps);
  if (Array.isArray(flow.steps) && !raw.length) bad('steps', L('no steps', 'нет шагов'));
  const ids = raw.map(s => s?.id);
  const goes = (s, route) => !Array.isArray(s?.routes) || s.routes.includes(route);
  const taken = new Set();
  const steps = raw.map((s, i) => {
    const where = `steps.${i}`;
    const called = s?.name?.[L('en', 'ru')];
    step = `${L('step', 'шаг')} ${i + 1}${typeof called === 'string' ? L(` “${visible(called)}”`, ` «${visible(called)}»`) : ''}`;
    if (!known(s, 'step', where)) return null;
    const jump = (value, field, fits, wrong) => {
      if (value === undefined) return null;
      const here = `${where}.${field}`;
      if (!known(value, 'jump', here)) return null;
      const to = ids.indexOf(value.to);
      if (value.to === undefined || to < 0) bad(`${here}.to`, L(`there is no step with "id" ${said(value.to)}`, `нет шага с "id" ${said(value.to)}`));
      else if (!fits(to)) bad(`${here}.to`, wrong);
      else {
        // On such a route the arrow would lead past it.
        const past = [...routeIds].filter(id => goes(s, id) && !goes(raw[to], id));
        if (past.length) bad(`${here}.to`, L(`step ${to + 1} is not on the route ${past.join(', ')}, and this step is`, `шаг ${to + 1} не на маршруте ${past.join(', ')}, а этот шаг на нём`));
      }
      return { to, when: words(value.when, `${here}.when`) };
    };
    if (!WHO.includes(s.who)) bad(`${where}.who`, L(`"who" says who does it: ${WHO.join(', ')}`, `"who" говорит, кто делает: ${WHO.join(', ')}`));
    const skills = [...new Set(s.skills === undefined ? [] : list(s.skills, `${where}.skills`, Infinity))];
    for (const name of skills) if (!names.has(name)) bad(`${where}.skills`, L(`the pack has no skill ${said(name)}`, `в паке нет скилла ${said(name)}`), { skill: said(name) });
    const on = s.routes === undefined ? null : [...new Set(list(s.routes, `${where}.routes`, Infinity))];
    for (const id of on ?? []) if (!routeIds.has(id)) bad(`${where}.routes`, L(`there is no route with "id" ${said(id)}`, `нет маршрута с "id" ${said(id)}`));
    if (on && !on.length) bad(`${where}.routes`, L('no route goes through this step. For all routes leave the field out', 'через шаг не идёт ни один маршрут. Для всех маршрутов убери это поле'));
    return {
      id: idOf(s.id, `${where}.id`, taken),
      name: words(s.name, `${where}.name`, LIMITS.name),
      who: s.who,
      skills,
      if: s.if === undefined ? null : words(s.if, `${where}.if`),
      routes: on && on.length < routeIds.size ? on : null,
      next: jump(s.next, 'next', to => to > i, L('"next" leads to a later step. The way back is "back"', '"next" ведёт к одному из следующих шагов. Возврат – это "back"')),
      back: jump(s.back, 'back', to => to < i, L('"back" leads to an earlier step. The way forward is "next"', '"back" ведёт к одному из прежних шагов. Переход вперёд – это "next"')),
    };
  });
  // Each step that is led to has a line of its own beside the cards.
  step = null;
  const targets = new Set(steps.flatMap(s => ['next', 'back'].filter(kind => s?.[kind]).map(kind => `${kind} ${s[kind].to}`)));
  if (targets.size > LIMITS.jumps) bad('steps', L(`"next" and "back" lead to ${targets.size} different steps, more than ${LIMITS.jumps} lines are not readable`, `"next" и "back" ведут к ${targets.size} разным шагам, больше ${LIMITS.jumps} линий не прочесть`));
  return { steps, routes, problems };
}

const said = value => visible(typeof value === 'string' ? value : JSON.stringify(value) ?? 'undefined');
const lineOf = (text, at) => text.slice(0, at).split('\n').length;

// Where each value of a JSON text stands: "steps.2.skills" → { start, end }. Stops with { wrong } where the text is not JSON:
// Node.js itself does not always tell the place.
const DEEP = 100;
// A dot in a key is not a step of the path.
const inPath = key => String(key).replaceAll('.', '\0');
function places(text) {
  const at = new Map();
  let i = 0;
  const next = (what, needed = true) => {
    what.lastIndex = i;
    const found = what.exec(text)?.[0];
    if (found === undefined && needed) throw { wrong: i };
    i += found?.length ?? 0;
    return found;
  };
  const space = () => next(/[ \t\n\r]*/y);
  const string = () => JSON.parse(next(/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y));
  const value = (where, depth = 0) => {
    if (depth > DEEP) throw { wrong: i, deep: true };
    space();
    const start = i;
    const open = next(/[{[]/y, false);
    if (open) {
      const close = open === '{' ? /\}/y : /\]/y;
      space();
      for (let n = 0; n || !next(close, false); n += 1) {
        const key = open === '{' ? string() : n;
        if (open === '{') space(), next(/:/y), space();
        value(where ? `${where}.${inPath(key)}` : inPath(key), depth + 1);
        space();
        if (next(close, false)) break;
        next(/,/y);
        space();
      }
    } else if (text[i] === '"') string();
    else next(/(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\w.])/y);
    at.set(where, { start, end: i });
  };
  value('');
  space();
  if (i < text.length) throw { wrong: i };
  return at;
}
function wrongAt(text) {
  try {
    places(text);
  } catch ({ wrong }) {
    // At the very end it is the last line with something in it that lacks its end.
    return Math.min(wrong, text.trimEnd().length);
  }
  return 0;
}

// The list of the pack has changed: what the order says about its skills follows. called: old name → new one, for a rename.
// Returns where the skills that left stood, for welcome(): order – the skills of the step before that.
export function follow(pack, before, called = new Map()) {
  const now = new Set((config.packs[pack]?.skills ?? []).map(nameOf));
  const gone = new Set(before.map(nameOf).filter(name => !now.has(name)));
  const left = [];
  if (gone.size)
    edit(pack, (skills, step) => {
      skills.forEach((name, at) => gone.has(name) && !called.has(name) && left.push({ name, step, at, order: skills }));
      return skills.flatMap(s => (!gone.has(s) ? [s] : called.has(s) ? [called.get(s)] : []));
    });
  return left;
}
// A removed skill has come back to the pack: it takes its places in the order again, in the steps that are still there.
export function welcome(pack, places) {
  edit(pack, (skills, step) => {
    return places.filter(p => p.step === step).reduce(putBack, skills);
  });
}
// Beside the neighbour it had: others may have left the step or returned to it meanwhile. An older record knows the number only.
export function putBack(skills, { name, at, order = [] }) {
  if (skills.includes(name)) return skills;
  const mine = order.indexOf(name);
  const before = order.slice(0, Math.max(mine, 0)).findLast(n => skills.includes(n));
  const after = order.slice(mine + 1).find(n => skills.includes(n));
  const to = before ? skills.indexOf(before) + 1 : after ? skills.indexOf(after) : Math.min(at, skills.length);
  return [...skills.slice(0, to), name, ...skills.slice(to)];
}

// The lists of skills in the text: { text, steps, at, stays }. stays: why the program does not touch this file. null when there is nothing to read.
function lists(pack) {
  const text = textIn(pack);
  if (text === null) return null;
  try {
    const { steps, format } = JSON.parse(text);
    if (!Array.isArray(steps)) return null;
    const stays = isLink(pack) ? L('it is a link', 'это ссылка') : format > FORMAT ? L('it is written for a newer version of the program', 'он записан для более новой программы') : null;
    return { text, steps, at: places(text), stays };
  } catch {
    return null;
  }
}
// What a pack says when these skills leave it or get another name. null – its order does not name them.
export function aftermath(pack, names) {
  const found = lists(pack);
  const named = names.filter(name => found?.steps.some(s => Array.isArray(s?.skills) && s.skills.includes(name)));
  if (!named.length) return null;
  const file = `${PACKS}/${pack}/${FLOW}`;
  return found.stays
    ? { file, follows: false, text: L(`${file} stays as it is: ${found.stays}. It names ${named.join(', ')}, correct it yourself`, `${file} не изменится: ${found.stays}. В нём назван ${named.join(', ')}, исправь его сам`) }
    : { file, follows: true };
}

// Only the lists of skills are written anew, the rest of the text stays as the person has it.
function edit(pack, change) {
  const found = lists(pack);
  if (!found || found.stays) return;
  const { text, steps, at } = found;
  let next = text;
  for (const [i, step] of [...steps.entries()].reverse()) {
    const skills = step?.skills;
    if (!Array.isArray(skills)) continue;
    const list = [...new Set(change(skills, step.id))];
    if (list.length === skills.length && list.every((s, n) => s === skills[n])) continue;
    const { start, end } = at.get(`steps.${i}.skills`);
    next = `${next.slice(0, start)}[${list.map(s => JSON.stringify(s)).join(', ')}]${next.slice(end)}`;
  }
  if (next === text) return;
  const dir = draft(pack, packDir(pack));
  fs.writeFileSync(path.join(dir, FLOW), next);
  stagePack(pack, dir);
}

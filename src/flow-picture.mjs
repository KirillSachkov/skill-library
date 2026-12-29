// Draws what src/flow.mjs has read: one picture for the panel, the tab in Herdr and README of a published pack.
// It is made for a phone: 360 units wide, a step under a step, every word inside its own card, so nothing runs into anything.
// Colours and sizes are written in the elements themselves: GitHub, a browser and the window of Herdr all draw them alike.
export const WIDTH = 360;

const THEMES = {
  light: { back: '#ffffff', card: '#f6f6f7', line: '#d3d5da', path: '#a3a7b0', text: '#1b1c1f', dim: '#5a5f69', chip: '#ffffff', agent: '#b03a08', subagent: '#1a5fb4', person: '#1c7036', warn: '#b3261e', on: '#ffffff' },
  dark: { back: '#17181b', card: '#222327', line: '#3a3c42', path: '#6b6f78', text: '#ececee', dim: '#a5a9b2', chip: '#2e3036', agent: '#ff9d6b', subagent: '#82b8ff', person: '#6fd58c', warn: '#ff9c93', on: '#17181b' },
};
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Inter, Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'JetBrains Mono', 'DejaVu Sans Mono', monospace";

const WORDS = {
  en: {
    who: { agent: 'Agent', subagent: 'Subagent', person: 'You' },
    if: 'If', back: n => `Back to step ${n}`, next: n => `Straight to step ${n}`, only: n => (n > 1 ? 'Only on the routes' : 'Only on the route'), except: n => (n > 1 ? 'On every route but' : 'Not on the route'), routes: 'Routes', loose: 'Called when needed', order: 'The order of work',
    links: 'These are links, not an order of work', about: 'An arrow means that a skill calls another one and does not work without it', calls: 'calls', alone: 'On their own', none: 'The skills of this pack do not call each other',
  },
  ru: {
    who: { agent: 'Агент', subagent: 'Субагент', person: 'Ты' },
    if: 'Если', back: n => `Назад к шагу ${n}`, next: n => `Сразу к шагу ${n}`, only: n => (n > 1 ? 'Только на маршрутах' : 'Только на маршруте'), except: n => (n > 1 ? 'Кроме маршрутов' : 'Кроме маршрута'), routes: 'Маршруты', loose: 'Зовут по случаю', order: 'Порядок работы',
    links: 'Это связи, а не порядок работы', about: 'Стрелка значит: скилл зовёт другой и без него не работает', calls: 'зовёт', alone: 'Сами по себе', none: 'Скиллы этого пака друг друга не зовут',
  },
};
export const flowWords = lang => WORDS[lang];

const esc = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`).replace(/[\p{Cc}]/gu, ' ');

// The font of the reader is not known here, so a line is taken a little wider than in any of them.
const WIDE = [[/[ilIj.,:;'’|!()[\]]/, 0.33], [/[ftr\-–"«»/]/, 0.44], [/\s/, 0.3], [/[MWЖШЩЮФ@—%]/, 1.08], [/[mwМЫжшщюфмы]/, 0.95], [/[A-ZА-ЯЁ]/, 0.76], [/[a-zа-яё0-9]/, 0.6]];
const letter = c => WIDE.find(([fits]) => fits.test(c))?.[1] ?? 1.05;
const widthOf = (text, size, bold) => [...text].reduce((sum, c) => sum + letter(c), 0) * size * (bold ? 1.05 : 1);
const MONO_WIDE = 0.63;

function wrap(text, size, width, bold) {
  const lines = [''];
  // A dash does not begin a line.
  for (const word of text.replace(/ (?=[–—-] )/g, '\u00a0').split(' ')) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (widthOf(next, size, bold) <= width) {
      lines[lines.length - 1] = next;
      continue;
    }
    if (lines.at(-1)) lines.push('');
    // A word longer than a line is broken where the line ends.
    for (const c of word) {
      if (lines.at(-1) && widthOf(lines.at(-1) + c, size, bold) > width) lines.push('');
      lines[lines.length - 1] += c;
    }
  }
  return lines;
}

// A column of texts and skills. Everything put into it moves its lower end down.
function column(x, y, width, c) {
  const out = [];
  const self = {
    get y() {
      return y;
    },
    out,
    skip: n => ((y += n), self),
    text(words, { size = 13, color = c.dim, bold = false, height = size * 1.36 } = {}) {
      for (const line of wrap(words, size, width, bold)) {
        out.push(`<text x="${x}" y="${round(y + size * 0.98)}" font-family="${SANS}" font-size="${size}"${bold ? ' font-weight="600"' : ''} fill="${color}">${esc(line)}</text>`);
        y += height;
      }
      return self;
    },
    skills(names) {
      let at = x;
      let tall = 0;
      for (const name of names) {
        const chip = chipOf(name, width);
        if (at > x && at + chip.width > x + width) (at = x), (y += tall + 4), (tall = 0);
        out.push(chip.at(at, y, c));
        at += chip.width + 6;
        tall = Math.max(tall, chip.height);
      }
      y += tall;
      return self;
    },
  };
  return self;
}
const round = n => Math.round(n * 10) / 10;

function chipOf(name, room) {
  const size = 12.5;
  const fits = Math.floor((room - 16) / (size * MONO_WIDE));
  // A long name goes on in the next line, after a hyphen where there is one: the picture is the only place where README shows it.
  const lines = [];
  for (let rest = name; rest; rest = rest.slice(lines.at(-1).length)) {
    const cut = rest.slice(0, fits).lastIndexOf('-') + 1;
    lines.push(rest.length <= fits ? rest : rest.slice(0, cut || fits));
  }
  const width = round(Math.max(...lines.map(l => l.length)) * size * MONO_WIDE + 16);
  const height = 24 + 16 * (lines.length - 1);
  return {
    width,
    height,
    at: (x, y, c) => `<g data-skill="${esc(name)}"><rect x="${round(x)}" y="${round(y)}" width="${width}" height="${height}" rx="6" fill="${c.chip}" stroke="${c.line}"/>${lines.map((l, i) => `<text x="${round(x + 8)}" y="${round(y + 16.3 + 16 * i)}" font-family="${MONO}" font-size="${size}" fill="${c.text}">${esc(l)}</text>`).join('')}</g>`,
  };
}

const EDGE = 12;
const NODE = 26;
const LEFT = 48;
const PAD = 12;
const LANE = 11;

// lang, theme: "light" or "dark". route: the id of a route to show, the steps past it are dimmed. Without it all of them stand alike.
export function drawFlow(flow, { lang = 'en', theme = 'light', route = null } = {}) {
  const c = THEMES[theme];
  const w = WORDS[lang];
  const { body, height, label } = flow.order ? order(flow, { lang, c, w, route }) : links(flow, { c, w });
  return `<svg xmlns="http://www.w3.org/2000/svg" data-skl="flow" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img" aria-label="${esc(label)}"><rect width="${WIDTH}" height="${height}" rx="12" fill="${c.back}"/>${body.join('')}</svg>\n`;
}

// The shorter of two ways to say it: the routes a step is on, or those that pass it by.
export function routesOf({ routes }, step, lang) {
  const w = WORDS[lang];
  const [on, off] = [true, false].map(is => routes.filter(r => step.routes.includes(r.id) === is).map(r => r.name[lang]));
  return off.length < on.length ? `${w.except(off.length)}: ${off.join(', ')}` : `${w.only(on.length)}: ${on.join(', ')}`;
}
export const flowLabel = (flow, lang) => `${WORDS[lang].order}: ${flow.steps.map((s, i) => `${i + 1}. ${s.name[lang]}${s.skills.length ? ` (${s.skills.join(', ')})` : ''}`).join(' → ')}`;

function order(flow, { lang, c, w, route }) {
  const { steps, routes, loose } = flow;
  const on = s => !route || !s.routes || s.routes.includes(route);
  // Jumps to one step share a line beside the cards. The lines are told apart before the cards get their width.
  const jumps = [];
  steps.forEach((s, from) => {
    for (const kind of ['back', 'next']) if (s[kind]) {
      const { to } = s[kind];
      const known = jumps.find(j => j.kind === kind && j.to === to);
      if (known) known.from.push(from);
      else jumps.push({ kind, to, from: [from] });
    }
  });
  const spans = jumps.map(j => ({ ...j, first: Math.min(j.to, ...j.from), last: Math.max(j.to, ...j.from) })).sort((a, b) => a.last - a.first - (b.last - b.first));
  const lanes = [];
  for (const j of spans) {
    let n = lanes.findIndex(taken => taken.every(t => t.last < j.first || t.first > j.last));
    if (n < 0) n = lanes.push([]) - 1;
    lanes[n].push(j);
    j.lane = n;
  }
  const right = WIDTH - EDGE - (lanes.length ? lanes.length * LANE + 3 : 0);

  const body = [];
  const head = column(EDGE + 2, EDGE + 2, WIDTH - 2 * EDGE - 4, c);
  if (routes.length) {
    head.text(w.routes, { size: 12, bold: true });
    for (const r of routes) {
      const said = r.about ? `${r.name[lang]} – ${r.about[lang]}` : r.name[lang];
      head.skip(2).text(said, { color: !route || r.id === route ? c.text : c.dim, bold: r.id === route });
    }
    head.skip(12);
  }
  body.push(...head.out);

  let y = head.y;
  const at = steps.map((s, i) => {
    const top = y;
    const inside = column(LEFT + PAD, top + PAD - 1, right - LEFT - 2 * PAD, c);
    inside.text(w.who[s.who], { size: 12, color: c[s.who], bold: true }).skip(1).text(s.name[lang], { size: 15, color: c.text, bold: true });
    if (s.if) inside.skip(2).text(`${w.if} ${s.if[lang]}`);
    if (s.skills.length) inside.skip(7).skills(s.skills);
    const marks = {};
    for (const [kind, color] of [['next', c.text], ['back', c.warn]]) if (s[kind]) {
      inside.skip(6);
      marks[kind] = inside.y + 8;
      inside.text(`${w[kind](s[kind].to + 1)}: ${s[kind].when[lang]}`, { color });
    }
    if (s.routes) inside.skip(4).text(routesOf(flow, s, lang), { size: 12 });
    y = inside.y + PAD - 1;
    const active = on(s);
    const card = `<rect x="${LEFT}" y="${round(top)}" width="${right - LEFT}" height="${round(y - top)}" rx="10" fill="${c.card}" stroke="${route && active ? c[s.who] : c.line}"/>`;
    const number = `<circle cx="${NODE}" cy="${round(top + 24)}" r="12" fill="${c[s.who]}"/><text x="${NODE}" y="${round(top + 28.4)}" text-anchor="middle" font-family="${SANS}" font-size="12.5" font-weight="600" fill="${c.on}">${i + 1}</text>`;
    const place = { top, node: top + 24, marks, active, svg: `<g data-step="${esc(s.id)}"${active ? '' : ' opacity="0.35"'}>${card}${number}${inside.out.join('')}</g>` };
    y += 14;
    return place;
  });

  // The way down: from a number to the next one that is on the route.
  const active = at.filter(p => p.active);
  active.slice(1).forEach((p, i) => {
    const [from, to] = [active[i].node + 12, p.node - 14];
    body.push(`<path d="M${NODE} ${round(from)}V${round(to)}" stroke="${c.path}" stroke-width="2" fill="none"/>${arrow(NODE, to + 1, 'down', c.path)}`);
  });
  // A dimmed number would let the line show through.
  body.push(...at.filter(p => !p.active).map(p => `<circle cx="${NODE}" cy="${round(p.node)}" r="12" fill="${c.back}"/>`), ...at.map(p => p.svg));
  for (const j of spans) {
    const from = j.from.filter(i => at[i].active);
    const shown = from.length > 0 && at[j.to].active;
    const x = right + 5 + j.lane * LANE + LANE / 2;
    const color = j.kind === 'back' ? c.warn : c.path;
    const ends = (shown ? from : j.from).map(i => at[i].marks[j.kind]);
    // Two lines that come to one card from above and from below keep apart.
    const target = at[j.to].top + (j.kind === 'back' ? 30 : 16);
    const far = j.kind === 'back' ? Math.max(...ends) : Math.min(...ends);
    body.push(`<g fill="none" stroke="${color}" stroke-width="1.5"${shown ? '' : ' opacity="0.25"'}${j.kind === 'back' ? ' stroke-dasharray="4 3"' : ''}>${ends.map(e => `<path d="M${right} ${round(e)}H${x}"/>`).join('')}<path d="M${x} ${round(far)}V${round(target)}H${right + 5}"/></g>`);
    body.push(`<g${shown ? '' : ' opacity="0.25"'}>${arrow(right + 1, target, 'left', color)}</g>`);
  }

  const foot = column(EDGE + 2, y + 2, WIDTH - 2 * EDGE - 4, c);
  if (loose.length) foot.text(w.loose, { size: 12, bold: true }).skip(5).skills(loose).skip(6);
  body.push(...foot.out);
  return { body, height: Math.ceil(foot.y + EDGE - 6), label: flowLabel(flow, lang) };
}

const arrow = (x, y, to, color) => `<path d="${to === 'down' ? `M${x - 4.5} ${round(y - 6)}L${x + 4.5} ${round(y - 6)}L${x} ${round(y)}Z` : `M${x + 6} ${round(y - 4)}L${x + 6} ${round(y + 4)}L${x} ${round(y)}Z`}" fill="${color}"/>`;

// Without a description of the order: who calls whom, and it is said that this is not an order.
function links({ links: calls, alone }, { c, w }) {
  const body = [];
  const wide = WIDTH - 2 * EDGE - 4;
  const head = column(EDGE + 2, EDGE + 2, wide, c).text(w.links, { size: 14, color: c.text, bold: true }).skip(2).text(calls.length ? w.about : w.none, { size: 12.5 }).skip(10);
  body.push(...head.out);
  let y = head.y;
  for (const [name, to] of calls) {
    const top = y;
    const inside = column(EDGE + PAD, top + PAD, wide - 2 * PAD, c).skills([name]);
    const start = inside.y;
    for (const callee of to) {
      const line = column(EDGE + PAD + 86, inside.y + 8, wide - 2 * PAD - 86, c).skills([callee]);
      const middle = inside.y + 20;
      body.push(`<path d="M${EDGE + PAD + 14} ${round(start)}V${round(middle)}H${EDGE + PAD + 76}" stroke="${c.path}" stroke-width="1.5" fill="none"/>${arrowRight(EDGE + PAD + 82, middle, c.path)}<text x="${EDGE + PAD + 22}" y="${round(middle - 5)}" font-family="${SANS}" font-size="12" fill="${c.dim}">${w.calls}</text>`);
      inside.out.push(...line.out);
      inside.skip(line.y - inside.y);
    }
    y = inside.y + PAD;
    body.unshift(`<rect x="${EDGE}" y="${round(top)}" width="${WIDTH - 2 * EDGE}" height="${round(y - top)}" rx="10" fill="${c.card}" stroke="${c.line}"/>`);
    body.push(...inside.out);
    y += 10;
  }
  const foot = column(EDGE + 2, y + 2, wide, c);
  if (alone.length) (calls.length ? foot.text(w.alone, { size: 12, bold: true }).skip(5) : foot).skills(alone).skip(6);
  body.push(...foot.out);
  return { body, height: Math.ceil(foot.y + EDGE - 6), label: `${w.links}. ${calls.map(([a, b]) => `${a} → ${b.join(', ')}`).join('; ')}` };
}
const arrowRight = (x, y, color) => `<path d="M${x - 6} ${round(y - 4)}L${x - 6} ${round(y + 4)}L${x} ${round(y)}Z" fill="${color}"/>`;

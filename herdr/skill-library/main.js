// The Skills tab in Herdr: the skills of the thread's project, the global ones and the whole library – what stands where, what waits for a person, and one skill with its text.
// src/herdr/ask.mjs of the program answers and acts; herdr-kit tells which thread is on screen and takes requests to open a file or to write into the message field
// (its docs/architecture.md, "Tabs of other mods"). shelf.js knows what it all means.
import { div, View } from 'gpui-kit';
import { h_flex, v_flex, Input, InputState, ScrollHandle, Scrollbar, TextView } from 'gpui-base';
import { checking, exec, home, layout, nextCommand, notify, run, setShared, settings, shared, theme, window } from 'herdr';
import { box, button, dot, empty, icon, iconButton, knob, quiet, spinner, waits } from './parts.js';
import place from './place.js';
import { answers, askMerge, call, catalogue, comes, differs, folderIn, found, GLOBAL, globalOf, groups, loose, many, news, packs, placeOf, searched, skillOf, standsIn, stuck, titleOf, useOf, waiting } from './shelf.js';
import { count, L, speak } from './words.js';

const SELF = 'skill-library';
// How old what is on screen may be: skills change without a word, by an agent or in an editor.
const FRESH = 4000;
// How long an answer that takes a text away waits for its second press.
const SURE = 4000;
// Lines of a comparison shown at most, and authors of a large library that start folded.
const LINES = 400;
const LARGE = 150;
const LONG = 5 * 60 * 1000;

const node = (id, n = layout()) => (n?.id === id ? n : (n?.children ?? []).map(c => node(id, c)).find(Boolean));
const shown = () => window()?.active !== false && window()?.visible !== false && !node('panel')?.hidden && node('panel-body')?.active === SELF;
const say = (title, body = '', level = 'warning') => notify({ title, body, level });
// To herdr-kit: { what: "file", row: { path } } or { what: "words", row: { text, first } }.
const please = (what, row) => {
  setShared('kit.do', { what, row, at: Math.max(Date.now(), (shared('kit.do')?.at ?? 0) + 1) });
  run('kit.do');
};
const openFile = path => please('file', { path });
// Not sent: the person may want to add a word. first: a command, it stands before what is written there.
const tell = (text, first = false) => please('words', { text, first });

async function ask(question, data = {}, timeout = 30000) {
  const line = [place.ask, JSON.stringify({ ask: question, ...data })];
  let out;
  try {
    // The Node.js the tab was put with may be gone after an update.
    out = await exec(place.node, line, { timeout }).catch(() => exec('node', line, { timeout }));
  } catch {
    throw new Error(L('The program does not answer. Put the tab in anew: skl herdr --apply', 'Программа не отвечает. Поставь вкладку заново: skl herdr --apply'));
  }
  let answer;
  try {
    answer = JSON.parse(out.stdout);
  } catch {
    throw new Error(out.stderr.trim().split('\n').at(-1) || L('The program did not answer', 'Программа не ответила'));
  }
  if (answer.error) throw new Error(answer.error);
  return answer;
}
// Folders looked at before: shown at once, read anew right after.
const seen = new Map();

export default class SkillLibrary extends View {
  init(_props, cx) {
    this.cx = cx;
    this.list = ScrollHandle.new();
    this.scroll = ScrollHandle.new();
    // tab: "here", "global" or "all". other: a project chosen by hand in place of the thread's, choosing: the list of them is open.
    Object.assign(this, { tab: 'here', led: false, other: null, choosing: false, page: null, trail: [], data: null, error: null, folder: undefined, asked: 0 });
    this.open = new Set();
    this.texts = new Map();
    this.diffs = new Map();
    // What is being done, and how a switch stands until the library has said so.
    this.busy = new Set();
    this.wishes = new Map();
    this.field();
    if (checking()) return;
    cx.timer.every(500, cx => {
      if (shown() && Date.now() - this.asked > FRESH) this.look(cx);
    });
    cx.spawn(async cx => {
      for (;;) {
        if ((await nextCommand()) !== 'close') continue;
        if (this.page) this.back();
        else run('layout.hide', { id: 'panel' });
        cx.notify();
      }
    });
  }

  // The hint in a field is given once, so another language takes another field.
  field() {
    this.search = InputState.new({ placeholder: L('Find a skill', 'Найти скилл') });
    this.search.on('change', (_e, cx) => {
      this.list.scroll_to_item(0);
      cx.notify();
    });
  }

  // --- What is known

  get s() {
    return this.data?.library ?? null;
  }
  // anew: something was done, so what is on screen does not count.
  async look(cx, anew = false) {
    const { folder } = this;
    if (folder === undefined || (this.asking && !anew)) return;
    this.asked = Date.now();
    this.asking = true;
    try {
      const answer = await ask('look', { folder, ...(!anew && this.data?.stamp && { have: this.data.stamp }) });
      if (folder !== this.folder) return;
      const fresh = !answer.same || this.error;
      if (!answer.same) {
        this.data = answer;
        if (speak(answer.lang)) this.field();
        seen.set(folder, answer);
        this.diffs.clear();
        this.texts.clear();
      }
      this.error = null;
      if (fresh) cx.notify();
    } catch (e) {
      if (folder === this.folder && e.message !== this.error) {
        this.error = e.message;
        cx.notify();
      }
    } finally {
      this.asking = false;
      this.asked = Date.now();
    }
  }
  // key: what turns while it goes on. done: takes the answer.
  do(key, question, data, done) {
    if (this.busy.has(key)) return;
    this.busy.add(key);
    this.sure = null;
    this.cx.spawn(async cx => {
      try {
        const answer = await ask(question, data, LONG);
        // What is on screen after this is the new state, to press once more.
        if (answer.stale?.length) say(L('The files have changed meanwhile', 'Файлы тем временем изменились'), L('Look once more and press again', 'Посмотри ещё раз и нажми снова'));
        done?.(answer);
      } catch (e) {
        say(L('It did not work', 'Не получилось'), e.message);
      }
      await this.look(cx, true);
      this.busy.delete(key);
      this.wishes.delete(key);
      cx.notify();
    });
  }
  act(key, action, data, done) {
    this.do(key, 'act', { action, with: data }, done);
  }
  turn(at, item, on) {
    const key = `${at.id}/${item}`;
    if (this.busy.has(key)) return;
    this.wishes.set(key, on);
    this.do(key, 'turn', { target: at.id, item, on });
  }
  wished(at, item, now) {
    return this.wishes.get(`${at.id}/${item}`) ?? now;
  }

  // --- Ways

  show(x, from = null) {
    if (from) this.trail.push(from);
    else this.trail = [];
    this.page = x;
    this.sure = null;
    this.scroll.scroll_to_item(0);
  }
  back() {
    this.page = this.trail.pop() ?? null;
    this.sure = null;
  }
  go(tab) {
    Object.assign(this, { tab, led: false, choosing: false, page: null, trail: [] });
    this.list.scroll_to_item(0);
  }
  fold(key) {
    if (!this.open.delete(key)) this.open.add(key);
  }

  render(cx) {
    const t = theme();
    // Which thread is on screen, as herdr-kit tells it: { cwd, agent, chat, pane } or { away }.
    const here = shared('kit.here');
    if (here?.away) return empty(t, L('Skills of another computer are not shown here', 'Скиллы другого компьютера здесь не показываются'));
    this.here = here ?? null;
    const folder = here?.cwd ?? null;
    if (here && folder !== this.folder) {
      Object.assign(this, { folder, error: null, other: null, choosing: false, page: null, trail: [], asked: 0 });
      this.open.clear();
      if (this.led) this.tab = 'here';
      this.led = false;
      // The library is one for all folders: until this one is read it stands as it was.
      this.data = seen.get(folder) ?? (this.s ? { library: this.s, stamp: null, here: null, at: null } : null);
    }
    const { s } = this;
    const at = this.data?.at;
    this.linked = Boolean(at && at.top !== at.project);
    this.mine = s && at ? placeOf(s, this.linked ? at.project : folder, home()) : null;
    this.place = (this.other && s?.targets.find(p => p.id === this.other)) || this.mine;
    // led: it was not the person who went there.
    if (this.data && !at && this.data.stamp && this.tab === 'here' && !this.place) Object.assign(this, { tab: 'global', led: true });
    return v_flex().id('skl').size_full().min_h(0).text_size(13).text_color(t.foreground).font_family(shared('kit.font')?.ui ?? 'Geist').key_context('SkillLibrary')
      .on_key_down((e, cx) => {
        if (e.key !== 'escape') return;
        if (this.page) this.back();
        else if (this.search.value()) this.search.set_value('');
        else if (this.choosing) this.choosing = false;
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(this.page && s ? this.skill(t, s) : this.lists(t, s));
  }

  // --- The lists

  lists(t, s) {
    const all = globalOf(s);
    const text = this.search.value().trim();
    const project = this.place || this.data?.at;
    const name = this.place ? titleOf(this.place) : (this.data?.at?.project ?? '').split('/').at(-1);
    const several = (s?.targets.length ?? 0) > 2 || (s?.targets.length === 2 && !this.mine);
    const tab = (id, label, n, more) =>
      h_flex().id(`skl-tab-${id}`).h(26).px(9).gap(5).min_w(0).items_center().rounded(7).cursor_pointer().text_color(this.tab === id ? t.foreground : t.dim)
        .when(this.tab === id, el => el.bg(t.selected)).hover(x => x.text_color(t.foreground))
        .on_click((_e, cx) => {
          if (this.tab === id && more) this.choosing = !this.choosing;
          else this.go(id);
          cx.notify();
        })
        .child(div().min_w(0).truncate().child(label))
        .children(n == null ? [] : [div().flex_none().text_size(11.5).text_color(t.dim).child(String(n))])
        .children(more ? [icon('chevron-down', 11).text_color(t.dim)] : []);
    const items = !s ? [] : this.choosing ? this.projects(t, s, text) : this.tab === 'all' ? this.everything(t, s, text) : this.tab === 'global' ? this.standing(t, s, all, [], text) : this.project(t, s, text);
    const nothing = this.error ?? (!s || (this.tab === 'here' && !this.place && !this.data.here) ? '' : text ? L('Nothing found', 'Ничего не нашлось') : L('No skills here yet', 'Скиллов пока нет'));
    return [
      h_flex().h(42).flex_none().pl(8).pr(10).gap(2).items_center()
        .children(project ? [tab('here', name, this.place ? many(this.place) : this.data.here?.length, several).flex_shrink(1)] : [])
        .children(s ? [tab('global', L('Global', 'Глобальные'), many(all)).flex_none(), tab('all', L('Library', 'Библиотека'), s.skills.length).flex_none()] : [])
        .child(div().flex_1())
        .children(s ? [this.busy.has('panel') ? waits(t) : iconButton(t, 'skl-panel', 'open', L('Open the library in the browser', 'Открыть библиотеку в браузере'), () => this.do('panel', 'panel', {}))] : []),
      h_flex().h(30).mx(8).mb(6).px(8).gap(8).flex_none().items_center().rounded(7).bg(t.hover)
        .child(icon('search', 13).text_color(t.dim))
        .child(Input.new(this.search).flex_1().h(24).text_size(12.5).text_color(t.foreground))
        .children(text ? [iconButton(t, 'skl-clear', 'x', L('Clear', 'Очистить'), () => this.search.set_value(''), 12).size(20)] : []),
      items.length ? this.rolled('skl-list', this.list, items) : empty(t, nothing),
    ];
  }
  rolled(id, scroll, children) {
    return div().flex_1().min_h(0).relative()
      .child(v_flex().id(id).absolute().inset_0().overflow_y_scroll().track_scroll(scroll).px(8).pb(12).children(children.map(x => div().w_full().flex_none().child(x))))
      .child(Scrollbar.vertical(id).absolute().inset_0());
  }
  // The project of the thread, or the one chosen in its place.
  project(t, s, text) {
    if (this.place)
      return [
        // An agent in a worktree has the skills that were there when it was made; the library keeps the project's own folder.
        ...(this.linked && !this.other ? [div().w_full().px(8).pb(8).text_size(12).line_height('17px').text_color(t.dim).child(L('The thread is in a worktree. The library puts skills into the main folder of the project', 'Тред работает в worktree. Библиотека ставит скиллы в основную папку проекта'))] : []),
        ...this.standing(t, s, this.place, this.other || this.linked ? [] : this.data.here ?? [], text),
        ...(text ? [] : this.above(t, s)),
      ];
    if (!this.data?.here || !this.data.at) return [];
    return [
      this.card(t, h_flex().w_full().gap(10).items_center().child(div().flex_1().min_w(0).child(quiet(t, L('The library does not keep this project yet', 'Библиотека пока не ведёт этот проект'))))
        .child(this.working(t, 'join', L('Connect', 'Подключить'), true, () => this.act('join', 'projectAdd', { path: this.data.at.project })))),
      ...this.sections(t, searched(found(this.data.here, 'here', L('Only here', 'Только здесь')), text)),
      ...(text ? [] : this.above(t, s)),
    ];
  }
  // One place: what it waits for, its packs, its skills.
  standing(t, s, at, lying, text) {
    const out = [];
    if (!text) {
      const wait = waiting(at);
      const key = `sync/${at.id}`;
      if (wait.length)
        out.push(this.card(t, h_flex().w_full().gap(10).items_center().child(dot(t, key))
          .child(div().flex_1().min_w(0).truncate().child(L(`${count(wait.length, ['change waits', 'changes wait'], ['', '', ''])} for a sync`, `${count(wait.length, ['', ''], ['изменение ждёт', 'изменения ждут', 'изменений ждут'])} синхронизации`)))
          .child(this.working(t, key, L('Sync', 'Синхронизировать'), true, () => this.act(key, 'sync', { rows: wait.map(r => ({ target: at.id, name: r.name, fp: r.fp })) })))));
      for (const r of stuck(at)) out.push(this.card(t, this.question(t, at, r, true)));
      for (const c of s.clashes.filter(c => c.place === at.id || (at.id === GLOBAL && !c.place))) out.push(this.card(t, this.merge(t, c)));
      const list = packs(s, at);
      if (list.length) out.push(this.chips(t, at, list));
    }
    return [...out, ...this.sections(t, searched(groups(s, at, lying), text))];
  }
  // What stands globally, folded under the project's own.
  above(t, s) {
    const lines = groups(s, globalOf(s)).flatMap(g => g.lines);
    return lines.length ? this.sections(t, [{ id: 'all', title: L('Global', 'Глобальные'), lines, folded: true }]) : [];
  }
  everything(t, s, text) {
    const fresh = news(s);
    const out = [];
    if (!text) {
      for (const u of fresh) out.push(this.card(t, this.update(t, u)));
      if (!fresh.length && s.skills.some(x => x.author))
        out.push(h_flex().id('skl-check').h(28).px(8).gap(7).items_center().rounded(7).cursor_pointer().text_size(12.5).text_color(t.dim).hover(x => x.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => {
            this.act('check', 'updates', {}, ({ updates = [], failed = [] }) => {
              if (failed.length) say(L('Not everyone answered', 'Не все ответили'), failed.map(f => f.id ?? f.source ?? String(f)).join(', '));
              else if (!updates.length) say(L('Nothing new', 'Ничего нового'), L('You have the latest texts of all authors', 'У тебя последние тексты всех авторов'), 'info');
            });
            cx.notify();
          })
          .child(this.busy.has('check') ? spinner(12) : icon('reload', 12)).child(L('Check for updates', 'Проверить обновления')));
    }
    const list = catalogue(s).map(g => ({ ...g, folded: s.skills.length > LARGE }));
    return [...out, ...this.sections(t, searched(list, text), x => this.adder(t, s, x))];
  }
  // All projects of the library, to look at another one.
  projects(t, s, text) {
    return s.targets.filter(p => p.id !== GLOBAL && `${p.title} ${p.path ?? ''}`.toLowerCase().includes(text.toLowerCase())).map(p =>
      h_flex().id(`skl-place-${p.id}`).h(46).w_full().px(8).gap(9).items_center().rounded(7).cursor_pointer().when(p === this.place, el => el.bg(t.selected)).hover(x => x.bg(t.hover))
        .on_click((_e, cx) => {
          this.other = p === this.mine ? null : p.id;
          this.go('here');
          cx.notify();
        })
        .child(icon('folder', 14).text_color(t.dim))
        .child(v_flex().flex_1().min_w(0).child(div().truncate().child(p.title)).child(div().truncate().text_size(11.5).text_color(t.dim).child(p.path ?? L('Not on this computer', 'Нет на этом компьютере'))))
        .children(loose(p) ? [dot(t, p.id, L(`Waits for you: ${loose(p)}`, `Ждёт тебя: ${loose(p)}`))] : [])
        .child(div().flex_none().text_size(12).text_color(t.dim).child(String(many(p)))));
  }

  // --- Parts of the lists

  sections(t, list, side) {
    return list.flatMap(g => {
      const key = `${this.tab}/${g.id}`;
      const open = Boolean(g.folded) === this.open.has(key) || Boolean(this.search.value().trim());
      return [
        h_flex().id(`skl-group-${key}`).h(32).w_full().px(8).pt(6).gap(6).items_center().cursor_pointer().text_size(11.5).text_color(t.dim).hover(x => x.text_color(t.foreground))
          .on_click((_e, cx) => {
            this.fold(key);
            cx.notify();
          })
          .child(div().min_w(0).truncate().font_medium().child(g.title)).child(div().flex_none().child(String(g.lines.length))).child(icon(open ? 'chevron-down' : 'chevron-right', 11)),
        ...(open ? g.lines.map(x => this.line(t, `${key}/${x.key}`, x, side?.(x))) : []),
      ];
    });
  }
  line(t, key, x, side) {
    return h_flex().id(`skl-line-${key}`).h(46).w_full().px(8).gap(8).items_center().rounded(7).cursor_pointer().hover(s => s.bg(t.hover))
      .on_click((_e, cx) => {
        this.show(x);
        cx.notify();
      })
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().w_full().gap(6).items_center().child(div().min_w(0).truncate().child(x.name))
          .children(x.byName ? [div().id(`skl-hand-${key}`).flex_none().px(5).rounded(4).bg(t.hover).text_size(10.5).line_height('15px').text_color(t.dim).tooltip(L('Only you start it, the agent does not take it by itself', 'Запускаешь только ты, сам агент его не берёт')).child('/')] : []))
        .children(x.caption ? [div().w_full().truncate().text_size(11.5).text_color(t.dim).child(x.caption)] : []))
      .children(x.up ? [dot(t, key, x.up)] : [])
      .children(side ? [side] : []);
  }
  // Whether a skill of the library stands in the project on show, and the press that changes it.
  adder(t, s, x) {
    const at = this.place;
    if (at && this.busy.has(`${at.id}/${x.id}`)) return waits(t);
    const now = standsIn(s, at, x.id);
    if (now === 'global') return h_flex().id(`skl-global-${x.id}`).size(24).flex_none().items_center().justify_center().text_color(t.dim).tooltip(L('Stands globally', 'Стоит глобально')).child(icon('globe', 13));
    if (!at) return null;
    return now
      ? iconButton(t, `skl-drop-${x.id}`, 'check', L(`Remove from ${titleOf(at)}`, `Убрать: ${titleOf(at)}`), () => this.turn(at, x.id, false)).text_color(t.foreground)
      : iconButton(t, `skl-add-${x.id}`, 'plus', L(`Add to ${titleOf(at)}`, `Добавить: ${titleOf(at)}`), () => this.turn(at, x.id, true));
  }
  chips(t, at, list) {
    return h_flex().w_full().flex_wrap().gap(5).px(2).pt(2).pb(4).children(list.map(p => {
      const item = `pack:${p.id}`;
      const on = this.wished(at, item, p.on);
      const busy = this.busy.has(`${at.id}/${item}`);
      const n = L(count(p.n, ['skill', 'skills'], ['', '', '']), count(p.n, ['', ''], ['скилл', 'скилла', 'скиллов']));
      return h_flex().id(`skl-pack-${p.id}`).h(24).px(9).gap(5).flex_none().max_w(200).items_center().rounded(12).border_1().border_color(on ? t.selected : t.border).text_size(12).text_color(on ? t.foreground : t.dim).when(on, el => el.bg(t.selected))
        .tooltip(`${L('Pack', 'Пак')}: ${[p.when, n, p.above && L('stands globally', 'стоит глобально')].filter(Boolean).join(', ')}`)
        .when(!p.above && !busy, el => el.cursor_pointer().hover(x => x.text_color(t.foreground).border_color(t.input)).on_click((_e, cx) => {
          this.turn(at, item, !on);
          cx.notify();
        }))
        .children(busy ? [spinner(11)] : p.above ? [icon('globe', 11).text_color(t.dim)] : on ? [icon('check', 11)] : [])
        .child(div().min_w(0).truncate().child(p.id));
    }));
  }
  card(t, el) {
    return div().w_full().pb(6).child(box(t, el));
  }
  working(t, key, label, main, press) {
    return this.busy.has(key) ? h_flex().h(26).px(14).flex_none().items_center().text_color(t.dim).child(spinner(13)) : button(t, `skl-do-${key}`, label, main, press);
  }
  folded(t, key, label, opened) {
    return h_flex().id(`skl-fold-${key}`).h(20).gap(5).items_center().cursor_pointer().text_size(12).text_color(t.dim).hover(x => x.text_color(t.foreground))
      .on_click((_e, cx) => {
        this.fold(key);
        if (this.open.has(key)) opened?.(cx);
        cx.notify();
      })
      .child(icon(this.open.has(key) ? 'chevron-down' : 'chevron-right', 11)).child(label);
  }

  // --- What waits for a person

  question(t, at, r, named) {
    const key = `${at.id}/${r.name}`;
    const list = answers(at, r);
    const busy = list.some(a => this.busy.has(`${key}/${a.id}`));
    const what = `diff/${key}`;
    const pick = a => {
      const id = `${key}/${a.id}`;
      const sure = this.sure === id;
      return button(t, `skl-answer-${id}`, sure ? L('Press again', 'Нажми ещё раз') : a.label, a.main, cx => {
        if (a.sure && !sure) {
          this.sure = id;
          cx.timer.after(SURE, cx => {
            if (this.sure === id) this.sure = null;
            cx.notify();
          });
          return;
        }
        this.act(id, a.action, a.data, answer => {
          if (answer.clash) say(L('The same lines were changed on both sides', 'С двух сторон изменены одни и те же строки'), L('The text has to be finished by hand', 'Текст нужно закончить вручную'), 'info');
        });
      }).when(sure, el => el.bg(t.blocked).text_color(t.background));
    };
    return v_flex().w_full().gap(7)
      .children(named ? [h_flex().w_full().gap(7).items_center().child(dot(t, key)).child(div().id(`skl-asked-${key}`).min_w(0).truncate().font_medium().cursor_pointer().on_click((_e, cx) => {
        this.show({ id: r.id, name: r.ref ?? r.name, call: r.name, path: r.path });
        cx.notify();
      }).child(r.ref ?? r.name))] : [])
      .child(quiet(t, r.rivals ? L('Two versions of one skill', 'Две версии одного скилла') : r.state))
      .children(list.length ? [busy ? h_flex().h(26).items_center().text_color(t.dim).child(spinner(13)) : h_flex().w_full().flex_wrap().gap(6).children(list.map(pick))] : [])
      .children(differs(r) ? [this.folded(t, what, L('What has changed', 'Что изменено'), cx => this.compare(cx, at, r)), ...(this.open.has(what) ? [this.patches(t, this.diffs.get(key))] : [])] : []);
  }
  compare(cx, at, r) {
    const key = `${at.id}/${r.name}`;
    if (this.diffs.has(key)) return;
    cx.spawn(async cx => {
      this.diffs.set(key, await ask('diff', { target: at.id, name: r.name }).then(d => d.patch, e => e.message));
      cx.notify();
    });
  }
  // Minus is the library, plus is what stands here.
  patches(t, list) {
    if (!list) return div().text_color(t.dim).child(spinner(12));
    if (typeof list === 'string' || !list.length) return quiet(t, list.length ? list : L('The texts are the same', 'Тексты одинаковые'));
    const mono = shared('kit.font')?.code ?? settings()?.font_family ?? 'JetBrains Mono';
    let left = LINES;
    const line = x => {
      if (x[0] === '@') return div().h(9);
      const tint = x[0] === '+' ? t.ansi2 : x[0] === '-' ? t.ansi1 : null;
      return div().w_full().px(8).font_family(mono).text_size(11.5).line_height('17px').text_color(tint ? t.foreground : t.dim).when(Boolean(tint), el => el.bg(`${tint.slice(0, 7)}22`)).child(x.slice(1) || ' ');
    };
    return v_flex().w_full().gap(8)
      .children(list.map(f => {
        const lines = f.lines.slice(0, Math.max(0, left));
        left -= lines.length;
        return v_flex().w_full().rounded(6).overflow_hidden().bg(t.background).py(4)
          .children(list.length > 1 || f.file !== 'SKILL.md' ? [div().px(8).pb(3).text_size(11.5).text_color(t.dim).truncate().child(f.file)] : [])
          .children(lines.map(line));
      }))
      .children(left <= 0 ? [quiet(t, L('The rest is in the files', 'Остальное – в файлах'))] : []);
  }
  // Both texts stand in one file between marks: a person or an agent finishes it, then the library takes it.
  merge(t, c) {
    const key = `merge/${c.key}`;
    return v_flex().w_full().gap(7)
      .child(h_flex().w_full().gap(7).items_center().child(dot(t, key)).child(div().min_w(0).truncate().font_medium().child(c.key)))
      .child(quiet(t, L('The same lines were changed in two texts. Both are in the file, between marks', 'Одни и те же строки изменены в двух текстах. Оба лежат в файле, между метками')))
      .child(h_flex().w_full().flex_wrap().gap(6)
        .child(button(t, `skl-${key}-ask`, L('Ask the agent', 'Попросить агента'), true, () => tell(askMerge(c))))
        .child(button(t, `skl-${key}-open`, L('Open', 'Открыть'), false, () => openFile(`${c.path.replace(/^~/, home())}/${c.files[0] ?? 'SKILL.md'}`)))
        .child(this.working(t, key, L('Finished', 'Готово'), false, () => this.act(key, 'resolve', { key: c.key }))));
  }
  update(t, u) {
    const key = `news/${u.id}`;
    const clash = u.skills.filter(x => x.clash?.length);
    return v_flex().w_full().gap(7)
      .child(h_flex().w_full().gap(7).items_center().child(dot(t, key)).child(div().flex_1().min_w(0).truncate().font_medium().child(u.id))
        .children(this.busy.has(key) ? [spinner(13)] : [
          button(t, `skl-skip-${u.id}`, L('Skip', 'Пропустить'), false, () => this.act(key, 'skip', { source: u.id })),
          button(t, `skl-take-${u.id}`, L('Update', 'Обновить'), true, () => this.act(key, 'update', { source: u.id })),
        ]))
      .children(clash.length ? [quiet(t, L(`The same lines were changed by you: ${clash.map(x => x.ref).join(', ')}`, `Те же строки изменены и у тебя: ${clash.map(x => x.ref).join(', ')}`))] : [])
      .child(this.folded(t, key, L(`Changed: ${count(u.skills.length, ['skill', 'skills'], ['', '', ''])}`, `Изменилось: ${count(u.skills.length, ['', ''], ['скилл', 'скилла', 'скиллов'])}`)))
      .children(this.open.has(key) ? u.skills.map(x => v_flex().w_full().gap(4)
        .child(h_flex().gap(7).child(div().min_w(0).truncate().text_size(12.5).child(x.ref)).children(x.gone ? [div().text_size(12).text_color(t.dim).child(L('the author has removed it', 'автор его удалил'))] : []))
        .children(x.patch?.length ? [this.patches(t, x.patch)] : [])) : []);
  }

  // --- One skill

  read(cx, dir) {
    if (!dir || this.texts.has(dir)) return;
    this.texts.set(dir, null);
    cx.spawn(async cx => {
      this.texts.set(dir, await ask('read', { dir }).catch(e => ({ error: e.message, files: [] })));
      cx.notify();
    });
  }
  skill(t, s) {
    const p = this.page;
    const x = skillOf(s, p.id);
    const at = this.tab === 'global' ? globalOf(s) : this.place;
    const row = at?.rows.find(r => (x ? r.id === x.id : r.name === p.call)) ?? null;
    const dir = x ? folderIn(s, x.id, home()) : p.path;
    const text = this.texts.get(dir);
    this.read(this.cx, dir);
    const agent = this.here?.agent;
    const ready = agent && (x ? standsIn(s, this.mine, x.id) : p.path && !this.other);
    const about = x?.caption || p.caption;
    const facts = x ? [x.author ?? L('My own', 'Свой'), useOf(s, x), L(count(x.lines, ['line', 'lines'], ['', '', '']), count(x.lines, ['', ''], ['строка', 'строки', 'строк']))].filter(Boolean).join(' · ') : null;
    const link = url => {
      const to = url.split('#')[0];
      if (/^[a-z][a-z+.-]*:/i.test(url)) exec(window()?.platform === 'macos' ? 'open' : 'xdg-open', [url]).catch(() => {});
      else if (to) openFile(to.startsWith('/') ? to : `${dir}/${to.replace(/^\.\//, '')}`);
    };
    const near = (label, ids) => (ids?.length ? [h_flex().w_full().flex_wrap().gap(5).items_center().text_size(12).text_color(t.dim).child(label).children(ids.map(id =>
      div().id(`skl-near-${id}`).px(7).rounded(5).bg(t.hover).line_height('20px').text_color(t.muted).cursor_pointer().hover(h => h.text_color(t.foreground)).on_click((_e, cx) => {
        this.show({ id, name: id, call: skillOf(s, id)?.name ?? id, path: null }, p);
        cx.notify();
      }).child(id)))] : []);
    const more = text?.files ?? [];
    return [
      h_flex().h(42).flex_none().pl(8).pr(10).gap(6).items_center()
        .child(iconButton(t, 'skl-back', 'chevron-left', L('Back', 'Назад'), () => this.back(), 15))
        .child(div().flex_1().min_w(0).truncate().font_medium().child(x?.id ?? p.name))
        .children(dir ? [iconButton(t, 'skl-file', 'file-text', L('Open the file', 'Открыть файл'), () => openFile(`${dir}/SKILL.md`))] : [])
        .children(ready ? [button(t, 'skl-use', L('Use in the chat', 'Вызвать в чате'), true, () => tell(call(x?.name ?? p.call, agent), true))] : []),
      this.rolled('skl-page', this.scroll, [v_flex().w_full().px(8).pb(16).gap(12)
        .child(v_flex().w_full().gap(5)
          .children(about ? [div().w_full().text_size(13.5).line_height('20px').child(about)] : [])
          .children(x?.caption && x.description && x.description !== x.caption ? [div().w_full().text_size(12).line_height('18px').text_color(t.dim).child(x.description)] : [])
          .children(facts ? [div().w_full().text_size(12).text_color(t.dim).child(facts)] : []))
        .children(row && stuck(at).includes(row) ? [box(t, this.question(t, at, row, false))] : [])
        .children(row?.todo ? [box(t, h_flex().w_full().gap(9).items_center().child(dot(t, 'one')).child(div().flex_1().min_w(0).child(quiet(t, row.state)))
          .child(this.working(t, 'one', L('Sync', 'Синхронизировать'), true, () => this.act('one', 'sync', { rows: [{ target: at.id, name: row.name, fp: row.fp }] }))))] : [])
        .children(x ? [this.switches(t, s, x)] : [])
        .children(near(L('Needs', 'Нужны'), x?.needs)).children(near(L('Needed by', 'Нужен для'), x?.neededBy))
        .children(more.length ? [this.folded(t, `files/${p.name}`, L(`More files: ${more.length}`, `Ещё файлы: ${more.length}`))] : [])
        .children(more.length && this.open.has(`files/${p.name}`) ? [v_flex().w_full().children(more.map(f =>
          h_flex().id(`skl-of-${f}`).h(26).px(6).gap(7).items_center().rounded(6).cursor_pointer().text_size(12.5).text_color(t.muted).hover(h => h.bg(t.hover).text_color(t.foreground))
            .on_click(() => openFile(`${dir}/${f}`)).child(icon('file-text', 12).text_color(t.dim)).child(div().min_w(0).truncate().child(f))))] : [])
        .child(div().w_full().h(1).flex_none().bg(t.border))
        .children(text?.error ? [quiet(t, text.error)] : text?.text ? [TextView.markdown(`skl-text-${dir}`, text.text).raw_html(false).selectable(true).on_link_click(link).w_full().text_size(13.5).line_height('21px')] : [])]),
    ];
  }
  // Where it stands, each place with its switch.
  switches(t, s, x) {
    const row = (key, label, about, on, press) =>
      h_flex().id(`skl-turn-${key}`).w_full().h(about ? 40 : 32).gap(10).items_center().when(Boolean(press), el => el.cursor_pointer().on_click((_e, cx) => {
        press();
        cx.notify();
      }))
        .child(v_flex().flex_1().min_w(0).child(div().truncate().child(label)).children(about ? [div().truncate().text_size(11.5).text_color(t.dim).child(about)] : [])).child(knob(t, key, on, Boolean(press)));
    const of = (at, label) => {
      const how = comes(at, x.id);
      const on = this.wished(at, x.id, Boolean(how));
      const about = how?.by === 'pack' ? L(`From the pack ${how.of}`, `Из пака ${how.of}`) : how?.by === 'need' ? L(`${how.of} needs it`, `Нужен для ${how.of}`) : null;
      return row(at.id, label, about, on, this.busy.has(`${at.id}/${x.id}`) ? null : () => this.turn(at, x.id, !on));
    };
    const others = s.targets.filter(p => p.id !== GLOBAL && p !== this.place);
    const there = others.filter(p => comes(p, x.id)).length;
    const mode = `mode/${x.id}`;
    const byName = this.wishes.get(mode) ?? x.byName;
    return v_flex().w_full().px(11).py(5).rounded(9).bg(t.raised)
      .children(this.place ? [of(this.place, L(`In ${titleOf(this.place)}`, `Проект ${titleOf(this.place)}`))] : [])
      .child(of(globalOf(s), L('In all projects', 'Во всех проектах')))
      .child(row('mode', L('Only I start it', 'Запускаю только я'), L('The agent does not take it by itself', 'Сам агент его не берёт'), byName, this.busy.has(mode) ? null : () => {
        this.wishes.set(mode, !byName);
        this.act(mode, 'mode', { ids: [x.id], byName: !byName });
      }))
      .children(others.length ? [div().py(6).child(this.folded(t, 'others', there ? L(`Other projects: ${there}`, `Другие проекты: ${there}`) : L('Other projects', 'Другие проекты')))] : [])
      .children(this.open.has('others') ? others.map(p => of(p, p.title)) : []);
  }
}

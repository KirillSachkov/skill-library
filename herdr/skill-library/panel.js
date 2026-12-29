// The tab: what needs a person, everything there is, and every project.
import { div } from 'gpui-kit';
import { h_flex, v_flex, Input, InputState, ScrollHandle, Scrollbar } from 'gpui-base';
import { checking, home, knownAgents, layout, nextCommand, run, settings, shared, theme, window } from 'herdr';
import { agentIcon, bones, button, caption, dot, empty, FONT, hue, icon, iconButton, lane, pill, row, seal, segments, spinner, tab, thread } from './parts.js';
import { asked, comes, favourites, folded, gitText, GLOBAL, globalOf, into, late, loose, many, news, newsText, outOf, packs, packStands, pending, placeOf, placesIn, planPage, publicOf, rowsOf, savedText, search, sentText, share, standing, standsIn, stuck, titleOf, unused, useOf, waiting } from './shelf.js';
import { accept, act, ask, busy, drain, openPanel, SELF, show, store, switchOn, turned, watch, wished } from './store.js';
import { count, L } from './words.js';

// How old what is on screen may be: skills change without a word, by an agent or in an editor.
const FRESH = 4000;
// Lines of the map, and rows of a list drawn before the person asks for more.
const LANES = 6;
const PAGE = 80;
const NARROW = 395;

const node = (id, n = layout()) => (n?.id === id ? n : (n?.children ?? []).map(c => node(id, c)).find(Boolean));
const shown = () => window()?.active !== false && window()?.visible !== false && !node('panel')?.hidden && node('panel-body')?.active === SELF;
const skillsIn = n => L(count(n, ['skill', 'skills'], ['', '', '']), count(n, ['', ''], ['скилл', 'скилла', 'скиллов']));
const placesText = n => L(count(n, ['place', 'places'], ['', '', '']), count(n, ['', ''], ['месте', 'местах', 'местах']));

export class Panel {
  constructor(cx) {
    this.list = ScrollHandle.new();
    // tab: "home", "all" or "places". scope: "all", "here" or "global". kind: "skills", "packs" or "unused". other: a project chosen by hand in place of the thread's.
    Object.assign(this, { tab: 'home', scope: 'all', kind: 'skills', grouped: true, other: null, wide: 420, limit: PAGE });
    this.open = new Set();
    this.known = new Map();
    this.field();
    if (checking()) return;
    store.asked = 0;
    cx.spawn(async () => {
      store.programs = (await knownAgents().catch(() => [])) ?? [];
      turned();
    });
    cx.timer.every(500, cx => {
      if (store.spoken) {
        store.spoken = false;
        this.field();
        cx.notify();
      }
      if (shown() && !store.jobs.length && !store.now && Date.now() - store.asked > FRESH) this.look(cx);
    });
    cx.spawn(async () => {
      for (;;) if ((await nextCommand()) === 'close') run('layout.hide', { id: 'panel' });
    });
  }

  // The hint in a field is given once, so another language takes another field.
  field() {
    this.search = InputState.new({ placeholder: L('Find a skill', 'Найти скилл') });
    this.search.on('change', (_e, cx) => {
      this.limit = PAGE;
      this.top();
      cx.notify();
    });
  }
  top() {
    this.list.scroll_to_item(0);
  }
  async look() {
    const { folder } = store;
    if (folder === undefined || this.asking) return;
    this.asking = true;
    store.asked = Date.now();
    try {
      const answer = await ask('look', { folder, ...(store.data?.stamp && !store.error && { have: store.data.stamp }) });
      // What was asked before a press is older than its answer.
      if (!answer.same && !store.now && !store.jobs.length && accept(folder, answer)) turned();
    } catch (e) {
      if (folder === store.folder && e.message !== store.error) {
        store.error = e.message;
        turned();
      }
    } finally {
      this.asking = false;
      store.asked = Date.now();
    }
  }

  // Worked out once for what is on screen: Herdr runs this code without a compiler and draws after each move of a finger.
  once(name, key, make) {
    const last = this.known.get(name);
    if (last && last.data === store.data && last.key === key) return last.value;
    const value = make();
    this.known.set(name, { data: store.data, key, value });
    return value;
  }

  draw(cx) {
    watch();
    if (store.jobs.length && !store.draining) cx.spawn(async cx => {
      await cx.sleep(0);
      await drain(cx);
    });
    const t = theme();
    // Which thread is on screen, as herdr-kit tells it: { cwd, agent, chat, pane } or { away }.
    const here = shared('kit.here');
    if (here?.away) return empty(t, L('Skills of another computer are not shown here', 'Скиллы другого компьютера здесь не показываются'));
    store.here = here ?? null;
    const folder = here?.cwd ?? null;
    if (here && folder !== store.folder) {
      Object.assign(this, { other: null, limit: PAGE });
      // The library is one for all folders: until this one is read it stands as it was.
      const s = store.data?.library;
      Object.assign(store, { folder, error: null, asked: 0, data: store.seen.get(folder) ?? (s ? { library: s, stamp: null, here: null, at: null } : null) });
    }
    const s = store.data?.library ?? null;
    const at = store.data?.at;
    this.linked = Boolean(at && at.top !== at.project);
    store.mine = s && at ? this.once('mine', folder, () => placeOf(s, this.linked ? at.project : folder, home())) : null;
    store.place = (this.other && s?.targets.find(p => p.id === this.other)) || store.mine;
    // A folder without a project has nothing of its own to show.
    const scope = this.scope === 'here' && store.data?.stamp && !store.place && !at ? 'all' : this.scope;
    return v_flex().id('skl').size_full().min_h(0).text_size(13).text_color(t.foreground).font_family(FONT()).key_context('SkillLibrary')
      .on_size_change((size, cx) => {
        // The size is the window's own, the rest is written before the zoom.
        const wide = size.width / (settings()?.zoom || 1);
        if (wide < NARROW !== this.wide < NARROW) cx.notify();
        this.wide = wide;
      })
      .on_key_down((e, cx) => {
        if (e.key !== 'escape' || !this.search.value()) return;
        this.search.set_value('');
        cx.stop_propagation();
        cx.notify();
      })
      .child(this.head(t, s)).child(this.tabs(t, s, scope))
      .children(this.tab === 'all' && s ? this.tools(t, s, scope) : [])
      .child(this.body(t, s, scope))
      .children(this.status(t)).children(s ? [this.foot(t, s)] : []);
  }

  // --- The frame

  head(t, s) {
    const at = store.data?.at;
    const name = store.place ? titleOf(store.place) : (at?.project ?? '').split('/').at(-1);
    return h_flex().h(44).flex_none().pl(16).pr(8).gap(8).items_center()
      .child(icon('skill', 16)).child(div().flex_none().text_size(14).font_semibold().child(L('Skill library', 'Библиотека скиллов')))
      .children(name ? [div().min_w(0).child(pill(t, name))] : [])
      .children(this.other ? [iconButton(t, 'skl-mine', 'x', L('Back to the project of the thread', 'Вернуться к проекту треда'), () => (this.other = null), 12)] : [])
      .child(div().flex_1())
      .children(s && this.wide >= NARROW ? [div().flex_none().text_size(12).text_color(t.dim).child(`v${s.version}`)] : [])
      .children(s?.skills.some(x => x.author) ? [busy('check') ? h_flex().size(26).flex_none().items_center().justify_center().child(spinner(13)) : iconButton(t, 'skl-check', 'reload', L('Check for updates from authors', 'Проверить обновления у авторов'), () => act('check', 'updates', {}, {
        doing: L('Asking the authors', 'Спрашиваю авторов'),
        said: ({ failed = [], now }) => {
          const fresh = now ? news(now.library).map(u => u.id) : [];
          return failed.length ? L(`Did not answer: ${failed.map(f => f.id ?? f.source ?? String(f)).join(', ')}`, `Не ответили: ${failed.map(f => f.id ?? f.source ?? String(f)).join(', ')}`) : fresh.length ? L(`News from: ${fresh.join(', ')}`, `Есть новое: ${fresh.join(', ')}`) : L('You have the latest texts of all authors', 'У тебя последние тексты всех авторов');
        },
      }))] : [])
      .children(s ? [iconButton(t, 'skl-panel', 'open', L('Open the library in the browser', 'Открыть библиотеку в браузере'), () => openPanel())] : []);
  }
  tabs(t, s, scope) {
    const go = id => () => {
      Object.assign(this, { tab: id, limit: PAGE });
      this.top();
    };
    const pick = segments(t, 'skl-scope', [['all', L('All', 'Все')], ['here', L('Project', 'Проект')], ['global', L('Global', 'Общие')]], scope, key => {
      Object.assign(this, { scope: key, limit: PAGE });
      this.top();
    });
    const narrow = this.wide < NARROW;
    const line = h_flex().h(38).flex_none().pl(16).pr(10).gap(16).items_end().border_b(1).border_color(t.border)
      .child(tab(t, 'skl-home', L('Overview', 'Обзор'), this.tab === 'home', go('home')))
      .child(tab(t, 'skl-all', L('Library', 'Библиотека'), this.tab === 'all', go('all')))
      .child(tab(t, 'skl-places', L('Projects', 'Проекты'), this.tab === 'places', go('places')))
      .child(div().flex_1())
      .children(this.tab !== 'places' && !narrow ? [h_flex().h(37).items_center().child(pick)] : []);
    return v_flex().w_full().flex_none().child(line).children(this.tab !== 'places' && narrow ? [h_flex().h(38).px(12).items_center().child(pick)] : []);
  }
  body(t, s, scope) {
    let items;
    if (store.error && !s) items = [empty(t, store.error)];
    else if (!s) items = [div().h(8), bones(t, 8)];
    else if (this.tab === 'places') items = this.projects(t, s);
    else if (this.tab === 'all') items = this.library(t, s, scope);
    else items = this.overview(t, s, scope);
    return div().flex_1().min_h(0).relative()
      .child(v_flex().id(`skl-body-${this.tab}`).absolute().inset_0().overflow_y_scroll().track_scroll(this.list).pb(12).children(items.map(x => div().w_full().flex_none().child(x))))
      .child(Scrollbar.vertical(`skl-body-${this.tab}`).absolute().inset_0());
  }
  // What goes on, or how it ended.
  status(t) {
    const { now, note } = store;
    if (!now?.doing && !note) return [];
    const line = h_flex().h(36).flex_none().pl(16).pr(8).gap(9).items_center().border_t(1).border_color(t.border).text_size(12.5);
    if (now?.doing) return [line.text_color(t.muted).child(spinner(13)).child(div().flex_1().min_w(0).truncate().child(now.doing))];
    return [line.id('skl-note').tooltip(note.text).child(icon(note.bad ? 'alert' : 'check', 14, note.bad ? t.ansi1 : t.ansi2)).child(div().flex_1().min_w(0).truncate().text_color(note.bad ? t.foreground : t.muted).child(note.text))
      .children(note.page ? [button(t, 'skl-note-page', L('Look', 'Посмотреть'), () => openPanel(note.page))] : [])
      .children(note.back ? [button(t, 'skl-back', L('Undo', 'Вернуть'), note.back)] : [])
      .child(iconButton(t, 'skl-note-x', 'x', L('Close', 'Закрыть'), () => (store.note = null), 12))];
  }
  foot(t, s) {
    const git = gitText(s.library.git);
    const label = git.act === 'save' ? L('Save', 'Сохранить') : L('Fetch', 'Забрать');
    const go = late(s).map(p => p.id).join(', ');
    return h_flex().h(42).flex_none().pl(16).pr(10).gap(8).items_center().border_t(1).border_color(t.border)
      .child(icon('git-branch', 14, git.waits ? hue(t).wait : t.dim))
      .child(div().id('skl-git').flex_1().min_w(0).truncate().text_size(12.5).text_color(git.waits ? hue(t).wait : t.muted).tooltip(`${s.library.path}${s.library.git?.dirty.length ? `\n${s.library.git.dirty.slice(0, 12).join('\n')}` : ''}${s.library.git?.asks.map(a => `\n? ${a.file}`).join('') ?? ''}`).child(`${L('Library', 'Библиотека')} · ${git.text}`))
      .children(git.act === 'look' ? [button(t, 'skl-git-look', L('Look', 'Посмотреть'), () => openPanel('settings'))] : git.act ? [button(t, 'skl-git-do', label, () => act('git', git.act, {}, {
        doing: git.act === 'save' ? go ? L(`Saving the library, then sending ${go}`, `Сохраняю библиотеку, потом отправляю ${go}`) : L('Saving the library to Git', 'Сохраняю библиотеку в Git') : L('Fetching the library', 'Забираю библиотеку'),
        said: git.act === 'save' ? savedText : L('The library is up to date', 'Библиотека свежая'),
      }), { busy: busy('git') }).tooltip(git.act === 'save' ? L('Commits the library and sends it to its repository', 'Делает коммит библиотеки и отправляет в её репозиторий') + (go ? L(`. Then published packs go to theirs: ${go}`, `. Потом опубликованные паки уходят в свои: ${go}`) : '') : L('Takes what another computer has saved', 'Берёт то, что сохранил другой компьютер'))] : []);
  }

  // --- What needs a person

  // The three groups that ask for something, the same on both lists.
  needs(s, scope) {
    return this.once(`needs-${scope}`, store.place?.id, () => {
      const places = placesIn(s, scope, store.place);
      const list = pending(places);
      return { places, asks: asked(s, places), waits: list, rows: rowsOf(list), fresh: scope === 'here' ? [] : news(s), late: scope === 'here' ? [] : late(s) };
    });
  }
  sync(rows, key = 'sync') {
    act(key, 'sync', { rows }, { doing: L('Syncing', 'Синхронизирую'), said: a => L(`Done, changes: ${a.done}`, `Готово, изменений: ${a.done}`) });
  }
  ask(t, x) {
    const c = hue(t).ask;
    if (x.clash) return row(t, `skl-ask-${x.key}`, { mark: dot(c), name: x.clash.key, sub: L('Two texts to finish by hand', 'Два текста нужно слить вручную'), press: () => show('merge', { id: x.clash.key }) });
    const r = x.row;
    return row(t, `skl-ask-${x.key}`, { mark: dot(c), name: r.ref ?? r.name, sub: `${titleOf(x.at)} · ${r.rivals ? L('two versions of one skill', 'две версии одного скилла') : r.state}`, press: () => show('skill', { id: r.id, name: r.name, at: x.at.id, path: r.path }) });
  }
  wait(t, x) {
    const where = x.places.length > 2 ? L(`in ${placesText(x.places.length)}`, `в ${placesText(x.places.length)}`) : x.places.join(', ');
    return row(t, `skl-wait-${x.key}`, { mark: dot(hue(t).wait, 8, true), name: x.name, sub: `${where} · ${x.state}`, press: () => show('skill', { id: x.id, name: x.call, at: x.rows[0].target, path: x.path }) });
  }
  fresh(t, u) {
    const key = `news/${u.id}`;
    return row(t, `skl-news-${u.id}`, { mark: dot(hue(t).news), name: u.id, sub: newsText(u), press: () => show('news', { id: u.id }),
      // New skills of a pack are chosen one by one, and what the check has found is read, so such news is looked at first.
      side: u.pack?.added.length || u.skills.some(x => x.findings?.length) ? button(t, `skl-see-${u.id}`, L('Look', 'Посмотреть'), () => show('news', { id: u.id }), { busy: busy(key) }) : button(t, `skl-take-${u.id}`, L('Update', 'Обновить'), () => takeNews(u), { busy: busy(key) }) });
  }
  late(t, p) {
    return row(t, `skl-late-${p.id}`, { mark: icon('globe', 15, hue(t).wait), name: p.id, sub: p.publish.text, press: () => show('pack', { id: p.id }), side: sendButton(t, `skl-send-${p.id}`, p) });
  }
  groupsOf(t, need, side = true) {
    const c = hue(t);
    const part = (list, title, color, draw, more) => (list.length ? [caption(t, `${title} · ${list.length}`, color, more), ...list.slice(0, 30).map(x => draw(x))] : []);
    return [
      ...part(need.asks, L('Need a look', 'Нужен ответ'), c.ask, x => this.ask(t, x)),
      ...part(need.waits, L('Waiting to sync', 'Ждут синхронизации'), c.wait, x => this.wait(t, x), side && need.waits.length ? button(t, 'skl-sync-list', L('Sync', 'Синхронизировать'), () => this.sync(need.rows), { busy: busy('sync') }) : null),
      ...part(need.fresh, L('Update available', 'Обновления авторов'), c.news, x => this.fresh(t, x)),
      ...part(need.late, L('Published packs behind', 'Опубликованные паки отстают'), c.wait, x => this.late(t, x)),
    ];
  }

  // --- Overview

  overview(t, s, scope) {
    const need = this.needs(s, scope);
    if (scope === 'here' && !store.place) return this.stranger(t, s);
    const c = hue(t);
    const { places, asks, waits, rows, fresh, late: behind } = need;
    const going = busy('sync');
    const [mark, color, title, sub] = going ? ['comet', t.muted, L('Syncing', 'Синхронизирую'), L(`${skillsIn(waits.length)} on the way`, `В работе: ${skillsIn(waits.length)}`)]
      : asks.length ? ['alert', c.ask, L(count(asks.length, ['skill needs a look', 'skills need a look'], ['', '', '']), count(asks.length, ['', ''], ['скилл ждёт ответа', 'скилла ждут ответа', 'скиллов ждут ответа'])), waits.length ? L(`And ${skillsIn(waits.length)} to sync`, `И ещё ${skillsIn(waits.length)} к синхронизации`) : L('The texts differ, choose which one to keep', 'Тексты разошлись, выбери, какой оставить')]
        : waits.length ? ['alert', c.wait, L(`${skillsIn(waits.length)} to sync`, `К синхронизации: ${skillsIn(waits.length)}`), L(`Waiting in ${placesText(places.filter(p => waiting(p).length).length)}`, `Ждут в ${placesText(places.filter(p => waiting(p).length).length)}`)]
          : fresh.length ? ['reload', c.news, L('Authors have updates', 'У авторов есть обновления'), fresh.map(u => u.id).join(', ')]
            : behind.length ? ['globe', c.wait, L('Published packs are behind', 'Опубликованные паки отстают'), behind.map(p => p.id).join(', ')]
            : ['circle-check', c.in, L('Everything is in place', 'Всё на своих местах'), scope === 'all' ? L(`${skillsIn(s.skills.length)} in ${placesText(s.targets.length)}`, `${skillsIn(s.skills.length)} в ${placesText(s.targets.length)}`) : titleOf(places[0])];
    const line = h_flex().px(16).pt(14).pb(12).gap(12).items_center()
      .child(mark === 'comet' ? spinner(20) : icon(mark, 20, color))
      .child(v_flex().flex_1().min_w(0).gap(1).child(div().w_full().truncate().text_size(15).font_semibold().child(title)).child(div().w_full().truncate().text_size(12.5).text_color(t.muted).child(sub)))
      .children(waits.length ? [button(t, 'skl-sync', L('Sync', 'Синхронизировать'), () => this.sync(rows), { kind: 'main', busy: going })] : []);
    const list = this.groupsOf(t, need, false);
    const used = !list.length ? this.once('used', scope, () => favourites(s)) : [];
    return [
      line, this.numbers(t, s, scope, need), this.map(t, s, scope, places), div().h(10),
      ...(list.length ? [div().h(1).bg(t.border), div().h(4), ...list] : []),
      ...(used.length ? [div().h(1).bg(t.border), div().h(4), caption(t, L(`Used most in ${s.days} days`, `Чаще всего за ${s.days} дней`)), ...used.map(x => row(t, `skl-used-${x.id}`, { mark: dot(c.in), name: x.id, sub: x.caption || x.description, side: div().flex_none().text_size(12).text_color(t.dim).child(String(x.usage.count)), press: () => show('skill', { id: x.id, name: x.name }) }))] : []),
    ];
  }
  // How many of each, and the way there. The number that waits is amber.
  numbers(t, s, scope, { asks, waits, fresh, late: behind, places }) {
    const c = hue(t);
    const n = this.once('numbers', `${scope}/${store.place?.id}`, () => ({
      skills: scope === 'all' ? s.skills.length : many(places[0]),
      packs: scope === 'all' ? s.packs.length : packs(s, places[0]).filter(p => p.on).length,
      authors: new Set(s.skills.filter(x => x.author && (scope === 'all' || standsIn(s, places[0], x.id))).map(x => x.author)).size,
      unused: scope === 'all' ? unused(s).length : null,
    }));
    const go = more => () => {
      Object.assign(this, { tab: 'all', limit: PAGE, ...more });
      this.top();
    };
    const cells = [
      ['skills', n.skills, L('Skills', 'Скиллы'), asks.length || waits.length ? c.wait : null, go({ kind: 'skills' })],
      ['packs', n.packs, L('Packs', 'Паки'), behind.length ? c.wait : null, go({ kind: 'packs' })],
      ['authors', n.authors, L('Authors', 'Авторы'), fresh.length ? c.news : null, go({ kind: 'skills', grouped: true })],
      ...(n.unused == null || this.wide < NARROW ? [] : [['unused', n.unused, L('Unused', 'Без вызовов'), null, go({ kind: 'unused' })]]),
    ];
    return h_flex().mx(16).rounded(10).border_1().border_color(t.border).overflow_hidden().children(cells.map(([id, value, label, color, press], i) =>
      v_flex().id(`skl-n-${id}`).flex_1().min_w(0).h(58).gap(1).items_center().justify_center().when(i > 0, x => x.border_l(1).border_color(t.border)).cursor_pointer().hover(x => x.bg(t.hover)).text_color(color ?? t.foreground)
        .on_click((_e, cx) => {
          press();
          cx.notify();
        })
        .child(div().text_size(17).font_semibold().child(String(value))).child(div().text_size(12).text_color(color ?? t.muted).child(label))));
  }
  // All: a line to each place, those that wait first. One place: a line to each agent that reads it.
  map(t, s, scope, places) {
    const c = hue(t);
    const moves = busy('sync');
    const word = (text, color) => div().flex_none().text_size(12).text_color(color ?? t.dim).child(text);
    if (scope !== 'all') {
      const at = places[0];
      return v_flex().px(16).children(at.byAgent.map((u, i) => {
        const part = share(u);
        const full = part > 100;
        return lane(t, `skl-reads-${u.agent}`, i === at.byAgent.length - 1, full, false, [dot(full ? c.wait : c.in), agentIcon(t, store.programs, u.agent), div().flex_1().min_w(0).truncate().child(s.agents.find(a => a.id === u.agent)?.title ?? u.agent),
          ...(part == null ? [icon('check', 13, t.dim)] : [word(full ? L(`the list is over the limit: ${part}%`, `список не помещается: ${part}%`) : L(`${part}% of the list`, `${part}% списка`), full ? c.wait : null).id(`skl-part-${u.agent}`).tooltip(L('How much of the agent’s list of skills the names and descriptions take. Over 100% it does not see some of them', 'Сколько места в списке скиллов агента занимают имена и описания. Свыше 100% часть скиллов он не увидит'))])]);
      }));
    }
    const list = this.once('map', '', () => [...places].sort((a, b) => Number(loose(b) > 0) - Number(loose(a) > 0) || Number(b.id === GLOBAL) - Number(a.id === GLOBAL) || Number(b === store.mine) - Number(a === store.mine)));
    const some = list.length > LANES ? list.slice(0, LANES - 1) : list;
    const rest = list.length - some.length;
    return v_flex().px(16).children(some.map((at, i) => {
      const [stop, wait] = [stuck(at).length, waiting(at).length];
      return lane(t, `skl-lane-${at.id}`, !rest && i === some.length - 1, wait > 0, moves, [dot(stop || wait ? c.wait : c.in), icon(at.id === GLOBAL ? 'globe' : 'folder', 14, t.muted), div().flex_1().min_w(0).truncate().child(titleOf(at)),
        ...(wait ? [word(L(`${wait} to sync`, `ждут: ${wait}`), c.wait)] : stop ? [word(L(`${stop} to answer`, `вопросов: ${stop}`), c.wait)] : [word(String(many(at))), icon('check', 13, t.dim)])], () => this.visit(at));
    })).children(rest ? [lane(t, 'skl-lane-rest', true, false, false, [dot(t.selected), div().flex_1().text_color(t.muted).child(L(`${rest} more`, `ещё ${rest}`))], () => {
      this.tab = 'places';
      this.top();
    })] : []);
  }
  visit(at) {
    Object.assign(this, { tab: 'all', kind: 'skills', limit: PAGE, scope: at.id === GLOBAL ? 'global' : 'here' });
    if (at.id !== GLOBAL) this.other = at === store.mine ? null : at.id;
    this.top();
  }
  // A project the library does not keep yet.
  stranger(t) {
    const { data } = store;
    if (!data?.at) return [bones(t, 4)];
    const lying = data.here ?? [];
    return [
      v_flex().px(16).py(16).gap(10)
        .child(div().text_size(15).font_semibold().child(L('The library does not keep this project yet', 'Библиотека пока не ведёт этот проект')))
        .child(div().text_size(12.5).line_height('18px').text_color(t.muted).child(L('Connect it to put skills and packs here. What already lies in the project stays', 'Подключи его, чтобы ставить сюда скиллы и паки. То, что уже лежит в проекте, останется')))
        .child(h_flex().child(button(t, 'skl-join', L('Connect', 'Подключить'), () => act('join', 'projectAdd', { path: data.at.project }, { doing: L('Connecting the project', 'Подключаю проект'), said: L('The project is connected', 'Проект подключён') }), { kind: 'main', busy: busy('join') }))),
      ...(lying.length ? [caption(t, `${L('Lie in the project', 'Лежат в проекте')} · ${lying.length}`), ...lying.map(x => row(t, `skl-lying-${x.name}`, { mark: dot(t.dim), name: x.name, sub: x.description, press: () => show('skill', { name: x.name, path: x.path, about: x.description }) }))] : []),
    ];
  }

  // --- Library

  tools(t, s, scope) {
    const text = this.search.value();
    const kinds = this.once('kinds', `${scope}/${store.place?.id}`, () => [['skills', L('Skills', 'Скиллы'), s.skills.length], ['packs', L('Packs', 'Паки'), s.packs.length], ['unused', L('Unused', 'Без вызовов'), unused(s).length]]);
    return [
      h_flex().h(36).flex_none().px(16).gap(16).items_end().border_b(1).border_color(t.border).children(kinds.map(([id, label, n]) => tab(t, `skl-kind-${id}`, label, this.kind === id, () => {
        Object.assign(this, { kind: id, limit: PAGE });
        this.top();
      }, n).h(35))),
      h_flex().px(12).pt(10).pb(4).gap(8).flex_none().items_center()
        .child(h_flex().flex_1().min_w(0).h(32).px(10).gap(8).items_center().rounded(8).border_1().border_color(t.border)
          .child(icon('search', 14, t.dim)).child(Input.new(this.search).flex_1().h(26).text_size(13).text_color(t.foreground))
          .children(text ? [iconButton(t, 'skl-clear', 'x', L('Clear', 'Очистить'), () => this.search.set_value(''), 12).size(20)] : []))
        .child(iconButton(t, 'skl-add', 'plus', L('Add from a repository', 'Добавить из репозитория'), () => show('add'), 15).size(32).rounded(8).border_1().border_color(t.border)),
    ];
  }
  library(t, s, scope) {
    if (scope === 'here' && !store.place && this.kind !== 'unused') return this.stranger(t, s);
    const text = this.search.value().trim();
    if (this.kind === 'packs') return this.packs(t, s, scope, text);
    const c = hue(t);
    const line = x => this.line(t, s, scope, x);
    if (this.kind === 'unused') {
      const list = this.once('unused', text, () => search(unused(s).map(x => ({ key: x.id, name: x.id, call: x.name, id: x.id, caption: x.caption || x.description, more: x.description })), text));
      return [empty(t, L(`Nobody has started these for ${s.days} days: neither you nor an agent`, `Эти скиллы за ${s.days} дней никто не запускал: ни ты, ни агент`)), ...this.paged(t, list, line)];
    }
    const need = this.needs(s, scope);
    const at = store.place;
    const lying = this.linked && !this.other ? [] : store.data.here ?? [];
    const all = this.once('standing', `${scope}/${at?.id}`, () => standing(s, scope, at, lying));
    const list = this.once('found', `${scope}/${at?.id}/${text}`, () => (text ? { in: search(all.in, text), out: search(all.out, text) } : all));
    const top = text ? [] : this.groupsOf(t, need);
    const by = segments(t, 'skl-by', [['list', L('List', 'Списком')], ['by', scope === 'all' ? L('By author', 'По авторам') : L('By pack', 'По пакам')]], this.grouped ? 'by' : 'list', key => (this.grouped = key === 'by'));
    const part = (id, title, lines, color, side) => {
      if (!lines.length) return [];
      const head = caption(t, `${title} · ${lines.length}`, color, side);
      if (!this.grouped || text) return [head, ...this.paged(t, lines, line, id)];
      const groups = this.once(`folded-${id}`, `${scope}/${at?.id}`, () => folded(lines));
      return [head, ...groups.flatMap(g => this.group(t, `${scope}/${id}/${g.id}`, g, line, groups.length === 1))];
    };
    const [inside, outside] = scope === 'all' ? [L('In use', 'Стоят в проектах'), L('Stand nowhere', 'Нигде не стоят')] : [L('In place', 'На месте'), L('Can be added', 'Можно добавить')];
    const items = [...top, ...part('in', inside, list.in, null, text ? null : by), ...part('out', outside, list.out)];
    return items.length ? items : [empty(t, text ? L('Nothing found', 'Ничего не нашлось') : L('No skills here yet', 'Скиллов пока нет'))];
  }
  paged(t, lines, draw, id = 'list') {
    const rest = lines.length - this.limit;
    return [...lines.slice(0, this.limit).map(draw), ...(rest > 0 ? [h_flex().h(40).px(16).items_center().child(button(t, `skl-more-${id}`, L(`${rest} more`, `Ещё ${rest}`), () => (this.limit += PAGE * 2)))] : [])];
  }
  group(t, key, g, draw, alone) {
    // One group is opened at once, there is nothing to choose from.
    const open = this.open.has(key) !== alone;
    return [
      h_flex().id(`skl-group-${key}`).h(38).mx(6).px(10).gap(9).items_center().rounded(8).cursor_pointer().hover(x => x.bg(t.hover))
        .on_click((_e, cx) => {
          if (!this.open.delete(key)) this.open.add(key);
          cx.notify();
        })
        .child(icon(open ? 'chevron-down' : 'chevron-right', 13, t.dim)).child(icon(g.id.startsWith('pack-') ? 'layers' : g.id === 'by-' ? 'folder' : g.id.startsWith('by-') ? 'git-branch' : 'folder', 14, t.muted))
        .child(div().flex_1().min_w(0).truncate().font_medium().child(g.title)).child(div().flex_none().text_size(12).text_color(t.dim).child(String(g.lines.length))),
      ...(open ? this.paged(t, g.lines, draw, key) : []),
    ];
  }
  line(t, s, scope, x) {
    const c = hue(t);
    const place = scope === 'global' ? globalOf(s) : store.place;
    const key = `${place?.id}/${x.id}`;
    const now = x.id && place ? Boolean(comes(place, x.id)) : false;
    const on = wished(key, now);
    // In the project a press puts a skill in or takes it out; what stands globally is there anyway.
    const above = place?.id !== GLOBAL && !on && x.id && standsIn(s, place, x.id) === 'global';
    const side = !x.id || scope === 'all' || this.kind === 'unused' ? null
      : above ? h_flex().id(`skl-above-${x.id}`).size(26).flex_none().items_center().justify_center().tooltip(L('Stands globally, so it is in every project', 'Стоит глобально, поэтому есть в каждом проекте')).child(icon('globe', 13, t.dim))
        : on || scope === 'global' ? null
          : iconButton(t, `skl-put-${x.id}`, 'plus', L(`Add to ${titleOf(place)}`, `Добавить: ${titleOf(place)}`), () => turn(place, x.id, true));
    return row(t, `skl-line-${x.key}`, { mark: dot(!x.id ? t.dim : scope === 'all' ? (this.kind === 'unused' ? t.dim : c.in) : on || above ? c.in : t.dim, 8, !on && !above && scope !== 'all' && Boolean(x.id)), name: x.name, sub: x.up ?? x.caption, side,
      tag: x.byName ? div().id(`skl-hand-${x.key}`).flex_none().px(5).rounded(4).bg(t.hover).text_size(10.5).line_height('15px').text_color(t.dim).tooltip(L('Only you start it, the agent does not take it by itself', 'Запускаешь только ты, сам агент его не берёт')).child('/') : null,
      press: () => show('skill', { id: x.id, name: x.call, at: place?.id ?? null, path: x.path, about: x.caption }) });
  }
  packs(t, s, scope, text) {
    const c = hue(t);
    const place = scope === 'global' ? globalOf(s) : scope === 'here' ? store.place : null;
    const list = s.packs.filter(p => `${p.id} ${p.when} ${p.skills.join(' ')}`.toLowerCase().includes(text.toLowerCase()));
    if (!list.length) return [empty(t, text ? L('Nothing found', 'Ничего не нашлось') : L('No packs yet. A pack is a set of skills that goes to a project whole', 'Паков пока нет. Пак – набор скиллов, который ставится в проект целиком'))];
    const states = place ? new Map(packs(s, place).map(p => [p.id, p])) : null;
    const draw = p => {
      const st = states?.get(p.id);
      const open = publicOf(p);
      const where = packStands(s, p.id);
      const said = st ? (st.above ? L('stands globally', 'стоит глобально') : st.on ? L('is on', 'включён') : '') : where.length ? L(`in ${placesText(where.length)}`, `в ${placesText(where.length)}`) : L('nowhere', 'нигде');
      return row(t, `skl-pack-${p.id}`, { mark: icon('layers', 15, (st ? st.on : where.length) ? c.in : t.dim), name: p.id, tag: open ? seal(t, open) : null, sub: [skillsIn(p.skills.length), p.when].filter(Boolean).join(' · '), side: div().flex_none().text_size(12).text_color(t.dim).child(said), press: () => show('pack', { id: p.id }) });
    };
    if (!states) return [div().h(4), ...list.map(draw)];
    const [on, off] = [list.filter(p => states.get(p.id).on), list.filter(p => !states.get(p.id).on)];
    return [...(on.length ? [caption(t, `${L('In place', 'На месте')} · ${on.length}`), ...on.map(draw)] : []), ...(off.length ? [caption(t, `${L('Can be added', 'Можно добавить')} · ${off.length}`), ...off.map(draw)] : [])];
  }

  // --- Projects

  projects(t, s) {
    const c = hue(t);
    const word = (text, color) => div().flex_none().text_size(12).text_color(color ?? t.dim).child(text);
    const line = (from, waits, moves, children) => h_flex().h(26).gap(9).items_center().child(div().w(88).flex_none().text_size(12).text_color(t.muted).child(from)).child(thread(t, waits, moves)).children(children);
    const sorted = this.once('cards', store.mine?.id, () => [...s.targets].sort((a, b) => Number(b === store.mine) - Number(a === store.mine) || Number(b.id === GLOBAL) - Number(a.id === GLOBAL) || loose(b) - loose(a)));
    return [div().h(10), ...sorted.map(at => {
      const [stop, wait] = [stuck(at).length, waiting(at)];
      const key = `sync/${at.id}`;
      const moves = busy(key) || busy('sync');
      const worst = at.byAgent.filter(u => u.limit).sort((a, b) => share(b) - share(a))[0];
      const part = worst ? share(worst) : null;
      return div().px(12).pb(10).child(v_flex().w_full().rounded(10).border_1().border_color(t.border).overflow_hidden()
        .child(h_flex().id(`skl-card-${at.id}`).h(42).px(12).gap(9).items_center().cursor_pointer().hover(x => x.bg(t.hover))
          .on_click((_e, cx) => {
            this.visit(at);
            cx.notify();
          })
          .child(dot(!at.exists ? t.dim : stop || wait.length ? c.wait : c.in)).child(div().min_w(0).truncate().font_semibold().child(titleOf(at))).children(at === store.mine ? [word(L('this thread', 'этот тред'))] : [])
          .child(div().flex_1()).child(div().min_w(0).truncate().text_size(12).text_color(t.dim).child(at.path ?? L('not on this computer', 'нет на этом компьютере'))).child(icon('chevron-right', 14, t.dim)))
        .child(v_flex().px(12).pb(8)
          .child(line(L('Library', 'Библиотека'), wait.length > 0, moves, [dot(stop || wait.length ? c.wait : c.in), div().flex_1().min_w(0).truncate().font_medium().child(skillsIn(many(at))), wait.length ? word(L(`${wait.length} to sync`, `ждут: ${wait.length}`), c.wait) : stop ? word(L(`${stop} to answer`, `вопросов: ${stop}`), c.wait) : word(L('in place', 'на месте'))]))
          .children(at.byAgent.length ? [line(L('Agents', 'Агенты'), part > 100, false, [dot(part > 100 ? c.wait : c.in), h_flex().flex_1().min_w(0).gap(6).items_center().children(at.byAgent.map(u => agentIcon(t, store.programs, u.agent, 14))), ...(part == null ? [] : [word(L(`${part}% of the list`, `${part}% списка`), part > 100 ? c.wait : null)])])] : [])
          .children(at.packs.length ? [h_flex().h(26).gap(9).items_center().child(div().w(88).flex_none().text_size(12).text_color(t.muted).child(L('Packs', 'Паки'))).child(div().flex_1().min_w(0).truncate().text_size(12.5).child(at.packs.join(', ')))] : []))
        .children(wait.length ? [h_flex().h(44).px(10).items_center().border_t(1).border_color(t.border).child(button(t, `skl-${key}`, L('Sync', 'Синхронизировать'), () => this.sync(wait.map(r => ({ target: at.id, name: r.name, fp: r.fp })), key), { kind: 'main', busy: moves }))] : []));
    })];
  }
}

// What a published pack lacks goes at once: the plan was agreed to with the publication. The first sending goes through the plan in the panel.
export const sendButton = (t, id, p, kind = '') => p.publish.sent
  ? button(t, id, L('Send', 'Отправить'), () => act(`send/${p.id}`, 'packUpdate', { id: p.id }, { doing: L(`Sending ${p.id}`, `Отправляю ${p.id}`), said: sentText }), { kind, busy: busy(`send/${p.id}`) || busy('git') })
  : button(t, id, L('Publish', 'Опубликовать'), () => openPanel(planPage(p.id)), { kind });
// One skill into the project or out of it, with the way back in the line under the list.
export const turn = (place, id, on) => switchOn(place.id, id, on, {
  doing: on ? L(`Putting ${id}`, `Ставлю ${id}`) : L(`Taking ${id} away`, `Убираю ${id}`),
  said: on ? L(`${id} is added to ${into(place)}`, `${id} поставлен в ${into(place)}`) : L(`${id} is gone from ${outOf(place)}`, `${id} убран из ${outOf(place)}`),
  back: () => turn(place, id, !on),
});
// take: the new skills of a pack the person has chosen.
export const takeNews = (u, take = []) => act(`news/${u.id}`, 'update', { source: u.id, take }, { doing: L(`Updating ${u.id}`, `Обновляю ${u.id}`), said: a => (a.pack?.added.length ? L(`Updated. Not taken: ${a.pack.added.map(x => x.name).join(', ')}. Later: ${a.pack.added[0].command}`, `Обновлено. Не взяты: ${a.pack.added.map(x => x.name).join(', ')}. Взять потом: ${a.pack.added[0].command}`) : a.clash?.length ? L('Taken, some texts have to be finished by hand', 'Взято, часть текстов нужно слить вручную') : L(`Updated: ${skillsIn(a.accepted?.length ?? 0)}. Sync to give them to the projects`, `Обновлено: ${skillsIn(a.accepted?.length ?? 0)}. Синхронизируй, чтобы раздать проектам`)) });

// The windows the tab opens: one skill, one pack, news of an author, two texts to finish, skills from a repository.
// Each draws its own frame. What changes something goes to the tab as a job (store.js), so it outlives the window.
import { div, image } from 'gpui-kit';
import { h_flex, v_flex, Input, InputState, TextView } from 'gpui-base';
import { checking, closeOverlay, home, settings, shared, theme, window } from 'herdr';
import { bones, button, dot, FONT, hue, icon, iconButton, knob, lane, pill, quiet, row, seal, segments, spinner, tab } from './parts.js';
import { answers, askMerge, call, comes, consequences, differs, folderIn, GLOBAL, globalOf, into, news, newsText, outOf, placeOf, planPage, publicOf, schemeOf, skillOf, standsIn, stuck, titleOf, useOf } from './shelf.js';
import { act, ask, busy, openFile, openLink, openPanel, store, switchOn, tell, watch, wished, work } from './store.js';
import { sendButton, takeNews, turn } from './panel.js';
import { count, L } from './words.js';

// How long an answer that takes a text away waits for its second press, and lines of a comparison shown at most.
const SURE = 4000;
const LINES = 500;
// How wide the scheme of a pack stands in its window.
const SCHEME = 400;
const skillsText = n => L(count(n, ['skill', 'skills'], ['', '', '']), count(n, ['', ''], ['скилл', 'скилла', 'скиллов']));

export class Card {
  constructor(p, cx) {
    this.p = p;
    this.cx = cx;
    this.handle = cx.focus_handle();
    this.trail = [];
    this.pane = null;
    this.picked = new Set();
    if (p.role === 'add') {
      this.address = InputState.new({ placeholder: L('owner/repository or a Git address', 'владелец/репозиторий или адрес Git') });
      this.address.on('submit', () => this.find());
    }
    if (checking()) return;
    if (p.role === 'add') this.address.focus();
    else this.handle.focus();
    cx.spawn(async cx => {
      await cx.sleep(16);
      this.up = true;
      cx.notify();
    });
  }
  close() {
    closeOverlay(this.p.overlay);
  }

  draw(cx) {
    watch();
    const t = theme();
    const s = store.data?.library;
    const made = s ? this[this.p.role](t, s) : { title: L('Skill library', 'Библиотека скиллов'), body: [spinner(18)] };
    return this.frame(t, made).opacity(this.up ? 1 : 0).transition('opacity', { duration: 140, easing: 'ease-out' });
  }
  // The head says what it is, tabs part what does not fit together, actions stand at the foot.
  frame(t, { mark, title, sub, tags = [], tabs = [], body, note = null, lead = [], buttons = [], enter }) {
    return v_flex().id('skl-window').track_focus(this.handle).key_context('SkillLibraryWindow').size_full().min_h(0).rounded(12).overflow_hidden().border_1().border_color(t.input).bg(t.popover).text_size(13).text_color(t.foreground).font_family(FONT())
      .on_key_down((e, cx) => {
        if (e.key === 'escape') {
          if (this.plan) this.plan = null;
          else if (this.trail.length) this.p = this.trail.pop();
          else this.close();
        } else if (e.key === 'enter' && enter) enter(cx);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().h(56).flex_none().pl(16).pr(10).gap(10).items_center().border_b(1).border_color(t.border)
        .children(this.trail.length ? [iconButton(t, 'skl-w-back', 'chevron-left', L('Back', 'Назад'), () => {
          this.p = this.trail.pop();
          this.plan = null;
        }, 15)] : []).children(mark ? [mark] : [])
        .child(v_flex().flex_1().min_w(0).gap(1).child(div().w_full().truncate().text_size(15).font_semibold().child(title)).children(sub ? [div().w_full().truncate().text_size(12).text_color(t.muted).child(sub)] : []))
        .children(tags).child(iconButton(t, 'skl-w-x', 'x', L('Close', 'Закрыть'), () => this.close())))
      .children(tabs.length > 1 ? [h_flex().flex_none().px(20).gap(20).border_b(1).border_color(t.border).children(tabs.map(([id, label]) => tab(t, `skl-pane-${id}`, label, this.pane === id, () => (this.pane = id))))] : [])
      .child(div().id(`skl-w-body-${this.pane}`).flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().w_full().children(body)))
      .children(note ? [note] : [])
      .children(lead.length || buttons.length ? [h_flex().h(54).flex_none().px(14).gap(8).items_center().border_t(1).border_color(t.border).children(lead).child(div().flex_1()).children(buttons)] : []);
  }
  page(...parts) {
    return v_flex().w_full().px(22).py(18).gap(14).children(parts.flat().filter(Boolean));
  }
  facts(t, rows) {
    return v_flex().w_full().rounded(8).border_1().border_color(t.border).overflow_hidden().children(rows.filter(r => r[1]).map(([key, value], i) => h_flex().w_full().px(14).py(9).gap(14).items_start().when(i > 0, x => x.border_t(1).border_color(t.border))
      .child(div().w(120).flex_none().text_size(12.5).text_color(t.muted).child(key)).child(typeof value === 'string' ? div().flex_1().min_w(0).text_size(12.5).line_height('18px').child(value) : value)));
  }
  chips(t, ids) {
    return h_flex().flex_1().min_w(0).flex_wrap().gap(5).children(ids.map(id => div().id(`skl-near-${id}`).px(8).rounded(6).bg(t.hover).text_size(12).line_height('22px').cursor_pointer().hover(x => x.bg(t.selected)).on_click((_e, cx) => {
      this.into({ role: 'skill', id, name: id });
      cx.notify();
    }).child(id)));
  }
  // Another thing in the same window, with the way back.
  into(p) {
    this.trail.push(this.p);
    this.p = { overlay: this.p.overlay, ...p };
    this.pane = null;
    this.plan = null;
  }

  // --- A switch that reaches far is shown first and done after a second press

  // Of a pack, and of whatever goes to all projects: the folders of many projects change.
  propose(at, item, on, title) {
    const { cx } = this;
    const key = `${at.id}/${item}`;
    this.plan = { key, at, item, on, title, places: null };
    cx.spawn(async cx => {
      const plan = this.plan;
      try {
        plan.places = (await ask('foresee', { target: at.id, item, on })).places;
      } catch (e) {
        plan.error = e.message;
      }
      cx.notify();
    });
  }
  proposal(t, s) {
    const { plan } = this;
    if (!plan) return null;
    const c = hue(t);
    const list = plan.places ? consequences(s, plan.places) : [];
    const head = plan.on ? L(`Add ${plan.title} to ${into(plan.at)}?`, `Поставить ${plan.title} в ${into(plan.at)}?`) : L(`Take ${plan.title} away from ${outOf(plan.at)}?`, `Убрать ${plan.title} из ${outOf(plan.at)}?`);
    return v_flex().flex_none().px(16).py(12).gap(9).border_t(1).border_color(t.border).bg(t.hover)
      .child(div().font_semibold().child(head))
      .children(plan.error ? [quiet(t, plan.error)] : !plan.places ? [h_flex().gap(8).text_size(12.5).text_color(t.muted).child(spinner(13)).child(L('Looking at what will change', 'Смотрю, что изменится'))]
        : !list.length ? [quiet(t, L('No files will change, only the list', 'Файлы не изменятся, только список'))]
          : list.map(x => h_flex().w_full().gap(9).items_start().child(h_flex().h(18).items_center().child(dot(x.kind === 'comes' ? c.in : t.ansi1)))
            .child(v_flex().flex_1().min_w(0).child(div().text_size(12.5).line_height('18px').child(`${x.title} · ${x.where}`)).child(div().w_full().truncate().text_size(12).text_color(t.muted).child(x.what)))))
      .child(h_flex().gap(8).justify_end().child(button(t, 'skl-plan-no', L('Cancel', 'Отмена'), () => (this.plan = null)))
        .child(button(t, 'skl-plan-yes', plan.on ? L('Add', 'Поставить') : L('Take away', 'Убрать'), () => {
          this.plan = null;
          const { at, item, on, title } = plan;
          switchOn(at.id, item, on, { doing: on ? L(`Putting ${title}`, `Ставлю ${title}`) : L(`Taking ${title} away`, `Убираю ${title}`), said: on ? L(`${title} is added to ${into(at)}`, `${title} поставлен в ${into(at)}`) : L(`${title} is gone from ${outOf(at)}`, `${title} убран из ${outOf(at)}`) });
        }, { kind: plan.on ? 'main' : 'danger', off: !plan.places })));
  }
  // The map of one thing: each place with its switch. stands(at): { on, about, fixed }.
  places(t, s, name, item, stands) {
    const c = hue(t);
    const list = [...s.targets].sort((a, b) => Number(b.id === GLOBAL) - Number(a.id === GLOBAL) || Number(b === store.place) - Number(a === store.place));
    return v_flex().w_full()
      .child(h_flex().h(46).px(14).gap(10).items_center().rounded(10).border_1().border_color(t.border).child(icon(item.startsWith('pack:') ? 'layers' : 'skill', 16, t.muted)).child(div().flex_1().min_w(0).truncate().font_semibold().child(name)))
      .children(list.map((at, i) => {
        const key = `${at.id}/${item}`;
        const is = stands(at);
        const on = wished(key, is.on);
        const going = busy(key);
        const press = !at.exists || going || is.fixed ? null : () => (item.startsWith('pack:') || at.id === GLOBAL ? this.propose(at, item, !on, name) : turn(at, item, !on));
        return lane(t, `skl-at-${at.id}`, i === list.length - 1, going, true, [dot(on || is.fixed ? c.in : t.selected), icon(at.id === GLOBAL ? 'globe' : 'folder', 14, t.muted),
          div().min_w(0).truncate().child(at.id === GLOBAL ? L('Global, in every project', 'Глобально, во всех проектах') : at.title), div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(is.about ?? (at.exists ? '' : L('not on this computer', 'нет на этом компьютере'))),
          going ? spinner(13) : knob(t, key, on, Boolean(press))], press);
      }));
  }

  // --- One skill

  read(dir) {
    if (!dir || store.texts.has(dir)) return;
    store.texts.set(dir, null);
    this.cx.spawn(async cx => {
      store.texts.set(dir, await ask('read', { dir }).catch(e => ({ error: e.message, files: [] })));
      cx.notify();
    });
  }
  compare(at, r) {
    const key = `${at.id}/${r.name}`;
    if (store.diffs.has(key)) return store.diffs.get(key);
    store.diffs.set(key, null);
    this.cx.spawn(async cx => {
      store.diffs.set(key, await ask('diff', { target: at.id, name: r.name }).then(d => d.patch, e => e.message));
      cx.notify();
    });
    return null;
  }
  skill(t, s) {
    const { p } = this;
    const x = skillOf(s, p.id);
    const c = hue(t);
    const at = s.targets.find(q => q.id === p.at) ?? store.place;
    const r = at?.rows.find(r => (x ? r.id === x.id : r.name === p.name)) ?? null;
    const asks = r && stuck(at).includes(r);
    const two = asks && differs(r);
    const dir = x ? folderIn(s, x.id, home()) : p.path;
    const text = store.texts.get(dir);
    this.read(dir);
    const tabs = [...(two ? [['diff', L('What has changed', 'Что изменено')]] : []), ['text', L('Document', 'Документ')], ...(x ? [['places', L('Where it stands', 'Где стоит')], ['about', L('Details', 'Подробно')]] : [])];
    this.pane = tabs.some(([id]) => id === this.pane) ? this.pane : tabs[0][0];
    const agent = store.here?.agent;
    const mine = store.data.at ? placeOf(s, store.data.at.project, home()) : null;
    const ready = agent && (x ? standsIn(s, mine, x.id) : p.path && at === mine);
    const link = url => {
      const to = url.split('#')[0];
      if (/^[a-z][a-z+.-]*:/i.test(url)) openLink(url);
      else if (to) this.leave(to.startsWith('/') ? to : `${dir}/${to.replace(/^\.\//, '')}`);
    };
    const body = {
      diff: () => [this.page(this.patches(t, this.compare(at, r)))],
      places: () => [this.page(this.places(t, s, x.id, x.id, q => {
        const how = comes(q, x.id);
        return { on: Boolean(how), fixed: !how && q.id !== GLOBAL && standsIn(s, q, x.id) === 'global',
          about: how?.by === 'pack' ? L(`pack ${how.of}`, `из пака ${how.of}`) : how?.by === 'need' ? L(`${how.of} needs it`, `нужен для ${how.of}`) : !how && q.id !== GLOBAL && standsIn(s, q, x.id) === 'global' ? L('stands globally', 'стоит глобально') : null };
      }))],
      about: () => [this.page(this.mode(t, x), this.facts(t, [[L('Description', 'Описание'), x.description], [L('Author', 'Автор'), x.author ?? L('My own', 'Свой')], [L('Used', 'Вызовы'), useOf(s, x) || L('no data', 'нет данных')], [L('Lines', 'Строк'), String(x.lines)],
        [L('Needs', 'Нужны'), x.needs.length ? this.chips(t, x.needs) : null], [L('Needed by', 'Нужен для'), x.neededBy.length ? this.chips(t, x.neededBy) : null], [L('Folder', 'Папка'), dir.replace(home(), '~')]]),
        text?.files?.length ? this.files(t, dir, text.files) : null)],
      text: () => [this.page(!text ? bones(t, 5) : text.error ? quiet(t, text.error) : TextView.markdown(`skl-text-${dir}`, text.text).raw_html(false).selectable(true).on_link_click(link).w_full().text_size(13.5).line_height('21px'))],
    }[this.pane]();
    const go = r?.todo ? [button(t, 'skl-w-sync', L('Sync', 'Синхронизировать'), () => act(`one/${r.name}`, 'sync', { rows: [{ target: at.id, name: r.name, fp: r.fp }] }, { doing: L('Syncing', 'Синхронизирую'), said: L('Done', 'Готово') }), { kind: 'main', busy: busy(`one/${r.name}`) })] : [];
    const use = ready ? [button(t, 'skl-w-use', L('Use in the chat', 'Вызвать в чате'), () => {
      tell(call(x?.name ?? p.name, agent), true);
      this.close();
    }, { kind: asks || r?.todo ? '' : 'main' })] : [];
    const state = asks ? r.rivals ? L('two versions', 'две версии') : r.state : r?.todo ? r.state : null;
    return {
      mark: dot(asks || r?.todo ? c.wait : c.in, 9, Boolean(r?.todo)), title: x?.id ?? p.name, sub: x ? [x.author ?? L('My own', 'Свой'), useOf(s, x), x.caption !== x.description ? x.caption : null].filter(Boolean).join(' · ') : p.about,
      tags: state ? [pill(t, state)] : [], tabs, body,
      note: this.proposal(t, s) ?? (asks ? this.question(t, at, r) : null),
      lead: dir ? [button(t, 'skl-w-file', L('Open the file', 'Открыть файл'), () => this.leave(`${dir}/SKILL.md`), { glyph: 'file-text' })] : [], buttons: [...use, ...go],
    };
  }
  // The file opens in the panel beside the chat, under this window.
  leave(path) {
    openFile(path);
    this.close();
  }
  files(t, dir, list) {
    return v_flex().w_full().gap(4).child(div().text_size(12).text_color(t.muted).child(L(`More files: ${list.length}`, `Ещё файлы: ${list.length}`))).children(list.slice(0, 40).map(f =>
      h_flex().id(`skl-of-${f}`).h(28).px(8).gap(8).items_center().rounded(6).cursor_pointer().text_size(12.5).hover(x => x.bg(t.hover)).on_click(() => this.leave(`${dir}/${f}`)).child(icon('file-text', 13, t.dim)).child(div().min_w(0).truncate().child(f))));
  }
  mode(t, x) {
    const key = `mode/${x.id}`;
    const on = wished(key, x.byName);
    return h_flex().id('skl-mode').w_full().px(14).py(9).gap(12).items_center().rounded(8).border_1().border_color(t.border).when(!busy(key), el => el.cursor_pointer().on_click((_e, cx) => {
      act(key, 'mode', { ids: [x.id], byName: !on }, { wish: [key, !on], doing: L('Changing the skill', 'Меняю скилл'), said: !on ? L('Only you start it. Sync to give it to the projects', 'Запускаешь только ты. Синхронизируй, чтобы раздать проектам') : L('The agent starts it, too. Sync to give it to the projects', 'Запускает и агент. Синхронизируй, чтобы раздать проектам') });
      cx.notify();
    }))
      .child(v_flex().flex_1().min_w(0).child(div().child(L('Only I start it', 'Запускаю только я'))).child(div().text_size(12).text_color(t.muted).child(L('The agent does not take it by itself', 'Сам агент его не берёт')))).child(knob(t, key, on, !busy(key)));
  }
  question(t, at, r) {
    const key = `${at.id}/${r.name}`;
    const list = answers(at, r);
    const going = list.some(a => busy(`${key}/${a.id}`));
    return v_flex().flex_none().px(16).py(12).gap(9).border_t(1).border_color(t.border).bg(t.hover)
      .child(div().text_size(12.5).line_height('18px').child(r.rivals ? L(`Two versions of one skill in ${titleOf(at)}. Which one stays?`, `Две версии одного скилла: ${titleOf(at)}. Какая остаётся?`) : differs(r) ? L(`The text in ${titleOf(at)} differs from the library. Which one is right?`, `Текст отличается от библиотеки: ${titleOf(at)}. Какой верный?`) : `${titleOf(at)}: ${r.state}`))
      .children(list.length ? [h_flex().w_full().flex_wrap().gap(7).children(going ? [h_flex().h(28).items_center().child(spinner(14))] : list.map(a => {
        const id = `${key}/${a.id}`;
        const sure = this.sure === id;
        return button(t, `skl-answer-${id}`, sure ? L('Press again', 'Нажми ещё раз') : a.label, cx => {
          if (a.sure && !sure) {
            this.sure = id;
            cx.timer.after(SURE, cx => {
              if (this.sure === id) this.sure = null;
              cx.notify();
            });
            return;
          }
          act(id, a.action, a.data, { doing: L(`Settling ${r.name}`, `Разбираю ${r.name}`), said: answer => (answer.clash ? L('The same lines differ, the text has to be finished by hand', 'Изменены одни и те же строки, текст нужно слить вручную') : L(`${r.name}: done`, `${r.name}: готово`)) });
        }, { kind: sure ? 'danger' : a.main ? 'main' : '' });
      }))] : []);
  }
  // Minus is the library, plus is what stands in the place.
  patches(t, list) {
    if (!list) return bones(t, 4);
    if (typeof list === 'string' || !list.length) return quiet(t, list.length ? list : L('The texts are the same', 'Тексты одинаковые'));
    const mono = shared('kit.font')?.code ?? settings()?.font_family ?? 'JetBrains Mono';
    let left = LINES;
    const line = x => {
      if (x[0] === '@') return div().h(9);
      const tint = x[0] === '+' ? t.ansi2 : x[0] === '-' ? t.ansi1 : null;
      return div().w_full().px(10).font_family(mono).text_size(12).line_height('18px').text_color(tint ? t.foreground : t.dim).when(Boolean(tint), el => el.bg(`${tint.slice(0, 7)}22`)).child(x.slice(1) || ' ');
    };
    return v_flex().w_full().gap(10).children(list.map(f => {
      const lines = f.lines.slice(0, Math.max(0, left));
      left -= lines.length;
      return v_flex().w_full().rounded(8).overflow_hidden().border_1().border_color(t.border).py(5).child(div().px(10).pb(4).text_size(12).text_color(t.muted).truncate().child(f.file)).children(lines.map(line));
    })).children(left <= 0 ? [quiet(t, L('The rest is in the files', 'Остальное – в файлах'))] : []);
  }

  // --- A pack

  pack(t, s) {
    const x = s.packs.find(q => q.id === this.p.id);
    if (!x) return { title: this.p.id, body: [this.page(quiet(t, L('There is no such pack any more', 'Такого пака больше нет')))] };
    const tabs = [['skills', L(`Skills ${x.skills.length}`, `Скиллы ${x.skills.length}`)], ['order', L('Order of work', 'Порядок работы')], ['places', L('Where it stands', 'Где стоит')], ['open', L('Repository', 'Репозиторий')]];
    this.pane = this.pane ?? 'skills';
    const open = publicOf(x);
    const fresh = x.from && news(s).find(u => u.id === x.from);
    const page = x.publish?.page ?? x.page;
    const c = hue(t);
    const top = globalOf(s);
    return {
      mark: icon('layers', 18, t.muted), title: x.id, sub: [L('Pack', 'Пак'), x.when].filter(Boolean).join(' · '), tags: open ? [seal(t, open)] : [], tabs,
      body: this.pane === 'order' ? [this.page(this.scheme(t, x))] : this.pane === 'open' ? [this.page(this.repository(t, x, page))] : this.pane === 'places' ? [this.page(quiet(t, L('A pack goes to a project whole. Before anything changes you see what will come and go', 'Пак ставится в проект целиком. Сначала увидишь, что появится и что уйдёт')), this.places(t, s, x.id, `pack:${x.id}`, at => {
        const on = at.packs.includes(x.id);
        const above = !on && at.id !== GLOBAL && !at.flat && top.packs.includes(x.id);
        return { on, fixed: above, about: above ? L('stands globally', 'стоит глобально') : null };
      }))]
        : [div().h(8), ...x.skills.map(id => {
          const k = skillOf(s, id);
          return row(t, `skl-in-${id}`, { mark: dot(k ? c.in : t.ansi1), name: id, sub: k ? k.caption || k.description : L('not in the library', 'нет в библиотеке'), press: k ? () => this.into({ role: 'skill', id, name: k.name }) : null });
        })],
      note: this.proposal(t, s) ?? this.stopped(t, x),
      lead: /^https?:/.test(page ?? '') ? [button(t, 'skl-w-page', L('Open the repository', 'Открыть репозиторий'), () => openLink(page), { glyph: 'globe' })] : [],
      buttons: x.publish?.behind ? [...(x.publish.sent ? [button(t, 'skl-w-plan', L('What will go', 'Что уйдёт'), () => openPanel(planPage(x.id)))] : []), sendButton(t, 'skl-w-send', x, 'main')]
        : fresh ? [button(t, 'skl-w-news', L('What is new', 'Что нового'), () => this.into({ role: 'news', id: fresh.id }), { kind: 'main' })]
          : !x.publish && !x.from ? [button(t, 'skl-w-publish', L('Publish', 'Опубликовать'), () => openPanel(planPage(x.id)))] : [],
    };
  }
  // The same picture as in the panel and in README of the pack.
  scheme(t, x) {
    if (!store.flows.has(x.id)) {
      store.flows.set(x.id, null);
      this.cx.spawn(async cx => {
        store.flows.set(x.id, await ask('flow', { id: x.id }).catch(e => ({ error: e.message })));
        cx.notify();
      });
    }
    const flow = store.flows.get(x.id);
    if (!flow) return h_flex().w_full().justify_center().py(30).child(spinner(18));
    if (flow.error) return quiet(t, flow.error);
    const { route, routes, picture, problems, unseen, order } = schemeOf(flow, this.route, t.popover, SCHEME);
    return [
      problems.length ? v_flex().w_full().gap(6).child(div().font_medium().child(L('There is a mistake in the description, so it is not drawn', 'В описании ошибка, поэтому схема не нарисована'))).children(problems.map(p => quiet(t, p))) : null,
      routes.length ? h_flex().w_full().justify_center().child(segments(t, 'skl-route', routes, route, id => (this.route = id))) : null,
      picture ? h_flex().w_full().justify_center().child(image(picture.path).w(picture.w).h(picture.h).flex_none()) : null,
      unseen ? quiet(t, unseen) : null,
      order ? null : quiet(t, L(`To see the order of work, say to your agent: “draw a scheme of the pack ${x.id}”`, `Чтобы увидеть порядок работы, скажи агенту: «нарисуй схему пака ${x.id}»`)),
    ];
  }
  // Why the pack did not go, over the tab that says it, too.
  stopped(t, x) {
    const { note } = store;
    if (note?.page !== planPage(x.id)) return null;
    return h_flex().flex_none().px(16).py(12).gap(10).items_center().border_t(1).border_color(t.border).bg(t.hover)
      .child(icon('alert', 15, t.ansi1)).child(div().flex_1().min_w(0).text_size(12.5).line_height('18px').child(note.text)).child(button(t, 'skl-w-look', L('Look', 'Посмотреть'), () => openPanel(note.page)));
  }
  // Where the pack lives besides this library. A first publication and whatever stops a sending are settled in the panel, beside the plan.
  repository(t, { publish: far, from }, page) {
    if (!far && !from) return quiet(t, L('The pack stands only in your library. Publish it, and others install it whole from a repository of its own. The browser shows the plan first', 'Пак есть только в твоей библиотеке. Опубликуй, и другие поставят его целиком из его репозитория. Сначала браузер покажет план'));
    const address = /^https?:/.test(page) ? div().id('skl-page').flex_1().min_w(0).text_size(12.5).line_height('18px').text_color(t.ansi4).cursor_pointer().hover(x => x.opacity(0.75)).on_click(() => openLink(page)).child(page.replace(/^https?:\/\//, '')) : page;
    return this.facts(t, far
      ? [[L('Address', 'Адрес'), address], [L('State', 'Состояние'), !far.sent ? L('Nothing is sent yet', 'Ещё ничего не отправлено') : far.behind ? L('Behind the library', 'Отстаёт от библиотеки') : L('Holds the same as the library', 'То же, что в библиотеке')], [L('Not sent yet', 'Не отправлено'), far.behind ? far.text : null]]
      : [[L('Address', 'Адрес'), address], [L('Author', 'Автор'), L('The author keeps this pack. Its updates change nothing until you accept them', 'Пак ведёт автор. Его обновления ничего не меняют, пока не примешь')]]);
  }

  // --- News of an author

  news(t, s) {
    const u = news(s).find(x => x.id === this.p.id);
    if (!u) return { mark: icon('circle-check', 18, hue(t).in), title: this.p.id, body: [this.page(quiet(t, L('You have the latest texts of this author', 'У тебя последние тексты этого автора')))] };
    const key = `news/${u.id}`;
    const clash = u.skills.filter(x => x.clash?.length);
    return {
      mark: dot(hue(t).news, 9), title: u.id, sub: newsText(u),
      body: [this.page(clash.length ? quiet(t, L(`The same lines were changed by you: ${clash.map(x => x.ref).join(', ')}`, `Те же строки изменены и у тебя: ${clash.map(x => x.ref).join(', ')}`)) : null,
        ...(u.pack ? this.composition(t, u.pack) : []),
        ...u.skills.filter(x => !(x.gone && x.left)).map(x => v_flex().w_full().gap(7).child(h_flex().gap(8).items_center().child(div().font_semibold().child(x.left ? L(`${x.ref} – left the pack`, `${x.ref} – вышел из пака`) : x.ref)).children(x.findings?.length ? [this.remarks(t, x)] : [])).child(x.gone ? quiet(t, L('The author has removed it', 'Автор его удалил')) : x.patch?.length ? this.patches(t, x.patch) : quiet(t, L('No changes in the text', 'Текст не изменился')))))],
      buttons: [button(t, 'skl-w-skip', L('Skip this version', 'Пропустить версию'), () => {
        act(key, 'skip', { source: u.id }, { doing: L('Skipping', 'Пропускаю'), said: L('Skipped until the next version', 'Пропущено до следующей версии') });
        this.close();
      }), button(t, 'skl-w-take', L('Update', 'Обновить'), () => {
        takeNews(u, (u.pack?.added ?? []).map(x => x.ref).filter(ref => this.picked.has(ref)));
        this.close();
      }, { kind: 'main', busy: busy(key) })],
    };
  }

  // The author has put the pack together anew: nothing joins it or leaves it without the person's word.
  composition(t, p) {
    const line = (mark, name, about, more = {}) => row(t, `skl-comp-${name}`, { opens: false, mark, name, sub: about, ...more }).mx(0);
    return [
      p.flaw ? quiet(t, p.flaw) : null,
      p.when ? quiet(t, L(`New purpose: ${p.when}`, `Новое назначение: ${p.when}`)) : null,
      p.added.length ? v_flex().w_full().gap(4).child(quiet(t, L('New in the pack. Pick the ones to take', 'Новые в паке. Отметь, какие взять'))).children(p.added.map(x => line(this.box(t, this.picked.has(x.ref)), x.name, [x.neededBy.length && L(`needed by ${x.neededBy.join(', ')}`, `без него не работают: ${x.neededBy.join(', ')}`), x.description].filter(Boolean).join(' · '), {
        press: () => {
          if (!this.picked.delete(x.ref)) this.picked.add(x.ref);
        },
        side: this.remarks(t, x),
      }))) : null,
      p.gone.length ? v_flex().w_full().gap(4).child(quiet(t, L('The author has taken these out. In your pack they stay until you take them out', 'Автор убрал их из пака. В твоём они останутся, пока не уберёшь сам'))).children(p.gone.map(x => line(dot(t.dim), x.name, null))) : null,
      ...p.needs.map(x => quiet(t, x.on ? L(`${x.name} now needs ${x.need}`, `${x.name} теперь не работает без ${x.need}`) : L(`${x.name} no longer needs ${x.need}`, `${x.name} больше не требует ${x.need}`))),
    ];
  }

  // --- Two texts in one file between marks: a person or an agent finishes it, then the library takes it

  merge(t, s) {
    const c = s.clashes.find(x => x.key === this.p.id);
    if (!c) return { mark: icon('circle-check', 18, hue(t).in), title: this.p.id, body: [this.page(quiet(t, L('Merged', 'Слито')))] };
    const key = `merge/${c.key}`;
    return {
      mark: dot(hue(t).ask, 9), title: c.key, sub: L('Two texts to finish by hand', 'Два текста нужно слить вручную'),
      body: [this.page(quiet(t, L('The same lines were changed in two texts. Both are in the file, between marks. Ask the agent or finish it yourself, then press “Finished”', 'Одни и те же строки изменены в двух текстах. Оба лежат в файле, между метками. Попроси агента или закончи сам, потом нажми «Готово»')))],
      lead: [button(t, 'skl-w-open', L('Open the file', 'Открыть файл'), () => this.leave(`${c.path.replace(/^~/, home())}/${c.files[0] ?? 'SKILL.md'}`), { glyph: 'file-text' })],
      buttons: [button(t, 'skl-w-done', L('Finished', 'Готово'), () => act(key, 'resolve', { key: c.key }, { doing: L('Taking the text', 'Забираю текст'), said: L('The library has the new text', 'Библиотека взяла новый текст') }), { busy: busy(key) }),
        button(t, 'skl-w-ask', L('Ask the agent', 'Попросить агента'), () => {
          tell(askMerge(c));
          this.close();
        }, { kind: 'main' })],
    };
  }

  // --- Skills from a repository: what there is, what the check has found, and where to

  find() {
    const address = this.address.value().trim();
    if (!address || this.finding) return;
    Object.assign(this, { finding: true, error: null, found: null });
    this.picked.clear();
    this.cx.spawn(async cx => {
      try {
        this.found = (await ask('source', { address }, 120000)).skills;
        const free = this.found.filter(x => !x.have && !x.flaws);
        if (free.length === 1) this.picked.add(free[0].ref);
      } catch (e) {
        this.error = e.message;
      }
      this.finding = false;
      cx.notify();
    });
  }
  // A box to tick. have: it is ticked for good, off: it cannot be.
  box(t, on, have, off) {
    return h_flex().size(18).flex_none().items_center().justify_center().rounded(5).border(1.5).border_color(on ? t.accent : t.input).when(on, el => el.bg(t.accent)).when(Boolean(have || off), el => el.opacity(0.4)).children(on || have ? [icon('check', 12, on ? t.accent_foreground : t.muted)] : []);
  }
  // What the check has found in a skill that is not taken yet.
  remarks(t, { name, findings: list }) {
    if (!list.length) return null;
    return h_flex().id(`skl-why-${name}`).gap(5).items_center().text_size(12).text_color(list.some(f => f.level === 'stop') ? t.ansi1 : hue(t).wait).tooltip(list.map(f => `${f.file}${f.line ? `:${f.line}` : ''}: ${f.title}`).join('\n')).child(icon('alert', 13)).child(L(`found: ${list.length}`, `находок: ${list.length}`));
  }
  add(t, s) {
    const at = this.to === GLOBAL || !store.mine ? globalOf(s) : store.mine;
    const picked = (this.found ?? []).filter(x => this.picked.has(x.ref));
    const stops = picked.filter(x => x.findings.some(f => f.level === 'stop'));
    const line = x => {
      const on = this.picked.has(x.ref);
      return row(t, `skl-get-${x.ref}`, { opens: false, name: x.name, sub: x.flaws || x.description, press: x.have || x.flaws ? null : () => {
        if (!this.picked.delete(x.ref)) this.picked.add(x.ref);
      },
      mark: this.box(t, on, x.have, x.flaws),
      side: x.have ? pill(t, L('in the library', 'уже есть')) : x.flaws ? pill(t, L('does not fit', 'не подходит')) : this.remarks(t, x) });
    };
    const to = [...(store.mine ? [[store.mine.id, titleOf(store.mine)]] : []), [GLOBAL, L('Every project', 'Во все проекты')]];
    return {
      mark: icon('plus', 18, t.muted), title: L('Add skills', 'Добавить скиллы'), sub: L('From a repository on GitHub or any Git address', 'Из репозитория на GitHub или по любому адресу Git'), enter: () => this.find(),
      body: [v_flex().w_full().py(14).gap(10)
        .child(h_flex().w_full().px(16).gap(8).child(h_flex().flex_1().min_w(0).h(34).px(11).items_center().rounded(8).border_1().border_color(t.input).child(Input.new(this.address).flex_1().h(28).text_size(13).text_color(t.foreground)))
          .child(button(t, 'skl-w-find', L('Look', 'Посмотреть'), () => this.find(), { busy: Boolean(this.finding), kind: this.found ? '' : 'main' }).h(34)))
        .children(this.error ? [div().px(16).child(quiet(t, this.error))] : this.finding ? [bones(t, 4)] : this.found ? [v_flex().w_full().children(this.found.map(line))] : [div().px(16).child(quiet(t, L('First you see what is there and what the check has found. Nothing is installed without your press', 'Сначала увидишь, что там лежит и что нашла проверка. Без твоего нажатия ничего не поставится')))])],
      lead: this.found?.length ? [div().text_size(12.5).text_color(t.muted).child(L('To', 'Куда')), ...to.map(([id, label]) => button(t, `skl-to-${id}`, label, () => (this.to = id), { kind: at.id === id ? 'main' : '' }))] : [],
      buttons: this.found?.length ? [button(t, 'skl-w-add', stops.length ? L('Add anyway', 'Всё равно поставить') : L(`Add ${picked.length || ''}`.trim(), `Поставить ${picked.length || ''}`.trim()), () => {
        const refs = picked.map(x => x.ref);
        addAll(`add/${refs.join()}`, at, refs, stops.length > 0);
        this.close();
      }, { kind: stops.length ? 'danger' : 'main', off: !picked.length })] : [],
    };
  }
}

const addAll = (key, at, refs, agree) => work({ key, question: 'add', data: { target: at.id, refs, agree }, doing: L(`Adding ${skillsText(refs.length)}`, `Ставлю ${skillsText(refs.length)}`), said: L(`Added to ${into(at)}: ${skillsText(refs.length)}`, `Поставлено в ${into(at)}: ${skillsText(refs.length)}`) });

import { useMemo, useState } from 'react';
import { Install, NewSkill, PackDialog, usePlacing } from '../dialogs';
import { ago, L, skills as skillsText } from '../i18n';
import { isForeign, isLibrary, isOld, news, places, sourceName, target, updates } from '../model';
import { Matrix } from '../matrix';
import { SkillCard, SkillRow, useSkillMenu, Where } from '../skill-parts';
import { useStore } from '../store';
import type { Skill, Update } from '../types';
import { Btn, Chips, Confirm, Empty, FindingRow, Icon, IconBtn, Link, Menu, Page, Search, Segment, Tabs } from '../ui';

type Kind = 'all' | 'own' | 'foreign' | 'local' | 'name' | 'old';
type View = 'cards' | 'list' | 'table';
// The filters stay as they were when the person comes back to the list.
const kept = { q: '', place: '', view: (localStorage.getItem('skl-view') ?? 'cards') as View };

export function Skills() {
  const { s, path, go, open } = useStore();
  const tab = path[1] === 'updates' || path[1] === 'trash' ? path[1] : 'all';
  const [, again] = useState(0);
  const set = (change: Partial<typeof kept>) => (Object.assign(kept, change), again(n => n + 1));
  const kind = (path[1] === 'all' && path[2] ? path[2] : 'all') as Kind;
  const [selected, setSelected] = useState(new Set<string>());

  return (
    <Page title={L('Skills', 'Скиллы')} actions={<><Btn icon="plus" onClick={() => open(<NewSkill />)}>{L('New', 'Новый')}</Btn><Btn kind="primary" icon="load" onClick={() => open(<Install />)}>{L('Install', 'Установить')}</Btn></>}>
      <Tabs value={tab} onChange={t => go(...(t === 'all' ? ['skills'] : ['skills', t]))} items={[['all', L('All', 'Все')], ['updates', L('Updates', 'Обновления'), news(s).length], ['trash', L('Trash', 'Корзина'), s.trash.length]]} />
      {tab === 'updates' ? <Updates /> : tab === 'trash' ? <Trash /> : <All kind={kind} set={set} selected={selected} setSelected={setSelected} />}
    </Page>
  );
}

function All({ kind, set, selected, setSelected }: { kind: Kind; set: (c: Partial<typeof kept>) => void; selected: Set<string>; setSelected: (s: Set<string>) => void }) {
  const { s, go, act, open } = useStore();
  const { place: put, toPack } = usePlacing();
  const menu = useSkillMenu();
  const { q, place, view } = kept;

  // Where each skill stands is counted once per state, not on every key press.
  const at = useMemo(() => new Map(s.skills.map(x => [x.id, places(s, x.id).map(t => t.id)])), [s]);
  const here = (x: Skill) => !place || (place === '-' ? isLibrary(x) && !at.get(x.id)!.length : at.get(x.id)!.includes(place));
  const is: Record<Kind, (x: Skill) => boolean> = {
    all: x => Boolean(place) || view === 'table' || isLibrary(x),
    own: x => x.source === 'own', foreign: isForeign, local: x => !isLibrary(x), name: x => x.byName, old: x => isOld(s, x),
  };
  const inPlace = s.skills.filter(here);
  const list = inPlace.filter(is[kind]).filter(x => `${x.name} ${x.caption} ${x.description}`.toLowerCase().includes(q.trim().toLowerCase()));
  const chips = ([['all', place || view === 'table' ? L('All', 'Все') : L('In the library', 'В библиотеке')], ['own', L('Mine', 'Свои')], ['foreign', L('From others', 'Чужие')], ['local', L('Only in projects', 'Только в проектах')], ['name', L('By name', 'По имени')], ['old', L('Not opened lately', 'Давно не открывали')]] as [Kind, string][])
    .map(([k, text]): [Kind, string, number] => [k, text, inPlace.filter(is[k]).length])
    .filter(([k, , n]) => n || k === 'all' || k === kind);

  const groups = [...Map.groupBy(list, x => x.source)].sort(([a], [b]) => Number(b === 'own') - Number(a === 'own') || Number(a === 'project') - Number(b === 'project') || a.localeCompare(b));
  const flip = (ids: string[]) => {
    const next = new Set(selected);
    const all = ids.every(id => next.has(id));
    ids.forEach(id => (all ? next.delete(id) : next.add(id)));
    setSelected(next);
  };
  const clear = () => setSelected(new Set());
  const chosen = s.skills.filter(x => selected.has(x.id));
  const mine = chosen.filter(isLibrary).map(x => x.id);

  const spots: [string, string, number][] = [
    ['', L('Anywhere', 'Любые'), (view === 'table' ? s.skills : s.skills.filter(isLibrary)).length],
    ...s.targets.map((t): [string, string, number] => [t.id, t.title, s.skills.filter(x => at.get(x.id)!.includes(t.id)).length]),
    ['-', L('Not installed', 'Нигде не стоят'), s.skills.filter(x => isLibrary(x) && !at.get(x.id)!.length).length],
  ];
  return (
    <div className="browse">
      <aside className="spots" aria-label={L('Project', 'Проект')}>
        {spots.filter(([id, , n]) => n || id === place || !id).map(([id, text, n]) => <button key={id} aria-pressed={id === place} onClick={() => set({ place: id })}><span className="clip">{text}</span><i>{n}</i></button>)}
      </aside>
      <div className="found">
        <div className="line" id="find">
          <Search value={q} onChange={v => set({ q: v })} placeholder={L('Find a skill', 'Найти скилл')} hint="/" />
          <Segment label={L('View', 'Вид')} value={view} onChange={v => (localStorage.setItem('skl-view', v), set({ view: v }))} items={[['cards', <Icon n="grid" />, L('Cards', 'Карточками')], ['list', <Icon n="list" />, L('List', 'Списком')], ['table', <Icon n="table" />, L('Skills by projects', 'Скиллы по проектам')]]} />
        </div>
        <Chips items={chips} value={kind} onChange={k => go(...(k === 'all' ? ['skills'] : ['skills', 'all', k]))} />
        {view === 'table' && list.length > 0 && <Matrix groups={groups} />}
        {view !== 'table' && groups.map(([source, x]) => (
          <section key={source}>
            <div className="section-head">
              <h2 className={source.includes('/') ? 'mono' : ''}>{sourceName(source)}</h2><span className="dim">{x.length}</span>
              <SourceSide source={source} />
              <span className="grow" />
              <Link onClick={() => flip(x.map(y => y.id))}>{x.every(y => selected.has(y.id)) ? L('Clear', 'Снять') : L('Choose all', 'Выбрать все')}</Link>
            </div>
            {view === 'cards'
              ? <div className={`cards ${selected.size ? 'choosing' : ''}`}>{x.map(y => <SkillCard key={y.id} x={y} selected={selected.has(y.id)} onSelect={() => flip([y.id])} />)}</div>
              : <div className={`box ${selected.size ? 'choosing' : ''}`}>{x.map(y => <SkillRow key={y.id} x={y} selected={selected.has(y.id)} onSelect={() => flip([y.id])} side={<><span className="place wide-only"><Where x={y} /></span><Menu label={L(`Actions: ${y.name}`, `Действия: ${y.name}`)} items={menu(y)} /></>} />)}</div>}
          </section>
        ))}
        {!list.length && <Empty icon="find" action={<Btn kind="small" onClick={() => (set({ q: '', place: '' }), go('skills'))}>{L('Reset the filters', 'Сбросить фильтры')}</Btn>}>{L('Nothing found', 'Ничего не нашлось')}</Empty>}
      </div>
      {selected.size > 0 && (
        <div className="bulk" role="toolbar" aria-label={L('Chosen skills', 'Выбранные скиллы')}>
          <b>{selected.size}</b>
          {mine.length > 0 ? <>
            <Btn kind="small primary" onClick={() => put(mine, clear)}>{L('Install', 'Поставить')}</Btn>
            <Btn kind="small" onClick={() => toPack(mine, clear)}>{L('To a pack', 'В пак')}</Btn>
            <Menu label={L('More', 'Ещё')} items={[
              { icon: 'pack', text: L('New pack of these', 'Новый пак из них'), run: () => open(<PackDialog start={mine} />) },
              { icon: 'name', text: L('By name only', 'Только по имени'), run: () => act('mode', { ids: mine, byName: true }, L('Written', 'Записано')).then(clear) },
              { icon: 'bot', text: L('Let the agent choose', 'Пусть агент выбирает сам'), run: () => act('mode', { ids: mine, byName: false }, L('Written', 'Записано')).then(clear) },
            ]} />
          </> : <span className="dim">{L('First move them to the library', 'Сначала перенеси их в библиотеку')}</span>}
          <IconBtn icon="x" label={L('Clear', 'Снять выбор')} onClick={clear} />
        </div>
      )}
    </div>
  );
}

function SourceSide({ source }: { source: string }) {
  const { s, go, act } = useStore();
  const x = s.sources.find(y => y.id === source);
  if (!x) return null;
  return x.update?.skills.length
    ? <button className="tag wait" onClick={() => go('skills', 'updates')}>{L('new version', 'есть новая')}</button>
    : <><span className="mono dim wide-only">{x.commit}</span>{x.before && <Menu label={L('Version', 'Версия')} items={[{ icon: 'back', text: L(`Back to ${x.before}`, `Вернуть ${x.before}`), run: () => act('updates', { source, back: true }).then(ok => ok && go('skills', 'updates')) }]} />}</>;
}

function Updates() {
  const { s, act, busy } = useStore();
  const list = updates(s);
  const check = () => act<{ updates: string[]; failed: { source: string }[] }>('updates', {}, r => (r.failed.length ? L(`Not answered: ${r.failed.map(f => f.source).join(', ')}`, `Не ответили: ${r.failed.map(f => f.source).join(', ')}`) : r.updates.length ? L('There are new versions', 'Есть новые версии') : L('No new versions', 'Новых версий нет')));
  const button = <Btn kind={list.length ? 'small' : ''} icon="sync" busy={busy === 'updates'} onClick={check}>{L('Check', 'Проверить')}</Btn>;
  if (!list.length) return <Empty action={button}>{L('Everything is up to date', 'Всё свежее')}</Empty>;
  return <><div className="line"><span className="grow dim">{L('Nothing changes until you accept', 'Ничего не меняется, пока не примешь')}</span>{button}</div>{list.map(x => <Version key={x.id} source={x.id} u={x.update!} />)}</>;
}

function Version({ source, u }: { source: string; u: Update }) {
  const { act, go, busy, open } = useStore();
  const gone = u.skills.filter(x => x.gone);
  return (
    <section>
      <div className="section-head"><h2 className="mono">{sourceName(source)}</h2><span className="mono dim">{u.from.slice(0, 7)} → {u.to.slice(0, 7)}</span></div>
      <div className="box">
        {u.skills.map(x => (
          <details key={x.ref} className="fold">
            <summary className="row"><Icon n="next" /><b className="mono grow clip">{x.name}</b>{x.gone ? <span className="tag bad">{L('removed by the author', 'удалён автором')}</span> : <span className="dim nowrap">{(x.patch ?? []).map(p => p.file).slice(0, 2).join(', ')}{(x.patch?.length ?? 0) > 2 ? ` +${x.patch!.length - 2}` : ''}</span>}{x.findings?.length ? <span className="tag wait">{L('Look', 'Посмотри')}</span> : null}</summary>
            <div className="inside">
              {x.findings?.map(f => <FindingRow key={f.key} f={f} />)}
              {x.patch?.map(p => <div key={p.file}><div className="mono dim">{p.file}</div><div className="diff">{p.lines.map((l, i) => <div key={i} className={l[0] === '+' ? 'plus' : l[0] === '-' ? 'minus' : l === '@' ? 'gap' : ''}>{l === '@' ? '…' : l}</div>)}{!p.lines.length && <div>{L('not a text file', 'не текстовый файл')}</div>}</div></div>)}
            </div>
          </details>
        ))}
        {!u.skills.length && <div className="row dim">{L('Your skills have not changed', 'Твои скиллы в ней не изменились')}</div>}
        {u.added.length > 0 && <div className="row dim two-lines">{L('New in the repository', 'Новые в репозитории')}: {u.added.join(', ')}</div>}
        <div className="row actions">
          <Btn kind="primary small" busy={busy === 'update'} onClick={() => gone.length ? open(<Confirm title={L('Accept the version?', 'Принять версию?')} ok={L('Accept', 'Принять')} onOk={() => act('update', { source }, L('Accepted', 'Принято'))}>{L('It has no more: ', 'В ней больше нет: ')}{gone.map(x => x.name).join(', ')}.</Confirm>) : act('update', { source }, L('Accepted', 'Принято'))}>{u.back ? L('Go back', 'Вернуть') : L('Accept', 'Принять')}</Btn>
          {!u.back && <Btn kind="small" onClick={() => act('skip', { source }, L('Skipped until the next one', 'Пропущена до следующей'))}>{L('Skip', 'Пропустить')}</Btn>}
          {u.skills.length === 1 && <Link onClick={() => go('skill', u.skills[0].ref)}>{L('Open the skill', 'Открыть скилл')}</Link>}
        </div>
      </div>
    </section>
  );
}

function Trash() {
  const { s, act } = useStore();
  if (!s.trash.length) return <Empty icon="trash">{L('The trash is empty', 'Корзина пуста')}</Empty>;
  return (
    <div className="box">
      {s.trash.map(x => (
        <div className="row" key={x.id}><div className="grow"><b className="mono clip">{x.name}</b><span className="dim">{x.copy ? L(`copy from ${target(s, x.target ?? '')?.title ?? x.target ?? ''}`, `копия из «${target(s, x.target ?? '')?.title ?? x.target ?? ''}»`) : x.local ? L(`skill of ${target(s, x.target ?? '')?.title ?? x.target ?? ''}`, `скилл из «${target(s, x.target ?? '')?.title ?? x.target ?? ''}»`) : L('skill', 'скилл')}, {ago(x.at)}</span></div>
          <Btn kind="small" onClick={() => act<{ name: string; to: string | null }>('restore', { id: x.id }, r => (r.to ? L(`Restored to ${r.to}`, `Возвращён в ${r.to}`) : L(`${r.name} – restored`, `${r.name} – возвращён`)))}>{L('Restore', 'Вернуть')}</Btn></div>
      ))}
      <div className="row dim">{L(`Kept for ${s.trashDays} days: ${skillsText(s.trash.length)}`, `Хранятся ${s.trashDays} дней: ${skillsText(s.trash.length)}`)}</div>
    </div>
  );
}

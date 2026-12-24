import { useMemo, useState } from 'react';
import { PackDialog, usePlacing } from '../dialogs';
import { Clashes } from '../decide';
import { ago, L, skills as skillsText } from '../i18n';
import { authorOf, groupName, groupOf, isUnused, news, places, sourceName, target } from '../model';
import { Matrix } from '../matrix';
import { SkillCard, SkillRow, SourceSide, useSkillMenu, Where } from '../skill-parts';
import { useStore } from '../store';
import type { Clash, Skill, Update } from '../types';
import { Btn, Chips, Diff, Empty, FindingRow, Icon, IconBtn, Link, Menu, Page, Search, Segment, Tabs } from '../ui';

const KINDS = ['all', 'own', 'author', 'versions', 'name', 'old'] as const;
type Kind = (typeof KINDS)[number];
type View = 'cards' | 'list' | 'table';
// The filters stay as they were when the person comes back to the list.
const kept = { q: '', place: '', view: (localStorage.getItem('skl-view') ?? 'cards') as View };

export function Skills() {
  const { s, path, go } = useStore();
  const tab = path[1] === 'updates' || path[1] === 'trash' ? path[1] : 'all';
  const [, again] = useState(0);
  const set = (change: Partial<typeof kept>) => (Object.assign(kept, change), again(n => n + 1));
  const kind = KINDS.find(k => path[1] === 'all' && k === path[2]) ?? 'all';
  const [selected, setSelected] = useState(new Set<string>());

  return (
    <Page title={L('Skills', 'Скиллы')}>
      <Tabs value={tab} onChange={t => go(...(t === 'all' ? ['skills'] : ['skills', t]))} items={[['all', L('All', 'Все')], ['updates', L('News', 'Новое'), news(s).length], ['trash', L('Trash', 'Корзина'), s.trash.length]]} />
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
  const every = s.skills;
  const here = (x: Skill) => !place || (place === '-' ? !at.get(x.id)!.length : at.get(x.id)!.includes(place));
  const is: Record<Kind, (x: Skill) => boolean> = {
    all: () => true, own: x => !x.author, author: x => Boolean(x.author), versions: x => every.some(y => y.name === x.name && y.id !== x.id), name: x => x.byName, old: isUnused,
  };
  const inPlace = every.filter(here);
  const list = inPlace.filter(is[kind]).filter(x => `${x.id} ${x.caption} ${x.description}`.toLowerCase().includes(q.trim().toLowerCase()));
  const chips = ([['all', L('All', 'Все')], ['own', L('Mine', 'Мои')], ['author', L('From authors', 'От авторов')], ['versions', L('Several versions', 'Несколько версий')], ['name', L('Only you start them', 'Запускаешь только ты')], ['old', L('Not used', 'Не использовались')]] as [Kind, string][])
    .map(([k, text]): [Kind, string, number] => [k, text, inPlace.filter(is[k]).length])
    .filter(([k, , n]) => n || k === 'all' || k === kind);

  const groups = [...Map.groupBy(list, groupOf)].sort(([a], [b]) => a.localeCompare(b));
  const flip = (ids: string[]) => {
    const next = new Set(selected);
    const all = ids.every(id => next.has(id));
    ids.forEach(id => (all ? next.delete(id) : next.add(id)));
    setSelected(next);
  };
  const clear = () => setSelected(new Set());
  const chosen = [...selected].filter(id => s.skills.some(x => x.id === id));

  const spots: [string, string, number][] = [
    ['', L('Everywhere', 'Везде'), every.length],
    ...s.targets.map((t): [string, string, number] => [t.id, t.title, every.filter(x => at.get(x.id)!.includes(t.id)).length]),
    ['-', L('Not installed', 'Нигде не стоят'), every.filter(x => !at.get(x.id)!.length).length],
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
        {view !== 'table' && groups.map(([group, x]) => (
          <section key={group}>
            <div className="section-head">
              <h2 className={group.includes('/') ? 'mono' : ''}>{groupName(group)}</h2><span className="dim">{x.length}</span>
              <SourceSide source={group} />
              <span className="grow" />
              <Link onClick={() => flip(x.map(y => y.id))}>{x.every(y => selected.has(y.id)) ? L('Clear', 'Снять') : L('Choose all', 'Выбрать все')}</Link>
            </div>
            {view === 'cards'
              ? <div className={`cards ${selected.size ? 'choosing' : ''}`}>{x.map(y => <SkillCard key={y.id} x={y} selected={selected.has(y.id)} onSelect={() => flip([y.id])} />)}</div>
              : <div className={`box ${selected.size ? 'choosing' : ''}`}><div className="row head wide-only"><span className="grow" /><span className="place">{L('Author', 'Автор')}</span><span className="place">{L('Installed', 'Стоит')}</span><span className="gap" /></div>{x.map(y => <SkillRow key={y.id} x={y} selected={selected.has(y.id)} onSelect={() => flip([y.id])} side={<><span className="place dim wide-only clip">{authorOf(y)}</span><span className="place wide-only"><Where x={y} /></span><Menu label={L(`Actions: ${y.id}`, `Действия: ${y.id}`)} items={menu(y)} /></>} />)}</div>}
          </section>
        ))}
        {!list.length && <Empty icon="find" action={<Btn kind="small" onClick={() => (set({ q: '', place: '' }), go('skills'))}>{L('Reset the filters', 'Сбросить фильтры')}</Btn>}>{L('Nothing found', 'Ничего не нашлось')}</Empty>}
      </div>
      {selected.size > 0 && (
        <div className="bulk" role="toolbar" aria-label={L('Chosen skills', 'Выбранные скиллы')}>
          <b>{selected.size}</b>
          <Btn kind="small primary" onClick={() => put(chosen, clear)}>{L('Install', 'Поставить')}</Btn>
          <Btn kind="small" onClick={() => toPack(chosen, clear)}>{L('To a pack', 'В пак')}</Btn>
          <Menu label={L('More', 'Ещё')} items={[
            { icon: 'pack', text: L('New pack of these', 'Новый пак из них'), run: () => open(<PackDialog start={chosen} />) },
            { icon: 'name', text: L('Forbid agents to start them', 'Запретить агенту запускать'), run: () => act('mode', { ids: chosen, byName: true }, L('Written', 'Записано')).then(clear) },
            { icon: 'bot', text: L('Let agents start them', 'Разрешить агенту запускать'), run: () => act('mode', { ids: chosen, byName: false }, L('Written', 'Записано')).then(clear) },
          ]} />
          <IconBtn icon="x" label={L('Clear', 'Снять выбор')} onClick={clear} />
        </div>
      )}
    </div>
  );
}

function Updates() {
  const { s, act, busy } = useStore();
  const list = s.updates;
  const check = () => act<{ updates: string[]; failed: { source: string }[] }>('updates', {}, r => (r.failed.length ? L(`Not answered: ${r.failed.map(f => f.source).join(', ')}`, `Не ответили: ${r.failed.map(f => f.source).join(', ')}`) : r.updates.length ? L('There is news', 'Есть новое') : L('Nothing new', 'Нового нет')));
  const button = <Btn kind={list.length ? 'small' : ''} icon="sync" busy={busy === 'updates'} onClick={check}>{L('Check', 'Проверить')}</Btn>;
  return <>
    <Clashes place={null} />
    {!list.length ? <Empty action={button}>{L('Nothing new from authors and in common skills', 'У авторов и в общих скиллах нового нет')}</Empty>
      : <><div className="line"><span className="grow dim">{L('Nothing changes until you accept. Your own edits stay', 'Ничего не меняется, пока не примешь. Твои правки сохранятся')}</span>{button}</div>{list.map(x => <Version key={x.id} u={x} />)}</>}
  </>;
}

function Version({ u }: { u: Update }) {
  const { act, go, busy } = useStore();
  const accept = () => act<{ clash: Clash[] }>('update', { source: u.id }, r => (r.clash.length ? L(`Finish by hand: ${r.clash.map(c => c.key).join(', ')}`, `Закончи вручную: ${r.clash.map(c => c.key).join(', ')}`) : L('Accepted', 'Принято')));
  return (
    <section>
      <div className="section-head"><h2 className="mono">{sourceName(u.id)}</h2>{u.common ? <span className="dim">{L(`the common ${u.common} has changed`, `изменился общий ${u.common}`)}</span> : <span className="mono dim">{u.from.slice(0, 7)} → {u.to.slice(0, 7)}</span>}</div>
      <div className="box">
        {u.skills.map(x => (
          <details key={x.ref} className="fold">
            <summary className="row"><Icon n="next" /><b className="mono grow clip">{x.ref}</b>
              {x.gone ? <span className="tag">{L('the author has no more of it', 'у автора его больше нет')}</span> : <span className="dim nowrap wide-only">{(x.patch ?? []).map(p => p.file).slice(0, 2).join(', ')}{(x.patch?.length ?? 0) > 2 ? ` +${x.patch!.length - 2}` : ''}</span>}
              {x.clash?.length ? <span className="tag wait">{L('same lines', 'те же строки')}</span> : x.edited ? <span className="tag ok">{L('edits stay', 'правки сохранятся')}</span> : null}
              {x.findings?.length ? <span className="tag wait">{L('Look', 'Посмотри')}</span> : null}</summary>
            <div className="inside">
              {x.clash?.length ? <p>{L(`You changed the same lines in ${x.clash.join(', ')}. Both texts will wait for you to finish them.`, `Ты менял те же строки в ${x.clash.join(', ')}. Оба текста дождутся, пока ты их сведёшь.`)}</p> : null}
              {x.gone && <p>{L('The library keeps its text.', 'В библиотеке его текст останется.')}</p>}
              {x.findings?.map(f => <FindingRow key={f.key} f={f} />)}
              {x.patch && <Diff patch={x.patch} />}
            </div>
          </details>
        ))}
        {!u.skills.length && <div className="row dim">{L('Your skills have not changed', 'Твои скиллы в ней не изменились')}</div>}
        {u.added.length > 0 && <div className="row dim two-lines">{L('New in the repository', 'Новые в репозитории')}: {u.added.join(', ')}</div>}
        <div className="row actions">
          <Btn kind="primary small" busy={busy === 'update'} onClick={accept}>{u.back ? L('Go back', 'Вернуть') : L('Accept', 'Принять')}</Btn>
          {!u.back && <Btn kind="small" onClick={() => act('skip', { source: u.id }, L('Skipped until the next one', 'Пропущено до следующего'))}>{L('Skip', 'Пропустить')}</Btn>}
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
        <div className="row" key={x.id}><div className="grow"><b className="mono clip">{x.name}</b><span className="dim">{x.copy ? L(`text from ${target(s, x.target ?? '')?.title ?? x.target ?? ''}`, `текст из «${target(s, x.target ?? '')?.title ?? x.target ?? ''}»`) : L('skill of the library', 'скилл библиотеки')}, {ago(x.at)}</span></div>
          <Btn kind="small" onClick={() => act<{ name: string; to: string | null }>('restore', { id: x.id }, r => (r.to ? L(`Restored to ${r.to}`, `Возвращён в ${r.to}`) : L(`${r.name} – restored`, `${r.name} – возвращён`)))}>{L('Restore', 'Вернуть')}</Btn></div>
      ))}
      <div className="row dim">{L(`Kept for ${s.trashDays} days: ${skillsText(s.trash.length)}`, `Хранятся ${s.trashDays} дней: ${skillsText(s.trash.length)}`)}</div>
    </div>
  );
}

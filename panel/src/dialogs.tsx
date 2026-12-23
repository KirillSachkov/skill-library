// Windows: installing, choosing, creating.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { call } from './api';
import { L, num, skills as skillsText } from './i18n';
import { isLibrary, managed, nameOf } from './model';
import { useStore } from './store';
import type { Found, Target } from './types';
import { Btn, Check, Dialog, Link, Logo, Search, Switch, Tabs } from './ui';

const toggle = <T,>(set: Set<T>, x: T) => {
  const next = new Set(set);
  if (!next.delete(x)) next.add(x);
  return next;
};
const Places = ({ value, onChange, list }: { value: Set<string>; onChange: (v: Set<string>) => void; list: Target[] }) => (
  <div className="label">{L('Where', 'Куда')}
    <div className="chips">{list.map(t => <button key={t.id} className="chip" aria-pressed={value.has(t.id)} onClick={() => onChange(toggle(value, t.id))}>{t.title}</button>)}</div>
  </div>
);

export type Option = { id: string; title: string; about?: string; mono?: boolean };
export function Pick({ title, options, ok, onOk, start = [], one }: { title: string; options: Option[]; ok: string; onOk: (ids: string[]) => void; start?: string[]; one?: boolean }) {
  const { close } = useStore();
  const [chosen, setChosen] = useState(new Set(start));
  const [q, setQ] = useState('');
  const list = options.filter(o => `${o.title} ${o.about ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Dialog title={title} foot={<><span className="dim grow">{chosen.size && !one ? L(`Chosen: ${chosen.size}`, `Выбрано: ${chosen.size}`) : ''}</span><Btn kind="plain" onClick={close}>{L('Cancel', 'Отмена')}</Btn><Btn kind="primary" disabled={!chosen.size} onClick={() => (close(), onOk([...chosen]))}>{ok}</Btn></>}>
      {options.length > 7 && <Search value={q} onChange={setQ} placeholder={L('Find', 'Найти')} focus />}
      <Options list={list} chosen={chosen} onChange={next => setChosen(one ? new Set([...next].filter(id => !chosen.has(id))) : next)} />
    </Dialog>
  );
}
const Options = ({ list, chosen, onChange, side }: { list: Option[]; chosen: Set<string>; onChange: (v: Set<string>) => void; side?: (o: Option) => ReactNode }) => (
  <div className="box list">
    {list.map(o => (
      <label key={o.id} className="row">
        <Check on={chosen.has(o.id)} label={o.title} onChange={() => onChange(toggle(chosen, o.id))} />
        <span className="grow"><b className={o.mono ? 'mono clip' : 'clip'}>{o.title}</b>{o.about && <span className="dim clip">{o.about}</span>}</span>
        {side?.(o)}
      </label>
    ))}
    {!list.length && <div className="row dim">{L('Nothing found', 'Ничего не нашлось')}</div>}
  </div>
);

// --- Installing

type Look = { source: string | null; folder: string | null; commit?: string; skills: Found[]; broken: { name: string; why: string }[] };
type Hit = { name: string; source: string; ref: string; installs: number };

export function Install({ to = [] }: { to?: string[] }) {
  const { s, close, act, go } = useStore();
  const [mode, setMode] = useState<'link' | 'search'>('link');
  const [address, setAddress] = useState('');
  const [words, setWords] = useState('');
  const [found, setFound] = useState<Look | null>(null);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [checked, setChecked] = useState<Found[] | null>(null);
  const [chosen, setChosen] = useState(new Set<string>());
  const [where, setWhere] = useState(new Set(to));
  const [now, setNow] = useState(true);
  const [agree, setAgree] = useState(false);
  const [wait, setWait] = useState('');
  const [error, setError] = useState('');

  const run = async (what: string, f: () => Promise<void>) => {
    setWait(what);
    setError('');
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
    }
    setWait('');
  };
  const look = () => run('look', async () => {
    const answer = await call<Look>('look', { address });
    setFound(answer);
    setChosen(new Set(answer.skills.length === 1 ? [answer.skills[0].ref] : []));
  });
  const search = () => run('look', async () => {
    setHits((await call<{ skills: Hit[] }>('find', { words })).skills);
    setChosen(new Set());
  });
  const groups = () => {
    if (mode === 'link') return [{ address, names: found!.skills.filter(x => chosen.has(x.ref)).map(x => x.name) }];
    const bySource = Map.groupBy(hits!.filter(h => chosen.has(h.ref)), h => h.source);
    return [...bySource].map(([source, list]) => ({ address: source, names: list.map(h => h.name) }));
  };
  // Results of a search are downloaded and checked before the button that installs them.
  const check = () => run('look', async () => setChecked((await Promise.all(groups().map(g => call<Look>('look', { address: g.address, only: g.names })))).flatMap(x => x.skills)));
  const skills = mode === 'link' ? (found?.skills ?? []) : (checked ?? []);
  const risky = skills.filter(x => chosen.has(x.ref) && x.findings.some(f => f.level === 'stop'));
  const install = async () => {
    setWait('install');
    const answer = await act<{ refs: string[]; placed: number }>('install', { picks: groups(), targets: [...where], now, agree }, r => L(`Installed: ${skillsText(r.refs.length)}`, `Установлено: ${skillsText(r.refs.length)}`));
    setWait('');
    if (!answer) return;
    close();
    if (answer.refs.length === 1) go('skill', answer.refs[0]);
  };

  const needCheck = mode === 'search' && !checked;
  const options: Option[] = mode === 'link' ? skills.map(x => ({ id: x.ref, title: x.name, about: x.description, mono: true })) : (hits ?? []).map(h => ({ id: h.ref, title: h.name, about: h.source, mono: true }));
  return (
    <Dialog wide title={L('Install skills', 'Установить скиллы')} foot={options.length ? <>
      <span className="dim grow">{where.size ? '' : L('Into the library only', 'Только в библиотеку')}</span>
      <Btn kind="plain" onClick={close}>{L('Cancel', 'Отмена')}</Btn>
      {needCheck
        ? <Btn kind="primary" icon="shield" busy={wait === 'look'} disabled={!chosen.size} onClick={check}>{L('Check', 'Проверить')} {chosen.size || ''}</Btn>
        : <Btn kind="primary" icon="load" busy={wait === 'install'} disabled={!chosen.size || (risky.length > 0 && !agree)} onClick={install}>{L('Install', 'Установить')} {chosen.size || ''}</Btn>}
    </> : undefined}>
      <Tabs items={[['link', L('By link', 'По ссылке')], ['search', L('Search', 'Поиск')]]} value={mode} onChange={m => (setMode(m), setChosen(new Set()), setChecked(null), setError(''))} />
      <form className="line" onSubmit={e => (e.preventDefault(), mode === 'link' ? look() : search())}>
        {mode === 'link'
          ? <label className="field grow"><input autoFocus aria-label={L('Repository, GitHub address or a folder', 'Репозиторий, адрес GitHub или папка')} placeholder={L('owner/repository, GitHub address or a folder', 'владелец/репозиторий, адрес GitHub или папка')} value={address} onChange={e => setAddress(e.target.value)} /></label>
          : <label className="field grow"><input autoFocus aria-label={L('What to find', 'Что найти')} placeholder={L('What the skill should do, in English', 'Что должен уметь скилл, по-английски')} value={words} onChange={e => setWords(e.target.value)} /></label>}
        <button className="btn" disabled={Boolean(wait) || !(mode === 'link' ? address : words).trim()}>{wait === 'look' && !options.length ? <span className="spin" /> : null}{L('Find', 'Найти')}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {options.length > 0 && <>
        <div className="line"><b className="grow">{L(`Found: ${options.length}`, `Найдено: ${options.length}`)}</b>{options.length > 1 && <Link onClick={() => (setChecked(null), setChosen(chosen.size ? new Set() : new Set(options.map(o => o.id))))}>{chosen.size ? L('Clear', 'Снять все') : L('Choose all', 'Выбрать все')}</Link>}</div>
        <Options list={options} chosen={chosen} onChange={v => (setChosen(v), mode === 'search' && setChecked(null))} side={o => {
          const f = skills.find(x => x.ref === o.id);
          const hit = hits?.find(h => h.ref === o.id);
          if (f?.findings.some(x => x.level === 'stop')) return <span className="tag bad">{L('Stop', 'Стоп')}</span>;
          if (f?.findings.length) return <span className="tag wait">{L('Look', 'Посмотри')}</span>;
          if (f?.have) return <span className="tag">{L('have it', 'уже есть')}</span>;
          return mode === 'search' && hit && !f ? <span className="dim nowrap wide-only">{num(hit.installs)} {L('installs', 'установок')}</span> : null;
        }} />
        {skills.filter(x => chosen.has(x.ref) && (x.findings.length || x.flaws)).map(x => (
          <div key={x.ref} className="note"><b className="mono">{x.name}</b>{x.flaws && <div>{L('Some agents will skip it', 'Часть агентов его пропустит')}: {x.flaws}</div>}{x.findings.map(f => <div key={f.key}>{f.title} – <span className="mono">{f.file}{f.line ? `:${f.line}` : ''}</span><pre className="code">{f.text}</pre></div>)}</div>
        ))}
        {risky.length > 0 && <label className="line"><Check on={agree} label="" onChange={() => setAgree(!agree)} /><span>{L('I have read these places and install it anyway', 'Эти места прочитаны, всё равно ставлю')}</span></label>}
        {!needCheck && <>
          <Places value={where} onChange={setWhere} list={managed(s)} />
          {where.size > 0 && <label className="line"><span className="grow">{L('Put into folders at once', 'Сразу разложить по папкам')}</span><Switch on={now} label={L('Put into folders at once', 'Сразу разложить по папкам')} onChange={setNow} /></label>}
        </>}
      </>}
      {hits && !hits.length && mode === 'search' && <p className="dim">{L('Nothing found', 'Ничего не нашлось')}</p>}
      {found && !found.skills.length && mode === 'link' && <p className="dim">{L('No skills there', 'Скиллов там нет')}</p>}
    </Dialog>
  );
}

// --- Where to put, into which pack

export function usePlacing() {
  const { s, open, act } = useStore();
  return {
    place: (ids: string[], done?: () => void) => open(<Pick title={L('Where to install', 'Куда поставить')} ok={L('Install', 'Поставить')} options={managed(s).map(t => ({ id: t.id, title: t.title, about: t.path ?? '' }))}
      onOk={async targets => (await act('place', { ids, targets }, ids.length === 1 ? nameOf(ids[0]) + L(' – written', ' – записано') : L('Written', 'Записано'))) && done?.()} />),
    toPack: (ids: string[], done?: () => void) => s.packs.length ? open(<Pick title={L('Into which pack', 'В какой пак')} ok={L('Add', 'Добавить')} options={s.packs.map(p => ({ id: p.id, title: p.title, about: p.when }))}
      onOk={async packs => {
        for (const id of packs) if (!(await act('packSkills', { id, add: ids }, L('Written', 'Записано')))) return;
        done?.();
      }} />) : open(<PackDialog start={ids} />),
  };
}

export function PackDialog({ start = [], pack }: { start?: string[]; pack?: { id: string; title: string; when: string } }) {
  const { s, close, act, go } = useStore();
  const [title, setTitle] = useState(pack?.title ?? '');
  const [when, setWhen] = useState(pack?.when ?? '');
  const [chosen, setChosen] = useState(new Set(start));
  const [where, setWhere] = useState(new Set<string>());
  const [q, setQ] = useState('');
  const options = useMemo(() => s.skills.filter(isLibrary).map(x => ({ id: x.id, title: x.name, about: x.caption, mono: true })), [s]);
  const save = async () => {
    const answer = await act<{ id?: string }>('packSave', { id: pack?.id, title, when, skills: [...chosen], targets: [...where] }, L('Written', 'Записано'));
    if (!answer) return;
    close();
    if (answer.id) go('packs', answer.id);
  };
  return (
    <Dialog wide={!pack} title={pack ? L('Pack', 'Пак') : L('New pack', 'Новый пак')} foot={<><span className="dim grow">{pack ? '' : skillsText(chosen.size)}</span><Btn kind="plain" onClick={close}>{L('Cancel', 'Отмена')}</Btn><Btn kind="primary" disabled={!title.trim() || !when.trim() || (!pack && !chosen.size)} onClick={save}>{pack ? L('Save', 'Сохранить') : L('Create', 'Создать')}</Btn></>}>
      <div className="fields">
        <label className="label">{L('Name', 'Название')}<span className="field"><input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder={L('Video', 'Видео')} /></span></label>
        <label className="label">{L('When it is needed', 'Когда нужен')}<span className="field"><input value={when} onChange={e => setWhen(e.target.value)} placeholder={L('the project makes videos', 'в проекте собирают видео')} /></span></label>
      </div>
      {!pack && <>
        <Search value={q} onChange={setQ} placeholder={L('Find a skill', 'Найти скилл')} />
        <Options list={options.filter(o => `${o.title} ${o.about}`.toLowerCase().includes(q.toLowerCase()))} chosen={chosen} onChange={setChosen} />
        <Places value={where} onChange={setWhere} list={managed(s)} />
      </>}
    </Dialog>
  );
}

export function NewSkill() {
  const { s, close, act, go } = useStore();
  const [name, setName] = useState('');
  const [when, setWhen] = useState('');
  const good = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) && !s.skills.some(x => x.id === `own/${name}`);
  const save = async () => {
    const answer = await act<{ id: string }>('create', { name, when }, L(`${name} – created`, `${name} – создан`));
    if (answer) (close(), go('skill', answer.id));
  };
  return (
    <Dialog title={L('New skill', 'Новый скилл')} foot={<><Btn kind="plain" onClick={close}>{L('Cancel', 'Отмена')}</Btn><Btn kind="primary" disabled={!good || !when.trim()} onClick={save}>{L('Create', 'Создать')}</Btn></>}>
      <label className="label">{L('Name: a–z, digits and hyphens', 'Имя: a–z, цифры и дефисы')}<span className="field"><input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="video-cover" spellCheck={false} /></span></label>
      <label className="label">{L('What it does and when to take it', 'Что делает и когда его брать')}<span className="field"><input value={when} onChange={e => setWhen(e.target.value)} placeholder={L('Makes a cover for a video', 'Делает обложку для ролика')} /></span></label>
    </Dialog>
  );
}
export function Rename({ id, name }: { id: string; name: string }) {
  const { close, act, go } = useStore();
  const [to, setTo] = useState(name);
  const save = async () => {
    const answer = await act<{ id: string; mentions: string[] }>('rename', { from: id, to }, r => r.mentions.length ? L(`Renamed. The old name is still in: ${r.mentions.join(', ')}`, `Переименован. Старое имя осталось в: ${r.mentions.join(', ')}`) : L('Renamed', 'Переименован'));
    if (answer) (close(), go('skill', answer.id));
  };
  return (
    <Dialog title={L('Rename', 'Переименовать')} foot={<><Btn kind="plain" onClick={close}>{L('Cancel', 'Отмена')}</Btn><Btn kind="primary" disabled={to === name || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(to)} onClick={save}>{L('Rename', 'Переименовать')}</Btn></>}>
      <label className="label">{L('New name', 'Новое имя')}<span className="field"><input autoFocus value={to} onChange={e => setTo(e.target.value)} spellCheck={false} /></span></label>
    </Dialog>
  );
}

export function AddProject() {
  const { s, close, act, go } = useStore();
  const [near, setNear] = useState<{ path: string; short: string }[]>([]);
  const [path, setPath] = useState('');
  const [packs, setPacks] = useState(new Set<string>());
  useEffect(() => void call<{ folders: { path: string; short: string }[] }>('near').then(r => setNear(r.folders)).catch(() => {}), []);
  const shown = near.filter(n => n.short.toLowerCase().includes(path.toLowerCase()) || !path);
  const save = async () => {
    const answer = await act<{ id: string }>('projectAdd', { path, packs: [...packs] }, L('Project added', 'Проект добавлен'));
    if (answer) (close(), go('projects', answer.id));
  };
  return (
    <Dialog title={L('Add a project', 'Добавить проект')} foot={<><Btn kind="plain" onClick={close}>{L('Cancel', 'Отмена')}</Btn><Btn kind="primary" disabled={!/^([~/]|[a-z]:)/i.test(path.trim())} onClick={save}>{L('Add', 'Добавить')}</Btn></>}>
      <label className="label">{L('Folder', 'Папка')}<span className="field"><input autoFocus value={path} onChange={e => setPath(e.target.value)} placeholder="~/Work/shop" spellCheck={false} /></span></label>
      {shown.length > 0 && !near.some(n => n.short === path) && <div className="box list">{shown.map(n => <button key={n.path} className="row" onClick={() => setPath(n.short)}><span className="mono clip">{n.short}</span></button>)}</div>}
      {s.packs.length > 0 && <div className="label">{L('Packs', 'Паки')}<div className="chips">{s.packs.map(p => <button key={p.id} className="chip" aria-pressed={packs.has(p.id)} onClick={() => setPacks(toggle(packs, p.id))}>{p.title}</button>)}</div></div>}
    </Dialog>
  );
}

export function AddAgent() {
  const { s, close, act } = useStore();
  const [q, setQ] = useState('');
  const here = new Set(s.others.map(a => a.id));
  const list = s.allAgents.filter(a => (q ? a.title.toLowerCase().includes(q.toLowerCase()) : here.has(a.id)));
  const add = async (id: string, title: string) => (await act('agent', { id, on: true }, L(`${title} – connected`, `${title} – подключён`))) && close();
  return (
    <Dialog title={L('Connect an agent', 'Подключить агента')}>
      <Search value={q} onChange={setQ} placeholder={L(`Find among ${s.allAgents.length}`, `Найти среди ${s.allAgents.length}`)} focus />
      <div className="box list">
        {list.map(a => <button key={a.id} className="row" onClick={() => add(a.id, a.title)}><Logo id={a.id} title={a.title} /><b className="grow clip">{a.title}</b>{here.has(a.id) && <span className="tag ok">{L('on this computer', 'есть здесь')}</span>}</button>)}
        {!list.length && <div className="row dim">{q ? L('Not found', 'Не нашёлся') : L('No other agents were found on this computer', 'Других агентов на компьютере не видно')}</div>}
      </div>
    </Dialog>
  );
}

export function Keys() {
  const rows: [string, string][] = [['/', L('Find a skill', 'Найти скилл')], ['G H', L('Overview', 'Обзор')], ['G K', L('Skills', 'Скиллы')], ['G P', L('Packs', 'Паки')], ['G J', L('Projects', 'Проекты')], ['G A', L('Agents', 'Агенты')], ['G S', L('Sync', 'Синхронизация')], ['Esc', L('Close', 'Закрыть')]];
  return <Dialog title={L('Keys', 'Клавиши')}><div className="box">{rows.map(([k, t]) => <div key={k} className="row"><span className="grow">{t}</span>{k.split(' ').map(x => <kbd key={x}>{x}</kbd>)}</div>)}</div></Dialog>;
}

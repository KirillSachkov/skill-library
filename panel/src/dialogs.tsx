// Windows: choosing, packs, projects, agents. Skills are created and installed by the agent.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { call } from './api';
import { L, skills as skillsText } from './i18n';
import { useStore } from './store';
import type { Target } from './types';
import { Btn, Check, Dialog, Logo, Search } from './ui';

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

// --- Where to put, into which pack

export function usePlacing() {
  const { s, open, act } = useStore();
  return {
    place: (ids: string[], done?: () => void) => open(<Pick title={L('Where to install', 'Куда поставить')} ok={L('Install', 'Поставить')} options={s.targets.map(t => ({ id: t.id, title: t.title, about: t.path ?? '' }))}
      onOk={async targets => (await act('place', { ids, targets }, ids.length === 1 ? ids[0] + L(' – written', ' – записано') : L('Written', 'Записано'))) && done?.()} />),
    toPack: (ids: string[], done?: () => void) => s.packs.length ? open(<Pick title={L('Into which pack', 'В какой пак')} ok={L('Add', 'Добавить')} options={s.packs.map(p => ({ id: p.id, title: p.id, about: p.when }))}
      onOk={async packs => {
        for (const id of packs) if (!(await act('packSkills', { id, add: ids }, L('Written', 'Записано')))) return;
        done?.();
      }} />) : open(<PackDialog start={ids} />),
  };
}

export function PackDialog({ start = [], pack }: { start?: string[]; pack?: { id: string; when: string } }) {
  const { s, close, act, go } = useStore();
  const [name, setName] = useState(pack?.id ?? '');
  const [when, setWhen] = useState(pack?.when ?? '');
  const [chosen, setChosen] = useState(new Set(start));
  const [where, setWhere] = useState(new Set<string>());
  const [q, setQ] = useState('');
  const options = useMemo(() => s.skills.map(x => ({ id: x.id, title: x.id, about: x.caption, mono: true })), [s]);
  const good = /^[a-z0-9][a-z0-9-]*$/.test(name) && (name === pack?.id || !s.packs.some(p => p.id === name));
  const save = async () => {
    const answer = await act<{ id?: string }>('packSave', { id: pack?.id, name, when, skills: [...chosen], targets: [...where] }, L('Written', 'Записано'));
    if (!answer) return;
    close();
    if (answer.id) go('packs', answer.id);
  };
  return (
    <Dialog wide={!pack} title={pack ? L('Pack', 'Пак') : L('New pack', 'Новый пак')} foot={<><span className="dim grow">{pack ? '' : skillsText(chosen.size)}</span><Btn kind="plain" onClick={close}>{L('Cancel', 'Отмена')}</Btn><Btn kind="primary" disabled={!good || !when.trim() || (!pack && !chosen.size)} onClick={save}>{pack ? L('Save', 'Сохранить') : L('Create', 'Создать')}</Btn></>}>
      <div className="fields">
        <label className="label">{L('Name: a–z, digits and hyphens', 'Имя: a–z, цифры и дефисы')}<span className="field"><input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="video" spellCheck={false} /></span></label>
        <label className="label">{L('When it is needed', 'Когда нужен')}<span className="field"><input value={when} onChange={e => setWhen(e.target.value)} placeholder={L('the project makes videos', 'в проекте собирают видео')} /></span></label>
      </div>
      {!pack && <>
        <Search value={q} onChange={setQ} placeholder={L('Find a skill', 'Найти скилл')} />
        <Options list={options.filter(o => `${o.title} ${o.about}`.toLowerCase().includes(q.toLowerCase()))} chosen={chosen} onChange={setChosen} />
        <Places value={where} onChange={setWhere} list={s.targets} />
      </>}
    </Dialog>
  );
}

export function Rename({ id, name }: { id: string; name: string }) {
  const { close, act, go } = useStore();
  const [to, setTo] = useState(name);
  const save = async () => {
    const answer = await act<{ id: string; mentions: string[]; along: string | null; copied: boolean }>('rename', { from: id, to }, r => [L('Renamed', 'Переименован'), r.along && (r.copied ? L(`The text for everybody is copied: ${r.along}`, `Текст для всех скопирован: ${r.along}`) : L(`The text for everybody goes along: ${r.along}`, `Текст для всех переименован вместе с ним: ${r.along}`)), r.mentions.length && L(`The old name is still in: ${r.mentions.join(', ')}`, `Старое имя осталось в: ${r.mentions.join(', ')}`)].filter(Boolean).join('. '));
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
      {s.packs.length > 0 && <div className="label">{L('Packs', 'Паки')}<div className="chips">{s.packs.map(p => <button key={p.id} className="chip" aria-pressed={packs.has(p.id)} onClick={() => setPacks(toggle(packs, p.id))}>{p.id}</button>)}</div></div>}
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

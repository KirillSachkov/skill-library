// Skills the library does not have: global ones always, elsewhere on the disk by request.
import { useState } from 'react';
import { call } from '../api';
import { L, num, skills as skillsText } from '../i18n';
import { useStore } from '../store';
import type { Search } from '../types';
import { Btn, Icon, Link, Section } from '../ui';

// What was found stays until the page is loaded again.
let last: Search | null = null;

export function FoundPage() {
  const { s, act } = useStore();
  const list = s.strangers;
  return (
    <>
      {list.length > 0 && <Section title={L('Global skills the library does not have', 'Глобальные скиллы, которых нет в библиотеке')} side={list.length > 1 && <Link onClick={() => act('keep', { names: list.map(x => x.name) }, L('They stay as they are', 'Остаются как есть'))}>{L('Leave all', 'Оставить все')}</Link>}>
        <div className="box">{list.map(x => <div className="row wrap" key={x.name}><div className="grow"><b className="mono clip">{x.name}</b><span className="dim clip" title={x.path}>{x.description}</span></div>
          <Btn kind="small" onClick={() => act('adopt', { name: x.name }, L(`${x.name} – in the library`, `${x.name} – в библиотеке`))}>{L('To the library', 'В библиотеку')}</Btn>
          <Btn kind="small" title={L('The library will not ask about it any more', 'Библиотека больше не будет о нём спрашивать')} onClick={() => act('keep', { names: [x.name] }, L(`${x.name} – stays as it is`, `${x.name} – остаётся как есть`))}>{L('Leave', 'Оставить')}</Btn>
        </div>)}</div>
      </Section>}
      {!list.length && <div className="box"><div className="row good"><Icon n="ok" /><b>{L('The library knows every global skill', 'Все глобальные скиллы библиотеке известны')}</b></div></div>}
      <p className="dim">{L('New skills of connected projects come to the library by themselves, with sync.', 'Новые скиллы подключённых проектов библиотека берёт сама, при синхронизации.')}</p>
      <Disk />
    </>
  );
}

function Disk() {
  const { say, act, go } = useStore();
  const [folder, setFolder] = useState('');
  const [wait, setWait] = useState('');
  const [r, setR] = useState(last);
  const run = async (what: string, at: string) => {
    setWait(what);
    try {
      setR((last = await call<Search>('search', { folder: at })));
    } catch (e) {
      say({ text: (e as Error).message, bad: true });
    }
    setWait('');
  };
  // A taken skill or a connected project leaves its list at once.
  const change = (next: Partial<Search>) => setR((last = { ...last!, ...next }));
  const connect = async (path: string) => {
    const answer = await act<{ id: string }>('projectAdd', { path }, L('Project added', 'Проект добавлен'));
    if (answer) change({ projects: last!.projects.map(p => (p.path === path ? { ...p, id: answer.id } : p)) });
  };
  const take = async (name: string, path: string) => {
    if (await act('take', { path }, L(`${name} – in the library, the folder stays`, `${name} – в библиотеке, папка осталась`))) change({ loose: last!.loose.map(x => (x.name === name ? { ...x, have: true } : x)) });
  };
  const free = r?.projects.filter(p => !p.id) ?? [];
  const fresh = r?.loose.filter(x => !x.have) ?? [];
  const more = (n: number) => (n > 0 ? L(` and ${n} more`, ` и ещё ${n}`) : '');
  return (
    <Section title={L('Search the disk', 'Искать на диске')}>
      <div className="stack">
        <form className="line wrap" onSubmit={e => (e.preventDefault(), folder.trim() && run('folder', folder))}>
          <label className="field where"><Icon n="folder" /><input value={folder} onChange={e => setFolder(e.target.value)} placeholder="~/Work" aria-label={L('Folder', 'Папка')} spellCheck={false} /></label>
          <button className="btn" disabled={Boolean(wait) || !folder.trim()}>{wait === 'folder' && <span className="spin" />}{L('Search', 'Искать')}</button>
          <Btn busy={wait === 'all'} disabled={Boolean(wait)} onClick={() => run('all', '')}>{L('The whole home folder', 'Вся домашняя папка')}</Btn>
        </form>
        {r && <p className="dim breaks">{L(`${r.folder}: ${num(r.folders)} folders in ${r.seconds} s`, `${r.folder}: папок ${num(r.folders)}, ${num(r.seconds)} с`)}{!free.length && !fresh.length && L('. Nothing new', '. Нового нет')}</p>}
        {free.length > 0 && <Section title={L('Projects not in the library', 'Проекты не в библиотеке')} side={free.length}><div className="box">{free.map(p => (
          <div className="row" key={p.path}><div className="grow"><b className="mono clip" title={p.copies.join('\n') || undefined}>{p.short}</b><span className="dim clip">{skillsText(p.skills.length)}: {p.skills.slice(0, 6).join(', ')}{more(p.skills.length - 6)}</span></div><Btn kind="small" onClick={() => connect(p.path)}>{L('Connect', 'Подключить')}</Btn></div>
        ))}</div></Section>}
        {fresh.length > 0 && <Section title={L('Skills outside projects', 'Скиллы вне проектов')} side={fresh.length}><div className="box">{fresh.map(x => (
          <div className="row" key={x.places[0].path}><div className="grow"><b className="mono clip">{x.name}</b><span className="dim clip" title={x.places.map(p => p.short).join('\n')}>{x.places[0].short}{more(x.places.length - 1)}</span></div><Btn kind="small" onClick={() => take(x.name, x.places[0].path)}>{L('To the library', 'В библиотеку')}</Btn></div>
        ))}</div></Section>}
        {r && (r.holders.length > 0 || r.programs.length > 0) && <div className="box">
          <Fold title={L('Repositories with skills inside', 'Репозитории со скиллами внутри')} rows={r.holders.map(h => [h.short, h.count])} />
          <Fold title={L('Belong to programs', 'Принадлежат программам')} rows={r.programs.map(p => [p.folder, p.count])} />
        </div>}
        {r && r.projects.some(p => p.id) && <p className="dim">{L('Connected projects met: ', 'Встретились подключённые проекты: ')}{r.projects.filter(p => p.id).map((p, i) => <span key={p.path}>{i > 0 && ', '}<Link onClick={() => go('projects', p.id!)}>{p.name}</Link></span>)}</p>}
      </div>
    </Section>
  );
}
const Fold = ({ title, rows }: { title: string; rows: [string, number][] }) => rows.length ? (
  <details className="fold"><summary className="row"><Icon n="next" /><b className="grow">{title}</b><span className="dim">{rows.length}</span></summary>
    <div className="inside">{rows.map(([at, n]) => <div className="line" key={at}><span className="mono grow clip">{at}</span><span className="dim nowrap">{skillsText(n)}</span></div>)}</div></details>
) : null;

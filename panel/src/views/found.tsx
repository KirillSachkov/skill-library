// Skills past the library: in agents' folders and connected projects always, elsewhere on the disk by request.
import { useState } from 'react';
import { call } from '../api';
import { L, num, skills as skillsText } from '../i18n';
import { managed, strays } from '../model';
import { SkillRow, useSkillMenu } from '../skill-parts';
import { useStore } from '../store';
import type { Search } from '../types';
import { Btn, Icon, Link, Menu, Section } from '../ui';

// What was found stays until the page is loaded again.
let last: Search | null = null;

export function FoundPage() {
  const { s, act } = useStore();
  const menu = useSkillMenu();
  const list = strays(s);
  return (
    <>
      {list.length > 0 && <p className="dim">{L('These skills were put here past the library. A skill you leave stays in its place, and the library knows about it.', 'Эти скиллы появились мимо библиотеки. «Оставить» – скилл живёт на своём месте, а библиотека о нём знает.')}</p>}
      {managed(s).map(t => ({ t, mine: list.filter(x => x.project === t.id) })).filter(x => x.mine.length).map(({ t, mine }) => (
        <Section key={t.id} title={t.title} side={mine.length > 1 && <Link onClick={() => act('keep', { target: t.id, names: mine.map(x => x.name) }, L('They stay where they are', 'Остаются на своих местах'))}>{L('Leave all', 'Оставить все')}</Link>}>
          <div className="box">{mine.map(x => <SkillRow key={x.id} x={x} side={<>
            <Btn kind="small" title={L('It stays in its place, and the library knows about it', 'Останется на месте, библиотека будет о нём знать')} onClick={() => act('keep', { target: t.id, names: [x.name] }, L(`${x.name} – stays`, `${x.name} – остаётся`))}>{L('Leave', 'Оставить')}</Btn>
            <Menu label={L(`Actions: ${x.name}`, `Действия: ${x.name}`)} items={menu(x)} />
          </>} />)}</div>
        </Section>
      ))}
      {!list.length && <div className="box"><div className="row good"><Icon n="ok" /><b>{L('The library knows every skill of the agents and connected projects', 'Все скиллы у агентов и в подключённых проектах библиотеке известны')}</b></div></div>}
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
          <div className="row" key={x.places[0].path}><div className="grow"><b className="mono clip">{x.name}</b><span className="dim clip" title={x.places.map(p => p.short).join('\n')}>{x.places[0].short}{more(x.places.length - 1)}</span></div><Btn kind="small" onClick={() => take(x.name, x.places[0].path)}>{L('Take into the library', 'В библиотеку')}</Btn></div>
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

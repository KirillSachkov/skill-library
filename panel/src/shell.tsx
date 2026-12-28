// The frame around the pages: menu, narrow screens, keys.
import { useEffect, useState } from 'react';
import { Keys } from './dialogs';
import { L } from './i18n';
import { behind, isOver, news, pending, problems, projectsOf } from './model';
import { useStore } from './store';
import { isDark, setTheme } from './theme';
import { Icon, IconBtn, type IconName } from './ui';
import { Agents } from './views/agents';
import { Control } from './views/control';
import { Overview } from './views/overview';
import { Packs } from './views/packs';
import { Projects } from './views/projects';
import { Settings } from './views/settings';
import { SkillPage } from './views/skill';
import { Skills } from './views/skills';
import { Sync } from './views/sync';

const PAGES: Record<string, () => React.ReactNode> = { '': Overview, skills: Skills, skill: SkillPage, packs: Packs, projects: Projects, agents: Agents, sync: Sync, control: Control, settings: Settings };
// By the place of the key, so they work in any keyboard layout.
const KEYS: Record<string, string> = { KeyH: '', KeyK: 'skills', KeyP: 'packs', KeyJ: 'projects', KeyA: 'agents', KeyS: 'sync' };

export function Shell() {
  const { s, path, go, open, dialog } = useStore();
  const [menu, setMenu] = useState(false);
  const [dark, setDark] = useState(isDark);
  const page = path[0] ?? '';
  const Page = PAGES[page] ?? Overview;

  const control = projectsOf(s).filter(isOver).length + s.skills.filter(x => x.findings.length).length + s.strangers.length;
  const items: [string, IconName, string, number?][] = [
    ['', 'home', L('Overview', 'Обзор')],
    ['skills', 'skill', L('Skills', 'Скиллы'), news(s).length],
    ['packs', 'pack', L('Packs', 'Паки'), behind(s).length],
    ['projects', 'folder', L('Projects', 'Проекты')],
    ['agents', 'bot', L('Agents', 'Агенты')],
    ['sync', 'sync', L('Sync', 'Синхронизация'), pending(s).length + problems(s).length + s.clashes.filter(c => !c.place).length],
    ['control', 'shield', L('Control', 'Контроль'), control],
    ['settings', 'cog', L('Settings', 'Настройки')],
  ];
  const current = page === 'skill' ? 'skills' : PAGES[page] ? page : '';

  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    document.title = `${items.find(i => i[0] === current)![2]} – Skill Library`;
  });
  useEffect(() => {
    let prefix = 0;
    const key = (e: KeyboardEvent) => {
      const at = e.target as HTMLInputElement;
      if (e.key === 'Escape') return setMenu(false);
      if (dialog || e.metaKey || e.ctrlKey || e.altKey || (at.tagName === 'INPUT' && !['checkbox'].includes(at.type))) return;
      if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) open(<Keys />);
      else if (e.code === 'Slash') {
        e.preventDefault();
        const field = () => document.querySelector<HTMLInputElement>('#find input');
        if (field()) return field()!.focus();
        go('skills');
        setTimeout(() => field()?.focus(), 60);
      } else if (e.code === 'KeyG') prefix = Date.now();
      else if (e.code in KEYS && Date.now() - prefix < 1200) {
        prefix = 0;
        go(...[KEYS[e.code]].filter(Boolean));
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [dialog, go, open]);

  const flip = () => {
    setTheme(dark ? 'light' : 'dark');
    setDark(!dark);
  };
  return (
    <div className={`app ${menu ? 'open' : ''}`}>
      <header className="bar">
        <IconBtn icon={menu ? 'x' : 'menu'} label={L('Menu', 'Меню')} onClick={() => setMenu(!menu)} />
        <b>Skill Library</b>
      </header>
      <div className="shade" onClick={() => setMenu(false)} />
      <nav className="side" aria-label={L('Menu', 'Меню')}>
        <button className="name" onClick={() => go()}>Skill Library</button>
        {items.map(([id, icon, text, n]) => (
          <button key={id} className="nav" title={text} aria-current={id === current ? 'page' : undefined} onClick={() => (setMenu(false), go(...[id].filter(Boolean)))}>
            <Icon n={icon} /><span>{text}</span>{n ? <i>{n}</i> : null}
          </button>
        ))}
        <div className="foot">
          <IconBtn icon="sun" label={dark ? L('Light theme', 'Светлая тема') : L('Dark theme', 'Тёмная тема')} onClick={flip} />
          <span className="mono dim">{s.version}</span>
        </div>
      </nav>
      <main><Page key={path.slice(0, 2).join('/')} /></main>
    </div>
  );
}

// Before the state arrives, and when the program behind the page is gone.
export function Nothing({ why }: { why: string }) {
  if (why === 'load') return <div className="nothing"><span className="spin" /></div>;
  if (why === 'left')
    return (
      <div className="nothing">
        <h1>{L('The library is turned off', 'Библиотека отключена')}</h1>
        <p>{L('The agents keep their skills as ordinary files.', 'Скиллы остались у агентов обычными файлами.')}</p>
        <p>{L('Bring it back:', 'Вернуть:')} <code>skl connect --apply</code></p>
        <p>{L('Remove the program:', 'Удалить программу:')} <code>skl uninstall --apply</code></p>
      </div>
    );
  const stopped = why === 'stopped';
  const lost = why === 'key';
  return (
    <div className="nothing">
      <h1>{stopped ? L('The panel is stopped', 'Панель остановлена') : lost ? L('Open the panel with the command', 'Открой панель командой') : L('The library did not open', 'Библиотека не открылась')}</h1>
      {stopped || lost ? <p>{L('Run', 'Запусти')} <code>skl ui</code>{stopped && L(' and it will open again', ', и она откроется снова')}</p> : <pre className="code">{why}</pre>}
      {!lost && <button className="btn" onClick={() => location.reload()}>{L('Try again', 'Попробовать снова')}</button>}
    </div>
  );
}

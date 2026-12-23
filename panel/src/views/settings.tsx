import { useState, type ReactNode } from 'react';
import { ago, L } from '../i18n';
import { setTheme, theme } from '../theme';
import { useStore } from '../store';
import { Btn, Confirm, Page, Segment, Tabs } from '../ui';
import { Window } from './control';
import { SaveLibrary } from './overview';

export function Settings() {
  const { path, go } = useStore();
  const tab = path[1] === 'journal' ? 'journal' : 'common';
  return (
    <Page title={L('Settings', 'Настройки')}>
      <Tabs value={tab} onChange={t => go(...(t === 'journal' ? ['settings', 'journal'] : ['settings']))} items={[['common', L('General', 'Общие')], ['journal', L('Journal', 'Журнал')]]} />
      {tab === 'journal' ? <Journal /> : <Common />}
    </Page>
  );
}

function Common() {
  const { s, act, open } = useStore();
  const [look, setLook] = useState(theme);
  const git = s.library.git;
  const saved = !git ? L('No Git: the library lives only on this computer', 'Без Git: библиотека есть только на этом компьютере')
    : git.dirty.length || git.ahead ? L('There are unsaved changes', 'Есть несохранённые изменения')
    : git.remote ? L('Saved, a copy is on GitHub', 'Сохранено, копия на GitHub') : L('Saved, but only on this computer', 'Сохранено, но только на этом компьютере');
  const rows: [string, ReactNode, ReactNode][] = [
    [L('Library folder', 'Папка библиотеки'), <span className="mono">{s.library.path}</span>, <Btn kind="small" onClick={() => act('open', { target: 'library' })}>{L('Open', 'Открыть')}</Btn>],
    ['Git', saved, git && (git.dirty.length || git.ahead) ? <SaveLibrary /> : null],
    [L('Language', 'Язык'), L('Panel and command', 'Панель и команда'), <Segment label={L('Language', 'Язык')} value={s.lang} onChange={lang => act('settings', { lang })} items={[['ru', 'Русский'], ['en', 'English']]} />],
    [L('Theme', 'Тема'), '', <Segment label={L('Theme', 'Тема')} value={look} onChange={v => (setTheme(v), setLook(v))} items={[['auto', L('System', 'Как в системе')], ['light', L('Light', 'Светлая')], ['dark', L('Dark', 'Тёмная')]]} />],
    [L('Model window', 'Окно модели'), L('The limit of descriptions depends on it', 'От него зависит лимит описаний'), <Window />],
    [L('Leave the library', 'Отключить библиотеку'), L('Links become ordinary copies, agents keep their skills', 'Ссылки станут обычными копиями, скиллы у агентов останутся'), <Btn kind="small danger" onClick={() => open(
      <Confirm title={L('Leave the library?', 'Отключить библиотеку?')} ok={L('Leave', 'Отключить')} danger onOk={() => act('leave', {}, L('Links are replaced with copies', 'Ссылки заменены копиями'))}>{L('The library folder stays. Connect it again with skl use.', 'Папка библиотеки останется. Подключить снова: skl use.')}</Confirm>)}>{L('Leave', 'Отключить')}</Btn>],
  ];
  return <><div className="box">{rows.map(([title, about, side]) => <div className="row wrap setting" key={title}><div className="grow"><b>{title}</b>{about && <div className="dim">{about}</div>}</div>{side}</div>)}</div><p className="dim mono">skl {s.version}</p></>;
}

function Journal() {
  const { s, act } = useStore();
  if (!s.log.length) return <div className="box"><div className="row dim">{L('Nothing yet', 'Пока пусто')}</div></div>;
  return (
    <div className="box">
      {s.log.map(e => (
        <div className="row" key={e.id}><div className={`grow ${e.undone ? 'undone' : ''}`}><b>{e.what}</b> <span className="dim">{e.detail}</span></div><span className="dim nowrap">{ago(e.at)}</span>
          {e.canUndo && <Btn kind="small" onClick={() => act('undo', { id: e.id }, L('Undone', 'Возвращено'))}>{L('Undo', 'Вернуть')}</Btn>}</div>
      ))}
    </div>
  );
}

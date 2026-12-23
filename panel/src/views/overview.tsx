import type { ReactNode } from 'react';
import { Board } from '../board';
import { Install } from '../dialogs';
import { ago, changes, L, skills } from '../i18n';
import { agentTitle, isOver, nameOf, news, pending, problems, projectsOf, strays, target } from '../model';
import { useStore } from '../store';
import { Btn, Icon, Link, Mark, Page, Section, type IconName } from '../ui';

export function Overview() {
  const { s, go, open, act, busy } = useStore();
  const waiting = pending(s);
  const stuck = problems(s);
  const over = projectsOf(s).filter(t => t.manage && isOver(t));
  const found = s.skills.filter(x => x.findings.length);
  const stray = strays(s);
  const git = s.library.git;
  const last = s.log.find(e => e.what === 'Синхронизация' || e.what === 'Sync');
  const list: { icon: IconName; title: string; about: string; action: ReactNode }[] = [];
  const add = (icon: IconName, title: string, about: string, action: ReactNode) => list.push({ icon, title, about, action });
  const names = (l: string[]) => [...new Set(l)].join(', ');

  if (stuck.length) add('alert', L(`Need a decision: ${stuck.length}`, `Нужно решение: ${stuck.length}`), names(stuck.map(p => `${p.row.name} – ${p.target.title}`)), <Btn kind="small" onClick={() => go('sync')}>{L('Decide', 'Решить')}</Btn>);
  if (stray.length) add('find', L(`Found past the library: ${skills(stray.length)}`, `Найдено мимо библиотеки: ${skills(stray.length)}`), names(stray.map(x => target(s, x.project!)?.title ?? x.project!)), <Btn kind="small" onClick={() => go('control', 'found')}>{L('Decide', 'Решить')}</Btn>);
  if (waiting.length) add('sync', L(`${changes(waiting.length)} waiting`, `Ждут ${changes(waiting.length)}`), names(waiting.map(p => p.target.title)), <Btn kind="small" onClick={() => go('sync')}>{L('Look', 'Посмотреть')}</Btn>);
  for (const u of news(s)) add('up', L('New version', 'Новая версия'), `${u.id.replace(/^\w+:\/\//, '')} · ${u.update!.skills.map(x => x.name).join(', ')}`, <Btn kind="small" onClick={() => go('skills', 'updates')}>{L('Look', 'Посмотреть')}</Btn>);
  if (over.length) add('gauge', L('Descriptions do not fit', 'Описания не помещаются'), over.map(t => `${t.title} – ${agentTitle(s, t.chars.agent)}`).join(', '), <Btn kind="small" onClick={() => go('control')}>{L('Look', 'Разобрать')}</Btn>);
  if (found.length) add('shield', L(`The check asks to look: ${skills(found.length)}`, `Проверка просит посмотреть: ${skills(found.length)}`), names(found.map(x => x.name)), <Btn kind="small" onClick={() => go('control', 'check')}>{L('Open', 'Открыть')}</Btn>);
  if (git && (git.dirty.length || git.ahead)) add('git', L('The library is not saved to Git', 'Библиотека не сохранена в Git'), git.own ? git.dirty.map(nameOf).slice(0, 4).join(', ') : L(`Project ${git.project} saves it by its own rules`, `Её сохраняет проект ${git.project} по своим правилам`), <SaveLibrary />);
  if (git?.behind) add('load', L('A newer library is on GitHub', 'На GitHub библиотека новее'), '', git.own ? <Btn kind="small" onClick={() => act('pull', {}, L('Fetched', 'Забрали'))}>{L('Fetch', 'Забрать')}</Btn> : null);

  return (
    <Page title={L('Overview', 'Обзор')} about={last ? L(`Synced ${ago(last.at)}`, `Синхронизация: ${ago(last.at)}`) : undefined}
      actions={<><Btn icon="load" onClick={() => open(<Install />)}>{L('Install', 'Установить')}</Btn>{waiting.length > 0 && <Btn kind="primary" icon="sync" onClick={() => go('sync')}>{L('Sync', 'Синхронизировать')} {waiting.length}</Btn>}</>}>
      <Board />
      <div className="columns">
        <Section title={L('Needs attention', 'Требует внимания')} side={s.sources.length > 0 && <Link onClick={() => act<{ updates: string[] }>('updates', {}, r => r.updates.length ? L('There are new versions', 'Есть новые версии') : L('No new versions', 'Новых версий нет'))}>{busy === 'updates' ? L('Checking…', 'Проверяю…') : L('Check for updates', 'Проверить обновления')}</Link>}>
          <div className="box">
            {list.map(x => <div className="row" key={x.title}><Mark icon={x.icon} /><div className="grow"><b>{x.title}</b>{x.about && <div className="dim two-lines">{x.about}</div>}</div>{x.action}</div>)}
            {!list.length && <div className="row good"><Icon n="ok" /><b>{L('Everything is in order', 'Всё в порядке')}</b></div>}
          </div>
        </Section>
        <Section title={L('Recent', 'Недавнее')} side={s.log.length > 0 && <Link onClick={() => go('settings', 'journal')}>{L('Journal', 'Журнал')}</Link>}>
          <div className="box">
            {s.log.slice(0, 4).map(e => <div className="row" key={e.id}><div className="grow"><b>{e.what}</b> <span className="dim">{e.detail}</span></div><span className="dim nowrap">{ago(e.at)}</span></div>)}
            {!s.log.length && <div className="row dim">{L('Nothing yet', 'Пока пусто')}</div>}
          </div>
        </Section>
      </div>
    </Page>
  );
}

// In its own repository the library is saved from here; inside a project that project's agent does it.
export function SaveLibrary() {
  const { s, act, say } = useStore();
  const git = s.library.git;
  if (!git) return null;
  if (git.own) return <Btn kind="small" onClick={() => act('save', {}, L('Saved', 'Сохранено'))}>{L('Save', 'Сохранить')}</Btn>;
  const request = L(`Check and save the changes of the skill library in ${s.library.path} by the rules of the project ${git.project}.`, `Проверь и сохрани изменения библиотеки скиллов в ${s.library.path} по правилам проекта ${git.project}.`);
  return <Btn kind="small" onClick={() => navigator.clipboard.writeText(request).then(() => say({ text: L('Copied: paste it to your agent', 'Скопировано: вставь агенту') }))}>{L('Ask the agent', 'Просьба агенту')}</Btn>;
}

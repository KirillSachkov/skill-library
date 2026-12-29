import type { ReactNode } from 'react';
import { Board } from '../board';
import { FirstSteps } from '../first-steps';
import { ago, changes, L, skills } from '../i18n';
import { agentTitle, behind, isOver, news, pending, problems, projectsOf, sourceName } from '../model';
import { SaveLibrary, useSend } from '../publish';
import { useStore } from '../store';
import type { PackNews } from '../types';
import { Btn, Icon, Link, Mark, Page, Section, type IconName } from '../ui';

const packNews = (p: PackNews) => [p.added.length && L(`new: ${p.added.map(x => x.name).join(', ')}`, `новые: ${p.added.map(x => x.name).join(', ')}`), p.gone.length && L(`gone: ${p.gone.map(x => x.name).join(', ')}`, `ушли: ${p.gone.map(x => x.name).join(', ')}`), !p.added.length && !p.gone.length && L(`the pack ${p.name} is put together anew`, `пак ${p.name} собран иначе`)].filter(Boolean).join('; ');

export function Overview() {
  const { s, go, act, busy } = useStore();
  const waiting = pending(s);
  const stuck = problems(s);
  const over = projectsOf(s).filter(t => isOver(t));
  const found = s.skills.filter(x => x.findings.length);
  const git = s.library.git;
  const send = useSend();
  const late = behind(s);
  const last = s.log.find(e => e.what === 'Синхронизация' || e.what === 'Sync');
  const list: { icon: IconName; title: string; about: string; action: ReactNode }[] = [];
  const add = (icon: IconName, title: string, about: string, action: ReactNode) => list.push({ icon, title, about, action });
  const names = (l: string[]) => [...new Set(l)].join(', ');

  if (stuck.length) add('alert', L(`Need a decision: ${stuck.length}`, `Нужно решение: ${stuck.length}`), names(stuck.map(p => `${p.row.name} – ${p.target.title}`)), <Btn kind="small" onClick={() => go('sync')}>{L('Decide', 'Решить')}</Btn>);
  if (s.clashes.length) add('edit', L(`Finish by hand: ${skills(s.clashes.length)}`, `Закончить вручную: ${skills(s.clashes.length)}`), names(s.clashes.map(c => c.key)), <Btn kind="small" onClick={() => go('sync')}>{L('Open', 'Открыть')}</Btn>);
  if (s.strangers.length) add('find', L(`Not in the library: ${skills(s.strangers.length)}`, `Нет в библиотеке: ${skills(s.strangers.length)}`), names(s.strangers.map(x => x.name)), <Btn kind="small" onClick={() => go('control', 'found')}>{L('Decide', 'Решить')}</Btn>);
  if (waiting.length) add('sync', L(`${changes(waiting.length)} waiting`, `Ждут ${changes(waiting.length)}`), names(waiting.map(p => p.target.title)), <Btn kind="small" onClick={() => go('sync')}>{L('Look', 'Посмотреть')}</Btn>);
  for (const u of news(s)) add('up', u.common ? L(`${u.common} has changed`, `Изменился общий ${u.common}`) : L('New from the author', 'Новое у автора'), u.common ? L(`version ${u.id} can take it`, `новое можно взять в ${u.id}`) : `${sourceName(u.id)} · ${[...u.skills.filter(x => !(x.gone && x.left)).map(x => x.name), ...(u.pack ? [packNews(u.pack)] : [])].filter(Boolean).join(', ')}`, <Btn kind="small" onClick={() => go('skills', 'updates')}>{L('Look', 'Посмотреть')}</Btn>);
  if (over.length) add('gauge', L('Descriptions do not fit', 'Описания не помещаются'), over.map(t => `${t.title} – ${agentTitle(s, t.chars.agent)}`).join(', '), <Btn kind="small" onClick={() => go('control')}>{L('Look', 'Разобрать')}</Btn>);
  if (found.length) add('shield', L(`The check asks to look: ${skills(found.length)}`, `Проверка просит посмотреть: ${skills(found.length)}`), names(found.map(x => x.name)), <Btn kind="small" onClick={() => go('control', 'check')}>{L('Open', 'Открыть')}</Btn>);
  if (git?.asks.length) add('alert', L('Files with keys wait for your word', 'Файлы с ключами ждут твоего слова'), names(git.asks.map(a => a.file)), <SaveLibrary />);
  else if (git && (git.dirty.length || git.ahead)) add('git', L('The library is not saved to Git', 'Библиотека не сохранена в Git'), git.own ? [...new Set(git.dirty.map(f => f.split('/').slice(0, 2).join('/')))].slice(0, 4).join(', ') + (late.length ? L(`. Packs go too: ${names(late.map(p => p.id))}`, `. Уйдут и паки: ${names(late.map(p => p.id))}`) : '') : L(`Project ${git.project} saves it by its own rules`, `Её сохраняет проект ${git.project} по своим правилам`), <SaveLibrary />);
  // A saving sends them together with the library, otherwise each goes on its own.
  if (!(git?.own && (git.dirty.length || git.ahead))) for (const p of late) add('globe', p.publish!.sent ? L(`The published pack ${p.id} is behind`, `Опубликованный пак ${p.id} отстаёт`) : L(`The pack ${p.id} is not sent yet`, `Пак ${p.id} ещё не отправлен`), p.publish!.text, p.publish!.sent ? <Btn kind="small" busy={busy === 'packUpdate'} onClick={() => send(p)}>{L('Update', 'Обновить')}</Btn> : <Btn kind="small" onClick={() => go('packs', p.id, 'publish')}>{L('Look', 'Посмотреть')}</Btn>);
  if (git?.behind) add('load', L('A newer library is on GitHub', 'На GitHub библиотека новее'), '', git.own ? <Btn kind="small" onClick={() => act('pull', {}, L('Fetched', 'Забрали'))}>{L('Fetch', 'Забрать')}</Btn> : null);

  return (
    <Page title={L('Overview', 'Обзор')} about={last ? L(`Synced ${ago(last.at)}`, `Синхронизация: ${ago(last.at)}`) : undefined}
      actions={waiting.length > 0 && <Btn kind="primary" icon="sync" onClick={() => go('sync')}>{L('Sync', 'Синхронизировать')} {waiting.length}</Btn>}>
      <Board />
      {!projectsOf(s).length && <FirstSteps />}
      <div className="columns">
        <Section title={L('Needs attention', 'Требует внимания')} side={(s.sources.length > 0 || s.skills.some(x => x.base)) && <Link onClick={() => act<{ updates: string[] }>('updates', {}, r => r.updates.length ? L('There is news', 'Есть новое') : L('Nothing new', 'Нового нет'))}>{busy === 'updates' ? L('Checking…', 'Проверяю…') : L('Check for updates', 'Проверить обновления')}</Link>}>
          <div className="box">
            {list.map(x => <div className="row" key={x.title + x.about}><Mark icon={x.icon} /><div className="grow"><b>{x.title}</b>{x.about && <div className="dim two-lines">{x.about}</div>}</div>{x.action}</div>)}
            {!list.length && <div className="row good"><Icon n="ok" /><b>{L('Everything is in order', 'Всё в порядке')}</b></div>}
          </div>
        </Section>
        <Section title={L('Recent', 'Недавнее')} side={s.log.length > 0 && <Link onClick={() => go('settings', 'journal')}>{L('Journal', 'Журнал')}</Link>}>
          <div className="box">
            {s.log.slice(0, 4).map(e => <div className="row" key={e.id}><div className="grow breaks"><b>{e.what}</b> <span className="dim">{e.detail}</span></div><span className="dim nowrap">{ago(e.at)}</span></div>)}
            {!s.log.length && <div className="row dim">{L('Nothing yet', 'Пока пусто')}</div>}
          </div>
        </Section>
      </div>
    </Page>
  );
}

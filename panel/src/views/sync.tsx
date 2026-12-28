import { useState } from 'react';
import { Changes, Clashes, Decide } from '../decide';
import { ago, changes, L } from '../i18n';
import { drafts, pending, problems, undone, type Pending } from '../model';
import { useStore } from '../store';
import { Btn, Check, Empty, Key, Mark, Page, Section } from '../ui';

const why = ({ kind, row }: Pending) =>
  kind === 'in' ? (row.code === 'listed' ? L('goes on the list of the project', 'запишется в список проекта') : row.code === 'new' ? L('a new skill goes to the library', 'новый скилл войдёт в библиотеку') : L('the change goes to the library', 'правка войдёт в библиотеку'))
  : kind === 'new' ? L('new here', 'появится здесь')
  : kind === 'gone' ? (row.code.startsWith('twin') ? L('now global', 'теперь стоит глобально') : L('not needed any more', 'больше не нужен'))
  : row.state;
const SIGNS = { in: '←', new: '+', gone: '–', changed: '↑' };

export function Sync() {
  const { s, go, act, busy, say } = useStore();
  const [off, setOff] = useState(new Set<string>());
  const list = pending(s);
  const chosen = list.filter(p => !off.has(p.key));
  const stuck = problems(s);
  const early = drafts(s);
  const byTarget = Map.groupBy(list, p => p.target);
  const flip = (keys: string[]) => {
    const next = new Set(off);
    const all = keys.every(k => !off.has(k));
    keys.forEach(k => (all ? next.add(k) : next.delete(k)));
    setOff(next);
  };
  const run = async () => {
    const answer = await act<{ done?: number; stale?: string[] }>('sync', { rows: chosen.map(p => ({ target: p.target.id, name: p.row.name, fp: p.row.fp })) });
    if (!answer) return;
    if (answer.stale) return say({ text: L(`Something changed meanwhile: ${answer.stale.join(', ')}. The list is fresh now`, `Пока окно было открыто, изменилось: ${answer.stale.join(', ')}. Список обновлён`), bad: true });
    setOff(new Set());
    say({ text: L(`Done: ${changes(answer.done!)}. The agents see it in a new chat`, `Готово: ${changes(answer.done!)}. Агенты увидят их в новом чате`) });
  };
  const last = s.log.find(e => e.canUndo);
  const unsaved = s.targets.filter(t => t.git?.dirty);
  const request = L(`Check and save the changes of skills in ${unsaved.map(t => t.path).join(', ')} by the rules of each project.`, `Проверь и сохрани изменения скиллов в ${unsaved.map(t => t.path).join(', ')} по правилам каждого проекта.`);
  return (
    <Page title={L('Sync', 'Синхронизация')} about={L('The library takes what the projects changed, the projects get what changed in the library', 'Библиотека берёт изменённое в проектах, проекты получают новое из библиотеки')}
      actions={list.length > 0 && <Btn kind="primary" icon="sync" busy={busy === 'sync'} disabled={!chosen.length} onClick={run}>{L('Sync', 'Синхронизировать')} {chosen.length || ''}</Btn>}>
      <Clashes />
      {stuck.length > 0 && <Section title={L('Decide', 'Реши')}><div className="box">{stuck.map(p => <Decide key={p.target.id + p.row.name} p={p} />)}</div></Section>}
      {!list.length && !stuck.length && !s.clashes.length && <Empty>{L('Projects match the library', 'Проекты совпадают с библиотекой')}</Empty>}
      {[...byTarget].map(([t, rows]) => {
        const keys = rows.map(p => p.key);
        const on = keys.filter(k => !off.has(k)).length;
        return (
          <div className="box" key={t.id}>
            <label className="row group"><Check on={on === keys.length} some={on > 0} label={t.title} onChange={() => flip(keys)} /><b className="grow clip">{t.title}</b><span className="dim nowrap">{changes(rows.length)}</span></label>
            {rows.map(p => (
              <label className="row" key={p.key}><Check on={!off.has(p.key)} label={p.row.name} onChange={() => flip([p.key])} />
                <span className={`sign ${p.kind}`}>{SIGNS[p.kind]}</span><span className="grow pair"><b className="name-cell"><Key id={p.row.key ?? p.row.ref ?? p.row.name} /></b><span className="dim">{why(p)}</span></span></label>
            ))}
          </div>
        );
      })}
      {early.length > 0 && <Section title={L('Wait for a commit in the project', 'Ждут коммита в проекте')}>
        <div className="box">{early.map(({ target: t, row }) => <div className="decide" key={t.id + row.name}><div className="row"><Mark icon="git" /><div className="grow"><b><Key id={row.ref ?? row.name} /></b> <span className="dim">{t.title}</span><div className="dim">{L('Changed here. The library takes it once it is committed in the main branch', 'Изменён здесь. Библиотека возьмёт его, когда он попадёт в основную ветку')}</div></div></div><Changes t={t} row={row} /></div>)}</div>
      </Section>}
      {last && !list.length && <div className="line dim"><span>{L('Last decision', 'Последнее решение')}: {last.what} {last.detail}, {ago(last.at)}</span><button className="link" onClick={() => act<{ remains: string[] }>('undo', { id: last.id }, undone)}>{L('Undo', 'Вернуть')}</button></div>}
      {unsaved.length > 0 && <Section title={L('Not saved in the projects’ Git', 'Не сохранено в Git проектов')} side={<button className="link" onClick={() => navigator.clipboard.writeText(request).then(() => say({ text: L('Copied: paste it to your agent', 'Скопировано: вставь агенту') }))}>{L('Ask the agent', 'Просьба агенту')}</button>}>
        <div className="box">{unsaved.map(t => <button className="row" key={t.id} onClick={() => go('projects', t.id)}><Mark icon="folder" /><span className="grow"><b className="clip">{t.title}</b><span className="mono dim clip">{t.path}</span></span></button>)}</div>
      </Section>}
    </Page>
  );
}

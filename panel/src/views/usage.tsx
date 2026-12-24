// How often skills are loaded where they stand, and which only take place.
import { useState } from 'react';
import { L } from '../i18n';
import { SkillRow, UsageText } from '../skill-parts';
import { useStore } from '../store';
import type { LoadState } from '../types';
import { Btn, Chips, Empty, Link, Section } from '../ui';

export function UsagePage() {
  const { s, go, act, uncounted } = useStore();
  const [kind, setKind] = useState<LoadState>('unused');
  if (!s.logs && uncounted) return <Empty icon="alert">{uncounted}</Empty>;
  if (!s.logs) return <Empty icon="load">{L('Reading the session logs: the first time may take a minute', 'Читаю журналы сессий: первый раз может занять минуту')}</Empty>;
  const all = s.targets.map(t => ({
    t,
    rows: t.rows.flatMap(r => {
      const x = s.skills.find(y => y.id === r.id);
      return x && r.usage ? [{ x, usage: r.usage }] : [];
    }),
  }));
  const of = (state: LoadState) => all.map(({ t, rows }) => ({ t, rows: rows.filter(r => r.usage.state === state).sort((a, b) => b.usage.count - a.usage.count || b.x.description.length - a.x.description.length) })).filter(g => g.rows.length);
  const count = (state: LoadState) => of(state).reduce((sum, g) => sum + g.rows.length, 0);
  const groups = of(kind);
  return (
    <>
      <p className="dim">{L(`Loads in the last ${s.days} days. Session logs read on this computer: `, `Загрузки за последние ${s.days} дней. Прочитано журналов сессий на этом компьютере: `)}{s.logs.map(a => `${a.title} – ${!a.keeps ? L('its loads cannot be counted', 'его загрузки посчитать нельзя') : a.unread ? L(`${a.sessions}, not read ${a.unread}`, `${a.sessions}, не прочитано ${a.unread}`) : a.sessions || L('no data', 'нет данных')}`).join(', ')}.</p>
      <Chips value={kind} onChange={setKind} items={[['unused', L('Not used', 'Не использовались'), count('unused')], ['used', L('Used', 'Использовались'), count('used')], ['unknown', L('No data', 'Нет данных'), count('unknown')]]} />
      {groups.map(({ t, rows }) => (
        <Section key={t.id} title={t.title} side={<Link onClick={() => go('projects', t.id)}>{L('Open', 'Открыть')}</Link>}>
          <div className="box">{rows.map(({ x, usage }) => <SkillRow key={x.id} x={x} side={<>
            {kind === 'used' && <span className="dim nowrap"><UsageText u={usage} /></span>}
            {kind === 'unused' && !x.byName && <Btn kind="small" title={L('Its description will not take place, only you will start it', 'Описание перестанет занимать место, запускать скилл будешь только ты')} onClick={() => act('mode', { ids: [x.id], byName: true }, L('Written', 'Записано'))}>{L('Hide from the agent', 'Скрыть от агента')}</Btn>}
          </>} />)}</div>
        </Section>
      ))}
      {!groups.length && <Empty>{kind === 'unused' ? L('No unused skills found', 'Неиспользуемых не нашлось') : L('No such skills', 'Таких скиллов нет')}</Empty>}
      {kind === 'unknown' && groups.length > 0 && <p className="dim">{L('The agents that see these skills left no logs that can be read, or a skill with this name was loaded from a folder that is gone.', 'Агенты, которые видят эти скиллы, не оставили журналов, которые можно прочитать, или скилл с таким именем загружали из папки, которой уже нет.')}</p>}
    </>
  );
}

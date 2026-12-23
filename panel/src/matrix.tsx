// Skills by projects: one look shows what stands where. A mark switches a skill of the library on and off.
import { L } from './i18n';
import { isLibrary, sourceName, target } from './model';
import { useStore } from './store';
import type { Skill, Target } from './types';
import { Dot, Icon } from './ui';

export function Matrix({ groups }: { groups: [string, Skill[]][] }) {
  const { s, go, act } = useStore();
  const columns = s.targets.filter(t => !t.shown);
  const everywhere = new Set(target(s, 'global')!.want.map(w => w.ref));
  const wants = new Map(columns.map(t => [t.id, new Map(t.want.map(w => [w.ref, w]))]));

  const cell = (x: Skill, t: Target) => {
    const lives = x.project === t.id;
    if (!isLibrary(x)) return lives ? <span className="spot home" title={L(`Lives in ${t.title}`, `Живёт в «${t.title}»`)}><Icon n="folder" /></span> : null;
    const want = wants.get(t.id)!.get(x.id);
    const above = t.id !== 'global' && everywhere.has(x.id);
    const pack = s.packs.find(p => p.id === want?.packs[0])?.title;
    const how = want ? (pack ? L(`pack “${pack}”`, `пак «${pack}»`) : want.by ? L('needed by another skill', 'нужен другому скиллу') : L('installed', 'стоит')) : above ? L('from all projects', 'из «Все проекты»') : L('not installed', 'не стоит');
    const about = `${x.name} – ${t.title}: ${how}`;
    if (!t.manage || (above && !want)) return <span className={`spot ${above || want ? 'above' : ''}`} title={about} />;
    return <button className={`spot ${want ? 'on' : ''}`} aria-pressed={Boolean(want)} aria-label={about} title={about} onClick={() => act('toggle', { target: t.id, item: x.id, on: !want }, L(`${x.name} – written`, `${x.name} – записано`))} />;
  };
  return (
    <div className="box matrix" tabIndex={0} role="region" aria-label={L('Skills by projects', 'Скиллы по проектам')}>
      <table>
        <thead><tr><th scope="col" />{columns.map(t => <th scope="col" key={t.id}><button onClick={() => go('projects', t.id)} title={t.title}><span>{t.title}</span></button></th>)}</tr></thead>
        {groups.map(([source, list]) => (
          <tbody key={source}>
            <tr className="part"><th scope="colgroup" colSpan={columns.length + 1}><span>{sourceName(source)}</span></th></tr>
            {list.map(x => <tr key={x.id}><th scope="row"><button className="line" onClick={() => go('skill', x.id)}><Dot skill={x} /><span className="mono clip">{x.name}</span></button></th>{columns.map(t => <td key={t.id}>{cell(x, t)}</td>)}</tr>)}
          </tbody>
        ))}
      </table>
    </div>
  );
}

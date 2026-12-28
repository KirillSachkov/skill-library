// How the skills of a pack work together: the picture the program draws, the same as in README of a published pack.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { call } from './api';
import { L } from './i18n';
import { nameOf } from './model';
import { useStore } from './store';
import type { Flow, Pack } from './types';
import { Section, Segment } from './ui';

export function useFlow(p: Pack) {
  const { s } = useStore();
  const [flow, setFlow] = useState<Flow | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    call<Flow>('flow', { id: p.id }).then(f => live && (setFlow(f), setError('')), e => live && setError(e.message));
    return () => void (live = false);
    // The state is new after every action and when the tab returns.
  }, [s, p.id]);
  return { flow, error };
}

export function FlowSection({ p, flow, error }: { p: Pack; flow: Flow | null; error: string }) {
  const [chosen, setRoute] = useState('');
  const title = flow && !flow.order ? L('How the skills are linked', 'Как скиллы связаны') : L('The order of work', 'Порядок работы');
  // The route may be gone after an edit.
  const route = flow?.routes.some(r => r.id === chosen) ? chosen : '';
  return (
    <Section title={title}>
      <div className="flow">
        {error && <p className="error">{error}</p>}
        {!flow && !error && <span className="spin" />}
        {flow && flow.problems.length > 0 && <div className="note"><b>{L('There is a mistake in the description, so it is not drawn', 'В описании ошибка, поэтому схема не нарисована')}</b>{flow.problems.map(t => <div key={t} className="breaks">{t}</div>)}<div className="dim breaks">{flow.file}</div></div>}
        {flow && flow.routes.length > 0 && <Segment label={L('Route', 'Маршрут')} value={route} onChange={setRoute} items={[['', L('All routes', 'Все маршруты')], ...flow.routes.map(r => [r.id, r.name] as [string, string])]} />}
        {flow?.pictures && <Picture p={p} svg={flow.pictures[route]} />}
        {flow?.unseen && <p className="dim breaks">{flow.unseen}</p>}
        {flow && !flow.order && <p className="dim">{L(`To see the order of work, say to your agent: “draw a scheme of the pack ${p.id}”`, `Чтобы увидеть порядок работы, скажи агенту: «нарисуй схему пака ${p.id}»`)}</p>}
      </div>
    </Section>
  );
}

// Both themes are here, the style shows the one that is on.
function Picture({ p, svg }: { p: Pack; svg: { light: string; dark: string } }) {
  const { s, go } = useStore();
  const at = useRef<HTMLDivElement>(null);
  const idOf = (name: string) => p.skills.find(id => nameOf(id) === name) ?? s.skills.find(x => x.id === name)?.id;
  // For the keyboard and a screen reader every skill in the picture is a button.
  useEffect(() => {
    at.current?.querySelectorAll('svg').forEach(el => el.setAttribute('role', 'group'));
    at.current?.querySelectorAll<SVGGElement>('[data-skill]').forEach(el => {
      const name = el.dataset.skill!;
      if (!idOf(name)) return;
      for (const [key, value] of Object.entries({ role: 'button', tabindex: '0', 'aria-label': L(`Open the skill ${name}`, `Открыть скилл ${name}`) })) el.setAttribute(key, value);
    });
  });
  const press = (e: MouseEvent | KeyboardEvent) => {
    const id = idOf((e.target as Element).closest<SVGGElement>('[data-skill]')?.dataset.skill ?? '');
    if (!id || ('key' in e && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    go('skill', id);
  };
  return (
    <div className="picture" ref={at} onClick={press} onKeyDown={press}>
      <div className="on-light" dangerouslySetInnerHTML={{ __html: svg.light }} />
      <div className="on-dark" dangerouslySetInnerHTML={{ __html: svg.dark }} />
    </div>
  );
}

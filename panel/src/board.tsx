// The board: one library, lines to every agent. Pins are drawn above the cards, so nothing covers them.
import { useLayoutEffect, useRef, useState } from 'react';
import { L, PACKS, PROJECTS, SKILLS, SOURCES, word } from './i18n';
import { AddAgent } from './dialogs';
import { isForeign, isLibrary, pending, projectsOf } from './model';
import { useStore } from './store';
import { Icon, Logo, type IconName } from './ui';

type Line = { d: string; x: number; y: number; id: string };

export function Board() {
  const { s, go, open } = useStore();
  const board = useRef<HTMLDivElement>(null);
  const [wires, setWires] = useState<{ lines: Line[]; from: [number, number] } | null>(null);
  const [hot, setHot] = useState('');
  const waiting = pending(s).length > 0;

  useLayoutEffect(() => {
    const draw = () => {
      const root = board.current!;
      const box = root.getBoundingClientRect();
      const source = root.querySelector('.source')!.getBoundingClientRect();
      const nodes = [...root.querySelectorAll<HTMLElement>('.node')];
      const at = (n: HTMLElement) => {
        const b = n.getBoundingClientRect();
        return { id: n.dataset.id!, x: b.left - box.left - root.clientLeft, y: b.top + b.height / 2 - box.top - root.clientTop };
      };
      const beside = nodes[0].getBoundingClientRect().left > source.right;
      if (beside) {
        const x = source.right - box.left - root.clientLeft;
        const y = source.top + source.height / 2 - box.top - root.clientTop;
        setWires({ from: [x, y], lines: nodes.map(at).map(n => ({ ...n, d: `M${x} ${y}C${x + (n.x - x) * 0.55} ${y} ${n.x - (n.x - x) * 0.55} ${n.y} ${n.x} ${n.y}` })) });
      } else {
        // On a narrow screen the cards stand below, and one trunk goes down to them.
        const x = source.left - box.left - root.clientLeft + 14;
        const y = source.bottom - box.top - root.clientTop;
        setWires({ from: [x, y], lines: nodes.map(at).map(n => ({ ...n, d: `M${x} ${y}V${n.y - 12}Q${x} ${n.y} ${x + 12} ${n.y}H${n.x}` })) });
      }
    };
    draw();
    const watch = new ResizeObserver(draw);
    watch.observe(board.current!);
    document.fonts?.ready.then(() => board.current && draw());
    return () => watch.disconnect();
  }, [s]);

  const counts: [IconName, number, string, string[]][] = [
    ['skill', s.skills.filter(isLibrary).length, word(s.skills.filter(isLibrary).length, SKILLS), ['skills']],
    ['pack', s.packs.length, word(s.packs.length, PACKS), ['packs']],
    ['folder', projectsOf(s).length, word(projectsOf(s).length, PROJECTS), ['projects']],
    ['source', new Set(s.skills.filter(isForeign).map(x => x.source)).size, word(new Set(s.skills.filter(isForeign).map(x => x.source)).size, SOURCES), ['skills', 'all', 'foreign']],
  ];
  return (
    <div className="board" ref={board}>
      <div className="source">
        <h2>Skill Library</h2>
        <span className="mono clip" title={s.library.path}>{s.library.path}</span>
        {counts.map(([icon, n, text, to]) => (
          <button key={to.join()} onClick={() => go(...to)}><Icon n={icon} /><b>{n}</b><span>{text}</span></button>
        ))}
      </div>
      <div className="nodes">
        {s.agents.map(a => (
          <button key={a.id} className="node" data-id={a.id} onClick={() => go('agents', a.id)} onMouseEnter={() => setHot(a.id)} onMouseLeave={() => setHot('')}>
            <Logo id={a.id} title={a.title} />
            <span className="grow"><b className="clip">{a.title}</b><span className="mono dim clip">{a.global}</span></span>
          </button>
        ))}
        <button className="node new" data-id="+" onClick={() => open(<AddAgent />)}><Icon n="plus" /><span className="clip">{L('Connect an agent', 'Подключить агента')}</span></button>
      </div>
      {wires && (
        <svg aria-hidden="true">
          {wires.lines.map(l => <path key={l.id} d={l.d} className={`${l.id === '+' ? 'off' : waiting ? 'wait' : ''} ${hot === l.id ? 'hot' : ''}`} />)}
          {wires.lines.map(l => <circle key={l.id} cx={l.x} cy={l.y} r={5.5} className={l.id === '+' ? 'off' : ''} />)}
          <circle cx={wires.from[0]} cy={wires.from[1]} r={6.5} className="from" />
        </svg>
      )}
    </div>
  );
}

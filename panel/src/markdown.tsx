// A small reader of Markdown: the text of a skill is shown as text and never becomes HTML.
import type { ReactNode } from 'react';

function line(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]*\))/g).map((part, i) => {
    if (/^`.+`$/.test(part)) return <code key={i}>{part.slice(1, -1)}</code>;
    if (/^\*\*.+\*\*$/.test(part)) return <b key={i}>{part.slice(2, -2)}</b>;
    const link = part.match(/^\[([^\]]+)\]\(([^)]*)\)$/);
    if (link) return /^https?:\/\//.test(link[2]) ? <a key={i} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a> : <span key={i} title={link[2]}>{link[1]}</span>;
    return part;
  });
}

export function Markdown({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  let i = 0;
  const add = (node: ReactNode) => out.push(<div key={out.length}>{node}</div>);
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim() || /^<!--.*-->$/.test(l.trim())) i++;
    else if (/^\s*(```|~~~)/.test(l)) {
      const end = lines.findIndex((x, j) => j > i && /^\s*(```|~~~)\s*$/.test(x));
      const last = end < 0 ? lines.length : end;
      add(<pre className="code">{lines.slice(i + 1, last).join('\n')}</pre>);
      i = last + 1;
    } else if (/^#{1,6}\s/.test(l)) {
      const level = l.match(/^#+/)![0].length;
      add(level < 2 ? <h2>{line(l.replace(/^#+\s+/, ''))}</h2> : <h3>{line(l.replace(/^#+\s+/, ''))}</h3>);
      i++;
    } else if (/^\s*\|.*\|/.test(l)) {
      const rows: string[][] = [];
      for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) if (!/^[\s|:-]+$/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim()));
      add(<div className="scroll-x"><table><tbody>{rows.map((r, y) => <tr key={y}>{r.map((c, x) => (y ? <td key={x}>{line(c)}</td> : <th key={x}>{line(c)}</th>))}</tr>)}</tbody></table></div>);
    } else if (/^\s*([-*+]|\d+[.)])\s/.test(l)) {
      const items: { depth: number; mark: string; text: string }[] = [];
      for (; i < lines.length; i++) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)/);
        if (m) items.push({ depth: Math.min(3, Math.floor(m[1].length / 2)), mark: /\d/.test(m[2]) ? m[2] : '–', text: m[3] });
        else if (/^\s+\S/.test(lines[i]) && !/^\s*(```|~~~)/.test(lines[i])) items.at(-1)!.text += ' ' + lines[i].trim();
        else break;
      }
      add(<ul>{items.map((x, k) => <li key={k} style={{ marginLeft: x.depth * 18 }}><span className="dim">{x.mark}</span><span>{line(x.text)}</span></li>)}</ul>);
    } else {
      const start = i++;
      while (i < lines.length && lines[i].trim() && !/^(\s*(```|~~~|[-*+]\s|\d+[.)]\s|\|)|#{1,6}\s)/.test(lines[i])) i++;
      add(<p>{line(lines.slice(start, i).join(' ').replace(/^>\s?/, ''))}</p>);
    }
  }
  return <div className="markdown">{out}</div>;
}

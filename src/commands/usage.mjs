// usage: which skills are loaded and which only take place.
import { title } from '../clients.mjs';
import { L, count } from '../lang.mjs';
import { label, plan } from '../plan.mjs';
import { table } from '../print.mjs';
import { details } from '../skill-file.mjs';
import { describe } from '../report.mjs';
import * as used from '../usage.mjs';

const loadsText = n => count(n, ['load', 'loads'], ['загрузка', 'загрузки', 'загрузок']);
const ago = time => {
  const days = Math.floor((Date.now() - time) / 86400000);
  return days < 1 ? L('today', 'сегодня') : count(days, ['day ago', 'days ago'], ['день назад', 'дня назад', 'дней назад']);
};
const LONG = 200 * 1024 * 1024;

export const DAYS = used.DAYS;
export const readLogs = on =>
  used.scan(bytes => {
    if (bytes > LONG && !on.json) console.error(L('Reading the session logs. The next time only the changed ones are read…', 'Читаю журналы сессий. В следующий раз – только изменившиеся…'));
  });

export async function usage([only], on) {
  const places = plan(only);
  const logs = await readLogs(on);
  const { row } = used.counter(logs);
  const targets = places.map(({ target: t, exists, rows }) => ({
    id: t.id,
    label: label(t),
    exists,
    skills: rows
      .map(r => [r, row(t, r)])
      .filter(([, loads]) => loads)
      .map(([r, loads]) => {
        const d = details(describe(r).path);
        // What its name and description take in every conversation.
        return { name: r.name, ref: r.skill?.ref ?? null, ...used.sum([loads]), chars: d.manual.claude || d.manual.codex ? 0 : r.name.length + d.description.length };
      })
      .sort((a, b) => b.count - a.count || (a.state < b.state ? 1 : a.state > b.state ? -1 : 0) || b.chars - a.chars),
  }));
  const agents = used.sources(logs).map(a => ({ ...a, title: title(a.id) }));
  return {
    data: { days: used.DAYS, agents, targets },
    say() {
      console.log(L(`Loads in the last ${used.DAYS} days`, `Загрузки за последние ${used.DAYS} дней`));
      for (const t of targets) {
        if (!t.skills.length) continue;
        console.log(`\n${t.label}${t.label === t.id ? '' : ` (${t.id})`}`);
        table(t.skills.map(s => [s.name, ...(s.state === 'used' ? [loadsText(s.count), who(s), ago(s.last)] : [s.state === 'unused' ? L('not used', 'не использовался') : L('no data', 'нет данных'), '', ''])]));
        const idle = t.skills.filter(s => s.state === 'unused');
        const chars = idle.reduce((sum, s) => sum + s.chars, 0);
        if (idle.length) console.log(`  ${L(`Not used: ${idle.length}, descriptions take ${chars} characters`, `Не использовались: ${idle.length}, описания занимают ${count(chars, [], ['знак', 'знака', 'знаков'])}`)}`);
      }
      console.log(`\n${L('Session logs', 'Журналы сессий')}: ${agents.map(a => `${a.title} – ${sourceText(a)}`).join(', ')}`);
      if (targets.some(t => t.skills.some(s => s.state === 'unused')))
        console.log(L('Nothing is removed by itself. Hide a description: skl mode <skill> name. Take away: skl drop <target> <skill>', 'Само ничего не убирается. Спрятать описание: skl mode <скилл> name. Убрать: skl drop <цель> <скилл>'));
    },
  };
}

const who = ({ byAgent, byPerson }) => [byAgent && L(`the agent ${byAgent}`, `агент ${byAgent}`), byPerson && L(`you ${byPerson}`, `ты ${byPerson}`)].filter(Boolean).join(', ');
const sourceText = a =>
  !a.keeps
    ? L('no logs that can be read, its loads are not counted', 'журналов, которые можно прочитать, нет, его загрузки не посчитаны')
    : a.unread
      ? L(`${a.sessions}, not read ${a.unread} (packed ones need Node.js 22.15 or zstd)`, `${a.sessions}, не прочитано ${a.unread} (для сжатых нужен Node.js 22.15 или zstd)`)
      : a.sessions || L('no data', 'нет данных');

// Saving the library: it goes to its Git, then every published pack that is behind goes to its repository, each on its own,
// then the records of what was sent go after them as one more commit. The command and the panel both save through here.
import { exclusive } from './journal.mjs';
import { L } from './lang.mjs';
import * as repo from './library-git.mjs';
import { due, lag, published, remember, send } from './publish.mjs';
import { reason } from './sources.mjs';

// { pack, to, page, lag: what was not sent before, result, job: what prepare() has found, error, reason }
// result: ready – will go, sent, same – the repository already holds it, stopped – the job says by what, failed – the error says why.
// held: stopped or failed, the pack does not go.
function attempt(pack, go) {
  const far = lag(pack);
  const about = { pack, to: far.to, page: far.page, lag: far, held: false, job: null };
  try {
    const { git, ...job } = due(pack);
    about.job = job;
    remember(job);
    if (job.blocked) return { ...about, held: true, result: 'stopped' };
    if (!go) return { ...about, result: job.changes.length ? 'ready' : 'same' };
    return { ...about, result: send({ ...job, git }) ? 'sent' : 'same' };
  } catch (e) {
    return { ...about, held: true, result: 'failed', error: reason(e, Infinity), reason: e.reason ?? null };
  }
}
// A pack that was stopped earlier is behind, so it is tried again also when the library has nothing new.
const behind = go => published().filter(pack => lag(pack).behind).map(pack => attempt(pack, go));
// One pack that is behind, without the library around it. Like a save, it neither creates a repository nor takes a consent.
export const sendPack = pack => exclusive(() => attempt(pack, true));

export const look = () => ({ ...repo.toSave(), packs: behind(false) });

// accept: keys of the files that look() has asked about.
export function save(message, accept) {
  return exclusive(() => {
    repo.save(message || 'Update the skill library', accept);
    const packs = behind(true);
    let unrecorded = null;
    if (packs.length)
      try {
        repo.saveRecords(`Record the sending of packs: ${packs.filter(p => !p.held).map(p => p.pack).join(', ')}`);
      } catch (e) {
        unrecorded = L(`The library is saved, but the record of what was sent did not reach its repository: ${reason(e, Infinity)}\nThe next skl save --apply repairs it. If another computer has saved meanwhile, skl pull goes first`, `Библиотека сохранена, но запись об отправленном не дошла до её репозитория: ${reason(e, Infinity)}\nЭто исправит следующий skl save --apply. Если за это время сохранил другой компьютер, сначала skl pull`);
      }
    return { ...repo.state(), packs, unrecorded };
  });
}

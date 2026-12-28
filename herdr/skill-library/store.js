// What the tab and its windows know together. Module code runs once for all of them, so this is one copy;
// `turned` draws all of them anew. Work goes through the tab: what a window has started would end with the window.
import { exec, openOverlay, run, setShared, shared, window } from 'herdr';
import place from './place.js';
import { L, speak } from './words.js';

export const SELF = 'skill-library';
const TURN = 'skill-library.turn';
const LONG = 5 * 60 * 1000;

export const store = {
  // The last answer of the program for the folder on screen, and those of other folders, shown at once on the way back.
  folder: undefined, data: null, error: null, seen: new Map(),
  here: null, mine: null, place: null,
  // What waits its turn, what goes on, and how a switch stands until the library has said so.
  jobs: [], busy: new Map(), wishes: new Map(), note: null,
  texts: new Map(), diffs: new Map(), flows: new Map(), programs: [],
};
let turn = 0;
export const turned = () => setShared(TURN, ++turn);
export const watch = () => shared(TURN);

export async function ask(question, data = {}, timeout = 30000) {
  const line = [place.ask, JSON.stringify({ ask: question, ...data })];
  let out;
  try {
    // The Node.js the tab was put with may be gone after an update.
    out = await exec(place.node, line, { timeout }).catch(() => exec('node', line, { timeout }));
  } catch {
    throw new Error(L('The program does not answer. Put the tab in anew: skl herdr --apply', 'Программа не отвечает. Поставь вкладку заново: skl herdr --apply'));
  }
  let answer;
  try {
    answer = JSON.parse(out.stdout);
  } catch {
    throw new Error(out.stderr.trim().split('\n').at(-1) || L('The program did not answer', 'Программа не ответила'));
  }
  if (answer.error) throw new Error(answer.error);
  return answer;
}

// Takes what the program has told about a folder. Tells whether anything is new.
export function accept(folder, answer) {
  store.seen.set(folder, answer);
  if (folder !== store.folder) return false;
  const fresh = Boolean(store.error) || answer.stamp !== store.data?.stamp;
  store.error = null;
  if (!fresh) return false;
  store.data = answer;
  store.diffs.clear();
  store.texts.clear();
  store.flows.clear();
  store.spoken = speak(answer.lang) || store.spoken;
  return true;
}

// job: { key, question, data, wish: [name, value], doing, said, done }. doing and said are words for the line under the list; said may ask the answer
// and tell more than words: { text, bad, page } with a page of the panel where it is finished.
export function work(job) {
  if (store.busy.has(job.key)) return;
  store.busy.set(job.key, job);
  if (job.wish) store.wishes.set(...job.wish);
  store.jobs.push(job);
  store.note = null;
  turned();
}
export const busy = key => store.busy.has(key);
export const wished = (key, now) => store.wishes.get(key) ?? now;
export const act = (key, action, data, more) => work({ key, question: 'act', data: { action, with: data }, ...more });
export const switchOn = (target, item, on, more) => work({ key: `${target}/${item}`, question: 'turn', data: { target, item, on }, wish: [`${target}/${item}`, on], ...more });

// One at a time: the program itself lets nobody else in while it writes.
export async function drain(cx) {
  if (store.draining) return;
  store.draining = true;
  try {
    while (store.jobs.length) {
      const job = store.jobs.shift();
      store.now = job;
      turned();
      const { folder } = store;
      let answer = null;
      try {
        // Only the last answer is shown, so the folders are read once for a row of presses.
        answer = await ask(job.question, { ...job.data, ...(!store.jobs.length && { then: folder ?? null }) }, LONG);
        if (answer.now) accept(folder, answer.now);
        if (answer.stale?.length) store.note = { bad: true, text: L('The files have changed meanwhile. Look and press again', 'Файлы тем временем изменились. Посмотри и нажми снова') };
        else {
          const said = typeof job.said === 'function' ? job.said(answer) : job.said;
          store.note = said ? { ...(typeof said === 'string' ? { text: said } : said), back: job.back } : null;
        }
        job.done?.(answer);
      } catch (e) {
        store.note = { bad: true, text: e.message };
        job.failed?.(e);
      }
      store.busy.delete(job.key);
      if (job.wish) store.wishes.delete(job.wish[0]);
      store.now = null;
      store.asked = answer?.now ? Date.now() : 0;
      const note = store.note;
      if (note)
        cx.timer.after(note.bad ? 12000 : 6000, () => {
          if (store.note !== note) return;
          store.note = null;
          turned();
        });
      turned();
    }
  } finally {
    store.draining = false;
  }
}

// The big panel in the browser. page: where it opens, as packs/team/publish.
export const openPanel = page => ask('panel', { page }).catch(e => {
  store.note = { bad: true, text: e.message };
  turned();
});
export const openLink = url => exec(window()?.platform === 'macos' ? 'open' : 'xdg-open', [url]).catch(() => {});

// To herdr-kit: { what: "file", row: { path } } or { what: "words", row: { text, first } }.
const please = (what, row) => {
  setShared('kit.do', { what, row, at: Date.now() });
  run('kit.do');
};
export const openFile = path => please('file', { path });
// Not sent: the person may want to add a word. first: a command, it stands before what is written there.
export const tell = (text, first = false) => please('words', { text, first });

const SIZES = { skill: [760, 600], pack: [620, 560], news: [680, 560], merge: [520, 300], add: [600, 520] };
export const show = (role, props = {}) => openOverlay({ mod: SELF, kind: 'dialog', frame: 'none', width: SIZES[role][0], height: SIZES[role][1], props: { role, ...props } });

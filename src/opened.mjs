// Which skills an address has got from their text for everybody, name@public: lock.opened.<address>@<name> → the key of the skill here.
// It is a fact of the address, so it outlives the skill's absence from the pack and the public text itself. As long as it stands,
// the common text does not go there without a question. It ends when the person has let the common text out, and is written anew
// each time a public text goes. "skl rename" takes it along; undo returns it only when nothing has been sent in between.
import { lock } from './config.mjs';
import { bare } from './files.mjs';
import { same } from './github.mjs';

const parts = at => [at.slice(0, at.lastIndexOf('@')), at.slice(at.lastIndexOf('@') + 1)];
const all = () => Object.entries(lock.opened ?? {}).map(([at, key]) => ({ at, to: parts(at)[0], name: parts(at)[1], key }));
const put = list => {
  if (list.length || lock.opened) lock.opened = bare(Object.fromEntries(list.map(o => [`${o.to}@${o.name}`, o.key]).sort(([a], [b]) => (a < b ? -1 : 1))));
};

// The entry a member of a pack answers to: by the name others know it under, or by its key when it is called otherwise now.
const about = (o, m) => o.name === m.name || o.key === m.listed;
export const openedAt = (to, member) => all().find(o => same(o.to, to) && about(o, member))?.name ?? null;

// sent: members of the pack that go out, open: they go from their public text.
// Before the push: a sending that breaks off may have arrived.
export function goingOpen(to, sent) {
  const open = sent.filter(m => m.open);
  put([...all().filter(o => !same(o.to, to) || !open.some(m => m.name === o.name)), ...open.map(m => ({ to, name: m.name, key: m.listed }))]);
}
export function haveGone(to, sent) {
  const common = sent.filter(m => !m.open);
  put(all().filter(o => !same(o.to, to) || !common.some(m => about(o, m))));
}

export const everOpen = key => all().some(o => o.key === key);
export const renamed = (from, to, name) => put(all().map(o => (o.key === from ? { ...o, name, key: to } : o)));

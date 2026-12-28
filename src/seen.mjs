// What a plan has shown on this computer, for --apply to carry out exactly that, however late it comes:
//   the address of somebody's pack → the version that was shown
//   publish <address> → the keys of the findings shown last for the pack that goes there. Only keys: the text of a finding may be a secret.
import path from 'node:path';
import { DEVICE_DIR, LIB, readJson } from './config.mjs';
import { writeJson } from './files.mjs';

const SEEN = path.join(DEVICE_DIR, 'seen.json');
export const seen = what => readJson(SEEN, {})[LIB]?.[what];
export function setSeen(what, value) {
  const all = readJson(SEEN, {});
  if (JSON.stringify(all[LIB]?.[what]) !== JSON.stringify(value)) writeJson(SEEN, { ...all, [LIB]: { ...all[LIB], [what]: value } });
}

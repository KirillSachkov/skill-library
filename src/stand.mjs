// A stand (tests/stand.mjs) is an invented library to try the program on, and its env.sh leads the program there. Whatever starts among
// the files of a stand, or from the sources themselves, and has not read it would write to the person's own library.
// Every way into the program asks here first: the command line, an action of the panel, a question of the tab in Herdr.
import fs from 'node:fs';
import path from 'node:path';
import { DEVICE_DIR } from './config.mjs';
import { PACKAGE } from './device.mjs';
import { fail } from './errors.mjs';
import { L } from './lang.mjs';

const here = at => [at, path.join(at, '.evidence', 'stand')].find(dir => fs.existsSync(path.join(dir, '.skl-stand')));
export function pastStand() {
  if (process.env.SKL_CONFIG_DIR || process.env.SKL_HOME) return;
  const stop = (what, way) => fail(L(`${what[0]}, and this command would write to your own library. ${way[0]}. If your own library is meant: SKL_CONFIG_DIR="${DEVICE_DIR}"`, `${what[1]}, а эта команда записала бы в твою настоящую библиотеку. ${way[1]}. Если нужна именно она: SKL_CONFIG_DIR="${DEVICE_DIR}"`), 'stand');
  const load = dir => [`Load the stand first: . "${path.join(dir, 'env.sh')}"`, `Сначала загрузи стенд: . "${path.join(dir, 'env.sh')}"`];
  const sources = ['tests/stand.mjs', '.git'].every(f => fs.existsSync(path.join(PACKAGE, f)));
  if (sources && !here(PACKAGE)) stop(['This is the program from its sources', 'Это программа из исходников'], ['Make a stand: node tests/stand.mjs', 'Сделай стенд: node tests/stand.mjs']);
  if (sources) stop(['This is the program from its sources', 'Это программа из исходников'], load(here(PACKAGE)));
  for (let at = process.cwd(), up; at !== up; up = at, at = path.dirname(at)) if (here(at)) stop(['A stand is here', 'Здесь стоит стенд'], load(here(at)));
}

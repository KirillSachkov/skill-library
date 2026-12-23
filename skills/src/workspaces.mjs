// A workspace exposes the owner's instructions without moving scripts or resources.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { config, HOME } from './config.mjs';
import { fail } from './errors.mjs';
import { link, names, real, stat } from './files.mjs';
import { mainFolder } from './folders.mjs';
import { L } from './lang.mjs';
import { details, flaws } from './skill-file.mjs';

const marker = '<!-- workspace-skill ';
const digest = text => createHash('sha256').update(text).digest('hex');
const policy = 'policy:\n  allow_implicit_invocation: false\n';

export function validateWorkspaces() {
  const groups = config.workspaces ?? {};
  for (const [id, group] of Object.entries(groups)) {
    const ids = group?.includes;
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length ||
        [id, ...ids].some(key => !Object.hasOwn(config.projects ?? {}, key) || config.untouched?.includes(key)) ||
        ids.some(key => Object.hasOwn(groups, key)))
      fail(L('Invalid workspace', 'Неверный состав проекта') + ': ' + id);
  }
}

function render(name, { owners, head }) {
  const routes = owners.map(({ label, relative }) =>
    `- [${label}](${relative}/AGENTS.md) – [${name}](${relative}/.agents/skills/${name}/SKILL.md)`);
  const body = `${head}
---

Choose the repository that owns the requested change. Read its AGENTS.md and original skill below. Resolve resources relative to that original and run commands from the owner's assigned checkout.

${routes.join('\n')}
`;
  return body + '\n' + marker + digest(body) + ' -->\n';
}

export function workspaceSkills(target) {
  const sources = new Map();
  const includes = config.workspaces?.[target.id]?.includes;
  if (!includes) return sources;
  for (const id of includes) {
    const root = path.resolve(HOME, id);
    const label = path.basename(root);
    const alias = path.join(target.root, label);
    const dir = mainFolder(root);
    if (!stat(path.join(root, 'AGENTS.md'))?.isFile() || !names(dir).length)
      fail(L('Unavailable skill project', 'Недоступен проект со скиллами') + ': ' + id);
    const route = real(alias) === real(root) ? alias : root;
    for (const name of names(dir)) {
      const folder = path.join(dir, name);
      const error = flaws(folder, name);
      if (error) fail(name + ': ' + error);
      const info = details(folder);
      const relative = path.relative(path.join(mainFolder(target.root), name), route)
        .split(path.sep).map(encodeURIComponent).join('/');
      const owner = { id, label, relative, path: real(folder) };
      const entry = sources.get(name);
      if (entry) {
        entry.owners.push(owner);
        if (entry.hash !== info.hash) entry.conflict = true;
      } else sources.set(name, { owners: [owner], hash: info.hash, manual: info.manual.codex,
        head: info.text.replaceAll('\r\n', '\n').split('\n---')[0] });
    }
  }
  return sources;
}

export function workspaceRow(row, place) {
  const { at, name, links } = row;
  const source = place.sources.get(name);
  if (!config.workspaces?.[place.target.id]) return false;
  const file = path.join(at, 'SKILL.md');
  const current = stat(file)?.isFile() ? fs.readFileSync(file, 'utf8').replaceAll('\r\n','\n') : '';
  if (!source && !current.includes(marker)) return false;
  row.owners = source?.owners ?? [];
  row.code = 'workspace';
  const block = text => Object.assign(row, { stop: true, state: text });
  if (source?.conflict) return block(L('Different implementations', 'Разные реализации'));
  if (row.skill || place.global.has(name) || place.target.rivals.has(name) || place.insideLibrary)
    return block(L('Name already reserved', 'Имя уже занято'));
  const client = path.join(at, 'agents/openai.yaml');
  const body = current.slice(0, current.lastIndexOf('\n' + marker));
  if (stat(place.main)?.isSymbolicLink() || stat(path.dirname(place.main))?.isSymbolicLink() ||
      (stat(at) && (!stat(at).isDirectory() || !current.endsWith('\n' + marker + digest(body) + ' -->\n'))) ||
      stat(path.dirname(client))?.isSymbolicLink() ||
      (stat(client) && (!stat(client).isFile() || fs.readFileSync(client,'utf8').replaceAll('\r\n','\n') !== policy)))
    return block(L('Local files protected', 'Сохранены локальные файлы'));
  const shared = dir => real(dir) === real(place.main) && real(place.main);
  const aliases = links.filter(l => l.use && !shared(l.dir));
  if (aliases.some(l => stat(l.dir)?.isSymbolicLink() || stat(path.dirname(l.dir))?.isSymbolicLink()))
    return block(L('Client folder is a link', 'Папка клиента является ссылкой'));
  if (aliases.some(l => stat(l.at) && (!stat(l.at).isSymbolicLink() || !real(at) || real(l.at) !== real(at))))
    return block(L('Client path occupied', 'Путь клиента занят'));
  const next = source && render(name, source);
  const changed = current !== next || Boolean(source?.manual) !== Boolean(stat(client)) ||
    aliases.some(l => !stat(l.at));
  row.state = changed ? L('Workspace entry needs sync', 'Обновить указатель') : L('Linked skill', 'Через проект');
  if (changed) {
    row.todo = next ? 'install' : 'remove';
    row.write = () => {
      for (const l of aliases) if (!next && stat(l.at)) fs.unlinkSync(l.at);
      for (const [target, text] of [[file, next], [client, source?.manual && policy]]) {
        if (text) {
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, text);
        } else if (stat(target)) fs.unlinkSync(target);
      }
      for (const dir of [path.dirname(client), at])
        if (stat(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
      for (const l of aliases) if (next && !stat(l.at)) link(at, l.at);
    };
  }
  return true;
}

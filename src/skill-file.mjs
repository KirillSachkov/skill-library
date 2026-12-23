// What SKILL.md itself says: the name, the description and how the skill is called.
import fs from 'node:fs';
import path from 'node:path';
import { hash, real } from './files.mjs';
import { msg } from './texts.mjs';

const front = text => text.replaceAll('\r\n', '\n').match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
const unquoted = value => value.trim().replace(/^(["'])(.*)\1$/, '$2');
const describe = head => {
  const value = head.match(/^description:[ \t]*(.*(?:\n[ \t]+.*)*)/m)?.[1] ?? '';
  return unquoted(value.replace(/^[>|][+-]?\s*/, '').replace(/\s+/g, ' '));
};
const nameIn = head => {
  const line = head.match(/^name:[ \t]*(.*)$/m)?.[1];
  return line && unquoted(line.replace(/\s+#.*$/, ''));
};
export const read = dir => fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
export const declaredName = dir => nameIn(front(read(dir)));
export const description = dir => describe(front(read(dir)));

// Requirements of agentskills.io; a strict client silently skips a skill that breaks them.
export function flaws(dir, folder) {
  const head = front(read(dir));
  const name = nameIn(head);
  const description = describe(head);
  const found = [];
  if (!name) found.push(msg.noName());
  else if (name !== folder) found.push(msg.otherName(name, folder));
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(folder) || folder.length > 64) found.push(msg.badName());
  if (!description) found.push(msg.noDescription());
  else if (description.length > 1024) found.push(msg.longDescription(description.length));
  return found.join('; ');
}

export function details(dir) {
  const text = read(dir);
  const head = front(text);
  const openai = path.join(dir, 'agents', 'openai.yaml');
  const codex = fs.existsSync(openai) ? fs.readFileSync(openai, 'utf8') : '';
  return {
    description: describe(head),
    text,
    hash: hash(real(dir)),
    // The agent does not choose such a skill itself, it waits for its name.
    manual: {
      claude: /^disable-model-invocation:\s*true/m.test(head),
      codex: /allow_implicit_invocation:\s*false/.test(codex),
    },
  };
}

// "By name only" is written in two places: Claude Code and others read SKILL.md, Codex reads agents/openai.yaml.
export function setManual(dir, on) {
  const file = path.join(dir, 'SKILL.md');
  const text = fs.readFileSync(file, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const without = text.replace(/^disable-model-invocation:.*\r?\n/m, '');
  const next = on ? without.replace(/^(---\r?\n[\s\S]*?\r?\n)(---)/, `$1disable-model-invocation: true${eol}$2`) : without;
  if (next !== text) fs.writeFileSync(file, next);

  const openai = path.join(dir, 'agents', 'openai.yaml');
  const yaml = fs.existsSync(openai) ? fs.readFileSync(openai, 'utf8') : '';
  let rest = yaml.replace(/^[ \t]+allow_implicit_invocation:.*\r?\n?/m, '');
  if (on) {
    rest = /^policy:[ \t]*\r?$/m.test(rest)
      ? rest.replace(/^policy:[ \t]*\r?\n?/m, 'policy:\n  allow_implicit_invocation: false\n')
      : `${rest && !rest.endsWith('\n') ? rest + '\n' : rest}policy:\n  allow_implicit_invocation: false\n`;
  } else rest = rest.replace(/^policy:[ \t]*\r?\n(?![ \t])/m, '').replace(/^policy:[ \t]*\r?\n?$/m, '');
  if (rest === yaml) return;
  if (rest.trim()) {
    fs.mkdirSync(path.dirname(openai), { recursive: true });
    fs.writeFileSync(openai, rest);
  } else {
    fs.rmSync(openai, { force: true });
    if (!fs.readdirSync(path.dirname(openai)).length) fs.rmdirSync(path.dirname(openai));
  }
}

export function rename(dir, name) {
  const file = path.join(dir, 'SKILL.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^name:[ \t]*.*?(\r?)$/m, `name: ${name}$1`));
}

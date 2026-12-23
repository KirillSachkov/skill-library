// Что написано в самом SKILL.md: имя, описание и способ вызова.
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

// Требования agentskills.io, без которых строгие клиенты пропускают скилл молча.
export function flaws(dir, folder) {
  const head = front(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'));
  const line = head.match(/^name:[ \t]*(.*)$/m)?.[1];
  const name = line && unquoted(line.replace(/\s+#.*$/, ''));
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
  const text = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
  const head = front(text);
  const openai = path.join(dir, 'agents', 'openai.yaml');
  const codex = fs.existsSync(openai) ? fs.readFileSync(openai, 'utf8') : '';
  return {
    description: describe(head),
    text,
    hash: hash(real(dir)),
    // Скилл с ручным вызовом агент сам не выбирает.
    manual: {
      claude: /^disable-model-invocation:\s*true/m.test(head),
      codex: /allow_implicit_invocation:\s*false/.test(codex),
    },
  };
}

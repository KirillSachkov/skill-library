#!/usr/bin/env node
// Skill Library. Needs only Node.js 20+ and Git. Commands: skl help
//
// The program changes only skill folders, the library and its own records on this computer.
// It removes only what it installed and leaves manual edits alone.
//
//   src/cli.mjs         names of the commands
//   src/commands/       one file per group of commands
//   src/config.mjs      three records: skills.json, skills.lock.json, device.json
//   src/packs.mjs       which skills a project needs
//   src/inspect.mjs     compares that with the folders
//   src/plan.mjs        the plan and carrying it out
//   src/journal.mjs     how a decision is written and undone
//   src/panel/          the server of the panel, its pages are in panel/
import { stop } from '../src/errors.mjs';

try {
  const { main } = await import('../src/cli.mjs');
  await main(process.argv.slice(2));
} catch (e) {
  stop(e);
}

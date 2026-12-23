# Skill library

English · [Русский](README.ru.md)

Manage the agent skills on your computer from one place. Connect them globally, build packs for several projects, and leave local procedures in the project that needs them.

The set holds one skill, `skill-library`. It helps an agent manage the library from any project. The registry is empty. You choose the skills, packs and sources yourself. No separate server or account is needed.

## How to install

Open your agent in the folder with your shared rules or in the project where you want to keep the library. If you have no such folder yet, the agent will help you choose one. Send it this message.

```text
Read https://github.com/KirillSachkov/skill-library/blob/main/INSTALL.md
and install the skill manager. Show me where the files will live
and how agents will find the library from other projects. Wait for my answer.
```

Git and Node.js 20+ are required.

## Which agents are supported

A skill is stored in the open [Agent Skills](https://agentskills.io) format and lives in the shared `.agents/skills` folder.

- **Codex, Claude Code, OpenCode, DeepSeek Harness and Gemini CLI.** The `agents` command asks the client itself which skills it sees. No model is called.
- **Cursor, GitHub Copilot, Goose, Kiro CLI, Pi, Qwen Code and Windsurf.** According to their documentation, they read the same folder. The command checks that the files are in place.
- **Other clients with their own skills folder.** Name it in `skills.json`, and the library will place links there.

The [automated tests](https://github.com/KirillSachkov/skill-library/actions/workflows/portable.yml) run on macOS, Windows and Linux. They check file operations and imitate a client command. The clients you have installed are checked by the `agents` command.

## Manual installation

Copy `skills/` to a permanent place that has no such folder yet. In `skills/skills.json`, keep your own clients in `agents`. The language of messages comes from the system; to fix it, add the line `"lang": "en"`. From the parent folder, look at the plan and, if you agree, run the second command.

```sh
node skills/skills.mjs add global own/skill-library
node skills/skills.mjs add global own/skill-library --apply
node skills/skills.mjs status --check
node skills/skills.mjs agents global
```

Open a new chat. To install only in the library root, replace `global` with `.` in both `add` commands and in the `agents` check. To check the set itself before installing, run `node --test tests/portable.test.mjs` from the root of the downloaded repository.

## How to use it

- “Show which skills are already installed globally and in this project.”
- “Add the skill from this link to the current project only.”
- “Make my skill available in every project.”
- “Build a pack from these skills and connect it to two projects.”
- “Check what the authors changed. Show me the difference before updating.”

The agent shows a plan and waits for approval. The list of installations and the versions stay with you. On another computer you can restore them from your own Git repository.

[Installing and moving](INSTALL.md) · [Commands and rules](skills/README.md) · [MIT license](LICENSE)

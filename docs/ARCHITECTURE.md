# Architecture

## What it does

AI Team lets one person run several AI models as a team on their own computer. OpenCode 2 runs the models. This repo adds the roles, the safety rules, a setup script and a page to use it all.

## Main parts

| Path | Job |
| --- | --- |
| `AI Team.command` | Starts OpenCode, hands `index.html` to the browser once, then exits |
| `index.html` | The whole page: styles, screens (Work, Docs, Team) and logic, with no libraries |
| `agents/*.md` | One file per role: its instructions and what it may do. `lead.md` holds the way of working |
| `opencode.jsonc` | Shared safety rules: which commands run, and which ask first |
| `bin/gemini-research`, `bin/gemini-review` | Research and review with Gemini, through Google's `agy` program |
| `bin/gemini-work` | Coder or helper work with Gemini, when the user chose that. Google's sandbox limits it: no internet, no Git changes, and the helper only reads |
| `bin/project-map` | Updates the map of a project's code with graphify, and answers short questions from it |
| `setup.sh` | Installs, links or copies everything, and checks it with `--check` |

## How data moves

1. The launcher reads OpenCode's key and puts it into the page in memory. It serves the page once, from a secret link on `127.0.0.1`.
2. The page talks only to OpenCode on this computer (`http://127.0.0.1:49374/api`). It asks for new state after live events, and every few seconds as a safety net.
3. A task is an OpenCode session with the role `lead`. Other roles are child sessions. Gemini is not in OpenCode, so the lead runs it as a command.
4. The Docs screen runs `project-map` in the project folder, then reads the Markdown files and `graph.json` through OpenCode. The page draws the tree and the graph itself.

## Where settings are

- `~/.config/opencode/opencode.json` and `agents/` are links to this repo when setup ran with `--global`. A change to the page or to `bin/` works at once. A change to a role or a rule works after `opencode reload`, which `setup.sh` also does.
- `~/.config/opencode/opencode.jsonc` has the models and efforts of this computer. The Team screen writes it.
- `~/.config/ai-team.conf` has the Gemini choices: a model for `researcher`, `reviewer`, `coder`, `coder-backup` and `helper`. `other` means the model in OpenCode, `off` means skip.

## Decisions and why

- **The page is served once, not opened as a file.** OpenCode refuses pages opened from disk, and the key must never be saved in a file.
- **No outside code in the page.** It holds the key, so it may load nothing from the internet. That is why it does not show graphify's own HTML pages.
- **Gemini cannot be the lead.** Google allows other programs to give its `agy` tool a job, but not to use it as a plain model behind their own agent. That needs the AI Ultra plan or an API key. So the Team screen shows Google's models for the lead, but greyed out.
- **The lead commits Gemini's code.** Google's sandbox keeps `.git` closed, and that is a good limit to keep.
- **The code map is not in Git.** `project-map` can make it again in seconds, so it adds `graphify-out/` to `.git/info/exclude`. If a project already has its own map in Git, the team uses a private copy in `.git/ai-team-map`.
- **The team is locked while a task runs.** A change of settings reloads OpenCode, which cancels questions that wait for an answer.

## Rules that must not be broken

- No keys, passwords or personal details in this repo.
- Text from models, files and the web goes on the page as plain text, never as HTML.
- `run()` in the page runs fixed commands only. Never put other text into them.
- Keep the last line of the permissions in `opencode.jsonc` last. It makes commands with secrets files ask first.

## Check a change

Run `./setup.sh --check`, then open the page and do a small task in a test folder. There are no automatic tests.

# Architecture

## What it does

Vela lets one person run several AI models as a team on their own computer. OpenCode 2 runs the models. This repo adds the roles, the safety rules, a setup script and a page to use it all.

## Main parts

| Path | Job |
| --- | --- |
| `Vela.command` | Starts OpenCode, hands `index.html` with `vela.js` and the pictures inside to the browser once, then exits |
| `Vela.cmd` | Runs `Vela.command` in Git Bash, for a double-click on Windows |
| `index.html` | The page: styles, screens (Work, Docs, Team, Guide) and the setup guide |
| `vela.js` | All logic of the page, with no libraries |
| `images/` | The logo: `vela.png` whole (README, start screen), `head.png` for the header, `tab.png` for the browser tab, `icon.png` for Finder. `logo.png` is the original |
| `test/team.mjs` | Checks the logic in `vela.js` that needs no page: what each role does, how far a task is, loading long tasks, which task writes code. Also that each role is kept from `.env` files |
| `test/scripts.sh` | Checks that the launcher hands over a complete page, and that `gemini-review` keeps secrets files closed |
| `.github/workflows/test.yml` | Runs both on GitHub after each push, on Linux, macOS and Windows |
| `agents/*.md` | One file per role: its instructions and what it may do. `lead.md` holds the way of working |
| `ponytail.md` | The main skill. `opencode.jsonc` gives it to every role as an instruction, and the Gemini commands add it to their own text |
| `superpowers.md` | The second skill: how each role works, with one part per role. It reaches the roles and Gemini in the same way. `gemini-research` runs in an empty folder, so its two rules are in the command itself |
| `commands/*.md` | The `/ponytail…` commands. OpenCode lists them with its own |
| `opencode.jsonc` | Shared safety rules: which commands run, and which ask first |
| `bin/gemini-research`, `bin/gemini-review` | Research and review with Gemini, through Google's `agy` program |
| `bin/gemini-work` | Coder or helper work with Gemini, when the user chose that. Google's sandbox limits it: no internet, no Git changes, and the helper only reads |
| `bin/pick-folder` | Opens the folder window of the Mac, of Windows or of Linux (`zenity` or `kdialog`) and prints the chosen path |
| `bin/key-limits` | Asks OpenRouter how many free requests and how much money is left for the saved key. Prints only numbers |
| `bin/project-map` | Updates the map of a project's code with graphify, and answers short questions from it |
| `setup.sh` | Installs, links or copies everything, and checks it with `--check` |

## How data moves

1. The launcher reads OpenCode's key and puts it into the page in memory, with the path of this folder. It serves the page once, from a secret link on `127.0.0.1`.
2. The page talks only to OpenCode on this computer (`http://127.0.0.1:49374/api`). It asks for new state after live events, and every few seconds as a safety net.
3. A task is an OpenCode session with the role `lead`. Other roles are child sessions. Gemini is not in OpenCode, so the lead runs it as a command.
   Teammates work in the background: OpenCode says the lead is finished while the coder still works. So the page always looks at the lead and its child sessions together.
   `load()` gets the messages of all of them. `history()` reads a long task page by page, and later only what is new. `talk()` does not ask again for a teammate that is finished. `teamNow()` turns them into a state for each role, the progress line and the plan, and `draw()` shows that. `route()` draws the progress line, on a task and on the New task screen.
   Gemini's work is found in the lead's own commands (`outside()`).
4. The `/` menu gets its commands and skills from OpenCode each time it opens. What the terminal does by itself, such as `/undo` or `/rename`, is written again in the page (`ACTIONS`) with OpenCode's API.
5. API keys go from the Team screen to OpenCode, which saves them (`/integration/{id}/connect/key`). The page then asks the cheapest model for one word, and removes the key again when the service refuses it.
6. Limits come from three places: the plans' own programs, `bin/key-limits` for OpenRouter, and the error that OpenCode saves in a task when a model has reached its limit (`provider.free-limit` and similar, with the waiting time). Other services do not tell their limits, so the page links to theirs.
7. **Run** starts the project as an OpenCode shell without a time limit (`POST /shell`), marked with `metadata.aiTeam`. So the page finds it again after a reload. It ends with **Stop it**, or when OpenCode stops. A start command that the person typed is in `~/.config/ai-team.runs.json`, by folder.
8. The Git buttons run `git` in the project folder, through `run()`. The state comes from one command (`LOOK`) and from OpenCode's list of changed files. The page reads it again after each button, when you come back to the window, and about every 10 seconds while a task runs. GitHub itself is only reached through Git, with the sign-in of this computer.
9. The Docs screen runs `project-map` in the project folder, then reads the Markdown files and `graph.json` through OpenCode. The page draws the tree and the graph itself.
10. The header has two rows of tabs: the open folders, and the tasks of the folder you look at. `openFolder()` goes to a folder and to the task you left there. `addFolder()` runs `bin/pick-folder`, which opens the folder window of the computer. When there is none, the page shows its own list (`browse()`). `loadTabs()` also asks for the questions and permissions of the other open folders, so their tabs can turn yellow. Which folders are open is in `~/.config/vela.folders.json`.
    `findWork()` asks OpenCode for all sessions that run, in any folder. `background()` gives each of their folders a tab, and a folder you did not look at yet opens with the task that runs there. At the start of the page a task that runs comes before the folder of last time.
    Each open task is a tab too. `loadTabs()` asks OpenCode for the folder's tasks, open questions and permissions (`/session`, `/session/active`, `/form`, `/permission/request`). `kin()` finds the task that a teammate's session belongs to, and `drawTabs()` shows the tabs and the Earlier list. Which tabs are open is kept in memory for each folder, so a reload shows only the tasks that work or need the person.

## Where settings are

- `~/.config/opencode/opencode.json`, `ponytail.md`, `superpowers.md`, `agents/` and `commands/*.md` are links to this repo when setup ran with `--global`. A change to the page or to `bin/` works at once. A change to a role, a rule or a command works after `opencode reload`. `setup.sh` and `/reload` on the page do that too.
- `~/.config/opencode/opencode.jsonc` has the models and efforts of this computer. The Team screen writes it.
- Vela was called AI Team before. The names of its hidden files (`ai-team.conf`, `ai-team.runs.json`, `.git/ai-team-map`) and the mark `metadata.aiTeam` stay as they were, so a computer that is already set up keeps its choices.
- `~/.config/ai-team.conf` has the Gemini choices: a model for `researcher`, `reviewer`, `coder`, `coder-backup` and `helper`. `other` means the model in OpenCode, `off` means skip.

## Decisions and why

- **The page is served once, not opened as a file.** OpenCode refuses pages opened from disk, and the key must never be saved in a file.
- **The setup guide is inside `index.html`.** Someone who sets up a new computer can open the file before anything is installed, and it still shows. When a step in `setup.sh` changes, change the guide too (`<template id="guide">`), and `docs/SETUP-AGENT.md`, which AI agents follow.
- **No outside code in the page.** It holds the key, so it may load nothing from the internet. That is why it does not show graphify's own HTML pages.
- **Gemini cannot be the lead.** Google allows other programs to give its `agy` tool a job, but not to use it as a plain model behind their own agent. That needs the AI Ultra plan or an API key. So the Team screen shows Google's models for the lead, but greyed out.
- **The lead commits Gemini's code.** Google's sandbox keeps `.git` closed, and that is a good limit to keep.
- **Ponytail is a text file, not its plugin.** The plugin of version 4.10.0 is written for OpenCode 1 and does not run in OpenCode 2. The text comes from ponytail's own `AGENTS.md` (MIT, see `LICENSE-ponytail`), with one part added: it never removes the questions, the approval, the architecture page or the review.
- **Superpowers is one short text, not the original skills.** Those are 4 to 20 KB each, too much for free models and the lead's limit. They also save their own plans, use worktrees and tell teammates to ask the user, which Vela does not allow. When the rules disagree, the role comes first, then ponytail, then superpowers.
- **`/undo` on the page does more than in the terminal.** The terminal takes back only the lead's own file changes, but here teammates write the code. The page takes back each teammate's work too, newest first, and `/redo` goes the other way round.
- **A model is "Free" only when its own service says so.** OpenCode's list gives a price of 0 also to models that a paid plan covers, or that pass the work on to paid models, such as OpenRouter's Auto Router.
- **The look is a line map, like that of a metro.** Each role is a line with its own colour, and a task is a route with stops. All colours, sizes and corners are variables at the top of the styles, for light and dark. Yellow always means "your turn" and red always means an error, and a word says the same, so nobody has to rely on colour.
- **One task at a time writes code in a folder.** All tasks share its files and its branch, so the commits of one could land on the branch of another. `alone()` holds your answer to a plan, or a message to a task that has one, while `writesCode()` is true for another task. Questions and research go on. The page cannot hold tasks in the terminal, so `agents/lead.md` also checks the branch before each step. A Git worktree for each task would allow two at once, but is much more to build and to understand.
- **Pictures go to OpenCode inside the message**, as `data:` addresses, so nothing is written to the project. Only the lead gets them, and `agents/lead.md` tells it to describe them to the others. `checkPics()` asks OpenCode's list of models if the lead's model can see pictures.
- **Notes about changed lines are one normal message to the lead.** They wait in the page (`state.notes`) below the files and not inside them, because a file is drawn again each time the team changes it.
- **Changes belong to the branch of the task.** `branchOf()` finds it in the lead's own command. When the folder is on another branch, the page says so and does not show the files of another task.
- **The messages "The team needs your answer", "A task is finished" and "A task stopped because of an error" come from the computer, not from the browser.** The address of the page is new at each start, so the browser would ask for permission each time. The texts are fixed, because names of tasks come from a model and may not go into a command. They cover the tasks of all open folders. A task counts as ended after 3 quiet seconds (`ended()`), because it also rests for a moment between a teammate and the lead.
- **The code is in `vela.js`, not in `index.html`.** The code map cannot read code inside HTML, so the team had to read the whole page to find something.
- **The logo has thicker lines in its small sizes.** The original lines are too thin to see in a header or a browser tab. The gold of the logo is the only yellow that does not mean "your turn".
- **The Docs screen shows the words of a README, not its pictures.** `readable()` takes out HTML tags and turns badges and note boxes into text, because the page may load nothing from the internet.
- **The folder window is the one of the computer.** A web page cannot learn the path of a folder that you choose in the browser's own window, so a script opens the window and prints the path. On Windows it belongs to an invisible window that is always on top, because it would open behind the browser otherwise. Leaving the screen closes it.
- **Tasks are tabs.** A task that works or needs the person always has a tab, and only finished ones can be closed. Closing a tab deletes nothing: the task goes to Earlier. For a task that is not open, the tab cannot see Gemini's work, so it says that the lead works.
- **The progress line shows only what happened.** It comes from the messages, not from what the lead says about itself. So a review that did not run is never shown as done. Before there is a plan it shows only the parts so far, because the task can still be research only.
- **The plan is found by its heading.** `agents/lead.md` asks for `## Plan`. Without it, the page takes the text of the question that asks for approval.
- **You cannot write to a teammate.** The lead hands out the work and needs to know everything that was agreed.
- **No invented limits.** OpenCode does not publish the limits of its free models and does not tell how much is left. The page shows the use, and the time when a reached limit ends.
- **An OpenAI key is not the ChatGPT plan.** Both have the name `openai` in OpenCode. The page and `setup.sh` look at the kind of connection, and the page does not allow both, so the team never spends money by mistake.
- **The code map is not in Git.** `project-map` can make it again in seconds, so it adds `graphify-out/` to `.git/info/exclude`. If a project already has its own map in Git, the team uses a private copy in `.git/ai-team-map`.
- **The page asks Git, not GitHub's API.** So it needs no GitHub sign-in or token of its own, and it works with every Git project. What only GitHub can do, such as a pull request, opens on GitHub.
- **A commit takes exactly the files with a tick.** The command names each one, so a file that appears later, or that was already added, stays out. Files that often hold passwords (`SECRET`) start without a tick.
- **The Git buttons never leave a half merge.** When both sides changed the same lines, the page takes the merge back and says so. It has no button that throws away changes, because that cannot be undone.
- **No other branch while the team works.** Switching, merging, pulling and undoing wait until no task runs in the folder. A commit is possible while the lead waits for an answer, because its first question is often about changes that are not committed.
- **`--dangerously-skip-permissions` answers in the page, not in the rules.** `Vela.command` passes it on with the key, and `load()` replies `once` to each request of the open task. So nothing is saved, `opencode.jsonc` stays the same, and tasks in the terminal still ask.
- **The team is locked while a task runs.** A change of settings reloads OpenCode, which cancels questions that wait for an answer.
- **Windows uses Git Bash, not scripts of its own.** OpenCode runs its commands there too. OpenCode answers with `C:\a\b` but also takes `C:/a/b`, so `slashes()` in `vela.js` turns every path around when it arrives, and the rest of the page knows only `/`. Git Bash copies where `setup.sh` links, so there setup must run again after an update.

## Rules that must not be broken

- No keys, passwords or personal details in this repo.
- Text from models, files and the web goes on the page as plain text, never as HTML.
- The page never reads saved keys. Only `bin/key-limits` does, and it sends the key to OpenRouter alone.
- `run()` in the page runs fixed commands. The only other text in them is what the person typed or chose, and names of files and branches, and it always goes through `word()`, which makes it one harmless word. The start command of a project is the exception: it is a command, so the page shows it before it runs.
- An address from a program's output becomes a link only when it is on this computer.
- Keep the lines about secrets files at the end of the permissions in `opencode.jsonc`. The last rule that fits wins, and they make commands with these files ask first.
- `gemini-review` and `gemini-work` use the same list of secrets files. Change it in both.

## Check a change

Run `node test/team.mjs`, `test/scripts.sh` and `./setup.sh --check`, then open the page and do a small task in a test folder. The part of `vela.js` that `test/team.mjs` checks is cut out by the headings of the sections "words" and "small Markdown reader", so keep those.

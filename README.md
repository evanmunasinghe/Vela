# Vela

Vela is a small team of AI models that works in the folder you choose. The lead asks you questions, shows a plan, and waits for your yes. Then the coder writes the code and Gemini reviews it. You can also ask for research only: Gemini searches the web and you get an answer with its sources.

| Role | Job | Model at the start |
| --- | --- | --- |
| Lead | Questions, plan, handing out work | Claude, on your plan |
| Researcher | Finds facts on the web, cannot see your files | Gemini Neon, on your Google plan |
| Coder | Writes and fixes code | A free model. ChatGPT is a good choice once connected |
| Reviewer | Checks the code, cannot change files | Gemini Neon, on your Google plan |
| Helper | Finds files, writes documentation | A free model |

If a teammate is not available, a backup steps in. You choose all of them on the Team page. There you can also connect other services with an API key, and see your limits where a service tells them.

The name comes from Velusumana, one of the ten great warriors of King Dutugemunu and a master horseman.

## Set up

**Easy: let an AI agent do it.** Give this text to an agent that can run commands on your computer, such as Claude Code:

> Download https://github.com/evanmunasinghe/Vela.git to `~/vela` with git clone. Then read `docs/SETUP-AGENT.md` in that folder and follow it step by step. Ask me before you install anything, and never ask me for a password, a key or a token.

**Or do it yourself**, with the lines below. `index.html` shows the same steps with more help. You can open it in your browser before anything is installed, and later you find it on the page under **Guide**.

**For every project on this computer:**

```bash
git clone https://github.com/evanmunasinghe/Vela.git vela
./vela/setup.sh
```

**For one project only**, run this inside the project:

```bash
git clone https://github.com/evanmunasinghe/Vela.git .opencode
.opencode/setup.sh
```

Setup asks before it installs anything, moves old settings with the same name to a backup folder, and helps you sign in. You can run it again at any time. It works on a Mac. Linux should work too but has not been tested yet. On Windows, use WSL.

## Use

1. Double-click **Vela.command**. It starts OpenCode and opens the page. In a project's `.opencode` folder, Finder hides it, so let setup put a shortcut on your Desktop.
2. Choose a folder and write what you want.
3. Answer the yellow cards. Deleting, installing, downloading and pushing ask you first.

Finished code is on its own Git branch. The team never merges or pushes unless you ask. The buttons for that are at the top of each task, next to its name.

### While the team works

- **The tabs** at the top are your tasks in this folder, and each one says who works. A yellow tab waits for you. When a task is finished, **✕** closes its tab, and you find the task again under **Earlier**. The name of the folder, on the left, opens another folder.
- **The line** below the name of the task shows how far the task is: Questions, Plan, Code, Review, Report. It comes from what the team really did, so a part can also say "skipped". The part that waits for you is yellow.
- **The team** is the row below it, with one part for each role: what it does now, its model, the tokens it used, and when it worked. Click a role to read what the lead asked for, every step and the answer. Gemini works outside OpenCode, so there you see only the question and the answer.
- **Plan** keeps the latest plan next to the conversation, with your answer. **Changes** shows the files.
- **+ New task** starts another task. The others keep working in their tabs. Only one task at a time writes code in a folder, because all of them share its files: you can plan a second one, but its plan waits for your yes until the first is finished.
- **When the team needs you** and you look at something else, your computer shows a short message.

### Without the permission cards

```bash
./Vela.command --dangerously-skip-permissions
```

The page then allows every request of the open task by itself: deleting, installing, downloading, pushing, folders outside the project, and commands that use files with passwords. Use it only where nothing can be lost, such as a container or a test copy. The lead's own questions and its plan still wait for you, and what a role may never do stays forbidden. It counts until you close the page. The top of the page shows **Runs without asking** while it is on.

## Run it, and Git

- **Run** starts your project on this computer. The page finds the command, for example `npm run dev`, and shows it next to the button. Click the command to choose another one or type your own. When the project tells its address, you get a button that opens it. If it stops with an error, one click puts the error into the text box for the team.
- **Branch:** the menu shows the branch you are on. Choose another one to switch, or make a new one.
- **Commit** shows every changed file. Tick what you want to keep, say what you changed, and commit. Files that may hold passwords start without a tick.
- **Publish, Push or Pull:** the button next to it shows the one that is needed now.
- **More:** merge a branch into the main one, make a pull request, undo the last commit, see the last commits, or connect a project to GitHub.

GitHub works with the sign-in that this computer already has, for example from GitHub Desktop or VS Code. You cannot switch or merge while the team works in the folder. You can commit when the lead waits for your answer.

## Commands: type /

Type `/` in the text box, or click the **/** button, to see what the terminal offers. Type more letters to search, and press Enter to choose.

- **Commands for the team**, such as `/review`, `/goal` and the ponytail ones.
- **This page:** for example `/undo`, `/redo`, `/btw` for a quick side question, `/compact` to save tokens, `/rename` and `/export`. `/undo` takes back your last message and the file changes after it, also those of the teammates. Commits stay, so you can see the difference in Git.
- **Skills** on this computer, such as `/graphify`. You can write your question behind the name.

Left out are the ones that only make sense in a terminal, such as `/exit`, `/themes` and `/editor`.

## The main skill: ponytail

[Ponytail](https://github.com/DietrichGebert/ponytail) makes the team choose the simplest way that works: less code, fewer files, no extra packages. It is always on, for every role and for Gemini. The questions, the plan, the architecture page and the review stay.

- `/ponytail lite`, `/ponytail ultra` or `/ponytail off` changes how strict it is, for this task.
- `/ponytail-review` looks for needless code in the changes, `/ponytail-audit` in the whole project.

## Project docs

The team keeps two things for every project, so it does not have to read all the code each time:

- **Architecture page** (`docs/ARCHITECTURE.md`): what the project does, where things are, and why. The team writes it with the first task and corrects it when a task changes something it describes. It is saved in Git with your code.
- **Code map** (`graphify-out/`): every file and function, and what uses what. [graphify](https://pypi.org/project/graphifyy/) makes it from the code itself, without an AI model, so it costs no tokens. Git ignores it.

Click **Docs** on the page to read the documents and to look at the code as a tree or a graph. The map is updated each time you open it. The team saves the most tokens in bigger projects; in small ones the difference is small.

The project must use Git. If it does not, the lead asks to set that up with your first task.

## The Team page

- **Accounts:** sign in to Claude, ChatGPT and Google, and see how much of each plan is left. ChatGPT does not share this number, so you see the tokens the team used instead.
- **Who does what:** choose the model and the effort for each job. More effort gives better answers, but is slower and uses more of your plan. Research and review can also be turned off. Every list shows every model. What you cannot choose for a job is grey, with the reason: Google's models cannot lead on Google AI Pro, because Google allows that only with its AI Ultra plan.

Your choices are saved on this computer, not in this repo. The page is locked while a task runs.

## When something does not work

Run `./setup.sh --check`. It shows what is missing and the command that fixes it.

- **The page says it needs a key:** close it and double-click Vela again. The key is never saved, so a reload clears it.
- **A model is "not available":** choose another one on the Team page.
- **Update the team:** run `git pull` in this folder, then `setup.sh`.

## Good to know

- When Gemini codes, its commands run in Google's sandbox: no internet, no deleting, no commits. The lead checks the changes and commits them. As helper, Gemini only reads.
- Research questions go to Google and to websites. The lead is told never to put secrets or private code in them.
- This repo has no passwords or sign-ins. Each computer signs in by itself.
- OpenCode saves an API key on that computer only. Paid services bill you for what the team uses, so set a spending limit on their website.
- Free models may keep what you send them. For private work, add this to the project's own `opencode.json`. It switches the free models off there, so choose other models for the coder and the helper:

  ```json
  { "policies": [{ "action": "provider.use", "resource": "opencode", "effect": "deny" }] }
  ```

- Commands that name a file with passwords or keys (`.env`, `.pem`, `.key`, SSH keys) ask you first. A command that searches a whole folder, such as `grep -r`, does not name the file, so it does not ask. Keep real secrets out of the project folder where you can.
- Tests and scripts of the project (`npm run`, `npm test`, `node`) run without asking, and a script can do anything you can. To approve each one, remove those lines from `opencode.jsonc`.
- Only open projects you trust. A project can bring its own OpenCode rules.

## Files

`index.html` is the page and `vela.js` its code, `Vela.command` opens it, `test/` checks parts of both, `agents/` describes each role, `ponytail.md` and `commands/` hold the main skill, `opencode.jsonc` holds the safety rules, and `bin/` has the commands for Gemini's work, reviews and research and for the code map. How it all works together is in `docs/ARCHITECTURE.md`.

## Licence

Vela is free to use, change and share under the [MIT licence](LICENSE). The ponytail skill is by DietrichGebert, also under MIT, see [LICENSE-ponytail](LICENSE-ponytail).

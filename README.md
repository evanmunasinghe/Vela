<p align="center"><img src="images/vela.png" alt="Vela" width="240"></p>

[![Tests](https://github.com/evanmunasinghe/Vela/actions/workflows/test.yml/badge.svg)](https://github.com/evanmunasinghe/Vela/actions/workflows/test.yml)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-macOS_%7C_Windows-lightgrey.svg)](#linux-and-windows)
[![Runs on](https://img.shields.io/badge/Runs_on-OpenCode_2-d4aa37.svg)](https://opencode.ai)

Vela is a small team of AI models that works in the folder you choose. The lead asks you questions, shows a plan, and waits for your yes. Then the coder writes the code and Gemini reviews it. You can also ask for research only: Gemini searches the web and you get an answer with its sources.

Vela is free and open source software, under the terms of the [MIT licence](LICENSE).

The name comes from Velusumana, one of the ten great warriors of King Dutugemunu and a master horseman.

> [!IMPORTANT]
> This README is a short introduction for new users. The page has a **Guide** with more help for each step, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how everything works together, and why.

# Table of contents

- [How it works](#how-it-works)
  - [Roles](#roles)
  - [Configurations](#configurations)
  - [Runtime](#runtime)
- [Downloading and installing](#downloading-and-installing)
  - [What you need](#what-you-need)
  - [With an AI agent](#with-an-ai-agent)
  - [For every project](#for-every-project)
  - [For one project](#for-one-project)
  - [Linux and Windows](#linux-and-windows)
  - [Upgrades](#upgrades)
- [Getting started with Vela](#getting-started-with-vela)
  - [Your first task](#your-first-task)
  - [While the team works](#while-the-team-works)
  - [Run it, and Git](#run-it-and-git)
  - [Commands: type /](#commands-type-)
  - [The Team page](#the-team-page)
  - [Project docs](#project-docs)
  - [The main skill: ponytail](#the-main-skill-ponytail)
  - [The second skill: superpowers](#the-second-skill-superpowers)
  - [Without the permission cards](#without-the-permission-cards)
- [Security and privacy](#security-and-privacy)
- [When something does not work](#when-something-does-not-work)
- [Working on Vela](#working-on-vela)
  - [Files](#files)
  - [Testing a change](#testing-a-change)
- [Asking questions and reporting issues](#asking-questions-and-reporting-issues)
- [Contributing code](#contributing-code)
- [Additional help and resources](#additional-help-and-resources)
- [Changelog](#changelog)
- [License](#license)

# How it works

Vela runs on your own computer. [OpenCode 2](https://opencode.ai) runs the models. Vela adds the roles, the safety rules, a setup script, and a page in your browser to use it all.

## Roles

Each member of the team has one job, and may do only what that job needs.

| Role | Job | Model at the start |
| --- | --- | --- |
| Lead | Questions, plan, handing out work | Claude, on your plan |
| Researcher | Finds facts on the web, cannot see your files | Gemini Neon, on your Google plan |
| Coder | Writes and fixes code | A free model. ChatGPT is a good choice once connected |
| Reviewer | Checks the code, cannot change files | Gemini Neon, on your Google plan |
| Helper | Finds files, writes documentation | A free model |

If a teammate is not available, a backup steps in.

> [!TIP]
> You choose the model of each role on [the Team page](#the-team-page). There you can also connect other services with an API key, and see your limits where a service tells them.

## Configurations

Vela is set up with text files. The ones in this repo are the same for everyone. Your own choices stay on your computer.

| File | What it sets |
| --- | --- |
| `agents/*.md` | What each role does, and what it may do |
| `opencode.jsonc` | The safety rules: which commands run, and which ask you first |
| `ponytail.md` | [The main skill](#the-main-skill-ponytail), for every role |
| `superpowers.md` | [The second skill](#the-second-skill-superpowers), with a part for each role |
| `~/.config/opencode/opencode.jsonc` | Your models and their effort. The Team page writes it |
| `~/.config/ai-team.conf` | Your choices for Gemini. The Team page writes it |

> [!NOTE]
> A change to a role, a rule or a command works after `opencode reload`. A change to the page works the next time you open it.

## Runtime

- **The launcher**, `Vela.command`, starts OpenCode, hands the page to your browser once, and ends.
- **OpenCode** keeps running in the background and does the work.
- **The page** talks only to OpenCode on this computer. It loads nothing from the internet.

A task belongs to the lead. The coder, the reviewer and the others work in the background, and the page shows what each of them does.

# Downloading and installing

## What you need

- A Mac, or [Windows](#linux-and-windows), with [Git](https://git-scm.com) and [Python 3](https://python.org)
- A Claude plan for the lead
- A Google plan for Gemini, and a ChatGPT plan for the coder, if you want them

Setup offers to install the rest: OpenCode 2, Claude Code, Google's Antigravity, and [graphify](https://pypi.org/project/graphifyy/) for the map of your code.

## With an AI agent

This is the easy way. Give this text to an agent that can run commands on your computer, such as Claude Code:

> Download https://github.com/evanmunasinghe/Vela.git to `~/vela` with git clone. Then read `docs/SETUP-AGENT.md` in that folder and follow it step by step. Ask me before you install anything, and never ask me for a password, a key or a token.

## For every project

Use this to have the team in every project on this computer:

```bash
git clone https://github.com/evanmunasinghe/Vela.git vela
./vela/setup.sh
```

## For one project

Run this inside the project:

```bash
git clone https://github.com/evanmunasinghe/Vela.git .opencode
.opencode/setup.sh
```

Finder hides the `.opencode` folder, so let setup put a shortcut on your Desktop.

> [!TIP]
> `index.html` shows the same steps with more help. You can open it in your browser before anything is installed, and later you find it on the page under **Guide**.

Setup asks before it installs anything, moves old settings with the same name to a backup folder, and helps you sign in. You can run it again at any time.

## Linux and Windows

Linux should work too but has not been tested yet.

On Windows, install [Git for Windows](https://git-scm.com) and [Python 3](https://python.org), and run the commands on this page in **Git Bash**. Then double-click **Vela.cmd** instead of `Vela.command`. Git Bash copies files instead of linking them, so run `./setup.sh` again after each `git pull`.

## Upgrades

Run this in the folder of Vela:

```bash
git pull
./setup.sh
```

# Getting started with Vela

## Your first task

1. Double-click **Vela.command**. It starts OpenCode and opens the page.
2. Choose a folder and write what you want.
3. Answer the yellow cards. Deleting, installing, downloading and pushing ask you first.

Finished code is on its own Git branch. The team never merges or pushes unless you ask. The buttons for that are at the top of each task, next to its name.

> [!NOTE]
> The project must use Git. If it does not, the lead asks to set that up with your first task.

## While the team works

- **Folders** are the first row of tabs. **+** opens another one with the folder window of your computer, and you can also click a recent folder. Each folder has its own tasks, and you come back to the task and the unsent text you left there. A yellow folder waits for you, also when you look at another one. **✕** closes only the tab and deletes nothing. Vela opens the same folders next time.
- **Tasks in the background** show by themselves. When a task runs in a folder that is not open, for example from the terminal, its folder gets a tab. When you start Vela while a task runs, it opens that task.
- **Tasks** are the tabs below, and each one says who works. A yellow tab waits for you. When a task is finished, **✕** closes its tab, and you find the task again under **Earlier**.
- **The line** below the name of the task shows how far the task is: Questions, Plan, Code, Review, Report. It comes from what the team really did, so a part can also say "skipped". The part that waits for you is yellow.
- **The team** is the row below it, with one part for each role: what it does now, its model, the tokens it used, and when it worked. Click a role to read what the lead asked for, every step and the answer. Gemini works outside OpenCode, so there you see only the question and the answer.
- **Plan** keeps the latest plan next to the conversation, with your answer. **Changes** shows the files. Click a changed line to write a note about it, and send all your notes to the lead together.
- **Pictures:** paste a screenshot into the text box, drop it on the page, or use the picture button. The lead sees it if its model can see pictures; if not, the page tells you before it sends anything. Teammates get the lead's description.
- **+ New task** starts another task. The others keep working in their tabs. Only one task at a time writes code in a folder, because all of them share its files: you can plan a second one, but its plan waits for your yes until the first is finished.
- **When the team needs you, or a task finishes or fails,** and you look at something else, your computer shows a short message.
- **Enter** sends what you wrote, and Shift + Enter makes a new line.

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

## The Team page

- **Accounts:** sign in to Claude, ChatGPT and Google, and see how much of each plan is left. ChatGPT does not share this number, so you see the tokens the team used instead.
- **Who does what:** choose the model and the effort for each job. More effort gives better answers, but is slower and uses more of your plan. Research and review can also be turned off. Every list shows every model. What you cannot choose for a job is grey, with the reason: Google's models cannot lead on Google AI Pro, because Google allows that only with its AI Ultra plan.

Your choices are saved on this computer, not in this repo. The page is locked while a task runs.

## Project docs

The team keeps two things for every project, so it does not have to read all the code each time:

- **Architecture page** (`docs/ARCHITECTURE.md`): what the project does, where things are, and why. The team writes it with the first task and corrects it when a task changes something it describes. It is saved in Git with your code.
- **Code map** (`graphify-out/`): every file and function, and what uses what. [graphify](https://pypi.org/project/graphifyy/) makes it from the code itself, without an AI model, so it costs no tokens. Git ignores it.

Click **Docs** on the page to read the documents and to look at the code as a tree or a graph. The map is updated each time you open it. The team saves the most tokens in bigger projects; in small ones the difference is small.

## The main skill: ponytail

[Ponytail](https://github.com/DietrichGebert/ponytail) makes the team choose the simplest way that works: less code, fewer files, no extra packages. It is always on, for every role and for Gemini. The questions, the plan, the architecture page and the review stay.

- `/ponytail lite`, `/ponytail ultra` or `/ponytail off` changes how strict it is, for this task.
- `/ponytail-review` looks for needless code in the changes, `/ponytail-audit` in the whole project.

## The second skill: superpowers

Ponytail says how much to build. [Superpowers](https://github.com/obra/superpowers) says how to work. Vela uses a short version of it, with a part for each role:

- **Everyone** shows proof before saying that something is done.
- **Lead** looks before asking, shows the real choices, and writes steps that can be tested.
- **Coder** writes a failing test first, and finds the cause of a bug before fixing it.
- **Reviewer** compares the changes with what was asked, and marks how serious each finding is.
- **Researcher** opens the source behind each claim. **Helper** checks every path and line number.

It is always on, also for Gemini. When the two disagree, ponytail wins, so tests stay small.

## Without the permission cards

```bash
./Vela.command --dangerously-skip-permissions
```

The page then allows every request of the open task by itself: deleting, installing, downloading, pushing, folders outside the project, and commands that use files with passwords. The lead's own questions and its plan still wait for you, and what a role may never do stays forbidden. It counts until you close the page. The top of the page shows **Runs without asking** while it is on.

> [!WARNING]
> Use this only where nothing can be lost, such as a container or a test copy.

# Security and privacy

- This repo has no passwords or sign-ins. Each computer signs in by itself.
- When Gemini codes, its commands run in Google's sandbox: no internet, no deleting, no commits. The lead checks the changes and commits them. As helper, Gemini only reads.
- Research questions go to Google and to websites. The lead is told never to put secrets or private code in them.
- Commands that name a file with passwords or keys (`.env`, `.pem`, `.key`, SSH keys) ask you first. A command that searches a whole folder, such as `grep -r`, does not name the file, so it does not ask. Keep real secrets out of the project folder where you can.
- Tests and scripts of the project (`npm run`, `npm test`, `node`) run without asking, and a script can do anything you can. To approve each one, remove those lines from `opencode.jsonc`.
- OpenCode saves an API key on that computer only. Paid services bill you for what the team uses, so set a spending limit on their website.

> [!WARNING]
> Only open projects you trust. A project can bring its own OpenCode rules.

Free models may keep what you send them. For private work, add this to the project's own `opencode.json`. It switches the free models off there, so choose other models for the coder and the helper:

```json
{ "policies": [{ "action": "provider.use", "resource": "opencode", "effect": "deny" }] }
```

# When something does not work

This shows what is missing and the command that fixes it:

```bash
./setup.sh --check
```

- **The page says it needs a key:** close it and double-click Vela again. The key is never saved, so a reload clears it.
- **A model is "not available":** choose another one on the Team page.
- **An old task goes on by itself:** OpenCode continues a task that was cut off, for example when the computer was turned off. Open the task and press **Stop** if you do not want that.

# Working on Vela

There is nothing to build. Clone the repo, change a file, and open Vela again.

## Files

| Path | What it is |
| --- | --- |
| `Vela.command` | Starts OpenCode and opens the page |
| `Vela.cmd` | Runs `Vela.command` with a double-click on Windows |
| `index.html`, `vela.js` | The page and its code, with no libraries |
| `images/` | The logo, in the sizes that are needed |
| `agents/` | One file for each role |
| `commands/`, `ponytail.md` | The main skill |
| `superpowers.md` | The second skill |
| `opencode.jsonc` | The safety rules |
| `bin/` | The commands for Gemini's work, reviews and research, and for the code map |
| `setup.sh` | Installs and checks everything |
| `test/` | The checks |

## Testing a change

```bash
node test/team.mjs
test/scripts.sh
./setup.sh --check
```

The first two also run on GitHub after each push. Then open the page and do a small task in a test folder.

# Asking questions and reporting issues

Open an [issue](https://github.com/evanmunasinghe/Vela/issues). Say what you did, what you expected and what happened, and add what `./setup.sh --check` shows.

> [!WARNING]
> Issues are public. Never put a password, a key or private code in one.

# Contributing code

1. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first, above all the part "Rules that must not be broken".
2. Make a branch, keep the change small, and run the tests.
3. Correct the architecture page if your change makes a line of it untrue.
4. Open a [pull request](https://github.com/evanmunasinghe/Vela/pulls) that says what changed and why.

# Additional help and resources

- **Guide** on the page: setup and use, step by step
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how Vela works, and the reasons behind it
- [docs/SETUP-AGENT.md](docs/SETUP-AGENT.md): the setup steps for an AI agent
- [OpenCode](https://opencode.ai), [ponytail](https://github.com/DietrichGebert/ponytail), [superpowers](https://github.com/obra/superpowers) and [graphify](https://pypi.org/project/graphifyy/): the projects that Vela builds on

# Changelog

See the [list of commits](https://github.com/evanmunasinghe/Vela/commits/main).

# License

Vela is free to use, change and share under the [MIT licence](LICENSE). The ponytail skill is by DietrichGebert, also under MIT, see [LICENSE-ponytail](LICENSE-ponytail). The superpowers skill is adapted from the one by Jesse Vincent, also under MIT, see [LICENSE-superpowers](LICENSE-superpowers).

# Setup instructions for an AI agent

You are setting up Vela on someone's computer. Do the steps in order. Use short, simple words, and say what you do and why.

## Rules

- Never ask for a password, a key or a token, and never show one. The person signs in by themselves, in their own browser.
- Ask before you install something, and before anything with `sudo`.
- Do not change files in this repo, and do not delete or overwrite the person's own files. `setup.sh` moves old settings with the same name to a backup folder by itself.
- If a step fails, show the error and say what it means. Do not work around it without a yes.

## Steps

Run all commands in the folder of this repo.

1. Read `README.md` and `setup.sh`, so you know what they do.
2. Check that `git`, `python3` and `curl` work. If not:
   - Mac: run `xcode-select --install`. It opens a window. Ask the person to click Install, and wait until they say it is finished.
   - Linux: install them with the package manager.
   - Windows: install Git for Windows and Python 3 from python.org. Run every command here in Git Bash.
3. Find out which of these are missing: `opencode` (version 2), `claude`, `agy`, `uv`, `graphify`. They can also be in `~/.opencode/bin` and `~/.local/bin`. Tell the person what each one is for, that `setup.sh` gets it from its official address, and that it puts a shortcut on the Desktop of a Mac. Ask for a yes.
4. Run `./setup.sh --yes`. It installs what is missing and sets up the team for every project. It downloads about 600 MB. With slow internet that takes 15 minutes or more, so run it in the background and look at its output from time to time. If it was cut off, run it again: it goes on with what is still missing. If the person does not want one of the programs, do not use `--yes`. Ask them to run `./setup.sh` in their own terminal instead, and to answer its questions.
5. Open the page: `open "Vela.command"` on a Mac, `./Vela.command` on Linux and in Git Bash on Windows. Ask the person to click **Team** and to sign in to the plans they have. If they have an API key, they paste it at the end of that page, never in the chat with you. Wait until they say it is done.
6. Run `./setup.sh --yes` again. If the person signed in to Claude, this gives Claude its jobs. Then run `./setup.sh --check`, which changes nothing.
7. Tell the person in a few lines:
   - what works, and what is missing. A plan they do not have is not a problem. Without Claude, they choose a free model for the lead on the Team page.
   - how to open the page next time: double-click `Vela.command` in this folder, or `Vela.cmd` on Windows.
   - that this folder must stay where it is. If they move it, they run `./setup.sh` again.

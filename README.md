# AI Team

A small team of AI models that works in the folder you choose. The lead asks you questions, shows a plan, and waits for your yes. Then the coder writes the code and Gemini reviews it.

| Role | Job | Model at the start |
| --- | --- | --- |
| Lead | Questions, plan, handing out work | Claude, on your plan |
| Coder | Writes and fixes code | A free model, or ChatGPT once connected |
| Reviewer | Checks the code, cannot change files | Gemini, on your Google plan |
| Helper | Finds files, writes documentation | A free model |

If the coder or the reviewer is not available, a Claude backup steps in.

## Set up

**For every project on this computer:**

```bash
git clone <this repo> ai-team
./ai-team/setup.sh
```

**For one project only**, run this inside the project:

```bash
git clone <this repo> .opencode
.opencode/setup.sh
```

Setup asks before it installs anything, moves old settings with the same name to a backup folder, and helps you sign in. You can run it again at any time. It works on a Mac. Linux should work too but has not been tested yet. On Windows, use WSL.

## Use

1. Double-click **AI Team.command**. It starts OpenCode and opens the page. In a project's `.opencode` folder, Finder hides it, so let setup put a shortcut on your Desktop.
2. Choose a folder and write what you want.
3. Answer the yellow cards. Deleting, installing, downloading and pushing ask you first.

Finished code is on its own Git branch. The team never merges or pushes unless you ask.

To change models, click **Team** on the page. The choice is saved on this computer, not in this repo.

## When something does not work

Run `./setup.sh --check`. It shows what is missing and the command that fixes it.

- **The page says it needs a key:** close it and double-click AI Team again. The key is never saved, so a reload clears it.
- **A model is "not available":** choose another one under Team.
- **Update the team:** run `git pull` in this folder, then `setup.sh`.

## Good to know

- This repo has no passwords or sign-ins. Each computer signs in by itself.
- Free models may keep what you send them. For private work, add this to the project's own `opencode.json`. It switches the free models off there, so choose other models for the coder and the helper:

  ```json
  { "policies": [{ "action": "provider.use", "resource": "opencode", "effect": "deny" }] }
  ```

- Tests and scripts of the project (`npm run`, `npm test`, `node`) run without asking, and a script can do anything you can. To approve each one, remove those lines from `opencode.jsonc`.
- Only open projects you trust. A project can bring its own OpenCode rules.

## Files

`index.html` is the page, `AI Team.command` opens it, `agents/` describes each role, `opencode.jsonc` holds the safety rules, and `bin/gemini-review` runs the review.

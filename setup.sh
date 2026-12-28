#!/bin/bash
# Sets up Vela. Safe to run again at any time. It asks before it installs anything.
#
#   .opencode/setup.sh     the team for one project (this folder is <project>/.opencode)
#   ./setup.sh --global    the team for every project on this computer
#   ./setup.sh --check     changes nothing, only shows what works
#   ./setup.sh --yes       installs what is missing without asking. Sign in later, on the Team page
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd -P) || exit 1
export PATH="$HOME/.opencode/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export MSYS2_ARG_CONV_EXCL=/api   # Git Bash on Windows would turn /api/... into a file path
# On Windows "python3" can be an empty stand-in from the Microsoft Store, and Python ends its lines with a carriage return.
python3 -c '' 2>/dev/null || ! python -c 'import sys; sys.exit(sys.version_info < (3,))' 2>/dev/null || python3() { python -X utf8 "$@" | tr -d '\r'; }
conf="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
backup="$conf/backup-$(date +%Y%m%d-%H%M%S)"
check='' global='' all='' auto=''
for a in "$@"; do case $a in
  --check) check=1 ;; --global) global=1 ;; --yes) all=1 ;;
  *) sed -n '2,8s/^# \{0,1\}//p' "$0"; exit 2 ;;
esac; done
[ "$(basename "$here")" = .opencode ] || global=1
if [ -n "$global" ]; then place=$HOME; else place=$(dirname "$here"); fi

has() { command -v "$1" >/dev/null 2>&1; }
yes() { local a=; [ -z "$auto" ] || return 0; read -rp "$1 [y/N] " a || echo; [[ $a == [yY]* ]]; }
title() { printf '\n%s\n' "$1"; }
oc2() { opencode --version 2>/dev/null | grep -qE '(^|[ v])2\.'; }
claude_in() { has claude && claude auth status 2>/dev/null | grep -q '"loggedIn": *true'; }
# An OpenAI API key is also a connection, but it is not the ChatGPT plan: each use costs money.
chatgpt_in() { opencode api GET /api/integration 2>/dev/null | python3 -I -c '
import json, sys
sys.exit(not any(c.get("method") == "oauth" for i in json.load(sys.stdin)["data"] if i["id"] == "openai" for c in i["connections"]))' 2>/dev/null; }
gemini_in() { has agy && agy login --status >/dev/null 2>&1; }
accounts() { opencode auth list 2>/dev/null; }
models() { opencode models 2>/dev/null | grep -oE '^[a-z0-9-]+/[^[:space:]]+'; }
idle() { opencode api GET /api/session/active 2>/dev/null | grep -q '"data":{}'; }
# Prints "role model" for each member of the team, with "-" when no model is chosen.
# OpenCode needs a moment after a change or for a new folder, so this waits for the lead.
team() { local t; for _ in 1 2 3 4 5 6 7 8 9 10; do t=$(ask_team); grep -q '^lead ' <<<"$t" && break; sleep 1; done; echo "$t"; }
ask_team() {
  opencode api GET "/api/agent?location%5Bdirectory%5D=$(python3 -I -c 'import sys, urllib.parse as u; print(u.quote(sys.argv[1]))' "$place")" 2>/dev/null | python3 -I -c '
import json, sys
for a in json.load(sys.stdin)["data"]:
    # Saved models alone make empty members without instructions, so "system" must be there.
    if a.get("system") and a["id"] in ("lead", "coder", "coder-backup", "reviewer-backup", "researcher-backup", "helper"):
        m = a.get("model"); print(a["id"], m["providerID"] + "/" + m["id"] if m else "-")' 2>/dev/null
}

# ---------------------------------------------------------------- check
report() {
  local bad=0 list t
  ok() { printf '  ok       %s\n' "$1"; }
  no() { printf '  missing  %s\n           %s\n' "$1" "$2"; }
  title "What works on this computer"
  has git && ok "Git" || { no "Git" "Install it from https://git-scm.com"; bad=1; }
  python3 -c '' 2>/dev/null && ok "Python 3" || { no "Python 3" "Install it from https://python.org"; bad=1; }
  if oc2; then ok "OpenCode"; else no "OpenCode 2" "Run setup.sh without --check"; return 1; fi
  opencode service start >/dev/null 2>&1 || { no "OpenCode service" "Run: opencode service start"; return 1; }
  t=$(team)
  if grep -q '^lead ' <<<"$t"; then ok "The team is loaded for $place"; else no "The team is not loaded for $place" "Run setup.sh without --check"; bad=1; fi
  claude_in && ok "Claude is signed in" || no "Claude" "Run: claude auth login"
  chatgpt_in && ok "ChatGPT is connected" || no "ChatGPT" "Run: opencode auth login openai --method chatgpt-token-sharing"
  gemini_in && ok "Gemini is signed in" || no "Gemini" "Run: agy login"
  [ -x "$HOME/.local/bin/gemini-review" ] && [ -x "$HOME/.local/bin/gemini-research" ] && [ -x "$HOME/.local/bin/gemini-work" ] && ok "Gemini commands" || no "Gemini commands" "Run setup.sh without --check"
  has graphify && [ -x "$HOME/.local/bin/project-map" ] && ok "Project docs and code map" || no "Project docs and code map" "Run setup.sh without --check"
  title "Who uses which model"
  list=$(models)
  while read -r who m; do
    [ -n "$who" ] || continue
    if [ "$m" = - ]; then m="not chosen yet, so OpenCode picks one"; elif ! grep -qxF "$m" <<<"$list"; then m="$m (not available right now)"; [ "$who" != lead ] || bad=1; fi
    printf '  %-18s %s\n' "$who" "$m"
  done <<<"$t"
  # These jobs go to Gemini first, and the model above is then the backup.
  sed -n 's/^\([a-z-]*\)=\(.*\)$/\1 \2/p' "$HOME/.config/ai-team.conf" 2>/dev/null | while read -r who m; do
    case $m in other) ;; off) printf '  %-18s %s\n' "$who" "turned off" ;; *) printf '  %-18s %s\n' "$who" "$m, through Google" ;; esac
  done
  return $bad
}
if [ -n "$check" ]; then report; exit; fi

# ---------------------------------------------------------------- programs
# With --yes, only the programs and the shortcut get a yes. Sign-ins need a person, so they are skipped.
[ -z "$all" ] || exec </dev/null
auto=$all
offer() { # name, reason, address
  printf '\n%s is not installed. %s\nIt comes from %s\n' "$1" "$2" "$3"
  yes "Install it now?" && curl -fsSL "$3" | bash
}
for t in git python3 curl; do $t --version >/dev/null 2>&1 || { echo "Please install $t first, then run setup.sh again."; exit 1; }; done
title "Programs"
if ! oc2; then
  ! has opencode || echo "OpenCode 1 is installed. The team needs OpenCode 2, which replaces it."
  offer "OpenCode 2" "It runs the team." https://opencode.ai/v2/install
  oc2 || { echo "The team cannot run without OpenCode 2."; exit 1; }
fi
has claude || offer "Claude Code" "It lets the team use your Claude plan." https://claude.ai/install.sh
has agy || offer "Antigravity" "It lets Gemini work for the team on your Google plan." https://antigravity.google/cli/install.sh
if ! has graphify; then
  has uv || offer "uv" "It installs graphify, which makes the map of your code." https://astral.sh/uv/install.sh
  # The version is fixed, because the page and the team depend on how it answers.
  ! has uv || { yes "Install graphify now? It makes the map of your code, so the team reads less and uses fewer tokens." && uv tool install graphifyy==0.9.129; }
fi
echo "Done."
auto=

# ---------------------------------------------------------------- settings
title "Settings"
put() { # link $2 to $1, and keep anything that was there
  [ "$(readlink "$2" 2>/dev/null)" != "$1" ] || return 0
  # Git Bash on Windows copies instead of linking, so an equal copy is fine there.
  [ -z "${MSYSTEM:-}" ] || ! cmp -s "$1" "$2" || return 0
  if [ -e "$2" ] || [ -L "$2" ]; then mkdir -p "$backup" && mv "$2" "$backup/" || return 1; echo "Your old $(basename "$2") is now in $backup"; fi
  ln -s "$1" "$2"
}
mkdir -p "$conf" "$HOME/.local/bin"
if [ -n "$global" ]; then
  mkdir -p "$conf/agents" "$conf/commands"
  # opencode.json links to the shared rules. opencode.jsonc is yours: it holds the models of this computer.
  if [ -f "$conf/opencode.json" ] && [ ! -L "$conf/opencode.json" ] && [ ! -e "$conf/opencode.jsonc" ]; then mv "$conf/opencode.json" "$conf/opencode.jsonc"; fi
  put "$here/opencode.jsonc" "$conf/opencode.json"
  for f in "$here"/agents/*.md; do put "$f" "$conf/agents/$(basename "$f")"; done
  for f in "$here"/commands/*.md; do put "$f" "$conf/commands/$(basename "$f")"; done
  for f in ponytail.md superpowers.md; do put "$here/$f" "$conf/$f"; done
  for f in gemini-review gemini-research gemini-work project-map; do put "$here/bin/$f" "$HOME/.local/bin/$f"; done
  echo "The team is ready for every project on this computer."
else
  # A project folder can be deleted, so the shared commands are copies, not links.
  for f in gemini-review gemini-research gemini-work project-map; do
    [ -L "$HOME/.local/bin/$f" ] && [ -e "$HOME/.local/bin/$f" ] || { rm -f "$HOME/.local/bin/$f"; cp "$here/bin/$f" "$HOME/.local/bin/$f"; }
  done
  if ex=$(cd "$place" && git rev-parse --git-path info/exclude 2>/dev/null); then
    line="/$(cd "$place" && git rev-parse --show-prefix).opencode/"
    (cd "$place" && mkdir -p "$(dirname "$ex")" && { grep -qxF "$line" "$ex" 2>/dev/null || echo "$line" >> "$ex"; })
    echo "The project's own Git ignores .opencode, so the team files stay out of your commits."
  fi
  echo "The team is ready for $place."
fi
# Models are saved here, never in the repo.
[ -e "$conf/opencode.jsonc" ] || printf '{\n  // Settings for this computer only. The Team screen saves its models here.\n  "$schema": "https://opencode.ai/config.json"\n}\n' > "$conf/opencode.jsonc"

# ---------------------------------------------------------------- accounts
title "Accounts"
why=$(opencode service start 2>&1) || { echo "OpenCode did not start:"; grep -m2 '^Error' <<<"$why"; exit 1; }
if has claude; then
  claude_in || { yes "Sign in to Claude now? Your browser opens." && claude auth login; }
  ! claude_in || accounts | grep -qi claude || opencode auth login claude-agent
fi
chatgpt_in || { yes "Connect ChatGPT now? Your browser opens. Finish there within a few minutes." && opencode auth login openai --method chatgpt-token-sharing; }
! has agy || gemini_in || { yes "Sign in to Google for Gemini now? Your browser opens." && agy login; }

# ---------------------------------------------------------------- models
if idle; then
  opencode reload >/dev/null 2>&1; sleep 2
  list=$(models)
  # Claude's models can take half a minute to appear.
  if accounts | grep -qi claude; then for _ in 1 2 3 4 5 6 7 8; do grep -q '^claude-agent/' <<<"$list" && break; sleep 5; list=$(models); done; fi
  first() { local m; for m in "$@"; do grep -qxF "$m" <<<"$list" && { echo "$m"; return; }; done; grep -m1 -E '^opencode/.*free$' <<<"$list"; }
  use() { [ -z "$2" ] || opencode api PATCH /api/experimental/config -d "{\"agents\":{\"$1\":{\"model\":\"$2\"}}}" >/dev/null || echo "The model for $1 was not saved."; }
  now=$(team)
  while read -r who m; do
    [ "$m" = - ] || continue
    case $who in
      coder) use "$who" "$(first opencode/deepseek-v4.1-flash-free)" ;;
      helper) use "$who" "$(first opencode/nemotron-3.5-lightning-free)" ;;
      # Left open until Claude is connected, so a later run can still fill it in.
      ?*) ! grep -qxF claude-agent/sonnet <<<"$list" || use "$who" claude-agent/sonnet ;;
    esac </dev/null
  done <<<"$now"
  gpt=$(! chatgpt_in || grep '^openai/' <<<"$list")
  if [ -n "$gpt" ] && ! grep -q '^coder openai/' <<<"$now"; then
    echo; echo "Which ChatGPT model should write the code? Press Enter with no number to keep the current one."
    n=0; while read -r m; do n=$((n + 1)); printf '  %2d  %s\n' "$n" "$m"; done <<<"$gpt"
    read -rp "Number: " n || n=
    [[ $n =~ ^[0-9]+$ ]] && [ "$n" -gt 0 ] && use coder "$(sed -n "${n}p" <<<"$gpt")"
  fi
  sleep 2
else
  echo "A task is running, so the new settings start after you run: opencode reload"
fi

report; result=$?
title "To start"
echo "  Double-click \"$([ -n "${MSYSTEM:-}" ] && echo Vela.cmd || echo Vela.command)\" in $here"
auto=$all
# Vela was called AI Team before, so its old shortcut points to nothing now.
old="$HOME/Desktop/AI Team.command"
if [ -L "$old" ] && [ ! -e "$old" ]; then rm "$old"; fi
# Shows the logo on the launcher in Finder. Nothing depends on it, so a failure is not a problem.
[ "$(uname)" != Darwin ] || osascript -l JavaScript -e 'ObjC.import("AppKit"); function run(a) { $.NSWorkspace.sharedWorkspace.setIconForFileOptions($.NSImage.alloc.initWithContentsOfFile(a[0]), a[1], 0) }' "$here/images/icon.png" "$here/Vela.command" >/dev/null 2>&1
if [ "$(uname)" = Darwin ] && [ ! -e "$HOME/Desktop/Vela.command" ] && yes "Put a shortcut to it on your Desktop?"; then ln -sf "$here/Vela.command" "$HOME/Desktop/Vela.command"; fi
exit $result

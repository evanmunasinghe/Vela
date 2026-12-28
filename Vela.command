#!/bin/bash
# Double-click on a Mac, or run ./Vela.command on Linux. On Windows, double-click Vela.cmd.
# Starts OpenCode if needed, hands the page to your browser once, then exits.
# With --dangerously-skip-permissions the page allows every request of the open task by itself.
set -euo pipefail
case "$*" in ''|--dangerously-skip-permissions) ;; *) echo "Usage: $0 [--dangerously-skip-permissions]" >&2; exit 2;; esac
me=$0; [ ! -L "$me" ] || me=$(readlink "$me")   # works from the Desktop shortcut too
cd "$(dirname "$me")"
export PATH="$HOME/.opencode/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
# On Windows "python3" can be an empty stand-in from the Microsoft Store, and Python ends its lines with a carriage return.
python3 -c '' 2>/dev/null || ! python -c 'import sys; sys.exit(sys.version_info < (3,))' 2>/dev/null || python3() { python -X utf8 "$@" | tr -d '\r'; }
stop() { echo; echo "$1"; echo "To fix the setup, run ./setup.sh in this folder."; read -rp "Press Enter to close. " _ || true; exit 1; }

command -v opencode >/dev/null || stop "OpenCode is not installed."
python3 -c '' 2>/dev/null || stop "Python 3 is not installed."
why=$(opencode service start 2>&1) || stop "OpenCode did not start: $(grep -m2 '^Error' <<<"$why" || true)"

python3 -I - "$@" <<'PY' || stop "The page did not open."
import base64, http.server, json, os, pathlib, re, secrets, sys, time, webbrowser

state = pathlib.Path(os.environ.get("XDG_STATE_HOME") or pathlib.Path.home() / ".local/state") / "opencode/service.json"
info = json.loads(state.read_text())
link = json.dumps({"url": info["url"], "key": info["password"], "here": pathlib.Path.cwd().as_posix(),
    "skip": "--dangerously-skip-permissions" in sys.argv}).replace("<", "\\u003c")
# An editor may put "null" on its own line, so spaces around it are fine.
page, found = re.subn(r'(type="application/json">)\s*null\s*(?=<)', lambda m: m[1] + link, pathlib.Path("index.html").read_text("utf-8"), count=1)
if not found: sys.exit("index.html has no place for the key. Get the file again with: git checkout index.html")
# The page is served once, so its pictures and its code travel inside it.
page = re.sub(r'(?<==")images/[\w-]+\.png(?=")',
    lambda m: "data:image/png;base64," + base64.b64encode(pathlib.Path(m[0]).read_bytes()).decode(), page)
code = pathlib.Path("vela.js").read_text("utf-8").replace("</script", "<\\/script")
page, found = re.subn(r'<script src="vela\.js"></script>', lambda m: "<script>\n" + code + "</script>", page, count=1)
if not found: sys.exit("index.html has no place for vela.js. Get the file again with: git checkout index.html")
page = page.encode()
path, given = "/" + secrets.token_urlsafe(24), []

class Once(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        # The page holds the key, so only the secret one-time link gets it.
        ok = self.path == path and self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"
        self.send_response(200 if ok else 404)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        if ok:
            self.wfile.write(page)
            given.append(time.monotonic())
    def log_message(self, *args): pass

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Once)
server.timeout = 0.5
webbrowser.open(f"http://127.0.0.1:{server.server_port}{path}")
end = time.monotonic() + 40
# Browsers sometimes ask twice, so stay two seconds after the first delivery.
while time.monotonic() < (given[0] + 2 if given else end):
    server.handle_request()
sys.exit(0 if given else 1)
PY

# Close the Terminal window that the double-click opened. nohup lets this outlive the window's own shell.
if [ "${TERM_PROGRAM:-}" = Apple_Terminal ]; then
  nohup sh -c 'sleep 1; osascript -e "tell application \"Terminal\" to close (every window whose name contains \"Vela.command\") saving no"' >/dev/null 2>&1 &
fi

#!/bin/bash
# Checks three scripts. Vela.command must hand over one complete page: with the key, and with vela.js and the pictures inside.
# gemini-review must keep every secrets file from Gemini, also in folders below the top. pick-folder must tell a path from a cancel. Run: test/scripts.sh
# It uses an empty home folder, stand-ins for OpenCode and agy, and curl as the browser. The & lets the launcher go on.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd -P)
home=$(mktemp -d); trap 'rm -rf "$home"' EXIT
real=$(cygpath -m "$home" 2>/dev/null || echo "$home")   # the same folder, as Windows programs write it
mkdir -p "$home/.opencode/bin" "$home/.local/state/opencode"
printf '#!/bin/sh\n' > "$home/.opencode/bin/opencode"; chmod +x "$home/.opencode/bin/opencode"
echo '{"url":"http://127.0.0.1:1","password":"test</script>key"}' > "$home/.local/state/opencode/service.json"
env -u XDG_STATE_HOME -u TERM_PROGRAM HOME="$home" USERPROFILE="$real" BROWSER="curl -s -m 10 -o $real/page.html %s &" "$here/Vela.command" </dev/null
fail() { echo "FAILED: $1" >&2; exit 1; }
grep -qF '"key": "test\u003c/script>key"' "$home/page.html" || fail "the key is not in the page"
! grep -qF 'src="vela.js"' "$home/page.html" || fail "the page still asks for vela.js, which nobody serves"
grep -qF 'async function listen()' "$home/page.html" || fail "the code of vela.js is not in the page"
! grep -qE '="images/' "$home/page.html" || fail "the page still asks for a picture, which nobody serves"
grep -qF 'src="data:image/png;base64,iVBOR' "$home/page.html" || fail "the logo is not in the page"
[ "$(grep -c '</script>' "$home/page.html")" = 2 ] || fail "something in vela.js ends the script too early"
echo "The launcher hands over a complete page."

mkdir -p "$home/.local/bin" "$home/project/apps/web"
printf '#!/bin/sh\n[ "$1" = login ] || { printf "%%s\\n" "$@" > "$HOME/asked"; echo "No problems."; }\n' > "$home/.local/bin/agy"; chmod +x "$home/.local/bin/agy"
cd "$home/project"
git init -q; git config user.name t; git config user.email t@example.invalid
git commit -q --allow-empty -m start; echo x > a.js; git add a.js; git commit -q -m change
touch .env apps/web/.env apps/web/.env.local apps/web/server.pem apps/web/.env.example
mkdir -p "$home/.config/opencode"; cp "$here/ponytail.md" "$here/superpowers.md" "$home/.config/opencode/"
HOME="$home" "$here/bin/gemini-review" HEAD~1 >/dev/null
for skill in "# Ponytail" "# Superpowers"; do grep -q "^$skill" "$home/asked" || fail "gemini-review does not send $skill"; done
for f in .env apps/web/.env apps/web/.env.local apps/web/server.pem; do
  grep -qF "read_file($(git rev-parse --show-toplevel)/$f)" "$home/asked" || fail "gemini-review lets Gemini read $f"
done
! grep -qF ".env.example)" "$home/asked" || fail "gemini-review hides .env.example, which holds no secrets"
node -e 'const a = require("fs").readFileSync(process.argv[1], "utf8"); JSON.parse(a.slice(a.indexOf("{\"perm"), a.indexOf("\n--mode\n")))' "$real/asked" || fail "the settings for agy are not valid JSON"
echo "The review keeps secrets files closed."

# The same stand-in plays the folder window of a Mac, of Windows and of Linux.
for f in osascript powershell.exe zenity; do printf '#!/bin/sh\n[ -z "$BROKEN" ] || exit 5\nprintf %%s "$PICKED"\n' > "$home/.local/bin/$f"; chmod +x "$home/.local/bin/$f"; done
pick() { DISPLAY=:0 PATH="$home/.local/bin:$PATH" bash "$here/bin/pick-folder"; }
[ "$(PICKED="/a/my project" BROKEN= pick)" = "/a/my project" ] || fail "pick-folder changes the path"
[ -z "$(PICKED= BROKEN= pick)" ] || fail "pick-folder prints something when you cancel"
! PICKED= BROKEN=1 pick || fail "pick-folder hides that the window did not open"
echo "The folder window gives its answer to the page."

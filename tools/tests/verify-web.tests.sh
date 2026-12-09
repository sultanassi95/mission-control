#!/usr/bin/env bash
# Tests for the browser harness (framework/kit/verify/web, installed on tools/app/verify/web):
# contrast green on the app's own pairs, red with one pair planted below threshold and
# naming it, green again after restore, the 4.5:1 and 3:1 boundaries, the absent-browser path
# printing one DEGRADED line and exiting 0, and the present path run once in a real browser
# (axe and two snapshots over the real app at 390 light and dark). Axe and the snapshot
# comparison each get a negative control on a scratch page, so neither can pass by looking
# at nothing. See framework/engineering-standard.md, "Optional augmentation", rule 4.
#
# Needs: node with `npm install` run in tools/app (it installs @playwright/test and
# @axe-core/playwright), and a launchable chromium. Without them it prints CANNOT VERIFY and
# exits 2: a check that never found the tool must not pass as one that masked it.
#
# Boundary values (WCAG relative luminance on #FFFFFF, computed 2026-12-07):
#   #00829B 4.5003:1 passes text   #0072F1 4.4900:1 fails text (4.48996, never rounded up)
#   #009DE9 3.0002:1 passes ui     #00AD32 2.9900:1 fails ui   (2.98997)
# The app is started on a scratch port with its state in a scratch folder; nothing is
# written under the repository, and the server and the scratch page server are killed on exit.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"
APP="$ROOT/tools/app"; WEB="$APP/verify/web"; KIT="$ROOT/framework/kit/verify/web"
PASS=0; FAIL=0
W="$(mktemp -d)"; PIDS=()
cleanup() { for p in "${PIDS[@]:-}"; do [ -n "$p" ] && kill "$p" 2>/dev/null; done; rm -rf "$W"; }
trap cleanup EXIT
ok()  { echo "ok   - $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL - $1"; FAIL=$((FAIL+1)); }
has()   { grep -aqE -- "$2" "$1"; }
show()  { grep -aE -- "$2" "$1" | sed 's/^/       | /'; }
# check <name> <want-exit> <out-file> <got-exit> [<regex that must appear> ...]
verdict() { local name="$1" want="$2" out="$3" got="$4"; shift 4; local why=""
  [ "$got" -eq "$want" ] || why="want exit $want, got $got"
  for re in "$@"; do has "$out" "$re" || why="$why; missing /$re/"; done
  if [ -z "$why" ]; then ok "$name"; else bad "$name ($why)"; show "$out" '.'; fi; }

command -v node >/dev/null 2>&1 || { echo "CANNOT VERIFY: node is not on PATH"; exit 2; }
CLI="$(cd "$APP" && node -e "process.stdout.write(require.resolve('@playwright/test/cli'))" 2>/dev/null)"
if [ -z "$CLI" ]; then
  echo "CANNOT VERIFY: @playwright/test is not installed; run npm install in tools/app (node 20: nvm use 20.11.1)"; exit 2; fi
if ! (cd "$WEB" && node --input-type=module -e "import { chromium } from '@playwright/test'; const b = await chromium.launch(); await b.close()" >/dev/null 2>&1); then
  echo "CANNOT VERIFY: no chromium can launch, so the present run cannot happen and an absent run alone proves nothing."
  echo "  Install one with: cd tools/app && npx playwright install chromium"; exit 2; fi

# pw <spec...>: the Playwright runner in the app's harness folder; VERIFY_WEB_* come from the caller's prefix.
pw() { (cd "$WEB" && node "$CLI" test "$@"); }
free_port() { python3 -I -c '
import socket, sys
for p in range(int(sys.argv[1]), int(sys.argv[1]) + 90):
    ok = True
    for q in (p, p + 1):
        s = socket.socket()
        try: s.bind(("127.0.0.1", q))
        except OSError: ok = False
        finally: s.close()
    if ok: print(p); break' "$1"; }
wait_up() { for _ in $(seq 1 50); do curl -s -o /dev/null "http://127.0.0.1:$1/" && return 0; sleep 0.2; done; return 1; }

# ---- the app, on a scratch port, state in the scratch folder -------------------------------
mkdir -p "$W/apphome/state"
printf '{"token":"%s","key":"%s"}' "$(printf 'a%.0s' $(seq 1 40))" "$(printf 'b%.0s' $(seq 1 40))" > "$W/secrets.json"
PORT="$(free_port 4795)"
MCAPP_PORT="$PORT" MCAPP_HOME="$W/apphome" MCAPP_STATE_FILE="$W/apphome/state/app-state.json" MCAPP_SESSION=verify-web \
  node "$APP/server.mjs" < "$W/secrets.json" > "$W/app.out" 2> "$W/app.err" &
PIDS+=("$!")
if wait_up "$PORT"; then ok "the app is up on scratch port $PORT"; else bad "the app did not start (see $W/app.err)"; cat "$W/app.err"; echo "verify-web tests: $PASS passed, $FAIL failed"; exit 1; fi
# Nothing is inherited from the caller: a real baseline folder or config in the environment
# must never be read or overwritten by a test run.
unset VERIFY_WEB_CONFIG VERIFY_WEB_TOKENS VERIFY_WEB_SIZES VERIFY_WEB_THEMES
export VERIFY_WEB_BASE_URL="http://127.0.0.1:$PORT" VERIFY_WEB_OUT="$W/results" VERIFY_WEB_SNAPSHOTS="$W/snaps"

# ---- contrast: green, forced red naming the pair, restored green -----------------------------
pw contrast.spec.mjs > "$W/c1.out" 2>&1; rc=$?
verdict "contrast is green on every pair of the app's DESIGN.md" 0 "$W/c1.out" "$rc" '[0-9]+ passed'
has "$W/c1.out" 'ink on bg \[light\] #1B2A2E on #FFFFFF = 14\.82:1' && ok "ink on bg light reproduces DESIGN.md's 14.82:1" || bad "ink on bg light is not 14.82:1"
has "$W/c1.out" 'ink on bg \[dark\] #E4EDEE on #111819 = 15\.10:1' && ok "ink on bg dark reproduces DESIGN.md's 15.10:1" || bad "ink on bg dark is not 15.10:1"

cp "$APP/tokens.json" "$W/tokens.orig.json"; cp "$APP/tokens.json" "$W/tokens.json"
node -e '
const fs = require("fs"), f = process.argv[1], t = JSON.parse(fs.readFileSync(f, "utf8"));
t["ink-soft"].$extensions["mode.dark"] = t.surface.$extensions["mode.dark"];
fs.writeFileSync(f, JSON.stringify(t, null, 2) + "\n")' "$W/tokens.json"
node -e '
const t = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
process.exit(t["ink-soft"].$extensions["mode.dark"] === t.surface.$extensions["mode.dark"] && t["ink-soft"].$extensions["mode.dark"] === "#182123" ? 0 : 1)' "$W/tokens.json" \
  && ok "the plant applied: ink-soft dark is now surface dark, #182123 (1:1)" || bad "the plant did not apply"
VERIFY_WEB_TOKENS="$W/tokens.json" pw contrast.spec.mjs > "$W/c2.out" 2>&1; rc=$?
verdict "PLANTED BUG: ink-soft dark set to its background fails, and the output names the pair" 1 "$W/c2.out" "$rc" \
  '^ +1\) .*ink-soft on surface \[dark\] text >= 4\.5:1' 'ink-soft #182123 on surface #182123 is 1\.0000:1' '(^|[^0-9])1 failed'
[ "$(grep -ac '✘' "$W/c2.out")" -eq 1 ] && ok "exactly one pair went red (every other pair still green)" || { bad "red count is not 1"; show "$W/c2.out" '✘'; }
show "$W/c2.out" '✘|1 failed|1\) '
cp "$W/tokens.orig.json" "$W/tokens.json"
cmp -s "$W/tokens.json" "$W/tokens.orig.json" && cmp -s "$APP/tokens.json" "$W/tokens.orig.json" \
  && ok "restore: the scratch token file equals the copy taken before the plant, and tools/app/tokens.json was never touched" || bad "restore differs"
VERIFY_WEB_TOKENS="$W/tokens.json" pw contrast.spec.mjs > "$W/c3.out" 2>&1; rc=$?
verdict "contrast is green again after the restore" 0 "$W/c3.out" "$rc" '[0-9]+ passed'

# ---- the boundary, through a scratch config -------------------------------------------------
mk_tokens() { cat > "$W/b-tokens.json" <<'JSON'
{ "bg": { "$type": "color", "$value": "#FFFFFF" },
  "t45": { "$type": "color", "$value": "#00829B" }, "t449": { "$type": "color", "$value": "#0072F1" },
  "t30": { "$type": "color", "$value": "#009DE9" }, "t299": { "$type": "color", "$value": "#00AD32" } }
JSON
}
mk_tokens
cat > "$W/b-config.json" <<JSON
{ "baseURL": "http://127.0.0.1:1", "views": [], "sizes": [], "themes": ["light"], "tokens": "$W/b-tokens.json",
  "pairs": [
    { "name": "at 4.5003", "fg": "t45", "bg": "bg", "class": "text" },
    { "name": "at 4.4900", "fg": "t449", "bg": "bg", "class": "text" },
    { "name": "at 3.0002", "fg": "t30", "bg": "bg", "class": "ui" },
    { "name": "at 2.9900", "fg": "t299", "bg": "bg", "class": "ui" },
    { "name": "3.0002 as large text", "fg": "t30", "bg": "bg", "class": "large" },
    { "name": "3.0002 as body text", "fg": "t30", "bg": "bg", "class": "text" } ] }
JSON
VERIFY_WEB_CONFIG="$W/b-config.json" pw contrast.spec.mjs > "$W/b.out" 2>&1; rc=$?
[ "$rc" -eq 1 ] && ok "the boundary run is red overall (two pairs sit below their class)" || bad "boundary run exit $rc"
has "$W/b.out" '✓.* at 4\.5003 \[light\] text >= 4\.5:1'   && ok "a pair just over 4.5:1 (4.5003) passes as text" || bad "4.5003 did not pass"
has "$W/b.out" '✘.* at 4\.4900 \[light\] text >= 4\.5:1'   && ok "NEGATIVE CONTROL: a pair just under 4.5:1 (4.4900) fails as text, not rounded up" || bad "4.4900 did not fail"
has "$W/b.out" '✓.* at 3\.0002 \[light\] ui >= 3:1'        && ok "a pair just over 3:1 (3.0002) passes as ui" || bad "3.0002 ui did not pass"
has "$W/b.out" '✘.* at 2\.9900 \[light\] ui >= 3:1'        && ok "NEGATIVE CONTROL: a pair just under 3:1 (2.9900) fails as ui" || bad "2.9900 did not fail"
has "$W/b.out" '✓.* 3\.0002 as large text \[light\] large >= 3:1' && ok "the same 3.0002:1 passes as large text" || bad "large text at 3.0002 did not pass"
has "$W/b.out" '✘.* 3\.0002 as body text \[light\] text >= 4\.5:1'  && ok "NEGATIVE CONTROL: the same 3.0002:1 fails as body text (the class sets the threshold)" || bad "class did not set the threshold"
[ "$(grep -ac '✘' "$W/b.out")" -eq 3 ] && ok "the boundary run has exactly three red pairs, the three planted below their class" || bad "boundary red count is not 3"
show "$W/b.out" '✘'

sed -i.bak 's/"light"\]/"dark"]/' "$W/b-config.json"; rm -f "$W/b-config.json.bak"
VERIFY_WEB_CONFIG="$W/b-config.json" pw contrast.spec.mjs > "$W/d.out" 2>&1; rc=$?
verdict "NEGATIVE CONTROL: a dark theme against a token file with no dark values fails by name" 1 "$W/d.out" "$rc" 'the token file carries dark values'
sed -i.bak 's/"fg": "t45"/"fg": "nope"/' "$W/b-config.json"; rm -f "$W/b-config.json.bak"
VERIFY_WEB_CONFIG="$W/b-config.json" pw contrast.spec.mjs > "$W/e.out" 2>&1; rc=$?
verdict "NEGATIVE CONTROL: a pair naming a token the file lacks fails by name, never passes" 1 "$W/e.out" "$rc" 'token "nope" is not in'

for bad_view in '{ "name": "has space", "path": "/" }' '{ "name": "ok", "path": "//evil.example/" }' '{ "name": "ok", "path": "no-slash" }'; do
  printf '{ "baseURL": "http://127.0.0.1:1", "views": [%s], "sizes": [], "themes": ["light"], "tokens": "%s", "pairs": [] }\n' "$bad_view" "$W/b-tokens.json" > "$W/v-config.json"
  VERIFY_WEB_CONFIG="$W/v-config.json" pw contrast.spec.mjs > "$W/v.out" 2>&1; rc=$?
  verdict "NEGATIVE CONTROL: the view $bad_view is refused by the loader" 1 "$W/v.out" "$rc" 'verify-web: (a view.s name|view "ok" path)'
done

# ---- the absent path -----------------------------------------------------------------------
mkdir -p "$W/no-browsers"
PLAYWRIGHT_BROWSERS_PATH="$W/no-browsers" bash "$WEB/run.sh" > "$W/a.out" 2> "$W/a.err"; rc=$?
cat "$W/a.err" >> "$W/a.out"
verdict "ABSENT: no browser prints the one DEGRADED line and exits 0 after the contrast run" 0 "$W/a.out" "$rc" \
  '^DEGRADED: playwright unavailable - axe and snapshots skipped$' 'verify-web: contrast=ok axe=skipped snapshots=skipped' '[0-9]+ passed'
RAN='axe\.spec|snapshot\.spec'
has "$W/a.out" "$RAN" && bad "ABSENT: an axe or snapshot spec ran without a browser" || ok "ABSENT: neither the axe nor the snapshot spec ran"
show "$W/a.out" '^DEGRADED|^verify-web:|install a browser'
PLAYWRIGHT_BROWSERS_PATH="$W/no-browsers" VERIFY_WEB_TOKENS="$W/tokens.json" bash "$WEB/run.sh" > /dev/null 2>&1; rc0=$?
node -e '
const fs = require("fs"), f = process.argv[1], t = JSON.parse(fs.readFileSync(f, "utf8"));
t["ink-soft"].$extensions["mode.dark"] = t.surface.$extensions["mode.dark"];
fs.writeFileSync(f, JSON.stringify(t, null, 2) + "\n")' "$W/tokens.json"
PLAYWRIGHT_BROWSERS_PATH="$W/no-browsers" VERIFY_WEB_TOKENS="$W/tokens.json" bash "$WEB/run.sh" > "$W/a2.out" 2>&1; rc=$?
[ "$rc0" -eq 0 ] && ok "ABSENT: with the restored tokens the degraded run exits 0" || bad "ABSENT restored exit $rc0"
verdict "NEGATIVE CONTROL: a degraded run still fails on a red contrast pair (the missing browser never masks it)" 1 "$W/a2.out" "$rc" \
  '^DEGRADED: playwright unavailable' 'verify-web: contrast=FAIL axe=skipped' 'ink-soft #182123 on surface #182123 is 1\.0000:1'
cp "$W/tokens.orig.json" "$W/tokens.json"
mkdir -p "$W/nomods"; cp "$KIT/run.sh" "$W/nomods/run.sh"
(cd "$W/nomods" && bash run.sh > "$W/n.out" 2>&1); rc=$?
verdict "a folder with no @playwright/test is NOT RUN (exit 2), never a quiet pass" 2 "$W/n.out" "$rc" '^NOT RUN: @playwright/test is not installed'
mkdir -p "$W/noaxe/node_modules/@playwright"; cp "$KIT/run.sh" "$W/noaxe/run.sh"
ln -s "$APP/node_modules/@playwright/test" "$W/noaxe/node_modules/@playwright/test"
(cd "$W/noaxe" && bash run.sh > "$W/na.out" 2>&1); rc=$?
verdict "a folder with the runner but no @axe-core/playwright is NOT RUN (exit 2)" 2 "$W/na.out" "$rc" '^NOT RUN: @axe-core/playwright is not installed'
# A browser that is present but cannot start is a failure, not an absence: put a stub at the
# path Playwright looks for (read from its own "Executable doesn't exist at" error) that exits 1.
mkdir -p "$W/broken-browsers"
exe="$(cd "$WEB" && PLAYWRIGHT_BROWSERS_PATH="$W/broken-browsers" node --input-type=module -e "import { chromium } from '@playwright/test'; await chromium.launch()" 2>&1 | sed -n "s/.*Executable doesn't exist at //p" | head -1)"
if [ -n "$exe" ]; then
  mkdir -p "$(dirname "$exe")"; printf '#!/bin/sh\nexit 1\n' > "$exe"; chmod +x "$exe"
  PLAYWRIGHT_BROWSERS_PATH="$W/broken-browsers" bash "$WEB/run.sh" > "$W/br.out" 2>&1; rc=$?
  verdict "NEGATIVE CONTROL: a browser that is present but fails to launch exits 1 with its error, never the DEGRADED line" 1 "$W/br.out" "$rc" \
    '^FAIL: a browser is present but did not launch' 'verify-web: contrast=ok axe=FAIL snapshots=FAIL'
  has "$W/br.out" '^DEGRADED' && bad "a launch failure was reported as DEGRADED" || ok "NEGATIVE CONTROL: no DEGRADED line for a launch failure"
else
  bad "could not read the executable path from Playwright's absence error, so the launch-failure control cannot run"
fi

# ---- the present path: one run in a real browser over the real app ----------------------------
SNAPS="$W/snaps"
VERIFY_WEB_SIZES=390 bash "$WEB/run.sh" --update-snapshots > "$W/p1.out" 2>&1; rc=$?
verdict "PRESENT: run.sh records the baselines and every gate is ok at 390, light and dark" 0 "$W/p1.out" "$rc" \
  'axe: home at 390px, light' 'axe: home at 390px, dark' '^ +2 passed' 'verify-web: contrast=ok axe=ok snapshots=ok'
has "$W/p1.out" "$RAN" && ok "POSITIVE CONTROL: the axe-or-snapshot regex used by the absent run does match a run that executed them" || bad "the absent run's regex never matches a real run, so its negative proves nothing"
has "$W/p1.out" '^DEGRADED' && bad "PRESENT: a DEGRADED line appeared with a browser present" || ok "PRESENT: no DEGRADED line with a browser present"
for th in light dark; do
  f="$SNAPS/home-390-$th-$(node -e 'process.stdout.write(process.platform)').png"
  [ -s "$f" ] && [ "$(wc -c < "$f")" -gt 2000 ] && ok "PRESENT: baseline written, $(basename "$f") ($(wc -c < "$f") bytes)" || bad "PRESENT: baseline missing or empty: $f"
done
VERIFY_WEB_SIZES=390 bash "$WEB/run.sh" > "$W/p2.out" 2>&1; rc=$?
verdict "PRESENT: a second run compares against the baselines and passes" 0 "$W/p2.out" "$rc" 'snapshot: home at 390px, light' 'snapshots=ok'
has "$W/p2.out" "snapshot doesn't exist" && bad "PRESENT: the compare run wrote new baselines instead of comparing" || ok "PRESENT: the compare run found both baselines"
mkdir -p "$W/cwd"
(cd "$W/cwd" && VERIFY_WEB_SIZES=390 VERIFY_WEB_SNAPSHOTS=relsnaps bash "$WEB/run.sh" --update-snapshots > "$W/rel.out" 2>&1); rc=$?
[ "$rc" -eq 0 ] && [ -s "$W/cwd/relsnaps/home-390-light-$(node -e 'process.stdout.write(process.platform)').png" ] && [ ! -e "$WEB/relsnaps" ] \
  && ok "a relative VERIFY_WEB_SNAPSHOTS lands under the caller's directory, never inside the kit folder" || { bad "relative snapshot dir not resolved against the caller (rc=$rc)"; show "$W/rel.out" '.'; }
[ ! -e "$WEB/test-results" ] && ok "no Playwright output was written under the repository" || bad "test-results appeared in $WEB"

# ---- axe and the snapshot comparison can each fail ---------------------------------------------
# from here the scratch config names its own baseURL; the app's override must not reach it
unset VERIFY_WEB_BASE_URL
mkdir -p "$W/site"
page() { printf '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Scratch</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body%s><main><h1>Scratch page</h1><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"%s></main></body></html>\n' "$2" "$3" > "$W/site/$1.html"; }
page good "" ' alt="a pixel"'; page bad "" ""
SP="$(free_port 4880)"
python3 -I -m http.server "$SP" --bind 127.0.0.1 --directory "$W/site" > "$W/site.out" 2>&1 &
PIDS+=("$!")
wait_up "$SP" && ok "the scratch page server is up on port $SP" || bad "the scratch page server did not start"
site_cfg() { printf '{ "baseURL": "http://127.0.0.1:%s", "views": [{ "name": "%s", "path": "/%s.html" }], "sizes": [390], "themes": ["light"], "tokens": "%s", "pairs": [], "axeKnown": %s }\n' "$SP" "$1" "$1" "$W/b-tokens.json" "$2" > "$W/site-$1.json"; }
site_cfg good '{}'; site_cfg bad '{}'
VERIFY_WEB_CONFIG="$W/site-good.json" pw axe.spec.mjs > "$W/x1.out" 2>&1; rc=$?
verdict "axe passes a page with an accessible image" 0 "$W/x1.out" "$rc" '1 passed'
VERIFY_WEB_CONFIG="$W/site-bad.json" pw axe.spec.mjs > "$W/x2.out" 2>&1; rc=$?
verdict "NEGATIVE CONTROL: axe fails an image with no alt text and names the rule" 1 "$W/x2.out" "$rc" 'image-alt' '(^|[^0-9])1 failed'
site_cfg bad '{ "bad": ["image-alt"] }'
VERIFY_WEB_CONFIG="$W/site-bad.json" pw axe.spec.mjs > "$W/x3.out" 2>&1; rc=$?
verdict "axeKnown tolerates exactly the recorded rule (the same page passes with image-alt recorded)" 0 "$W/x3.out" "$rc" '1 passed'

site_cfg bad '{ "bad": ["color-contrast"] }'
VERIFY_WEB_CONFIG="$W/site-bad.json" pw axe.spec.mjs > "$W/x4.out" 2>&1; rc=$?
verdict "NEGATIVE CONTROL: axeKnown listing a different rule leaves image-alt fatal" 1 "$W/x4.out" "$rc" 'image-alt' '(^|[^0-9])1 failed'

# the region rule is a best-practice rule: it runs only when the config's axeTags names that tag
printf '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Scratch</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main><h1>Scratch page</h1></main><p>Outside every landmark</p></body></html>\n' > "$W/site/loose.html"
loose_cfg() { printf '{ "baseURL": "http://127.0.0.1:%s", "views": [{ "name": "loose", "path": "/loose.html" }], "sizes": [390], "themes": ["light"], "tokens": "%s", "pairs": [], "axeTags": %s }\n' "$SP" "$W/b-tokens.json" "$1" > "$W/site-loose.json"; }
printf '{ "baseURL": "http://127.0.0.1:%s", "views": [{ "name": "loose", "path": "/loose.html" }], "sizes": [390], "themes": ["light"], "tokens": "%s", "pairs": [] }\n' "$SP" "$W/b-tokens.json" > "$W/site-loose.json"
VERIFY_WEB_CONFIG="$W/site-loose.json" pw axe.spec.mjs > "$W/x5.out" 2>&1; rc=$?
verdict "with no axeTags the default is the four WCAG tags, so content outside a landmark passes" 0 "$W/x5.out" "$rc" '1 passed'
loose_cfg '["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]'
VERIFY_WEB_CONFIG="$W/site-loose.json" pw axe.spec.mjs > "$W/x6.out" 2>&1; rc=$?
verdict "NEGATIVE CONTROL: with best-practice in axeTags axe fails content outside every landmark and names region" 1 "$W/x6.out" "$rc" 'region: p' '(^|[^0-9])1 failed'
for bad_tags in '[]' '"best-practice"' '[""]'; do
  loose_cfg "$bad_tags"
  VERIFY_WEB_CONFIG="$W/site-loose.json" pw contrast.spec.mjs > "$W/x7.out" 2>&1; rc=$?
  verdict "NEGATIVE CONTROL: axeTags $bad_tags is refused by the loader" 1 "$W/x7.out" "$rc" 'verify-web: axeTags must be a non-empty list'
done

SNAPS2="$W/snaps2"
VERIFY_WEB_CONFIG="$W/site-good.json" VERIFY_WEB_SNAPSHOTS="$SNAPS2" pw snapshot.spec.mjs --update-snapshots > "$W/s1.out" 2>&1; rc=$?
verdict "a scratch baseline is recorded" 0 "$W/s1.out" "$rc" '1 passed'
VERIFY_WEB_CONFIG="$W/site-good.json" VERIFY_WEB_SNAPSHOTS="$SNAPS2" pw snapshot.spec.mjs > "$W/s2.out" 2>&1; rc=$?
verdict "the unchanged page matches its baseline" 0 "$W/s2.out" "$rc" '1 passed'
page good ' style="background:#000;color:#fff"' ' alt="a pixel"'
VERIFY_WEB_CONFIG="$W/site-good.json" VERIFY_WEB_SNAPSHOTS="$SNAPS2" pw snapshot.spec.mjs > "$W/s3.out" 2>&1; rc=$?
verdict "NEGATIVE CONTROL: the changed page differs from its baseline and the snapshot test fails by name" 1 "$W/s3.out" "$rc" 'snapshot: good at 390px, light' 'good-390-light-.*\.png' 'Screenshot comparison failed|pixels? .*different' '(^|[^0-9])1 failed'

echo "---"; echo "verify-web tests: $PASS passed, $FAIL failed"; [ "$FAIL" -eq 0 ]

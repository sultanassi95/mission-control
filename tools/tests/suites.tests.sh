#!/usr/bin/env bash
# Tests for tools/suites.sh. Every case builds a scratch tree with known suites,
# runs the script on it with --root, and asserts whole output lines plus the
# exit status; a harness that died before reporting also exits non-zero, so the
# status alone proves nothing. The exit status of every run is captured on the
# line that runs it, never through a pipe. The scratch folder is made under
# $TMPDIR with a template and the suite refuses to run inside the repository.
# `bun` and `claude` are stubs on the cases' PATH, so no case needs either.
# Usage: bash tools/tests/suites.tests.sh
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
SUITES="$HERE/../suites.sh"
W="$(mktemp -d "${TMPDIR:-/tmp}/suites-tests.XXXXXX")"; trap 'rm -rf "$W"' EXIT
case "$W" in "$REPO"/*) echo "refusing to run: scratch folder $W is inside the repository under test" >&2; exit 2 ;; esac
export TMPDIR="$W"
unset GITHUB_ACTIONS RUNNER_TEMP CLAUDE_STUB_RC

ok() { echo "ok   - $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL - $1 ($2)"; FAIL=$((FAIL+1)); }

# Stubs: bun fails unless the test file it is given exists, so a renamed
# skill-coverage file is red; claude exits with CLAUDE_STUB_RC (default 0).
mkdir -p "$W/bin"
printf '#!/bin/sh\n[ -f "$2" ] || { echo "bun stub: no such file $2"; exit 1; }\necho "bun stub ran $2"\n' > "$W/bin/bun"
printf '#!/bin/sh\necho "claude stub $*"\nexit "${CLAUDE_STUB_RC:-0}"\n' > "$W/bin/claude"
chmod +x "$W/bin/bun" "$W/bin/claude"

# tree <dir>: a green scratch tree: check-refs, check-counts, one shell suite, one app suite, one node test, skill-coverage.
tree() { mkdir -p "$1/tools/tests" "$1/tools/mods"
  printf 'exit 0\n' > "$1/tools/check-refs.sh"
  printf 'exit 0\n' > "$1/tools/check-counts.sh"
  printf 'exit 0\n' > "$1/tools/tests/a.tests.sh"
  printf 'import test from "node:test"\ntest("a", () => {})\n' > "$1/tools/tests/app-a.tests.mjs"
  printf 'import test from "node:test"\ntest("n", () => {})\n' > "$1/tools/tests/n.test.mjs"
  printf 'x\n' > "$1/tools/tests/skill-coverage.test.ts"; }
# sh <dir> <name> <body...>: a shell suite with the given body.
sh() { local d="$1" n="$2"; shift 2; printf '%s\n' "$@" > "$d/tools/tests/$n.tests.sh"; }

# t <name> <want exit> <a whole output line that must be present> -- <command...>
t() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && printf '%s\n' "$out" | grep -qxF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and the line \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
# tn <name> <want exit> <a whole line that must be absent> -- <command...>
tn() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && ! printf '%s\n' "$out" | grep -qxF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and no line \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
run() { PATH="$W/bin:$PATH" "$BASH" "$SUITES" --root "$@"; }

MMDC='CANNOT VERIFY: MC_MMDC does not name an executable mmdc, so the present run cannot happen.'
PWL='CANNOT VERIFY: @playwright/test is not installed; run npm install in tools/app'
CHR='CANNOT VERIFY: no chromium can launch, so the present run cannot happen.'

# --- a green tree: one status line per suite
tree "$W/green"
t "check-refs-tree prints its status" 0 "check-refs-tree=0" -- run "$W/green"
t "check-counts-tree prints its status" 0 "check-counts-tree=0" -- run "$W/green"
t "a shell suite prints its status" 0 "a=0" -- run "$W/green"
t "an app suite prints its status" 0 "app-a=0" -- run "$W/green"
t "a tool's node test prints its status" 0 "n=0" -- run "$W/green"
t "skill-coverage prints its status" 0 "skill-coverage=0" -- run "$W/green"
tn "a green tree has no red summary" 0 "suites: at least one suite is red" -- run "$W/green"
t "outside CI a suite's output sits under a plain header" 0 "--- a" -- run "$W/green"
t "on GitHub Actions a suite's output sits in a log group" 0 "::group::a" -- env GITHUB_ACTIONS=true PATH="$W/bin:$PATH" "$BASH" "$SUITES" --root "$W/green"

# --- an early red is not hidden by later greens
tree "$W/early"; sh "$W/early" a 'echo early-marker' 'exit 1'; sh "$W/early" z 'exit 0'
t "an early red suite prints its own status" 1 "a=1" -- run "$W/early"
t "a green suite after the red one still runs" 1 "z=0" -- run "$W/early"
t "the run ends with the red summary" 1 "suites: at least one suite is red" -- run "$W/early"
t "a suite's output is printed" 1 "early-marker" -- run "$W/early"
tree "$W/refs"; rm "$W/refs/tools/check-refs.sh"
t "a missing check-refs is red, not skipped" 1 "check-refs-tree=127" -- run "$W/refs"
tree "$W/counts"; printf 'echo "README.md:13: says 26 (\\"26 skills\\"), .claude/skills holds 29"\nexit 1\n' > "$W/counts/tools/check-counts.sh"
t "a red check-counts is red on its own tree line, the other suites still run" 1 "check-counts-tree=1" -- run "$W/counts"
t "a red check-counts prints the finding it made" 1 'README.md:13: says 26 ("26 skills"), .claude/skills holds 29' -- run "$W/counts"
t "the suites after a red check-counts tree still run" 1 "a=0" -- run "$W/counts"
tree "$W/nocounts"; rm "$W/nocounts/tools/check-counts.sh"
t "a missing check-counts is red, not skipped" 1 "check-counts-tree=127" -- run "$W/nocounts"
tree "$W/nocov"; rm "$W/nocov/tools/tests/skill-coverage.test.ts"
t "a renamed skill-coverage is red" 1 "skill-coverage=1" -- run "$W/nocov"
tree "$W/appred"; printf 'import test from "node:test"\ntest("a", () => { throw new Error("no") })\n' > "$W/appred/tools/tests/app-a.tests.mjs"
t "a failing app suite is red" 1 "app-a=1" -- run "$W/appred"

tree "$W/nodered"; printf 'import test from "node:test"\ntest("n", () => { throw new Error("no") })\n' > "$W/nodered/tools/tests/n.test.mjs"
t "a failing node test is red" 1 "n=1" -- run "$W/nodered"

# --- an optional suite passes only on its one expected line, with exit 2
tree "$W/dv"; sh "$W/dv" docs-viewer-degraded "echo '$MMDC'" 'exit 2'
t "docs-viewer-degraded's expected line passes as DEGRADED" 0 "DEGRADED: mmdc unavailable - docs-viewer-degraded not run, both of its runs need MC_MMDC" -- run "$W/dv"
t "the degraded suite's status says degraded" 0 "docs-viewer-degraded=degraded" -- run "$W/dv"
tree "$W/dv2"; sh "$W/dv2" docs-viewer-degraded 'echo "CANNOT VERIFY: no server template found in the Step 3 code block of x"' 'exit 2'
t "docs-viewer-degraded's other CANNOT VERIFY is red" 1 "docs-viewer-degraded=2" -- run "$W/dv2"
tn "that other CANNOT VERIFY prints no DEGRADED line" 1 "DEGRADED: mmdc unavailable - docs-viewer-degraded not run, both of its runs need MC_MMDC" -- run "$W/dv2"
tree "$W/dv3"; sh "$W/dv3" docs-viewer-degraded "echo '$MMDC'" 'exit 1'
t "the expected line with exit 1 is red" 1 "docs-viewer-degraded=1" -- run "$W/dv3"
tree "$W/dv4"; sh "$W/dv4" docs-viewer-degraded 'exit 2'
t "exit 2 with no line is red" 1 "docs-viewer-degraded=2" -- run "$W/dv4"
tree "$W/dv5"; sh "$W/dv5" docs-viewer-degraded "echo '  $MMDC'" 'exit 2'
t "the expected line indented is not the line, so red" 1 "docs-viewer-degraded=2" -- run "$W/dv5"

tree "$W/vw1"; sh "$W/vw1" verify-web "echo '$PWL'" 'exit 2'
t "verify-web's @playwright/test line passes as DEGRADED" 0 "DEGRADED: @playwright/test unavailable - verify-web not run, no app install in this job" -- run "$W/vw1"
t "verify-web's status says degraded" 0 "verify-web=degraded" -- run "$W/vw1"
tree "$W/vw2"; sh "$W/vw2" verify-web "echo '$CHR'" 'exit 2'
t "verify-web's chromium line passes as DEGRADED" 0 "DEGRADED: chromium unavailable - verify-web not run, no browser can launch in this job" -- run "$W/vw2"
tree "$W/vw3"; sh "$W/vw3" verify-web 'echo "CANNOT VERIFY: node is not on PATH"' 'exit 2'
t "verify-web's node-missing line is red" 1 "verify-web=2" -- run "$W/vw3"
tree "$W/vw4"; sh "$W/vw4" verify-web "echo '$MMDC'" 'exit 2'
t "another suite's expected line does not pass verify-web" 1 "verify-web=2" -- run "$W/vw4"
tree "$W/other"; sh "$W/other" a "echo '$MMDC'" 'exit 2'
t "a suite that is not optional never degrades" 1 "a=2" -- run "$W/other"

# --- the unclaimed-suite guard
tree "$W/unc"; printf 'x\n' > "$W/unc/tools/tests/foo.tests.mjs"
t "an unclaimed foo.tests.mjs is red, named" 1 "unclaimed=tools/tests/foo.tests.mjs" -- run "$W/unc"
tree "$W/unc2"; printf 'x\n' > "$W/unc2/tools/tests/bar.test.ts"
t "a second *.test.ts is red, named" 1 "unclaimed=tools/tests/bar.test.ts" -- run "$W/unc2"
tree "$W/unc3"; printf 'exit 0\n' > "$W/unc3/tools/tests/baz.test.sh"
t "a singular .test.sh is red, named" 1 "unclaimed=tools/tests/baz.test.sh" -- run "$W/unc3"
tree "$W/ps"; printf 'x\n' > "$W/ps/tools/tests/a.tests.ps1"; printf 'x\n' > "$W/ps/tools/tests/notes.md"
tn "a .ps1 twin and a non-suite file are not unclaimed" 0 "unclaimed=tools/tests/a.tests.ps1" -- run "$W/ps"

# --- an empty glob is red
tree "$W/nosh"; rm "$W/nosh/tools/tests/a.tests.sh"
t "no shell suite is red, named" 1 "shell-glob=no suites matched tools/tests/*.tests.sh" -- run "$W/nosh"
tree "$W/noapp"; rm "$W/noapp/tools/tests/app-a.tests.mjs"
t "no app suite is red, named" 1 "app-glob=no suites matched tools/tests/app-*.tests.mjs" -- run "$W/noapp"

tree "$W/nonode"; rm "$W/nonode/tools/tests/n.test.mjs"
t "no node test is red, named" 1 "node-glob=no suites matched tools/tests/*.test.mjs" -- run "$W/nonode"

# --- mod mode
tree "$W/mods"; mkdir -p "$W/mods/tools/mods/m1" "$W/mods/tools/mods/m2"; sh "$W/mods" a 'exit 1'
t "--mods runs each mod under claude plugin test" 0 "mod-m1=0" -- run "$W/mods" --mods
t "--mods runs the second mod too" 0 "mod-m2=0" -- run "$W/mods" --mods
tn "--mods does not run the shell suites" 0 "a=1" -- run "$W/mods" --mods
t "a red mod is red, named" 1 "mod-m1=3" -- env CLAUDE_STUB_RC=3 PATH="$W/bin:$PATH" "$BASH" "$SUITES" --root "$W/mods" --mods
t "no mods is red, named" 1 "mods-glob=no mods matched" -- run "$W/green" --mods
t "no claude on PATH cannot run, exit 2" 2 "suites: claude is not on PATH, the mod suites cannot run" -- env PATH="/usr/bin:/bin" "$BASH" "$SUITES" --root "$W/mods" --mods

# --- usage
t "an unknown flag is a usage error" 2 "usage: bash tools/suites.sh [--mods] [--root <dir>]" -- run "$W/green" --nope
t "an unreadable root cannot run" 2 "suites: cannot read root $W/missing" -- run "$W/missing"

echo; echo "suites tests: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

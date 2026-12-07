#!/usr/bin/env bash
# Tests for tools/gauntlet.sh. Every case writes a scratch REVIEW.md with known
# commands and reads whole output lines plus the exit status of the run; a
# harness that died before reporting also exits non-zero, so the status alone
# proves nothing. The exit status of every run is captured on the line that
# runs it. The scratch folder is made under $TMPDIR with a template (BSD mktemp
# -d alone ignores it) and the suite refuses to run inside the repository.
# Usage: bash tools/tests/gauntlet.tests.sh
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
GA="$HERE/../gauntlet.sh"
W="$(mktemp -d "${TMPDIR:-/tmp}/gauntlet-tests.XXXXXX")"; trap 'rm -rf "$W"' EXIT
case "$W" in "$ROOT"/*) echo "refusing to run: scratch folder $W is inside the repository under test" >&2; exit 2 ;; esac
# A failing row keeps its log folder; under the scratch folder the trap removes it with the rest.
export TMPDIR="$W"
# A GAUNTLET_ variable inherited from the caller would fill a placeholder the case expects to stay unfilled.
for v in $(compgen -e | grep '^GAUNTLET_'); do unset "$v"; done

unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1

ok() { echo "ok   - $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL - $1 ($2)"; FAIL=$((FAIL+1)); }
# t <name> <want exit> <a whole output line that must be present> -- <command...>
t() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && printf '%s\n' "$out" | grep -qxF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and the line \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
# ts <name> <want exit> <text a line must contain> -- <command...>
ts() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && printf '%s\n' "$out" | grep -qF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and a line holding \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }

# tn <name> <want exit> <a whole line that must be absent> -- <command...>
tn() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && ! printf '%s\n' "$out" | grep -qxF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and no line \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }

# rv <file> <row>...: a REVIEW.md whose Commands table holds the given rows, then a second table that must never run.
rv() { local f="$1"; shift
  { printf '# Review standard: scratch\n\n## Commands\n\n| Check | Command (check form) | Source |\n|---|---|---|\n'
    for r in "$@"; do printf '%s\n' "$r"; done
    printf '\n## Idioms\n\n| Check | Command (check form) | Source |\n|---|---|---|\n| Outside | `exit 9` | x |\n'; } > "$f"; }

# --- pass and fail counted
rv "$W/mix.md" '| A | `true` | s |' '| B | `false` | s |' '| C | absent - nothing here | s |'
t "a pass, a fail and an absent row are counted" 1 "GAUNTLET: 2 ran, 1 passed, 1 failed, 1 not run" -- "$BASH" "$GA" "$W/mix.md"
t "the passing row prints its status on its own line" 1 "A: rc=0" -- "$BASH" "$GA" "$W/mix.md"
t "the failing row prints its status on its own line" 1 "B: rc=1" -- "$BASH" "$GA" "$W/mix.md"
t "an absent row is listed as not run with its reason" 1 "C: NOT RUN: absent" -- "$BASH" "$GA" "$W/mix.md"
ts "a failing row prints where its log is" 1 "  log: " -- "$BASH" "$GA" "$W/mix.md"
ts "rows of a later section are never run" 1 "2 ran" -- "$BASH" "$GA" "$W/mix.md"

# --- the log holds the failing row's output
rv "$W/log.md" '| Loud | `echo boom-marker; exit 4` | s |'
out="$("$BASH" "$GA" "$W/log.md" 2>&1)"; rc=$?
lp="$(printf '%s\n' "$out" | sed -n 's/^  log: //p')"
if [ "$rc" -eq 1 ] && [ -n "$lp" ] && grep -qxF boom-marker "$lp"; then ok "the printed log path holds the failing row's output"
else bad "the printed log path holds the failing row's output" "exit $rc, log path \"$lp\""; printf '%s\n' "$out" | sed 's/^/       /'; fi

# --- all green
rv "$W/green.md" '| A | `true` | s |' '| B | `true` | s |'
t "all green exits 0 with the green summary" 0 "GAUNTLET: 2 ran, 2 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/green.md"

# --- placeholders
rv "$W/ph.md" '| Echo | `test <thing> = hi` | s |'
t "a placeholder not supplied is not run and named" 2 "Echo: NOT RUN: needs <thing>" -- "$BASH" "$GA" "$W/ph.md"
t "a run with only an unsupplied placeholder says nothing ran" 2 "GAUNTLET: nothing ran" -- "$BASH" "$GA" "$W/ph.md"
t "a run with only an unsupplied placeholder counts zero ran" 2 "GAUNTLET: 0 ran, 0 passed, 0 failed, 1 not run" -- "$BASH" "$GA" "$W/ph.md"
t "a placeholder supplied by GAUNTLET_THING is substituted and run" 0 "Echo: rc=0" -- env GAUNTLET_THING=hi "$BASH" "$GA" "$W/ph.md"
t "the supplied value is the one substituted (a wrong value fails)" 1 "Echo: rc=1" -- env GAUNTLET_THING=bye "$BASH" "$GA" "$W/ph.md"
rv "$W/mod.md" '| Types | `test [MOD] = mods && test <a copy'"'"'s dir> = x` | s |'
t "a [MOD] and an odd placeholder name are both listed" 2 "Types: NOT RUN: needs [MOD], <a copy's dir>" -- "$BASH" "$GA" "$W/mod.md"
t "[MOD] and the folded placeholder name are filled from the environment" 0 "Types: rc=0" -- env GAUNTLET_MOD=mods GAUNTLET_A_COPY_S_DIR=x "$BASH" "$GA" "$W/mod.md"

# --- no span, unparsed, prose after the span, first span only
rv "$W/nospan.md" '| Pin | TypeScript 5.6.3, fetched through npx | s |' '| Ok | `true` | s |'
rv "$W/pin.md" '| Pin | TypeScript 5.6.3, fetched through `false` | s |' '| Ok | `true` | s |'
t "a span inside prose is not the command (a pin row names a tool in backticks)" 0 "Pin: NOT RUN: no command" -- "$BASH" "$GA" "$W/pin.md"
t "a row with no backtick span is not run" 0 "Pin: NOT RUN: no command" -- "$BASH" "$GA" "$W/nospan.md"
rv "$W/unparsed.md" '| Short | `true` |' '| Ok | `true` | s |'
t "a row with the wrong cell count is unparsed, not guessed" 0 "Short: NOT RUN: row unparsed" -- "$BASH" "$GA" "$W/unparsed.md"
t "an unparsed row does not stop the others" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 1 not run" -- "$BASH" "$GA" "$W/unparsed.md"
rv "$W/prose.md" '| P | `true`; without a list it exits 2 | s |'
t "prose after the span is not run" 0 "P: rc=0" -- "$BASH" "$GA" "$W/prose.md"
rv "$W/first.md" '| F | `true`, or `false` for all | s |'
t "only the first span of a cell is the command" 0 "F: rc=0" -- "$BASH" "$GA" "$W/first.md"
t "only the first span of a cell is the command (one ran, not two)" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/first.md"
t "a second span in the cell is reported as not run, on its own line" 0 "F: later span not run: false" -- "$BASH" "$GA" "$W/first.md"
tn "a cell with prose and no second span prints no later-span line" 0 "P: later span not run: " -- "$BASH" "$GA" "$W/prose.md"

# --- no Commands section, unreadable
printf '# Review\n\n## Idioms\n\n| A | B | C |\n|---|---|---|\n| X | `true` | s |\n' > "$W/none.md"
t "a file without a Commands section exits 2 and says so" 2 "GAUNTLET: no ## Commands table in $W/none.md" -- "$BASH" "$GA" "$W/none.md"
t "a missing file exits 2 and says so" 2 "GAUNTLET: cannot read $W/missing.md" -- "$BASH" "$GA" "$W/missing.md"

# --- NEGATIVE CONTROL: a row that exits 3 must be counted failed whatever its status is
rv "$W/neg.md" '| Three | `exit 3` | s |'
t "NEGATIVE CONTROL: a row that exits 3 prints rc=3" 1 "Three: rc=3" -- "$BASH" "$GA" "$W/neg.md"
t "NEGATIVE CONTROL: a row that exits 3 is counted as 1 failed" 1 "GAUNTLET: 1 ran, 0 passed, 1 failed, 0 not run" -- "$BASH" "$GA" "$W/neg.md"

# --- nothing ran
rv "$W/nothing.md" '| A | absent - none | s |' '| P | `echo <x>` | s |' '| N | no span here | s |'
t "only absent, placeholder and no-span rows exits 2 nothing ran" 2 "GAUNTLET: nothing ran" -- "$BASH" "$GA" "$W/nothing.md"

# --- the command runs from the folder holding the REVIEW.md
mkdir -p "$W/repo/sub"; rv "$W/repo/REVIEW.md" '| Root | `test -f REVIEW.md` | s |'
t "a command runs from the folder holding REVIEW.md, whatever the caller's directory" 0 "Root: rc=0" -- "$BASH" -c "cd '$W/repo/sub' && '$BASH' '$GA' ../REVIEW.md"

# --- the no-argument form reads the REVIEW.md at the git root, from a subdirectory
git init -q "$W/repo"
t "with no argument, a subdirectory finds the REVIEW.md at the git root" 0 "Root: rc=0" -- "$BASH" -c "cd '$W/repo/sub' && '$BASH' '$GA'"

# --- a check name is free text: a colon in it is kept whole
rv "$W/colon.md" '| a: b | `true` | s |'
t "a colon in a check name is kept in the status line" 0 "a: b: rc=0" -- "$BASH" "$GA" "$W/colon.md"

# --- which row is running, and what a failing row said last
t "the running row is named on stderr before it runs" 1 "running: A" -- "$BASH" -c "'$BASH' '$GA' '$W/mix.md' 2>&1 >/dev/null"
tn "the running line is not on stdout" 1 "running: A" -- "$BASH" -c "'$BASH' '$GA' '$W/mix.md' 2>/dev/null"
rv "$W/tail.md" '| Long | `i=0; while [ $i -lt 25 ]; do i=$((i+1)); echo line$i; done; exit 2` | s |'
t "a failing row's last output line is printed under its status" 1 "    line25" -- "$BASH" "$GA" "$W/tail.md"
tn "only the last 20 lines of a failing row are printed" 1 "    line5" -- "$BASH" "$GA" "$W/tail.md"
tn "a passing row prints no output tail" 0 "    boom-marker" -- "$BASH" "$GA" "$W/green.md"

# --- one table per section, outside fences
printf '## Commands\n\n| A | B | C |\n|---|---|---|\n| x | `true` | s |\n\n## Commands\n\n| A | B | C |\n|---|---|---|\n| y | `echo second` | s |\n' > "$W/twosec.md"
t "a second Commands section is ignored and the line says where" 0 "second ## Commands section ignored at line 7" -- "$BASH" "$GA" "$W/twosec.md"
tn "a row of a second Commands section is never run" 0 "y: rc=0" -- "$BASH" "$GA" "$W/twosec.md"
tn "a second Commands section's header is not read as a row" 0 "A: NOT RUN: no command" -- "$BASH" "$GA" "$W/twosec.md"
t "the first Commands section is the one that runs" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/twosec.md"
printf '# Review\n\n```md\n## Commands\n\n| A | B | C |\n|---|---|---|\n| fenced | `false` | s |\n```\n\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n```\n| infence | `false` | s |\n```\n' > "$W/fence.md"
t "a Commands heading and rows inside a fenced block are never read" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence.md"
printf '# Review\n\n~~~md\n## Commands\n\n| A | B | C |\n|---|---|---|\n| fenced | `false` | s |\n~~~\n\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-tilde.md"
t "a tilde fence is a fence: its Commands heading and rows are never read" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-tilde.md"
printf '# Review\n\n~~~md\n```\n## Commands\n\n| A | B | C |\n|---|---|---|\n| fenced | `false` | s |\n~~~\n\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-mixed.md"
t "a fence closes only on the marker that opened it" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-mixed.md"
# A closing fence is a bare run of its own marker at least as long as the opening run: an info string does not
# close, three do not close four, four close three, and only a space or tab may lead the marker.
printf '# Review\n\n```md\n```text\n## Commands\n\n| A | B | C |\n|---|---|---|\n| fenced | `false` | s |\n```\n\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-info.md"
t "a closing line carrying an info string does not close the fence" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-info.md"
printf '# Review\n\n````md\n```\n## Commands\n\n| A | B | C |\n|---|---|---|\n| fenced | `false` | s |\n````\n\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-four.md"
t "a four-backtick opening is not closed by three and is closed by four" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-four.md"
printf '# Review\n\n```md\n````\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-three-four.md"
t "a three-backtick opening is closed by four" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-three-four.md"
printf '# Review\n\n\f```md\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-ff.md"
t "a form feed before the marker is not a fence" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-ff.md"
printf '# Review\n\n\302\240```md\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-nbsp.md"
t "a non-breaking space before the marker is not a fence" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-nbsp.md"
# A fence opens and closes after at most three spaces (four, or a tab, is not a fence) and a CRLF closing line closes it.
printf '# Review\n\n    ```md\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-four-spaces.md"
t "a marker after four spaces is not a fence" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-four-spaces.md"
printf '# Review\n\n\t```md\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-tab.md"
t "a marker after a tab is not a fence" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-tab.md"
printf '# Review\n\n   ```md\n## Commands\n\n| A | B | C |\n|---|---|---|\n| fenced | `false` | s |\n   ```\n\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-three-spaces.md"
t "a marker after three spaces is a fence" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-three-spaces.md"
printf '# Review\n\n```md\r\n## Commands\n\n| A | B | C |\n|---|---|---|\n| fenced | `false` | s |\n```\r\n\n## Commands\n\n| A | B | C |\n|---|---|---|\n| real | `true` | s |\n' > "$W/fence-crlf-close.md"
t "a CRLF closing line closes the fence" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/fence-crlf-close.md"
printf '## Commands\n\n| A | B | C |\n|---|---|---|\n| x | `true` | s |\n\n| H2 | Cmd | Src |\n|---|---|---|\n| sneaky | `false` | s |\n' > "$W/hdr2.md"
t "a second header row in one section is unparsed, not a row" 0 "H2: NOT RUN: row unparsed" -- "$BASH" "$GA" "$W/hdr2.md"
t "the rows under a second header are not run" 0 "sneaky: NOT RUN: row unparsed" -- "$BASH" "$GA" "$W/hdr2.md"
t "only the first table of the section ran" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 2 not run" -- "$BASH" "$GA" "$W/hdr2.md"

# --- a row led by four spaces or a tab is indented code to a renderer: not a row, never run, never counted
rv "$W/row-four-spaces.md" '| A | `true` | s |' '    | B | `false` | s |'
t "a row after four spaces is listed as unparsed" 0 "B: NOT RUN: row unparsed" -- "$BASH" "$GA" "$W/row-four-spaces.md"
t "a row after four spaces is counted among not run and never run" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 1 not run" -- "$BASH" "$GA" "$W/row-four-spaces.md"
tn "a row after four spaces prints no status line" 0 "B: rc=1" -- "$BASH" "$GA" "$W/row-four-spaces.md"
rv "$W/row-four-then-row.md" '| A | `true` | s |' '    | B | `false` | s |' '| C | `true` | s |'
t "an indented row closes the table: a valid row after it is listed unparsed" 0 "C: NOT RUN: row unparsed" -- "$BASH" "$GA" "$W/row-four-then-row.md"
t "a row after an indented row is counted among not run" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 2 not run" -- "$BASH" "$GA" "$W/row-four-then-row.md"
tn "a row after an indented row is never run" 0 "C: rc=0" -- "$BASH" "$GA" "$W/row-four-then-row.md"
rv "$W/row-tab.md" '| A | `true` | s |' "$(printf '\t| B | `false` | s |')"
t "a tab-led row is listed as unparsed" 0 "B: NOT RUN: row unparsed" -- "$BASH" "$GA" "$W/row-tab.md"
t "a tab-led row is counted among not run and never run" 0 "GAUNTLET: 1 ran, 1 passed, 0 failed, 1 not run" -- "$BASH" "$GA" "$W/row-tab.md"
tn "a tab-led row prints no status line" 0 "B: rc=1" -- "$BASH" "$GA" "$W/row-tab.md"
rv "$W/row-one-space.md" '| A | `true` | s |' ' | B | `true` | s |'
t "a row after one space is a row" 0 "GAUNTLET: 2 ran, 2 passed, 0 failed, 0 not run" -- "$BASH" "$GA" "$W/row-one-space.md"
t "a row after one space prints its status line" 0 "B: rc=0" -- "$BASH" "$GA" "$W/row-one-space.md"

# --- every runnable row fails and a placeholder row is also listed: exit 1, not 2
rv "$W/allfail.md" '| A | `exit 3` | s |' '| B | `false` | s |' '| P | `echo <x>` | s |'
t "all runnable rows failing beside a placeholder row exits 1" 1 "GAUNTLET: 2 ran, 0 passed, 2 failed, 1 not run" -- "$BASH" "$GA" "$W/allfail.md"

echo "gauntlet tests: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

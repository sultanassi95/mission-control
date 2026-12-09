#!/usr/bin/env bash
# Tests for tools/witness.sh. verify runs on the real registry and on scratch
# copies of it with one marker removed; register and retire run against real
# repositories built in a scratch folder, so no case depends on this
# repository's history (a CI checkout is shallow). Each case reads the output
# line, not only the exit status: a harness that died before reporting also
# exits non-zero. The exit status of every run is captured on the line that runs it.
# Usage: bash tools/tests/witness.tests.sh
set -uo pipefail
# A repository variable inherited from the caller (a hook, a worktree session)
# would aim every call at the repository running this suite.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
WS="$HERE/../witness.sh"; REGISTRY="$ROOT/witness.json"
command -v jq >/dev/null 2>&1 || { echo "witness tests: jq is required and not on PATH"; exit 1; }
W="$(mktemp -d "${TMPDIR:-/tmp}/witness-tests.XXXXXX")"; trap 'rm -rf "$W"' EXIT
W="$(cd "$W" && pwd)"   # a TMPDIR that ends in a slash would print as // in the messages
case "$W" in "$ROOT"/*) echo "refusing to run: scratch folder $W is inside the repository under test" >&2; exit 2 ;; esac

# Commits work on any machine, and no user or system git config reaches the scratch repos.
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.test GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.test
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_CEILING_DIRECTORIES="$W"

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
# tx <name> <want exit> <text no line may contain> -- <command...>
tx() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && ! printf '%s\n' "$out" | grep -qF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and no line holding \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
# eq <name> <want> <got>
eq() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "want \"$2\", got \"$3\""; fi; }

field() { jq -r --arg id "$2" ".fixes[] | select(.id == \$id) | .$3" "$1"; }

# copy_tree <dest>: the real registry and every file it names, at their own paths.
copy_tree() { local f; rm -rf "$1"; mkdir -p "$1"; cp "$REGISTRY" "$1/witness.json"
  while IFS= read -r f; do mkdir -p "$1/$(dirname "$f")"; cp "$ROOT/$f" "$1/$f"; done < <(jq -r '.fixes[].file' "$REGISTRY"); }
# strip_marker <tree> <id>: removes every occurrence of the fix's marker from its file.
strip_marker() { local f m c; f="$(field "$1/witness.json" "$2" file)"; m="$(field "$1/witness.json" "$2" marker)"
  c="$(cat "$1/$f"; printf x)"; c="${c%x}"; printf '%s' "${c//"$m"/}" > "$1/$f"; }
# marker_count <tree> <id>: how many lines of the fix's file hold its marker.
marker_count() { local f m; f="$(field "$1/witness.json" "$2" file)"; m="$(field "$1/witness.json" "$2" marker)"
  grep -cF -- "$m" "$1/$f"; }

# --- verify on the real tree
IDS=(); while IFS= read -r x; do IDS+=("$x"); done < <(jq -r '.fixes[].id' "$REGISTRY")
N="${#IDS[@]}"
# Every id ever registered stays in fixes or retired: a row deleted by hand shrinks the registry
# and would leave verify green on fewer fixes. Add an id here when one is registered.
SHIPPED=(mc-193-indented-row mc-188-shell-pin mc-188-shell-pin-call mc-192-closed-once mc-192-closed-once-call)
for id in "${SHIPPED[@]}"; do
  eq "$id is still in the registry, active or retired" "true" "$(jq --arg id "$id" '([.fixes[].id] + [.retired[].id]) | index($id) != null' "$REGISTRY")"
done
eq "at least one fix is active, so the per-fix cases below are not empty" "true" "$([ "$N" -ge 1 ] && echo true || echo false)"
for id in ${IDS[@]+"${IDS[@]}"}; do
  t "$id is present on the real tree" 0 "GREEN: $id ($(field "$REGISTRY" "$id" ticket)) $(field "$REGISTRY" "$id" file)" -- bash "$WS" verify --root "$ROOT"
done
t "verify on the real tree ends clean" 0 "WITNESS CLEAN: $N fixes present" -- bash "$WS" verify --root "$ROOT"
t "verify with no --root reads this script's own repository" 0 "WITNESS CLEAN: $N fixes present" -- bash "$WS" verify

# --- every registered fix turns verify red, by name, when its marker goes
for id in ${IDS[@]+"${IDS[@]}"}; do
  ticket="$(field "$REGISTRY" "$id" ticket)"; file="$(field "$REGISTRY" "$id" file)"
  copy_tree "$W/red"; eq "the copy holds $id's marker before the break" "1" "$(marker_count "$W/red" "$id")"
  strip_marker "$W/red" "$id"; eq "the break applied: $id's marker is gone from the copy" "0" "$(marker_count "$W/red" "$id")"
  t "NEGATIVE CONTROL: without its marker, $id is named in a RED line" 1 "RED: $id ($ticket) $file: marker absent" -- bash "$WS" verify --root "$W/red"
  t "NEGATIVE CONTROL: the failed run counts one red fix of $N" 1 "WITNESS FAILED: 1 of $N fixes red" -- bash "$WS" verify --root "$W/red"
  for other in ${IDS[@]+"${IDS[@]}"}; do
    [ "$other" = "$id" ] && continue
    tx "removing $id's marker leaves $other green" 1 "RED: $other " -- bash "$WS" verify --root "$W/red"
  done
  copy_tree "$W/gone"; rm "$W/gone/$file"
  t "NEGATIVE CONTROL: a deleted file for $id reads MISSING FILE, not a pass" 1 "RED: $id ($ticket) $file: MISSING FILE" -- bash "$WS" verify --root "$W/gone"
  copy_tree "$W/back"
  t "restored, $id's tree is green again" 0 "WITNESS CLEAN: $N fixes present" -- bash "$WS" verify --root "$W/back"
done

# --- a registry that cannot be read is not a pass
mkdir -p "$W/none" "$W/badjson" "$W/empty" "$W/blank"
printf 'not json\n' > "$W/badjson/witness.json"
printf '{"version": 1, "fixes": [], "retired": []}\n' > "$W/empty/witness.json"
printf '{"fixes": [{"id": "x-1", "ticket": "MC-1", "file": "a.txt", "marker": ""}]}\n' > "$W/blank/witness.json"; echo hello > "$W/blank/a.txt"
ts "no registry exits 2 and names the file" 2 "WITNESS CANNOT RUN: no $W/none/witness.json" -- bash "$WS" verify --root "$W/none"
t "a registry that is not JSON exits 2" 2 "WITNESS CANNOT RUN: $W/badjson/witness.json is not JSON with a fixes array" -- bash "$WS" verify --root "$W/badjson"
ts "a registry with no fixes exits 2, never a vacuous pass" 2 "nothing verified" -- bash "$WS" verify --root "$W/empty"
t "NEGATIVE CONTROL: an empty marker would match any file, so it is a malformed entry" 1 "RED: x-1 (MC-1) malformed entry: it needs a string id, ticket, one-line marker and relative file" -- bash "$WS" verify --root "$W/blank"
mkdir -p "$W/bin"; for p in bash env sed dirname; do ln -s "$(command -v "$p")" "$W/bin/$p"; done
t "without jq the run exits 2 and says so" 2 "WITNESS CANNOT RUN: jq is required and not on PATH" -- env PATH="$W/bin" "$W/bin/bash" "$WS" verify
t "no verb exits 2" 2 "usage: tools/witness.sh verify | register --id <id> --ticket <KEY-n> --file <path> --marker <text> [--desc <text>] [--base <rev>] | retire --id <id> --reason <text>   (each takes --root <dir>)" -- bash "$WS"
ts "--help exits 0 with the usage" 0 "usage: tools/witness.sh verify" -- bash "$WS" --help

# --- shapes of a registry row that must not read green
mkdir -p "$W/shape"; printf 'five 5\nm1 here\nm2 here\n' > "$W/shape/a.txt"; ln -s a.txt "$W/shape/link.txt"
printf '{"fixes": [{"id": "n-1", "ticket": "MC-1", "file": "a.txt", "marker": 5}]}\n' > "$W/shape/witness.json"
t "NEGATIVE CONTROL: a marker that is a number is a malformed entry, not text to stringify" 1 "RED: n-1 (MC-1) malformed entry: it needs a string id, ticket, one-line marker and relative file" -- bash "$WS" verify --root "$W/shape"
printf '{"fixes": [{"id": "d-1", "ticket": "MC-1", "file": "a.txt", "marker": "m1 here"}, {"id": "d-1", "ticket": "MC-2", "file": "a.txt", "marker": "m2 here"}]}\n' > "$W/shape/witness.json"
t "NEGATIVE CONTROL: a repeated id is red on its first row" 1 "RED: d-1 (MC-1) a.txt: repeated id, each fix needs its own" -- bash "$WS" verify --root "$W/shape"
t "NEGATIVE CONTROL: a repeated id is red on its second row" 1 "RED: d-1 (MC-2) a.txt: repeated id, each fix needs its own" -- bash "$WS" verify --root "$W/shape"
printf '{"fixes": [{"id": "s-1", "ticket": "MC-1", "file": "link.txt", "marker": "five"}]}\n' > "$W/shape/witness.json"
t "NEGATIVE CONTROL: a symlinked file is red, though its target holds the marker" 1 "RED: s-1 (MC-1) link.txt: SYMLINK, a registered file is a regular file inside the repository" -- bash "$WS" verify --root "$W/shape"
if [ "$(id -u)" -eq 0 ]; then echo "skip - the unreadable-file case: running as root, where mode 000 is readable"
else
  copy_tree "$W/unr"; chmod 000 "$W/unr/$(field "$REGISTRY" "${IDS[0]}" file)"
  t "NEGATIVE CONTROL: a file the run cannot read is red with its own reason, never green" 1 "RED: ${IDS[0]} ($(field "$REGISTRY" "${IDS[0]}" ticket)) $(field "$REGISTRY" "${IDS[0]}" file): UNREADABLE, the marker could not be counted" -- bash "$WS" verify --root "$W/unr"
fi

# --- the gauntlet runs verify
GR="$W/gauntlet"; mkdir -p "$GR/tools"; copy_tree "$GR"; cp "$WS" "$GR/tools/witness.sh"
{ printf '## Commands\n\n| Check | Command | Source |\n|---|---|---|\n'; grep -m1 '^| Witness registry |' "$ROOT/REVIEW.md"; } > "$GR/REVIEW.md"
t "REVIEW.md carries a Witness registry row that the gauntlet runs, green on the real files" 0 "Witness registry: rc=0" -- bash "$HERE/../gauntlet.sh" "$GR/REVIEW.md"
strip_marker "$GR" "${IDS[0]}"
t "NEGATIVE CONTROL: a registered marker removed, the gauntlet's row fails" 1 "Witness registry: rc=1" -- bash "$HERE/../gauntlet.sh" "$GR/REVIEW.md"
t "NEGATIVE CONTROL: and the gauntlet summary counts it failed" 1 "GAUNTLET: 1 ran, 0 passed, 1 failed, 0 not run" -- bash "$HERE/../gauntlet.sh" "$GR/REVIEW.md"

# --- register, against real repositories
mkrepo() { rm -rf "$1"; mkdir -p "$1"; git -c init.defaultBranch=main init -q "$1"; }
save() { git -C "$1" add -A >/dev/null; git -C "$1" commit -q -m "$2"; }
head7() { git -C "$1" rev-parse --short=9 "$2"; }

# R: c0 holds a legacy line; c1 is the fix for ZZ-5 and adds a new line; c2 is later work.
R="$W/r"; mkrepo "$R"
printf 'legacy guard text\nplain\n' > "$R/a.txt"; save "$R" "scaffold"
C0="$(git -C "$R" rev-parse HEAD)"
printf 'legacy guard text\nplain\nthe ZZ5 fix line\n' > "$R/a.txt"; save "$R" "fix(zz-5): add the guard line"
C1="$(git -C "$R" rev-parse HEAD)"
printf 'legacy guard text\nplain\nthe ZZ5 fix line\nlater\n' > "$R/a.txt"; save "$R" "chore: later work"

t "register a marker the ticket's first commit added" 0 "WITNESS REGISTERED: zz5-guard (ZZ-5) a.txt, base $(head7 "$R" "$C0")" -- bash "$WS" register --root "$R" --id zz5-guard --ticket ZZ-5 --file a.txt --marker 'the ZZ5 fix line' --desc "the guard line"
eq "the entry records the marker, the ticket and the full base commit" "the ZZ5 fix line ZZ-5 $C0" "$(jq -r '.fixes[0] | "\(.marker) \(.ticket) \(.base)"' "$R/witness.json")"
t "a registered fix verifies green in its own repository" 0 "GREEN: zz5-guard (ZZ-5) a.txt" -- bash "$WS" verify --root "$R"

mkrepo "$W/r1"; printf 'one\n' > "$W/r1/a.txt"; save "$W/r1" "feat(zz-1): one"
ts "R1: a marker absent from the file at HEAD is refused" 1 "WITNESS REFUSED: R1 the marker is absent from a.txt at HEAD" -- bash "$WS" register --root "$W/r1" --id r1a --ticket ZZ-1 --file a.txt --marker 'never written'
ts "R1: a file that is not in HEAD is refused" 1 "WITNESS REFUSED: R1 nope.txt is not in HEAD" -- bash "$WS" register --root "$W/r1" --id r1b --ticket ZZ-1 --file nope.txt --marker 'one'
printf 'one\nuncommitted marker\n' > "$W/r1/a.txt"
ts "R1: a marker only in the working tree is refused, HEAD is what shipped" 1 "WITNESS REFUSED: R1 the marker is absent from a.txt at HEAD" -- bash "$WS" register --root "$W/r1" --id r1c --ticket ZZ-1 --file a.txt --marker 'uncommitted marker'
[ -f "$W/r1/witness.json" ] && bad "three refusals left no registry behind" "witness.json was written" || ok "three refusals left no registry behind"

mkrepo "$W/r2"; printf 'start\n' > "$W/r2/a.txt"; save "$W/r2" "scaffold"
printf 'start\ntwice here\ntwice here\ndup dup tail\n' > "$W/r2/a.txt"; save "$W/r2" "fix(zz-2): two sites"
ts "R2: a marker on two lines is refused and counts them" 1 "WITNESS REFUSED: R2 the marker matches 2 times in a.txt at HEAD" -- bash "$WS" register --root "$W/r2" --id r2a --ticket ZZ-2 --file a.txt --marker 'twice here'
ts "R2: a marker twice on one line is refused" 1 "WITNESS REFUSED: R2 the marker matches 2 times in a.txt at HEAD" -- bash "$WS" register --root "$W/r2" --id r2b --ticket ZZ-2 --file a.txt --marker 'dup'
t "R2 control: the same file registers a marker that occurs once" 0 "WITNESS REGISTERED: r2c (ZZ-2) a.txt, base $(head7 "$W/r2" HEAD~1)" -- bash "$WS" register --root "$W/r2" --id r2c --ticket ZZ-2 --file a.txt --marker 'tail'

ts "R3: a marker already in the file before the ticket's first commit is refused" 1 "WITNESS REFUSED: R3 the marker is already in a.txt at base $(head7 "$R" "$C0")" -- bash "$WS" register --root "$R" --id zz5-legacy --ticket ZZ-5 --file a.txt --marker 'legacy guard text'
ts "R3: an explicit --base that holds the marker is refused" 1 "WITNESS REFUSED: R3 the marker is already in a.txt at base $(head7 "$R" "$C1")" -- bash "$WS" register --root "$R" --id zz5-b --ticket ZZ-5 --file a.txt --marker 'the ZZ5 fix line' --base "$C1"
t "R3 control: an explicit --base from before the fix accepts the same marker" 0 "WITNESS REGISTERED: zz5-b (ZZ-5) a.txt, base $(head7 "$R" "$C0")" -- bash "$WS" register --root "$R" --id zz5-b --ticket ZZ-5 --file a.txt --marker 'the ZZ5 fix line' --base "$C0"
ts "R3: a ticket no commit names has no derived base and asks for --base" 2 "pass --base <rev>" -- bash "$WS" register --root "$R" --id zz9 --ticket ZZ-9 --file a.txt --marker 'the ZZ5 fix line'
mkrepo "$W/r4"; printf 'start\n' > "$W/r4/a.txt"; save "$W/r4" "scaffold"
printf 'start\nlong key line\n' > "$W/r4/a.txt"; save "$W/r4" "fix(zz-55): the longer key"
ts "R3: a ticket key that is only the prefix of the key a commit names (ZZ-5 in zz-55) names no commit" 2 "pass --base <rev>" -- bash "$WS" register --root "$W/r4" --id zz-short --ticket ZZ-5 --file a.txt --marker 'long key line'
t "R3 control: the full key (ZZ-55) does name that commit" 0 "WITNESS REGISTERED: zz-long (ZZ-55) a.txt, base $(head7 "$W/r4" HEAD~1)" -- bash "$WS" register --root "$W/r4" --id zz-long --ticket ZZ-55 --file a.txt --marker 'long key line'
ts "R3: a --base that is not a commit exits 2" 2 "--base nosuchrev is not a commit" -- bash "$WS" register --root "$R" --id zz5-c --ticket ZZ-5 --file a.txt --marker 'the ZZ5 fix line' --base nosuchrev
mkrepo "$W/r3"; printf 'first\n' > "$W/r3/a.txt"; save "$W/r3" "feat(zz-3): the first commit names the ticket"
ts "R3: a ticket whose first commit is the root has nothing before it and is refused" 1 "WITNESS REFUSED: R3 the first commit that names ZZ-3 is the root commit" -- bash "$WS" register --root "$W/r3" --id zz3 --ticket ZZ-3 --file a.txt --marker 'first'

# R4: the marker is absent at the base, but a later commit that names another ticket added it.
mkrepo "$W/r5"; printf 'start\n' > "$W/r5/a.txt"; save "$W/r5" "scaffold"
printf 'start\nother\n' > "$W/r5/a.txt"; save "$W/r5" "fix(zz-7): something else"
printf 'start\nother\nlate marker\n' > "$W/r5/a.txt"; save "$W/r5" "fix(zz-8): adds the marker"
ts "R4: a marker another ticket's commit added is refused for this ticket" 1 "WITNESS REFUSED: R4 no commit naming ZZ-7 added the marker to a.txt after base $(head7 "$W/r5" HEAD~2)" -- bash "$WS" register --root "$W/r5" --id zz7 --ticket ZZ-7 --file a.txt --marker 'late marker'
t "R4 control: the ticket whose commit added it registers the same marker" 0 "WITNESS REGISTERED: zz8 (ZZ-8) a.txt, base $(head7 "$W/r5" HEAD~1)" -- bash "$WS" register --root "$W/r5" --id zz8 --ticket ZZ-8 --file a.txt --marker 'late marker'
ts "R4: an explicit --base does not skip it" 1 "WITNESS REFUSED: R4 no commit naming ZZ-7 added the marker" -- bash "$WS" register --root "$W/r5" --id zz7b --ticket ZZ-7 --file a.txt --marker 'late marker' --base "$(git -C "$W/r5" rev-parse HEAD~2)"
mkrepo "$W/r6"; printf 'target\n' > "$W/r6/real.txt"; ln -s real.txt "$W/r6/link.txt"; save "$W/r6" "feat(zz-6): a link"
ts "R1: a symlinked file is refused at register" 1 "WITNESS REFUSED: R1 link.txt is a symlink" -- bash "$WS" register --root "$W/r6" --id zz6 --ticket ZZ-6 --file link.txt --marker 'real.txt'

ts "an id already registered is refused" 1 "WITNESS REFUSED: id zz5-guard is already registered or retired" -- bash "$WS" register --root "$R" --id zz5-guard --ticket ZZ-5 --file a.txt --marker 'later'
ts "register without a marker is a usage error" 2 "register needs --id, --ticket, --file and --marker" -- bash "$WS" register --root "$R" --id q --ticket ZZ-5 --file a.txt
ts "a file path that climbs out of the repository is a usage error" 2 "--file '../x' must be a path inside the repository" -- bash "$WS" register --root "$R" --id q --ticket ZZ-5 --file ../x --marker m
ts "a ticket that is not a key is a usage error" 2 "--ticket 'five' must be a key like MC-193" -- bash "$WS" register --root "$R" --id q --ticket five --file a.txt --marker m
mkdir -p "$W/nogit"; ts "a folder that is not a repository exits 2" 2 "is not a git repository with a commit" -- bash "$WS" register --root "$W/nogit" --id q --ticket ZZ-5 --file a.txt --marker m

# --- retire
cp "$R/witness.json" "$W/before-retire.json"
t "retire without a reason is a usage error" 2 "usage: retire needs --id and --reason (tools/witness.sh verify | register --id <id> --ticket <KEY-n> --file <path> --marker <text> [--desc <text>] [--base <rev>] | retire --id <id> --reason <text>   (each takes --root <dir>))" -- bash "$WS" retire --root "$R" --id zz5-guard
cmp -s "$R/witness.json" "$W/before-retire.json"; rc=$?
eq "a retire that was refused leaves the registry as it was" "0" "$rc"
ts "retiring an id that is not registered is refused" 1 "WITNESS REFUSED: no registered fix with id nope" -- bash "$WS" retire --root "$R" --id nope --reason "x"
# a break the verify run names, then retired: the same break no longer fails the run
printf 'legacy guard text\nplain\nlater\n' > "$R/a.txt"
t "before retire, the removed marker is red" 1 "RED: zz5-guard (ZZ-5) a.txt: marker absent" -- bash "$WS" verify --root "$R"
t "retire moves the fix out of the registry and prints the reason" 0 "WITNESS RETIRED: zz5-guard (reworded in ZZ-12)" -- bash "$WS" retire --root "$R" --id zz5-guard --reason "reworded in ZZ-12"
tx "NEGATIVE CONTROL: after retire, verify no longer names the fix" 1 "zz5-guard" -- bash "$WS" verify --root "$R"
eq "the retired fix leaves the fixes list" "false" "$(jq '[.fixes[].id] | index("zz5-guard") != null' "$R/witness.json")"
eq "the retired fix is kept with its reason" "zz5-guard reworded in ZZ-12" "$(jq -r '.retired[0] | "\(.id) \(.reason)"' "$R/witness.json")"
eq "the retired fix carries a retiredOn date" "true" "$(jq '.retired[0].retiredOn | test("^[0-9]{4}-[0-9]{2}-[0-9]{2}$")' "$R/witness.json")"
eq "retire kept the marker and ticket of the fix it retired" "the ZZ5 fix line ZZ-5" "$(jq -r '.retired[0] | "\(.marker) \(.ticket)"' "$R/witness.json")"
mkdir -p "$W/dup"; printf '{"fixes": [{"id": "d-1", "ticket": "MC-1", "file": "a.txt", "marker": "m1"}, {"id": "d-1", "ticket": "MC-2", "file": "a.txt", "marker": "m2"}], "retired": []}\n' > "$W/dup/witness.json"
t "retire on a repeated id retires one row" 0 "WITNESS RETIRED: d-1 (twice)" -- bash "$WS" retire --root "$W/dup" --id d-1 --reason "twice"
eq "the first row of the repeated id was retired and the second kept" "m1 m2" "$(jq -r '"\(.retired[0].marker) \(.fixes[0].marker)"' "$W/dup/witness.json")"
eq "exactly one row stayed active" "1" "$(jq '.fixes | length' "$W/dup/witness.json")"
ts "a retired id cannot be registered again" 1 "WITNESS REFUSED: id zz5-guard is already registered or retired" -- bash "$WS" register --root "$R" --id zz5-guard --ticket ZZ-5 --file a.txt --marker 'later'

echo "witness tests: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

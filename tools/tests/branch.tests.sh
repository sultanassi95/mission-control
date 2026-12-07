#!/usr/bin/env bash
# Tests for tools/branch.sh. The script writes to git (fetch, switch -c), so
# every case runs against a real repository in a scratch folder: a bare
# origin and a fresh clone per case. Each case reads the output line, not only
# the exit status: a harness that died before reporting also exits non-zero.
# The exit status of every run is captured on the line that runs it.
# The scratch folder is made under $TMPDIR (BSD mktemp -d alone ignores it).
# Usage: bash tools/tests/branch.tests.sh
set -uo pipefail
# A repository variable inherited from the caller (a hook, a worktree session)
# would aim every call at the repository running this suite.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
BR="$HERE/../branch.sh"
W="$(mktemp -d "${TMPDIR:-/tmp}/branch-tests.XXXXXX")"; trap 'rm -rf "$W"' EXIT
case "$W" in "$ROOT"/*) echo "refusing to run: scratch folder $W is inside the repository under test" >&2; exit 2 ;; esac

# Commits and clones work on any machine, and no user or system git config
# (hooks, tracking defaults, init.defaultBranch) reaches the scratch repos.
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.test GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.test
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_CEILING_DIRECTORIES="$W"

ok() { echo "ok   - $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL - $1 ($2)"; FAIL=$((FAIL+1)); }

# t <name> <want exit> <a whole output line that must be present> -- <command...>
t() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && printf '%s\n' "$out" | grep -qxF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and the line \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
# tx <name> <want exit> <a line that must be absent> -- <command...>: a failed run must not print the OK line.
tx() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && ! printf '%s\n' "$out" | grep -qF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and no \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
# ts <name> <want exit> <text a line must contain> -- <command...>: for a line that carries git's own wording.
ts() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && printf '%s\n' "$out" | grep -qF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and a line holding \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
# eq <name> <want> <got>
eq() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "want \"$2\", got \"$3\""; fi; }

ORIGIN="$W/origin.git"; SEED="$W/seed"
git -c init.defaultBranch=main init -q --bare "$ORIGIN"
git -c init.defaultBranch=main init -q "$SEED"
git -C "$SEED" remote add origin "$ORIGIN"
echo one > "$SEED/a.txt"; git -C "$SEED" add a.txt; git -C "$SEED" commit -q -m "one"
git -C "$SEED" push -q origin main
git -C "$SEED" switch -q -c other-src
echo two > "$SEED/b.txt"; git -C "$SEED" add b.txt; git -C "$SEED" commit -q -m "two"
git -C "$SEED" push -q origin other-src:other

# clone: a fresh working clone of origin on main; prints its path.
# The folder is made by mktemp, never by a counter: a clone taken inside $( ) cannot advance a counter.
clone() { local d; d="$(mktemp -d "$W/c.XXXXXX")"; git clone -q "$ORIGIN" "$d" 2>/dev/null; git -C "$d" switch -q main 2>/dev/null; echo "$d"; }
branches() { git -C "$1" branch --format='%(refname:short)' | sort | tr '\n' ' '; }

# --- create
C="$(clone)"
t "clean create prints the proof line and exits 0" 0 "BRANCH OK: feat/t-1-x off origin/main, upstream: none" -- bash "$BR" feat/t-1-x --repo "$C"
eq "clean create leaves the new branch checked out" "feat/t-1-x" "$(git -C "$C" branch --show-current)"
git -C "$C" rev-parse --abbrev-ref '@{upstream}' >/dev/null 2>&1; rc=$?
eq "clean create tracks nothing (git has no upstream for it)" "128" "$rc"
eq "clean create starts at origin/main" "$(git -C "$C" rev-parse origin/main)" "$(git -C "$C" rev-parse HEAD)"
t "--prove on that branch exits 0 with the prove line" 0 "BRANCH OK: feat/t-1-x, upstream: none, checked against base main" -- bash "$BR" --prove --repo "$C"
tx "the prove line never claims the branch is off a base" 0 "off origin/" -- bash "$BR" --prove --repo "$C"
t "--prove with the checked-out branch's own name is the same run" 0 "BRANCH OK: feat/t-1-x, upstream: none, checked against base main" -- bash "$BR" feat/t-1-x --prove --repo "$C"
t "an epic branch is accepted as a type" 0 "BRANCH OK: epic/mc-9-feature off origin/main, upstream: none" -- bash "$BR" epic/mc-9-feature --repo "$(clone)"
t "a bare issue number is a key" 0 "BRANCH OK: fix/214-x off origin/main, upstream: none" -- bash "$BR" fix/214-x --repo "$(clone)"

# --- base
C="$(clone)"
t "--base other creates off origin/other" 0 "BRANCH OK: feat/t-2-y off origin/other, upstream: none" -- bash "$BR" feat/t-2-y --base other --repo "$C"
eq "the --base branch starts at origin/other's commit" "$(git -C "$C" rev-parse origin/other)" "$(git -C "$C" rev-parse HEAD)"
if [ "$(git -C "$C" rev-parse origin/other)" != "$(git -C "$C" rev-parse origin/main)" ]; then ok "origin/other differs from origin/main, so the base case can tell them apart"
else bad "origin/other differs from origin/main, so the base case can tell them apart" "the two commits are equal"; fi

# --- dirty tree
C="$(clone)"; echo changed >> "$C/a.txt"; BEFORE="$(branches "$C")"
t "dirty tree exits 3 and names the path" 3 "a.txt" -- bash "$BR" feat/t-3-z --repo "$C"
t "dirty tree prints the count" 3 "DIRTY TREE: 1 path(s), nothing changed" -- bash "$BR" feat/t-3-z --repo "$C"
eq "dirty tree creates no branch" "$BEFORE" "$(branches "$C")"
eq "dirty tree leaves the file modified, not stashed" " M a.txt" "$(git -C "$C" status --porcelain)"
eq "dirty tree leaves the stash empty" "0" "$(git -C "$C" stash list | wc -l | tr -d ' ')"
echo new > "$C/untracked.txt"
t "an untracked file counts in the inventory" 3 "DIRTY TREE: 2 path(s), nothing changed" -- bash "$BR" feat/t-3-z --repo "$C"
t "the untracked path is listed" 3 "untracked.txt" -- bash "$BR" feat/t-3-z --repo "$C"
t "--prove does not stop at a dirty tree" 0 "BRANCH OK: main, upstream: origin/main, checked against base other" -- bash "$BR" --prove --base other --repo "$C"

# --- the upstream proof
C="$(clone)"; git -C "$C" switch -q -c ctl; git -C "$C" branch -q --set-upstream-to=origin/main
t "NEGATIVE CONTROL: an upstream on the base exits 4 naming origin/main" 4 "BRANCH REFUSED: ctl tracks origin/main; re-point it before any work" -- bash "$BR" --prove --base main --repo "$C"
t "the refusal reads the given base: the same upstream is fine against --base other" 0 "BRANCH OK: ctl, upstream: origin/main, checked against base other" -- bash "$BR" --prove --base other --repo "$C"
git -C "$C" branch -q --set-upstream-to=origin/other
t "an upstream that is not the base is allowed and printed" 0 "BRANCH OK: ctl, upstream: origin/other, checked against base main" -- bash "$BR" --prove --base main --repo "$C"
git -C "$C" switch -q -c loc --no-track main; git -C "$C" branch -q --set-upstream-to=main
t "NEGATIVE CONTROL: an upstream on the local base branch exits 4 too" 4 "BRANCH REFUSED: loc tracks main; re-point it before any work" -- bash "$BR" --prove --base main --repo "$C"
git -C "$C" switch -q --detach
t "--prove on a detached HEAD exits 2" 2 "usage: --prove needs a branch checked out in $C, not a detached HEAD" -- bash "$BR" --prove --repo "$C"

# --- usage and refusals
C="$(clone)"; BEFORE="$(branches "$C")"
t "NEGATIVE CONTROL: type feature/ is not a type, exit 2" 2 "usage: 'feature/x' is not <type>/<key>-<slug> with type fix|feat|chore|refactor|docs|test|epic and a key like tick-214 or 214" -- bash "$BR" feature/x --repo "$C"
t "NEGATIVE CONTROL: fix/no-slug has no key and slug, exit 2" 2 "usage: 'fix/no-slug' is not <type>/<key>-<slug> with type fix|feat|chore|refactor|docs|test|epic and a key like tick-214 or 214" -- bash "$BR" fix/no-slug --repo "$C"
tx "an uppercase key is not accepted, exit 2" 2 "BRANCH OK" -- bash "$BR" feat/T-1-x --repo "$C"
t "no name without --prove exits 2" 2 "usage: tools/branch.sh <type>/<key>-<slug> --repo <path> [--base <branch>] | tools/branch.sh [<name>] --repo <path> --prove [--base <branch>]" -- bash "$BR" --repo "$C"
tx "an unknown option exits 2" 2 "BRANCH OK" -- bash "$BR" feat/t-4-a --nope --repo "$C"
eq "a refused name creates no branch" "$BEFORE" "$(branches "$C")"
mkdir "$W/noorigin"; git -c init.defaultBranch=main init -q "$W/noorigin"
t "a repository with no origin exits 2" 2 "usage: $W/noorigin has no remote named origin" -- bash "$BR" feat/t-5-b --repo "$W/noorigin"
mkdir "$W/plain"
t "a folder that is not a repository exits 2" 2 "usage: $W/plain is not a git repository" -- bash "$BR" feat/t-5-b --repo "$W/plain"

# --- the upstream proof reads the branch's own config
C="$(clone)"; git -C "$C" switch -q -c ctl
git -C "$C" config branch.ctl.remote origin; git -C "$C" config branch.ctl.merge refs/heads/main
git -C "$C" update-ref -d refs/remotes/origin/main
git -C "$C" rev-parse --abbrev-ref '@{upstream}' >/dev/null 2>&1; rc=$?
if [ "$rc" -ne 0 ]; then ok "the control's remote-tracking ref is gone, so rev-parse alone cannot read the upstream"
else bad "the control's remote-tracking ref is gone, so rev-parse alone cannot read the upstream" "rev-parse still resolved it"; fi
t "NEGATIVE CONTROL: a merge ref on the base is refused even with the remote-tracking ref deleted" 4 "BRANCH REFUSED: ctl tracks origin/main; re-point it before any work" -- bash "$BR" --prove --base main --repo "$C"
git -C "$C" config branch.ctl.remote upstream-elsewhere
t "NEGATIVE CONTROL: a merge ref on the base is refused whatever the remote" 4 "BRANCH REFUSED: ctl tracks upstream-elsewhere/main; re-point it before any work" -- bash "$BR" --prove --base main --repo "$C"
git -C "$C" config branch.ctl.remote origin; git -C "$C" config branch.ctl.merge refs/heads/zzz
ts "an upstream git cannot read exits 2 with git's first line" 2 "BRANCH FAILED: upstream unreadable for ctl: " -- bash "$BR" --prove --base main --repo "$C"
git -C "$C" config --unset branch.ctl.merge; git -C "$C" config --unset branch.ctl.remote
t "no upstream and no merge ref is the green case" 0 "BRANCH OK: ctl, upstream: none, checked against base main" -- bash "$BR" --prove --base main --repo "$C"
git -C "$C" switch -q -c named-wrong
t "--prove given another branch's name exits 2" 2 "BRANCH FAILED: --prove was given feat/a-1-x but named-wrong is checked out" -- bash "$BR" feat/a-1-x --prove --repo "$C"
SHIM="$W/shim"; mkdir "$SHIM"
# A git that, after the script's switch -c, gives the new branch the base as upstream: the one way a create can end refused.
printf '%s\n' '#!/bin/sh' "REAL=\"$(command -v git)\"" '"$REAL" "$@"; rc=$?' \
  'case " $* " in *" switch -c "*) "$REAL" -C "$2" branch --set-upstream-to=origin/main >/dev/null 2>&1 ;; esac' 'exit $rc' > "$SHIM/git"
chmod +x "$SHIM/git"
t "NEGATIVE CONTROL: a create that ends tracking the base exits 4 and says it is checked out" 4 "BRANCH REFUSED: feat/t-8-s tracks origin/main (checked out); re-point it before any work" -- env PATH="$SHIM:$PATH" bash "$BR" feat/t-8-s --repo "$(clone)"

# --- required --repo, base validation, inherited git variables
C="$(clone)"
t "a create without --repo exits 2 with the usage line" 2 "usage: --repo is required (tools/branch.sh <type>/<key>-<slug> --repo <path> [--base <branch>] | tools/branch.sh [<name>] --repo <path> --prove [--base <branch>])" -- bash "$BR" feat/t-9-r
t "--prove without --repo exits 2 with the usage line" 2 "usage: --repo is required (tools/branch.sh <type>/<key>-<slug> --repo <path> [--base <branch>] | tools/branch.sh [<name>] --repo <path> --prove [--base <branch>])" -- bash "$BR" --prove
BEFORE="$(git -C "$C" branch --show-current)"
tx "--base -x exits 2" 2 "BRANCH OK" -- bash "$BR" feat/t-9-b --base -x --repo "$C"
tx "--base main~5 exits 2 (not a branch name)" 2 "BRANCH OK" -- bash "$BR" feat/t-9-b --base 'main~5' --repo "$C"
tx "--base HEAD exits 2 (not a plain branch)" 2 "BRANCH OK" -- bash "$BR" feat/t-9-b --base HEAD --repo "$C"
tx "--base refs/heads/main exits 2 (not a plain branch)" 2 "BRANCH OK" -- bash "$BR" feat/t-9-b --base refs/heads/main --repo "$C"
# --- the two independent gates on the proof, and a merge key that cannot be read
C="$(clone)"; git -C "$C" switch -q -c short; git -C "$C" config branch.short.remote origin; git -C "$C" config branch.short.merge main
t "NEGATIVE CONTROL: a merge ref written in shorthand (main, not refs/heads/main) is refused" 4 "BRANCH REFUSED: short tracks origin/main; re-point it before any work" -- bash "$BR" --prove --base main --repo "$C"
C="$(clone)"; git -C "$C" switch -q -c multi; git -C "$C" config branch.multi.remote origin; git -C "$C" config --add branch.multi.merge refs/heads/other; git -C "$C" config --add branch.multi.merge refs/heads/main
t "a merge key with two values is unreadable, exit 2, never a pass" 2 "BRANCH FAILED: upstream unreadable for multi: branch.multi.merge has more than one value" -- bash "$BR" --prove --base main --repo "$C"
C="$(clone)"; git -C "$C" switch -q -c resolved; git -C "$C" branch -q --set-upstream-to=origin/main resolved; git -C "$C" config branch.resolved.merge refs/heads/elsewhere; git -C "$C" update-ref refs/remotes/origin/elsewhere refs/remotes/origin/main
t "the resolved-upstream gate: config says elsewhere but the proof still reads the resolved upstream" 0 "BRANCH OK: resolved, upstream: origin/elsewhere, checked against base main" -- bash "$BR" --prove --base main --repo "$C"
t "NEGATIVE CONTROL: the resolved-upstream gate refuses when the resolved upstream is the base" 4 "BRANCH REFUSED: resolved tracks origin/elsewhere; re-point it before any work" -- bash "$BR" --prove --base elsewhere --repo "$C"
C="$(clone)"
tx "--base '@{-1}' exits 2 (no reflog expansion)" 2 "BRANCH OK" -- bash "$BR" feat/t-9-b --base '@{-1}' --repo "$C"
eq "a refused base changes nothing" "$BEFORE" "$(git -C "$C" branch --show-current)"
D="$(clone)"
t "an inherited GIT_DIR does not redirect the script" 0 "BRANCH OK: feat/t-9-g off origin/main, upstream: none" -- env GIT_DIR="$D/.git" GIT_WORK_TREE="$D" bash "$BR" feat/t-9-g --repo "$C"
eq "the inherited GIT_DIR's repository is untouched" "main" "$(git -C "$D" branch --show-current)"
eq "the --repo repository got the branch" "feat/t-9-g" "$(git -C "$C" branch --show-current)"

# --- failures that leave the checkout where it was
C="$(clone)"; git -C "$C" remote set-url origin "$W/missing.git"
t "a failed fetch prints BRANCH FAILED and exits 2" 2 "BRANCH FAILED: git fetch origin failed in $C, nothing switched" -- bash "$BR" feat/t-10-f --repo "$C"
eq "a failed fetch leaves main checked out" "main" "$(git -C "$C" branch --show-current)"
tx "the dev-server notice waits for a successful fetch" 2 "switching" -- bash "$BR" feat/t-10-f --repo "$C"
C="$(clone)"
t "a base with no origin/<base> is named before any switch, exit 1" 1 "BRANCH FAILED: origin/nope not found after fetch, nothing switched" -- bash "$BR" feat/t-10-n --base nope --repo "$C"
eq "a refused switch leaves main checked out" "main" "$(git -C "$C" branch --show-current)"
t "a clean create prints the dev-server notice before the switch" 0 "switching $C: a watching dev server restarts now" -- bash "$BR" feat/t-10-s --repo "$C"

# --- an existing branch
C="$(clone)"; bash "$BR" feat/t-6-dup --repo "$C" >/dev/null 2>&1; rc=$?
eq "the first create of the name succeeds" "0" "$rc"
git -C "$C" switch -q main
t "an existing branch name exits 1 with the switch failure line" 1 "BRANCH FAILED: git switch -c feat/t-6-dup refused, still on main" -- bash "$BR" feat/t-6-dup --repo "$C"
tx "an existing branch name prints no OK line" 1 "BRANCH OK" -- bash "$BR" feat/t-6-dup --repo "$C"
eq "the failed create leaves main checked out" "main" "$(git -C "$C" branch --show-current)"

echo "branch tests: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

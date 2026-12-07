#!/usr/bin/env bash
# branch.sh - create the working branch off base with --no-track and print the
# upstream proof, or stop with the inventory. It runs the steps of
# mission-flow Phase 3 in order, so the upstream read is no longer left to
# memory (hard rule 8: a branch that tracks a deploy base turns a push into a
# release).
# Usage: tools/branch.sh <type>/<key>-<slug> --repo <path> [--base <branch>]
#        tools/branch.sh [<name>] --repo <path> --prove [--base <branch>]
#   <type> is one of fix, feat, chore, refactor, docs, test, epic; <key> is a
#   lowercased ticket key (tick-214) or issue number (214). --repo is required:
#   a default of the current directory would be the portfolio repository when
#   the call runs from the workspace root. --base defaults to main. --prove
#   skips the create and checks the current branch's upstream against the base;
#   a name given with it must be the checked-out branch.
# Exit: 0 branch ok, or the proof passed
#   1 git refused the switch (BRANCH FAILED, the branch exists or origin/<base>
#     is missing); nothing changed
#   2 usage, not a git repository, no remote named origin, a detached HEAD in
#     --prove, a name that is not the checked-out branch in --prove, a failed
#     fetch, or an upstream that could not be read
#   3 dirty tree, the paths printed, nothing changed
#   4 the branch's upstream is the base (by its merge config or by the resolved
#     upstream, two independent gates)
# It never re-points an upstream and never stashes: it reports, the flow corrects.
set -uo pipefail
# An inherited repository variable wins over git -C and would aim every call
# below at another repository.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR \
  GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_CONFIG GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT
for v in $(env | sed -n 's/^\(GIT_CONFIG_\(KEY\|VALUE\)_[0-9]*\)=.*/\1/p'); do unset "$v"; done

TYPES='fix|feat|chore|refactor|docs|test|epic'
NAME_RE="^($TYPES)/([a-z][a-z0-9]*-[0-9]+|[0-9]+)-[a-z0-9]+(-[a-z0-9]+)*$"
USAGE="tools/branch.sh <type>/<key>-<slug> --repo <path> [--base <branch>] | tools/branch.sh [<name>] --repo <path> --prove [--base <branch>]"

die_usage() { echo "usage: $1" >&2; exit 2; }

NAME=""; BASE="main"; REPO=""; PROVE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --base) [ $# -ge 2 ] && [ -n "$2" ] || die_usage "--base needs a branch name"; BASE="$2"; shift 2 ;;
    --repo) [ $# -ge 2 ] && [ -n "$2" ] || die_usage "--repo needs a path"; REPO="$2"; shift 2 ;;
    --prove) PROVE=1; shift ;;
    -h|--help) echo "usage: $USAGE"; exit 0 ;;
    -*) die_usage "unknown option $1 ($USAGE)" ;;
    *) [ -z "$NAME" ] || die_usage "one branch name only ($USAGE)"; NAME="$1"; shift ;;
  esac
done

[ -n "$REPO" ] || die_usage "--repo is required ($USAGE)"
case "$BASE" in -*|*'@{'*|HEAD|refs/*|heads/*|remotes/*) die_usage "--base must name a plain branch, got $BASE" ;; esac
git check-ref-format --branch "$BASE" >/dev/null 2>&1; rc=$?
[ "$rc" -eq 0 ] || die_usage "--base '$BASE' is not a valid branch name"
if [ -n "$NAME" ] && ! [[ $NAME =~ $NAME_RE ]]; then
  die_usage "'$NAME' is not <type>/<key>-<slug> with type $TYPES and a key like tick-214 or 214"
fi
[ "$PROVE" -eq 1 ] || [ -n "$NAME" ] || die_usage "$USAGE"

g() { git -C "$REPO" "$@"; }

g rev-parse --git-dir >/dev/null 2>&1; rc=$?
[ "$rc" -eq 0 ] || die_usage "$REPO is not a git repository"
g remote get-url origin >/dev/null 2>&1; rc=$?
[ "$rc" -eq 0 ] || die_usage "$REPO has no remote named origin"

if [ "$PROVE" -eq 0 ]; then
  DIRTY="$(g status --porcelain --untracked-files=normal)"
  if [ -n "$DIRTY" ]; then
    COUNT="$(printf '%s\n' "$DIRTY" | wc -l | tr -d ' ')"
    echo "DIRTY TREE: $COUNT path(s), nothing changed"
    printf '%s\n' "$DIRTY" | sed 's/^...//'
    exit 3
  fi
  g fetch origin; rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "BRANCH FAILED: git fetch origin failed in $REPO, nothing switched"
    exit 2
  fi
  g rev-parse --verify --quiet "refs/remotes/origin/$BASE" >/dev/null; rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "BRANCH FAILED: origin/$BASE not found after fetch, nothing switched"
    exit 1
  fi
  echo "switching $REPO: a watching dev server restarts now"
  g switch -c "$NAME" --no-track "origin/$BASE"; rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "BRANCH FAILED: git switch -c $NAME refused, still on $(g branch --show-current)"
    exit 1
  fi
  SUFFIX=" (checked out)"
else
  CURRENT="$(g branch --show-current)"
  [ -n "$CURRENT" ] || die_usage "--prove needs a branch checked out in $REPO, not a detached HEAD"
  if [ -n "$NAME" ] && [ "$NAME" != "$CURRENT" ]; then
    echo "BRANCH FAILED: --prove was given $NAME but $CURRENT is checked out"
    exit 2
  fi
  NAME="$CURRENT"
  SUFFIX=""
fi

# The proof fails closed. The branch's own config decides the refusal: a merge
# ref equal to the base is refused whatever the remote, and whether or not the
# remote-tracking ref still exists to be read.
unreadable() { echo "BRANCH FAILED: upstream unreadable for $NAME: $1"; exit 2; }
MERGES="$(g config --get-all "branch.$NAME.merge" 2>/dev/null)"; mrc=$?
[ "$mrc" -eq 0 ] || [ "$mrc" -eq 1 ] || unreadable "branch.$NAME.merge could not be read (git config exit $mrc)"
[ "$(printf '%s\n' "$MERGES" | grep -c .)" -le 1 ] || unreadable "branch.$NAME.merge has more than one value"
MERGE="$MERGES"
REMOTE="$(g config --get "branch.$NAME.remote" 2>/dev/null)"
case "$MERGE" in
  "refs/heads/$BASE"|"heads/$BASE"|"$BASE")
    if [ "$REMOTE" = "." ]; then TRACKED="$BASE"; else TRACKED="${REMOTE:-origin}/$BASE"; fi
    echo "BRANCH REFUSED: $NAME tracks $TRACKED$SUFFIX; re-point it before any work"
    exit 4 ;;
esac
UP="$(LC_ALL=C git -C "$REPO" rev-parse --abbrev-ref '@{upstream}' 2>&1)"; rc=$?
if [ "$rc" -ne 0 ]; then
  # No upstream is the green case only when no merge ref is configured either.
  case "$UP" in
    *"no upstream configured"*)
      [ -z "$MERGE" ] || unreadable "branch.$NAME.merge is $MERGE but git reports no upstream"
      UP="" ;;
    *) unreadable "${UP%%$'\n'*}" ;;
  esac
fi
# A second, independent gate on the resolved upstream, whatever the config said.
case "$UP" in
  "origin/$BASE"|"$BASE")
    echo "BRANCH REFUSED: $NAME tracks $UP$SUFFIX; re-point it before any work"
    exit 4 ;;
esac
if [ "$PROVE" -eq 1 ]; then
  echo "BRANCH OK: $NAME, upstream: ${UP:-none}, checked against base $BASE"
else
  echo "BRANCH OK: $NAME off origin/$BASE, upstream: ${UP:-none}"
fi
exit 0

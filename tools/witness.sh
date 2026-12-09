#!/usr/bin/env bash
# witness.sh - a registry of shipped fixes, each a marker (a file and a text
# that must stay present), so a later refactor that deletes a fix goes red.
# Usage: tools/witness.sh verify   [--root <dir>]
#        tools/witness.sh register --id <id> --ticket <KEY-n> --file <path> --marker <text>
#                                  [--desc <text>] [--base <rev>] [--root <dir>]
#        tools/witness.sh retire   --id <id> --reason <text> [--root <dir>]
# Exit: 0 clean or done, 1 a fix is red or a registration is refused, 2 usage or cannot run.
# The registry is witness.json at --root (default: this script's repository).
# Verbs, refusals, output lines and the schema: tools/README.md#witness.
set -uo pipefail
# An inherited repository variable wins over git -C and would aim every call
# below at another repository.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR \
  GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_CONFIG GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT
for v in $(env | sed -En 's/^(GIT_CONFIG_(KEY|VALUE)_[0-9]+)=.*/\1/p'); do unset "$v"; done

USAGE="tools/witness.sh verify | register --id <id> --ticket <KEY-n> --file <path> --marker <text> [--desc <text>] [--base <rev>] | retire --id <id> --reason <text>   (each takes --root <dir>)"
die_usage() { echo "usage: $1" >&2; exit 2; }

VERB="${1:-}"
case "$VERB" in
  verify|register|retire) shift ;;
  -h|--help) echo "usage: $USAGE"; exit 0 ;;
  *) die_usage "$USAGE" ;;
esac

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ID=""; TICKET=""; FILE=""; MARKER=""; DESC=""; BASE=""; REASON=""
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) echo "usage: $USAGE"; exit 0 ;;
    --root|--id|--ticket|--file|--marker|--desc|--base|--reason)
      [ $# -ge 2 ] || die_usage "$1 needs a value ($USAGE)"
      case "$1" in
        --root) ROOT="$2" ;;   --id) ID="$2" ;;        --ticket) TICKET="$2" ;;
        --file) FILE="$2" ;;   --marker) MARKER="$2" ;; --desc) DESC="$2" ;;
        --base) BASE="$2" ;;   --reason) REASON="$2" ;;
      esac
      shift 2 ;;
    *) die_usage "unknown argument $1 ($USAGE)" ;;
  esac
done

command -v jq >/dev/null 2>&1 || { echo "WITNESS CANNOT RUN: jq is required and not on PATH"; exit 2; }
ROOT="$(cd "$ROOT" 2>/dev/null && pwd)" || die_usage "--root is not a readable directory"
REG="$ROOT/witness.json"

# bad_file <path>: a registered file is a relative path inside the root.
bad_file() { case "$1" in "" | /* | -* | .. | ../* | */.. | */../*) return 0 ;; esac; return 1; }
# occurrences <marker>: how many times the marker's text occurs in the stdin text.
occurrences() { grep -aoF -- "$1" | wc -l | tr -d ' '; }

# load_registry: the registry must be readable JSON with a fixes array.
load_registry() {
  [ -f "$REG" ] || { echo "WITNESS CANNOT RUN: no $REG"; exit 2; }
  jq -e '(.fixes | type) == "array"' "$REG" >/dev/null 2>&1; rc=$?
  [ "$rc" -eq 0 ] || { echo "WITNESS CANNOT RUN: $REG is not JSON with a fixes array"; exit 2; }
}

# write_registry <jq filter> [jq args...]: rewrites the registry through jq, whole or not at all.
write_registry() {
  local filter="$1" tmp; shift
  tmp="$(mktemp "$ROOT/.witness.XXXXXX")" || { echo "WITNESS CANNOT RUN: cannot write beside $REG"; exit 2; }
  jq "$@" "$filter" "$REG" > "$tmp"; rc=$?
  if [ "$rc" -ne 0 ]; then rm -f "$tmp"; echo "WITNESS CANNOT RUN: jq failed on $REG"; exit 2; fi
  mv "$tmp" "$REG"
}

verify() {
  load_registry
  local n i id ticket file marker count shape dups red=0
  n="$(jq '.fixes | length' "$REG")"
  if [ "$n" -eq 0 ]; then echo "WITNESS CANNOT RUN: no fixes registered in $REG, nothing verified"; exit 2; fi
  field() { jq -r --argjson i "$i" ".fixes[\$i].$1 // \"\" | tostring" "$REG" 2>/dev/null; }
  dups="$(jq -r '[.fixes[] | (.id? | strings)] | group_by(.) | map(select(length > 1) | .[0]) | .[]' "$REG")"
  for ((i = 0; i < n; i++)); do
    id="$(field id)"; ticket="$(field ticket)"; file="$(field file)"; marker="$(field marker)"
    shape="$(jq -r --argjson i "$i" '.fixes[$i] | if type == "object" and ([.id, .ticket, .file, .marker] | all(type == "string")) then "ok" else "no" end' "$REG")"
    if [ "$shape" != ok ] || [ -z "$id" ] || [ -z "$ticket" ] || [ -z "$marker" ] || bad_file "$file" || [[ $marker == *$'\n'* ]]; then
      echo "RED: ${id:-fix $((i + 1))} (${ticket:-no ticket}) malformed entry: it needs a string id, ticket, one-line marker and relative file"
      red=$((red + 1)); continue
    fi
    if [ -n "$dups" ] && printf '%s\n' "$dups" | grep -qxF -- "$id"; then
      echo "RED: $id ($ticket) $file: repeated id, each fix needs its own"; red=$((red + 1)); continue
    fi
    if [ -L "$ROOT/$file" ]; then
      echo "RED: $id ($ticket) $file: SYMLINK, a registered file is a regular file inside the repository"; red=$((red + 1)); continue
    fi
    if [ ! -f "$ROOT/$file" ]; then
      echo "RED: $id ($ticket) $file: MISSING FILE"; red=$((red + 1)); continue
    fi
    count="$(occurrences "$marker" 2>/dev/null < "$ROOT/$file")"
    if ! [[ $count =~ ^[0-9]+$ ]]; then
      echo "RED: $id ($ticket) $file: UNREADABLE, the marker could not be counted"; red=$((red + 1))
    elif [ "$count" -eq 0 ]; then
      echo "RED: $id ($ticket) $file: marker absent"; red=$((red + 1))
    else
      echo "GREEN: $id ($ticket) $file"
    fi
  done
  if [ "$red" -gt 0 ]; then echo "WITNESS FAILED: $red of $n fixes red"; exit 1; fi
  echo "WITNESS CLEAN: $n fixes present"
}

g() { git -C "$ROOT" "$@"; }
# fold_case <text>: each letter as a [xX] pair, so an ERE matches either case.
fold_case() { local s="$1" out="" c i
  for ((i = 0; i < ${#s}; i++)); do c="${s:i:1}"
    case "$c" in [A-Za-z]) out="$out[$(printf %s "$c" | tr a-z A-Z)$(printf %s "$c" | tr A-Z a-z)]" ;; *) out="$out$c" ;; esac
  done; printf %s "$out"; }
refuse() { echo "WITNESS REFUSED: $1"; exit 1; }

register() {
  [ -n "$ID" ] && [ -n "$TICKET" ] && [ -n "$FILE" ] && [ -n "$MARKER" ] || die_usage "register needs --id, --ticket, --file and --marker ($USAGE)"
  [[ $ID =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || die_usage "--id '$ID' must be letters, digits, dot, underscore or dash"
  [[ $TICKET =~ ^[A-Za-z][A-Za-z0-9]*-[0-9]+$ ]] || die_usage "--ticket '$TICKET' must be a key like MC-193"
  bad_file "$FILE" && die_usage "--file '$FILE' must be a path inside the repository, relative, with no .. segment"
  [[ $MARKER == *$'\n'* ]] && die_usage "--marker must be one line"
  local count base intro
  # the ticket key as a word: ZZ-5 names zz-5 and (zz-5), never zz-55
  # (case is folded in the pattern, because -i would fold the -S marker match too)
  local KEYRE="(^|[^A-Za-z0-9])$(fold_case "$TICKET")([^0-9]|\$)"
  g rev-parse --verify -q 'HEAD^{commit}' >/dev/null 2>&1; rc=$?
  [ "$rc" -eq 0 ] || { echo "WITNESS CANNOT RUN: $ROOT is not a git repository with a commit"; exit 2; }
  if [ -f "$REG" ]; then
    load_registry
    jq -e --arg id "$ID" '([.fixes[].id] + [(.retired // [])[].id]) | index($id) == null' "$REG" >/dev/null 2>&1; rc=$?
    [ "$rc" -eq 0 ] || refuse "id $ID is already registered or retired, so a reworded fix takes a new id"
  fi

  [ ! -L "$ROOT/$FILE" ] || refuse "R1 $FILE is a symlink, and a registered file is a regular file inside the repository"
  # R1 and R2 read the committed file, so the registered marker is the one that shipped.
  g cat-file -e "HEAD:./$FILE" 2>/dev/null; rc=$?
  [ "$rc" -eq 0 ] || refuse "R1 $FILE is not in HEAD, so the marker cannot be present"
  count="$(g show "HEAD:./$FILE" | occurrences "$MARKER")"
  [ "$count" -ge 1 ] || refuse "R1 the marker is absent from $FILE at HEAD, so it does not describe what shipped"
  [ "$count" -le 1 ] || refuse "R2 the marker matches $count times in $FILE at HEAD, so an edit to another site leaves it green"

  # R3 needs a commit from before the fix. An explicit --base is used as given. Without
  # one the base is the parent of the oldest commit in HEAD's history whose message names
  # the ticket, which still exists after the fix was squashed into history.
  if [ -n "$BASE" ]; then
    base="$(g rev-parse --verify -q "$BASE^{commit}")" || { echo "WITNESS CANNOT RUN: --base $BASE is not a commit in $ROOT"; exit 2; }
    g merge-base --is-ancestor "$base" HEAD; rc=$?
    [ "$rc" -eq 0 ] || { echo "WITNESS CANNOT RUN: --base $BASE is not an ancestor of HEAD"; exit 2; }
  else
    intro="$(g log --topo-order --reverse -E --grep="$KEYRE" --format=%H)"
    intro="${intro%%$'\n'*}"
    [ -n "$intro" ] || { echo "WITNESS CANNOT RUN: no commit in this history names $TICKET (a squashed or shallow history?); pass --base <rev>"; exit 2; }
    base="$(g rev-parse --verify -q "$intro^")" || refuse "R3 the first commit that names $TICKET is the root commit, so nothing before it can show the fix added the marker"
  fi
  g cat-file -e "$base:./$FILE" 2>/dev/null; rc=$?
  if [ "$rc" -eq 0 ]; then
    count="$(g show "$base:./$FILE" | occurrences "$MARKER")"
    [ "$count" -eq 0 ] || refuse "R3 the marker is already in $FILE at base ${base:0:9}, so the fix did not add it"
  fi
  # R4: absent at the base is not enough, since any later ticket could have added it.
  # A commit that names this ticket must be the one that changed the marker's count in the file.
  intro="$(g log "$base..HEAD" -E --grep="$KEYRE" -S"$MARKER" --format=%H -- "$FILE")"
  [ -n "$intro" ] || refuse "R4 no commit naming $TICKET added the marker to $FILE after base ${base:0:9}, so the fix is not this ticket's"

  [ -f "$REG" ] || printf '{"version": 1, "fixes": [], "retired": []}\n' > "$REG"
  write_registry '.fixes += [{id: $id, ticket: $ticket, desc: $desc, file: $file, marker: $marker, addedOn: $on, artifact: "source", base: $base}]' \
    --arg id "$ID" --arg ticket "$TICKET" --arg desc "$DESC" --arg file "$FILE" --arg marker "$MARKER" --arg on "$(date +%F)" --arg base "$base"
  echo "WITNESS REGISTERED: $ID ($TICKET) $FILE, base ${base:0:9}"
}

retire() {
  [ -n "$ID" ] && [ -n "$REASON" ] || die_usage "retire needs --id and --reason ($USAGE)"
  load_registry
  jq -e --arg id "$ID" '[.fixes[].id] | index($id) != null' "$REG" >/dev/null 2>&1; rc=$?
  [ "$rc" -eq 0 ] || refuse "no registered fix with id $ID"
  # a repeated id retires its first row only; verify reports the repeat until the other is dealt with
  write_registry '(.fixes | map(.id) | index($id)) as $k | .fixes[$k] as $e | .fixes |= del(.[$k]) | .retired = ((.retired // []) + [$e + {retiredOn: $on, reason: $reason}])' \
    --arg id "$ID" --arg reason "$REASON" --arg on "$(date +%F)"
  echo "WITNESS RETIRED: $ID ($REASON)"
}

"$VERB"

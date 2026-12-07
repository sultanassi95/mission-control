#!/usr/bin/env bash
# gauntlet.sh - runs the commands of a repository's REVIEW.md, in the check
# form the table gives, and reports each exit status on its own line.
# Usage: bash <workspace>/tools/gauntlet.sh [<repo path>/REVIEW.md]
# Exit codes: 0 nothing failed, 1 a row failed, 2 nothing ran, no Commands
# table, or an unreadable file. Row classes, placeholders and output lines:
# tools/README.md#gauntlet.
set -uo pipefail

SPAN_RE='^`([^`]+)`'
LATER_RE='`([^`]+)`'
PH_RE='(\[MOD\]|<[^<>[:space:]]([^<>]*[^<>[:space:]])?>)'
US=$'\037'

# parse_rows <file>: one record per line of the first `## Commands` table,
# fields joined by the unit separator, a non-whitespace one so an empty cell
# survives `read`. ROW is a body row, BAD a row of the wrong shape, NOTE a
# line to print, NOSECTION a file with no Commands section. Lines inside a
# fenced block are never read; a fence opens on a run of three or more
# backticks or tildes (at most three spaces may lead it, a trailing CR is
# dropped) and closes on a bare run of the same character at least as long,
# the rule dod-check and record-check read by.
parse_rows() {
  awk '
    function trim(s) { gsub(/^[ \t]+|[ \t]+$/, "", s); return s }
    { line = $0; sub(/\r$/, "", line); ind = 0; run = 0
      while (substr(line, ind + 1, 1) == " ") ind++
      fc = substr(line, ind + 1, 1)
      if (ind <= 3 && (fc == "`" || fc == "~")) while (substr(line, ind + run + 1, 1) == fc) run++
      if (infence) { if (fc == mark && run >= width && substr(line, ind + run + 1) ~ /^[ \t]*$/) infence = 0; next }
      if (run >= 3) { infence = 1; mark = fc; width = run; next } }
    /^## / { hdr = 0; tbl = 0
      if ($0 ~ /^## Commands[ \t]*$/) {
        if (seen) { printf "NOTE\037second ## Commands section ignored at line %d\n", NR; insec = 0 }
        else { seen = insec = 1 }
      } else insec = 0
      next }
    !insec { next }
    /^(    |\t)[ \t]*\|/ { split($0, c, "|"); name = trim(c[2])
      printf "BAD\037%s\037\n", (name != "") ? name : "row " (++row); tbl = 0; second = 1; next }
    $0 !~ /^ ? ? ?\|/ { tbl = 0; next }
    /^ ? ? ?\|[ \t:|-]+$/ { next }
    { n = split($0, c, "|"); cols = n - 2; name = trim(c[2])
      if (!hdr) { hdr = cols; tbl = 1; next }
      if (!tbl) { tbl = 1; second = 1
        printf "BAD\037%s\037\n", (name != "") ? name : "row " (++row); next }
      row++
      if (second || cols != hdr) printf "BAD\037%s\037\n", (name != "") ? name : "row " row
      else printf "ROW\037%s\037%s\n", name, trim(c[3]) }
    END { if (!seen) print "NOSECTION" }
  ' "$1"
}

# fill_placeholders <command>: sets FILLED to the command with each
# placeholder replaced from GAUNTLET_<NAME>, and MISSING to the placeholders
# nothing supplied. One left-to-right pass, so a value that looks like a
# placeholder is never read again.
fill_placeholders() {
  local rest="$1" ph inner name var
  FILLED="" MISSING=""
  while [[ $rest =~ $PH_RE ]]; do
    ph="${BASH_REMATCH[1]}"; inner="${ph#[<[]}"; inner="${inner%[]>]}"
    name="$(printf '%s' "$inner" | tr '[:lower:]' '[:upper:]' | tr -cs 'A-Z0-9' '_')"
    name="${name#_}"; name="${name%_}"; var="GAUNTLET_$name"
    FILLED="$FILLED${rest%%"$ph"*}"; rest="${rest#*"$ph"}"
    if [ -n "${!var:-}" ]; then FILLED="$FILLED${!var}"
    else FILLED="$FILLED$ph"; MISSING="${MISSING:+$MISSING, }$ph"; fi
  done
  FILLED="$FILLED$rest"
}

# run_row <check> <command> <log> <rest of the cell>: names the row on stderr,
# runs the command from the REVIEW.md's folder with its output in the log,
# prints the status line, a note for a second span, and for a failing row the
# log path and its last 20 lines. Returns the command's status.
run_row() {
  local check="$1" cmd="$2" log="$3" after="$4" rc
  echo "running: $check" >&2
  (cd "$ROOT" && bash -c "$cmd" < /dev/null > "$log" 2>&1); rc=$?
  echo "$check: rc=$rc"
  if [[ $after =~ $LATER_RE ]]; then echo "$check: later span not run: ${BASH_REMATCH[1]}"; fi
  if [ "$rc" -ne 0 ]; then
    echo "  log: $log"
    tail -n 20 "$log" | sed 's/^/    /'
  fi
  return "$rc"
}

FILE="${1:-}"
if [ -z "$FILE" ]; then
  if [ -f REVIEW.md ]; then FILE=REVIEW.md
  else TOP="$(git rev-parse --show-toplevel 2>/dev/null)" && FILE="$TOP/REVIEW.md"; fi
fi
if [ -z "$FILE" ] || [ ! -r "$FILE" ] || [ -d "$FILE" ]; then
  echo "GAUNTLET: cannot read ${FILE:-REVIEW.md}"; exit 2
fi
ROOT="$(cd "$(dirname "$FILE")" && pwd)"
LOGDIR="$(mktemp -d "${TMPDIR:-/tmp}/gauntlet.XXXXXX")"
KEEP=0
trap '[ "$KEEP" -eq 1 ] || rm -rf "$LOGDIR"' EXIT

ROWS="$(parse_rows "$FILE")"
if [ "$ROWS" = "NOSECTION" ]; then echo "GAUNTLET: no ## Commands table in $FILE"; exit 2; fi

RAN=0 PASSED=0 FAILED=0 NOTRUN=() IDX=0
while IFS="$US" read -r kind check cell; do
  [ -n "$kind" ] || continue
  if [ "$kind" = "NOTE" ]; then echo "$check"; continue; fi
  IDX=$((IDX + 1))
  if [ "$kind" = "BAD" ]; then NOTRUN+=("$check: NOT RUN: row unparsed"); continue; fi
  case "$cell" in absent*) NOTRUN+=("$check: NOT RUN: absent"); continue ;; esac
  if [[ ! $cell =~ $SPAN_RE ]]; then NOTRUN+=("$check: NOT RUN: no command"); continue; fi
  span="${BASH_REMATCH[1]}"
  fill_placeholders "$span"
  if [ -n "$MISSING" ]; then NOTRUN+=("$check: NOT RUN: needs $MISSING"); continue; fi
  run_row "$check" "$FILLED" "$LOGDIR/$IDX.log" "${cell#"\`$span\`"}"; rc=$?
  RAN=$((RAN + 1))
  if [ "$rc" -eq 0 ]; then PASSED=$((PASSED + 1)); else FAILED=$((FAILED + 1)); KEEP=1; fi
done <<< "$ROWS"

for ((i = 0; i < ${#NOTRUN[@]}; i++)); do echo "${NOTRUN[$i]}"; done
echo "GAUNTLET: $RAN ran, $PASSED passed, $FAILED failed, ${#NOTRUN[@]} not run"
if [ "$RAN" -eq 0 ]; then echo "GAUNTLET: nothing ran"; exit 2; fi
[ "$FAILED" -eq 0 ]

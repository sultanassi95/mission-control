#!/usr/bin/env bash
# Tests for tools/check-counts.sh. Each case builds a scratch tree that holds the real
# script and its line reader, three skill folders, a README that states the count in
# digits (prose, alt text and the badge) and a skills README that states it in words
# with a three-row table. The positive control is clean; every failing case reads the
# whole output line the checker must print, with the README line it names, not only
# the exit status, since a checker that died before reporting also exits non-zero.
# The check runs on this repository's own tree as the check-counts-tree line of
# tools/suites.sh, not here. Scratch trees live under $TMPDIR, never inside the repository.
# Usage: bash tools/tests/check-counts.tests.sh
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
W="$(cd "$(mktemp -d "${TMPDIR:-/tmp}/check-counts-tests.XXXXXX")" && pwd -P)"; trap 'rm -rf "$W"' EXIT
case "$W" in "$ROOT"/*) echo "refusing to run: scratch folder $W is inside the repository under test" >&2; exit 2 ;; esac

ok() { echo "ok   - $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL - $1 ($2)"; FAIL=$((FAIL+1)); }

# tree <name>: S becomes a clean scratch tree: skills alpha, beta, gamma; README.md says
# three in digits on four lines; the skills README says Three in words and lists the three.
tree() {
  S="$W/$1"; mkdir -p "$S/tools" "$S/.claude/skills"
  cp "$ROOT/tools/check-counts.sh" "$ROOT/tools/check-counts.py" "$ROOT/tools/mdlines.py" "$S/tools/"
  local s; for s in alpha beta gamma; do mkdir -p "$S/.claude/skills/$s"; echo "# $s" > "$S/.claude/skills/$s/SKILL.md"; done
  printf '%s\n' '<p>' '  <img alt="3 skills" src="https://img.shields.io/badge/skills-3-0A6A70">' '</p>' \
    'Rules, and 3 skills that turn rituals into one command each.' \
    'All 3 skills, grouped by what they are for.' \
    '| [.claude/skills/](.claude/skills/README.md) | The 3 skills |' > "$S/README.md"
  printf '%s\n' '# The Skills' '' 'Three skills, one group.' '' \
    '| Group | Skill | One line |' '|---|---|---|' \
    '| **Cadence** | `alpha` | first |' '| | `beta` | second |' '| **Other** | `gamma` | third |' '' \
    'Not a table row: `delta` is mentioned in prose.' > "$S/.claude/skills/README.md"
}
# run: the checker over the scratch tree; out and rc are the whole result.
run() { out="$(bash "$S/tools/check-counts.sh" "$S" 2>&1)"; rc=$?; }
# lineno <file> <text>: the line number of the first line holding the text.
lineno() { grep -nF -- "$2" "$1" | head -n 1 | cut -d: -f1; }
# t <name> <want exit> <a whole output line that must be present>
t() { if [ "$rc" -eq "$2" ] && printf '%s\n' "$out" | grep -qxF -- "$3"; then ok "$1"
  else bad "$1" "want exit $2 and the line \"$3\", got exit $rc"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
# nlines <name> <want> <text>: how many output lines hold the text.
nlines() { local n; n="$(printf '%s\n' "$out" | grep -cF -- "$3")"
  [ "$n" -eq "$2" ] && ok "$1" || { bad "$1" "want $2 line(s) holding \"$3\", got $n"; printf '%s\n' "$out" | sed 's/^/       /'; }; }
# add_skill <name>: one more skill folder in the scratch tree, with its SKILL.md.
add_skill() { mkdir -p "$S/.claude/skills/$1"; echo "# $1" > "$S/.claude/skills/$1/SKILL.md"; }

# --- the positive control: 4 digit counts and 1 in words, 3 table rows
tree valid; run
t "a valid tree is clean, 6 counts stated and 3 rows read" 0 "CHECK-COUNTS CLEAN: 3 skills in .claude/skills; 6 counts stated in 2 docs and 3 table rows, all agree."

# --- the planted bug: one more skill folder than the docs state
tree extra; add_skill delta; run
t "NEGATIVE CONTROL: an extra skill folder fails the alt text, line named" 1 "README.md:$(lineno "$S/README.md" 'alt="3 skills"'): says 3 (\"3 skills\"), .claude/skills holds 4"
t "an extra skill folder fails the badge on the same line, named" 1 "README.md:$(lineno "$S/README.md" 'badge/skills-3'): says 3 (\"skills-3\"), .claude/skills holds 4"
t "an extra skill folder fails the prose count, line named" 1 "README.md:$(lineno "$S/README.md" 'and 3 skills that'): says 3 (\"3 skills\"), .claude/skills holds 4"
t "an extra skill folder fails the folder table row, line named" 1 "README.md:$(lineno "$S/README.md" 'The 3 skills'): says 3 (\"3 skills\"), .claude/skills holds 4"
t "an extra skill folder fails the count written in words, line named" 1 ".claude/skills/README.md:$(lineno "$S/.claude/skills/README.md" 'Three skills'): says 3 (\"Three skills\"), .claude/skills holds 4"
t "an extra skill folder has no row, named at the table header" 1 ".claude/skills/README.md:$(lineno "$S/.claude/skills/README.md" '| Group | Skill |'): skill folder \"delta\" has no row in the skills table"
nlines "one line per wrong number: the 6 stated numbers, each naming the folder's 4" 6 ".claude/skills holds 4"
t "7 problems in all: 6 wrong numbers and the 1 missing row" 1 "CHECK-COUNTS FAILED: 7 problem(s), 4 skills in .claude/skills."

# --- a folder without a SKILL.md is not a skill
tree no-skillmd; mkdir -p "$S/.claude/skills/scratch-notes"; run
t "a folder with no SKILL.md is not counted" 0 "CHECK-COUNTS CLEAN: 3 skills in .claude/skills; 6 counts stated in 2 docs and 3 table rows, all agree."

# --- the count written in words, in the root README
tree words-root; sed -i.bak 's/^All 3 skills, grouped/All three skills, grouped/' "$S/README.md"; rm -f "$S/README.md.bak"; add_skill delta; run
t "NEGATIVE CONTROL: a stale count in words in README.md fails, named" 1 "README.md:$(lineno "$S/README.md" 'All three skills'): says 3 (\"three skills\"), .claude/skills holds 4"
tree words-compound; sed -i.bak 's/^All 3 skills, grouped/All twenty-nine skills, grouped/' "$S/README.md"; rm -f "$S/README.md.bak"; run
t "a compound number word is read as 29, not as a part" 1 "README.md:$(lineno "$S/README.md" 'All twenty-nine skills'): says 29 (\"twenty-nine skills\"), .claude/skills holds 3"
tree words-space; sed -i.bak 's/^All 3 skills, grouped/All Twenty Nine skills, grouped/' "$S/README.md"; rm -f "$S/README.md.bak"; run
t "a compound number word written with a space is read as 29" 1 "README.md:$(lineno "$S/README.md" 'All Twenty Nine skills'): says 29 (\"Twenty Nine skills\"), .claude/skills holds 3"
tree words-wrong; sed -i.bak 's/^Three skills, one group/Four skills, one group/' "$S/.claude/skills/README.md"; rm -f "$S/.claude/skills/README.md.bak"; run
t "a wrong count in words in the skills README fails, named" 1 ".claude/skills/README.md:$(lineno "$S/.claude/skills/README.md" 'Four skills'): says 4 (\"Four skills\"), .claude/skills holds 3"

# --- the badge alone, and a number near the word that is not a count
tree badge; sed -i.bak 's#badge/skills-3-#badge/skills-26-#' "$S/README.md"; rm -f "$S/README.md.bak"; run
t "a wrong badge alone fails, named" 1 "README.md:$(lineno "$S/README.md" 'badge/skills-26'): says 26 (\"skills-26\"), .claude/skills holds 3"
nlines "a wrong badge alone is one problem" 1 "says 26"
tree fenced; printf '%s\n' '```' '26 skills in a code block' '```' >> "$S/README.md"; run
t "a count inside a code fence is not read" 0 "CHECK-COUNTS CLEAN: 3 skills in .claude/skills; 6 counts stated in 2 docs and 3 table rows, all agree."

# --- the shapes a count is written in: wrapped, bold, with a word between, a number-first badge
# each case appends one paragraph to the README of a tree that holds 3 skills, and the line named is the one the number starts on
W3='says 26 ("%s"), .claude/skills holds 3'
tree wrap-digits; printf '%s\n' '' 'Rules, and 26' 'skills that turn rituals into one command.' >> "$S/README.md"; run
t "NEGATIVE CONTROL: a count wrapped across a line break is read, at the line its number is on" 1 "README.md:$(lineno "$S/README.md" 'Rules, and 26'): $(printf "$W3" '26 skills')"
tree wrap-words; printf '%s\n' '' 'Exactly twenty' 'nine skills, grouped.' >> "$S/README.md"; run
t "NEGATIVE CONTROL: a count in words wrapped across a line break is read as 29, not as the 9 on the second line" 1 "README.md:$(lineno "$S/README.md" 'Exactly twenty'): says 29 (\"twenty nine skills\"), .claude/skills holds 3"
tree bold-num; printf '%s\n' '' 'Also **26** skills in bold.' >> "$S/README.md"; run
t "NEGATIVE CONTROL: a bolded number is read" 1 "README.md:$(lineno "$S/README.md" 'Also **26**'): $(printf "$W3" '**26** skills')"
tree bold-all; printf '%s\n' '' 'Also **26 skills** in bold.' >> "$S/README.md"; run
t "a bolded number and noun is read" 1 "README.md:$(lineno "$S/README.md" 'Also **26 skills**'): $(printf "$W3" '**26 skills')"
tree italic-num; printf '%s\n' '' 'Also _26_ skills in italics.' >> "$S/README.md"; run
t "an italic number is read" 1 "README.md:$(lineno "$S/README.md" 'Also _26_'): $(printf "$W3" '_26_ skills')"
tree word-between; printf '%s\n' '' 'Also 26 bundled skills here.' >> "$S/README.md"; run
t "NEGATIVE CONTROL: a word between the number and skills is read" 1 "README.md:$(lineno "$S/README.md" 'Also 26 bundled'): $(printf "$W3" '26 bundled skills')"
tree badge-first; printf '%s\n' '' '<img alt="Skills" src="https://img.shields.io/badge/26%20skills-ready-0A6A70">' >> "$S/README.md"; run
t "NEGATIVE CONTROL: a number-first badge is read" 1 "README.md:$(lineno "$S/README.md" 'badge/26%20skills'): $(printf "$W3" '26%20skills')"
nlines "a number-first badge alone is one problem" 1 "says 26"
tree part-count; printf '%s\n' '' 'Of these, 2 of the skills write files and two other skills only read.' >> "$S/README.md"; run
t "a count of a part (a word like of or other between) is not read as the total" 0 "CHECK-COUNTS CLEAN: 3 skills in .claude/skills; 6 counts stated in 2 docs and 3 table rows, all agree."
tree two-paras; printf '%s\n' '' 'Version 26' '' 'skills follow.' >> "$S/README.md"; run
t "a number ending one paragraph is not joined to the word that opens the next" 0 "CHECK-COUNTS CLEAN: 3 skills in .claude/skills; 6 counts stated in 2 docs and 3 table rows, all agree."
tree list-items; printf '%s\n' '' '- 26' '- skills' >> "$S/README.md"; run
t "a number in one list item is not joined to the next list item" 0 "CHECK-COUNTS CLEAN: 3 skills in .claude/skills; 6 counts stated in 2 docs and 3 table rows, all agree."

# --- the skills table: a row with no folder, a folder with no row, a repeated row
tree row-ghost; sed -i.bak 's/^| \*\*Other\*\* | `gamma`/| **Other** | `ghost`/' "$S/.claude/skills/README.md"; rm -f "$S/.claude/skills/README.md.bak"; run
t "NEGATIVE CONTROL: a table row with no folder fails, named" 1 ".claude/skills/README.md:$(lineno "$S/.claude/skills/README.md" '`ghost`'): table row \"ghost\" has no folder .claude/skills/ghost/SKILL.md"
t "the folder that lost its row is named too" 1 ".claude/skills/README.md:$(lineno "$S/.claude/skills/README.md" '| Group | Skill |'): skill folder \"gamma\" has no row in the skills table"
tree row-missing; sed -i.bak '/`beta`/d' "$S/.claude/skills/README.md"; rm -f "$S/.claude/skills/README.md.bak"; run
t "NEGATIVE CONTROL: a skill folder with no table row fails, named" 1 ".claude/skills/README.md:$(lineno "$S/.claude/skills/README.md" '| Group | Skill |'): skill folder \"beta\" has no row in the skills table"
nlines "a missing row is the only problem" 1 ".claude/skills/README.md:"
tree row-dup; sed -i.bak 's/^| | `beta` | second |/| | `alpha` | second |/' "$S/.claude/skills/README.md"; rm -f "$S/.claude/skills/README.md.bak"; run
t "a repeated table row fails, naming the line it repeats" 1 ".claude/skills/README.md:$(lineno "$S/.claude/skills/README.md" 'second'): table row \"alpha\" repeats the row at line $(lineno "$S/.claude/skills/README.md" 'first')"
tree prose-name; run
t "a backticked name in prose (delta, no folder) is not a table row" 0 "CHECK-COUNTS CLEAN: 3 skills in .claude/skills; 6 counts stated in 2 docs and 3 table rows, all agree."

# --- vacuity: a doc that states no count must not pass as one that agrees
tree no-count; printf '%s\n' '# Readme' 'No count here.' > "$S/README.md"; run
t "NEGATIVE CONTROL: a README that states no count fails, so the pattern cannot read nothing" 1 "README.md:1: states no skill count, so the pattern read nothing (want \"<number> skills\")"
tree no-table; sed -i.bak '/^|/d' "$S/.claude/skills/README.md"; rm -f "$S/.claude/skills/README.md.bak"; run
t "a skills README with no table fails" 1 ".claude/skills/README.md:1: no skills table: no \"| Group | Skill |\" header row"

# --- cannot run: exit 2, never a pass
tree no-skills-dir; rm -rf "$S/.claude/skills"; run
t "no skills folder cannot be checked (exit 2)" 2 "check-counts: no .claude/skills folder under $S"
tree no-skill-md; rm -f "$S/.claude/skills"/*/SKILL.md; run
t "a skills folder holding no SKILL.md cannot be counted (exit 2)" 2 "check-counts: .claude/skills holds no folder with a SKILL.md, so there is nothing to count"
tree no-readme; rm -f "$S/README.md"; run
t "an unreadable README cannot be checked (exit 2)" 2 "check-counts: cannot read README.md: FileNotFoundError"
out="$(bash "$S/tools/check-counts.sh" "$W/nonexistent" 2>&1)"; rc=$?
t "a root that does not exist cannot be checked (exit 2)" 2 "check-counts: no such root $W/nonexistent"
tree no-reader; rm -f "$S/tools/mdlines.py"; run
t "a missing line reader cannot run (exit 2)" 2 "check-counts: cannot load $S/tools/mdlines.py: FileNotFoundError"

echo "check-counts tests: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

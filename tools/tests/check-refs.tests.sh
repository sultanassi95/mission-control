#!/usr/bin/env bash
# Tests for tools/check-refs.sh. Each case builds a scratch repository that holds
# the real script, its line reader and a copy of this repository's .gitignore:
# the root is ignored wholesale there, which is what lets the old escape pass a
# missing root kit/ path, so a tree without that file would never exercise the
# rule. The first case proves the fixture itself ignores such a path. Every
# failing case reads the whole output line the checker must print, not only the
# exit status, since a checker that died before reporting also exits non-zero.
# Scratch trees live under $TMPDIR, never inside the repository under test.
# Usage: bash tools/tests/check-refs.tests.sh
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
W="$(cd "$(mktemp -d "${TMPDIR:-/tmp}/check-refs-tests.XXXXXX")" && pwd -P)"; trap 'rm -rf "$W"' EXIT
case "$W" in "$ROOT"/*) echo "refusing to run: scratch folder $W is inside the repository under test" >&2; exit 2 ;; esac

ok() { echo "ok   - $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL - $1 ($2)"; FAIL=$((FAIL+1)); }

# tree <name>: S becomes a clean scratch repository: the script and its reader,
# this repository's .gitignore, one real template, one real doctrine file, and
# a kit README listing both, a doc that names the template and links a sibling.
tree() {
  S="$W/$1"; mkdir -p "$S/tools" "$S/framework/kit/templates" "$S/framework/kit/doctrine"
  git init -q "$S"
  cp "$ROOT/.gitignore" "$S/.gitignore"
  cp "$ROOT/tools/check-refs.sh" "$ROOT/tools/check-refs.py" "$ROOT/tools/mdlines.py" "$S/tools/"
  echo "# real" > "$S/framework/kit/templates/_real.template.md"
  echo "# rule" > "$S/framework/kit/doctrine/rule.md"
  echo "# other" > "$S/framework/other.md"
  printf '%s\n' '# Kit' '## templates/' '| Template | Becomes |' '|---|---|' '| `_real.template.md` | a thing |' \
    '## doctrine/' '| File | Holds |' '|---|---|' '| `rule.md` | rules |' > "$S/framework/kit/README.md"
  printf '%s\n' '# Doc' 'Uses `kit/templates/_real.template.md` and [guide](other.md).' > "$S/framework/doc.md"
}
# run: the checker over the scratch framework folder; out and rc are the whole result.
run() { out="$(bash "$S/tools/check-refs.sh" "$S/framework" 2>&1)"; rc=$?; }
# lineno <file> <text>: the line number of the first line holding the text.
lineno() { grep -nF -- "$2" "$1" | head -n 1 | cut -d: -f1; }
# t <name> <want exit> <a whole output line that must be present>
t() { if [ "$rc" -eq "$2" ] && printf '%s\n' "$out" | grep -qxF -- "$3"; then ok "$1"
  else bad "$1" "want exit $2 and the line \"$3\", got exit $rc"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
# absent <name> <text>: the output must not hold the text at all.
absent() { if printf '%s\n' "$out" | grep -qF -- "$2"; then bad "$1" "unexpected: $2"; printf '%s\n' "$out" | sed 's/^/       /'; else ok "$1"; fi; }

# --- the fixture: the scratch .gitignore ignores a root kit/ path, so the old escape is live
tree fixture
git -C "$S" check-ignore -q kit/templates/_gone.template.md; rc=$?
[ "$rc" -eq 0 ] && ok "fixture: the scratch .gitignore ignores a root kit/ path" || bad "fixture: the scratch .gitignore ignores a root kit/ path" "git check-ignore exited $rc"

# --- the positive control: 2 references in the doc, 2 rows in the kit README
tree valid; run
t "a valid tree is clean, 4 references read" 0 "CHECK-REFS CLEAN: 4 references checked, all resolve."

# --- the planted bug: a kit path to a template that does not exist
tree missing-kit
echo 'See `kit/templates/_gone.template.md` for it.' >> "$S/framework/doc.md"; run
t "NEGATIVE CONTROL: a missing kit/templates path fails, named" 1 "framework/doc.md:$(lineno "$S/framework/doc.md" '_gone.template.md'): kit/templates/_gone.template.md"
t "a missing kit/templates path: the count of broken references" 1 "CHECK-REFS FAILED: 1 broken reference(s), 5 checked."

# a kit path that exists only as a root file is not shipped: kit/ resolves under framework/ only
tree root-kit
mkdir -p "$S/kit/templates"; echo "# stray" > "$S/kit/templates/_stray.template.md"
echo 'See `kit/templates/_stray.template.md` for it.' >> "$S/framework/doc.md"; run
t "a kit path that exists only at the repository root fails" 1 "framework/doc.md:$(lineno "$S/framework/doc.md" '_stray.template.md'): kit/templates/_stray.template.md"

# --- the planted bug: a bare template name in a kit README table
tree missing-bare
echo '| `_ghost.template.md` | nothing |' >> "$S/framework/kit/README.md"; run
t "NEGATIVE CONTROL: a bare missing template name in a kit README table fails, named" 1 "framework/kit/README.md:$(lineno "$S/framework/kit/README.md" '_ghost.template.md'): _ghost.template.md"

tree missing-bare-prose
echo 'Copy _ghost.template.md first.' >> "$S/framework/doc.md"; run
t "a bare missing template name in a doc fails, named" 1 "framework/doc.md:$(lineno "$S/framework/doc.md" '_ghost.template.md'): _ghost.template.md"

tree bare-present
echo 'Copy _real.template.md first.' >> "$S/framework/doc.md"; run
t "a bare template name that exists is read and clean" 0 "CHECK-REFS CLEAN: 5 references checked, all resolve."

# --- a kit README row that is not a template: resolved against its section's folder
tree missing-cell
printf '%s\n' '| `gone-rule.md` | nothing |' >> "$S/framework/kit/README.md"; run
t "a kit README row for a missing doctrine file fails, named" 1 "framework/kit/README.md:$(lineno "$S/framework/kit/README.md" 'gone-rule.md'): gone-rule.md"

# --- the fence rule, read through tools/mdlines.py's live_lines
# The link target is ../framework/nope.md, not a bare name: a bare name resolves through the gitignore escape
# (the root is ignored wholesale, so ROOT/nope.md counts as shipped-nowhere), which would pass whether the fence is read or not.
tree fence-tilde
printf '%s\n' '~~~' '[example](../framework/nope.md)' '~~~' > "$S/framework/fenced.md"; run
t "a link inside a tilde fence is an example, not followed" 0 "CHECK-REFS CLEAN: 4 references checked, all resolve."
absent "a link inside a tilde fence is never named" "nope.md"

tree fence-nested
printf '%s\n' '````md' '```' '[example](../framework/nope.md)' '```' '````' > "$S/framework/nested.md"; run
t "a three-backtick line does not close a four-backtick fence" 0 "CHECK-REFS CLEAN: 4 references checked, all resolve."

tree fence-live
printf '%s\n' '~~~' 'code' '~~~' '[real](../framework/nope.md)' > "$S/framework/live.md"; run
t "a link after the fence closes is followed, and fails named" 1 "framework/live.md:4: ../framework/nope.md"

tree fence-path
printf '%s\n' '```' 'kit/templates/_gone.template.md' '```' > "$S/framework/inpath.md"; run
t "a kit path inside a fence is still read" 1 "framework/inpath.md:2: kit/templates/_gone.template.md"

# --- the kit README rows: the folder is the section's, and ends with it
tree row-heading
echo "# schema" > "$S/framework/kit/_record-schema.md"
printf '%s\n' '## Root files' '| File | Holds |' '|---|---|' '| `_record-schema.md` | the record |' >> "$S/framework/kit/README.md"; run
t "a row under a heading that names no folder is not read against the section before it" 0 "CHECK-REFS CLEAN: 4 references checked, all resolve."

tree row-hyphen
mkdir -p "$S/framework/kit/learning-seed"; echo "# a" > "$S/framework/kit/learning-seed/a.md"
printf '%s\n' '## learning-seed/ - lessons' '| File | Holds |' '|---|---|' '| `a.md` | a lesson |' >> "$S/framework/kit/README.md"; run
t "a row under a hyphenated folder heading is read against that folder" 0 "CHECK-REFS CLEAN: 5 references checked, all resolve."

tree row-hyphen-missing
mkdir -p "$S/framework/kit/learning-seed"
printf '%s\n' '## learning-seed/ - lessons' '| File | Holds |' '|---|---|' '| `b.md` | a lesson |' >> "$S/framework/kit/README.md"; run
t "a missing file under a hyphenated folder heading fails, named" 1 "framework/kit/README.md:$(lineno "$S/framework/kit/README.md" 'b.md'): b.md"

tree row-fenced
printf '%s\n' '## doctrine/' '```' '| `gone.md` | x |' '```' >> "$S/framework/kit/README.md"; run
t "a kit README row inside a fence is skipped" 0 "CHECK-REFS CLEAN: 4 references checked, all resolve."

# --- a doc that cannot be read is exit 2 with one line, never exit 1 (broken references)
tree unreadable
echo "# locked" > "$S/framework/locked.md"; chmod 000 "$S/framework/locked.md"
if [ -r "$S/framework/locked.md" ]; then ok "unreadable doc: skipped, this user can read a mode 000 file"
else run; t "a doc that cannot be read exits 2 and names it" 2 "check-refs: cannot read framework/locked.md: PermissionError"; fi

echo "check-refs tests: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

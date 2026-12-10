#!/usr/bin/env bash
# Tests for tools/dod-check.sh. Each case copies one of the two real settled
# tickets (tools/tests/fixtures/tickets) into a scratch folder, applies ONE break
# and reads the whole output line the rule must print, not only the exit status:
# a checker that died before reporting also exits non-zero. Every break is
# checked to have changed the copy, so a sed that matched nothing reports itself.
# The scratch folder is made under $TMPDIR (BSD mktemp -d alone ignores it).
# Usage: bash tools/tests/dod-check.tests.sh
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
DC="$HERE/../dod-check.sh"; FX="$HERE/fixtures/tickets"; TEMPLATE="$ROOT/framework/kit/templates/_task.template.md"
W="$(mktemp -d "${TMPDIR:-/tmp}/dod-check-tests.XXXXXX")"; trap 'rm -rf "$W"' EXIT
case "$W" in "$ROOT"/*) echo "refusing to run: scratch folder $W is inside the repository under test" >&2; exit 2 ;; esac

ok() { echo "ok   - $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL - $1 ($2)"; FAIL=$((FAIL+1)); }

# t <name> <want exit> <a whole output line that must be present> -- <command...>
t() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && printf '%s\n' "$out" | grep -qxF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and the line \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
# tx <name> <want exit> <the whole output, exactly> -- <command...>: for a run that must print nothing else.
tx() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && [ "$out" = "$text" ]; then ok "$name"
  else bad "$name" "want exit $want and exactly \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }

# mk <name> <fixture> <sed expression...>: F becomes a copy of the fixture with the edit applied.
mk() { local name="$1" fx="$2"; shift 2; F="$W/$name.md"; sed "$@" "$FX/$fx.md" > "$F"
  cmp -s "$FX/$fx.md" "$F" && bad "$name" "the break changed nothing: sed $*"; return 0; }
# mka <name> <fixture> <awk program>: the same for an edit sed cannot say portably (a line inserted).
mka() { local name="$1" fx="$2"; F="$W/$name.md"; awk "$3" "$FX/$fx.md" > "$F"
  cmp -s "$FX/$fx.md" "$F" && bad "$name" "the break changed nothing: awk $3"; return 0; }
# ln <file> <prefix>: the line number of the first line that STARTS with the text.
ln() { awk -v p="$2" 'index($0, p) == 1 { print NR; exit }' "$1"; }

# add <title>: the tail of a missing-item line, naming what to write.
add() { printf 'missing: add a "- [x] **%s** - ticked: <evidence>" line under the section' "$1"; }

# --- the positive set: the real tickets of the epic, scrubbed; nothing but the summary line prints
tx "positive mc-205" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$FX/mc-205.md"
tx "positive mc-207" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$FX/mc-207.md"
mk box-capital mc-207 's/^- \[x\] \*\*Real path/- [X] **Real path/'
t "a capital X ticks the box" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"

# --- rule 1: ticked
mk unticked mc-207 's/^- \[x\] \*\*Designed for scale\*\*/- [ ] **Designed for scale**/'
t "unticked: the line" 1 "$F:$(ln "$F" '- [ ] **Designed for scale**'): Designed for scale: not ticked" -- bash "$DC" "$F"
t "unticked: the count" 1 "DOD: 8 of 9 settled" -- bash "$DC" "$F"

# --- rule 2: a marker with text after the bold title
mk no-marker mc-207 -E 's/^(- \[x\] \*\*Terminal artifact verified\*\*) - ticked: .*$/\1 - queried the thing the user consumes/'
t "ticked with no marker: the line" 1 "$F:$(ln "$F" '- [x] **Terminal artifact verified**'): Terminal artifact verified: no ticked: evidence or N/A: reason" -- bash "$DC" "$F"
t "ticked with no marker: the count" 1 "DOD: 8 of 9 settled" -- bash "$DC" "$F"
mk empty-marker mc-207 -E 's/^(- \[x\] \*\*Terminal artifact verified\*\*) - ticked: .*$/\1 - ticked:/'
t "ticked with an empty marker" 1 "$F:$(ln "$F" '- [x] **Terminal artifact verified**'): Terminal artifact verified: no ticked: evidence or N/A: reason" -- bash "$DC" "$F"
mk empty-marker-tail mc-207 -E 's/^(- \[x\] \*\*Designed for scale\*\*) - N\/A: .*( - bulk semantics, idempotency, backpressure)$/\1 - N\/A:\2/'
t "an empty marker followed by the template's own wording is still empty" 1 "$F:$(ln "$F" '- [x] **Designed for scale**'): Designed for scale: no ticked: evidence or N/A: reason" -- bash "$DC" "$F"
mk na-period mc-207 's/^\(- \[x\] \*\*Designed for scale\*\*\) - N\/A: [^-]* - /\1 - N\/A. - /'
t "N/A with a period and no colon is not a marker" 1 "$F:$(ln "$F" '- [x] **Designed for scale**'): Designed for scale: no ticked: evidence or N/A: reason" -- bash "$DC" "$F"
mk na-reason mc-207 -E 's/^(- \[x\] \*\*Terminal artifact verified\*\*) - ticked: .*$/\1 - N\/A: a template/'
t "N/A with a reason settles the line: counted" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"

# --- rule 3: every title the template names is present, matched exactly
mk missing-item mc-207 '/^- \[x\] \*\*Tested at the altitude of the risk\*\*/d'
t "missing item: names the section line" 1 "$F:$(ln "$F" '## Definition of Done'): Tested at the altitude of the risk: $(add "Tested at the altitude of the risk")" -- bash "$DC" "$F"
t "missing item: the count" 1 "DOD: 8 of 9 settled" -- bash "$DC" "$F"
mk title-typo mc-207 's/\*\*Whole vertical slice\*\*/**Whole vertical slices**/'
t "a title typo is reported missing" 1 "$F:$(ln "$F" '## Definition of Done'): Whole vertical slice: $(add "Whole vertical slice")" -- bash "$DC" "$F"
mka item-outside-section mc-207 '$0 ~ /^- \[x\] \*\*Designed for scale\*\*/ { print "## Notes"; print "" } { print }'
t "an item after the next ## heading is outside the section" 1 "$F:$(ln "$F" '## Definition of Done'): Designed for scale: $(add "Designed for scale")" -- bash "$DC" "$F"
t "items after the next ## heading: the count" 1 "DOD: 5 of 9 settled" -- bash "$DC" "$F"

# --- every occurrence of a title is judged, the last as well as the first
mka dup-stale-after mc-207 '{ print } /^  considered; N rows is one bulk call/ && !d { print "- [ ] **Designed for scale**"; d = 1 }'
t "a stale unticked copy after the settled line is reported with its line" 1 "$F:$(awk '/^- \[ \] \*\*Designed for scale\*\*$/ { print NR; exit }' "$F"): Designed for scale: not ticked" -- bash "$DC" "$F"
t "a title with one unsettled occurrence is not settled: the count" 1 "DOD: 8 of 9 settled" -- bash "$DC" "$F"
mka dup-stale-before mc-207 '/^- \[x\] \*\*Designed for scale\*\*/ && !d { print "- [ ] **Designed for scale**"; d = 1 } { print }'
t "a stale unticked copy before the settled line is reported with its line" 1 "$F:$(ln "$F" '- [ ] **Designed for scale**'): Designed for scale: not ticked" -- bash "$DC" "$F"
mka dup-two-stale mc-207 '/^- \[x\] \*\*Designed for scale\*\*/ && !b { print "- [ ] **Designed for scale**"; b = 1 } { print } /^  considered; N rows is one bulk call/ && !d { print "- [ ] **Designed for scale**"; d = 1 }'
t "two unsettled occurrences of one title cost one title in the count" 1 "DOD: 8 of 9 settled" -- bash "$DC" "$F"
mka dup-settled mc-207 '{ print } /^  considered; N rows is one bulk call/ && !d { print "- [x] **Designed for scale** - N/A: a second, settled copy"; d = 1 }'
t "two settled occurrences of a title settle it once" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"

# --- the section and the files
mk no-section mc-207 '/^## Definition of Done/d'
t "no section" 2 "$F:1: no ## Definition of Done section" -- bash "$DC" "$F"
t "missing file" 2 "$W/absent.md: file not found" -- bash "$DC" "$W/absent.md"
t "template unreadable" 2 "$W/absent-template.md: template not found" -- env DOD_TEMPLATE="$W/absent-template.md" bash "$DC" "$FX/mc-207.md"

S="$W/template-itemless.md"; sed '/^- \[ \] \*\*/d' "$TEMPLATE" > "$S"
cmp -s "$TEMPLATE" "$S" && bad "template-itemless" "the break changed nothing"
t "a template with no items is refused, not read as 0 of 0 settled" 2 "$S: template has no ## Definition of Done checklist" -- env DOD_TEMPLATE="$S" bash "$DC" "$FX/mc-207.md"

# --- fenced lines never count
mka item-fenced mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { print "```"; print; print "```"; next } { print }'
t "a ticked item inside a code fence is not the item" 1 "$F:$(ln "$F" '## Definition of Done'): Tested at the altitude of the risk: $(add "Tested at the altitude of the risk")" -- bash "$DC" "$F"
mka item-fence-mixed mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { print "```"; print "~~~"; print; print "```"; next } { print }'
t "a tilde line inside a backtick fence does not close it" 1 "$F:$(ln "$F" '## Definition of Done'): Tested at the altitude of the risk: $(add "Tested at the altitude of the risk")" -- bash "$DC" "$F"
mka item-tilde-fence mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { print "~~~"; print; print "~~~"; next } { print }'
t "a ticked item inside a tilde fence is not the item" 1 "$F:$(ln "$F" '## Definition of Done'): Tested at the altitude of the risk: $(add "Tested at the altitude of the risk")" -- bash "$DC" "$F"
mka heading-fenced mc-207 '/^## Definition of Done/ { print "```"; print; print "```"; next } { print }'
t "a heading inside a code fence is not the section" 2 "$F:1: no ## Definition of Done section" -- bash "$DC" "$F"

# A closing fence is a bare run of its own marker at least as long as the opening run: an info string does not
# close, three do not close four, four close three, and only a space or tab may lead the marker.
mka fence-info-string mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { print "```"; print "```text"; print; print "```"; next } { print }'
t "a closing line carrying an info string does not close the fence" 1 "$F:$(ln "$F" '## Definition of Done'): Tested at the altitude of the risk: $(add "Tested at the altitude of the risk")" -- bash "$DC" "$F"
mka fence-four-by-three mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { print "````"; print "```"; print; print "````"; next } { print }'
t "a four-backtick opening is not closed by three" 1 "$F:$(ln "$F" '## Definition of Done'): Tested at the altitude of the risk: $(add "Tested at the altitude of the risk")" -- bash "$DC" "$F"
mka fence-three-by-four mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { print "```"; print "````"; print; next } { print }'
t "a three-backtick opening is closed by four" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"
mka fence-form-feed mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { printf "\f```\n"; print; next } { print }'
t "a form feed before the marker is not a fence" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"
mka fence-nbsp mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { printf "\302\240```\n"; print; next } { print }'
t "a non-breaking space before the marker is not a fence" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"
# A fence opens and closes after at most three spaces (four, or a tab, is not a fence) and a CRLF closing line closes it.
mka fence-four-spaces mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { print "    ```"; print; next } { print }'
t "a marker after four spaces is not a fence" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"
mka fence-tab mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { printf "\t```\n"; print; next } { print }'
t "a marker after a tab is not a fence" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"
mka fence-three-spaces mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { print "   ```"; print; print "   ```"; next } { print }'
t "a marker after three spaces is a fence" 1 "$F:$(ln "$F" '## Definition of Done'): Tested at the altitude of the risk: $(add "Tested at the altitude of the risk")" -- bash "$DC" "$F"
mka fence-crlf-close mc-207 '$0 ~ /^- \[x\] \*\*Tested at the altitude of the risk\*\*/ { printf "```\r\n"; printf "```\r\n"; printf "%s\r\n", $0; next } { printf "%s\r\n", $0 }'
t "a CRLF closing line closes the fence" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"

# --- reading the file: a BOM, CRLF, a line holding a vertical tab. The BOM case starts the file AT the heading,
# since a BOM before frontmatter never touches the section; the CRLF case breaks the one rule that compares line endings.
F="$W/bom.md"; { printf '\357\273\277'; sed -n '/^## Definition of Done/,$p' "$FX/mc-207.md"; } > "$F"
t "a BOM before the section heading" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"
F="$W/crlf.md"; sed 's/$/\r/' "$FX/mc-207.md" > "$F"
t "CRLF line endings" 0 "DOD: 9 of 9 settled" -- bash "$DC" "$F"
F="$W/crlf-empty.md"; sed -E -e 's/^(- \[x\] \*\*Designed for scale\*\*) - N\/A: .*( - bulk semantics, idempotency, backpressure)$/\1 - N\/A:\2/' -e 's/$/\r/' "$FX/mc-207.md" > "$F"
t "CRLF: an empty marker followed by the template's wording is still empty" 1 "$F:$(ln "$F" '- [x] **Designed for scale**'): Designed for scale: no ticked: evidence or N/A: reason" -- bash "$DC" "$F"
F="$W/vtab.md"; { printf 'pad\013pad\n'; sed 's/^- \[x\] \*\*Designed for scale\*\*/- [ ] **Designed for scale**/' "$FX/mc-207.md"; } > "$F"
t "a vertical tab inside a line does not shift the line numbers" 1 "$F:$(ln "$F" '- [ ] **Designed for scale**'): Designed for scale: not ticked" -- bash "$DC" "$F"
F="$W/lone-cr.md"; { printf 'pad\rpad\n'; sed 's/^- \[x\] \*\*Designed for scale\*\*/- [ ] **Designed for scale**/' "$FX/mc-207.md"; } > "$F"
t "a lone carriage return inside a line does not shift the line numbers" 1 "$F:$(ln "$F" '- [ ] **Designed for scale**'): Designed for scale: not ticked" -- bash "$DC" "$F"

# --- the titles come from the template at run time, never from a copy in the script
S="$W/template-renamed.md"; sed 's/^- \[ \] \*\*Real path, end to end\*\*/- [ ] **Real path, e2e**/' "$TEMPLATE" > "$S"
cmp -s "$TEMPLATE" "$S" && bad "template-renamed" "the break changed nothing"
t "a title renamed in the template is reported missing from the ticket" 1 "$FX/mc-207.md:$(ln "$FX/mc-207.md" '## Definition of Done'): Real path, e2e: $(add "Real path, e2e")" -- env DOD_TEMPLATE="$S" bash "$DC" "$FX/mc-207.md"
S="$W/template-tenth.md"; awk '/^## Working files/ { print "- [ ] **A tenth item** - a title only the template names"; print "" } { print }' "$TEMPLATE" > "$S"
cmp -s "$TEMPLATE" "$S" && bad "template-tenth" "the break changed nothing"
t "a tenth item in the template raises the denominator" 1 "DOD: 9 of 10 settled" -- env DOD_TEMPLATE="$S" bash "$DC" "$FX/mc-207.md"

# --- the script's one constant (the section heading) and the count of nine, read back from the template (one way)
SYNC='import importlib.util, sys
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("dc", sys.argv[1]); dc = importlib.util.module_from_spec(spec); spec.loader.exec_module(dc)
lines = dc.read_lines(sys.argv[2])
section = dc.find_section(lines)
titles = [t for _, t, _, _ in dc.items(section)] if section else []
if section and len(titles) == 9:
    print("TEMPLATE-SYNC CLEAN: %d titles under the %s heading" % (len(titles), dc.SECTION))
    sys.exit(0)
print("TEMPLATE-SYNC DRIFT: %d titles, heading %s %s" % (len(titles), dc.SECTION, "found" if section else "not found"))
sys.exit(1)'
t "the template still has the heading and nine items the docs promise" 0 "TEMPLATE-SYNC CLEAN: 9 titles under the Definition of Done heading" -- python3 -I -c "$SYNC" "$HERE/../dod-check.py" "$TEMPLATE"
S="$W/template-eight.md"; sed '/^- \[ \] \*\*Designed for scale\*\*/d' "$TEMPLATE" > "$S"
cmp -s "$TEMPLATE" "$S" && bad "template-eight" "the break changed nothing"
t "a template that lost an item is red" 1 "TEMPLATE-SYNC DRIFT: 8 titles, heading Definition of Done found" -- python3 -I -c "$SYNC" "$HERE/../dod-check.py" "$S"
S="$W/template-heading.md"; sed 's/^## Definition of Done/## Done/' "$TEMPLATE" > "$S"
cmp -s "$TEMPLATE" "$S" && bad "template-heading" "the break changed nothing"
t "a template whose heading was renamed is red" 1 "TEMPLATE-SYNC DRIFT: 0 titles, heading Definition of Done not found" -- python3 -I -c "$SYNC" "$HERE/../dod-check.py" "$S"

# --- the reader is loaded by its file path: a missing or broken mdlines.py is exit 2 and one line, and a module of that name elsewhere on sys.path cannot stand in for it
mkdir -p "$W/nomd" "$W/badmd" "$W/stub"; WN="$(cd "$W" && pwd)"  # the folder as the script reads it from __file__, no doubled slash
cp "$HERE/../dod-check.py" "$W/nomd/dod-check.py"; cp "$HERE/../dod-check.py" "$W/badmd/dod-check.py"
printf 'def broken(:\n' > "$W/badmd/mdlines.py"
printf 'def read_lines(path):\n    return []\n\n\ndef live_lines(lines):\n    return []\n' > "$W/stub/mdlines.py"
t "a missing mdlines.py is exit 2 and one line, not a rule failure" 2 "dod-check: cannot load $WN/nomd/mdlines.py: FileNotFoundError" -- python3 -I -B "$WN/nomd/dod-check.py" "$FX/mc-207.md"
t "an mdlines.py that does not parse is exit 2 and one line" 2 "dod-check: cannot load $WN/badmd/mdlines.py: SyntaxError" -- python3 -I -B "$WN/badmd/dod-check.py" "$FX/mc-207.md"
# the stub leads sys.path, as a module installed in site-packages would; runpy leaves the script's folder off the path
SHADOW='import runpy, sys
sys.path.insert(0, sys.argv[1]); sys.argv = sys.argv[2:]
runpy.run_path(sys.argv[0], run_name="__main__")'
t "a stub mdlines ahead on sys.path does not change the reading" 0 "DOD: 9 of 9 settled" -- python3 -I -B -c "$SHADOW" "$W/stub" "$HERE/../dod-check.py" "$FX/mc-207.md"
t "the stub is a real shadow: a plain import of mdlines finds it first" 0 "STUB-FIRST" -- python3 -I -B -c 'import sys; sys.path.insert(0, sys.argv[1]); import mdlines; print("STUB-FIRST" if mdlines.read_lines("x") == [] else "NOT-STUB")' "$W/stub"

# --- NEGATIVE CONTROL: two breaks give two lines and the count, so a pass here is not silence
F="$W/two-breaks.md"; sed -e 's/^- \[x\] \*\*Designed for scale\*\*/- [ ] **Designed for scale**/' -e 's/\*\*Whole vertical slice\*\*/**Whole vertical slices**/' "$FX/mc-207.md" > "$F"
t "negative control: first break" 1 "$F:$(ln "$F" '- [ ] **Designed for scale**'): Designed for scale: not ticked" -- bash "$DC" "$F"
t "negative control: second break" 1 "$F:$(ln "$F" '## Definition of Done'): Whole vertical slice: $(add "Whole vertical slice")" -- bash "$DC" "$F"
t "negative control: the count" 1 "DOD: 7 of 9 settled" -- bash "$DC" "$F"

echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

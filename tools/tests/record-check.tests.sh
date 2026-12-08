#!/usr/bin/env bash
# Tests for tools/record-check.sh. Each case copies one of the three fixture
# records (tools/tests/fixtures/records) into a scratch folder, applies ONE break
# and reads the whole output line the rule must print, not only the exit status:
# a checker that died before reporting also exits non-zero. Every break is
# checked to have changed the copy, so a sed that matched nothing reports itself.
# The scratch folder is made under $TMPDIR (BSD mktemp -d alone ignores it).
# Usage: bash tools/tests/record-check.tests.sh
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
RC="$HERE/../record-check.sh"; FX="$HERE/fixtures/records"
W="$(mktemp -d "${TMPDIR:-/tmp}/record-check-tests.XXXXXX")"; trap 'rm -rf "$W"' EXIT
case "$W" in "$ROOT"/*) echo "refusing to run: scratch folder $W is inside the repository under test" >&2; exit 2 ;; esac

ok() { echo "ok   - $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL - $1 ($2)"; FAIL=$((FAIL+1)); }

# t <name> <want exit> <a whole output line that must be present> -- <command...>
t() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && printf '%s\n' "$out" | grep -qxF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and the line \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }
# ts <name> <want exit> <text a line must contain> -- <command...>: for a usage line.
ts() { local name="$1" want="$2" text="$3"; shift 4; local out got
  out="$("$@" 2>&1)"; got=$?
  if [ "$got" -eq "$want" ] && printf '%s\n' "$out" | grep -qF -- "$text"; then ok "$name"
  else bad "$name" "want exit $want and a line holding \"$text\", got exit $got"; printf '%s\n' "$out" | sed 's/^/       /'; fi; }

# mk <name> <fixture> <sed expression...>: F becomes a copy of the fixture with the edit applied.
mk() { local name="$1" fx="$2"; shift 2; F="$W/$name.md"; sed "$@" "$FX/$fx.md" > "$F"
  cmp -s "$FX/$fx.md" "$F" && bad "$name" "the break changed nothing: sed $*"; return 0; }
# mka <name> <fixture> <awk program>: the same for an edit sed cannot say portably (a line inserted).
mka() { local name="$1" fx="$2"; F="$W/$name.md"; awk "$3" "$FX/$fx.md" > "$F"
  cmp -s "$FX/$fx.md" "$F" && bad "$name" "the break changed nothing: awk $3"; return 0; }
# ln <file> <prefix>: the line number of the first line that STARTS with the text.
ln() { awk -v p="$2" 'index($0, p) == 1 { print NR; exit }' "$1"; }

# --- the positive set: the real records of the epic, scrubbed
t "positive implementer" 0 "RECORD-CHECK CLEAN: $FX/implementer.md (implementer)" -- bash "$RC" "$FX/implementer.md"
t "positive reviewer" 0 "RECORD-CHECK CLEAN: $FX/reviewer.md (reviewer)" -- bash "$RC" "$FX/reviewer.md"
t "positive principles" 0 "RECORD-CHECK CLEAN: $FX/principles.md (principles)" -- bash "$RC" "$FX/principles.md"
t "positive research" 0 "RECORD-CHECK CLEAN: $FX/research.md (research)" -- bash "$RC" "$FX/research.md"

# --- the cap
F="$W/cap.md"; { cat "$FX/implementer.md"; for i in $(seq 1 100); do echo "padding $i"; done; } > "$F"
t "over the cap" 1 "$F:151: over 150 lines" -- bash "$RC" "$F"

# --- the frontmatter
mk missing-field implementer '/^inputs:/d'
t "missing field" 1 "$F:1: frontmatter missing inputs" -- bash "$RC" "$F"
mk bad-status implementer 's/^status: .*/status: done/'
t "bad status" 1 "$F:$(ln "$F" 'status:'): status not one of complete, partial - ..., brief refuted - ..., failed - ..." -- bash "$RC" "$F"
mk status-note implementer 's/^status: .*/status: complete - polish applied/'
t "status complete with a note is within the enum" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
mk status-bare-partial implementer 's/^status: .*/status: partial/'
t "partial without a reason" 1 "$F:$(ln "$F" 'status:'): status not one of complete, partial - ..., brief refuted - ..., failed - ..." -- bash "$RC" "$F"
mk status-failed implementer 's/^status: .*/status: failed - the dispatch returned no record/'
t "status failed with a reason is within the enum" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
mk status-bare-failed implementer 's/^status: .*/status: failed/'
t "failed without a reason" 1 "$F:$(ln "$F" 'status:'): status not one of complete, partial - ..., brief refuted - ..., failed - ..." -- bash "$RC" "$F"
mk bad-date implementer 's/^date: .*/date: 7 Dec/'
t "bad date" 1 "$F:$(ln "$F" 'date:'): date not YYYY-MM-DD" -- bash "$RC" "$F"
mk no-frontmatter reviewer '1d'
t "no frontmatter" 2 "$F:1: no frontmatter" -- bash "$RC" "$F"
t "missing file" 2 "$W/absent.md: file not found" -- bash "$RC" "$W/absent.md"

# --- the sweep (implementer)
mk no-sweep implementer '/^## Sweep$/,$d'
t "no sweep, kind given" 1 "$F:1: implementer record without ## Sweep" -- bash "$RC" "$F" --kind implementer
t "no sweep, kind inferred: still fails, as a principles record without a verdict" 1 "$F:1: principles record missing ## Verdict" -- bash "$RC" "$F"
mk sweep-line implementer '/^- reuse:/d'
t "sweep line missing" 1 "$F:$(ln "$F" '## Sweep'): sweep missing reuse" -- bash "$RC" "$F"
mk sweep-verdict implementer 's|^- purity: N/A - |- purity: OK - |'
t "bad verdict" 1 "$F:$(ln "$F" '- purity:'): sweep verdict not PASS, PARTIAL, GAP or N/A" -- bash "$RC" "$F"
mk sweep-evidence implementer 's|^- conventions: PASS - .*|- conventions: PASS - fine|'
t "PASS without evidence" 1 "$F:$(ln "$F" '- conventions:'): PASS without a file:line or command output" -- bash "$RC" "$F"
mk sweep-time implementer 's|^- conventions: PASS - .*|- conventions: PASS - checked at 12:30|'
t "a time of day is not a file:line" 1 "$F:$(ln "$F" '- conventions:'): PASS without a file:line or command output" -- bash "$RC" "$F"
mk sweep-rc implementer 's|^- conventions: PASS - .*|- conventions: PASS - gauntlet rc=0|'
t "rc=0 is command evidence" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
mk sweep-na implementer 's|^- purity: N/A - .*|- purity: N/A|'
t "a verdict with no evidence" 1 "$F:$(ln "$F" '- purity:'): sweep purity has a verdict and no evidence" -- bash "$RC" "$F"
mk sweep-nv implementer '/^NOT VERIFIED:/d'
t "no NOT VERIFIED" 1 "$F:$(ln "$F" '## Sweep'): sweep without a closing NOT VERIFIED: line" -- bash "$RC" "$F"

# --- the stances (reviewer)
mk stance-missing reviewer '/^### The skeptic$/d'
t "stance missing, all four assigned" 1 "$F:$(ln "$F" '## Findings'): reviewer record missing ### The skeptic" -- bash "$RC" "$F" --stances all
t "a subset of stances is legal when --stances names the assigned set" 0 "RECORD-CHECK CLEAN: $F (reviewer)" -- bash "$RC" "$F" --stances operator,attacker,maintainer
t "a reviewer record is checked with every stance unless assigned otherwise" 1 "$F:$(ln "$F" '## Findings'): reviewer record missing ### The skeptic" -- bash "$RC" "$F" --kind reviewer
mk stance-one reviewer -e '/^### The operator at 2am$/d' -e '/^### The attacker$/d' -e '/^### The next maintainer$/d'
t "one stance and no --stances fails: the default is all" 1 "$F:$(ln "$F" '## Findings'): reviewer record missing ### The operator at 2am" -- bash "$RC" "$F" --kind reviewer
mk stance-renamed reviewer 's/^### The /### An /'
t "renamed stance headings with --kind reviewer fail naming the stances" 1 "$F:$(ln "$F" '## Findings'): reviewer record missing ### The skeptic" -- bash "$RC" "$F" --kind reviewer
mk stance-unknown reviewer 's/^### The skeptic$/### The cynic/'
t "an unknown stance heading" 1 "$F:$(ln "$F" '### The cynic'): unknown stance heading: The cynic" -- bash "$RC" "$F"
F="$W/stance-order.md"; o="$(ln "$FX/reviewer.md" '### The operator')"; a="$(ln "$FX/reviewer.md" '### The attacker')"; m="$(ln "$FX/reviewer.md" '### The next maintainer')"
{ sed -n "1,$((o-1))p" "$FX/reviewer.md"; sed -n "${a},$((m-1))p" "$FX/reviewer.md"; sed -n "${o},$((a-1))p" "$FX/reviewer.md"; sed -n "${m},\$p" "$FX/reviewer.md"; } > "$F"
cmp -s "$FX/reviewer.md" "$F" && bad "stance-order" "the break changed nothing"
t "stance order" 1 "$F:$(ln "$F" '### The operator'): stances out of order" -- bash "$RC" "$F"
F="$W/pre-mortem-late.md"; p="$(ln "$FX/reviewer.md" '## Pre-mortem')"; v="$(ln "$FX/reviewer.md" '## Verdict')"; n="$(ln "$FX/reviewer.md" '## Notes for orchestrator')"
{ sed -n "1,$((p-1))p" "$FX/reviewer.md"; sed -n "${v},$((n-1))p" "$FX/reviewer.md"; sed -n "${p},$((v-1))p" "$FX/reviewer.md"; sed -n "${n},\$p" "$FX/reviewer.md"; } > "$F"
cmp -s "$FX/reviewer.md" "$F" && bad "pre-mortem-late" "the break changed nothing"
t "pre-mortem placement" 1 "$F:$(ln "$F" '## Pre-mortem'): ## Pre-mortem must follow the stances and precede ## Verdict" -- bash "$RC" "$F"
mk pre-mortem-gone reviewer '/^## Pre-mortem$/d'
t "pre-mortem missing" 1 "$F:1: reviewer record missing ## Pre-mortem" -- bash "$RC" "$F"
F="$W/sources.md"; { cat "$FX/reviewer.md"; printf '\n## Sources\n- a - b\n'; } > "$F"
t "reviewer with Sources" 1 "$F:$(ln "$F" '## Sources'): reviewer record carries ## Sources" -- bash "$RC" "$F"
mk principles-verdict principles '/^## Verdict$/d'
t "principles without a verdict" 1 "$F:1: principles record missing ## Verdict" -- bash "$RC" "$F"
mk implementer-findings implementer 's/^## Summary$/## Findings/'
t "implementer carrying ## Findings instead of ## Summary" 1 "$F:1: implementer record missing ## Summary" -- bash "$RC" "$F"
for sec in Summary Commits Evidence Decisions Open; do
  mk "implementer-no-$sec" implementer "/^## $sec\$/d"
  t "implementer without ## $sec" 1 "$F:1: implementer record missing ## $sec" -- bash "$RC" "$F"
done

# --- the kind
F="$FX/implementer.md"
t "kind override fails on the stances" 1 "$F:1: reviewer record without a stance heading under ## Findings" -- bash "$RC" "$F" --kind reviewer
ts "unknown kind" 2 "usage: record-check.sh" -- bash "$RC" "$FX/implementer.md" --kind other
ts "stances on a non-reviewer record" 2 "--stances applies to reviewer records" -- bash "$RC" "$FX/implementer.md" --stances all
mk stance-attacker-gone reviewer '/^### The attacker$/d'
t "kind is inferred from any stance, not the attacker alone" 0 "RECORD-CHECK CLEAN: $F (reviewer)" -- bash "$RC" "$F" --stances operator,maintainer,skeptic
mka sweep-in-fence reviewer '$0 == "## Notes for orchestrator" { print "```"; print "## Sweep"; print "```" } { print }'
t "a heading inside a code fence is not a section" 0 "RECORD-CHECK CLEAN: $F (reviewer)" -- bash "$RC" "$F"

mka sweep-in-tilde reviewer '$0 == "## Notes for orchestrator" { print "~~~"; print "## Sweep"; print "~~~" } { print }'
t "a heading inside a tilde fence is not a section" 0 "RECORD-CHECK CLEAN: $F (reviewer)" -- bash "$RC" "$F"
mka sweep-in-lone-cr reviewer '$0 == "## Notes for orchestrator" { printf "a note\r## Sweep\n" } { print }'
t "a lone CR is not a line break: a heading after it is part of the same line" 0 "RECORD-CHECK CLEAN: $F (reviewer)" -- bash "$RC" "$F"
mka sweep-fenced implementer '$0 == "## Sweep" { print; print "```"; next } index($0, "NOT VERIFIED:") == 1 { print "```" } { print }'
t "five PASS lines inside a fence under a real ## Sweep are not the sweep" 1 "$F:$(ln "$F" '## Sweep'): sweep missing conventions" -- bash "$RC" "$F"

# A closing fence is a bare run of its own marker at least as long as the opening run: an info string does not
# close, three do not close four, four close three, and only a space or tab may lead the marker.
mka fence-info-string reviewer '$0 == "## Notes for orchestrator" { print "```"; print "```text"; print "## Sweep"; print "```" } { print }'
t "a closing line carrying an info string does not close the fence" 0 "RECORD-CHECK CLEAN: $F (reviewer)" -- bash "$RC" "$F"
mka fence-four-by-three reviewer '$0 == "## Notes for orchestrator" { print "````"; print "```"; print "## Sweep"; print "````" } { print }'
t "a four-backtick opening is not closed by three" 0 "RECORD-CHECK CLEAN: $F (reviewer)" -- bash "$RC" "$F"
mka fence-three-by-four implementer '$0 == "## Sweep" { print "```"; print "````" } { print }'
t "a three-backtick opening is closed by four" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
mka fence-form-feed implementer '$0 == "## Sweep" { printf "\f```\n" } { print }'
t "a form feed before the marker is not a fence" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
mka fence-nbsp implementer '$0 == "## Sweep" { printf "\302\240```\n" } { print }'
t "a non-breaking space before the marker is not a fence" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
# A fence opens and closes after at most three spaces (four, or a tab, is not a fence) and a CRLF closing line closes it.
mka fence-four-spaces implementer '$0 == "## Sweep" { print "    ```" } { print }'
t "a marker after four spaces is not a fence" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
mka fence-tab implementer '$0 == "## Sweep" { printf "\t```\n" } { print }'
t "a marker after a tab is not a fence" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
mka fence-three-spaces reviewer '$0 == "## Notes for orchestrator" { print "   ```"; print "## Sweep"; print "   ```" } { print }'
t "a marker after three spaces is a fence" 0 "RECORD-CHECK CLEAN: $F (reviewer)" -- bash "$RC" "$F"
mka fence-crlf-close implementer '$0 == "## Sweep" { printf "```\r\n"; printf "## Sweep\r\n"; printf "```\r\n" } { printf "%s\r\n", $0 }'
t "a CRLF closing line closes the fence" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"

# --- the research record: the schema's common fence (Findings, Sources, Notes for orchestrator)
mk research-no-sources research '/^## Sources$/d'
t "a research record without ## Sources fails naming it" 1 "$F:1: research record missing ## Sources" -- bash "$RC" "$F" --kind research
mka research-stance research '$0 == "## Sources" { print "### The skeptic" } { print }'
t "a research record carrying a stance heading is a reviewer" 1 "$F:$(ln "$F" '## Sources'): reviewer record carries ## Sources" -- bash "$RC" "$F"
t "--kind research on an implementer record fails naming Sources" 1 "$FX/implementer.md:1: research record missing ## Sources" -- bash "$RC" "$FX/implementer.md" --kind research
mka research-sweep research '$0 == "## Notes for orchestrator" { print "## Sweep" } { print }'
t "a research record carrying ## Sweep is an implementer" 1 "$F:1: implementer record missing ## Summary" -- bash "$RC" "$F"

# --- reading the file: a BOM, CRLF, quotes, the line count
F="$W/bom.md"; { printf '\357\273\277'; cat "$FX/implementer.md"; } > "$F"
t "a BOM before the frontmatter" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
F="$W/crlf.md"; sed 's/$/\r/' "$FX/implementer.md" > "$F"
t "CRLF line endings" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
mk quoted-status implementer 's/^status: .*/status: "complete"/'
t "a quoted status value" 0 "RECORD-CHECK CLEAN: $F (implementer)" -- bash "$RC" "$F"
F="$W/vtab.md"; { cat "$FX/principles.md"; for i in $(seq 1 129); do printf '\013pad\n'; done; } > "$F"
t "150 lines by wc -l is within the cap even when lines hold a vertical tab" 0 "RECORD-CHECK CLEAN: $F (principles)" -- bash "$RC" "$F"

# --- the checker's constants cover the schema's fences and the review template's stance headings
# (one way: an entry in either document that the script lacks is red)
SCHEMA="$ROOT/framework/kit/_record-schema.md"
SYNC='import importlib.util, re, sys
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("rc", sys.argv[1]); rc = importlib.util.module_from_spec(spec); spec.loader.exec_module(rc)
miss, section, fenced, frontmatter = [], "", False, False
for line in open(sys.argv[2], encoding="utf-8").read().split("\n"):
    if line.startswith("```"):
        fenced, frontmatter = not fenced, False
        continue
    if not fenced:
        section = line[3:] if line.startswith("## ") else section
        continue
    if line == "---":
        frontmatter = not frontmatter
    m = re.match(r"(##|###) (.+)$", line)
    if frontmatter and re.match(r"([a-z_]+): <", line):
        miss += [("field", line.split(":")[0])] if line.split(":")[0] not in rc.FIELDS else []
    if section == "The implementer record" and m and m.group(1) == "##" and m.group(2) not in rc.SECTIONS["implementer"] + ("Sweep",):
        miss.append(("implementer section", m.group(2)))
    if section == "The reviewer record" and m and m.group(1) == "##" and m.group(2) not in rc.SECTIONS["reviewer"]:
        miss.append(("reviewer section", m.group(2)))
    if section == "The reviewer record" and m and m.group(1) == "###" and m.group(2) not in rc.STANCE_NAMES:
        miss.append(("stance", m.group(2)))
    if section == "The principles record" and m and m.group(1) == "##" and m.group(2) not in rc.SECTIONS["principles"]:
        miss.append(("principles section", m.group(2)))
    if section == "The record" and m and m.group(1) == "##" and m.group(2) not in rc.SECTIONS["research"]:
        miss.append(("research section", m.group(2)))
    n = re.match(r"- ([a-z ]+): <PASS", line)
    if section == "The sweep" and n and n.group(1) not in rc.SWEEP_LINES:
        miss.append(("sweep line", n.group(1)))
section = ""
for line in open(sys.argv[3], encoding="utf-8").read().split("\n"):
    section = line[3:] if line.startswith("## ") else section
    m = re.match(r"### (.+)$", line)
    if section == "Review questions" and m and m.group(1) not in rc.STANCE_NAMES:
        miss.append(("review template stance", m.group(1)))
print("SCHEMA-SYNC CLEAN" if not miss else "SCHEMA-SYNC MISSING: " + ", ".join("%s %s" % x for x in miss))
sys.exit(1 if miss else 0)'
REVIEW_TPL="$ROOT/framework/kit/templates/_review.template.md"
t "the constants cover the schema's fences and the review template's stances" 0 "SCHEMA-SYNC CLEAN" -- python3 -I -c "$SYNC" "$HERE/../record-check.py" "$SCHEMA" "$REVIEW_TPL"
# the research tuple against the common fence: Sources deleted from the tuple on a scratch copy is red
cp "$HERE/../mdlines.py" "$W/mdlines.py"  # a scratch copy of the script imports the reader from its own folder
cp "$HERE/../record-check.py" "$W/rc-no-sources.py"
sed -i.bak 's/"Findings", "Sources", "Notes for orchestrator"/"Findings", "Notes for orchestrator"/' "$W/rc-no-sources.py"
cmp -s "$HERE/../record-check.py" "$W/rc-no-sources.py" && bad "sync-no-sources" "the break changed nothing: sed on the research tuple"
t "the constants miss Sources when the research tuple loses it" 1 "SCHEMA-SYNC MISSING: research section Sources" -- python3 -I -c "$SYNC" "$W/rc-no-sources.py" "$SCHEMA" "$REVIEW_TPL"
# each break below deletes ONE entry on a scratch copy of the script and names it in the output
cp "$HERE/../record-check.py" "$W/rc-no-verdict.py"; sed -i.bak 's/"principles": ("Findings", "Verdict", "Notes for orchestrator")/"principles": ("Findings", "Notes for orchestrator")/' "$W/rc-no-verdict.py"
cmp -s "$HERE/../record-check.py" "$W/rc-no-verdict.py" && bad "sync-principles" "the break changed nothing"
t "SYNC sees a principles section the script lacks" 1 "SCHEMA-SYNC MISSING: principles section Verdict" -- python3 -I -c "$SYNC" "$W/rc-no-verdict.py" "$SCHEMA" "$REVIEW_TPL"
cp "$HERE/../record-check.py" "$W/rc-no-skeptic.py"; sed -i.bak 's/("skeptic", "The skeptic")/("skeptic", "The doubter")/' "$W/rc-no-skeptic.py"
cmp -s "$HERE/../record-check.py" "$W/rc-no-skeptic.py" && bad "sync-stance" "the break changed nothing"
t "SYNC sees a review template stance the script lacks" 1 "SCHEMA-SYNC MISSING: stance The skeptic, review template stance The skeptic" -- python3 -I -c "$SYNC" "$W/rc-no-skeptic.py" "$SCHEMA" "$REVIEW_TPL"

# --- the reader is loaded by its file path: a missing or broken mdlines.py is exit 2 and one line, and a module of that name elsewhere on sys.path cannot stand in for it
mkdir -p "$W/nomd" "$W/badmd" "$W/stub"; WN="$(cd "$W" && pwd)"  # the folder as the script reads it from __file__, no doubled slash
cp "$HERE/../record-check.py" "$W/nomd/record-check.py"; cp "$HERE/../record-check.py" "$W/badmd/record-check.py"
printf 'def broken(:\n' > "$W/badmd/mdlines.py"
printf 'def read_lines(path):\n    return []\n\n\ndef live_lines(lines):\n    return []\n' > "$W/stub/mdlines.py"
t "a missing mdlines.py is exit 2 and one line, not a rule failure" 2 "record-check: cannot load $WN/nomd/mdlines.py: FileNotFoundError" -- python3 -I -B "$WN/nomd/record-check.py" "$FX/implementer.md"
t "an mdlines.py that does not parse is exit 2 and one line" 2 "record-check: cannot load $WN/badmd/mdlines.py: SyntaxError" -- python3 -I -B "$WN/badmd/record-check.py" "$FX/implementer.md"
# the stub leads sys.path, as a module installed in site-packages would; runpy leaves the script's folder off the path
SHADOW='import runpy, sys
sys.path.insert(0, sys.argv[1]); sys.argv = sys.argv[2:]
runpy.run_path(sys.argv[0], run_name="__main__")'
t "a stub mdlines ahead on sys.path does not change the reading" 0 "RECORD-CHECK CLEAN: $FX/implementer.md (implementer)" -- python3 -I -B -c "$SHADOW" "$W/stub" "$HERE/../record-check.py" "$FX/implementer.md"
t "the stub is a real shadow: a plain import of mdlines finds it first" 0 "STUB-FIRST" -- python3 -I -B -c 'import sys; sys.path.insert(0, sys.argv[1]); import mdlines; print("STUB-FIRST" if mdlines.read_lines("x") == [] else "NOT-STUB")' "$W/stub"

# --- NEGATIVE CONTROL: two breaks give two lines and the count, so a pass here is not silence
F="$W/two-breaks.md"; sed -e 's/^date: .*/date: 7 Dec/' -e '/^- reuse:/d' "$FX/implementer.md" > "$F"
t "negative control: first break" 1 "$F:$(ln "$F" 'date:'): date not YYYY-MM-DD" -- bash "$RC" "$F"
t "negative control: second break" 1 "$F:$(ln "$F" '## Sweep'): sweep missing reuse" -- bash "$RC" "$F"
t "negative control: the count" 1 "RECORD-CHECK FAILED: 2 problem(s) in $F (implementer)" -- bash "$RC" "$F"

echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

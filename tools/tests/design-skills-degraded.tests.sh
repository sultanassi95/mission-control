#!/usr/bin/env bash
# The four design skills declare their optional tools (framework/engineering-standard.md, "Optional
# augmentation", rules 1 to 3). Each SKILL.md under .claude/skills/design-{new,adopt,review,artifact}
# carries an `## Optional tools` section that either says `This skill uses no optional tool.` or holds
# one sentence (print its `DEGRADED:` line once, at the step the row names, then do that step without the
# tool) and one table: tool, what it adds, what is lost without it, the exact line. This suite reads the
# skill texts; it runs no tool.
#
# Per skill it asserts:
#   - the section exists, with the sentence above or the no-tool line;
#   - each row's line is `DEGRADED: <tool> unavailable - <what was skipped>` with the row's own tool,
#     except the `playwright` row, whose line must equal the one the browser harness prints
#     (framework/kit/verify/web/run.sh), so the tool has one line and not two;
#   - every optional tool the prose introduces with an availability phrase ("where installed", "where
#     available", "where a browser is available", "where publishing is not available", "where one is
#     available", and the "if"/"when" forms) is covered by a row: each sentence holding the phrase must name a
#     declared tool, and each item of a "where installed:" list must too;
#   - every tool in the KNOWN list that the prose names has a row (or is named as required in the section);
#   - every row names a tool the prose still uses, matched by the whole tool name;
#   - a skill that says it has no tool names none and has no availability wording.
# Then negative controls on scratch copies prove each check can fail and that the failure names the skill.
#
# Not tested here (rule 4's executed absent path): a skill is instructions a model follows, so there is no
# process to run with the tool missing and a line to capture. That test needs a recorded agent run per
# skill with and without each tool, read for the printed line. Out of scope here; this suite proves the
# declaration exists and agrees with the prose, and nothing about a live run.
#
# Run: bash tools/tests/design-skills-degraded.tests.sh
# DESIGN_SKILLS_DIR names a skills folder to read instead of .claude/skills (a scratch copy with a planted break).
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
skills_dir="${DESIGN_SKILLS_DIR:-$repo/.claude/skills}"
SKILLS="design-new design-adopt design-review design-artifact"

# problems <skill file>: one line per problem, prefixed with the skill's name; nothing when clean.
# KNOWN is the second net behind the availability phrases: a tool the prose names without such a phrase.
PY="$(cat <<'PYEOF'
import os, re, sys

path, repo = sys.argv[1], sys.argv[2]
name = os.path.basename(os.path.dirname(path))
out = []


def problem(msg):
    out.append("%s: %s" % (name, msg))


KNOWN = [
    ("impeccable", r"impeccable"),
    ("playwright", r"playwright|(?<![a-z])axe(?![a-z])"),
    ("mmdc", r"mmdc"),
    ("designsync", r"designsync"),
    ("frontend-design", r"frontend-design"),
    ("mobile-app-ui-design", r"mobile-app-ui-design"),
    ("artifact-design", r"artifact-design|artifact design guidance"),
    ("dataviz", r"dataviz"),
    ("slides and document types", r"slides and document types|published slides"),
    ("doc-voice", r"doc-voice"),
    ("artifact publishing", r"publishing is (?:not )?available|publish as a private artifact"),
]
AVAILABLE = re.compile(r"\b(?:where|if|when)\b[^.;:\n]{0,40}?\b(?:installed|available)\b", re.I)
SENTENCE = re.compile(r"print its `DEGRADED:` line once[^.]*then do that step without the tool")


def has(pattern, text):
    return re.search(pattern, text, re.I) is not None


def finish():
    print("\n".join(out))
    sys.exit(0)


if not os.path.isfile(path):
    problem("SKILL.md not found at %s" % path)
    finish()
lines = open(path).read().split("\n")
starts = [i for i, l in enumerate(lines) if re.match(r"^## Optional tools\s*$", l)]
if not starts:
    problem("no '## Optional tools' section")
    finish()
start = starts[0]
end = next((j for j in range(start + 1, len(lines)) if lines[j].startswith("## ")), len(lines))
section = lines[start + 1:end]
rest = lines[:start] + lines[end:]
if rest and rest[0].strip() == "---":
    close = next((j for j in range(1, len(rest)) if rest[j].strip() == "---"), None)
    if close is not None:
        rest = rest[close + 1:]
prose = "\n".join(rest)
table = [l for l in section if l.startswith("|")]
words = re.sub(r"\s+", " ", " ".join(l.strip() for l in section if not l.startswith("|") and l.strip()))

# prose pieces: split blocks at blank lines and before each numbered or bulleted item, then into sentences
pieces = []
for block in re.split(r"\n\s*\n", prose):
    for item in re.split(r"\n\s*(?:\d+\.|-)\s", block):
        flat = re.sub(r"\s+", " ", item).strip()
        pieces.extend(s for s in re.split(r"(?<=[.!?])\s+", flat) if s)

if "This skill uses no optional tool." in [l.strip() for l in section]:
    if table:
        problem("says it uses no optional tool but also holds a table")
    for key, pat in KNOWN:
        if has(pat, prose):
            problem("says it uses no optional tool but its prose names %s" % key)
    if any(AVAILABLE.search(s) for s in pieces):
        problem("says it uses no optional tool but its prose has availability wording ('where installed' and the like)")
    finish()

if not table or not re.match(r"^\|\s*Tool\s*\|", table[0]) or len(table) < 3:
    problem("the section has neither a table headed Tool with a row nor the no-tool line")
    finish()
if not SENTENCE.search(words):
    problem("the section does not say where the line prints and that the step still runs "
            "(a sentence: print its `DEGRADED:` line once, at the step the row names, then do that step without the tool)")

harness = None
try:
    harness_src = open(os.path.join(repo, "framework/kit/verify/web/run.sh")).read()
    m = re.search(r'echo "(DEGRADED: [^"]+)"', harness_src)
    harness = m.group(1) if m else None
except OSError:
    pass

rows = []
seen = set()
for row in table[2:]:
    cells = [c.strip() for c in row.strip().strip("|").split("|")]
    if len(cells) != 4 or not cells[0].strip("`"):
        problem("a table row does not have the four cells: %s" % row[:60])
        continue
    tool, line = cells[0].strip("`"), cells[3].strip("`").strip()
    if tool.lower() in seen:
        problem("%s has two rows" % tool)
    seen.add(tool.lower())
    if not line:
        problem("%s has no DEGRADED line" % tool)
    elif tool.lower() == "playwright":
        if harness is None:
            problem("cannot read the harness's line from framework/kit/verify/web/run.sh")
        elif line != harness:
            problem("%s's line is not the harness's own (%s): %s" % (tool, harness, line))
    elif not re.match(r"^DEGRADED: %s unavailable - \S" % re.escape(tool), line):
        problem("%s's line is not 'DEGRADED: %s unavailable - <what was skipped>': %s" % (tool, tool, line))
    pat = next((p for k, p in KNOWN if k == tool.lower()), re.escape(tool))
    rows.append((tool, pat))
    if not has(pat, prose):
        problem("%s has a row but the prose no longer names it" % tool)

declared = [p for _, p in rows] + [p for k, p in KNOWN if has(p, words)]

for key, pat in KNOWN:
    if has(pat, prose) and key not in seen and not has(pat, words):
        problem("the prose names %s but the table has no row for it" % key)

for s in pieces:
    if not AVAILABLE.search(s):
        continue
    if not any(has(p, s) for p in declared):
        problem("'%s' says a tool is optional but no row covers it" % s[:90])
    m = re.search(r"\b(?:where|if|when) installed:\s*(.*)$", s, re.I)
    if m:
        for item in re.split(r"[;,]", m.group(1)):
            item = item.strip()
            if not item or re.match(r"(?:which|that)\b", item):
                continue
            if not any(has(p, item) for p in declared):
                problem("'%s' is listed 'where installed' but no row covers it" % item[:60])
finish()
PYEOF
)"
problems() { python3 -I -c "$PY" "$1" "$repo"; }
section_rows() { awk '/^## Optional tools[[:space:]]*$/{s=1; next} s && /^## /{exit} s{print}' "$1" | grep -cE '^\| `'; }

pass=0; fail=0
ok()  { pass=$((pass + 1)); echo "  ok   $1"; }
bad() { fail=$((fail + 1)); echo "  FAIL $1"; }

echo "the skills as shipped"
for s in $SKILLS; do
  out="$(problems "$skills_dir/$s/SKILL.md")"
  if [ -z "$out" ]; then
    ok "$s: section, lines and prose agree ($(section_rows "$skills_dir/$s/SKILL.md") tool rows)"
  else
    while IFS= read -r p; do bad "$p"; done <<< "$out"
  fi
done

# Negative controls: a scratch copy of a skill with one planted break; the suite must report the skill and the rule.
work="$(mktemp -d "${TMPDIR:-/tmp}/design-degraded.XXXXXX")"
trap 'rm -rf "$work"' EXIT
real="$repo/.claude/skills"

# plant <case> <skill> <perl substitution>: copy, apply the break, assert it applied by cmp against the real file
plant() {
  local case="$1" skill="$2" script="$3" dest="$work/$1/$2"
  mkdir -p "$dest"; cp "$real/$skill/SKILL.md" "$dest/SKILL.md"
  perl -0pi -e "$script" "$dest/SKILL.md"
  if cmp -s "$real/$skill/SKILL.md" "$dest/SKILL.md"; then echo "BREAK DID NOT APPLY: $case" >&2; return 1; fi
  printf '%s' "$dest/SKILL.md"
}
expect() { # expect <label> <file> <regex the problems must match>
  local label="$1" file="$2" want="$3" out
  [ -z "$file" ] && { bad "$label: the break did not apply"; return; }
  out="$(problems "$file")"
  if printf '%s\n' "$out" | grep -qE "$want"; then ok "$label"; else bad "$label (problems were: ${out:-none})"; fi
}

echo "negative controls: each planted break is named"
f="$(plant noline design-review 's/(\| `playwright` .*?)`DEGRADED: playwright unavailable - [^`]*`/$1/')"
expect "a row without its line names design-review and playwright" "$f" '^design-review: playwright has no DEGRADED line'
f="$(plant drift design-review 's/`DEGRADED: playwright unavailable - axe and snapshots skipped`/`DEGRADED: Playwright unavailable - view rendering skipped`/')"
expect "a playwright line that is not the harness's own names design-review" "$f" "^design-review: playwright's line is not the harness's own"
f="$(plant badline design-new 's/DEGRADED: impeccable unavailable/DEGRADED: impeccable missing/')"
expect "a line off the fixed shape names design-new and impeccable" "$f" "^design-new: impeccable's line is not"
f="$(plant norow design-new 's/^\| `frontend-design` .*\n//m')"
expect "a listed tool with no row names design-new and frontend-design" "$f" '^design-new: the prose names frontend-design but the table has no row'
f="$(plant nosection design-adopt 's/^## Optional tools/## Notes/m')"
expect "a missing section names design-adopt" "$f" "^design-adopt: no '## Optional tools' section"
f="$(plant stale design-adopt 's/(^\| `impeccable` .*\n)/$1| `playwright` | x | y | `DEGRADED: playwright unavailable - axe and snapshots skipped` |\n/m')"
expect "a row for a tool the prose no longer uses names design-adopt and playwright" "$f" '^design-adopt: playwright has a row but the prose no longer names it'
f="$(plant noprint design-artifact 's/print its `DEGRADED:` line once/note its line once/')"
expect "a section that does not say where the line prints names design-artifact" "$f" '^design-artifact: the section does not say where'
f="$(plant skipstep design-new 's/then do that step without the tool/then skip that step/')"
expect "a section that tells the agent to skip the step names design-new" "$f" '^design-new: the section does not say where the line prints and that the step still runs'
f="$(plant lighthouse1 design-review 's/axe-core for the automatic checks\./axe-core for the automatic checks, Lighthouse for the performance budget./')"
expect "a tool added to the 'where installed' list names design-review and Lighthouse" "$f" "^design-review: 'Lighthouse for the performance budget"
f="$(plant lighthouse2 design-new 's/^## Comp mode$/Lighthouse for the performance budget where installed.\n\n## Comp mode/m')"
expect "a sentence with an availability phrase and no row names design-new" "$f" "^design-new: 'Lighthouse for the performance budget where installed.' says a tool is optional but no row covers it"
f="$(plant mmdc design-new 's/1\. \*\*Brief\.\*\*/1. **Brief** (diagrams render with mmdc)./')"
expect "a KNOWN tool named without a row names design-new and mmdc" "$f" '^design-new: the prose names mmdc but the table has no row'
f="$(plant required design-artifact 's/ and the doc-voice skill \(both at step 6\)//')"
expect "a tool no longer named as required names design-artifact and doc-voice" "$f" '^design-artifact: the prose names doc-voice but the table has no row'
f="$(plant wholename design-adopt 's/^\| `impeccable` \|/| `impeccable documenter` |/m')"
expect "a row named impeccable documenter does not stand in for impeccable" "$f" '^design-adopt: the prose names impeccable but the table has no row'

# The no-tool form: clean when true, named when the prose still names a tool or has availability wording.
mkdir -p "$work/notool/design-artifact"
notool="$work/notool/design-artifact/SKILL.md"
printf '%s\n' '---' 'name: design-artifact' '---' '# t' '' '## Optional tools' '' 'This skill uses no optional tool.' '' '## Steps' 'Write the page.' > "$notool"
out="$(problems "$notool")"
if [ -z "$out" ]; then ok "the no-tool line passes on a skill that names no tool"; else bad "the no-tool line was refused: $out"; fi
printf '%s\n' '---' 'name: design-artifact' '---' '# t' '' '## Optional tools' '' 'This skill uses no optional tool.' '' '## Steps' 'Use dataviz for charts.' > "$notool"
expect "the no-tool line over prose naming dataviz names design-artifact and dataviz" "$notool" '^design-artifact: says it uses no optional tool but its prose names dataviz'
printf '%s\n' '---' 'name: design-artifact' '---' '# t' '' '## Optional tools' '' 'This skill uses no optional tool.' '' '## Steps' 'Run the linter where installed.' > "$notool"
expect "the no-tool line over 'where installed' wording names design-artifact" "$notool" '^design-artifact: says it uses no optional tool but its prose has availability wording'

echo "---"
echo "design-skills-degraded tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]

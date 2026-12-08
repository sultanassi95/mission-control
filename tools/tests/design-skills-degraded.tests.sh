#!/usr/bin/env bash
# The four design skills declare their optional tools (framework/engineering-standard.md, "Optional
# augmentation", rules 1 to 3). Each SKILL.md under .claude/skills/design-{new,adopt,review,artifact}
# carries an `## Optional tools` section that either says `This skill uses no optional tool.` or holds
# one table (tool, what it adds, what is lost without it, the exact line) and a sentence saying where
# the line prints. This suite reads the skill texts; it runs no tool.
#
# Per skill it asserts: the section exists; each table row's line has the shape
# `DEGRADED: <tool> unavailable - <what was skipped>` with the row's own tool name; the section says
# where the line prints; every optional tool the skill's prose names (the KNOWN list below) has a row;
# every row names a tool the prose still uses (no stale row); a skill that says it has no tool names none
# and has no "where installed" wording. Then negative controls on scratch copies prove each of those
# checks can fail, and that the failure names the skill.
#
# Not tested here (rule 4's executed absent path): a skill is instructions a model follows, so there is
# no process to run with the tool missing and a line to capture from stderr. That test needs a recorded
# agent run per skill with and without the tool, read for the printed line. It is out of scope; this suite
# proves the declaration and the line exist and match the prose, and nothing about a live run.
#
# Run: bash tools/tests/design-skills-degraded.tests.sh
# DESIGN_SKILLS_DIR names a skills folder to read instead of .claude/skills (a scratch copy with a planted break).
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
skills_dir="${DESIGN_SKILLS_DIR:-$repo/.claude/skills}"
SKILLS="design-new design-adopt design-review design-artifact"

# KNOWN optional tools: canonical key (a table cell must contain it, any case) and the pattern that
# names it in prose (grep -E, any case). A tool a skill names that is missing here is invisible to the
# prose check, so a new optional tool is added to this list in the same change.
KNOWN='impeccable|impeccable
axe-core|(^|[^a-z])axe([^a-z]|$)
Playwright|playwright
mmdc|mmdc
DesignSync|designsync
frontend-design|frontend-design
mobile-app-ui-design|mobile-app-ui-design
artifact-design|artifact design guidance|artifact-design
dataviz|dataviz
slides and document types|slides and document types|published slides type
doc-voice|doc-voice
artifact publishing|publishing is not available'
# The pattern is everything after the first '|' of a KNOWN line; the key is before it.

section_of() { awk '/^## Optional tools[[:space:]]*$/{s=1; next} s && /^## /{exit} s{print}' "$1"; }
prose_of() {
  # the file without its frontmatter and without the Optional tools section
  awk '
    NR==1 && /^---[[:space:]]*$/ {fm=1; next}
    fm && /^---[[:space:]]*$/ {fm=0; next}
    fm {next}
    /^## Optional tools[[:space:]]*$/ {skip=1; next}
    skip && /^## / {skip=0}
    skip {next}
    {print}' "$1"
}
trim() { local s="$1"; s="${s#"${s%%[![:space:]]*}"}"; s="${s%"${s##*[![:space:]]}"}"; printf '%s' "$s"; }

# problems <skill file>: one line per problem, prefixed with the skill's name; nothing when clean.
problems() {
  local file="$1" name; name="$(basename "$(dirname "$file")")"
  local section prose rows tool line key pat hit
  if [ ! -f "$file" ]; then echo "$name: SKILL.md not found at $file"; return; fi
  if ! grep -qE '^## Optional tools[[:space:]]*$' "$file"; then
    echo "$name: no '## Optional tools' section"; return
  fi
  section="$(section_of "$file")"; prose="$(prose_of "$file")"
  rows="$(printf '%s\n' "$section" | grep -E '^\|' | sed '1,2d')"

  if printf '%s\n' "$section" | grep -qxF 'This skill uses no optional tool.'; then
    [ -n "$rows" ] && echo "$name: says it uses no optional tool but also holds a table"
    while IFS='|' read -r key pat; do
      [ -z "$key" ] && continue
      if printf '%s\n' "$prose" | grep -qiE "$pat"; then echo "$name: says it uses no optional tool but its prose names $key"; fi
    done <<< "$KNOWN"
    if printf '%s\n' "$prose" | grep -qiE 'where installed|if installed|when installed'; then
      echo "$name: says it uses no optional tool but its prose has 'where installed' wording"
    fi
    return
  fi

  if ! printf '%s\n' "$section" | grep -E '^\|' | head -1 | grep -qiE '^\|[[:space:]]*Tool[[:space:]]*\|'; then
    echo "$name: the section has neither a table headed Tool nor the no-tool line"; return
  fi
  if [ -z "$rows" ]; then echo "$name: the table has no rows"; return; fi
  if ! printf '%s\n' "$section" | grep -v '^|' | grep -q 'DEGRADED:' \
     || ! printf '%s\n' "$section" | grep -v '^|' | grep -qi 'print' \
     || ! printf '%s\n' "$section" | grep -v '^|' | grep -qi 'step'; then
    echo "$name: the section does not say where the DEGRADED line prints (a sentence with DEGRADED:, print and step)"
  fi

  local tools=""
  while IFS= read -r row; do
    [ -z "$row" ] && continue
    tool="$(trim "$(printf '%s' "$row" | awk -F'|' '{print $2}')")"; tool="${tool//\`/}"
    line="$(trim "$(printf '%s' "$row" | awk -F'|' '{print $5}')")"; line="${line//\`/}"
    if [ -z "$tool" ]; then echo "$name: a table row has no tool"; continue; fi
    tools="$tools"$'\n'"$tool"
    if [ -z "$line" ]; then echo "$name: $tool has no DEGRADED line"; continue; fi
    case "$line" in
      "DEGRADED: $tool unavailable - "?*) ;;
      *) echo "$name: $tool's line is not 'DEGRADED: $tool unavailable - <what was skipped>': $line" ;;
    esac
    # the row must be a known tool whose prose pattern still matches (no stale row)
    hit=""
    while IFS='|' read -r key pat; do
      [ -z "$key" ] && continue
      if printf '%s' "$tool" | grep -qiF "$key"; then
        hit=1
        printf '%s\n' "$prose" | grep -qiE "$pat" || echo "$name: $tool has a row but the prose no longer names it"
      fi
    done <<< "$KNOWN"
    [ -z "$hit" ] && echo "$name: $tool is not in the suite's KNOWN list, add it there"
  done <<< "$rows"

  # every known tool the prose names has a row
  while IFS='|' read -r key pat; do
    [ -z "$key" ] && continue
    if printf '%s\n' "$prose" | grep -qiE "$pat"; then
      printf '%s\n' "$tools" | grep -qiF "$key" || echo "$name: the prose names $key but the table has no row for it"
    fi
  done <<< "$KNOWN"
}

pass=0; fail=0
ok()  { pass=$((pass + 1)); echo "  ok   $1"; }
bad() { fail=$((fail + 1)); echo "  FAIL $1"; }

echo "the skills as shipped"
for s in $SKILLS; do
  out="$(problems "$skills_dir/$s/SKILL.md")"
  if [ -z "$out" ]; then
    rows_n="$(section_of "$skills_dir/$s/SKILL.md" | grep -cE '^\| `')"
    ok "$s: section, lines and prose agree ($rows_n tool rows)"
  else
    while IFS= read -r p; do bad "$p"; done <<< "$out"
  fi
done

# Negative controls: a scratch copy of a skill with one planted break; the suite must report the skill and the rule.
work="$(mktemp -d "${TMPDIR:-/tmp}/design-degraded.XXXXXX")"
trap 'rm -rf "$work"' EXIT
real="$repo/.claude/skills"

# plant <case> <skill> <sed script>: copy, apply the break, assert it applied by diffing against the real file
plant() {
  local case="$1" skill="$2" script="$3" dest="$work/$1/$2"
  mkdir -p "$dest"; cp "$real/$skill/SKILL.md" "$dest/SKILL.md"
  sed -i.bak "$script" "$dest/SKILL.md"; rm -f "$dest/SKILL.md.bak"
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
f="$(plant noline design-review '/^| `axe-core`/s/`DEGRADED: axe-core unavailable - [^`]*`//')"
expect "a row without its DEGRADED line names design-review and axe-core" "$f" '^design-review: axe-core has no DEGRADED line'
f="$(plant badline design-new '/^| `impeccable`/s/DEGRADED: impeccable unavailable/DEGRADED: impeccable missing/')"
expect "a line off the fixed shape names design-new and impeccable" "$f" "^design-new: impeccable's line is not"
f="$(plant norow design-review '/^| `Playwright`/d')"
expect "a tool the prose names but the table lacks names design-review and Playwright" "$f" '^design-review: the prose names Playwright but the table has no row'
f="$(plant nosection design-adopt '/^## Optional tools/s/Optional tools/Notes/')"
expect "a missing section names design-adopt" "$f" "^design-adopt: no '## Optional tools' section"
f="$(plant stale design-adopt '/^| `impeccable documenter`/a\
| `Playwright` | x | y | `DEGRADED: Playwright unavailable - z` |')"
expect "a row for a tool the prose no longer uses names design-adopt and Playwright" "$f" '^design-adopt: Playwright has a row but the prose no longer names it'
f="$(plant noprint design-artifact 's/print its `DEGRADED:` line once/note its line once/')"
expect "a section that does not say where the line prints names design-artifact" "$f" '^design-artifact: the section does not say where'

# The no-tool form: clean when true, named when the prose still names a tool.
mkdir -p "$work/notool/design-artifact"
printf '%s\n' '---' 'name: design-artifact' '---' '# t' '' '## Optional tools' '' 'This skill uses no optional tool.' '' '## Steps' 'Write the page.' > "$work/notool/design-artifact/SKILL.md"
out="$(problems "$work/notool/design-artifact/SKILL.md")"
if [ -z "$out" ]; then ok "the no-tool line passes on a skill that names no tool"; else bad "the no-tool line was refused: $out"; fi
printf '%s\n' '---' 'name: design-artifact' '---' '# t' '' '## Optional tools' '' 'This skill uses no optional tool.' '' '## Steps' 'Use dataviz where installed.' > "$work/notool/design-artifact/SKILL.md"
expect "the no-tool line over prose naming dataviz names design-artifact and dataviz" "$work/notool/design-artifact/SKILL.md" '^design-artifact: says it uses no optional tool but its prose names dataviz'

echo "---"
echo "design-skills-degraded tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]

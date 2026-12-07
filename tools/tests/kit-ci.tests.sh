#!/usr/bin/env bash
# The kit's ci/ files and the copies installed on this repository stay
# byte-identical, over three pairs (PR template, reviewer workflow, reviewer
# cap script); each pair's negative control proves the comparison can fail.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
t() { local name="$1" want="$2"; shift 2; "$@" >/dev/null 2>&1; local got=$?
  if [ "$got" -eq "$want" ]; then echo "ok   - $name"; PASS=$((PASS+1));
  else echo "FAIL - $name (want exit $want, got $got)"; FAIL=$((FAIL+1)); fi; }

# each pair: the kit's file, and the copy installed on this repository
pair() { local kit="$1" inst="$2" label="$3"
  t "the kit $label exists" 0 test -s "$ROOT/$kit"
  t "the installed $label exists" 0 test -s "$ROOT/$inst"
  t "kit $label and the installed copy are byte-identical" 0 cmp -s "$ROOT/$kit" "$ROOT/$inst"
  cp "$ROOT/$kit" "$W/drifted"; printf '\n# drift\n' >> "$W/drifted"
  t "NEGATIVE CONTROL: a $label copy with one extra line fails the comparison" 1 cmp -s "$ROOT/$kit" "$W/drifted"; }
pair framework/kit/ci/PULL_REQUEST_TEMPLATE.md .github/PULL_REQUEST_TEMPLATE.md "PR template"
pair framework/kit/ci/claude-review.yml .github/workflows/claude-review.yml "reviewer workflow"
pair framework/kit/ci/claude-review-cap.sh .github/claude-review-cap.sh "reviewer cap script"

echo "kit-ci tests: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

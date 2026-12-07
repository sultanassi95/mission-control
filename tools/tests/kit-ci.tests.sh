#!/usr/bin/env bash
# The kit's ci/ files and the copies installed on this repository stay
# byte-identical; the negative control proves the comparison can fail.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
t() { local name="$1" want="$2"; shift 2; "$@" >/dev/null 2>&1; local got=$?
  if [ "$got" -eq "$want" ]; then echo "ok   - $name"; PASS=$((PASS+1));
  else echo "FAIL - $name (want exit $want, got $got)"; FAIL=$((FAIL+1)); fi; }

KIT="$ROOT/framework/kit/ci/PULL_REQUEST_TEMPLATE.md"; INSTALLED="$ROOT/.github/PULL_REQUEST_TEMPLATE.md"
t "the kit PR template exists" 0 test -s "$KIT"
t "the installed PR template exists" 0 test -s "$INSTALLED"
t "kit PR template and the installed copy are byte-identical" 0 cmp -s "$KIT" "$INSTALLED"

cp "$KIT" "$W/drifted.md"; printf '\n## Extra\n' >> "$W/drifted.md"
t "NEGATIVE CONTROL: a copy with one extra section fails the comparison" 1 cmp -s "$KIT" "$W/drifted.md"

echo "kit-ci tests: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

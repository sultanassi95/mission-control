#!/usr/bin/env bash
# The kit's ci/ and verify/web files and the copies installed on this repository
# stay byte-identical: every file under framework/kit/ci goes to .github, and every
# file under framework/kit/verify/web goes to tools/app/verify/web. Walking the
# kit folders means a new kit file with no installed copy fails here. Identity
# needs no browser, so it does not sit behind the harness suite's chromium check.
# Each pair's negative control proves the comparison can fail.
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
for k in "$ROOT"/framework/kit/ci/*; do
  n="$(basename "$k")"
  case "$n" in claude-review.yml) inst=".github/workflows/$n" ;; *) inst=".github/$n" ;; esac
  pair "framework/kit/ci/$n" "$inst" "ci/$n"
done
for k in "$ROOT"/framework/kit/verify/web/*; do
  n="$(basename "$k")"
  pair "framework/kit/verify/web/$n" "tools/app/verify/web/$n" "verify/web/$n"
done

echo "kit-ci tests: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

#!/usr/bin/env bash
# Tests for the pull request reviewer's size cap (framework/kit/ci/claude-review-cap.sh)
# and the workflow's inert-without-a-key guard. No GitHub is involved: the cap
# is run on fixture counts, and the workflow is read as text. Each pass case has
# a negative control beside it, so the suite can fail in both directions.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; PASS=0; FAIL=0
CAP="$ROOT/framework/kit/ci/claude-review-cap.sh"
KITWF="$ROOT/framework/kit/ci/claude-review.yml"
INSTALLED="$ROOT/.github/workflows/claude-review.yml"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
ok() { echo "ok   - $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL - $1 ($2)"; FAIL=$((FAIL+1)); }
t() { local name="$1" want="$2"; shift 2; "$@" >/dev/null 2>&1; local got=$?
  if [ "$got" -eq "$want" ]; then ok "$name"; else bad "$name" "want exit $want, got $got"; fi; }
# tout <name> <want exit> <stdout must contain, repeatable via |> -- <command...>
tout() { local name="$1" want="$2" needles="$3"; shift 4
  local out got; out="$("$@" 2>/dev/null)"; got=$?
  if [ "$got" -ne "$want" ]; then bad "$name" "want exit $want, got $got"; return; fi
  local IFS='|' n; for n in $needles; do
    case "$out" in *"$n"*) ;; *) bad "$name" "output lacks '$n': $out"; return ;; esac
  done; ok "$name"; }
cap() { local files="$1" lines="$2"; shift 2; env "$@" bash "$CAP" "$files" "$lines"; }

# --- under the cap
tout "in cap: 3 files, 120 lines under caps 20 and 800 prints the ok line" 0 \
  "cap: ok, 3 files, 120 changed lines" -- cap 3 120 MAX_FILES=20 MAX_DIFF_LINES=800
tout "in cap: a count exactly at both caps is under them" 0 \
  "cap: ok, 25 files, 1500 changed lines" -- cap 25 1500 MAX_FILES=25 MAX_DIFF_LINES=1500
tout "in cap: with no caps in the environment, 25 files and 1500 lines still pass" 0 \
  "cap: ok, 25 files, 1500 changed lines" -- env -u MAX_FILES -u MAX_DIFF_LINES bash "$CAP" 25 1500

# --- over the cap, and the skip comment names both counts and both caps
tout "over cap on files: 26 files exits 3 and the comment names both counts and both caps" 3 \
  "Review skipped|26 files|10 lines|cap of 20 files|800 lines|raise the cap in the reviewer workflow's env block (claude-review.yml)" -- \
  cap 26 10 MAX_FILES=20 MAX_DIFF_LINES=800
tout "over cap on lines: 801 lines exits 3 and the comment names both counts and both caps" 3 \
  "Review skipped|2 files|801 lines|cap of 20 files|800 lines|Split it" -- \
  cap 2 801 MAX_FILES=20 MAX_DIFF_LINES=800
tout "over cap with the defaults: 26 files names 25 files and 1500 lines" 3 \
  "26 files|cap of 25 files or 1500 lines" -- env -u MAX_FILES -u MAX_DIFF_LINES bash "$CAP" 26 1
tout "over cap with the defaults: 1501 lines names 25 files and 1500 lines" 3 \
  "1501 lines|cap of 25 files or 1500 lines" -- env -u MAX_FILES -u MAX_DIFF_LINES bash "$CAP" 1 1501

# --- the boundary: equal to a cap passes (control), one over fails (NEGATIVE CONTROL)
tout "boundary: files equal to the cap pass" 0 "cap: ok, 20 files, 1 changed lines" -- \
  cap 20 1 MAX_FILES=20 MAX_DIFF_LINES=800
tout "NEGATIVE CONTROL boundary: files one over the cap fail" 3 "21 files" -- \
  cap 21 1 MAX_FILES=20 MAX_DIFF_LINES=800
tout "boundary: lines equal to the cap pass" 0 "cap: ok, 1 files, 800 changed lines" -- \
  cap 1 800 MAX_FILES=20 MAX_DIFF_LINES=800
tout "NEGATIVE CONTROL boundary: lines one over the cap fail" 3 "801 lines" -- \
  cap 1 801 MAX_FILES=20 MAX_DIFF_LINES=800

# --- usage: exit 2 with a usage line on stderr
t "usage: no arguments exit 2" 2 bash "$CAP"
t "usage: one argument exits 2" 2 bash "$CAP" 3
t "usage: three arguments exit 2" 2 bash "$CAP" 3 4 5
t "usage: a non-numeric file count exits 2" 2 bash "$CAP" three 120
t "usage: a non-numeric line count exits 2" 2 bash "$CAP" 3 12x
t "usage: a negative count exits 2" 2 bash "$CAP" -3 120
t "usage: an empty count exits 2" 2 bash "$CAP" "" 120
t "usage: a non-numeric cap in the environment exits 2" 2 env MAX_FILES=many bash "$CAP" 3 120
err="$(bash "$CAP" 2>&1 >/dev/null)"
case "$err" in usage:*) ok "usage: the line goes to stderr and starts with usage:" ;; *) bad "usage: the line goes to stderr" "got '$err'" ;; esac

# --- the workflow is inert without the secret (the optional-augmentation rule)
# The model step must carry an `if:` on the env mapped from the secret.
guarded() { awk '
  function flush() { if (blk ~ /uses: anthropics\/claude-code-action/) { found=1
      if (blk ~ /\n        if: [^\n]*env\.HAS_KEY == .true./) guarded=1 } }
  /^      - / { flush(); blk="" }
  { blk = blk "\n" $0 }
  END { flush(); if (!found) exit 2; exit (guarded ? 0 : 1) }' "$1"; }
for wf in "$KITWF" "$INSTALLED"; do
  label="$(basename "$(dirname "$wf")")/$(basename "$wf")"
  t "absent secret: the model step in $label has an if: on HAS_KEY" 0 guarded "$wf"
  t "absent secret: HAS_KEY in $label is mapped from the ANTHROPIC_API_KEY secret" 0 \
    grep -q 'HAS_KEY: \${{ secrets.ANTHROPIC_API_KEY != .. }}' "$wf"
  t "absent secret: no if: in $label reads secrets directly" 1 grep -Eq '^ *if:.*secrets\.' "$wf"
  t "absent secret: $label prints the DEGRADED line" 0 \
    grep -q 'DEGRADED: ANTHROPIC_API_KEY unavailable - review skipped' "$wf"
done
sed "/if: env.HAS_KEY == 'true' && steps.cap.outputs.ok/d" "$KITWF" > "$W/unguarded.yml"
t "the break applied: the unguarded copy no longer carries the model step's if:" 1 \
  grep -q "steps.cap.outputs.ok" "$W/unguarded.yml"
t "NEGATIVE CONTROL: a workflow whose model step lost its if: fails the guard check" 1 guarded "$W/unguarded.yml"
sed "s/HAS_KEY: \${{ secrets.ANTHROPIC_API_KEY != '' }}/HAS_KEY: \"true\"/" "$KITWF" > "$W/literal-key.yml"
t "the break applied: the literal-key copy no longer maps HAS_KEY from the secret" 0 \
  grep -q 'HAS_KEY: "true"' "$W/literal-key.yml"
t "NEGATIVE CONTROL: a workflow with HAS_KEY set to a literal fails the mapping check" 1 \
  grep -q 'HAS_KEY: \${{ secrets.ANTHROPIC_API_KEY != .. }}' "$W/literal-key.yml"
sed "s/if: env.HAS_KEY == 'true' && steps.cap.outputs.ok == 'true'/if: \${{ secrets.ANTHROPIC_API_KEY != '' }}/" "$KITWF" > "$W/direct-secret.yml"
t "the break applied: the direct-secret copy has an if: that reads secrets" 0 \
  grep -Eq '^ *if:.*secrets\.' "$W/direct-secret.yml"
t "NEGATIVE CONTROL: a workflow whose if: reads the secret directly fails the no-direct-read check" 0 \
  grep -Eq '^ *if:.*secrets\.' "$W/direct-secret.yml"
t "permissions: the API-key path grants no id-token: write (the line stays in a comment)" 1 \
  grep -Eq '^ *id-token: write' "$KITWF"
t "permissions: the action gets the workflow's own token, so no App install is needed" 0 \
  grep -Eq '^ *github_token: \$\{\{ github.token \}\}' "$KITWF"
t "the model's shell is scrubbed of the key" 0 \
  grep -Eq '^ *CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1"' "$KITWF"
t "the model step runs on the cap step's positive ok, never on the absence of a skip" 0 \
  grep -q "if: env.HAS_KEY == 'true' && steps.cap.outputs.ok == 'true'" "$KITWF"
sed "s/steps.cap.outputs.ok == 'true'/steps.cap.outputs.skip != 'true'/" "$KITWF" > "$W/fail-open.yml"
t "the break applied: the fail-open copy gates on the absence of a skip" 0 \
  grep -q "steps.cap.outputs.skip != 'true'" "$W/fail-open.yml"
t "NEGATIVE CONTROL: the fail-open copy fails the positive-ok check" 1 \
  grep -q "if: env.HAS_KEY == 'true' && steps.cap.outputs.ok == 'true'" "$W/fail-open.yml"
t "fork pull requests print their own DEGRADED line" 0 \
  grep -q 'DEGRADED: fork pull request access unavailable - review skipped' "$KITWF"
sed "s/^  pull-requests: write/  pull-requests: write\\
  id-token: write/; /github_token: /d; /CLAUDE_CODE_SUBPROCESS_ENV_SCRUB/d" "$KITWF" > "$W/wide.yml"
t "the break applied: the wide copy grants id-token: write" 0 grep -Eq '^ *id-token: write' "$W/wide.yml"
t "NEGATIVE CONTROL: the wide copy fails the no-id-token check" 0 grep -Eq '^ *id-token: write' "$W/wide.yml"
t "NEGATIVE CONTROL: the wide copy fails the github_token check" 1 \
  grep -Eq '^ *github_token: \$\{\{ github.token \}\}' "$W/wide.yml"
t "NEGATIVE CONTROL: the wide copy fails the scrub check" 1 \
  grep -Eq '^ *CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1"' "$W/wide.yml"
t "the model's allow-list holds no writing shell command (comments go through the inline tool)" 1 \
  grep -Eq -- '--allowedTools.*Bash\(gh pr (comment|review|merge|edit|close)' "$KITWF"
sed 's/--allowedTools "/--allowedTools "Bash(gh pr comment:*),/' "$KITWF" > "$W/writing-shell.yml"
t "the break applied: the writing-shell copy allows gh pr comment" 0 \
  grep -Eq -- '--allowedTools.*Bash\(gh pr comment' "$W/writing-shell.yml"
t "NEGATIVE CONTROL: the writing-shell copy fails the allow-list check" 0 \
  grep -Eq -- '--allowedTools.*Bash\(gh pr (comment|review|merge|edit|close)' "$W/writing-shell.yml"
sed "/DEGRADED: ANTHROPIC_API_KEY unavailable/d" "$KITWF" > "$W/silent.yml"
t "NEGATIVE CONTROL: a workflow that dropped the DEGRADED line fails the DEGRADED check" 1 \
  grep -q 'DEGRADED: ANTHROPIC_API_KEY unavailable - review skipped' "$W/silent.yml"
printf 'steps:\n  - run: true\n' > "$W/nomodel.yml"
t "NEGATIVE CONTROL: a workflow with no model step cannot pass the guard check (exit 2)" 2 guarded "$W/nomodel.yml"

echo "NOTE: the present path (a real ANTHROPIC_API_KEY, a live summon) is not run here; see the [UNVERIFIED] note in framework/kit/ci/claude-review.yml"
echo "claude-review-cap tests: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

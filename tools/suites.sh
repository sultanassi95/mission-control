#!/usr/bin/env bash
# suites.sh - runs every suite of this repository and prints one
# `<suite>=<status>` line each; the same run CI makes (.github/workflows/suites.yml).
# Usage: bash tools/suites.sh [--mods] [--root <dir>]
#   (no flag)  check-refs-tree (check-refs.sh on the tree), check-counts-tree
#              (check-counts.sh on the tree), every
#              tools/tests/*.tests.sh, every tools/tests/app-*.tests.mjs, every
#              tools/tests/*.test.mjs (a tool's own node test) and
#              skill-coverage, then the unclaimed-suite guard
#   --mods     every tools/mods/*/ under `claude plugin test` (needs claude on
#              PATH; CI runs it on its own node, apart from the rest)
#   --root     the tree to run in; the default is this script's repository
# Exit codes: 0 every suite passed or degraded, 1 a suite is red, 2 the run
# could not start (bad usage, an unreadable root, claude missing in --mods).
# Statuses and the optional-suite rule: tools/README.md#suites.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
MODE=suites
while [ $# -gt 0 ]; do
  case "$1" in
    --mods) MODE=mods; shift ;;
    --root) [ $# -ge 2 ] || { echo "suites: --root needs a directory" >&2; exit 2; }
            ROOT="$(cd "$2" 2>/dev/null && pwd)" || { echo "suites: cannot read root $2" >&2; exit 2; }
            shift 2 ;;
    *) echo "usage: bash tools/suites.sh [--mods] [--root <dir>]" >&2; exit 2 ;;
  esac
done
cd "$ROOT" || exit 2

LOGDIR="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/suites.XXXXXX")"
trap 'rm -rf "$LOGDIR"' EXIT
OUT="$LOGDIR/suite.out"
FAIL=0
rc=0

# run <name> <command...>: the output in a group (a log group on GitHub
# Actions), the command's own status in rc.
run() {
  local name="$1"; shift
  "$@" < /dev/null > "$OUT" 2>&1; rc=$?
  if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::group::$name"; else echo "--- $name"; fi
  cat "$OUT"
  if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::endgroup::"; fi
}

# optional_line <name>: for an optional augmentation, prints its DEGRADED line
# when the suite's output holds its one expected first-gate line, and nothing
# otherwise. Each suite names its own line: a different CANNOT VERIFY from the
# same suite is a regression, not an absent tool. The suites' first gates:
# tools/tests/docs-viewer-degraded.tests.sh:23-26, tools/tests/verify-web.tests.sh:38-42.
optional_line() {
  case "$1" in
    docs-viewer-degraded)
      if grep -q '^CANNOT VERIFY: MC_MMDC does not name an executable mmdc' "$OUT"; then
        echo "DEGRADED: mmdc unavailable - docs-viewer-degraded not run, both of its runs need MC_MMDC"
      fi ;;
    verify-web)
      if grep -q '^CANNOT VERIFY: @playwright/test is not installed' "$OUT"; then
        echo "DEGRADED: @playwright/test unavailable - verify-web not run, no app install in this job"
      elif grep -q '^CANNOT VERIFY: no chromium can launch' "$OUT"; then
        echo "DEGRADED: chromium unavailable - verify-web not run, no browser can launch in this job"
      fi ;;
  esac
}

# settle <name>: prints the status line for the run just made. An optional
# suite that exited 2 and printed its expected line is `degraded`; every other
# non-zero status is red, and the run goes on so no line is hidden.
settle() {
  local name="$1" line=""
  if [ "$rc" -eq 2 ]; then line="$(optional_line "$name")"; fi
  if [ -n "$line" ]; then echo "$line"; echo "$name=degraded"; return; fi
  echo "$name=$rc"
  if [ "$rc" -ne 0 ]; then FAIL=1; fi
}

shopt -s nullglob

if [ "$MODE" = mods ]; then
  if ! command -v claude > /dev/null 2>&1; then
    echo "suites: claude is not on PATH, the mod suites cannot run"; exit 2
  fi
  export DISABLE_TELEMETRY=1
  mods=(tools/mods/*/)
  if [ ${#mods[@]} -eq 0 ]; then echo "mods-glob=no mods matched"; FAIL=1; fi
  for m in ${mods[@]+"${mods[@]}"}; do
    name="mod-$(basename "$m")"
    run "$name" claude plugin test "$m"
    settle "$name"
  done
else
  shell=(tools/tests/*.tests.sh)
  app=(tools/tests/app-*.tests.mjs)
  node_tests=(tools/tests/*.test.mjs)
  if [ ${#shell[@]} -eq 0 ]; then echo "shell-glob=no suites matched tools/tests/*.tests.sh"; FAIL=1; fi
  if [ ${#app[@]} -eq 0 ]; then echo "app-glob=no suites matched tools/tests/app-*.tests.mjs"; FAIL=1; fi
  if [ ${#node_tests[@]} -eq 0 ]; then echo "node-glob=no suites matched tools/tests/*.test.mjs"; FAIL=1; fi

  run check-refs-tree bash tools/check-refs.sh
  settle check-refs-tree

  run check-counts-tree bash tools/check-counts.sh
  settle check-counts-tree

  for f in ${shell[@]+"${shell[@]}"}; do
    name="$(basename "$f" .tests.sh)"
    run "$name" bash "$f"
    settle "$name"
  done

  for f in ${app[@]+"${app[@]}"}; do
    name="$(basename "$f" .tests.mjs)"
    run "$name" node --test "$f"
    settle "$name"
  done

  for f in ${node_tests[@]+"${node_tests[@]}"}; do
    name="$(basename "$f" .test.mjs)"
    run "$name" node --test "$f"
    settle "$name"
  done

  run skill-coverage bun test ./tools/tests/skill-coverage.test.ts
  settle skill-coverage

  # Unclaimed-suite guard: a test file no runner above picked up would never
  # run. The .ps1 twins are skipped here: leak-sweep.tests.ps1 runs in the
  # windows job of .github/workflows/leak-sweep.yml, and leak-guard.tests.ps1
  # runs in no workflow.
  for f in tools/tests/*; do
    [ -f "$f" ] || continue
    b="$(basename "$f")"
    case "$b" in *.ps1) continue ;; esac
    case "$b" in *.test.* | *.tests.*) ;; *) continue ;; esac
    case "$b" in *.tests.sh | app-*.tests.mjs | *.test.mjs | skill-coverage.test.ts) continue ;; esac
    echo "unclaimed=$f"
    FAIL=1
  done
fi

if [ "$FAIL" -ne 0 ]; then echo "suites: at least one suite is red"; exit 1; fi

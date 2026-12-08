#!/usr/bin/env bash
# Tests for the mission-fleet guard's pin resolution over a scratch tree with real
# links (MC-149). The guard is handed a resolver; this gives it the native one.
# The table-driven cases are in tools/mods/mission-fleet/hooks/guards.test.ts,
# which runs under `claude plugin test`, an environment with no file system.
# Exit: 0 green, 1 a case is red, 2 bun is not installed.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/../.." || exit 2
command -v bun > /dev/null 2>&1 || { echo "CANNOT VERIFY: bun is not installed"; exit 2; }
bun test ./tools/tests/fixtures/fleet-pin-disk.test.ts
exit $?

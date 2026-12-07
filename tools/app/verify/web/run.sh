#!/usr/bin/env bash
# Runs the three gates in this folder: contrast first (no browser needed), then axe
# and the snapshots when a browser can launch. When none can, it prints one line,
#   DEGRADED: playwright unavailable - axe and snapshots skipped
# and still exits 0 if contrast passed: a missing browser takes two gates away, it
# never fails the run (framework/engineering-standard.md, "Optional augmentation").
#
#   run.sh [--update-snapshots]
#
# Reads verify.config.json beside it (override: VERIFY_WEB_CONFIG); the other
# VERIFY_WEB_* variables are listed in playwright.config.mjs. The app under test
# must already be running at baseURL. @playwright/test and @axe-core/playwright
# are the harness's own dependencies: when either cannot be resolved the run is
# NOT RUN (exit 2), never a quiet pass. A browser that is present but fails to
# launch for any reason other than being absent is a failure (exit 1, the
# launch error's first lines), never the DEGRADED line.
#
# Relative VERIFY_WEB_CONFIG, _TOKENS, _SNAPSHOTS and _OUT resolve against the
# directory run.sh is called from, not against this folder.
#
# Exit: 0 every gate that ran passed; 1 a gate failed; 2 the harness cannot run.
# Last line: `verify-web: contrast=<ok|FAIL> axe=<ok|FAIL|skipped> snapshots=<ok|FAIL|skipped>`
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
for v in VERIFY_WEB_CONFIG VERIFY_WEB_TOKENS VERIFY_WEB_SNAPSHOTS VERIFY_WEB_OUT; do
  case "${!v:-}" in "" | /*) ;; *) export "$v=$PWD/${!v}" ;; esac
done
cd "$here" || exit 2
update=""
case "${1:-}" in
  "") ;;
  --update-snapshots) update="--update-snapshots" ;;
  *) echo "usage: run.sh [--update-snapshots]" >&2; exit 2 ;;
esac

cli="$(node -e "process.stdout.write(require.resolve('@playwright/test/cli'))" 2>/dev/null)"
if [ -z "$cli" ]; then
  echo "NOT RUN: @playwright/test is not installed here; run npm install in the front's package folder" >&2
  exit 2
fi
if ! node -e "require.resolve('@axe-core/playwright')" >/dev/null 2>&1; then
  echo "NOT RUN: @axe-core/playwright is not installed here; run npm install in the front's package folder" >&2
  exit 2
fi
pw() { node "$cli" test "$@"; }

contrast=ok; axe=skipped; snaps=skipped

pw contrast.spec.mjs || contrast=FAIL

probe_err="$(mktemp "${TMPDIR:-/tmp}/verify-web-probe.XXXXXX")"
trap 'rm -f "$probe_err"' EXIT
if node --input-type=module -e "import { chromium } from '@playwright/test'; const b = await chromium.launch(); await b.close()" >/dev/null 2>"$probe_err"; then
  pw axe.spec.mjs && axe=ok || axe=FAIL
  # shellcheck disable=SC2086
  pw snapshot.spec.mjs $update && snaps=ok || snaps=FAIL
elif grep -qE "Executable doesn't exist|playwright install" "$probe_err"; then
  echo "DEGRADED: playwright unavailable - axe and snapshots skipped"
  echo "  install a browser with: npx playwright install chromium" >&2
else
  echo "FAIL: a browser is present but did not launch:" >&2
  grep -v '^\s*$' "$probe_err" | head -5 >&2
  axe=FAIL; snaps=FAIL
fi

echo "verify-web: contrast=$contrast axe=$axe snapshots=$snaps"
[ "$contrast" != FAIL ] && [ "$axe" != FAIL ] && [ "$snaps" != FAIL ]

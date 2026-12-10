#!/usr/bin/env bash
# Every skill count the README states, and every row of the skills table, must match the skills folder.
# Usage: bash tools/check-counts.sh [root]   (the root defaults to the folder above tools/)
# -B: the shared reader (mdlines.py) is imported, and no bytecode may land in tools/; -I ignores PYTHONDONTWRITEBYTECODE.
exec python3 -I -B "$(dirname "$0")/check-counts.py" "$@"

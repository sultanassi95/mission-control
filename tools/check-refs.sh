#!/usr/bin/env bash
# Every repo path and relative link a Markdown doc names must resolve (the bash twin of check-refs.ps1).
# Usage: bash tools/check-refs.sh [path ...]   (files or folders; default: every tracked .md)
# -B: the shared reader (mdlines.py) is imported, and no bytecode may land in tools/; -I ignores PYTHONDONTWRITEBYTECODE.
exec python3 -I -B "$(dirname "$0")/check-refs.py" "$@"

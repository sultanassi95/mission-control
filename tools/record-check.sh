#!/usr/bin/env bash
# A sub-agent record keeps the schema (framework/kit/_record-schema.md).
# Usage: bash tools/record-check.sh <record.md> [--kind implementer|reviewer|principles] [--stances all|<list>]
# Exit 0 clean, 1 a rule failed, 2 unreadable or unparsable; rules: tools/README.md, section record-check.
# -B: the shared reader (mdlines.py) is imported, and no bytecode may land in tools/; -I ignores PYTHONDONTWRITEBYTECODE.
exec python3 -I -B "$(dirname "$0")/record-check.py" "$@"

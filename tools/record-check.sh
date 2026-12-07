#!/usr/bin/env bash
# A sub-agent record keeps the schema (framework/kit/_record-schema.md).
# Usage: bash tools/record-check.sh <record.md> [--kind implementer|reviewer|principles] [--stances all|<list>]
# Exit 0 clean, 1 a rule failed, 2 unreadable or unparsable; rules: tools/README.md, section record-check.
exec python3 -I "$(dirname "$0")/record-check.py" "$@"

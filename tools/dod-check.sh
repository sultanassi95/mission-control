#!/usr/bin/env bash
# A ticket's Definition of Done checklist is settled (framework/kit/templates/_task.template.md).
# Usage: bash tools/dod-check.sh <ticket.md>
# Exit 0 all settled, 1 an item is not, 2 unreadable or no section; rules: tools/README.md, section dod-check.
# DOD_TEMPLATE points the check at another template file; the test suite uses it for the unreadable-template and renamed-title cases only.
# -B: the shared reader (mdlines.py) is imported, and no bytecode may land in tools/; -I ignores PYTHONDONTWRITEBYTECODE.
exec python3 -I -B "$(dirname "$0")/dod-check.py" "$@"

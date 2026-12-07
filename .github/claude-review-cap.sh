#!/usr/bin/env bash
# The size cap for the pull request reviewer (claude-review.yml): decides,
# before any model call, whether a pull request is small enough to review.
#
#   claude-review-cap.sh <changed-files> <changed-lines>
#
# <changed-lines> is additions plus deletions. The caps are MAX_FILES and
# MAX_DIFF_LINES in the environment: the workflow's env block owns them, and
# the defaults here (25 and 1500) apply only when the script is run by hand.
# A count exactly at a cap is under it; only a count above a cap is over.
#
# Under both caps: prints `cap: ok, <files> files, <lines> changed lines`
# and exits 0. Over either cap: prints the skip comment text on stdout, for
# the workflow to post as one comment, and exits 3. Missing or non-numeric
# arguments or caps: prints a usage line on stderr and exits 2.
#
# Exit codes: 0 under cap, 3 over cap, 2 usage.
set -uo pipefail

usage() {
  echo "usage: claude-review-cap.sh <changed-files> <changed-lines>" \
    "(env: MAX_FILES=25 MAX_DIFF_LINES=1500, whole numbers)" >&2
  exit 2
}

[ "$#" -eq 2 ] || usage
files="$1"; lines="$2"
max_files="${MAX_FILES:-25}"; max_lines="${MAX_DIFF_LINES:-1500}"
for n in "$files" "$lines" "$max_files" "$max_lines"; do
  case "$n" in ''|*[!0-9]*) usage ;; esac
done

if [ "$files" -gt "$max_files" ] || [ "$lines" -gt "$max_lines" ]; then
  echo "Review skipped: this pull request changes $files files and $lines" \
    "lines, over the cap of $max_files files or $max_lines lines. Split it," \
    "or raise the cap in the reviewer workflow's env block (claude-review.yml)."
  exit 3
fi
echo "cap: ok, $files files, $lines changed lines"

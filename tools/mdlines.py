"""Reads a markdown file as lines and tells which lines sit outside a code fence.

The one place the line reader and the fence rule live; tools/check-refs.py,
tools/check-counts.py, tools/record-check.py and tools/dod-check.py import it by explicit path (their
wrappers run python3 -I, which keeps the script's folder off sys.path).
tools/gauntlet.sh keeps the same fence rule in awk and tools/check-refs.ps1
keeps it by hand for the kit README rows, so a change to the rule here must
reach both copies. The rule is stated in tools/README.md, section "mdlines".
"""
import re


def read_lines(path):
    """The file's lines: a BOM read, split on \\n only, a trailing CR dropped, no phantom last line."""
    with open(path, encoding="utf-8-sig", newline="") as fh:  # newline="": no CR or lone CR turned into a line break
        lines = [line.rstrip("\r") for line in fh.read().split("\n")]
    if lines and lines[-1] == "":
        lines.pop()
    return lines


def live_lines(lines):
    """(1-based line number, text) of every line outside a code fence."""
    fence, live = None, []  # fence: (marker character, opening run length) of the block we are in
    for n, text in enumerate(lines, 1):
        if fence:  # closes on a bare run of its own marker, at least as long as the opening run
            if re.fullmatch(r" {0,3}" + re.escape(fence[0]) + "{%d,}[ \t]*" % fence[1], text):
                fence = None
            continue
        opening = re.match(r" {0,3}(`{3,}|~{3,})", text)  # at most three spaces may lead the marker
        if opening:
            fence = (opening.group(1)[0], len(opening.group(1)))
        else:
            live.append((n, text))
    return live

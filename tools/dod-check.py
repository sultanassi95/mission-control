"""Checks one ticket's Definition of Done checklist against the ticket template.

Usage, exit codes and the rules: tools/README.md, section "dod-check".
The item titles are read from framework/kit/templates/_task.template.md at run
time, so the list lives once; the only constant here is the section heading.
DOD_TEMPLATE points at another template file; the test suite uses it for the
unreadable-template and the renamed-title cases only.
"""
import argparse
import os
import re
import sys

SECTION = "Definition of Done"
HEADING = re.compile(r"## %s(\s.*)?$" % re.escape(SECTION))
ITEM = re.compile(r"- \[([ xX])\] \*\*(.+?)\*\*(.*)$")
MARKER = re.compile(r" - (ticked|N/A):(.*)$")
TEMPLATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..",
                        "framework", "kit", "templates", "_task.template.md")


# tools/record-check.py is the sibling copy of read_lines and live_lines below.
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


def find_section(lines):
    """(heading line, [(line, text) of the section body]) or None: from the
    first live Definition of Done heading to the next live ## heading."""
    live = live_lines(lines)
    start = next((i for i, (_, text) in enumerate(live) if HEADING.match(text)), None)
    if start is None:
        return None
    body = []
    for n, text in live[start + 1:]:
        if text.startswith("## "):
            break
        body.append((n, text))
    return live[start][0], body


def items(section):
    """(line, title, box, rest) for each checklist line of the section, in order."""
    found = []
    for n, text in section[1]:
        m = ITEM.match(text)
        if m:
            found.append((n, m.group(2), m.group(1), m.group(3)))
    return found


def read_or_exit(path, what):
    """The file's lines, or print the reason and exit 2."""
    try:
        return read_lines(path)
    except FileNotFoundError:
        print("%s: %s not found" % (path, what))
    except (OSError, UnicodeDecodeError) as err:
        print("%s: cannot read %s: %s" % (path, what, err))
    sys.exit(2)


def judge(box, rest, tail):
    """The reason an item is not settled, or None."""
    if box == " ":
        return "not ticked"
    m = MARKER.match(rest)
    text = m.group(2) if m else ""
    if tail and text.endswith(tail):
        text = text[:-len(tail)]  # the template's own wording left after an empty marker
    if not re.search(r"\w", text):
        return "no ticked: evidence or N/A: reason"
    return None


def main(argv):
    parser = argparse.ArgumentParser(prog="dod-check.sh", description="Check a ticket's Definition of Done checklist.")
    parser.add_argument("ticket")
    args = parser.parse_args(argv)
    template_path = os.environ.get("DOD_TEMPLATE") or TEMPLATE
    tlines = read_or_exit(template_path, "template")
    tsection = find_section(tlines)
    titles = items(tsection) if tsection else []
    if not titles:
        print("%s: template has no ## %s checklist" % (template_path, SECTION))
        return 2
    lines = read_or_exit(args.ticket, "file")
    section = find_section(lines)
    if section is None:
        print("%s:1: no ## %s section" % (args.ticket, SECTION))
        return 2
    mine = {}  # title -> every occurrence in the section, each one is judged
    for n, title, box, rest in items(section):
        mine.setdefault(title, []).append((n, box, rest))
    problems = []
    for _, title, _, tail in titles:
        if title not in mine:
            problems.append((section[0], title, 'missing: add a "- [x] **%s** - ticked: <evidence>" line under the section' % title))
            continue
        for n, box, rest in mine[title]:
            reason = judge(box, rest, tail)
            if reason:
                problems.append((n, title, reason))
    for n, title, reason in sorted(problems, key=lambda p: p[0]):
        print("%s:%d: %s: %s" % (args.ticket, n, title, reason))
    unsettled = {title for _, title, _ in problems}
    print("DOD: %d of %d settled" % (len([t for _, t, _, _ in titles if t not in unsettled]), len(titles)))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

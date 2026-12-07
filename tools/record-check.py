"""Checks one sub-agent record against framework/kit/_record-schema.md.

Usage, exit codes and the rules: tools/README.md, section "record-check".
Each rule is a small function over the parsed record returning (line, message)
tuples; main() runs the rules for the record's kind and prints one line each.
"""
import argparse
import datetime
import re
import sys

CAP = 150
FIELDS = ("task", "agent", "model_used", "effort_used", "inputs", "date", "status")
STATUS = re.compile(r"(complete( - \S.*)?|partial - \S.*|brief refuted - \S.*|failed - \S.*)")
SWEEP_LINES = ("conventions", "security and logging", "reuse", "purity", "coverage")
VERDICT = re.compile(r"(PASS|PARTIAL|GAP|N/A)\b\s*(?:-\s*(.*))?")
# a file:line (the path holds a letter, so a time of day is not one), a backtick
# span, or an exit status: the three shapes every record in the epic used
EVIDENCE = re.compile(r"\S*[A-Za-z]\S*:\d+|`[^`]+`|\brc=\d+")
STANCES = (("operator", "The operator at 2am"), ("attacker", "The attacker"),
           ("maintainer", "The next maintainer"), ("skeptic", "The skeptic"))
STANCE_NAMES = [name for _, name in STANCES]
KINDS = ("implementer", "reviewer", "principles", "research")
# The sections each kind needs. An implementer's ## Sweep has its own rule (rule_sweep).
SECTIONS = {
    "implementer": ("Summary", "Commits", "Evidence", "Decisions", "Open"),
    "reviewer": ("Findings", "Pre-mortem", "Verdict", "Notes for orchestrator"),
    "principles": ("Findings", "Verdict", "Notes for orchestrator"),
    "research": ("Findings", "Sources", "Notes for orchestrator"),
}


class Record:
    """The lines, the frontmatter fields and the headings outside code fences."""

    def __init__(self, lines):
        self.lines = lines
        self.fm = {}       # field -> (line number, value)
        self.h2 = {}       # heading text -> first line number
        self.h3 = []       # (line number, heading text), in file order
        self.fenced = set()  # 1-based lines of code fences and what they hold


# tools/dod-check.py is the sibling copy of read_lines and live_lines below.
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


def parse(lines):
    """Parse a record; return (Record, error line or None)."""
    if not lines or lines[0].strip() != "---":
        return None, (1, "no frontmatter")
    end = next((i for i in range(1, len(lines)) if lines[i].strip() == "---"), None)
    if end is None:
        return None, (1, "frontmatter not closed")
    rec = Record(lines)
    for i in range(1, end):
        m = re.match(r"([A-Za-z_]+):\s*(.*)$", lines[i])
        if m:
            value = re.sub(r"""^(["'])(.*)\1$""", r"\2", m.group(2).strip())
            if not value and i + 1 < end and re.match(r"\s+\S|- ", lines[i + 1]):
                value = lines[i + 1].strip()  # a block value counts as present
            rec.fm[m.group(1)] = (i + 1, value)
    body = live_lines(lines[end + 1:])
    live = {n + end + 1 for n, _ in body}
    rec.fenced = {n for n in range(end + 2, len(lines) + 1) if n not in live}
    for n, text in body:
        m = re.match(r"(##|###) (.+?)\s*$", text)
        if m and m.group(1) == "##":
            rec.h2.setdefault(m.group(2), n + end + 1)
        elif m:
            rec.h3.append((n + end + 1, m.group(2)))
    return rec, None


def infer_kind(rec):
    if "Sweep" in rec.h2:
        return "implementer"
    if any(name in STANCE_NAMES for _, name in rec.h3):
        return "reviewer"
    if "Sources" in rec.h2:
        return "research"
    return "principles"


# --- common rules

def rule_cap(rec):
    return [(CAP + 1, "over %d lines" % CAP)] if len(rec.lines) > CAP else []


def rule_fields(rec):
    return [(1, "frontmatter missing " + f) for f in FIELDS if not rec.fm.get(f, (0, ""))[1]]


def rule_status(rec):
    line, value = rec.fm.get("status", (0, ""))
    if value and not STATUS.fullmatch(value):
        return [(line, "status not one of complete, partial - ..., brief refuted - ..., failed - ...")]
    return []


def rule_date(rec):
    line, value = rec.fm.get("date", (0, ""))
    if not value:
        return []
    try:
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise ValueError(value)
        datetime.date.fromisoformat(value)
    except ValueError:
        return [(line, "date not YYYY-MM-DD")]
    return []


def rule_sections(rec, kind):
    return [(1, "%s record missing ## %s" % (kind, n)) for n in SECTIONS[kind] if n not in rec.h2]


# --- implementer: the sweep

def sweep_section(rec):
    """(first line, last line) of the lines under ## Sweep, 1-based inclusive."""
    start = rec.h2["Sweep"]
    later = [n for n in rec.h2.values() if n > start]
    return start, (min(later) - 1 if later else len(rec.lines))


def rule_sweep(rec):
    if "Sweep" not in rec.h2:
        return [(1, "implementer record without ## Sweep")]
    start, end = sweep_section(rec)
    found, problems = {}, []
    for n in range(start + 1, end + 1):
        if n in rec.fenced:
            continue
        m = re.match(r"- (%s):\s*(.*)$" % "|".join(SWEEP_LINES), rec.lines[n - 1])
        if m and m.group(1) not in found:
            found[m.group(1)] = n
            problems += sweep_line(m.group(1), m.group(2), n)
    problems += [(start, "sweep missing " + name) for name in SWEEP_LINES if name not in found]
    last = next((rec.lines[n - 1] for n in range(end, start, -1)
                 if rec.lines[n - 1].strip() and n not in rec.fenced), "")
    if not re.match(r"NOT VERIFIED: \S", last):
        problems.append((start, "sweep without a closing NOT VERIFIED: line"))
    return problems


def sweep_line(name, rest, n):
    m = VERDICT.fullmatch(rest.strip())
    if not m:
        return [(n, "sweep verdict not PASS, PARTIAL, GAP or N/A")]
    evidence = (m.group(2) or "").strip()
    if not evidence:
        return [(n, "sweep %s has a verdict and no evidence" % name)]
    if m.group(1) == "PASS" and not EVIDENCE.search(evidence):
        return [(n, "PASS without a file:line or command output")]
    return []


# --- reviewer: the stances

def rule_stances(rec, assigned):
    found = [(n, t) for n, t in rec.h3 if t in STANCE_NAMES]
    problems = [(n, "unknown stance heading: " + t) for n, t in rec.h3 if t not in STANCE_NAMES]
    top, findings = 0, rec.h2.get("Findings", 1)
    if not found:
        problems.append((findings, "reviewer record without a stance heading under ## Findings"))
    for n, t in found:
        idx = STANCE_NAMES.index(t)
        if idx <= top - 1:
            problems.append((n, "stances out of order"))
        top = max(top, idx + 1)
    have = {t for _, t in found}
    problems += [(findings, "reviewer record missing ### " + name)
                 for key, name in STANCES if key in assigned and name not in have]
    return problems


def rule_reviewer_tail(rec):
    problems = []
    if "Sources" in rec.h2:
        problems.append((rec.h2["Sources"], "reviewer record carries ## Sources"))
    pre, verdict = rec.h2.get("Pre-mortem"), rec.h2.get("Verdict")
    stances = [n for n, t in rec.h3 if t in STANCE_NAMES]
    too_early = bool(stances) and pre is not None and pre < max(stances)
    too_late = verdict is not None and pre is not None and pre > verdict
    if too_early or too_late:
        problems.append((pre, "## Pre-mortem must follow the stances and precede ## Verdict"))
    return problems


def run_rules(rec, kind, assigned):
    problems = rule_cap(rec) + rule_fields(rec) + rule_status(rec) + rule_date(rec) + rule_sections(rec, kind)
    if kind == "implementer":
        problems += rule_sweep(rec)
    elif kind == "reviewer":
        problems += rule_stances(rec, assigned) + rule_reviewer_tail(rec)
    return sorted(problems, key=lambda p: p[0])


def parse_stances(parser, text):
    keys = [k for k, _ in STANCES]
    chosen = keys if text == "all" else text.split(",")
    if not all(c in keys for c in chosen):
        parser.error("--stances takes all or a comma list of " + ", ".join(keys))
    return set(chosen)


def main(argv):
    parser = argparse.ArgumentParser(prog="record-check.sh", description="Check a sub-agent record against the schema.")
    parser.add_argument("record")
    parser.add_argument("--kind", choices=KINDS)
    parser.add_argument("--stances", help="reviewer: the stances the brief assigned, all (the default) or a comma list")
    args = parser.parse_args(argv)
    assigned = parse_stances(parser, args.stances or "all")
    try:
        lines = read_lines(args.record)
    except FileNotFoundError:
        print("%s: file not found" % args.record)
        return 2
    except (OSError, UnicodeDecodeError) as err:
        print("%s: cannot read: %s" % (args.record, err))
        return 2
    rec, error = parse(lines)
    if error:
        print("%s:%d: %s" % (args.record, error[0], error[1]))
        return 2
    kind = args.kind or infer_kind(rec)
    if args.stances and kind != "reviewer":
        parser.error("--stances applies to reviewer records")
    problems = run_rules(rec, kind, assigned)
    for line, message in problems:
        print("%s:%d: %s" % (args.record, line, message))
    if problems:
        print("RECORD-CHECK FAILED: %d problem(s) in %s (%s)" % (len(problems), args.record, kind))
        return 1
    print("RECORD-CHECK CLEAN: %s (%s)" % (args.record, kind))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

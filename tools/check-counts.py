#!/usr/bin/env python3
"""Skill-count check: every number of skills that README.md and .claude/skills/README.md
state, in digits ("26 skills", the badge's "skills-26") or in words ("Twenty-nine skills"),
must equal the number of folders under .claude/skills/ that hold a SKILL.md; and the rows
of the skills table in .claude/skills/README.md must name exactly those folders, once each.
Numbers are found by pattern, never by line. Lines inside a code fence are not read.
Usage: check-counts.py [root] (the root defaults to the folder above tools/).
Exit 0 clean, 1 with one line per wrong number or table row (file:line), 2 when it cannot
check: no such root, no skills folder, a doc that cannot be read, or the reader cannot load."""
import bisect, importlib.util, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.realpath(sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(HERE))
SKILLS = '.claude/skills'
DOCS = ('README.md', SKILLS + '/README.md')
TABLE_DOC = SKILLS + '/README.md'


# python3 -I keeps this folder off sys.path and a module found on it could stand in for the reader, so it is loaded by file path
def _load_mdlines():
    """tools/mdlines.py by its file path, so no module on sys.path can stand in for it; exit 2 when it cannot load."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mdlines.py')
    try:
        spec = importlib.util.spec_from_file_location('mdlines', path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    except (OSError, ImportError, SyntaxError) as err:
        print('check-counts: cannot load %s: %s' % (path, type(err).__name__), file=sys.stderr)
        sys.exit(2)
    return module


_MDLINES = _load_mdlines()
read_lines, live_lines = _MDLINES.read_lines, _MDLINES.live_lines

UNITS = {w: i for i, w in enumerate(
    'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen '
    'fifteen sixteen seventeen eighteen nineteen'.split())}
TENS = {w: 10 * i for i, w in enumerate('_ _ twenty thirty forty fifty sixty seventy eighty ninety'.split()) if w != '_'}
_UNIT_WORD = '|'.join(w for w in UNITS if 0 < UNITS[w] < 10)
# a number word: a compound (twenty-nine, twenty nine) before a bare tens word, then 0-19
NUMBER = r'(?:\d+|(?:%s)(?:[- ](?:%s))?|%s)' % ('|'.join(TENS), _UNIT_WORD, '|'.join(UNITS))
# One word that may stand between the number and "skills" ("26 bundled skills"), unless it says the
# number counts a part ("3 of the skills", "two other skills") and not the whole.
PART_WORDS = 'of|more|other|others|new|extra|additional|different|the|these|those|our|your|my|their|its|and|or'
# "<number> skills" in prose or an alt text, the number bare or in bold or italics (**26**, _26_), with at
# most one word between; a count in a paragraph that wraps is read once the paragraph is joined to one line
SAID = re.compile(r'(?<![\w.-])[*_]{0,2}(%s)[*_]{0,2}[ -]+(?:(?!(?:%s)\b)[A-Za-z]+[ -]+)?[*_]{0,2}skills(?![\w-])'
                  % (NUMBER, PART_WORDS), re.IGNORECASE)
# the badge's "skills-<digits>" and the number-first form "badge/<digits>%20skills-..."
BADGE = re.compile(r'(?<![\w-])skills-(\d+)(?!\w)', re.IGNORECASE)
BADGE_FIRST = re.compile(r'(?<![\w.-])(\d+)%20skills(?!\w)', re.IGNORECASE)
PARA_START = re.compile(r'(?:#|[-*+]\s|\d+[.)]\s)')
TABLE_HEAD = re.compile(r'^\|\s*Group\s*\|\s*Skill\s*\|')
TABLE_ROW = re.compile(r'^\|[^|]*\|\s*`([^`|]+)`\s*\|')


def value(text):
    """The integer a digits or number-word string states."""
    if text.isdigit():
        return int(text)
    parts = re.split(r'[- ]', text.lower())
    return sum(TENS.get(p, UNITS.get(p, 0)) for p in parts)


def paragraphs(live):
    """(joined text, [(offset, line number)]) for each paragraph of the live lines. A paragraph is the
    consecutive non-blank lines outside a fence, joined with single spaces, so a count that wraps
    across a line break reads as written; a blank line, a fence, a heading and a list item end one."""
    paras, cur, last = [], None, 0
    for n, text in live:
        s = text.strip()
        if not s:
            continue
        if cur is None or n != last + 1 or PARA_START.match(s):  # n != last + 1: a blank line or a fence came between
            cur = ([], [])
            paras.append(cur)
        cur[0].append((n, s))
        last = n
    out = []
    for lines in (p[0] for p in paras):
        pos, offsets = 0, []
        for n, s in lines:
            offsets.append((pos, n))
            pos += len(s) + 1
        out.append((' '.join(s for _, s in lines), offsets))
    return out


def fail(msg):
    print('check-counts: ' + msg, file=sys.stderr)
    sys.exit(2)


skills_dir = os.path.join(ROOT, SKILLS)
if not os.path.isdir(ROOT):
    fail('no such root %s' % ROOT)
if not os.path.isdir(skills_dir):
    fail('no %s folder under %s' % (SKILLS, ROOT))
try:
    folders = sorted(d for d in os.listdir(skills_dir) if os.path.isfile(os.path.join(skills_dir, d, 'SKILL.md')))
except OSError as err:
    fail('cannot read %s: %s' % (skills_dir, type(err).__name__))
if not folders:
    fail('%s holds no folder with a SKILL.md, so there is nothing to count' % SKILLS)
count = len(folders)

problems, stated = [], 0
for doc in DOCS:
    try:
        live = live_lines(read_lines(os.path.join(ROOT, doc)))
    except (OSError, UnicodeDecodeError) as err:
        fail('cannot read %s: %s' % (doc, type(err).__name__))
    found = 0
    for joined, offsets in paragraphs(live):
        starts = [o for o, _ in offsets]
        for m in sorted([*SAID.finditer(joined), *BADGE.finditer(joined), *BADGE_FIRST.finditer(joined)],
                        key=lambda hit: hit.start()):
            found += 1
            said = value(m.group(1))
            if said != count:
                n = offsets[bisect.bisect_right(starts, m.start(1)) - 1][1]  # the line the number starts on
                problems.append((doc, n, 'says %d ("%s"), %s holds %d' % (said, m.group(0).strip(), SKILLS, count)))
    stated += found
    if found == 0:  # a pattern that matches nothing proves nothing: a doc that states no count must say so
        problems.append((doc, 1, 'states no skill count, so the pattern read nothing (want "<number> skills")'))

    if doc == TABLE_DOC:
        head, rows, seen = None, [], {}
        for n, text in live:
            if head is None:
                if TABLE_HEAD.match(text):
                    head = n
                continue
            m = TABLE_ROW.match(text)
            if m:
                rows.append((n, m.group(1)))
            elif not text.startswith('|') and rows:  # the first line off the table ends it
                break
        if head is None:
            problems.append((doc, 1, 'no skills table: no "| Group | Skill |" header row'))
        for n, name in rows:
            if name in seen:
                problems.append((doc, n, 'table row "%s" repeats the row at line %d' % (name, seen[name])))
            seen.setdefault(name, n)
            if name not in folders:
                problems.append((doc, n, 'table row "%s" has no folder %s/%s/SKILL.md' % (name, SKILLS, name)))
        for name in folders:
            if name not in seen:
                problems.append((doc, head or 1, 'skill folder "%s" has no row in the skills table' % name))
        table_rows = len(rows)

for doc, n, msg in problems:
    print('%s:%d: %s' % (doc, n, msg))
if problems:
    print('CHECK-COUNTS FAILED: %d problem(s), %d skills in %s.' % (len(problems), count, SKILLS))
    sys.exit(1)
print('CHECK-COUNTS CLEAN: %d skills in %s; %d counts stated in %d docs and %d table rows, all agree.'
      % (count, SKILLS, stated, len(DOCS), table_rows))

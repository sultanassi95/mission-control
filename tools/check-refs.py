#!/usr/bin/env python3
"""Reference check for the Markdown docs: every repo path a doc names, and every
relative link, must resolve. The bash twin of tools/check-refs.ps1, widened to tools/
paths and relative Markdown links. Usage: check-refs.py [path ...] (files or folders;
default: every tracked .md). Exit 0 clean, 1 with file:line per broken reference."""
import importlib.util, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


# python3 -I keeps this folder off sys.path and a module found on it could stand in for the reader, so it is loaded by file path
def _load_mdlines():
    """tools/mdlines.py by its file path, so no module on sys.path can stand in for it; exit 2 when it cannot load."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mdlines.py')
    try:
        spec = importlib.util.spec_from_file_location('mdlines', path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    except (OSError, ImportError, SyntaxError) as err:
        print('check-refs: cannot load %s: %s' % (path, type(err).__name__), file=sys.stderr)
        sys.exit(2)
    return module


_MDLINES = _load_mdlines()
read_lines, live_lines = _MDLINES.read_lines, _MDLINES.live_lines

PATH_REF = re.compile(r'(?<![\w/.-])((?:framework|\.claude/skills|kit|tools)/[A-Za-z0-9_./-]+\.(?:md|ps1|sh|py|mjs|ts|json|template|html|css|js|txt))')
# A template named bare, without its kit/templates/ prefix: resolved against the kit, never skipped.
BARE_TEMPLATE = re.compile(r'(?<![\w/.-])(_[A-Za-z0-9_-]+\.(?:template\.md|md\.template))(?![\w-])')
KIT_README = 'framework/kit/README.md'
KIT_SECTION = re.compile(r'^## ([a-z0-9-]+)/')  # a kit README section: the folder its table cells name files in
KIT_CELL = re.compile(r'^\|\s*`([^`|]+)`\s*\|')  # a table row whose first cell is one backticked name
LINK = re.compile(r'\]\(([^)\s]+)\)')
PLACEHOLDER = re.compile(r'[<>*{}$]')


def targets(args):
    if not args:
        out = subprocess.run(['git', '-C', ROOT, 'ls-files', '*.md'], capture_output=True, text=True, check=True).stdout
        return [os.path.join(ROOT, p) for p in out.split() if not p.startswith('node_modules/')]
    files = []
    for a in args:
        p = a if os.path.isabs(a) else os.path.join(os.getcwd(), a)
        if os.path.isdir(p):
            for d, _, names in os.walk(p):
                if 'node_modules' in d:
                    continue
                files += [os.path.join(d, n) for n in names if n.endswith('.md')]
        elif os.path.exists(p):
            files.append(p)
        else:
            print(f'check-refs: no such path {a}', file=sys.stderr)
            sys.exit(2)
    return files


def ignored(path):
    # A path the repo deliberately does not ship (gitignored) counts as resolved.
    rel = os.path.relpath(path, ROOT)
    return not rel.startswith('..') and subprocess.run(['git', '-C', ROOT, 'check-ignore', '-q', rel]).returncode == 0


def resolves(ref, here):
    ref = ref.split('#', 1)[0]
    if not ref:
        return True
    if ref.startswith('kit/'):
        # kit/ ships only as framework/kit/. The root is gitignored wholesale, so the ignored() escape
        # below would pass any root kit/ path, a missing one included: a kit path never takes it. A doc at the
        # repository root sits beside the root, so it is the doc's own folder that resolves there, not a root kit/.
        return any(os.path.exists(c) for c in (os.path.join(ROOT, 'framework', ref), os.path.join(here, ref)))
    candidates = [os.path.join(ROOT, ref), os.path.join(here, ref)]
    return any(os.path.exists(c) for c in candidates) or ignored(candidates[0])


def template_resolves(name, here):
    # A bare template name lives in the kit's templates folder, or beside the doc that names it.
    return any(os.path.exists(os.path.join(d, name)) for d in (os.path.join(ROOT, 'framework', 'kit', 'templates'), os.path.join(ROOT, 'framework', 'kit'), here))


def kit_folder(line, folder):
    # The kit README folder a table row sits in. Any `## ` heading ends the section before it: a heading
    # that names a folder sets it, any other (Root files, Origin) clears it, so no row is read against a stale one.
    if not line.startswith('## '):
        return folder
    section = KIT_SECTION.match(line)
    return section.group(1) if section else None


def kit_cell(line, folder):
    # The file a kit README table row lists in its section's folder; None for any other line, and for a row
    # whose cell is a bare template name, which the bare-name rule reads.
    cell = KIT_CELL.match(line)
    if cell and folder and not BARE_TEMPLATE.fullmatch(cell.group(1)):
        return cell.group(1)
    return None


def kit_cell_resolves(cell, folder):
    return PLACEHOLDER.search(cell) is not None or os.path.exists(os.path.join(ROOT, 'framework', 'kit', folder, cell))


def main():
    broken, checked = [], 0
    for f in sorted(set(targets(sys.argv[1:]))):
        here = os.path.dirname(f)
        rel = os.path.relpath(f, ROOT)
        # Instance templates link to where they will live once copied; their links are not followed.
        follow_links = not rel.startswith('framework/kit/templates/')
        try:
            lines = read_lines(f)
        except (OSError, UnicodeDecodeError) as err:  # exit 1 means broken references, so a doc that cannot be read is exit 2
            print(f'check-refs: cannot read {rel}: {type(err).__name__}', file=sys.stderr)
            sys.exit(2)
        live = dict(live_lines(lines))  # line number to text, for the lines outside a code fence
        folder = None  # the kit README section the current table row sits in
        for n, line in enumerate(lines, 1):
            refs = [m.group(1) for m in PATH_REF.finditer(line)]
            names = [m.group(1) for m in BARE_TEMPLATE.finditer(line)]
            if rel == KIT_README and n in live:
                folder = kit_folder(line, folder)
                cell = kit_cell(line, folder)
                if cell:
                    checked += 1
                    if not kit_cell_resolves(cell, folder):
                        broken.append(f'{rel}:{n}: {cell}')
            # A link written inside code (a fence or an inline span) is an example, not a link.
            prose = re.sub(r'`[^`]*`', '', line)
            if follow_links and n in live:
                refs += [m.group(1) for m in LINK.finditer(prose) if not re.match(r'^(https?:|mailto:|#)', m.group(1))]
            for ref in refs:
                if PLACEHOLDER.search(ref):
                    continue
                checked += 1
                if not resolves(ref, here):
                    broken.append(f'{rel}:{n}: {ref}')
            for name in names:
                checked += 1
                if not template_resolves(name, here):
                    broken.append(f'{rel}:{n}: {name}')
    for b in sorted(set(broken)):
        print(b)
    if broken:
        print(f'CHECK-REFS FAILED: {len(set(broken))} broken reference(s), {checked} checked.')
        sys.exit(1)
    print(f'CHECK-REFS CLEAN: {checked} references checked, all resolve.')


if __name__ == '__main__':
    main()

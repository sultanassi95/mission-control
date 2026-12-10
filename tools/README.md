# tools

Everything under `tools/` is a gate, a hook or a local app. Gates and hooks are
shell or PowerShell scripts, opt-in per instance, never calling a model.

```mermaid
flowchart LR
  subgraph PUB[publish gates]
    LS[leak-sweep] --- CR[check-refs] --- CC[check-counts] --- CI[check-ignores]
  end
  subgraph HK[settings hooks]
    LG[leak-guard] --- SP[status-after-pipe-guard] --- FC[front-context]
  end
  subgraph PLAN[plan and design gates]
    EC[epic-coverage] --- TL[token-lint] --- WT[witness]
  end
  subgraph INST[instance checks]
    CF[check-fronts]
  end
  subgraph FLEET[console fleet]
    MF[mods/mission-fleet] --> APP[app]
    CMT[check-mod-types] -. type-checks .-> MF
  end
  subgraph METER[spend meter]
    SR[mods/spend-recorder] --> SPEND["/spend"]
    TLG[token-ledger] --> SPEND
  end
```

| Tool | What it does | Platforms |
|---|---|---|
| `leak-sweep` | scans text for anything that identifies the operator, before it ships | `.sh`, `.ps1` |
| `leak-guard` | hook: blocks process vocabulary in commits, PRs and tracker writes | `.sh`, `.ps1` |
| `check-refs` | every repo path and link a doc names must exist | `.sh` (with `.py`), `.ps1` |
| `check-ignores` | the paths that must be gitignored are, and the ones that ship still can | `.sh` + `.py`, `.ps1` |
| `check-fronts` | each front's folder holds its repos, and no worktree sits at the top of `fronts/` | `.sh` + `.py` |
| `check-counts` | every skill count the READMEs state, in digits or words, and every row of the skills table, match the skills folder | `.sh` + `.py` |
| `dod-check` | a ticket's Definition of Done checklist is settled: ticked, with evidence or a reason | `.sh` + `.py` |
| `mdlines` | the shared markdown line reader and fence rule that `check-refs`, `check-counts`, `dod-check` and `record-check` import | `.py` |
| `epic-coverage` | the E4 gate of epic-flow | `.sh`, `.py` |
| `record-check` | a sub-agent record keeps the schema: the line cap, the fields, the sweep or the stances | `.sh` + `.py` |
| `status-after-pipe-guard`, `front-context` | settings hooks | `.sh` |
| `token-lint` | the design-token ratchet | `.sh`, `.py` |
| `witness` | re-proves each shipped fix by a marker that must stay present in its file | `.sh` (needs `jq`) |
| `design-skills-degraded` (a suite only) | each design skill declares its optional tools and the `DEGRADED:` line for each | `.sh` |
| `mods/mission-fleet` | the console fleet, a Claude Code plugin | TypeScript |
| `check-mod-types` | type-checks a mod against the plugin types its engine wrote | `.sh` |
| `mods/spend-recorder` | records the tokens every model call used, for `/spend` | TypeScript |
| `token-ledger` | prices a session's recorded tokens in USD from a dated price table, for `/spend` | `.mjs` |
| `app/` | the Mission Control App | Node |

On macOS and Linux use the `.sh` entry points; the `.ps1` twins exist for
Windows, and a tool listed with only one form has no twin yet.

## leak-sweep

The personalization firewall. It scans text for anything that identifies the
operator (names, emails, paths, secrets, old brand names) before it ships.

The two scripts enforce the same rules and read the deny-list from the same
places; each opens with a note to keep them in step. One platform note: on
user-path rules the .ps1 uses a lookahead and the .sh an equivalent character
class, so templated examples like `C:\Users\<NAME>` pass both; prefer `~/`
style paths in shipped examples anyway.

Two run-sites, two rule sets:
- **promote mode** - before anything is published: the generic identity
  rules (paths, emails, keys, the legacy name) + your deny-list. Guards
  the PUBLIC repo, and does not run without the deny-list (below). It
  reads every file that ships: in a git work tree, each file git tracks
  and each new one it would add; outside one, every file under the root
  but `.git` and `_command/`. It does not read binary files, vendored or
  generated ones (`node_modules/`, `vendor/`, lockfiles, minified bundles)
  or the fixtures that plant a leak on purpose
  (`tests/fixtures/dirty/`), and the clean line counts each kind. A
  deny-list among the files that ship fails it. It used to read a fixed
  list of folders, and `tools/` was not on it.
- **instance mode** - at the end of LIFTOFF Stage 4 and inside
  `/preflight`: leftover template placeholders (`<PLACEHOLDER-...>`,
  `{{TOKEN}}`, `TODO-INIT`) and live secrets (AWS and GitHub keys, a
  secret or token assigned in the clear). It does NOT run the identity
  rules or the deny-list - a private instance legitimately contains its
  own founder's paths and email, and names the fronts and the employer
  the deny-list keeps out of what ships. It reads `_command/`, the
  operating file `_command/CLAUDE.operating.md` included, and the root
  `CLAUDE.md`, not `framework/`, whose kit templates carry placeholders on
  purpose. The brace token must be a bare identifier, so a Mermaid hexagon
  node (`A{{"label"}}`) is not mistaken for an unfilled blank; an unquoted
  one (`A{{plain}}`) still needs the exempt marker.

Usage. **The first positional argument is the MODE in both entry points**, and
each mode picks what it reads, so a bare mode is the normal invocation. The
`.ps1` twin's `-Path` reads only the files or folders it names:

- `tools/leak-sweep.sh [promote|instance] [root]`
- From a PowerShell session: `.\tools\leak-sweep.ps1 [promote|instance] [-Path <p1>,<p2>] [-PrivateList <file>] [-Root <dir>]`
- From any shell: `powershell -Command ".\tools\leak-sweep.ps1 instance"`
  (do not use `powershell -File` with a multi-value `-Path` - argument arrays do not survive `-File`)

Where the two still differ, because it is the kind of thing that gets
transliterated wrongly: the shell script takes the scan root as an optional
SECOND positional, while the PowerShell one takes `-Root` and `-Path` as named
parameters only. `$Mode` was not always first in the PowerShell param block, and
while it was second a bare `leak-sweep.ps1 promote` bound "promote" to `-Path`,
scanned nothing and exited 0.

Exit 0 means clean. Exit 1 prints `file:line: [rule] match` for each hit. Exit 2
means the sweep could not do its job and you should not read it as a pass: a
target that is absent or empty, a file it cannot open, or a rule whose pattern
grep rejected. `instance` on a pre-liftoff clone exits 2 for that reason, since
there is no `_command/` to check yet.

A line can be exempted from the generic rules with a trailing
`MC-LEAK-EXEMPT: <reason>` marker, matched with case. Code meets those rules
too: a model id a request names, or a placeholder home folder in a test,
carries one. No marker exempts a deny-list term, which never belongs in
what ships. The email rule does not count the `git` user of an SSH remote
(`git@github.com:...`) or a domain reserved for examples and tests
(`example.com`, `.org`, `.net` and their subdomains, `.example`, `.test`,
`.invalid`, `.localhost`).

The shell twin matches bytes, not characters (`LC_ALL=C`). Under a UTF-8
locale the BSD grep macOS ships matches nothing on a line that holds a byte
which is not UTF-8, such as a Windows-1252 quote, so a name on that line
passed. Under C a letter outside ASCII is neither a word character nor
folded to its other case, so a term holding one is matched a second time
in a UTF-8 locale; with none available, promote exits 2.

**The deny-list** is the operator's own: the names that must never ship
(the employer, its repositories and ticket keys, colleagues, private
fronts), one term per line, `#` starting a comment. Each term matches as a
whole word, in any case; the space around it and a Windows line ending are
not part of it. It lives in the instance, at
`_command/leak-sweep.private.txt`, gitignored with the rest of `_command/`
(`check-ignores` proves it). A clone starts without one, so create yours
before the first promote. `LEAK_SWEEP_PRIVATE_LIST=<file>` points a run at
a list elsewhere, which is how a clone or worktree with no instance beside
it is swept.

promote exits 2 when the list is missing: a sweep that never checked the
operator's own names is not a pass. An empty list is a choice, so it runs,
and the clean line names the list it read (`PrivateTerms=N from <path>`).
The list used to live at `tools/leak-sweep.private.txt`; a list left there
is not read, and the error says to move it. The `.ps1` twin also takes
`-PrivateList <file>`, which wins over the variable. Tests:
`tests/leak-sweep.tests.sh`, 19 cases, and `tests/leak-sweep.tests.ps1`,
each with the missing list as the negative control.

CI (`.github/workflows/leak-sweep.yml`) runs promote and the tests on every
push and pull request: the shell twin on Linux, the PowerShell twin on
Windows. The deny-list never reaches the public repository, so CI runs with
an empty one (`PrivateTerms=0`) and checks the generic rules only. The
private names are checked by promote on the operator's machine, with their
list, before a push.

## branch

`bash tools/branch.sh <type>/<key>-<slug> --repo <path> [--base <branch>]`
creates the working branch the way mission-flow Phase 3 requires and prints the
proof; `bash tools/branch.sh [<name>] --repo <path> --prove [--base <branch>]`
only checks the current branch. `--repo` is required in both modes: a default
of `.` would be the portfolio repository when the call runs from the workspace
root, not the front's. The name must be `<type>/<key>-<slug>` with a type of
fix, feat, chore, refactor, docs, test or epic and a key like `tick-214` or
`214`; `--base` defaults to `main` and must be a valid branch name.

A create stops on a dirty tree (tracked changes and untracked files, the paths
one per line, nothing stashed), fetches `origin`, prints the dev-server notice,
switches to a new branch cut from `origin/<base>` with tracking off, and reads
the upstream back. The proof reads the branch's own config: a
`branch.<name>.merge` equal to `refs/heads/<base>` is refused whatever the
remote and whether or not the remote-tracking ref still exists; no upstream
and no merge ref is the green case; any other read error fails closed. With
`--prove`, a name given must be the checked-out branch, and the line says which
base it was checked against, never that the branch is off it. The script never
re-points an upstream; the flow corrects an exit 4.

| Exit | Meaning | Line |
|---|---|---|
| 0 | branch ok, or the proof passed | `BRANCH OK: <name> off origin/<base>, upstream: <none or the value>` (create); `BRANCH OK: <name>, upstream: <none or the value>, checked against base <base>` (`--prove`) |
| 1 | git refused the switch (the branch exists, no `origin/<base>`); nothing changed | `BRANCH FAILED: git switch -c <name> refused, still on <branch>` |
| 2 | usage (no `--repo`, a bad name or base), not a git repository, no remote `origin`, a detached HEAD or a name that is not checked out in `--prove`, a failed fetch, an upstream that cannot be read | `usage: ...` on stderr, or `BRANCH FAILED: git fetch origin failed in <repo>, nothing switched`, `BRANCH FAILED: --prove was given <name> but <branch> is checked out`, `BRANCH FAILED: upstream unreadable for <name>: <git's first line>` |
| 3 | dirty tree | `DIRTY TREE: <n> path(s), nothing changed`, then each path |
| 4 | the branch's upstream is the base | `BRANCH REFUSED: <name> tracks <remote>/<base>; re-point it before any work` (a create adds `(checked out)` after the ref) (two gates: the branch's merge config, and the resolved upstream) |

Tests: `bash tools/tests/branch.tests.sh`. A bare origin and a fresh clone per
case in a scratch folder under `$TMPDIR`, so the script's fetch and switch
never touch a real repository, and inherited `GIT_*` variables are cleared.
Cases: clean create, `--base`, dirty tree (tracked and untracked, no branch
created, nothing stashed), the upstream proof with negative controls (an
upstream on the base exits 4 on `origin/main`, on the local `main`, under a
different remote and with the remote-tracking ref deleted; a create that ends
tracking the base), bad names and bases, a missing `--repo`, a failed fetch and
a missing base that leave the checkout where it was, no origin, an existing
branch. It prints `branch tests: N passed, M failed`.

## check-refs

The second gate: every repo path a doc names must exist on disk, and every
relative Markdown link must resolve. It exists because removing a subsystem
once left prose references to deleted files that a filename grep could not
catch.

- `bash tools/check-refs.sh [path ...]` (with `tools/check-refs.py`, Python 3
  only) is the shell twin and the one to use on macOS and Linux. It checks
  paths under `framework/`, `.claude/skills/`, `kit/` and `tools/`, and
  relative links; links written inside code, links in the instance
  templates and gitignored paths are not counted as broken. A `kit/` path
  is the exception: it resolves only against `framework/kit/` or the doc's own
  folder, never through the gitignore escape, which passes anything at the
  repository root. A template named bare (`_task.template.md`) is read against
  `framework/kit/templates/`, `framework/kit/` and the doc's own folder, and
  each first-column file of the kit README's tables against that section's
  folder (any `## ` heading ends the section before it). Code fences are read by `mdlines`.
  It takes files or folders (default: every tracked `.md`).
- `tools/check-refs.ps1` is the original PowerShell form for Windows. It
  checks the `framework/`, `.claude/skills/` and `kit/` paths, the bare
  template names and the kit README rows by the same rules; it does not
  follow links.

Exit 0 is clean, 1 prints `file:line` for each broken reference, and 2 means a
named path does not exist. Run it with the sweep before any publish.

## check-ignores

`tools/check-ignores.sh` (with `check-ignores.py`) and `tools/check-ignores.ps1` are the third gate; the bash
twin reads its lists from the `.ps1`, so there is one list. The paths that must be
gitignored are, and the paths that must ship still can be (exit 0 clean /
1 listing each problem). Where the sweep reads file contents, this one
reads the rules, because a doc claiming a path is ignored proves nothing
about what git will do. `/preflight` step 6 runs it at every spend tier.

## The reviewer workflow's cap

`framework/kit/ci/claude-review.yml` is the pull request reviewer a repository
installs under `.github/workflows/`, with `claude-review-cap.sh` beside it in
`.github/`. The cap script decides before any model call whether a pull request
is small enough to review (exit 0 under, 3 over, 2 usage), so the size rule is
proven without GitHub by `bash tools/tests/claude-review-cap.tests.sh`, which
also reads the workflow as text and checks that the model step is guarded on
the `ANTHROPIC_API_KEY` secret and that the `DEGRADED:` line is present; a
live run with a real secret is the one check it cannot make. `bash tools/tests/kit-ci.tests.sh` holds the kit files and their
installed copies identical.

## check-fronts

An instance check, run by `/preflight` step 2. Every front is a folder under
`fronts/` holding that front's repos, `fronts/<front>/<repo>`
(`framework/task-board.md`, front placement). `bash tools/check-fronts.sh
[root]` (with `check-fronts.py`, Python 3; the root defaults to the folder
above `tools/`) reads the folders directly under `fronts/` and prints one line
per problem, with the commands that fix it, run from the root (a path after
`git -C <repo>` is relative to that repo, because git reads it from there):

- a repo: a `.git` folder, a `.git` file naming a separate git directory, or a
  bare repo (`HEAD`, `objects/` and `refs/` in the folder itself). The front's
  folder is itself a repo, so a second repo for that front has nowhere to go.
  The fix houses it at `fronts/<front>/<front>` (a bare `fronts/<name>.git` at
  `fronts/<name>/<name>.git`) and names the `git worktree repair` its linked
  worktrees need afterwards, with the new path of each one that moves with it.
- a `.git` file naming a linked worktree: a worktree at the top of `fronts/`,
  outside its front's folder. The fix is a `git worktree move` beside its repo,
  after that repo's own fix when the repo is at the top of `fronts/` too.
- a worktree whose repo has moved (its `.git` file names a git directory that
  is gone, as after a repo's fix and before the repair): the fix is the
  `git worktree repair` in the repo's new home, then the move.

It reads only and moves nothing. Exit 0 is clean (also when there is no
`fronts/`, as in this clone), 1 lists the problems, and 2 means it could not
check: the root does not exist, `fronts/` is not a folder, or a folder cannot
be read. Tests: `tests/check-fronts.tests.sh`. A `.ps1` twin is deferred
until a Windows operator exists; there, run the `.py` with Python 3.

## check-counts

A README that states a number of skills goes stale the day a skill ships. `bash
tools/check-counts.sh [root]` (with `check-counts.py`, Python 3; the root
defaults to the folder above `tools/`) counts the folders under
`.claude/skills/` that hold a `SKILL.md`, then reads two docs, `README.md` and
`.claude/skills/README.md`, for every number written beside the word skills.
Numbers are found by pattern, never by line. Each paragraph (the consecutive
non-blank lines, joined with single spaces) is read as one line, so a count that
wraps across a line break is read, and is reported at the line its number
starts on. Lines inside a code fence are not read, and a blank line, a fence, a
heading or a list item ends a paragraph. A number is read in these shapes:

- digits or words, with a hyphen or a space in a compound (`26 skills`,
  `Twenty-nine skills`, `twenty nine skills`, `twenty` and `nine skills` on two lines);
- bare, bold or italic (`**26** skills`, `**26 skills**`, `_26_ skills`);
- with one word between (`26 bundled skills`);
- in a badge URL, `skills-26` or the number-first `badge/26%20skills-...`.

**A number beside "skills" in these two docs is a total.** The check cannot tell
a total from a part, so write a partial count another way: by name, or as "the
design skills". Three kinds of wording are not read as a total on purpose: one
of `of`, `more`, `other`, `others`, `new`, `extra`, `additional`, `different`,
`the`, `these`, `those`, `our`, `your`, `my`, `their`, `its`, `and`, `or`
between the number and the noun (`3 of the skills`, `two other skills`); more
than one word between them; and the singular `skill`. A sentence such as
`Four skills run it` is read as a total and is red; the fix is a reword.

It also reads the skills table of `.claude/skills/README.md` (the rows under
the `| Group | Skill |` header) and requires its rows to name exactly the
folders, each once.

It prints one line per problem, `<file>:<line>: <what>`, then `CHECK-COUNTS
FAILED: <n> problem(s), <count> skills in .claude/skills.`, and exits 1: a stated
number that is not the folder count (a badge and an alt text on one line are two
numbers), a table row with no folder, a folder with no row (named at the table
header), a repeated row, and a doc that states no count at all (a pattern that
reads nothing proves nothing). Exit 0 prints `CHECK-COUNTS CLEAN: <count> skills
...`. Exit 2 means it could not check: the root or the skills folder is
missing, no folder holds a `SKILL.md`, a doc cannot be read, or `mdlines.py`
does not load. It reads only. Tests: `tests/check-counts.tests.sh`, on scratch
trees; `tools/suites.sh` runs the check on this repository's tree as its own
`check-counts-tree` line, so CI carries it. There is no `.ps1` twin; on Windows
run the `.py` with Python 3.

## dod-check

`bash <workspace>/tools/dod-check.sh <ticket path>` reads one ticket's
`## Definition of Done` checklist and fails it when a line is not settled.
mission-flow Phase 7 runs it before the PR is drafted and does not open the PR
on exit 1; epic-flow's landing step runs it on the child's ticket before the
squash. One line per failure, `<file>:<line>: <title>: <reason>`, then
`DOD: <k> of <n> settled` as the last line (n is 9 today). Exit 0 all settled,
1 at least one is not, 2 unreadable: a missing ticket or template, or a ticket
with no `## Definition of Done` section (a ticket from before the checklist;
the flow names it and decides).

The titles are the bold text of each `- [ ] **<title>**` line under the
template's `## Definition of Done` heading
(`framework/kit/templates/_task.template.md`), read at run time and matched
exactly, so the list lives once: a title renamed in the template fails every
older ticket by name, which is the signal to migrate them. A line is settled
when the box is ticked (`[x]` or `[X]`) and the text right after the bold title
is ` - ticked: <text>` or ` - N/A: <text>` with something after the colon. A
line not ticked, a ticked line with no marker (`N/A.` with a period is none), a
marker with nothing after it, and a title the ticket lacks are each one
failure; every occurrence of a title is judged, each unsettled one is reported
with its own line, and a title is settled only when all its occurrences are. A
missing title is reported on the section's heading line and says what to
write: `missing: add a "- [x] **<title>** - ticked: <evidence>" line under the
section`. Wording of
the template left behind an empty marker does not count as the text. The section
runs to the next `## ` heading; a line or heading inside a code fence is not
counted (the fence rule under `mdlines`); a UTF-8 BOM and CRLF are read through, and lines are split on `\n`
only. The `DOD_TEMPLATE` environment variable points at another template and
exists for the suite's unreadable-template and renamed-title cases only.

It judges shape only: `ticked: see records` settles a line. The check proves
the checklist was filled in, the reviewer judges whether it is true.

Tests: `bash tools/tests/dod-check.tests.sh`, two settled tickets of the epic as
fixtures under `tools/tests/fixtures/tickets/`, one break per rule on a scratch
copy, each case asserting a whole output line and the exit status; a ticket
with two breaks is the negative control for the count, and one case reads the
template back for the heading and the nine items the docs promise. Four lines
of the fixtures differ from the tickets they came from: a bare `N/A.` carried no
reason and became `N/A: <reason>` (three lines), and a follow-up naming a test
library that does not exist in this repository lost its path, which check-refs
reads once the fixture is tracked.

## mdlines

`tools/mdlines.py` is the one reader of markdown lines for `check-refs`,
`check-counts`, `record-check` and `dod-check`: `read_lines(path)` and `live_lines(lines)`.
Neither is run on its own. The checkers load it by its file path in their own folder
(`importlib.util.spec_from_file_location`), with no path search, since
`python3 -I` keeps that folder off `sys.path` and an importable `mdlines`
elsewhere must not stand in for it. When the file is missing or does not load,
the checker prints `<tool>: cannot load <path>: <error name>` and exits 2. The
wrappers run `python3 -I -B`: `-I` ignores `PYTHONDONTWRITEBYTECODE`, so `-B` is
what keeps a `__pycache__` out of `tools/` (a run of the `.py` by hand can leave
one; the root `.gitignore` ignores it).

The bootstrap that loads the module (`_load_mdlines`) is written out in
`tools/record-check.py`, `tools/dod-check.py`, `tools/check-refs.py` and
`tools/check-counts.py`: a shared loader would itself have to be found by a path
search. Only the tool name in its message differs (and the quote marks, in
`tools/record-check.py` and `tools/dod-check.py`), so a fix to one reaches all four. The fence rule
also lives, by hand, in `tools/gauntlet.sh` (awk) and in the kit README rows
of `tools/check-refs.ps1`.

The one fence rule: a fence opens on a run of three or more backticks or
tildes after at most three spaces; it closes on a bare run (only spaces or tabs
after it) of the same character, at least as long as the opening run, after at
most three spaces. A line inside a fence, and the fence lines themselves, are
not live. The reader splits on `\n` only, reads a UTF-8 BOM through and drops a
trailing CR, so a CRLF closing line closes a fence and a lone CR is not a line
break.

`gauntlet.sh` follows the same rule in awk (`parse_rows`, with the rule stated
above it) rather than calling the python: it is a bash tool and a python
dependency would cost more than the few awk lines it saves. Its fence cases
sit in `tests/gauntlet.tests.sh` beside the two checkers' own
(`tests/record-check.tests.sh`, `tests/dod-check.tests.sh`); a change to the
rule is made in `mdlines.py` and `parse_rows` together.

## epic-coverage (`epic-coverage.sh` / `epic-coverage.py`)

The E4 gate of epic-flow: diffs fragment-owned outputs against the
architecture's declared outputs. Exit 1 on an unclaimed remainder or an
over-claim; undeclared claims warn. Tests: `tests/epic-coverage.tests.sh`
(both negative controls executable). A `.ps1` twin is deferred until a
Windows operator exists.

## gauntlet

`bash <workspace>/tools/gauntlet.sh <repo path>/REVIEW.md` runs the commands of
a repository's `REVIEW.md` the way mission-flow Phase 6 requires: each in its
check form, each exit status on the command's own line. Without an argument it
reads `REVIEW.md` in the current directory, else at the git root. Only the
first `## Commands` table is read, and nothing inside a fence (the fence rule under `mdlines`, which this tool keeps in awk) or indented as code (listed as unparsed, never run, and closes the table); a second
`## Commands` section is ignored with the line
`second ## Commands section ignored at line <n>`, and a second table in the
section is listed as `row unparsed`.

A row's command is the first backtick span of its second cell, and the cell
must open with it: a span inside prose (a pin row naming its tool) is not a
command. Prose after the span is not run. A second span is not run either, and
the run says so with `<check>: later span not run: <span>` after the status
line, so a row that names two commands never reads as fully checked; give each
command its own row. Each command runs with `bash -c` from the folder that
holds the `REVIEW.md`, its output in a log under `$TMPDIR`. The script never
repairs the table.

A row is listed as `NOT RUN: <reason>` and not run when:

- **absent**: the cell starts with `absent`.
- **no command**: the cell does not open with a backtick span.
- **row unparsed**: the cell count differs from the header's, or the row
  belongs to a second table.
- **needs `<x>`**: the span holds a `<placeholder>` or `[MOD]` that the
  environment does not supply. `GAUNTLET_<NAME>` supplies it, the name
  upper-cased with each run of non-alphanumerics folded to one `_`:
  `<path to mmdc>` is `GAUNTLET_PATH_TO_MMDC`, `[MOD]` is `GAUNTLET_MOD`.

A supplied value is substituted into the span as given and run unquoted, so
never run the gauntlet on a `REVIEW.md` you do not trust: a pull request's
table in CI is that pull request's commands.

Output, in order: `running: <check>` on stderr before each runnable row;
`<check>: rc=<n>` as each finishes; for a failing row, `  log: <path>` and the
last 20 lines of its log indented four spaces (the folder is kept only when a
row failed); `<check>: NOT RUN: <reason>` for each row not run; then
`GAUNTLET: <n> ran, <p> passed, <f> failed, <s> not run`. A check name is free
text and may hold a colon; read a status line by its ` rc=`, not by splitting
on the colon.

| Exit | Meaning | Line |
|---|---|---|
| 0 | at least one row ran and none failed | the summary |
| 1 | a row failed | the summary, after the failing row's status line |
| 2 | no row ran, no `## Commands` table, or an unreadable file | `GAUNTLET: nothing ran`, `GAUNTLET: no ## Commands table in <file>`, `GAUNTLET: cannot read <file>` |

A run where nothing ran exits 2 rather than 0, so a table whose every row was
skipped never reads as a pass.

Tests: `bash tools/tests/gauntlet.tests.sh`, a scratch `REVIEW.md` per case
under `$TMPDIR`, each case asserting a whole output line and the exit status;
the failed count has an exit-3 row as its negative control.

## suites

`bash tools/suites.sh` runs every suite of this repository, the run
`.github/workflows/suites.yml` makes in CI, and prints `<suite>=<status>` on its
own line for each: `check-refs-tree` (`tools/check-refs.sh` on the tree), `check-counts-tree` (`tools/check-counts.sh` on the tree), every `tools/tests/*.tests.sh`, every
`tools/tests/app-*.tests.mjs` and `tools/tests/*.test.mjs` (a tool's own test,
such as `token-ledger.test.mjs`; both `node --test`) and `skill-coverage`
(`bun test`). Suites are found by glob, so a new one needs no edit here. The
run goes on past a red suite and ends red after printing every line. Under
GitHub Actions each suite's output sits in a `::group::`; elsewhere it follows a
`--- <suite>` header. `--mods` runs each `tools/mods/*/` under
`claude plugin test` (`mod-<name>=<status>`) and is a separate call because the
claude CLI needs node 22, which CI sets up for it; it exits 2 when `claude` is
not on PATH. `--root <dir>` runs the same logic in another tree.

A status is the suite's exit code, or `degraded` for an optional augmentation
that exited 2 and printed its one expected first-gate line:
`docs-viewer-degraded` (the `MC_MMDC` line) and `verify-web` (the
`@playwright/test` or the chromium line). The `DEGRADED: <tool> unavailable -
<suite> not run, ...` line says the suite did not run. Any other exit 2, such as
a missing server template, is red. Red also: an empty glob (`shell-glob=...`,
`app-glob=...`, `node-glob=...`, `mods-glob=...`) and a file under `tools/tests` named `*.test.*`
or `*.tests.*` that no runner claims (`unclaimed=<path>`); `.ps1` twins are not
checked, as `leak-sweep.tests.ps1` runs in `leak-sweep.yml`'s windows job and
`leak-guard.tests.ps1` runs in no workflow.

| Exit | Meaning |
|---|---|
| 0 | every suite passed or degraded |
| 1 | a suite, a glob or the unclaimed guard is red; the line `suites: at least one suite is red` follows the last status |
| 2 | the run could not start: bad usage, an unreadable root, or `claude` missing under `--mods` |

Tests: `bash tools/tests/suites.tests.sh`, a scratch tree per case with `bun`
and `claude` stubbed, each case asserting a whole output line and the exit
status; planted breaks of the fail-at-end, optional-match, unclaimed and
glob rules each turn named cases red.

## leak-guard

The mechanical tier for outward artifacts: a `PreToolUse` hook that blocks
process vocabulary (a decision attributed to a person, orchestration terms,
authorship tells; the deliberation-label family is deliberately empty) before it reaches a commit, a PR or a
tracker write. The deny-list is `leak-guard.terms.txt`. What it scans, what it
refuses and how to tune the list: `framework/leak-guard.md`. Scripts:
`tools/leak-guard.sh` (needs `jq`) and `tools/leak-guard.ps1`. Wire it with the
`settings.local.json` block below; nothing is enabled by default.

## record-check

`bash <workspace>/tools/record-check.sh <record path> [--kind implementer|reviewer|principles|research] [--stances all|<list>]`
reads one sub-agent record and fails it when it breaks
`framework/kit/_record-schema.md`. mission-flow Phase 4 (merge-back) and
Phase 5 (the backstop) run it before a record is read. One line per failure,
`<file>:<line>: <rule>`, then `RECORD-CHECK CLEAN: <file> (<kind>)` or
`RECORD-CHECK FAILED: <n> problem(s) in <file> (<kind>)`. Exit 0 clean, 1 a rule
failed, 2 unreadable or unparsable (a missing file, no frontmatter, an unknown
`--kind`). It judges shape only: a PASS that names the wrong `file:line` passes.

The rules are the schema's sections and lines named for each kind (the
principles kind is the schema's "The principles record": Findings, Verdict,
Notes for orchestrator); the script's constants are tested against the schema's
fences and the review template's stance headings. What the schema leaves open
is settled here: a note after `complete - ` is within the status enum, so is
`failed - <reason>`, and `done` is not; a PASS is evidenced by a `path:NN` (the
path holds a letter), a backtick span or `rc=<n>`; a heading or sweep line
inside a code fence is not counted (the fence rule under `mdlines`); a UTF-8 BOM, CRLF
line endings and quotes round a frontmatter value are read through, and lines
are split on `\n` only, so a lone CR is not a line break. An implementer
record needs its own sections but may carry `## Findings` or
`## Notes for orchestrator`, and the order of its sections is not checked; a reviewer record's stance order and the `## Pre-mortem` placement
are.

The kind is inferred when `--kind` is absent: a `## Sweep` section means
implementer, any of the four stance headings means reviewer, `## Sources` means research, else principles.
A record that dropped its sweep or its stances therefore infers as principles,
so the flow names the kind: `--kind implementer` for an implement record,
`--kind reviewer` for a correctness reviewer's and `--kind principles` for the
principles pass, a specialty lens and a security lens, and `--kind research` for a research or explore record. A reviewer record is checked with every stance heading unless
`--stances` names the ones its brief assigned (`operator,skeptic`, say), and
each one missing is reported.

Tests: `bash tools/tests/record-check.tests.sh`, the three real records of the
sweep and stance work as fixtures under `tools/tests/fixtures/records/`, one
break per rule on a scratch copy, each case asserting a whole output line and
the exit status; a record with two breaks is the negative control for the
count. A `.ps1` twin is deferred until a Windows operator exists.

## status-after-pipe-guard and front-context

Two more settings hooks beside the leak guard, same contract: a shell script the
harness runs regardless of the session's state, opt-in per instance, never
calling a model.

- **`status-after-pipe-guard.sh`** (`PreToolUse`, matcher `Bash`): blocks a
  command that reads `$?` after a pipe into tail, head, grep, sed, jq, tee or
  another presentation tool, because `$?` then reports the pager, which never
  fails. Three real runs printed a failure line and `exit=0` in the same
  breath, one of them a security gate. Allowed forms: capture on the
  command's own line (`cmd > log 2>&1; rc=$?; tail log`), `set -o pipefail`,
  or `${PIPESTATUS[0]}`. Exit 2 blocks with the fix on stderr. Tests:
  `tools/tests/status-after-pipe-guard.tests.sh`, blocked and passed forms
  both.
- **`front-context.sh`** (`UserPromptSubmit`): when a prompt invokes
  `/mission-flow` or `/epic-flow` with `--front <f>` (and optionally
  `--project <p>`), prints that front's hub and the repo's spoke to stdout, so
  they enter context before Phase 0. This is step zero of mission-flow made
  mechanical: a note read while diagnosing has already cost what it existed to
  prevent. Never blocks; a missing hub or spoke prints a notice instead. A
  120 KB cap falls back to a one-line instruction to read the file. Tests:
  `tools/tests/front-context.tests.sh`.

Wiring, in the instance's `.claude/settings.local.json` (gitignored):

```json
{
  "hooks": {
    "PreToolUse": [
      { "matcher": "Bash|mcp__.*", "hooks": [ { "type": "command", "command": "bash \"${CLAUDE_PROJECT_DIR}/tools/leak-guard.sh\"", "timeout": 10 } ] },
      { "matcher": "Bash",         "hooks": [ { "type": "command", "command": "bash \"${CLAUDE_PROJECT_DIR}/tools/status-after-pipe-guard.sh\"", "timeout": 10 } ] }
    ],
    "UserPromptSubmit": [
      { "hooks": [ { "type": "command", "command": "bash \"${CLAUDE_PROJECT_DIR}/tools/front-context.sh\"", "timeout": 10 } ] }
    ]
  }
}
```

Hooks load at session start, so a freshly wired hook is proven in the next
session, not the one that wired it. Both scripts need `jq`, like the guard.

## token-lint

The design-token ratchet from `framework/design-standard.md`, "The gates". It
counts raw colour literals and raw spacing and type values (padding, margin,
gap, inset, font-size, line-height, letter-spacing, as CSS properties or
camelCase style keys) in the files a front scans, skipping its token files and
every comment, and fails when a count rises above the baseline recorded in
`.token-lint.json` at the front's root:

```json
{ "tokens": ["app/globals.css"],
  "scan": ["app/**/*.css", "components/**/*.tsx"],
  "baseline": { "hex": 1, "spacing": 358 } }
```

- `tools/token-lint.sh <root>`: exit 0 at or under baseline, 1 over it, 2 when
  it cannot judge (no config, no baseline yet, patterns matching nothing).
- `tools/token-lint.sh <root> --update-baseline`: records today's counts the
  first time, and afterwards only ever lowers them; it refuses while any count
  is over.

A front adopting the standard late wires it at today's count: drift stops on
that day, and each conversion lowers the number for good. A front whose own
tests already hold a value class keeps that idiom. Tests:
`tools/tests/token-lint.tests.sh`, 14 cases with negative controls both ways.

## verify-web

The browser harness from `framework/design-standard.md`, "The gates":
`framework/kit/verify/web/` holds a Playwright config and three specs (axe,
snapshots, contrast) that read one `verify.config.json`, and `run.sh`, which
runs contrast first and then axe and the snapshots. It is installed on the app
at `app/verify/web/` (the app itself stays standard library only; its
`app/package.json` is private and holds the two pinned dev dependencies,
`@playwright/test` and `@axe-core/playwright`, and `npm run verify:web` calls
the runner). Install with `npm install` in `tools/app`; the suite ran green
under node 20.11.1 and under Homebrew's node 26.7.0.

- `app/verify/web/verify.config.json` is the app's DESIGN.md table as pairs: 27
  of them over the roles, the state tints, `--bg` on `--done` and the eight
  call-sign slots, in both themes. `--line` is decorative and is not a pair.
  The contrast spec reproduces the table's own figures (`ink` on `bg`,
  14.82:1 light and 15.10:1 dark).
- The harness opens the app's unauthenticated page (`/`, the "Not connected"
  state): it does not sign in, so the views behind the token are not covered.
- With no launchable browser `run.sh` prints `DEGRADED: playwright unavailable
  - axe and snapshots skipped` and exits 0 when contrast passed; with no
  `@playwright/test` installed it is `NOT RUN` (exit 2). Baselines and
  Playwright's output go outside the repository (`VERIFY_WEB_SNAPSHOTS`,
  `VERIFY_WEB_OUT`).

Tests: `bash tools/tests/verify-web.tests.sh`. It starts the app on a scratch
port with its state in a scratch folder, and runs contrast green, red with one
pair planted at its background's value (the red names the pair), green again
after the restore, the 4.5:1 and 3:1 boundaries (4.5003 passes and 4.4900
fails), the absent-browser path, and one real-browser run (axe and two
baselines at 390 light and dark, then a compare run). Axe and the snapshot
comparison each get a negative control on a scratch page. It prints
`verify-web tests: N passed, M failed`, and `CANNOT VERIFY` (exit 2) when
`@playwright/test` or a chromium is missing, since an absent run alone proves
nothing. The kit's files and the installed copies are held identical by
`tools/tests/kit-ci.tests.sh`, not by this suite.

## design-skills-degraded

`bash tools/tests/design-skills-degraded.tests.sh` reads the SKILL.md of
`design-new`, `design-adopt`, `design-review` and `design-artifact` against
`framework/engineering-standard.md`, "Optional augmentation". Each skill holds
an `## Optional tools` section: either the line `This skill uses no optional
tool.` or one sentence (print its `DEGRADED:` line once, at the step the row
names, then do that step without the tool) and one table (tool, what it adds,
what is lost without it, the line). The suite asserts that each row's line is
`DEGRADED: <tool> unavailable - <what was skipped>` with the row's own tool
(the `playwright` row must instead equal the line the browser harness prints,
`framework/kit/verify/web/run.sh`, so that tool has one line and not two); that
every sentence introducing a tool with an availability phrase ("where
installed", "where available", "where publishing is not available" and the
like) names a tool a row covers, item by item for a "where installed:" list;
that every tool in the suite's KNOWN list the prose names has a row or is named
as required in the section; and that no row names a tool the prose stopped
using, matched by the whole tool name. A tool introduced by a phrase the
availability pattern does not match, and absent from the KNOWN list, is not
seen. Negative controls on scratch copies (each asserts the break applied by
`cmp`, then that the failure names the skill and the rule) cover a removed
line, a harness line that drifted, a line off the shape, a missing row, a
missing section, a stale row, a sentence that does not say the step still runs,
a tool added to a "where installed" list and a sentence with an availability
phrase and no row, a tool named without a row, a required tool no longer named,
a row that matches only part of a tool's name, and the no-tool form three ways.
`DESIGN_SKILLS_DIR` points the suite at another skills folder, for a hand-planted
break. It prints `design-skills-degraded tests: N passed, M failed`.

It proves the declaration and the line exist and agree with the prose. It runs
no skill: an executed absent-path test would need a recorded agent run per
skill with and without each tool, read for the printed line, which this suite
does not attempt.

## witness

```mermaid
flowchart LR
  REG[witness.json] --> V[verify]
  V -->|marker present| G[GREEN]
  V -->|marker gone, file gone| R[RED, exit 1]
  GA[gauntlet row in REVIEW.md] --> V
  RG[register] -->|R1 to R4 hold| REG
  RG -.->|any refused| X[nothing written]
  RT[retire] --> REG
```

A fix that shipped is only guarded while its ticket is open: nothing re-asserts
it once a later change refactors the line it lives on. The registry
`witness.json` (repository root, tracked) holds one row per fix: a `marker`, a
text that fix created, and the `file` that must contain it. A presence check,
not a behaviour check: it complements the gauntlet's tests and never replaces
them. `verify` reads the checkout that holds the registry (`--root <dir>`,
default this script's repository), so it needs no git history and runs in a
shallow CI checkout.

`bash tools/witness.sh verify` prints one line per fix and a summary. A fix whose
marker is gone prints `RED: <id> (<ticket>) <file>: marker absent`. Other red
states, each with its own reason: `MISSING FILE`; `SYMLINK` (a registered file
is a regular file, never a link that could point outside the repository);
`UNREADABLE, the marker could not be counted` (a file the run cannot read, which
must never read green); `repeated id, each fix needs its own` (on every row that
shares the id); and `malformed entry: ...` for a row whose id, ticket, file or
marker is not a string, a marker that is empty (it would match every file) or
spans lines, or a file path that is absolute or climbs out. A present fix prints `GREEN: <id> (<ticket>) <file>`. The summary is
`WITNESS CLEAN: <n> fixes present` or `WITNESS FAILED: <r> of <n> fixes red`.
A registry with no fixes is not a pass: it exits 2.

`bash tools/witness.sh register --id <id> --ticket <KEY-n> --file <path>
--marker <text> [--desc <text>] [--base <rev>]` appends a row, after four
refusals, each printed as `WITNESS REFUSED: <rule> ...` with nothing written:

| Rule | Refused when | Why |
|---|---|---|
| R1 | the file is not in HEAD, or the marker is not in it there (the working tree does not count) | the marker must describe what shipped |
| R2 | the marker occurs more than once in the file at HEAD, on one line or several | a later edit to the other site would leave it green |
| R3 | the marker is already in the file at the base commit | the fix did not add it, so it proves nothing about the fix |
| R4 | no commit after the base that names the ticket changed the marker's count in the file (`git log -S`) | absent at the base is not enough: a later ticket may have added it |

The base for R3 is `--base <rev>` when given (it must be an ancestor of HEAD).
Otherwise it is the parent of the oldest commit in HEAD's history whose message
names the ticket (`git log --grep`, case-insensitive, the key bounded so `ZZ-5`
does not match `zz-55`, case folded in the pattern so the `-S` match stays exact), because a fix squashed into history has no live branch
to take a merge base from. The row stores that commit as `base`, for audit only: `verify` never reads it. With no commit
naming the ticket it exits 2 and asks for `--base`; when the oldest such commit
is the root commit there is nothing before it, and R3 refuses. An id already
registered or retired is refused, so a fix reworded in good faith is retired and
registered again under a new id.

`bash tools/witness.sh retire --id <id> --reason <text>` moves the row out of
verification into `retired`, with `retiredOn` (today) and the reason, so a
removal leaves a record. An id that is not registered is refused; a repeated
id retires its first row only. Retiring is how a fix that was reworded, or whose
marker proved too weak (a definition that stays when its call is deleted), is
replaced by a stronger row. R1 also refuses a symlinked file.

Row shape: `id`, `ticket`, `desc`, `file`, `marker`, `addedOn`, `artifact`
(`source`; a front with a build step would register `build`), `base`. The marker
is a one-line text and is matched as a fixed string. `jq` is required; without it
every verb exits 2 with `WITNESS CANNOT RUN: jq is required and not on PATH`.

| Exit | Meaning |
|---|---|
| 0 | verify clean, register done, retire done |
| 1 | a fix is red, or register or retire refused |
| 2 | usage, no `jq`, no `witness.json` or one that is not JSON with a `fixes` array, no fixes registered, not a repository, or no base derivable |

`REVIEW.md` carries a `Witness registry` row, so `tools/gauntlet.sh` runs
`verify` and a red fix fails the gauntlet. CI runs the suite through
`tools/suites.sh`, which finds `tools/tests/*.tests.sh` by glob; the suite needs
only `jq` and `git`, both on the runner.

Tests: `bash tools/tests/witness.tests.sh`. `verify` runs on the real registry
(one case per registered fix) and on scratch copies of it: for every registered
fix its marker is removed, the removal is confirmed by a count, and `verify`
must name that fix in a `RED:` line and no other, then the restored tree is
green. The per-fix cases are read from the registry, so a retire never turns the
suite red; a fixed list of every id ever registered must stay in `fixes` or
`retired`, so a row deleted by hand fails by name (add an id to that list when
one is registered). A deleted file, an unreadable file (skipped with a named line
when the suite runs as root), a symlink, a repeated id, a non-string marker, an
empty marker, a missing, non-JSON or empty registry and a missing `jq` each exit
as the table says. `register` and `retire` run
against throwaway repositories under `$TMPDIR` (no case reads this
repository's history): each refusal has a control that registers, R3 runs both
from the derived base and from `--base`, R4 refuses a marker that a differently
named later commit added even with an explicit `--base`, the ticket key boundary has a case where
a longer key must not match, and a retired fix stops failing `verify`. A
scratch `REVIEW.md` holding the real `Witness registry` row runs under
`gauntlet.sh`, green, then red once a marker is removed. It prints
`witness tests: N passed, M failed`.

## mods/mission-fleet

The console fleet: a Claude Code mod, packaged as a plugin, that adds
`/console` and a console tool for Flight (the orchestrator session). It staffs
kept-alive Controllers, any number per front or project, retunes and calls each, keeps the
poll of the questions and to-dos it leaves the founder and the loops, and guards what Controllers and their back rooms
may run. The verbs, the guard's limits and the founder-only commands are in
`.claude/skills/fleet/SKILL.md`; the remote runbook is
`framework/remote-access.md`.

Loading it. A mod is not on by default. Either set `CLAUDE_CODE_PLUGIN_DIRS`
in the `env` block of the profile's `settings.json` to the absolute path of
`tools/mods/mission-fleet`, or start a session with
`claude --plugin-dir tools/mods/mission-fleet`. It needs a Claude Code build
that supports mods.

Tests: `claude plugin test tools/mods/mission-fleet` (the tests in
`controller`, `guards`, `loops` and `register`; the run prints the count).
The test run does not type-check; `check-mod-types` does.
If the runner refuses with a stale rollout-switch message while the mod
runs in the session, run it with `DISABLE_TELEMETRY=1` in front; and never put
`--debug` before `plugin test`, the CLI reads the rest of the line as a prompt.

## check-mod-types

`bash tools/check-mod-types.sh [MOD] [--types DIR]` runs a pinned TypeScript
(5.6.3, through `npx`, so the first run fetches it and needs the network
once) over a mod's `hooks`, `types` and `tests` with the compiler options of
the plugin types the engine writes into `MOD/.claude-plugin/types` where it
loads the mod. That folder is gitignored and the engine rewrites it on
update, so a type error can arrive with an engine update and no commit.
`MOD` defaults to `tools/mods/mission-fleet`. A clone or worktree the engine
has not loaded has no types folder: pass `--types` with a loaded copy's,
such as the operating workspace's
`tools/mods/mission-fleet/.claude-plugin/types`. Exit 0 clean; 1 on type
errors in the mod's own files (tsc's lines, then a count); 2 when it cannot
run (no mod, no types, `--types` with no folder, TypeScript did not start,
or tsc stopped on its configuration or found no files), never a pass. The
clean and failed lines name the engine version the types came from. Tests:
`tests/check-mod-types.tests.sh` (fake engine types, a planted error, each
cannot-run case, a folder name with a space and a quote).

## mods/spend-recorder

The meter behind `/spend`: a Claude Code mod that records the model, effort
and token usage of every model call the session makes, the main session's and
each subagent's, summed per agent and kept in the plugin's store for the last
30 sessions. A subagent's line carries the description and type it was started
with. It prices nothing: prices live in the instance's routing doctrine, and
`/spend` applies them.

It adds `/spend-log` (this session's table; `--sessions` for one line per kept
session) and a `spend` tool the model calls with the same arguments, which is
how `/spend` reads it.

Loading it works as for mission-fleet: add the absolute path of
`tools/mods/spend-recorder` to `CLAUDE_CODE_PLUGIN_DIRS` (several paths join
with `:`), or start a session with `claude --plugin-dir
tools/mods/spend-recorder`. Calls made before it loaded are not recorded.

Tests: `claude plugin test tools/mods/spend-recorder` (10 tests on the ledger at
the time of writing; the run prints the count).
If the runner refuses with a stale rollout-switch message while the mod
runs in the session, run it with `DISABLE_TELEMETRY=1` in front; and never put
`--debug` before `plugin test`, the CLI reads the rest of the line as a prompt.

## token-ledger

`node tools/token-ledger.mjs <log path | session id> [--prices <file>] [--json]`
sums a session's input, output, cache creation and cache read tokens per model
from Claude Code's own session log (each assistant turn carries a `usage`
block) and prices them in USD. It exists because `/spend` could only count
dispatches, and a routing audit needs the tokens and the money, not the
session's own account of itself. The session's `subagents/*.jsonl` logs are
read with it, and a response written on several lines (one per content block,
one message id) counts once across all of the session's files, by its last
copy. Cache read is reported on its own line and column, never folded into
input.

**The USD is a figure that can understate, never a bill.** `cache_write` is the
5 minute write rate, so a 1 hour write (billed higher) is priced low. Standard
global routing only: the 1.1x US-only inference multiplier and fast mode
pricing are not applied. A model the table does not list is not priced at all
(see below). When the ledger and the spend recorder (`mods/spend-recorder`)
disagree, report both and quote the ledger: it reads the whole log and prices
from a dated table, while the recorder counts only the calls made after it
loaded.

Prices live in `tools/token-ledger.prices.json`: `verifiedOn`, the `source`
URL the rates were read from, and four USD-per-million-token rates per model
id (`input`, `output`, `cache_write`, `cache_read`). The match is on the exact
model id, as an own key of the table (so an id such as `toString` is simply
unpriced), with no substring fallback; `<synthetic>` is listed as unbilled. A
model with a `longContext` tier uses it for a call whose prompt is over its
threshold. The prompt counts input plus cache creation plus cache read tokens,
so a cache hit on a long prompt still takes the higher rates. Update the table
by re-reading the source page, never from memory, and set `verifiedOn` to the
day you read it.

A figure is never partial and clean. Each of these lines has a fixed prefix and
makes the run exit 1, and the table's total is then labelled partial:

| Line | Meaning |
|---|---|
| `UNPRICED: <model> ...` | the model has no price; its row reads `UNPRICED`, its tokens are shown and left out of the USD total |
| `INCOMPLETE: N calls (<models>) ...` | a call's usage block lacks one of the four fields or holds a non-number; it is not priced as zero and not in the table |
| `SKIPPED: N lines not read: ...` | lines that were not JSON or were assistant lines with a usage block and no model; exits 1 when any of them carried a usage block, and is informational (exit 0) when they were plain noise |
| `SKIPPED: log file <path> could not be read` | a log file of the session could not be read |

| Exit | Meaning |
|---|---|
| 0 | complete and priced; a `WARN: price table verified N days ago` line on stderr, and the age on the `Prices:` line of stdout, when `verifiedOn` is more than 90 days old |
| 1 | a line in the table above |
| 2 | cannot run: no session, no model calls in the log, or an unreadable price table |

A model id is printed with control characters replaced by `?`; `--json` keeps
the raw id.

Tests: `node --test tools/tests/token-ledger.test.mjs` on the synthetic session
in `tools/tests/fixtures/token-ledger/`, with a `jq` recomputation of the same
files as the independent check (`jq` is required).

## app

The Mission Control App, a local web app for the fleet: Flight, Consoles,
Poll and Loops. `app/server.mjs` is Node standard library only, with no build
step. You do not run it by hand: `/console app` starts it from the mod, and
`/console app stop` ends it.

- One server runs per named session (`/console app <name>`; no name means the
  profile's name). The one holding port 4777 is the front door: it serves the
  app and routes `/p/<name>/` to the other sessions' servers, so one URL covers
  every session.
- It listens on 127.0.0.1 only. Reaching it from a phone is through
  `tailscale serve`, never a public tunnel: `framework/remote-access.md`.
- The design, tokens and states: `app/DESIGN.md`. The token ratchet is held at
  zero: `tools/token-lint.sh tools/app`.

Tests: `node --test tools/tests/app-badge.tests.mjs` (the call-sign marker that
badges a Flight message and the call-sign chip, `app/public/badge.js`; 22
tests at the time of writing).

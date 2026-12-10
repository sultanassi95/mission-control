# Changelog

All notable changes to the framework and skills. Cloners: after
`git pull upstream main`, read the entries since your last pull - doctrine
changes should never reach you silently.

## Unreleased (pre-publish)

- 2026-12-10 (latest): **a fleet agent's word that is not on disk is judged
  again, not refused** (MC-239). The guard's task output rule asks the engine
  where a path lands; the engine's own answer for a missing path reads
  `$.fs.stat(<path>) failed: ENOENT`, the errno last, while the rule read it
  at the front only, so after the 2026-12-09 release every Controller command
  naming a word not on disk, `echo hello` among them, was refused. The rule
  now reads the errno in that shape too, and a test models it. Pull, and a
  Controller's plain words are allowed again.
- 2026-12-09: **an unmarked Controller question now goes to Flight,
  not to your poll** (MC-175). A status check marks each decision `founder:` or
  `engineering:` (`flight:` also reads as engineering) and each to-do `flight:`
  when Flight runs it. An engineering question, and a decision with no marker,
  reaches Flight's own prompt alone; it never reaches the app's cards, the alerts
  or the person's question block, and Flight decides it and closes it with
  `/console answer <id> <n|text>`. Routing fails closed toward the person: a
  decision or to-do that names money, a merge, a push to a base or deploy
  branch, a deploy, a deletion, a credential, production, a release, a live
  system or a message to a third party is theirs whatever its marker (the words
  token, key, email, pay, partner, vendor and client route to them too, with the
  benign uses carved out), a re-listed or reworded item is never lowered, and an
  item stored before the field existed stays theirs. `/console poll` lists the
  engineering items in a separate `For Flight` block. `/console done` from
  Flight's tool closes only a `flight:` or `engineering:` to-do; any other is
  refused. An answer Flight types is recorded as Flight's (the Controller reads
  "Flight answered <id>, reporting the founder's words" on a founder item), and
  an answer binds to an item only when its header is the item's id and its
  question is the item's own text, together; a text-only or mismatched match
  delivers nothing, leaves the item open and tells Flight. Each routing writes
  `route <id> engineering|founder` to the audit log. **What to do on pull:** a
  Controller staffed before this change was never told to mark its decisions, so
  its questions now go to Flight; either restaff it (`/console staff`) so
  its staffing order carries the marker rules, or tell it once with
  `/console call` to mark each decision `founder:` or `engineering:`, and answer
  whatever Flight now holds through `/console answer <id>`. The fleet skill and
  the staffing order carry the new report format.
- 2026-12-09: the shell guard refuses more forms, and judges a pin by the folder
  on disk (MC-152, MC-159, MC-148, MC-149, MC-156, MC-157, MC-228, MC-191). A
  Controller's shell line is now refused for: `eval`; `setopt`, `unsetopt`,
  `emulate`, `set -o`/`+o` outside pipefail, errexit, nounset, xtrace, verbose,
  noclobber and allexport, a `set` option cluster outside `a e u x v n f C`, and
  an assignment to the zsh options array (`set -euo pipefail` and `set -a` stay
  allowed); the runners `arch`, `script`, `xcrun`, `chroot`, `sandbox-exec`,
  `watch`, `flock`, `setsid`, `unbuffer`, `ionice`, `taskset` and `doas`, and the
  zsh modifiers `noglob`, `nocorrect`, `-` and `exec`, each read through its own
  option grammar so the program behind it is judged, and refused when that
  program is a variable, glob or brace (MC-152); a read or write through the
  session's task output links, in a shell line, a parsed word, an interpreter
  heredoc, and in a tool call, in every spelling of case, `..`, repeated slashes
  and quote splits (the agent's own scratchpad stays readable; MC-159). An Edit,
  Write, MultiEdit or NotebookEdit is judged by the path it writes alone, so new
  text that names a link is allowed; any other tool, a Read, a Grep, a Glob or a
  brief included, is refused wherever its input spells a link. A relative path is read
  from the folder the fleet follows the agent's shell to, and a path through a
  link is followed on disk, for Read, Grep, Glob and Bash alike (MC-218);
  `awk`, `sed` and `xargs` that can run a program (awk's `system`, a pipe or a
  program file; sed's `e` command and flag; the command xargs runs) no longer
  count as harmless before a pinned call (MC-218); `tools/token-ledger.mjs`,
  which reads Claude session logs across every profile, is refused to fleet
  agents, by its name or by a glob, bracket or brace that spells it (MC-218);
  every spelling of loopback for the app's ports 4777 to 4797 and for
  the clone-source rule: `localhost` and `*.localhost` in any case, decimal, hex
  and octal numbers, the IPv6 loopback, mapped and compatible forms, a curl
  `--resolve` address (MC-148); and a version-control call whose pin (a global
  `-C`, a cd chain, the shell's start, the branch script's `--repo`) resolves on
  disk outside the console's directory or cannot be resolved, which now also
  refuses an earlier command on the same line that can remove, rename or replace
  the pin or a folder above it (MC-149). In the other direction, a file tool is
  judged by the path it acts on, so an Edit or Write whose new text names an
  owner-only file is allowed, and so is another file in the daily or trackers
  folder; an input redirect no longer disqualifies a pure reader of those files
  (MC-157, MC-156). The task output rule also refuses (MC-218): a path the disk
  was never asked about (a line that goes down and back up more than six links,
  answered one at a time) and a path the engine could not answer, rather than
  reading either as leading nowhere, while a path the engine answered as not
  there is still judged from the folder that holds it; the temp folder under its
  other macOS names, `/System/Volumes/Data/...`, `/.nofollow/...` and
  `/.resolve/<n>/...`, read as the path after them in any case, and a glob in
  that prefix for a read, since the temp shape is looked for after any expansion;
  a path that names `/.vol/` (a file id, which no text can place) as its first
  folder, written out or as a brace, glob or variable that can expand to it; a
  link made on the same line that then reads it, when the source of `ln`, `gln`,
  `cp`, `mv` or `install` names the root, `/private`, `/tmp`, `/private/tmp`, a
  `claude-<uid>`, project or session folder as written, or lands there on disk
  from a folder the guard follows, and an `ln` with a variable operand; an
  expansion above the session folder (`$T/claude-<uid>/...`, `/private/tm?/...`,
  `/private/{tmp,x}/...`, `/private/tmp/*/*/*/tasks/*`), a word that starts with
  an expansion and ends in the links' shape, `env -C <dir>` and `env --chdir` as
  a folder change the line's reads follow, and a `cd` to a glob that can be the
  session temp folder (`cd claude-*`); `pushd`, `popd`, `cd -P` and `cd -L` are
  not followed as a `cd`, so the folder after one is unknown and a relative word
  is read from the temp folder as well, and such a change (or a `cd` after `||`,
  in a pipe or in a subshell) is refused when it goes to a folder a walker may
  not be rooted at, listed next; the root, `/private`, `/tmp` and
  `/private/tmp`, and `/System`, `/System/Volumes` and `/Volumes` (and one folder
  under it), named to one of the recursive readers, copiers and archivers listed
  here (`find`, `fd`, `rg`, `ag`, `ack`, `tree`, `grep -r`, `diff -r`,
  `gzip -r`, `ls -R`, `cp`, `rsync`, `tar` and `bsdtar` including `-C<dir>`,
  `zip`, `7z`, `ditto`, `pax`, `scp`, `mv`, `install`), by text or by where it
  lands, a root whose first folder is an expansion, or whose second is one after
  `/System`, `/Volumes`, `/private`, `/tmp` or a `.vol`, `.nofollow` or
  `.resolve` name, or walked as the shell's own folder by one that names no
  other; and a `sed` script written as a file (`-f`, `--file`), attached to `-e`
  or `--expression`, or inside an option cluster. A glob elsewhere
  (`/usr/*/bin`, `src/**/*.ts`, `/tmp/*.log`), the scratchpad's own and a plain
  read of a file in the temp folder stay allowed. A relative word on a shell line
  is read from the folder the fleet follows the agent's shell to, not from the
  console's folder. This is a text-and-disk guard over named spellings, not a
  sandbox: it does not cover a temp folder held in a variable or a loop, a walker
  given its folder by `xargs`, a folder a subshell moved to, a walker given an
  alias path with a glob that is not one of the roots above. The guard's cost is linear in command length,
  including the comparison of each pinned call with the folder changes before it
  (MC-228, MC-218). A Controller whose command a pull newly refuses reads the
  refusal text and rewrites the line; nothing needs restaffing.
- 2026-12-09: staffing reads branch protection and warns; a console's model has
  more forms; a stood-down Controller keeps its guard (MC-153, MC-176, MC-191).
  `/console staff` reads the protection of each spoke repository's protected base
  branch through `gh` and never refuses on it: each gap (no classic branch
  protection, force pushes or deletions allowed, administrators not enforced,
  direct pushes allowed, or protection unknown because the read failed, the
  account cannot see the repository or the origin is not on github.com) becomes
  one line in the staffing order and in the staff reply, and a failed read is
  never reported as protected; the checks need `gh` signed in, and its absence
  shows as "protection unknown". `--model` and `/console retune` accept an alias
  (`opus`, as before), `alias@generation` (the id whose generation is exactly
  that, else the newest in it) or a full id, each checked against a table of
  known ids with a refusal that names the allowed forms; a bare alias still
  reaches the engine as the alias, so no Controller's model changes on pull. A
  Controller stood down while its agent still runs keeps its console record and
  its guard until the engine stops listing the agent; its call sign is free once
  the agent has ended, `/console list` marks a still running one "(running)",
  and retune and stand-down change only the seat they selected.
- 2026-12-09: the app gains an Agents tab and fixes a console card, landmarks and
  the session-name claim (MC-217, MC-232, MC-158, MC-190, MC-136). A fourth tab,
  Agents, lists the sub-agents the session dispatched apart from the Controllers
  (id, name, model, status, start and end; ended agents stay for sixty minutes,
  at most forty), and says so when the engine list cannot be read instead of
  showing every Controller idle. A console's card keeps showing its latest
  status check when the newest message in its loop is a plain reply, and shows
  that reply beside it, marked as a reply with its age (the snapshot row carries
  the reply's `saidAt` beside `said`). The tab
  bar sits in a navigation landmark named "Views" and the composer in a section
  named "Composer", and the accessibility check now runs axe's best-practice tag
  (`axeTags` in `verify.config.json`, the four WCAG tags by default). An app
  session name is claimed with an exclusive link before the tailscale wait, so
  two servers started together for one name no longer both come up, and a
  cleared session keeps its app across a plugin reload. One module owns "this
  console holds a seat", and the app reads the snapshot's `stoodDown` and
  `staffing` flags. The main region, which scrolls the Agents list, is a named stop
  for the Tab key while rows show, so rows past the first screen are reachable
  by keyboard, and the Agents list uses the Consoles tab's words: failed and killed
  read Stopped, Waiting on Agents says it waits on its own work, the group of
  every row not ended is headed Active, and the empty state and the no-list note
  are plain text (the note says what brings the list back). `DESIGN.md` gains the
  Agent row, the Agents matrix row and its six-state comp, and a table of words
  for a state.
- 2026-12-09: CI runs every suite, and the checks around the docs tighten
  (MC-215, MC-141, MC-202, MC-214, MC-216, MC-142, MC-143, MC-050). A `suites`
  workflow runs check-refs, every shell suite, every app suite, the skill test
  and both mod suites on each push and pull request through `tools/suites.sh`,
  one status line per suite; suites are found by glob and a test file no runner
  claims is red. `tools/check-counts` keeps every skill count in the README and
  the skills README, and each table row, equal to the skills folder (the README
  now states 29). `check-refs` resolves a kit path only where the kit ships and
  reads a template named bare; `record-check` and `dod-check` read markdown
  through one helper, `tools/mdlines.py`. The four design skills each carry an
  Optional tools section with the exact `DEGRADED:` line, and the engineering
  standard says they do not yet satisfy rule 4 of Optional augmentation. The
  README's start section opens with its prerequisites (Claude Code installed and
  signed in, git) and reports a timed clean run: about six minutes of model time
  with the defaults taken, about 2.40 USD of tokens on the default model, tested
  on macOS on Apple Silicon, with `/add-dir` needed for a repository outside the
  clone; LIFTOFF states the same figure. A token ledger, `tools/token-ledger.mjs`
  (node builtins only), prices a session's recorded tokens, with its subagents',
  from the dated table `tools/token-ledger.prices.json`: input, output, cache
  write and cache read per model, a response counted once by message id, and a
  fixed-prefix line (`UNPRICED`, `INCOMPLETE`, `SKIPPED`) with exit 1 whenever a
  figure would be partial; `/spend` names it as its first evidence source and
  says the USD can understate.
- 2026-12-09: a witness registry re-proves shipped fixes on every
  gauntlet run (MC-051). `witness.json` at the repository root lists each fix
  as a marker, a file and a text that must stay present, with its ticket;
  `tools/witness.sh verify` names each fix whose marker is gone in a `RED:` line
  and exits 1, and `REVIEW.md` runs it, so the gauntlet goes red when a later
  change deletes an earlier fix. A file the run cannot read, a symlink, a
  repeated id and a row whose fields are not strings are red, never green.
  `register` refuses a marker absent from the file at HEAD, a marker that
  matches more than once, a marker already in the file at the base commit, which
  is the parent of the oldest commit that names the ticket unless `--base` gives
  one, so it works on a history the fix was squashed into, and a marker that no
  commit naming the ticket added after that base. `retire` moves a fix out of
  verification and keeps it, with a date and a reason, under `retired`. Three
  shipped fixes are registered (MC-193's indented-row rule, and the call sites
  of MC-188's shell pin and MC-192's closed-once match, which replaced their
  definition rows because a definition stays present when its call is deleted).
  The suite `tools/tests/witness.tests.sh` is picked up by `tools/suites.sh`, so
  CI runs it. `.gitignore` and `check-ignores.ps1` track `witness.json`.
- 2026-12-07: the schema, the templates and the three fence parsers
  agree with the checks MC-193 added (MC-193, close of the epic). The record
  schema gains The principles record (Findings, Verdict, Notes for
  orchestrator, taken by the principles pass, a specialty lens and a security
  lens), `failed - <reason>` in the status enum (record-check accepts it; Phase
  4 already stopped on it), and no longer lists `## Sweep` in the common fence.
  `tools/record-check.py` reads files and fences the way `dod-check.py` does: a
  `~~~` fence is a fence, a fence closes only on the marker that opened it, and a
  lone CR is not a line break, and `gauntlet.sh` closes a fence by the same
  rule, so the three parsers read a record, a ticket and a REVIEW.md alike. The
  rule is CommonMark's: a fence closes only on a bare run of its own marker at
  least as long as the opening run, so an info string does not close it, three
  backticks do not close four, and at most three spaces may lead the marker (a
  tab or a fourth space makes the line not a fence); a CRLF closing line closes
  it in all three, and `gauntlet.sh` reads a table row only after at most three
  spaces, so a row indented as code is listed as unparsed, never run and never
  dropped from the summary, and an indented row closes the table, so every row
  after it is listed and never run. `record-check` gains the `research` kind, the
  schema's common fence (Findings, Sources, Notes for orchestrator), inferred
  from `## Sources` when no sweep or stance heading is present, so an
  investigator's record no longer fails as a principles record on `## Verdict`.
  The record-check suite checks the constants against the
  principles fence and the review template's stance headings, each proven red by
  deleting one entry on a scratch copy. The task template gives the marker
  shape `dod-check.sh` accepts, the plan template says a ticket beside a plan
  also drops Out of scope, and the review template says how the gauntlet reads
  the Commands cells. mission-flow names the record-check cap as mechanical,
  maps the exits of `gauntlet.sh` (Phase 6) and `branch.sh` (Phase 3) to flow
  actions, falls back to `main`, names `T-NNN` for trackerless, gives band 2 two
  correctness reviewers, and defines `<workspace>` where a later phase first
  uses it. `branch.sh`'s header shrinks to usage and a pointer to
  `tools/README.md#branch`; new-front and standards-adopt name that script;
  design-adopt and standards-adopt point at one front-placement home; the
  skills README's diagram gains `/plan`. `REVIEW.md` is re-cited against the
  README's current lines and lists `record-check` and `dod-check`.
- 2026-12-07: epic-flow's stage documents map onto the plan's sections
  (MC-213). An epic folder read in one vocabulary (face, current state,
  architecture, sequence) and a ticket's `plan.md` in another (Face, Evidence,
  Approaches, Plan, Test plan, Pre-mortem), for the same questions. Each of E0
  to E5 now says in its heading which plan section it produces and in which file,
  in the shape of mission-flow's `Phase 1 - Investigate (produces: plan.md)`: E0
  the Face (`00-face.md`), E1 the Evidence (`10-current-state.md`), E2 the
  Approaches and the decision (`20-architecture.md`), E3 the Plan
  (`30-fragments/`, the brief's `state` playing the step's state in its own
  vocabulary), E4 the Plan's mechanical check (`40-coverage.md`), E5 the Test
  plan and the Pre-mortem (`50-sequence.md`: the risks the sequence answers, each
  an incident, the fragment or lane it names and the change to the order; the
  runaway factor stays under the spend estimate). Each document is titled
  `# <EPIC-ID> E<n> - <stage> (the plan's <section>)`. The Decisions taken and
  the Lesson candidates are E8 step 6's two lists of those names.
  `framework/epic-flow-as-built.md` carries the mapping as one table and
  `framework/task-board.md`'s folder listing names the section beside each
  document. Naming only: no stage, file or template added or renamed, E4's gate
  and the E6 lock unchanged, and an epic already under way keeps its folder as
  it is; the mapping binds the next one.
- 2026-12-07: `tools/dod-check.sh` fails a ticket whose Definition of
  Done checklist is not settled (MC-212). Phase 7 said to resolve every line
  before the PR and nothing refused a blank one; a bare `N/A.` with no reason
  stood on six landed tickets of this epic. `bash <workspace>/tools/dod-check.sh
  <ticket path>` reads the item titles from the ticket template at run time and
  prints one `<file>:<line>: <title>: <reason>` line per item that is not ticked,
  carries neither ` - ticked: <evidence>` nor ` - N/A: <reason>` after its bold
  title, or is missing, then `DOD: <k> of 9 settled`; the exit is 0, 1, or 2 for
  an unreadable file or a ticket without the section. mission-flow Phase 7 runs
  it before the PR is drafted and does not open the PR on exit 1; epic-flow's
  landing step runs it before the squash. The check proves the shape, the review
  the truth. Every occurrence of a title is judged, so a stale unticked copy
  under a settled one fails, and a missing item says what line to add.
  `tools/README.md` under `dod-check` holds the rules; tests in
  `tools/tests/dod-check.tests.sh` over two of the epic's own tickets, with a
  negative control for the count and a case that reads the template back.
- 2026-12-07: `tools/record-check.sh` fails a sub-agent record that
  breaks the schema (MC-211). The sweep gate in Phase 4 and Phase 5 and the
  stance sections of a reviewer's record were read by whoever merged the
  record, so a record missing one passed whenever nobody noticed.
  `bash <workspace>/tools/record-check.sh <record path> --kind implementer`
  reads the record and prints one `<file>:<line>: <rule>` line per failure:
  over 150 lines, a missing frontmatter field, a status outside `complete`,
  `partial - <reason>` and `brief refuted - <claim>`, a date that is not
  `YYYY-MM-DD`, an implementer record without its sections or the five sweep
  lines, a verdict outside the four, a PASS with neither a `file:line` nor a
  command's output, no closing `NOT VERIFIED:` line, a reviewer record missing a
  stance heading, with the stances out of order, or whose `## Pre-mortem` does
  not sit between the stances and `## Verdict`, or one that carries
  `## Sources`. The last line is `RECORD-CHECK CLEAN` or `RECORD-CHECK FAILED:
  <n> problem(s)`; the exit is 0, 1, or 2 for a record it cannot read. The
  schema gains a section, The implementer record: `## Summary`, `## Commits`,
  `## Evidence`, `## Sweep`, `## Decisions` and `## Open`, the sections the
  implement brief already asked for; Findings, Sources and Notes for
  orchestrator remain the research or explore shape. A reviewer record is
  checked with every stance heading unless `--stances` names the ones its brief
  assigned, and the flow passes `--kind` for each record it checks, since a
  record that lost its stance headings would otherwise read as the principles
  pass. Phase 4 now sends a PASS without evidence back once, like a record
  without the sweep, instead of reading it as a GAP. The rules are the schema's;
  `tools/README.md` under `record-check` holds the usage and what the schema
  leaves open; mission-flow Phases 4 and 5 name the script; tests in
  `tools/tests/record-check.tests.sh` over the epic's own records as fixtures,
  with a negative control for the count and a case that checks the script's
  constants against the schema's fences.
- 2026-12-07: `tools/gauntlet.sh` runs REVIEW.md's commands in check
  form and captures each exit status on its own line (MC-210). Phase 6 said the
  commands run in their check form and each status is read off the command's own
  line, but nothing ran the table as a set, so a skipped row left no trace.
  `bash <workspace>/tools/gauntlet.sh <repo path>/REVIEW.md` reads the first
  `## Commands` table (nothing inside a fenced block), runs the span that opens
  each row's command cell with `bash -c` from the folder holding the file, names
  each row on stderr as it starts and prints `<check>: rc=<n>` as it finishes,
  with the log path and the last 20 lines of a failing row's output. A row it
  does not run is listed with its reason, and a second span in a command cell
  is reported as not run, so a row that names two commands never reads as fully
  checked. The last line is `GAUNTLET: <n> ran, <p> passed, <f> failed, <s> not
  run`; the exit is 0 only when a row ran and none failed, and 2 when no row
  did, so a table that fails to parse never reads as a pass. The row classes,
  the `GAUNTLET_<NAME>` placeholders and the output lines are in `tools/README.md`
  under `gauntlet`. REVIEW.md's two multi-command rows are split into one
  command per row. mission-flow Phase 6 names the script; tests in
  `tools/tests/gauntlet.tests.sh`, with a negative control for the failed count.
- 2026-12-07: the fleet guard treats `tools/branch.sh` as the git switch it
  runs (MC-209). The guard read git and gh words and nothing else, so
  `bash tools/branch.sh <name> --repo <path>` passed the check that refuses
  `git fetch` and `git switch -c` to a back-room agent and pins a Controller's
  git writes to its console's directory. A command that runs the script, by a
  path in any case, as the head or after an interpreter or a wrapper such as
  `env`, `caffeinate` or `timeout`, is now refused in the back room with the
  never-runs-git reason. A Controller must give one literal absolute
  `--repo <path>`, inside its directory or in a registered sibling worktree as
  for `git -C`; a missing, dynamic, relative, repeated or `--repo=<path>` form
  (the script rejects it) is refused with a line naming `--repo`, and so is a
  script named inside a quoted `bash -c` string, whose own flags the guard
  cannot read. `--prove` only reads, so it runs in both roles, but only as the
  script's own flag: not as `--repo`'s value, and not outside the quoted string.
  A line that names the script and also feeds a program to an interpreter on
  stdin or in a heredoc, builds the name in a variable, or runs it through
  `find -exec` or `xargs` is refused, as git's own line rules do. Naming the
  script without running it (`cat`, `grep`, `git add`) is unaffected. Tests in
  `guards.test.ts`, the suite and the mod type check green.
- 2026-12-07: `/product-flow` Discover writes a usability test plan and
  the design gate reads its result (MC-208). Research rated the usability risk
  but planned no test, so the risk stayed untested by design rather than by
  choice. Discover now writes `product/11-usability-test-plan.md` beside
  `10-research.md`, from the new `_usability-test-plan.template.md`: the tasks
  with their success conditions, the participants, the measure (completion,
  time, errors, one question after) and the kill criterion, with a `## Result`
  filled only when the test ran and `status: planned | run | skipped (reason)`.
  `run` needs the three measures and the participant count as numbers; without
  them the plan stays `planned`. The design pack names which tasks were tested
  and which remain untested, the gate pack's Evidence line cites the status
  with its measures, and the honesty rule is unchanged: a plan that was not run
  leaves the risk untested. Kit README and task-board list the template and
  the output.
- 2026-12-07: `tools/branch.sh` creates the working branch off base
  with --no-track and prints the proof or stops with the inventory (MC-207).
  Phase 3's four commands and the upstream proof were honour-system; a branch
  created with tracking on a deploy base was the incident hard rule 8 came
  from. `tools/branch.sh <type>/<key>-<slug> --repo <path> [--base <branch>]`
  refuses a malformed name or base, a repository with no origin and a dirty
  tree (the paths printed one per line, nothing stashed or changed), then
  fetches, switches with tracking off and reads the branch's upstream config
  back: `BRANCH OK`, or `BRANCH REFUSED` with exit 4 when it names the base,
  and a proof that cannot read the upstream fails closed. `--repo` is
  required, since the call runs from the workspace root. `--prove` runs only
  the check on the current branch. Phase 3 and epic-flow's epic branch name the
  script and Phase 3 keeps its four literal lines, which the Controller
  guard's coverage test reads. The suite `tools/tests/branch.tests.sh` proves
  the clean create, the dirty stop, the base override, a tracking upstream
  refused, a fetch failure and a missing base in a scratch repository.
- 2026-12-07: Phase 5 reviews through the four stances, each a pass,
  plus a pre-mortem over the diff (MC-206). Reviewers read the diff from one
  angle each, while the review template already asks a repository to answer
  four stances: the operator at 2am, the attacker, the next maintainer and the
  skeptic. Phase 5's correctness batch now reads the diff through them: the
  sizing table picks the band and the band picks the carrier (one reviewer
  carries all four, two take two each, or one per stance plus any specialty
  lens), and the specialty lenses keep their own records. `REVIEW.md`'s
  questions feed the matching stance, the security lens still runs beside the
  attacker stance and is never replaced by it, and the principles pass and
  `--spend lean` are unchanged. The record schema gains the reviewer record:
  `## Findings` with a `###` heading per stance, each finding once under the
  stance that found it, then `## Pre-mortem` (the incident this change causes,
  written as if it already happened, naming the diff line it points at),
  `## Verdict` and `## Notes for orchestrator`.
- 2026-12-07: the implement brief carries a sweep and Phase 5
  integrates only a record that answers it (MC-205). Quality was asked of a
  unit at review, after it was expensive to change. The record schema gains
  `The sweep`, and implementer records end with `## Sweep`: conventions,
  security and logging, reuse, purity and coverage, each answered PASS, PARTIAL,
  GAP or N/A with a file:line or a command's output (a PASS with neither is a
  GAP), closing with `NOT VERIFIED: <what, and why>` or `NOT VERIFIED: none`.
  Phase 4's brief carries the questions and its merge-back takes a record only
  with the block; Phase 5 is the backstop and sends a record that reached it
  without the block back to its implementer once.
- 2026-12-07: `/mission-flow` Phase 0 enumerates the installed skills
  and connected servers before it classifies (MC-204). A run reached for the
  executors it remembered, not the ones installed, so an installed plugin went
  unused and an absent one was assumed. Phase 0 gains an "Enumerate first" step
  that lists the skills and servers bearing on the ticket's surface, and the
  announcement line carries `consulted: <skills, servers>; absent: <what was
  looked for and not found>`; the nine per-phase `Skills in play` rosters keep
  their contents and now read as examples that enumeration completes or
  corrects, with the deny-list unchanged as the boundary.
- 2026-12-07: `/plan` writes the plan in a plain session (MC-203).
  Mission-flow wrote a plan only inside a ticket, so work with no ticket yet had
  nowhere to put its evidence and its decision except chat. `/plan <what>` now
  fills the plan template in one session with no flow, ticket or branch: the
  size is stated or judged, the evidence comes from the repository (a read-only
  explorer for M and L), and the judgment sections follow mission-flow's inline
  plan rules. It writes `ticket: none` to the front's `plans/` folder, a
  convention `framework/task-board.md` names beside `product/`, and a later
  ticket's plan.md cites the file under Evidence.
- 2026-12-07: the browser harness a UI front installs (MC-201). The
  design standard promised axe, visual baselines and a contrast test, and gave
  a front nothing to install. `framework/kit/verify/web/` now holds a
  Playwright config and three specs, all reading one `verify.config.json`
  (views, sizes, themes, the token file, the contrast pairs): `axe.spec.mjs`
  fails on a violation not recorded for that view, `snapshot.spec.mjs`
  screenshots each view at each size and theme against baselines kept outside
  the repository, with the update rule in its header, and `contrast.spec.mjs`
  computes each pair from the token file's own values per theme against 4.5:1
  for text and 3:1 for large text and UI, unrounded, with the pair, theme and
  ratio in a red's title. `run.sh` runs contrast first, which needs no
  browser, then axe and the snapshots; with no launchable browser it prints
  `DEGRADED: playwright unavailable - axe and snapshots skipped` and exits 0
  unless a gate that ran failed. `tools/app` is the first install, with
  `@playwright/test` and `@axe-core/playwright` pinned as dev dependencies and
  its DESIGN.md pairs as the config; `tools/tests/verify-web.tests.sh` proves
  it, including a planted pair that goes red by name, the 4.5:1 and 3:1
  boundaries, the absent-browser line, one real-browser run, and a negative
  control for axe and for the snapshot comparison. `/design-adopt` step 4
  wires the folder in, and the design standard's gates section points at it.
- 2026-12-07: a portable reviewer workflow in the kit, summoned by mention and
  capped by size (MC-199). Nothing in the kit ran a reviewer on an owned
  repository. `framework/kit/ci/claude-review.yml` is a pull request reviewer
  a comment that mentions `@claude` from an owner, member or collaborator
  summons; it reads the repository's `REVIEW.md` as its criteria, and the
  model writes only through the inline comment tool. `claude-review-cap.sh`
  decides before any model call whether the pull request is small enough
  (`MAX_FILES`, `MAX_DIFF_LINES`), and over the cap posts one skip comment at
  zero model spend. Without the `ANTHROPIC_API_KEY` secret the workflow is
  inert: it prints one `DEGRADED:` line and goes green, and a fork pull
  request is skipped with its own `DEGRADED:` line. It is installed on
  this repository under `.github/`, `/new-front` installs it on a front the
  owner holds, and `tools/tests/claude-review-cap.tests.sh` and
  `tools/tests/kit-ci.tests.sh` hold the cap and the installed copies to the
  kit's. A live summon with a real key is not yet run.
- 2026-12-07: `/standards-adopt` derives a repository's REVIEW.md
  from its code (MC-198). A repository's own standard was unwritten, so a
  review had nothing of that repository's to hold a change against. The new
  skill, a sibling of `/design-adopt` for code, reads the spoke, the agent
  file, the manifests, CI workflows and scripts, the shared modules and the
  tests, then fills the REVIEW.md template: commands in check form, idioms,
  and review questions taken from what the repository's own tests, comments
  and error paths guard against. Every entry names a file:line, an absent
  tool is an absent row citing the manifest checked, and a value it cannot
  source is a named gap handed to `/triage`. It writes `REVIEW.md` at the
  repository root only where the spoke says `trust: yours`, with status
  draft; at any other trust level it writes `REVIEW.proposed.md` into the
  ticket folder, names the path, and writes nothing in the repository. This
  repository's own REVIEW.md is the first run.
- 2026-12-07: the plan gate by size, and `--auto` that is fully
  autonomous unless blocked (MC-196). `/mission-flow --auto` (alias
  `--full-auto`) was accepted and did nothing, so a genuine fork, such as a
  schema choice or a request whose mechanism the evidence refuted, stopped
  every run, and nothing stopped to show the approaches before building on
  larger work. Now, with `--auto`, each critical misalignment resolves as a
  new column of its table says and the run stops only on a blocking
  impediment. An unsafe mechanism ships its evidence-backed alternative, or
  becomes a blocking impediment when none achieves the goal; excess scope is
  filed while the described scope ships, if it stands as a whole slice
  without it; a criterion that cannot be met as written is amended as a
  logged deviation, and the PR and the ticket quote the original. A settled
  fork is written into the plan's Decisions taken (the choice, the
  alternative, the reason, the evidence pointer), printed as one `DECIDE`
  line, named in the PR body's Root cause or Approach section and proposed
  as an `/adr` in the Phase 8 report. Passing `--auto` delegates the plan's
  approval and those forks for that invocation only. An unmet acceptance
  criterion that more work can close re-enters implementation once, bounded,
  instead of counting as a criterion that cannot be met. An irreversible or
  outward-facing action the invocation does not cover (a merge, a
  production write, a deploy, a message to a third party) moved to the
  blocking table, so it stops a run under every flag. Without `--auto` and
  outside an epic, a plan sized M or L stops once after Phase 1 with its
  approaches and recommendation and waits for a word, naming where the plan
  sits so a resumed session finds it; S passes with the choice stated.
  Approval sets the plan's `status: approved`. An epic's lock passes the
  plan gate for every child at every size; a child's forks follow the epic
  invocation's flag: under `/epic-flow --auto` every child runs as `--auto`,
  and under a lock given without it the epic's five-condition rubric still
  decides. A genuine fork during E0 to E5 stays the founder's either way.
  The `DECIDE` line and the Decisions taken fields have one shape at both
  altitudes, with a ` · minor, passes all five` suffix for a rubric-settled
  decision.
- 2026-12-07: Phase 1 writes the plan (MC-195). Phase 1 ended in a
  paragraph the ticket description was built on. Phase 0 now announces size,
  risk class and altitude beside the class; Phase 1 writes `plan.md` from
  the kit's plan template: the investigator answers one Evidence checklist,
  and the orchestrator writes the face, the approaches with a
  recommendation, the plan, the test plan with its planted bug and the
  pre-mortem. Phase 2 moves the plan into the ticket folder and points
  `ticket.md` at it; later phases read the criteria, the risk class, the
  terminal assertion and the lesson candidates from it, and `/debrief` and
  `/learn-from-session` read its lesson candidates.
- 2026-12-07: a PR template in the kit (MC-200). A pull request opened by
  hand had no body shape, so what changed, why, how it was proven and what it
  leaves depended on who wrote it. `framework/kit/ci/PULL_REQUEST_TEMPLATE.md`
  is the house body, mirroring what `/mission-flow` Phase 7 writes, and is
  installed on this repository as `.github/PULL_REQUEST_TEMPLATE.md` so a PR
  opened from the page pre-fills it; `/new-front` copies it to a front the
  owner holds, and `tools/tests/kit-ci.tests.sh` keeps the copy identical.
- 2026-12-07: one plan shape for every size of work (MC-194). There was no
  plan template: a ticket held its own criteria and terminal assertion. The
  kit now ships
  `framework/kit/templates/_plan.template.md`: face, evidence, approaches,
  plan, test plan, pre-mortem, decisions taken and lesson candidates, with
  size, risk class, test altitude and a status in its frontmatter. The plan
  owns the acceptance criteria and the terminal assertion; a `ticket.md`
  with a plan beside it points at it in one line, and an epic child's plan
  points at its fragment brief. The task board lists `plan.md` in the ticket
  folder.
- 2026-12-04: a Controller's question or to-do is one item, closed
  once (MC-192). A report that listed again a decision or to-do the founder
  had answered, checked off or dismissed was matched only against open
  items, so it opened a new item with a new id, a new alert and a new ask;
  a dismissal was never told to the Controller, whose brief made it list
  every decision it still believed open. A report's line that asks the same
  thing (the same words for a question, the same to-do key for a to-do),
  from the same agent within 14 days of the close, now opens nothing; an old
  id named in a new line does not count, so a follow-up is a new item, and
  an advisory is never matched. The audit logs `repeat <id> <sign>: <line>`.
  A Controller is sent the recorded outcome (the answer, the check-off, or
  "The founder dismissed <id>: <title>. Drop it; do not raise it again.")
  once per item: every send goes through one path that claims
  `outcomeToldAt` in the poll write before sending, clears it when the send
  fails, sends only to the agent that raised the item while its console is
  staffed, and audits `told <id> <sign>: <state>` or `told <id> NOT told:
  <reason>`. A repeat whose Controller was never told relays `tell <id>` to
  Flight once per report, since a report is recorded after its hook has
  returned, and `/console poll` lists each item closed but not yet told. A
  typed `/console dismiss-gate` or `/console done` tells the Controller at
  once. From the app, Dismiss and Done write the item closed in place, so
  the card goes on the next push, and only the message rides through Flight
  as the new relayed `tell <id>`, which answers "already told" for an item
  told. `/console answer <id> <n|text>` answers that open question wherever
  it waits and is the only way to close an item by id; Flight's own tool may
  run it to pass on an answer given in chat, and the audit says `by founder`
  or `by Flight`. An unknown id, an id with no answer, and an advisory's id
  are refused. A call never closes an item. A typed answer is read the same
  way on every path: an option's label first, ignoring case and spacing,
  then its number. The brief says a closed item is never listed again and a
  new one says under `notes:` which answer it follows. A superseded item,
  which its own Controller withdrew, still opens again when listed.
- 2026-12-04: the fleet pins a Controller's bare git and gh calls itself
  (MC-188). A call with no `cd` or `-C` was refused as unpinned, because the
  engine drops a leading `cd` to the directory the shell is already in and
  its CwdChanged event never fired. The fleet now follows each fleet agent's
  shell from the commands it runs, beginning at the console's directory, or
  at the parent's for a back-room agent: a literal `cd` moves it, and any
  head the guard does not know (a `cd` it cannot read, pushd, eval, a
  function, an alias, a zsh modifier such as noglob) or a command that
  failed loses it. It pins a bare git or gh call only by rewriting it as
  `cd <that directory> && <call>`, so the rewrite's `cd` makes the directory
  true, and every existing rule judges the rewritten text, with the audit
  line `guard <sign> <role> Bash pinned to <dir>`. A rewrite the guard
  refuses is denied with that refusal; a call the fleet cannot pin (its
  shell lost, or a directory the rewrite cannot spell) is refused with `Pin
  the repo`, as before. Any program outside the guard's known list (make,
  node, python, docker, a script) or a reload of the fleet loses the shell,
  and the refusal then names the way back: `cd <absolute repo path>` on its
  own line, then the call. A `cd <dir> &&` also pins every later git or gh
  call on its line while only known programs (git, gh, npm, ls and the like)
  run between them, each linked by `&&`; a `cd` counts only when it opens
  its own command (not after `!`, nohup or env) and does not follow `||`.

- 2026-12-04: any number of Controllers on one front or project (MC-174).
  `/console staff <front> --name <label>` staffs another Controller under
  `<FRONT>[-<PROJECT>]-<LABEL>` (letters, digits, - and _, 1 to 24
  characters, starting with a letter or digit); a front console's label
  that reads as one of its projects' signs is refused, and a sign another
  front or project has used is never taken; with no `--name`, the plain
  call sign is taken when free and otherwise the lowest free numbered one,
  `-2`, `-3`. The sign is chosen in
  the same state write that reserves it, so two overlapping staff calls
  never take one sign, and a sign a staffed Controller holds is refused. The
  agent name carries the label or number too, so the fleet tells two
  starting Controllers apart. Call, retune, stand-down, dismiss, questions,
  to-dos, colours, the guard and the back-room budget already work per call
  sign. A stand-down asks for a handoff headed with the call sign, and the
  staffing order names the other Controllers on the same scope. An advisory
  told while several Controllers hold a front reaches each; advisories held
  for a front go to the first Controller staffed on it.

- 2026-12-04: one Mission Control App per named session (MC-187).
  `/console app <name>` starts the app for that session under the name, so
  several sessions of one Claude profile each run their own; `/console app`
  with no name uses the profile's name, as before. A name is unique on the
  Mac: a second server under a held name is refused, naming the holder's
  process and profile. The page's switcher lists sessions by name with the
  profile beneath, routes through `/p/<name>/` and remembers the last one per
  browser; a browser that remembered a profile opens the session of that name
  once. The app stops only on `/console app stop` or when its session ends,
  and comes back by itself after the server dies, a plugin reload or a crash.
  The standing per-profile setting is gone: the app runs only in a session
  where `/console app` was typed. Restart every running app after this
  update: an older server holding the front door answers without names.

- 2026-10-22: open a file a session wrote on the Mac from the phone
  (MC-172), one shared file at a time. Nothing is reachable by default: the
  founder or Flight runs `/share <path>` (the new `share` skill) to share one
  file and get its tailnet link, `/share --list` and `/share --revoke <path>`.
  A path in a message or card links to a viewer in a new tab only when that
  file is shared: Markdown renders, text and images show, a PDF or HTML report
  opens as itself through a single-use ticket, sandboxed, so no URL carries
  the app's token. The new `/file` route is read-only and needs the same
  token or tailnet owner as every data route; a symlink, a moved file and
  anything that may hold a credential are refused, even if listed by hand.
  The fleet guard refuses the share script to Controllers and their back room.

- 2026-10-22: a nested list in a message renders nested (MC-171). An
  item indented two spaces or more past the item above it opens a list of its
  own type inside that item, to any depth, and the outer numbering carries on
  after it; a numbered list starting past 1 keeps its start. Before, every
  indented item became a sibling, so a report's sub-items were numbered as
  main items.

- 2026-10-22: fewer, quieter to-dos (MC-170). The app's to-do card
  gains Dismiss beside Done: it closes the to-do and sends nothing to the
  Controller (`/console dismiss-gate`), while Done still tells it. A to-do
  that repeats an open one from the same Controller, by its words and links,
  is not opened again. Fleet agents may link Jira issues through the
  Atlassian `executeWrite` tool (`createJiraIssueLink` only) and read through
  `executeRead` (operations named get, list, search, lookup or fetch);
  destructive Atlassian operations stay refused. The Controller
  brief now says: do it yourself when you can, and raise a to-do or question
  only for a founder's decision or a step you cannot take or cannot undo.

- 2026-10-21: a Controller may run a Workflow script the guard can read, once
  the founder turns it on (MC-166). `/console workflows on|off` is the founder's
  switch, off by default. With it on, the guard parses a Controller's inline script
  with a vendored JavaScript parser (acorn 8.14.0, MIT) and admits it only when every
  `agent()` is a direct call with a literal model and effort, nothing reaches the
  global object, a constructor or `eval`, and the agents the code can start fit the
  room left in the back-room budget. Each agent the run starts is capped by that
  count and recorded as the Controller's back room. The text scan this replaces
  admitted `parallel.constructor(...)`, `this[...]` and an unbounded loop.

- 2026-10-20: a folder beside a Controller's repo counts as its worktree
  only when it is one (MC-167). Before, any `<repo>-<slug>` folder in the front's
  folder passed by its name, a separate repository named that way included; now
  the fleet reads each such folder's `.git` file and admits it only when its
  `gitdir:` line names a folder under `<repo>/.git/worktrees/`. The folders are
  read only for a call that names one or starts in one.

- 2026-10-20: a Controller's `cd <its shell's own directory> && gh ...`
  is pinned where the engine says its shell is (MC-168, MC-155). The engine drops a leading
  `cd` to the directory the shell is already in before the guard reads the
  command, so the guard saw a bare `gh` with no pin. The fleet now records where
  each agent's shell is from the engine's CwdChanged event and pins such a call
  there, only when every command before it on the line is a known program that
  cannot move the shell (an allowlist: git, gh, npm, ls, echo and the like; a
  builtin, a function, eval or a zsh modifier counts as a move), and only inside
  the console's directory as before. An agent with no recorded move is refused
  as before, and each call pinned this way is audited
  (`pinned by the shell directory <dir>`).

- 2026-10-20: a Controller's question is one of Flight's own, and the
  Poll is gone (MC-163). The fleet queues each open question and, while Flight
  is idle, puts up to four to it in one prompt (urgent first, then oldest);
  Flight asks them with AskUserQuestion, each header the item's id, in the app
  and at the Mac, and the fleet delivers each pick to the Controller that asked
  it, telling Flight what became of it after the tool's result. A Controller
  writes two to four options, and may start a question with `urgent: `. To-dos
  are cards in the app's Flight tab; Done tells the Controller. Removed: the
  Poll tab, the Decision card, `/console decide`, `go`, `nogo`, `no-go` and
  `retry`, the app's relay of answers, and the undelivered and held states (an
  answer that cannot reach its Controller is recorded and Flight is told how to
  relay it). The Flight tab's badge counts open questions and to-dos. At
  session start the stored items are read once: an undelivered or held answer
  is open again and asked again, nothing open is dropped, and the audit log
  reads `poll migrate open <before> -> <after>`. Controllers staffed before
  this change keep their old prompt until restaffed; their questions are asked
  the same way, a fifth or sixth option dropped.

- 2026-10-20: a Controller runs what the skills run in its own repo
  (MC-162, covering MC-160). The fleet guard now allows `gh pr edit`, `gh pr
  ready`, `gh run rerun`, `gh issue` writes but `delete`, `transfer` and
  `develop`, and `gh api` writes to the pinned repo's PR, issue, comment and
  CI-rerun endpoints spelled `repos/{owner}/{repo}/...` (never `-X DELETE`, a
  merge endpoint, `graphql`, `--hostname` or a word the shell expands). A gh
  write verb names its PR or issue by number or branch, never by URL. git and
  gh also run from a worktree beside the repo, `fronts/<front>/<repo>-<slug>`.
  `gh auth switch` and the Workflow tool stay refused for Controllers. A new
  test (`bun test tools/tests/skill-coverage.test.ts`) reads every skill and
  fails when one a Controller may run names a git or gh command the guard
  refuses; the skills only Flight runs are listed with the reason in
  `tools/mods/mission-fleet/hooks/skill-coverage.ts`. The workspace receives
  the new guard when it pulls main.

- 2026-10-18: a Controller asks each decision as its own question
  with the options it wrote, and the Poll becomes a read-only view (MC-125).
  A status check may add a `decisions:` block (`- <question> | 1) <option>:
  <what it does> | 2) ...`), a `notes:` line and a `for you to do:` block.
  Each decision opens a question; each to-do opens an item checked off with
  `/console done <id>`; notes open nothing. A report that lists decisions, or
  says `decisions: none`, is the console's whole list: a question listed
  again keeps its id, one left out is replaced, and an answer already sent
  from the app is never replaced. A report from a Controller staffed
  earlier, with a blocked line and none of the new lines, is still asked, as
  Go or No-go. The founder answers with `/console decide <id> <n>
  [note]`, or from a card in the app's Flight tab; `go` and `nogo` remain
  for Go/No-go and advisory items and are refused for a question with its
  own options. An answer sent again from the app before Flight has run the
  first replaces it, and the first one's code stops working. The Poll lists
  the questions (each links to its card in Flight), the to-dos with Done,
  undelivered and held answers, and history, with no GO or NO-GO buttons.
  The alert reads "<SIGN> asks you a question: answer in the app's Flight
  tab, or /console poll." Controllers staffed before this change keep their
  old prompt until restaffed; their blocked lines are still asked.

- 2026-10-17: an optional tool is a contract with a tested absent
  path (MC-052). `framework/engineering-standard.md` gains the Optional
  augmentation clause, pointed at from layer 5: the primary path completes
  without the tool, each optional tool is declared in one place, its absence
  prints one line in the shape `DEGRADED: <tool> unavailable - <what was
  skipped>`, and a check runs the flow with the tool absent and present. An
  untested absent path does not satisfy it, and a required tool such as
  `gh` is never excused by it. mission-flow's Phase 6 sentence on checks
  that cannot run points at the clause. The docs-viewer server now prints
  `DEGRADED: mmdc unavailable - mermaid blocks served as source` when
  `mmdc` is not in the project's `node_modules/.bin`, then the install hint;
  `tools/tests/docs-viewer-degraded.tests.sh` runs the server the skill
  ships both ways and prints CANNOT VERIFY, exit 2, when `MC_MMDC` does not
  name an `mmdc` to run the present case with.

- 2026-10-17: a message from the app carries several files, photos
  and documents alike, and a slash command sent from it shows once, as typed
  (MC-134). The attach button takes up to ten files per message, 8 MB each
  and 32 MB in all: photos, scaled on the device to 1600 px JPEG, and PDF,
  `.txt`, `.md`, `.csv` and `.json` documents. The server keeps each file by
  its own bytes (a PDF picked as `notes.txt` is stored and sent as a PDF) and
  refuses any other type by name; Office formats are refused for now. Flight
  receives one `[Photo from the app: ...]` or `[Document from the app: ...]`
  line per file, each a path it opens with Read. The conversation shows the
  photos inline and each document as a chip that opens it in a new tab,
  after a reload as well, and a file pruned from the Mac reads "no longer on
  the Mac". The upload folder's retention cap covers documents too. A sent
  `/epic-flow ...` used to show twice, the queued copy beside the engine's
  raw `<command-message>` tags, then only the raw tags after a reload: the
  transcript now reads those tags back as the command typed, and a queued
  message leaves only when its own copy arrives, so an older identical
  message never clears it. A message over 5800 characters, file lines
  included, is refused in the page with its length, before any file goes
  up when the typed text alone is too long; the server takes 8000, but the
  transcript the app reads back keeps a message's first 6000 characters,
  so a longer one came back cut, without its files. Files already stored
  stay in the tray for a shorter retry.

- 2026-10-17: the license changes from PolyForm Noncommercial 1.0.0
  to PolyForm Shield 1.0.0 (MC-145). Any purpose, use at work included, is
  now permitted except one: providing a product that competes with Mission
  Control, or with any product its author provides using it, whether sold or
  given away. The README's license section says this in plain words; the
  `LICENSE` text is what binds. Its `Required Notice:` line is unchanged and
  must still reach everyone who gets a copy.

- 2026-10-17: the leak sweep reads every file that ships, and CI
  runs it (MC-146). `promote` read a fixed list of folders
  (`framework/`, `.claude/skills/` and four root files), so nothing under
  `tools/` was checked, and private front names in the mod tests, the app
  and a comment shipped. It now reads each file git tracks or would add
  (outside a git work tree, every file under the root but `.git` and
  `_command/`), skips binary, vendored and generated files and the planted
  test fixtures, and counts each kind in the clean line. Those names are
  now invented (acme, globex, initech), and the code lines the generic
  rules flag on purpose carry the exempt marker. The shell twin matches
  bytes (`LC_ALL=C`): under a UTF-8 locale macOS's grep matched nothing on
  a line holding a byte that is not UTF-8, so a name there passed. A term
  holding a letter outside ASCII is matched again in a UTF-8 locale, list
  lines are trimmed (a Windows line ending never matched), the exempt
  marker no longer hides a deny-list term, and a deny-list among the files
  that ship fails the sweep instead of being skipped. The email rule stops
  counting an SSH remote's `git` user and the domains reserved for
  examples and tests. The standup skill no longer names one operator's
  time zone.
  `.github/workflows/leak-sweep.yml` runs promote and both test suites on
  every push and pull request, on Linux and Windows; its Windows job is the
  first run of the PowerShell twin and its tests, and both pass. CI has no
  deny-list, so it checks the generic rules; the private names stay a
  local check, promote with the operator's list, before a push. The app
  now shows every profile name with a plain leading capital.

- 2026-10-17: the leak sweep's deny-list moves into the instance
  (MC-137). `tools/leak-sweep.sh promote` reads
  `_command/leak-sweep.private.txt`, or the file `LEAK_SWEEP_PRIVATE_LIST`
  names, and exits 2 when there is none. It used to read
  `tools/leak-sweep.private.txt`, pass without it and report clean with
  `PrivateTerms=0`, so a sweep that never checked the operator's own names
  read as a pass. Terms now match in any case, the clean line names the list
  it read, and instance mode no longer reads the list, since an instance
  names its own fronts. Cloners: move a list kept at
  `tools/leak-sweep.private.txt` into `_command/`; a list left at the old
  path is not read, and promote exits 2 until one exists in the instance.
  `tools/leak-sweep.ps1` does the same and also takes `-PrivateList`; it
  and its tests were changed on a machine without PowerShell and have not
  been run, so a Windows cloner's first run is their first execution. The
  examples in the standup, epic-flow, mission-flow and learn-from-session
  skills and in `framework/task-board.md` now use an invented front, acme.

- 2026-10-17: `/new-front` adds the new front's bullet to the `## The
  fronts` list in `_command/CLAUDE.operating.md`, in the template's shape,
  and `/retire-front` removes it, a registered-in-place note with it
  (MC-132). Before, only liftoff wrote the list, so a front onboarded later
  was missing from the map every session boots with, and a retired one
  stayed on it. A front added since your liftoff may be missing from your
  list: compare it with the board and add any missing bullet by hand.
- 2026-10-17: a Controller may clone any repository into any front's folder
  (MC-135), which widens the 2026-10-16 rule (MC-126). The source is any
  repository URL git fetches over the network, from any owner or host:
  `https://`, `http://`, `ssh://`, `git+ssh://`, `ssh+git://`, `git://` or
  `USER@HOST:PATH`. The clone lands one level under the folder of any front
  with a hub under `_command/portfolio/`, as `fronts/<front>/<repo>`, where
  `<repo>` is the folder git names for the URL; a front whose folder is
  itself a repository takes clones too. A remote helper (`HELPER::`), a
  `file://` or local-path source, a host or user starting with `-`, a
  landing anywhere else and an option off the list stay refused. Also
  refused, because the guard reads paths as text while the disk follows the
  links a cloned repository may hold: a clone run from a folder inside a
  front's folder rather than the folder itself, a `..` in its `cd` or `-C`
  path or after a folder name in its destination, and a folder name
  starting with `.` (a `.claude` folder's hooks run commands). This Mac as
  the host is refused too: `localhost`, `*.localhost`, `127.x.x.x`,
  `0.x.x.x`, or a host written as a number other than `a.b.c.d`. Staffing
  records the portfolio's fronts beside the front's folder, and the
  staffing order states the rule in one line, so a Controller no longer
  learns it from a refusal. A console staffed under the earlier rule keeps
  cloning into its own front only until it is staffed again.
- 2026-10-17: the mission-fleet mod type-checks against the engine's current
  plugin types, and `tools/check-mod-types.sh` runs that check where it can
  fail (MC-128). An engine update rewrote the generated types: they no
  longer declare the agent type's `autoCompactWindow` or the tool's
  `isDeferred` as register options, and a register hook's answer now names
  what it registered. `claude plugin test` does not type-check, so the four
  errors passed every plugin test run.

  The console tool's placement in Flight's prompt now comes from a
  `tool.describe` hook, where the types put a tool's placement. The
  Controller type sets no compaction window: the types declare none per
  agent type, only per session (`CLAUDE_CODE_AUTO_COMPACT_WINDOW` or the
  settings). A clone or worktree has no types folder of its own, so pass
  `--types` with a loaded copy's, such as your workspace's. The spend
  recorder mod still carries `isDeferred` and fails the same check.
- 2026-10-17: the shipped `CLAUDE.md` is never edited in your clone (MC-104).
  LIFTOFF Stage 4 used to rewrite it into your operating instructions, which
  left a tracked file with a local edit: the first pull that updated it was
  refused, and stashing the edit to get the pull through put every later
  session back on the first-flight bootstrap without a word. Stage 4 now
  writes the operating instructions to `_command/CLAUDE.operating.md`,
  gitignored with the rest of `_command/`, and the shipped `CLAUDE.md`
  imports it on its last line. Imports resolve from the folder of the file
  that holds them, so the operating file's six imports read
  `@../framework/...` for the doctrine and plain sibling paths for the
  instance files. `/preflight` check 1 follows the chain and fails on a
  local edit of `CLAUDE.md`. `.gitattributes` (`CLAUDE.md merge=ours`) is
  gone: a merge driver acts only when both sides committed a change to the
  file, so it never covered the uncommitted edit, and with nothing edited
  locally it has nothing left to do. The fieldkit repro script sends its
  JSON with a `Content-Type` header.

  If you lifted off before this, move your operating text once, BEFORE you
  pull this change (the pull is refused while `CLAUDE.md` carries your
  edit). From the portfolio root:

  ```bash
  test -e _command/CLAUDE.operating.md || cp CLAUDE.md _command/CLAUDE.operating.md
  sed -i.bak -e 's|^@framework/|@../framework/|' -e 's|^@_command/|@|' _command/CLAUDE.operating.md && rm _command/CLAUDE.operating.md.bak
  grep -n '^@' _command/CLAUDE.operating.md   # every import must now resolve from _command/
  git fetch upstream
  git merge-base --is-ancestor HEAD upstream/main && git restore CLAUDE.md && git merge --ff-only upstream/main
  ```

  The first line never overwrites an operating file already in place, so
  the block is safe to run again. The two rewrites cover the six imports
  LIFTOFF wrote; an import you added yourself needs the same change by
  hand: `../` in front of a path from the portfolio root, `_command/`
  dropped from a path inside it. The last line puts the shipped
  `CLAUDE.md` back only when your branch fast-forwards to `upstream/main`;
  if it has commits of its own, the line stops before changing anything,
  so merge those by hand and run it again. On Windows, run the block in
  Git Bash, or make the copy and the import edits by hand.

  If a pull already replaced your `CLAUDE.md` because you stashed your
  edit to get it through, your text is in the stash. Find its entry with
  `git stash list`, write it out with
  `git show 'stash@{0}:CLAUDE.md' > _command/CLAUDE.operating.md` (your
  entry's number in place of 0), run the `sed` and `grep` lines, and stop
  there. If you committed your own `CLAUDE.md`, run the
  first three lines, merge as usual, then take the shipped file back with
  `git checkout upstream/main -- CLAUDE.md` and commit it.

  Then open a fresh session at the portfolio root and ask which files its
  instructions came from: the answer names `_command/CLAUDE.operating.md`
  and its six imports. A session opened in a folder below the portfolio
  root, such as a front's repo, loads them only once you approve imports
  from outside its folder.

- 2026-10-17: the fleet skill and `framework/remote-access.md` describe the
  fleet as it now runs (MC-123). The fleet approves its own Controller
  spawns and messages under auto mode and logs each approval, so Flight no
  longer leaves auto mode to staff. A decision sent from the app reaches
  Flight as a prompt with a one-time code to pass back; the skill says how
  long a GO, NO-GO or Retry card stays held and how undelivered and held
  decisions are retried or cleared. The commands table gains `retry`, and
  the guard section lists the clone rules.

- 2026-10-16: a message from Flight in the app names the Controllers it is
  about (MC-129). When its first line is a marker, call signs in bold
  joined by a middle dot, each call sign shows as a chip beside FLIGHT and
  the marker leaves the text. Each live Controller holds one of eight
  colours, kept per call sign across reloads and sessions, and every call
  sign the app draws on Consoles, Poll and Loops is a chip in that colour.

- 2026-10-16: every front is a folder holding its repos, `fronts/<front>/<repo>`,
  even when it has only one (MC-130). `/new-front` and LIFTOFF used to move a
  repo so that it became the front's folder (`mv <path> ./fronts/<front>`),
  which left a second repo for that front nowhere to go; they now offer
  `mkdir -p ./fronts/<front> && mv <path> ./fronts/<front>/<repo>`, and the
  spoke's `path:` reads `fronts/<front>/<repo>`. A front with no repo is its
  folder alone. Worktrees for front work stay inside the front's folder.
  `/preflight` step 2 runs the new `tools/check-fronts.sh`, which reports a
  front folder that is itself a repo and a worktree at the top of `fronts/`,
  with the commands that fix each. If you onboarded fronts before this, run
  `/preflight`: moving them is yours to do, and a moved repo's linked
  worktrees need `git worktree repair`.

- 2026-10-16: a Controller may clone its own front's repositories (MC-126).
  The source is a literal github.com URL, HTTPS or SSH, whose owner a
  spoke of that front names in its `remote:` line (the exact forms are in
  the fleet skill), and the clone lands at `fronts/<front>/<REPO>`.
  Options are taken by exact spelling from a short list; everything else,
  `-c` and `--template` included, is refused. A console staffed before
  this change has no owners recorded and clones nothing until it is
  staffed again. `/console call`, `go` and `no-go` take the message or
  note whole, so words that start with two dashes reach the Controller.
  The guard reads a `$(cat <<'EOF' ... EOF)` substitution where the shell
  reads it and allows one only as a double-quoted git commit, tag, notes
  or merge message or a gh title or body. On a line that names git or gh
  it refuses setting a variable that git reads for its config or runs as
  a program, such as `HOME`, `PATH` or a `GIT_*` name.

- 2026-10-16: the app opens on a profile that is running (MC-120). It used
  to restore the last profile chosen on the device, even one whose session
  had stopped. It now names and connects to none until the first listing,
  then opens the remembered profile when it runs, else the profile whose
  server holds the front door, else the first listed, and says so in one
  line when the remembered one was not running. The profile switcher
  shows only while two or more profiles run.

- 2026-10-16: a GO or NO-GO for a Controller that was stood down or
  dismissed is held instead of sent (MC-122); it used to resume the old
  agent. The decision waits for the next Controller staffed under that
  call sign, which receives it with the report it answers. `/console poll`
  and the app show it as held, and `/console dismiss-gate` clears it.
  Under auto mode the fleet approves its own messages only to a staffed
  console.

- 2026-10-16: the console skill is now `fleet` (`.claude/skills/fleet/SKILL.md`,
  MC-121). The skill and the mission-fleet mod's `/console` command shared one
  name, so the engine refused the mod's command at every session start, and a
  typed `/console go <id>` could load the skill's text instead of running: the
  decision never reached its Controller. `/console` now belongs to the mod
  alone, and `/fleet` loads the guide. If you copied the skills into
  `~/.claude/skills/`, delete the old `console` folder there, or the clash
  stays.

- 2026-10-16: a decision the Poll could not deliver can be retried or
  dismissed (MC-119). Its card used to stay red for good, quoting the
  engine's refusal. It now says why in one plain sentence, keeps the
  engine's words behind Technical details, and offers Retry while the
  Controller that raised it is staffed, and Dismiss. In a session,
  `/console retry <id>` sends the decision again and
  `/console dismiss-gate <id>` clears it.

- 2026-10-15 (night): the spend recorder (MC-069), a Claude Code mod at
  `tools/mods/spend-recorder` that records the model, effort and token usage
  of every model call, per session and per agent, in the plugin's store (the
  last 30 sessions). `/spend-log` shows this session's table, and `/spend`
  now reads it through the recorder's `spend` tool, so its tally carries
  measured tokens instead of estimates wherever the recorder was loaded.

- 2026-10-15 (evening): a shell twin of the reference checker (MC-110.1).
  `tools/check-refs.sh`, with `tools/check-refs.py`, checks every repo path a
  Markdown doc names under `framework/`, `.claude/skills/`, `kit/` and
  `tools/`, and every relative Markdown link, against the files on disk, on a
  machine without PowerShell. Links inside code, links in the instance
  templates and gitignored paths are not counted as broken. It takes files or
  folders (default: every tracked `.md`) and exits 1 with `file:line` per
  broken reference. The docs sweep (MC-110) brings the root, tools and app
  docs up to date.

- 2026-10-15 (later still): the standup report opens with a two-minute talk
  track (MC-109). The timeline grouped by repo reads well and speaks badly, so
  the talk track regroups the same items by what the work did: a one-sentence
  headline, two to five groups by kind of work (largest first, each naming the
  repos it spans), then the asks and who acts. Counts are exact, the talk track
  covers exactly the timeline's items, and its counts equal the counts strip.

- 2026-10-15 (later): the Mission Control App, the fleet's control surface
  (`tools/app`, MC-098..MC-100, MC-105..MC-108). A Node standard-library
  server, switched on by the founder's `/console app` (then kept running in
  every session of that profile), serves a web app on
  127.0.0.1 and hands the founder's actions to the mission-fleet mod. Four
  tabs: Flight (the conversation, with Flight's replies rendered as markdown and
  a `/` command picker), Consoles (call, retune or stand down a Controller),
  Poll (go and no-go with a note) and Loops (filterable traffic). Built
  only from its own tokens, with the design-token ratchet held at zero
  (`tools/app/DESIGN.md`), installable as a home-screen web app, light and
  dark. A desktop layout (from 1024 px) adds a navigation rail and card
  columns. Access: one token kept owner-only in `~/.mission-control/app-token` and
  shared by every profile's server, or over `tailscale serve` the signed-in
  Tailscale identity of the machine's owner, plus a Host allowlist, a
  same-origin check on every POST and a strict CSP. One front door serves every
  Claude profile (MC-106): each profile's server registers and the one holding
  port 4777 routes `/p/<profile>/` to the others, with a profile switcher in the
  header and one shared token. Photos (MC-107): a camera button scales the
  photo on the device and the session opens it by path. Answering Flight's
  questions (MC-108): while the app runs, a question Flight asks lands as a
  card with its options, an Other box and text or number inputs, with a phone
  alert; at the machine, `/console answer <n|text>` answers it. Also: gates
  whose Controller stood down say so and can be dismissed (`/console
  dismiss-gate <id>`); the app stays running for as long as Flight does (a
  supervisor restarts it with backoff; `/console app stop` ends it); replies the
  saved transcript dropped are restored; Claude Code's own notices show as a
  quiet line, not as the founder; the phone keyboard stays open while typing.

- 2026-10-15: the console fleet (MC-092, children MC-093..MC-103). A Claude
  Code mod, `tools/mods/mission-fleet`, adds `/console` and a console tool for
  Flight, the orchestrator session. `/console staff <front> [--project <p>]
  [--model] [--effort] [--budget]` starts a kept-alive Controller as the
  `mission-fleet:controller` agent type, in its front's repo, cold-started from
  the front hub, spokes and progress log; `list`, `call`, `retune` (model and
  effort from the next request, for that console only), `poll`, `loops`, `go` and
  `nogo` (the founder's alone), `stand-down` (a dated handoff, then the end),
  `dismiss` (the end, nothing written) and `app` complete the verbs. Each
  Controller's own sub-agents are its back room, held to the budget stated at
  staffing. A guard refuses, for Controllers and back rooms, unpinned git and gh
  calls, pushes to base or deploy branches, force pushes, deletions, stash, PR
  merges, writes to Flight's files and the Claude CLI; it is a text guard, not a
  sandbox, so base branches also need server-side branch protection. Every
  report is recorded as loop traffic; a "blocked on you" line opens one go/no-go
  gate per console and a `contract:` line opens an advisory for the fronts whose
  dependency map names it. A new gate sends the founder an alert, and a PR a
  Controller names is watched every ten minutes, waking the Controller on a
  change in state, reviews, comments or checks. The mod ships 47 tests, run
  with `claude plugin test tools/mods/mission-fleet`. New: the console skill
  (renamed `fleet` on 2026-10-16, now `.claude/skills/fleet/SKILL.md`), the
  Controller clause in the constitution, and `framework/remote-access.md`, the
  runbook for reaching the app from a phone through `tailscale serve` only,
  never a public tunnel.

- 2026-10-11 (later still): `/product-flow` after its first dry run (MC-091).
  A tabletop run of a sample idea through every instruction found eleven
  defects, fixed here. The founder reviews the design at a new gate between
  Design and Architect, so there are five gates, four when launch is on deploy
  day, and gates are named rather than numbered. A product's epics stack, each
  on the one before with its own PR the founder merges, replacing a merge
  grant the instance's permissions deny. `/design-new` gains `--local` and
  `--stack-neutral`. The budget is in tokens, measured from dispatched agents'
  reports; the product id is the front's name; a resume never passes an
  unanswered gate; every gate has a yes-with-changes path; an existing
  product's front hands off to epic-flow; `/retro` proposes the learn run;
  epic-flow merges main into an epic stacked on a squash-merged one.

- 2026-10-11 (later): a third delivery altitude, `/product-flow` (MC-084,
  children MC-085..090). It takes an idea, a vision or a problem from framing
  through research, positioning, design, architecture, build, verification,
  deploy, beta and launch, with a separate learn run weeks later, and stops at
  four gates placed at irreversibility and money: the bet, the blueprint,
  deploy and go-public. Before the blueprint, forks are recorded and taken; after
  it, the run stops only on epic-flow's list, a tripped kill criterion or the
  spend ledger. Four playbooks hold the sub-phases; the kit gains the product
  brief and gate-pack templates; epic-flow takes a parent-locked face as its E0
  lock and treats a migration implementing a parent-approved data model as
  settled. The constitution names three altitudes, the authority note names
  the product grants, and the continuity stack and task board register the
  product folder.

- 2026-10-11 (later): the design standard gets its skills (MC-078, children
  MC-079..083), a sixth group in the skills index. `/design-new` designs a
  product from scratch and, in comp mode, one new view; `/design-adopt` derives
  a front's DESIGN.md from its code, ratchets it at today's counts and, in
  change mode, follows a token or component change to every view;
  `/design-review` judges a product, a proposal, a diff or a whole epic, every
  finding naming its source and element, with a content and localization lens;
  `/design-artifact` makes pages, decks and reports for the audience named,
  local by default for confidential content. mission-flow states UI-shaped in
  Phase 0 and calls the skills in Phases 1 and 5; epic-flow calls them at E1,
  E2 and E8. Three guards: they act only on the named front, only for
  UI-shaped work, and the design lens on a new view or component is never
  waived by a spend dial.

- 2026-10-11: the portfolio gains a design layer (MC-071, children MC-072..077).
  `framework/design-standard.md` owns six principles, the adopted stack with one
  source per layer (the usability heuristics, WCAG 2.2 AA, Laws of UX,
  Refactoring UI, the two mobile platform guides for behaviour only, the DTCG
  token format with Atomic Design, the GOV.UK process model), the DESIGN.md
  contract with a six-state matrix, and the gates; the kit gains its template.
  roles.md routes design direction and the design review lens. mission-flow
  designs UI-shaped tickets before building them: Phase 1 reads the front's
  DESIGN.md and carries a comp and the state-matrix row, Phase 5 adds a design
  lens whose findings name their source, Phase 6 renders each touched view at
  its shipping sizes, themes and states and runs axe; the ticket template gains
  the matching line. `tools/token-lint` ratchets raw design values outside a
  front's token files: counts may only fall. The skills' own generated pages
  get `.claude/skills/DESIGN.md`, and the standup report takes its palette,
  with every contrast pair now at 5.25:1 or more in both themes.

- 2026-10-10 (evening): epic-flow gains `--auto`. The invocation locks an
  existing plan (an epic folder, or child tickets already in the tracker) and
  approves landing every child on the epic branch, pushing it, and opening the
  epic PR; the base merge stays outside the grant. The runner gets an explicit
  list of what stops a locked run and what never does (a child landing, a
  summary, a restated plan, a question the lock answers), with one LANDED line
  per child between them. Branches are named by shape: a feature epic on its
  capability, a batch epic on its origin and kind, never on the areas it
  touches. The skills README names epic-flow's branch grant beside
  mission-flow's. The status-after-pipe guard now checks only the statement
  before each status read, after its first live run blocked a command whose
  pipe and status read were unrelated.

- 2026-10-10 (later): the harness and model generation shift, planned as an
  epic (MC-060) and landed one commit per fragment on the same branch as the
  promotion pass. The routing grid now asks for effort on every dispatch
  (defaults differ by model generation and harness version), names the Agent
  tool's effort parameter and the workflow agents' env pin, and replaces the
  blanket deny of the one-call fan-out tool with a narrow admission: model and
  effort on every agent call, a budget ceiling, the sizing heads-up, or it
  stays denied. roles and the skills README speak in tiers and gain xhigh.
  Two settings hooks join the leak guard, each with a test suite: a
  PreToolUse guard that blocks a status read after a pipe into a pager, and a
  UserPromptSubmit injector that prints a front's hub and spoke into context
  when a flow names the front. A prompt audit over the whole surface found it
  clean on every greppable signal and landed four medium rewrites. The
  identity header carries the three guidance lines (grounded progress, no
  tidying, autonomy), and mission-flow gains a clause on keeping agents alive
  across follow-ups instead of re-briefing them. Two mods (a sub-agent git
  guard on tool checks, a spend recorder) wait on Claude Code 2.1.292.

- 2026-10-10: a promotion pass over the learning log and memory landed its
  artifact halves - the rule written while its file still emits the defect
  changes nothing. Five changes, one commit each (MC-054, children
  MC-055..059). The Definition of Done gains a Reachability proven item (a
  unit obtained the way production obtains it, a named writer per value read,
  remote-parsed strings executed against the service) and asks the red run to
  name its assertion with the break shown applied; mission-flow Phase 6 carries
  the live-path checks, Phase 4 the four instruments that lie green (a status
  read after a pipe, a red counted not read, a gate that repairs its input, a
  rewritten test never re-broken), Phase 1 a step zero that reads the hub, the
  spoke and the repo's own agent file before the first design decision, Phase 2
  a write-access stop and same-turn assignment, Phase 7 a comment on another
  reporter's ticket rather than a rewrite, Phase 8 tracker keys over fragment
  numbers; epic-flow assigns at filing and transitions a child as it starts;
  the record schema gains the brief contract - goal, constraints, mechanism as
  belief with its check - and `brief refuted` as a record outcome.

- 2026-09-09: the documentation surface is reconciled with the 2026-09-02/09
  burst, which had shipped two skills, a tool, a template and eighteen tickets
  of flow hardening while leaving every top-level doc untouched. A scan of all
  79 tracked docs found `epic-flow` and `compliance-ref` appearing ZERO times
  in README, the skills index, LIFTOFF, the CONSTITUTION, task-board,
  continuity-stack, and the generated operating CLAUDE.md - so a cloner could
  not discover half of what shipped. Corrected: the skill count (18 -> 20) and
  the outcome ("merged-ready PR" -> checks-green); both altitudes named
  wherever delivery is described; the Definition-of-Done floor now requires the
  proving command to be DECLARED when the ticket is written rather than chosen
  once the code exists; the continuity stack gains the three layers it did not
  know about (the deviations register, the epic folder, the lesson-candidate
  buffer); task-board documents the epic folder, the fragment brief as the
  state machine, the EPIC size class and the coverage gate; the kit inventory
  lists the task and epic-fragment templates; the shipped fieldkit example was
  teaching the pre-change ticket shape and now matches the template; and nine
  skills name the callers the burst gave them. Reconciled as an epic
  (MC-043, children MC-044..049) - the doc surface was the first thing
  epic-flow planned that was not itself.

- 2026-09-03: every mission-flow phase now names its skills roster in place -
  what implements the phase (yours or CLI-shipped), where "none" is the honest
  entry - plus a consolidated deny-list with reasons (the attribution-trailer
  commit commands; the integration-question re-opener) and the MC-020 caution
  (stock reviewer agents' toolsets vs the diff-file rule). The demo deck's
  strips mirror the rosters by rule. (MC-026)

- 2026-09-03: the invalidation re-plan cycle is live - invalidated fragments
  stop their lane, E3'/E4'/E6' re-plan and re-lock only the changed subtree,
  and already-squashed work reverts on the epic branch (revert, never rebase),
  logged as a deviation. epic-flow is now STUB-free: the tool finished itself
  as its own first epic (MC-038..041 = MC-017.1..4). (MC-041)

- 2026-09-03: --decide minor is operational - the real-time announcement line,
  the decide_log entry shape in the brief's frontmatter, and E8's enumeration
  with per-decision /adr proposals (founder-gated). (MC-040)

- 2026-09-03: epic-flow's E8 close is live - coverage against shipped
  artifacts (mechanical where a script can assert, an explicit manual line
  where it cannot), the cross-fragment principles pass over the whole epic
  diff, the terminal assertion executed literally, the epic PR as review
  index with the child batch transition at merge, /as-built promotion, and
  the closing tally. (MC-039)

- 2026-09-03: epic-flow's E7 runner is live - epic-branch lifecycle with an
  explicit push grant scoped to that branch, serial child execution with the
  three overrides, squash-per-fragment with CI watched per push, base-drift
  merges (never rebase), and the no-PR child Phase 8 (park in review, batch
  Done at the epic merge). mission-flow Phase 2 gains the epic-child pointer
  mode. Shipped BY the first epic run itself (MC-038 = MC-017.1). (MC-038)

- 2026-09-03: --spend lean's cap is arithmetically satisfiable again: it caps
  the CORRECTNESS batch at one reviewer; the principles and conformance passes
  may run inline under lean; and risk-triggered lenses (security, declared
  compliance families) are never waived by a spend dial. (MC-037)

- 2026-09-03: /triage speaks epic. The size column gains EPIC (the correct
  shape is several tickets) and step 4 hands /epic-flow invocations for those
  items instead of filing them as single L tasks - one classification
  language from inbox to epic. (MC-036)

- 2026-09-03: lesson candidates become durable and gain their reader. Phase 8
  appends them to the ticket's evidence log as it reports (terminal output
  does not survive compaction; the file does), and /debrief's lessons step
  reads the day's touched ticket folders and feeds the candidates into
  learn-from-session's critique gate - same gate, no special treatment.
  (MC-035)

- 2026-09-03: three small hardenings - the negative control's break/red/restore
  output has a stated home (the unit's record), deploy-path dry checks carry
  the cloud-access clause telemetry already had, and the skill's own
  description now ends at a checks-green PR, where MC-022 moved the finish
  line. (MC-034)

- 2026-09-03: Phase 0 completes its verdict set. Epic-sized is a live exit to
  /epic-flow (the "until then" clause outlived its truth by one hour); all
  three exits announce with rationale shapes; and the per-phase task list is
  created on a flow-entering verdict only, so exits strand nothing. (MC-032)

- 2026-09-03: four contradictions found by a full-document pass are
  reconciled. The delivered probe is orchestrator-run before any dispatch and
  the investigator's default type follows the path's duties (the read-only
  universal default could not run the phase's own commands); the exhaustive
  stop lists now name the delivered-probe hit and the dirty tree; Phase 5's
  sizing statement lives in the orchestrator's output, never the record; the
  conformance record is both-paths and placed there. (MC-033)

- 2026-09-03: epic-flow E0 gains its docs-viewer mechanics: reuse-or-generate
  at the front's portfolio dir (the viewer is root-pinned; the proven pattern
  is generating it where the docs live), report the URL into 00-face.md, and
  leave the server running at every stage exit. (MC-031, parent MC-017)

- 2026-09-03: tools/epic-coverage lands - the mechanical E4 gate. Unclaimed
  declared outputs and over-claims (one output owned twice) exit 1; undeclared
  claims warn (a stale architecture doc is a plan edit, not a block). Ships
  with executable tests including BOTH negative controls, each proven able to
  fail. (MC-030, parent MC-017)

- 2026-09-03: epic-flow lands in planning mode - the altitude above
  mission-flow for work bigger than one ticket. Gated stages E0-E6 (face,
  evidence audit with an epic-scale already-delivered scan, SOLID-checked
  lo-fi architecture with reuse-first as a gate, fragmentation cut by SRP/ISP/
  OCP/DRY, a mechanical coverage gate, walking-skeleton sequencing, the
  founder tree lock), diagram-first documents with lock status headers, and a
  fragment-brief kit template. Execution (E7/E8) is stubbed honestly and lands
  with the next build units. (MC-029, parent MC-017)

- 2026-09-03: the project a flow runs in is now the design reference across
  the SDLC. Phase 1 records what the project already does for every touched
  surface (reference order: this project -> the front's sibling projects for
  new projects -> the declared quality profile as tie-break); Phase 5 runs a
  conformance lens whose findings must name the concrete component, pattern,
  or idiom bypassed; Phase 2 requires new critical paths to name their
  telemetry as a criterion; Phase 6 verifies declared perf budgets and a11y
  contracts. Deviating from the reference is a stated decision, never a
  default. (MC-028)

- 2026-09-03: compliance becomes per-front configuration, bound by command.
  The new compliance-ref skill writes a profile block (standards -> control
  families, monitor -> evidence surface) into a front's hub - idempotent,
  founder-run, framework stays vendor-free. mission-flow reads it: Phase 5's
  risk trigger widens to the declared control families, Phase 6 gates
  dependency vulnerabilities on the DELTA (new high/critical red; inherited
  findings reported, never blocking), and Phase 7 aligns PR evidence with what
  the declared monitor samples. Fronts declaring nothing pay nothing. (MC-021)

- 2026-09-03: **doctrine change, founder-approved:** the autonomy carve-out
  now expires at checks-green, not at the open PR. Phase 7 watches the PR's
  checks bounded (30-minute default, timeout reports); a red caused by the
  diff gets exactly one re-entry into the Phase 4-6 loop; infra/flake reds and
  second reds become founder-gated items. An integration branch once sat red
  for five days unnoticed. (MC-022)

- 2026-09-03: Phase 8 closes the loop it was already pointing at. The tracker
  ticket is transitioned to review (transitions discovered, not assumed); the
  report carries lesson candidates (a handoff buffer for /debrief, writing to
  no lesson store), the decisions taken (deviation ids, stops and their
  resolutions, /adr proposals for settled forks - founder-gated), and a
  zero-untracked-loose-ends rule: every pending item has an id or a stated
  reason it does not. (MC-025)

- 2026-09-03: Phase 7 closes two small honesty gaps: the reconcile step
  re-verdicts acceptance criteria that changed after Phase 5 ran, and the
  freshly opened PR's mergeable state is read and reported (conflicting paths
  named; rebasing a reviewed branch stays the founder's call). (MC-023)

- 2026-09-03: Phase 5's specialty reviewer slots become named lenses
  (silent-failure, test-coverage, type-design) dispatched as prompts on
  weak-tool agents with the diff file - never the stock full-toolset agents
  against a live tree. Risk class now trumps line count: auth, secrets,
  input-parsing and boundary diffs get a security-lens pass at any size.
  Real-but-out-of-scope findings must persist (ticket or new tracker item),
  and a non-trivial polish commit gets one bounded re-pass. (MC-020)

- 2026-09-03: Phase 4 stops trusting its own machinery. A red check must be
  proven to have APPLIED (failure message matches the root cause; every new
  check broken once and restored; injections self-report and are asserted);
  per-commit green lands as literal output in the record with an orchestrator
  spot-check on longer stacks; merge-back conflicts get a protocol (trivial =
  resolve and note, semantic = re-dispatch rebased); and deviations are logged
  to the project register before a unit's merge is accepted. (MC-019)

- 2026-09-03: Phase 3 grows its missing protocols. A dirty tree is a
  stop-with-inventory (never an unasked stash - the files may be the founder's
  in-flight work); switching the shared checkout is flagged when a dev server
  watches it (the shared-stack rule applies from the FIRST switch); and
  `--base <branch>` / a spoke `integration_branch` supports stacked and epic
  bases with the same --no-track + upstream proof. (MC-018)

- 2026-09-03: Phase 1 made honest and probe-bound. The task path no longer
  describes mid-run alignment that autonomy forbids - the investigator returns
  a proposed approach plus explicit forks (genuine forks stop, trivial ones
  are settled on the record). Both paths verify a requested mechanism against
  ground truth before adopting it, data-path work resolves one real identifier
  and probes one item before bulk, Phase 2 verifies the Phase-1 record landed,
  and the default investigator is a read-only explorer. (MC-014)

- 2026-09-03: every mission-flow run now surfaces itself as a per-phase
  session task list (P0-P8, one task per phase, refreshed per ticket, one
  fresh list per epic child) - the founder's real-time window into an
  autonomous run is doctrine, not habit. (MC-027)

- 2026-09-03: work is probed for prior delivery before anyone investigates it.
  Phase 1's first move on both paths searches the base branch's history for
  the ticket key and feature terms (a hit is a stop-with-evidence), and
  /triage's deep dial runs the same scan per intake item. On two real epics,
  3 of 8 tickets were already delivered before work started. (MC-015)

- 2026-09-03: Phase 6 hardened four ways: prove the artifact under test is the
  edited source (and error-path harnesses prove fidelity + firing); the
  terminal assertion is the one the ticket DECLARED at Phase 2, swapped only
  by logged deviation; bulk changes verify by reconciliation (probe one
  before, reconcile count + bytes after - exit 0 is not completeness); and
  deploy-path diffs run the deploy path's own dry checks before the PR exists.
  Incidents: learning/08, /11, /15, /16; the hydrate-secret silent exit. (MC-024)

- 2026-09-03: Phase 2 gains four gates. Dedup first: an issue already tracked
  is extended, never re-filed. Criteria are evidence-typed at write time and
  the ticket declares its terminal assertion (executed at Phase 6). Tickets
  under an output-declaring parent name the outputs they claim, so a phase
  split across tickets cannot silently drop its remainder. And `--parent <key>`
  files small work under its epic or parent task directly. (MC-016)
- 2026-09-03: Phase 0 speaks /triage's intake vocabulary - five kinds, with
  decision-for-founder and info-only as explicit exits - announces its
  classification with a one-line rationale, and owns mid-flow reclassification
  (same ticket, switched discipline). Phase 1 is renamed **Investigate**: the
  phase investigates; /triage triages. The name collision was found while
  teaching the flow. (MC-013)

- 2026-07-29: The instance is local, and it is now enforced rather than
  described. `_command/` was documented as gitignored in `task-board.md` and in
  the spoke template while `.gitignore` re-included it with a negation, so an
  operator's instance - doctrine overlay, founder profile, spokes for
  confidential fronts, boards, learning log - was untracked but not ignored, one
  `git add -A` from a commit in a public repo. The negation is gone and the
  exclusion is restated below the allowlist, where a stray negation cannot undo
  it. **If you were relying on this repo to version your `_command/`, it no
  longer does: keep it in a private repo of your own** (`CONSTITUTION.md`, the
  git rule). Ticket payload rules move from three names
  (`**/tasks/*/samples/` and siblings) to the folder-contents idiom
  `**/tasks/*/*` plus negations for `ticket.md` and `scripts/`, because a named
  list failed open on the first payload directory nobody thought of. New gate
  `tools/check-ignores.ps1` asserts both properties on file paths rather than
  directory names, and `/preflight` step 6 runs it.
  **`scripts/` is no longer tracked either** and the Tracked column that implied
  otherwise is gone: `_command/` means `_command/`. Each project now keeps a
  `scripts.md` record naming every script it still has and why, linked from the
  front hub's Repo map (`framework/kit/templates/_scripts.template.md`).
- 2026-07-24: Liftoff conventions distilled into the foundation (the staging
  record `liftoff-conventions.md` is retired). Front placement
  (register / move / copy) + the gitignored `fronts/` container and the
  `yours | partnered | employer | stakeholder` trust taxonomy now live in
  `task-board.md`; the generic Definition-of-Done floor (incl. a
  production-execution-reality clause) is in `engineering-standard.md` (which
  the ticket template + task-board already reference); liftoff-by-derivation
  (pre-fill from a lived-in instance, confirm beats answer, stakes verbatim) is
  in `LIFTOFF.md` Stage 1. Ticket-as-folder + filestorage, one-tracker-per-
  project, and gates/no-self-approval/git-rule were already in the foundation.
- 2026-07-24: mission-flow + debrief hardened - mission-flow gains a Phase-1
  "real telemetry first" step and a Phase-1/2 production-execution-reality
  check, and a firm Phase-6 integration+e2e QA gate (not skipped under
  `--auto`); debrief Step 2 now reconciles the tracker (Jira / GitHub / native
  board), not just the local files.

- 2026-07-19: The thinking dial. Judgment-set skills (briefing, triage,
  mission-flow, map-front, retro, promote-learnings, learn-from-session,
  as-built, adr, doc-voice) accept `--thinking <low|medium|high|max>` -
  the routing grid's effort dial surfaced per invocation: deliberation
  depth in the session, literal effort on dispatches, defaults from the
  roles presets; it cannot re-dial the harness's session effort (a large
  mismatch is surfaced, never fought), and `low` thins deliberation,
  never discipline. Standing default recorded at liftoff Stage 3.
- 2026-07-19: Universal dials. Every varying skill now accepts
  `--spend <lean|standard|deep>` (what the invocation may cost - each
  skill defines its tiers; lean also steps dispatches one routing tier
  down, within ceilings; mission-flow's `--deep-review` becomes an alias
  for `--spend deep`) and `--verbosity <quiet|normal|narrated>` (how
  much the agent talks; narration only - gates, evidence, and reports
  are exempt at every tier). Standing defaults are captured at liftoff:
  the Stage-3 cost posture maps to the spend default, and Stage 1 now
  asks the concrete verbosity question. Precedence: flag > standing
  preference > framework default.
- 2026-07-19: License set to PolyForm Noncommercial 1.0.0 (personal and
  noncommercial use free; commercial rights reserved). Clean switch:
  nothing was ever distributed under the earlier draft license.
- 2026-07-19: Machine profiles. Every instance now carries
  `_command/machine.local.md` - an auto-detected, gitignored, PER-MACHINE
  platform contract (OS, shell dialect, path style, tool inventory,
  absent-tools list, preferences), written at liftoff Stage 4, imported
  into every session, injected into every dispatch header, and
  regenerated by any session that finds it missing or OS-mismatched
  (preflight heals it explicitly). New doctrine `framework/platform.md`
  carries the contract rules + a per-OS pitfall crib. Built against real
  failures: wrong slash styles, PowerShell-vs-bash dialect breaks, and
  commands assuming tools the machine does not have.
- 2026-07-19: Front dependency maps. New skill `map-front` (18 total):
  detect-first mapping of a front's inter-project dependency graph at a
  chosen depth (1 structural / 2 interface surfaces / 3 call-site
  consumption, per project) into a single-source `_map.md`; spokes and
  hub point at it. mission-flow now names the blast radius (impacted
  dependents) in tickets and PR bodies for mapped fronts; triage notes
  dependents on filed tasks; preflight checks map presence + freshness;
  scoped debriefs keep edges honest. Built for fronts where many
  projects intersect and one change can make or break others.
- 2026-07-19: Scale disciplines (the big-portfolio review). The global
  board is now a pure index (one line per front, from the new
  fronts-board template) mapping to each front's own context; the
  narrative moved into a bounded hub Status block (max 5 lines,
  debrief-maintained); size caps stated in doctrine and enforced by
  preflight. Portfolio-wide skills gained uniform `--front` /
  `--project` scope flags (scoped debriefs never touch today.md - the
  consolidating debrief owns it, which is also the parallel-sessions
  convention). New skill `retire-front` (17 total): founder-gated
  archiving with history intact. Briefing gained the rotation rule (not
  every front, every day); liftoff gained the incremental path for big
  portfolios; cross-front changes, dated founder-gated items,
  pointers-not-payloads for confidential spokes, and the OSS archetype
  documented.
- 2026-07-19: Adoption review applied (a cold Staff+ user walk-through).
  Upstream pulls can no longer clobber your operating CLAUDE.md
  (`.gitattributes` merge=ours + the one-time config line, stated at
  liftoff and in the README); liftoff and new-front now ask each
  project's `tracker:` (detect-then-confirm); the README states the
  enforcement model, the platform support, and the multi-machine story;
  `framework/examples/` ships a filled fictional front (hub, spoke,
  board, two tasks); task files never delete (they age off the board
  view); learn-from-session gains a no-auto-memory fallback; records
  scoped to dispatched sub-agents only; skill-shadowing note added.
- 2026-07-19: Task boards + the portfolio tree. New doctrine
  `framework/task-board.md`: per-project work queues at
  `_command/portfolio/<front>/[<project>/]tasks/` - one file per task
  (the truth), a derived `_board.md` view, seven states, one tracker per
  project. `_command/portfolio/` replaces `_command/projects/` as the
  management tree (per-project housing inside multi-project fronts; the
  promotion rule lives in the new-front skill). Task + board templates
  added to the kit; triage/mission-flow/briefing/debrief/preflight/
  new-front/LIFTOFF hooked to the boards.
- 2026-07-19: Workspace review applied. Doctrine: precedence order and
  default-session sections added to the CONSTITUTION; kickoff-era ghost
  references repaired across kit doctrine; deviations scope generalized
  beyond numbered phases; the "commit after approval" line rewritten to
  route through the git rule; routing-ceilings-cap-presets stated in
  roles.md. Workflows: skills now ship at `.claude/skills/`
  (auto-discovered on clone, updated by pull); LIFTOFF fills the new
  portfolio CLAUDE.md template and seeds `_command/learning/`; the
  detect-first front procedure is canonical in the new-front skill.
  Tools: reference-checker (`tools/check-refs.ps1`) joins the promote
  gate; leak-sweep gains the model-pin rule.
- 2026-07-14: v1 built: framework, LIFTOFF zero-paste onboarding,
  sixteen skills, leak-sweep publish gate (test-driven).

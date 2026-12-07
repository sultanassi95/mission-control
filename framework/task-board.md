# Task Board - the work queue

> The file-native tracker: one board per project, one file per task, states you can grep. Written by `/triage`, `/mission-flow`, and `/debrief`; read by `/briefing` and any session picking up work; audited by `/preflight`.

```mermaid
stateDiagram-v2
  [*] --> backlog: /triage files it
  backlog --> ready: founder locks scope
  ready --> in_progress: work starts
  in_progress --> blocked: dependency / founder-gate
  blocked --> in_progress: unblocked
  in_progress --> review: PR open / awaiting founder
  review --> done: merged / accepted
  review --> in_progress: changes requested
  backlog --> dropped: founder's call, said out loud
  ready --> dropped
```

## Where boards live

`_command/portfolio/` is the management tree: each front's hub, spokes, and work queues together.

**Multi-project front** - each project has a housing directory with its spoke and its board:

```
_command/portfolio/<front>/
├─ _front.md                    hub
├─ <projectA>/
│  ├─ <projectA>.md             spoke
│  ├─ plans/                    plain-session plans from /plan (see Plain-session plans)
│  └─ tasks/                    _board.md + one FOLDER per ticket (see below)
└─ <projectB>/
   ├─ <projectB>.md
   └─ tasks/
```

**Single-project front** - no housing directory:

```
_command/portfolio/<front>/
├─ _front.md
├─ <project>.md
├─ plans/                       plain-session plans from /plan (see Plain-session plans)
└─ tasks/
```

**The promotion rule:** when a second project joins a single-project front, `/new-front` restructures in the same pass - housing directories are created and each spoke + `tasks/` moves into its own. A task's identity is its filename, not its path, so ids and history survive the move.

## Front placement - register, move, or copy

Every front is a folder in a single gitignored `fronts/` container at the
portfolio root, and its repos live inside that folder: `fronts/<front>/<repo>`,
even when there is only one. The front's folder is never itself a repo, so a
second repo for the same front lands beside the first instead of inside it. A
front with no repo is just its folder, `fronts/<front>/`, holding its files.

```
fronts/
├─ acme/              <- the front's folder, never a repo
│  ├─ acme/           <- its one repo (path: fronts/acme/acme)
│  └─ acme-fix-login/ <- a worktree of it, beside it
├─ shop/
│  ├─ api/
│  └─ web/
└─ course/            <- a front with no repo: its files, directly
```

How each repo relates to the portfolio is the founder's choice per repo; each
keeps its own git, invisible to the portfolio via the allowlist:
- **register-in-place** - the repo stays where it is; the spoke records its path.
- **move-in** - relocate the repo into its front's folder,
  `mkdir -p fronts/<front> && mv <path> fronts/<front>/<repo>` (instant,
  same-drive).
- **copy-in** - duplicate it into its front's folder, leaving the original live
  for parallel work. Copy read-only, excluding regenerable / lock-prone dirs
  (`node_modules .next dist build .venv __pycache__ ...`) so a running dev
  server is never disturbed, then reinstall deps in the copy.

The allowlist ignores `fronts/` and `.gitignore` names it explicitly. The
spoke's `path:` records where the repo actually lives (`fronts/<front>/<repo>`,
or the external path). A worktree for work on a front's repo stays inside the
front's folder as well: beside the repo (`fronts/<front>/<repo>-<slug>`), or
inside the repo where the CLI's worktree tool puts it (`.claude/worktrees/`),
never at the top of `fronts/`, where it reads as a front of its own. A
Controller's git runs only inside its console's directory, which for a
project's console, or a front's with one repo, is the repo itself, so a
Controller puts its worktrees inside the repo.
`/preflight` reports either drift with its fix (`tools/check-fronts.sh`).

## The ticket - a folder (the truth)

A ticket is a **folder**, `tasks/<ID>-<slug>/`, whose name is its identity (ID
zero-padded and sequenced per board for the native tracker, or the external key
like `ACME-101`; slug in kebab-case). The folder moves as one unit when a
single-project front promotes to multi-project, so the id and its history
survive the move. Inside it, from `kit/templates/_task.template.md`:

- `ticket.md` - the record:
  - Frontmatter: `id, title, state, size (S|M|L), created, updated, branch, pr, parent`.
  - Body: the delivery-hygiene description floor - context, acceptance
    criteria, the **Definition of Done checklist** (the integration-truth floor,
    below), evidence log for the literal verification output, out-of-scope. No
    placeholders.
- `plan.md` - the plan (`kit/templates/_plan.template.md`): face, evidence,
  approaches, plan, test plan, pre-mortem, decisions taken, lesson candidates;
  it owns the acceptance criteria and the terminal assertion, which `ticket.md`
  then points at; written before the branch, read by a human before the build.
- The working subfolders - `scripts/ samples/ artifacts/ screenshots/` - the
  ticket's own working files. Full convention in the next section.

States live in `ticket.md` frontmatter: `backlog | ready | in-progress |
blocked | review | done | dropped`. Dropping is a founder call, said out loud -
a parked item is a decision; a silently rotting one is a debt.

**Ticket folders never delete.** `done` and `dropped` stay on disk as history
(cheap, greppable); they simply age off the board view, whose Done and Dropped
sections show only the 10 most recent each.

## Ticket filestorage - the working files

Real work generates working files: repro scripts, sample inputs, generated
outputs, QA screenshots. Given no home they sprawl across the workspace root -
the failure this convention exists to prevent. Every file a ticket generates is
owned by that ticket's id, inside that ticket's one folder.

**One folder per ticket.** The ticket IS the task, so there is one directory, not
two, and all of it is local. Same for every front, whatever its `trust:` and
whatever its `tracker:`:

```
_command/portfolio/<front>/[<project>/]tasks/<ID>-<slug>/
├─ ticket.md      the record + the Definition-of-Done checklist + evidence log
├─ plan.md        the plan (kit/templates/_plan.template.md), read before the build
├─ records/       one per dispatched sub-agent (kit/_record-schema.md)
├─ scripts/       repro / verify / one-off scripts
├─ samples/       inputs · fixtures · datasets used to reproduce or verify
├─ artifacts/     generated outputs · exports · dumps · logs
└─ screenshots/   QA / verification images
```

**Nothing in it is tracked.** `_command/` is gitignored in full, with no
exceptions: the record and the scripts are as local as the payloads, and those three
payload names are a convention for keeping a folder legible, not a rule the repo
enforces differently. Everything a ticket owns sits under one `<ID>-<slug>`, so the
promotion rule moves it all together.

Want history for your instance? Keep `_command/` in a private repo of your own, and
carry two rules into its `.gitignore`: the ticket-payload rule, and
`_command/machine.local.md`, which must stay local everywhere, since a second
machine inheriting the first machine's tool inventory is the defect `platform.md`
exists to prevent.

**Scripts are recorded, not versioned.** A repro script used to be tracked because
prevention infrastructure compounds. That reason does not survive living in the
instance, so the value is carried by a record instead, one per project:

```
_command/portfolio/<front>/[<project>/]scripts.md
```

One entry per script that still exists: what it does, why it was written, how to run
it, and what would surprise the next person. The why is the part git never carried
anyway. Write the entry with the script, delete it with the script, and link the
record from the front hub's Repo map. A script nobody can explain gets rebuilt from
scratch, which is the waste this replaces.

**Tracked-repo hygiene.** The payload rule in `.gitignore` applies only where a
ticket folder sits in a tracked tree, which means the worked examples under
`framework/examples/` and a private instance repo, never `_command/`. It excludes a
ticket folder's contents and re-includes only `ticket.md` and `scripts/`, so a
payload directory nobody anticipated is ignored by default rather than committed.
`tools/check-ignores.sh` (or `tools/check-ignores.ps1` on Windows) asserts that and the
instance exclusion together, which is what makes either one a guarantee instead of a
claim.

**No working file is ever written inside a project repo's own tree.** That repo's
`.gitignore` belongs to its owner, so a promise made about it is one we have no
authority to keep. Here the rule is ours, and it already holds.

**External trackers (`tracker: jira | github`).** The ticket of record stays in
the external tracker, never mirrored here (the one-tracker rule). The folder
still exists as the working-file home; `ticket.md` shrinks to a pointer plus the
DoD checklist:

    > Tracked in: JIRA ACME-101 - <url>
    (then the Definition of Done checklist)

That is not a second copy of the ticket - it is the local artifact home and the
enforcement gate, keyed by the ticket id.

**Trust drives what the TRACKED record may say** - not where files live; the
storage split above is the same for every front. Each front's `trust:` is one of
`yours | partnered | employer | stakeholder`. `yours` / `partnered` carry full
detail in the spoke (still never secrets); `employer` / `stakeholder` are
**confidential** - the spoke and `ticket.md` carry pointers and process only
(path, remote, git-memory, tracker, posture, a neutral next-action), never
payloads: no code, secrets, ticket contents, or deliverable text in tracked
`_command/` content. Name the terrain (that an IAM role or a pipeline exists and
is sensitive) without recording the payload. A confidential front's heavy files sit
in the same ignored payload subfolders as everyone else's; trust changes the prose,
not the paths.

## The Definition of Done checklist (the integration-truth floor)

Every `ticket.md` carries this checklist; a ticket does not reach `done` until
each line is satisfied with evidence, or explicitly marked not-applicable with a
reason. It is the floor from `engineering-standard.md` made per-ticket and
enforceable; an instance may bind a sharper version in
`_command/CONSTITUTION.local.md`.

**The single source is `kit/templates/_task.template.md`.** The full text of
each item lives there and nowhere else, so it cannot drift between documents.
It carries nine items:

1. Real path, end to end
2. Reachability proven
3. Whole vertical slice
4. Production-execution reality
5. Terminal artifact verified
6. Designed for scale
7. Tested at the altitude of the risk (including the red-by-name check)
8. Designed before built (UI-shaped tickets; N/A with a reason otherwise)
9. No guess worn as a finding

## Epic-sized work - the folder above a ticket

Work whose correct shape is several tickets is not filed as one large task. It
runs `/epic-flow`, which plans it and then executes each piece as a full
mission-flow child. Two things follow for the board.

**The epic is a folder beside the tickets**, in the same `tasks/` directory
(front-level when the epic crosses projects):

```
tasks/<EPIC-ID>-<slug>/
  ticket.md            the epic-level ticket (external tracker: pointer + DoD)
  00-face.md           the plan's Face: the outcome, non-goals, and the epic terminal assertion
  10-current-state.md  the plan's Evidence: what exists, as evidence
  20-architecture.md   the plan's Approaches and the decision: boundaries, contracts, and "## Declared outputs"
  30-fragments/        the plan's Plan: one brief per fragment - the state machine
  40-coverage.md       the Plan's mechanical check: GENERATED by tools/epic-coverage.sh, never hand-edited
  50-sequence.md       the plan's Test plan and Pre-mortem: lane order, walking skeleton first
  60-tree-lock.md      the founder's lock = the execution grant
```

**The fragment brief is the truth, not the child ticket.** Each brief carries
its own frontmatter state (`pending | in-progress | squashed | invalidated`),
its `depends_on`, and its `outputs` - the deliverables that fragment OWNS,
never merely files it touches. The child ticket that mission-flow creates
points AT the brief (`> Tracked in: the epic brief - <path>`) and carries only
the Definition-of-Done checklist and its evidence log, so criteria live once.

**EPIC is a size, not just a shape.** `/triage` sizes items S / M / L / EPIC;
an EPIC item is handed `/epic-flow` rather than filed as a task, because a
single task file cannot hold work whose plan needs a coverage gate. Filing it
as one L task is how a plan's remainder gets lost.

**Coverage is mechanical.** `tools/epic-coverage.sh <epic-folder>` diffs the
union of fragment `outputs:` against the architecture's declared list and exits
1 on an unclaimed remainder or an over-claim (two fragments owning one output).
A remainder gets a fragment before execution starts, never as a follow-up.

## Product-sized work - the folder above the epics

`/product-flow` keeps a product's decisions in `portfolio/<front>/product/`,
beside the front's hub, and its epics in the front's `tasks/` as ordinary
epic folders, each starting from a face the blueprint gate approved:

```
portfolio/<front>/
  _front.md            the hub
  product/
    brief.md           from _product-brief.template.md; gate dates in its header
    10-research.md     every claim sourced and dated
    11-usability-test-plan.md  from _usability-test-plan.template.md; status per the template
    20-define.md ...   one document per phase, each with a status: header
    gate-1-bet.md ...  one pack per gate, from _gate-pack.template.md
    ledger.md          spend against the --budget envelope
  tasks/<EPIC-ID>-<slug>/   the release plan's epics
```

## Plain-session plans - `plans/`

`/plan` keeps a plan written before any ticket exists in
`_command/portfolio/<front>/[<project>/]plans/<YYYY-MM-DD>-<slug>.md`, beside
the front's hub (under the project's housing directory on a multi-project
front):

```
portfolio/<front>/[<project>/]
  _front.md            the hub
  plans/
    2026-12-07-<slug>.md   from _plan.template.md, `ticket: none`
  tasks/<ID>-<slug>/       a later ticket's folder; its plan.md cites the file above
```

The skill `/plan` is the writer; a ticket's plan.md is the reader, citing the
file by path under Evidence. Where a ticket's own plan lives is an open
decision of the founder's (the next-level plan page's D2); until it lands, a
ticket's plan stays in its task folder, and `plans/` under `_command/` is the
instance's place for a plan with no ticket.

## The board file (the view)

`tasks/_board.md` is DERIVED: one table per state, actionable states first, regenerated by whichever skill changes a task's state. No generator script - a board is small, and the skills rewrite it (content over machinery). If board and files disagree, the files win and `/preflight` flags the drift.

## One tracker per project (hard rule)

The project's spoke carries a `tracker:` field: `tasks` (this board governs) or `jira` / `github` (the external tracker governs, so `_board.md` does not - see External trackers above, where the ticket FOLDER still exists as the working-file home). Never mirror - no two layers, one job. A front can mix: a Jira-governed client project beside a native-board side project.

## Cross-front changes

Work that ripples across fronts (a shared library bump landing in three
products) gets **one task per affected project**, cross-referenced
(`<front>/<project>/T-NNN`); the driving task lists the whole set in its
body. Delivery stays one `/mission-flow` per repo - the flow is
one-ticket-one-branch by design - and the driving front's `/debrief`
tracks the set to done.

## Dedup with the other layers

| Layer | Job |
|---|---|
| `tasks/` | what to do - the queue |
| `progress.md` | what happened - the log |
| `daily/today.md` | the pointer - references task ids, never copies bodies |
| `deviations.md` | drift from plan |

Cross-references use `<front>/<project>/T-NNN` (single-project fronts: `<front>/T-NNN`).

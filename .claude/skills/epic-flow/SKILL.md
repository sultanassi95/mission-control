---
name: epic-flow
description: >-
  The playbook for epic-sized work - anything whose correct shape is multiple
  tickets. Plans an epic into decoupled, SOLID-cut fragments through gated
  stages (E0 face, E1 current-state audit, E2 lo-fi architecture, E3
  fragmentation, E4 mechanical coverage diff, E5 sequencing, E6 founder tree
  lock), then executes them as child /mission-flow runs - one squashed commit
  per fragment onto one epic branch, one epic PR at the end. Use whenever the
  founder types /epic-flow with an epic description or key, when /mission-flow
  Phase 0 returns an epic-sized verdict, or when work is being planned that
  will clearly become several tickets. Sibling of mission-flow, never a
  replacement: children run the full flow, Phase 0 to 8. With --auto the
  invocation locks an existing plan and approves landing every child, so the
  run goes end to end without pausing between children.
---

# epic-flow

The altitude above `/mission-flow`: that flow's contract is one ticket -> one
branch -> one PR, and it stays untouched. epic-flow plans work that is bigger
than one ticket and executes it BY composing mission-flow - so every standard
the child flow enforces is inherited per fragment, and this skill adds only
what per-ticket machinery structurally cannot see: decomposition discipline,
cross-fragment coverage, and the cross-fragment review.

Full design + rationale: `framework/epic-flow-as-built.md` (the authority
where this text summarizes).

## Invocation

```
/epic-flow <description | epic-key> [--front <f>] [--project <p>]
           [--tracker jira|github|native] [--decide minor]
           [--spend lean|standard|deep] [--auto]
/epic-flow --execute <epic-id> [--auto]
```

Default run = PLAN: E0 through the E6 tree lock, then STOP - the founder's
lock IS the execution grant. `--execute` resumes any later session from the
folder and enters E7 below; execution in the same session proceeds directly
from the lock.

**`--auto` makes the invocation the lock and the landing grant.** With it,
the run does not stop at E6 and does not ask anything a locked plan already
answers:

- **A plan that exists is locked by the invocation.** An epic folder whose
  stage documents and briefs exist, or an epic whose child tickets already
  sit in the tracker, is the tree: E4 re-runs as the gate, `60-tree-lock.md`
  records the invocation as the lock, and E7 starts. A plan already approved
  in the conversation counts the same; restating it back is not a step.
- **A plan that does not exist yet** is drafted E0 to E5 without stage gates
  and locks itself at E6. The one thing `--auto` cannot settle is a genuine
  fork, a choice failing the five conditions in "Autonomy" below, which stops
  with the options and the evidence exactly as it would without the flag
  (`_command/learning/02`: auto waives the pauses, not the design judgment
  at epic scale).
- **How the lock and the flag reach a child is E7 step 3's overrides.**
  Either lock passes every child's plan gate; `--auto` rides along only when
  this epic was invoked with it. Under a tree locked by the founder's word
  without the flag, a child's forks follow the rubric in "Autonomy" below:
  settled only under `--decide minor`, otherwise they stop. A genuine fork
  during E0 to E5 stays the founder's, so this skill's `--auto` is stricter
  there by design.
- **A face locked by a parent run counts as E0's lock.** When `/product-flow`
  hands over an epic whose `00-face.md` its blueprint gate approved, E0 is
  not redrafted or re-asked: E1 to E5 are drafted against the code earlier
  epics wrote, and E6 locks the tree under that gate's grant.
- **Landing every child on the epic branch is approved**, and so are the
  pushes of that branch and opening the epic PR at E8. Merging the epic PR
  into the base is not in the grant: the base is often a deploy trigger, so
  that merge stays with the founder.

## The execution surface

Plan mode surfaces one session task per stage (`<EPIC> · E0 Face` ...
`<EPIC> · E8 Close`), transitioned at stage gates - the same contract as
mission-flow's per-phase list. Execution mode additionally creates a
fresh per-phase list per child, per that rule.

## The epic folder

Single-project epics live under that project's `tasks/`; cross-project epics
under a front-level `tasks/` beside the hub. Epic id = the tracker's epic key,
or the native board's next id.

**The folder layout is `framework/task-board.md`'s to define** - it owns where
work lives for every skill, and a second copy here would drift from it. Read it
there; the stages below say what each document must CONTAIN.

Every stage document is diagram-first (`framework/visualization-contract.md`)
and carries a `status: draft | locked | superseded | retired` header. An edit
to a `locked` document is a logged deviation, never a silent rewrite. E0
ensures the front's docs-viewer is up so the founder watches the plan take
shape live (mechanics: the E0 stage below).

Fragment briefs are the state machine - frontmatter per
`framework/kit/templates/_epic-fragment.template.md`: `id` (`<EPIC-ID>.<n>`),
`title` (becomes the squash-commit subject), `state`
(`pending|in-progress|squashed|invalidated`), `depends_on`, `ticket` (tracker
key, filled at E6), `outputs` (**owned deliverables, never merely touched
files** - kinds: schema | route | file | artifact | job), `size`, `squash`
(commit hash), `decide_log`.

The stage documents are the plan's sections at epic altitude
(`framework/kit/templates/_plan.template.md`); the stage headings below name
which. Each document is titled `# <EPIC-ID> E<n> - <stage> (the plan's
<section>)`, e.g. `# MC-7 E0 - Face (the plan's Face)`, and `60-tree-lock.md` is
titled as the lock, outside the shape. The plan's Decisions taken and Lesson
candidates are E8 step 6's two lists of those names. The full mapping is in
`framework/epic-flow-as-built.md`, The plan shape.

## The stages

### E0 - Face (produces: the plan's Face, in `00-face.md`) (inline; gate: founder locks the face)

`00-face.md`, the plan's Face at epic altitude: the outcome, explicit non-goals, and OUTCOME-LEVEL acceptance -
evidence-typed exactly like mission-flow Phase 1's Face criteria, against the terminal
artifact a user consumes. The epic-level terminal assertion is declared here.
One page; correcting a face costs a paragraph, which is why it is the first
gate.

**E0 also brings the plan's window up.** The docs-viewer is root-pinned by
design, so the pattern is reuse-or-generate at the FRONT's portfolio dir
(`_command/portfolio/<front>/`), where the epic folder appears in the live
sidebar with its mermaid diagrams pre-rendered:

1. A viewer already serving that dir (its `docs-viewer-server.cjs` process is
   running)? Reuse it - report the URL, touch nothing.
2. The files exist but nothing is serving? Start it (`npm run docs-viewer`
   from that dir) and report the URL.
3. Nothing exists? Run `/docs-viewer` WITH that dir as the project root
   (generate, install its dev-dependencies there, start), then report the URL.

The server is LEFT RUNNING at every exit of every stage - the founder is
usually watching it, and tearing down a viewer mid-plan is the shared-stack
mistake in miniature. Port conflicts resolve by the viewer's own free-port
scan; the URL lands in `00-face.md`'s header line so a resumed session finds
the running window before starting a second one.

### E1 - Current-state audit (produces: the plan's Evidence, in `10-current-state.md`) (dispatched, read-only; no gate)

`10-current-state.md`, the plan's Evidence at epic altitude: what exists, as evidence - the code and infra actually
touched (default agent: a read-only explorer), real telemetry, one resolved
data-path identifier, the blast radius from `_map.md`, and the
ALREADY-DELIVERED SCAN at epic scale (`git log origin/<base> --grep` per
surface: on a real epic, 3 of 8 planned tickets were already shipped). The
conformance reference is recorded here for every surface the epic touches -
what THIS project and this front already do (reference order: this project ->
front siblings -> declared quality profile).

For an epic with UI-shaped fragments on a front that has no DESIGN.md, E1
runs `/design-adopt --front <the epic's front>` and records the as-built
contract and its gaps here; the plan is then made against a written design,
not a remembered one.

### E2 - Lo-fi architecture (produces: the plan's Approaches and the decision, in `20-architecture.md`) (dispatched + inline judgment; gate: founder settles each fork)

`20-architecture.md`, the plan's Approaches and the decision at epic altitude (the
reuse-first gate names the approaches, each settled fork is the decision, recorded
via `/adr`; no `## Approaches` heading is added, and `## Declared outputs` below
stays the gate's input), diagram-first, boundary-level only:

- every component boundary justified against single-responsibility;
- every edge names its CONTRACT - interface, not internals - with dependency
  direction drawn and inversions explicit;
- **reuse-first as a gate:** the doc names what EXISTS and is reused versus
  built new, and every build-new names why reuse fails - the Phase-5
  named-counterpart evidence bar, moved to the moment it is cheapest;
- production-execution reality per moving part;
- the 13-layer touch-list: which SDLC layers the epic touches, each naming its
  hook (layer 9 -> compliance profile, layer 12 -> per-fragment telemetry
  criteria, ...);
- for an epic that adds views or patterns, `/design-new --comp` for each new
  pattern at boundary level: the comp and its state row, so fragments
  implement one design instead of each inventing a slice of it;
- `## Declared outputs` - the machine-readable list E4 diffs against
  (`- <kind>: <name>` per line);
- genuine forks presented to the founder one by one, each settled fork
  recorded via `/adr`.

### E3 - Fragmentation (produces: the plan's Plan, in `30-fragments/`) (inline; no gate - E4/E6 gate it)

One brief per fragment - the plan's Plan at epic altitude, one step per brief, the
brief's `state` (its own vocabulary, above) playing the step's state - cut by SOLID: one responsibility each (SRP); fragment
boundaries are interface boundaries - consumers depend on a fragment's
declared contract (ISP); prefer fragments that EXTEND existing modules over
rewriting shared cores (OCP - also what keeps merge-backs conflict-free);
shared logic gets ONE owning fragment that others `depends_on` (DRY - enforced
mechanically at E4). Briefs are LO-FI: scope, declared outputs, evidence-typed
acceptance, a telemetry criterion for any new user-critical path. Hi-fi design
is JIT inside each child's own Phase 1, never up front.

### E4 - Coverage (produces: the plan's Plan, as the Plan's mechanical check, in `40-coverage.md`) (script; GATE: exit 0 required)

Run `tools/epic-coverage.sh <epic-folder>`. It diffs the union of fragment
`outputs:` against E2's `## Declared outputs` and writes `40-coverage.md`.
**Exit 1 on any unclaimed remainder (a declared output no fragment owns) and
on any over-claim (one output owned twice - duplication scheduled in
advance).** A remainder gets a fragment BEFORE E5, never as a follow-up. The
gate re-runs whenever the tree changes, and again at E8 against SHIPPED
artifacts.

### E5 - Sequencing & risk (produces: the plan's Test plan and Pre-mortem, in `50-sequence.md`) (inline; no gate)

`50-sequence.md`, the plan's Test plan at epic altitude and its Pre-mortem: the dependency graph, lane order, and per-fragment spend
estimates from `/spend`'s observed history by size class - no history means
"no baseline" and only the runaway FACTOR (default x3), never an invented
absolute. **The walking skeleton is the first lane:** one thin slice through
every boundary proves production-execution reality before the bulk is built;
riskiest interface first thereafter. The skeleton is the Test plan's altitude
statement. The Pre-mortem is the risks the sequence answers, each written in the
plan template's shape (the incident as if it happened, the fragment or lane it
names, the change to the order), riskiest-first the usual change made; the
runaway factor stays under the spend estimate and is not the pre-mortem.

### E6 - Tree lock (inline; GATE: the founder locks the tree)

Every brief meets the Phase 1 Face floor before the founder is asked - the lock is
informed, not hopeful. File the children in the tracker (`--parent <EPIC-ID>`
per child; child type derived from the epic), set the founder or the named
owner as assignee on the epic and on every child at filing (an unassigned set
of children once sat through two full fragments of work), fill each brief's
`ticket:` field, write `60-tree-lock.md` (tree summary, tracker keys, date, the
founder's word). **The lock is the execution grant** for exactly this tree in
E5's order.

### E7 - Execute (the runner)

**The epic branch first.** The first execution step creates
`epic/<key>-<slug>` off the spoke base (or `--base`) under full Phase-3
discipline - `--no-track`, the upstream read back and proven, the dirty-tree
protocol, all run by
`bash <workspace>/tools/branch.sh epic/<key>-<slug> --base <base> --repo <repo path>`
- then pushes it with `-u`. The epic grant EXPLICITLY includes push
authority to this branch and to it alone; the deploy base is excluded as
everywhere else. Every squash below is followed by a push of the epic branch,
which is what makes the CI watch real.

**Name the branch for what its tickets share.** Decide the shape at E2 and
record it in `00-face.md` as `shape: feature` or `shape: batch`:

- **Feature** - the children compose one capability a user could name. The
  branch is named on it, `epic/<key>-<feature>` as in
  `epic/acme-120-saved-views`, and the PR title states the capability.
- **Batch** - the children are scattered across the app and sum to no one
  area. Name the branch for what produced the set and the kind of change it
  makes, never for the areas it touches: `epic/<key>-<origin>-<kind>`, where
  the origin is the review, audit, incident, retro or promotion pass the
  tickets came from and the kind is what they do (`fixes`, `polish`,
  `hardening`, `a11y`), as in `epic/acme-130-ux-review-p1s`. With no shared
  origin, the kind and the date: `epic/<key>-hardening-2026-10-10`. A list of
  areas, `misc`, or a ticket count is never a name. The batch PR's commit
  index is grouped by app area, so a reviewer still reads it by surface.

**Per child, in E5's order, serially (v1):**

1. **Re-read the folder.** Brief states and any founder amendments execute;
   a stale plan does not. A fragment newly `invalidated` triggers the
   re-plan cycle (below) before the lane continues.
2. **Fresh per-phase task list** for the child (the execution-surface rule).
3. **Transition the child's ticket to its in-progress state** in the turn
   the run starts - the tracker is the live view, and a comment on a Backlog
   ticket is not a state. Then **run the child as a full `/mission-flow`**
   with four overrides, stated in its Phase 0: `--parent <EPIC-ID>`,
   `--base <epic-branch>`, Phase 7 REPLACED - no child PR, and the lock's
   pass of the plan gate; plus `--auto` when the epic was invoked with it.
   Phase 2 uses the epic-child pointer mode
   (the child's ticket.md points at the brief; criteria and outputs live
   once, in the brief). Phase 6 runs in full - verification never amortizes
   across children - and serializes on the shared stack.
4. **Land the child:** run `bash <workspace>/tools/dod-check.sh <ticket path>`
   on the child's ticket first and land nothing on exit 1 (exit 2 means the
   ticket has no checklist or cannot be read: name that, the run decides), then squash-merge its
   branch onto the epic branch as ONE commit - `<type>(<key>): <brief title>`,
   body a condensed Summary / Root cause / Fix with NO instance paths - then set the brief's
   `state: squashed` + `squash: <hash>`, and push the epic branch. Landing is
   the runner's own step under the lock, never a question: a child that
   passed its Phase 6 squashes, pushes, and the next child starts in the same
   turn. Asking whether to merge a child onto its own epic branch re-asks
   what the lock already granted.
5. **Watch the epic branch's CI** per the checks-green semantics: bounded,
   red-caused-by-this-squash gets the one re-entry, infra reds are
   founder-gated items, a repo with no checks configured reports exactly
   that in one line.
6. **Child Phase 8, adjusted for no-PR:** the link-back posts the squash
   hash + the epic key; the child ticket transitions to its review state and
   PARKS - children reach Done in a batch when the founder merges the epic
   PR (that batch step is named in the E8 report). Capture, lesson
   candidates, and the zero-loose-ends rule run per child unchanged.

**Stacked on an unmerged epic.** An epic run with `--base` set to another
epic's branch opens its PR against that branch. When the lower PR merges as a
squash, its commits come back under new hashes: merge main into this branch,
prove the merged tree equals this branch's tree, and continue.

**Between lanes:** if the base moved, merge base INTO the epic branch -
merge, never rebase; published history stays honest - with conflicts handled
by the Phase-4 classes (trivial = resolve and note, semantic = stop the
affected lane). Stops stay per-child and pause the fragment plus its
dependents (the E5 graph); independent lanes continue.

**Invalidation and re-plan.** A fragment whose premise died - an earlier
fragment reshaped its surface, the founder re-scoped it, evidence refuted its
brief - gets `state: invalidated` with the reason in the brief. The lane
stops and a bounded re-plan cycle runs: **E3'** re-cuts the AFFECTED subtree
only (new or amended briefs), **E4'** re-runs the coverage gate (the diff
must pass again), **E6'** presents the CHANGED subtree to the founder for
re-lock - the unchanged remainder stays locked and its lanes keep running.
If the invalidated fragment had already squashed, its commits are `git
revert`ed on the epic branch by the runner - revert, never rebase: published
history stays honest - logged as a deviation and named in the next boundary's
report. Nothing is silently rewritten, and nothing invalidated is silently
kept.

### E8 - Close

Runs when every locked fragment reads `squashed` (or the founder retires the
remainder). Six steps, in order:

1. **Coverage against SHIPPED artifacts.** Re-run the coverage tool, then
   verify each claimed output EXISTS in the epic diff - mechanically for the
   kinds a script or grep can assert (a file present, a schema model defined,
   a route registered, a section landed), and as an explicit manual line in
   the close report for the kinds it cannot (job behaviour). Never implied.
2. **The cross-fragment principles pass**, joined for an epic that touched
   UI by `/design-review --mode epic` over every view it touched: two
   fragments styling one thing two ways is the design form of the drift this
   pass exists for. One review over the WHOLE epic
   diff (`git diff <base>..<epic-branch>`): DRY across fragments,
   responsibility placement, contract drift between fragments - the failure
   modes per-child review is structurally blind to, because each child's
   reviewers saw one diff. Standard verdict vocabulary, named counterparts,
   vacuous assertions non-reportable. Findings fix on the epic branch (one
   polish squash) or persist as tracker items.
3. **Outcome acceptance on the terminal artifact.** Execute `00-face.md`'s
   declared terminal assertion and paste the literal output. The epic-level
   acceptance criteria settle here the way a ticket's DoD settles at
   Phase 7 - each line evidenced or N/A with a reason.
4. **The epic PR.** `<base> <- epic/<key>-<slug>`, body in the kit's PR
   template shape (`framework/kit/ci/PULL_REQUEST_TEMPLATE.md`, as Phase 7
   drafts it) with the commit-by-ticket index table (one commit = one
   reviewed ticket - the review index) as a block under Fix, the test plan
   from each child's Phase 6 plus this close's proofs, and the blast radius. Where the front declares a compliance profile, the
   epic PR is the evidence surface and the per-child review records back it.
   Watch to checks-green per the standard semantics. Merging stays with the
   founder - and the founder's merge is the trigger for the CHILD BATCH
   TRANSITION: every parked child moves to Done, a step the close report
   names explicitly as pending.
5. **`/as-built`.** The epic shipped: promote the plan into the living
   as-built record and retire the planning documents (status headers ->
   `superseded`); the folder keeps the audit trail, the as-built doc keeps
   the rationale that still matters.
6. **The tally and the report.** Spend per child from the records; decisions
   taken (deviations, stops, the minor-decision log and each child's
   plan.md Decisions taken, /adr proposals); lesson
   candidates appended durably per child; zero untracked loose ends - the
   epic ends owning nothing unnamed.

## Autonomy

The E6 lock grants autonomous execution of the locked tree, in order, no
re-asking between children - and nothing outside the tree, ever. Stops stay
per-child and pause the fragment + its dependents; independent lanes continue.
Under `--decide minor` the orchestrator may settle decisions that pass ALL
five rubric conditions - reversible within the epic branch AND no
schema/data-model choice AND no cross-fragment contract change AND no
product-visible behaviour fork AND no new dependency (dev included; an
authored migration is a schema choice, unless it implements a data model a
parent gate already approved, which is settled by the request - a departure
from that model is still a fork; config only if reversible, not
product-visible, and touching no secret/infra surface). Each minor decision is
plumbed three ways, mechanically, in shapes mission-flow owns ("When the flow
stops"), so the line and the entry read the same at both altitudes:

- **The real-time line**, one line in the orchestrator's output as the
  decision is taken, so the founder watching the run sees it land, in
  mission-flow's shape with the minor suffix:
  `DECIDE · <key> · <the choice> · over <the alternative> · minor, passes all five`.
- **The record.** The epic's own decisions (E2 to E6, and the runner's)
  keep the `decide_log` entry, appended to the fragment's brief frontmatter:
  `{at: <ISO time>, chose: <the choice>, over: <the alternative>, why-minor:
  <which conditions were closest>, evidence: <record or file:line>}`. A
  child's decisions, minor or `--auto`-settled, live in that child's plan.md
  Decisions taken, in mission-flow's fields.
- **The E8 enumeration**: the close report lists every entry from every
  brief and every child's plan.md, and each becomes a one-line `/adr`
  proposal - filed only on the founder's yes, never self-approved.

This rubric IS the definition of a trivial fork for every child under the
run - one vocabulary, not two. Anything failing it stops, except under an
`--auto` epic, whose children get mission-flow's `--auto` through E7 step 3;
E8 enumerates their settled forks beside the `decide_log` entries.

**What stops a locked run, and what does not.** The run stops only on
mission-flow's own triggers ("When the flow stops": critical misalignment, a
blocking impediment), a fork failing the rubric above (under `--auto`, a
child's critical misalignments and forks resolve as mission-flow's `--auto`
column says; the blocking table and a genuine fork during E0 to E5 still
stop), the E4 gate failing after a re-plan, a semantic conflict between
lanes, a red CI the one re-entry did not clear, and any action outside the
grant: the base merge, a production write, a deploy. Nothing else is a stop,
and in particular none of these:

- a child finishing or landing - the next child starts in the same turn;
- a summary of what was just done, or a reflection on it;
- the plan restated back after it was locked or approved;
- a question the lock or the folder already answers, including whether to
  continue and whether to merge a child onto the epic branch.

Between children the run's output is one line per landed child,
`LANDED <key> · <hash> · next <key>`, plus a DECIDE line where one applies.
The child's report lives in its record and its evidence log, not in the
conversation; the whole run is read once, in the E8 report. A turn that ends
on a plan or a summary while locked work remains has stopped for no reason,
and that work is done in the same turn instead.

**Retiring an epic** is the founder's call at any boundary: children closed
with the reason, the branch left in place, the folder's status `retired`. An
abandoned epic that looks active is worse than a retired one.

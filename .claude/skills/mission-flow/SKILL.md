---
name: mission-flow
description: >-
  The standard playbook for turning a bug, task, or enhancement into a
  checks-green PR on any front. Runs the fixed sequence, Phase 0 to 8: classify,
  investigate and plan (systematic debugging OR brainstorming), ticket, branch,
  phase-commits, code review with fixes, local verification gauntlet, PR,
  link back and capture what the ticket taught about the front. Works with
  Jira, GitHub Issues, or no tracker at all. Runs
  autonomously end to end within the invocation's scope, stopping only at
  the plan gate, on critical misalignment or on a blocking impediment. Use
  whenever the founder types /mission-flow - with or without flags - and
  gives a description of a defect / task / enhancement plus a tracker
  reference (or says trackerless).
---

# Mission Flow

The standing playbook for turning a bug / task / enhancement into a
checks-green PR on any front. Sequence executed in fixed order - never
skip a phase, never reorder, never invent new phases.

## Inputs

- **Description of the work.** What to fix, build, or improve. Required.
- **Tracker reference.** One of:
  - **Jira:** an existing ticket key OR a parent to file a new child under.
  - **GitHub Issues:** an existing issue number OR the tracking issue /
    milestone to file under.
  - **Trackerless:** say so; the flow files the task on the project's
    own board (`_command/portfolio/<front>/[<project>/]tasks/` - see
    `framework/task-board.md`) instead.
- **`--parent <key>` (optional).** Files the ticket directly under the named
  epic or parent task. Marginally-small bugs and tasks that belong to a larger
  effort take this route rather than getting an orphan ticket; the Jira path
  derives the child TYPE from this parent exactly as it would from a given one.
- **`--base <branch>` (optional).** Branches the ticket off the named base
  instead of the spoke's recorded one - the stacked/epic case (children off an
  epic integration branch). The same `--no-track` + upstream-proof discipline
  applies to whatever base is chosen.
- **`--confirm` (optional flag).** Restores two approval gates for this
  invocation: before creating the ticket, and before creating the PR. Off
  by default. Reach for it when the task is genuinely underspecified and
  you want to see the draft before it lands, not as routine practice.
- **`--auto` (optional flag; alias: `--full-auto`).** Fully autonomous
  unless blocked. Every genuine fork is settled by the orchestrator and
  logged: written into the plan's Decisions taken with the alternative and
  the reason, and surfaced the three other ways "When the flow stops" lists.
  The plan gate passes at every size with the choice stated, and the run
  stops only on the blocking-impediment table. `--auto` changes the
  critical-misalignment table's last column and never the blocking table.
  `--confirm` keeps its two gates and may be combined with it. An epic
  child runs as `--auto` when its epic was invoked with `--auto`; under a
  lock given without it, the child's forks follow epic-flow's rubric, and
  the lock still passes the plan gate.
- **`--inline` (optional flag).** Runs every phase in one context, the way this
  flow worked before it delegated. Reach for it to compare cost on the same
  ticket, or when a ticket is too small for a dispatch to pay for itself. It
  changes WHO does the work and nothing else: the stop triggers, the Phase-5
  acceptance-criteria check and every evidence requirement are identical either
  way.
- **`--spend <lean|standard|deep>` (optional).** lean = the CORRECTNESS
  batch caps at one reviewer and prose is tightest - the principles and
  conformance passes may run inline by the orchestrator instead of as
  dispatches, and RISK-TRIGGERED lenses (security, declared compliance
  control families, and the design lens on a new view or component) are
  never waived by a spend dial: a dial that can turn off a security check is
  not a spend dial. standard (default) = the Phase-5
  sizing table as-is; deep = the full multi-angle review sweep. **`--deep-review` remains as
  an alias for `--spend deep`.** `--thinking` (default high - Phase 1 is
  root-cause work) and `--verbosity` per the universal grammar (the stop
  triggers and evidence pastes are discipline at every tier).
- **`with Override: <clauses>` suffix (freeform).** Per-invocation
  overrides the founder types after the flags. Interpret each override as
  a scalpel, not a blanket (see
  `framework/learning-seed/10-scope-is-a-scalpel.md`): it names the
  specific thing to skip or change; everything not named stays. Note in
  the Phase-8 report which clauses were honoured.

## When the flow stops

This flow is a CTO-grade orchestrator. While the task is clear it runs from
Phase 0 to Phase 8 without asking permission: it does not present drafts for
sign-off, and it does not check in at phase boundaries. Autonomy is the
default, not a flag. A ticket draft the flow is confident in gets created; a
PR body the flow is confident in gets opened.

It stops for two reasons, and once more at the plan gate on M and L work
without `--auto`, outside an epic. No flag waives the blocking impediments;
the critical misalignments resolve under `--auto` as their last column says.

**Critical misalignment** - what is about to ship diverges from what was
asked. STOP, name which of the four it contradicts, present the choice, and
wait. Under `--auto` the run does not stop here: each row resolves as its
last column says. The triggers are exhaustive:

| Trigger | What it contradicts | Under `--auto` |
|---|---|---|
| Evidence shows the requested mechanism is unsafe or will not achieve the goal | the prompt | the evidence-backed alternative that achieves the goal ships, logged; with no alternative that achieves the goal, it is a blocking impediment, reported |
| A genuine design fork the request does not settle: a data-model or schema choice, a cross-cutting behaviour matrix (Phase 1) | the plan | the orchestrator settles it, logged with the alternative and the reason |
| The ticket's acceptance criteria cannot be satisfied as written | the given ticket | the plan's Face criterion is amended as a logged deviation, the verdict re-runs against the amended criterion, and the PR body and the ticket name the original criterion word for word with the follow-up item's id |
| Scope found mid-flow materially exceeds what was described | the idea for the ticket | the described scope ships when it stands as a whole vertical slice without the excess, logged, the excess filed; when it cannot, this is a blocking impediment, reported |
| The base branch already contains the work (Phase 1's delivered-probe hit) | the idea for the ticket | the run ends with the delivering commits named: an end, not a wait |

Each resolution that ships under `--auto` is logged four ways, because a
choice that lives only in a file nobody opens is a choice nobody reviewed:
in the plan's Decisions taken; as one line in the run's output when it is
taken; in the PR body's Root cause or Approach section (on a repository's
own template, its nearest section; an epic child has no PR of its own: the
epic's close lists it); and in the Phase 8 report, as a one-line `/adr`
proposal. This skill owns both shapes, and epic-flow uses them. A Decisions
taken entry carries the choice, the alternative, the reason and the
evidence pointer. The line is
`DECIDE · <key> · <the choice> · over <the alternative>`, and a decision
settled under epic-flow's `--decide minor` rubric appends
` · minor, passes all five`.

**A blocking impediment** - the flow cannot proceed at all. STOP and report.
These report an obstacle rather than asking to proceed, so no flag waives
them, `--auto` included. The founder may unblock or waive one after it is
reported, which is their call on a reported obstacle, never a gate the flow
opens on its own:

| Phase | Impediment |
|---|---|
| 0 | the description is missing, or the tracker situation is unclear |
| 2 | Jira path with no parent and no existing ticket |
| 3 | the working tree is dirty (the stop-with-inventory), or the ticket branch cannot be cleanly created |
| 6 | the local stack genuinely cannot be brought up |
| any | a phase's gate fails |
| any | an irreversible or outward-facing action is required that this invocation does not cover: a merge, a production write, a deploy, a message to a third party |

A missing or over-cap record and a failed dispatch are instances of "a
phase's gate fails" - covered, not additions. Anything not on these two lists
or at the plan gate below is not a reason to stop. A phase boundary is
not a check-in, a draft is not a submission, and a decision the request
already settled is not re-opened. `--confirm` adds back the two ticket and PR
gates for one invocation without changing either list.

**The plan gate** - after Phase 1 and before Phase 2, by the size on the
plan's face:

| Run | At the plan gate |
|---|---|
| M or L, without `--auto`, outside an epic | the plan is presented in one message (the approaches with what each trades off, the recommendation, the pre-mortem's one line) and the run waits for the founder's word |
| S | passes, the choice stated in one line |
| any size under `--auto` | passes, the choice stated in one line |
| an epic child | passes at every size: the pass is one of the overrides its epic's E7 hands it (`.claude/skills/epic-flow/SKILL.md`) |

Passing `--auto` is the founder's delegation, for this invocation only, of
the plan's approval and of each fork the misalignment table resolves; the
four-way log is the founder's review of that delegation, and every `/adr`
stays founder-approved. The founder's word approves an M or L plan run
without `--auto`; the invocation itself approves an S plan; an epic child's
plan is approved by its epic's lock. Approval sets the plan's
`status: approved`. A plan the founder sends back is revised and presented
again, once per revision, until approved. While an M or L plan waits for the
word, the gate message names the plan's scratchpad path, and a resumed
session reads it from there before anything else; Phase 2 moves it as usual
once approved.

## The execution surface - one session task per phase

The founder watches an autonomous run through the session task list, so the
list is part of the flow's contract, not a nicety. Upon a FLOW-ENTERING
verdict (bug / task / enhancement) - immediately after the Phase-0
announcement, with P0's task created already completed - create one session
task per phase, `<key> · P0 Classify` through `<key> · P8 Capture`, with the
harness task tools. Exit verdicts (decision, info, epic) create no list:
classification itself runs list-free, so an exit strands nothing. Set a phase's task
`in_progress` on entry and `completed` when its gate passes; a failed gate
leaves the task in progress, which is the honest picture. Starting a NEW
ticket completes or clears the previous ticket's phase tasks and creates a
fresh set - one ticket, one list, always current. An epic run creates a fresh
list per child ticket. A flow with no visible phase progress is a black box,
and an autonomous black box is the thing this system exists to prevent.

## How this flow runs - orchestration, not execution

The orchestrator holds the plan and the integrated picture. It delegates the
phases that read and write in bulk, and keeps the ones where delegating would
break a rule. `framework/CONSTITUTION.md` section 5 is the model; this table is
where this flow complies with it instead of describing it.

| Phase | Disposition | Routing (`roles.md`) | Why |
|---|---|---|---|
| 0 classify | inline | - | one decision, reads the description and the surfaces it names |
| 1 investigate | **hybrid** | mid · high (bug) / mid · medium (task) | the investigator is dispatched (the largest reading surface); the plan is written inline, the judgment only the orchestrator holds |
| 2 ticket | inline | - | drafted from the plan the orchestrator already holds |
| 3 branch | **never delegated** | - | a git write, and hard rule 8's upstream check lives here |
| 4 implement | **dispatched**, one per logical unit | mid · high; frontier for load-bearing logic | mechanical once the approach is settled |
| 5 review | **dispatched** | per Phase 5's own sizing ladder | already the pattern; that ladder is the single source for reviewer count and tier |
| 6 verify | **hybrid** | mid · low for the run | an agent may run the gauntlet; the orchestrator runs the terminal assertion itself |
| 7 push + PR | **never delegated** | - | outward-facing, and the autonomy carve-out is the orchestrator's alone |
| 8 capture | inline | - | judgment about structural versus state, on a small input |

Escalate a row on evidence that the cheaper tier actually failed, never on
anxiety, and never above the `CONSTITUTION.local.md` section 2 ceilings. Under
`--spend lean` each dispatched row steps one tier down.

Each phase also states its own disposition where that phase is read, because this
document is consulted at a phase rather than start to finish. **This table is
authoritative** if the two ever disagree.

Every disposition in this document, here and at the phases, reads "unless
`--inline`". That flag collapses all of them to inline for one invocation, so a
reader who enters at a phase heading is not following an instruction the
invocation has already overridden.

**Three things are never delegated and never summarised.** Each is a place where
a relayed claim would quietly replace evidence:

- **The diff.** A DISPATCHED reviewer receives a diff file the orchestrator
  generated into the session scratchpad (`git diff <base>..HEAD > <path>`), so
  the agent cannot scope its own input. A description of a change is not the
  change, and the difference is where real defects hide. Phase 5's other path,
  the in-session code-review skill, derives its own range against the live tree:
  that is allowed and often right, but the cannot-scope-its-own-input protection
  does not apply to it. Pick knowingly rather than assuming both paths carry the
  same guarantees.
- **The terminal assertion.** Phase 6 may delegate running the gauntlet, but the
  orchestrator itself runs the one command that proves the artifact the user
  consumes, and pastes that output. Evidence-before-claims does not survive a
  relay, and `CONSTITUTION.local.md` rule 2 puts the round trip on the
  orchestrator by name. Phase 6's integration and e2e evidence may be produced by
  a dispatch, but it lands as ARTIFACTS the record points at - the literal status
  and body, the screenshot, the server log line - never as an agent's word that a
  flow passed. "The e2e suite is green" from a sub-agent is inferred-done, which
  Phase 6 already refuses.
- **The acceptance-criteria verdicts.** Phase 5's criteria check stays inline. A
  sub-agent cannot close a ticket, so it cannot be the thing that says a ticket
  is satisfied.

### The record protocol

Every dispatch returns exactly one record, written to

    <ticket-folder>/records/NN-<scope>-<agent>.md

in the format `framework/kit/_record-schema.md` specifies, filename included.
**The orchestrator reads the record; it does not read the work.** That is the
entire mechanism by which its context stays small, and skipping it turns a
dispatch into a detour that costs more than doing the work inline.

**Phase 1 dispatches before that folder exists.** The ticket folder is created
in Phase 2, and on the trackerless path the `<ID>` in its name is not even
assigned until then, so a Phase-1 record has nowhere to land. It goes to the
session scratchpad, which is where temp artifacts belong anyway, and so does
the `plan.md` Phase 1 writes beside it. Phase 2 moves both as it creates the
folder, the record into `records/` and the plan to the folder's root, and
VERIFIES both landed: a dispatched Phase-1 record or the plan absent at that
point stops the phase (an `--inline` run produces no record; its plan must
still land), because the ticket about to be drafted is built on them. Any phase
dispatched before Phase 2 follows the same route.

The rules that make a record safe to integrate from live in
`_record-schema.md`, because they bind every skill that dispatches and not just
this one: point rather than characterise, cap at 150 lines, minimum context in,
and re-decompose past about two prior records. Read them there; this flow adds
nothing to them. The same file owns the BRIEF's shape (`_command/learning/36`):
goal and constraints binding, mechanism stated as the orchestrator's belief with
the check that settles it, and `status: brief refuted` as a first-class outcome.
A record that refutes its brief with evidence is the dispatch working, not
failing: the brief and the ticket's criteria change with the code.

**Who writes the file.** An agent type with no `Write` tool cannot author its own
record, and those are the RIGHT types for Phase 1 and Phase 5 under the safety
table below. So the normal path is that the agent returns the record as its final
message and the ORCHESTRATOR persists it. That is not a workaround; it is what
keeping an investigating agent write-free costs, and it is cheap.

**A record over cap, or absent, stops the phase.** Check the line count before
integrating anything. The remedy is re-decomposition, never a bigger cap: an
over-cap record means the brief was scoped too wide, and accepting it hands the
orchestrator the second context this whole arrangement exists to avoid.
`tools/record-check.sh` fails a record past the cap and Phase 4 runs it before a
record is read, so the cap is checked mechanically; the remedy stays
re-decomposition.

**A dispatch that returns `status: failed` also stops the phase.** Read the
reason, then choose: re-dispatch with an agent type that has the missing
capability, re-decompose, or do it inline. A failed dispatch costs a full round
trip and returns no work, so it is a decision point, not a gap to route around.

The record is also the audit trail, so it carries the model and effort it ran at
and the tokens it used. That is what lets `/spend` tally a flow afterwards
instead of estimating it.

### Dispatch safety - the least-capable agent that can do the job

A prose constraint on a sub-agent is not a control: on 2026-07-24 an agent
briefed READ-ONLY ran `git stash -u` in the working tree
(`CONSTITUTION.local.md` section 2). So pick the weakest tool set that can still
do the phase, and remove the need rather than restating the ban.

| The phase needs to | Dispatch it with |
|---|---|
| read and map only | an agent type carrying no `Bash` at all |
| investigate, running commands | an agent type with no `Edit` or `Write`. `Bash` remains, so this reduces the blast radius rather than removing it |
| implement | its own git worktree on its own branch, so the main tree is not reachable |
| review | a pre-generated diff file and the paths, never a live working tree |

**The outbound gap is open, and naming it is the only honest thing to do here.**
A dispatched agent inherits the parent's git credentials, so isolating its tree
does not isolate the remote. `framework/roles.md` carries that fact and the probe
behind it; this table does not restate it, because two independently worded copies
of one constraint drift apart.

The consequence for THIS flow: an implement agent that runs `git push` is not
contained by its worktree, and pushing to a base branch that deploys is an
unreviewed release (hard rule 8). So the outbound risk is covered by the
enumerated ban below, which is prose, plus verification after the fact. That is
weaker than every other row in this table and must not be written up as though it
were not. An implement dispatch is the one place in this flow where a rule is
doing work a control should be doing.

**Every shell-capable dispatch also carries the enumerated ban**, naming the
commands rather than gesturing at care. On git: no `stash`, `checkout`, `reset`,
`restore`, `clean`, `switch`, `add`, `commit`, `push`. An implement dispatch is
the one exception, and only for `add` and `commit` inside its own worktree,
because that is the phase's job.

A Phase-6 dispatch needs its own clause, because its destructive move is not a
git command: **do not tear down the local stack.** No `docker compose down`, no
`pkill`, no killing a dev server or a database container. The founder is often
live-testing against that stack, so a teardown between phases reads as a product
outage; verification brings things up and leaves them up.

All of it is prose, and prose is not a control - it rides ALONGSIDE the
structural controls above, never instead of them
(`CONSTITUTION.local.md` section 2 requires both).

**Verify every working tree after any phase that dispatched a shell-capable
agent.** That is detection rather than prevention, and it is the last line.

**The identity header.** Sub-agents inherit neither `CONSTITUTION.md` nor the
project `CLAUDE.md`, so every dispatch leads with a header: front, repo, trust,
path, current branch, the git rule, the IO contract, one platform line from
`_command/machine.local.md`, and the repository's `REVIEW.md` where one exists
(the shape is `framework/kit/templates/_review.template.md`) or the line
`no REVIEW.md in this repository`. Compose it ONCE per invocation from the spoke and
reuse it for every dispatch in that flow - assembling it per dispatch is how a
field ends up blank. A spoke with blank required fields is not dispatch-ready:
the flow stops there rather than dispatching an agent that is acting as nobody.

**Three lines the header carries verbatim**, from the current model guidance,
kept short because the models follow them: *Before reporting progress, audit
each claim against a tool result from this session; report only work you can
point to evidence for, and say plainly what is not yet verified.* *Do not add
features, refactor or introduce abstractions beyond what the task requires; a
bug fix needs no surrounding cleanup, and the simplest thing that works is the
target.* *You are operating autonomously: for reversible actions inside the
brief, proceed without asking; before ending your turn, check that your last
paragraph is not a plan or a promise, and do that work now.* The first is
hard rule 1 in the agent's own voice, the second keeps a higher-effort agent
from tidying what it was not asked to touch, the third is what makes a
dispatched agent finish instead of handing back a question.

### Keep an agent alive instead of re-briefing one

Spawn-and-block was a guardrail for models that lost the thread; the current
generation sustains long-lived sub-agents and does better when the
orchestrator keeps working while they run. Four consequences for this flow,
none of which loosens the dispatch-safety table above:

- **Dispatch in the background by default** for anything independent of the
  orchestrator's next step - the investigator, each reviewer - and integrate
  from the record when it lands rather than waiting on the slowest agent.
- **Continue an agent by message** for a follow-up inside its own scope: a
  reviewer asked what would settle its conditional finding, an investigator
  asked to extend a probe one layer down. The agent keeps its context, which a
  fresh dispatch would pay to rebuild, and its tools stay what the table gave it.
- **One agent across investigate and implement is allowed only when it was
  dispatched on the implement row from the start**, in its own worktree, so
  the table still holds; an investigate-row agent cannot grow `Edit` mid-life
  and is not continued into Phase 4.
- **A forked agent inherits the orchestrator's context** and is the right
  shape when the brief would otherwise restate most of the conversation; its
  tool access is still the table's, and the identity header still leads.

Where the harness lets a custom agent compact its own window earlier, set it
on the long-lived ones so a continued agent does not silently lose its early
context.

### Sizing, and the tally at the end

State the sizing before the first dispatch of a phase, in the orchestrator's own
output: `N agents x model x effort`, within the `CONSTITUTION.local.md` section 2
ceilings and the `framework/roles.md` presets. Not in the record - the record is
authored by the agent and does not exist yet. Inside this flow the fan-out is
already authorised, so this is a statement rather than a request.

**The orchestrator tallies the tokens, because it is the only one that can see
them.** A dispatched agent cannot observe its own consumption; the harness
reports usage back to the parent when it reports at all. So the orchestrator
notes what came back per dispatch and closes Phase 8 with the tally. Where the
harness surfaces nothing, the tally says so and stops there: never invent a
number (`/spend` step 1, `CONSTITUTION.local.md` rule 6). The record carries the
model and effort it ran at, which it does know.

Delegation is meant to cut what the orchestrator spends reprocessing a long
context on every turn; whether it cuts the TOTAL across all agents is an
empirical question, and a flow that cannot say what it spent cannot answer it.
Compare against an `--inline` run on a comparable ticket, never against an
estimate.

## Phase 0 - Classify the work

> **Skills in play (examples; the Phase 0 enumeration is the roster for this run):**
> routes to `superpowers:systematic-debugging` (bug) or
> `superpowers:brainstorming` (task/enhancement); epic-sized exits to
> `/epic-flow`; `/triage` upstream shares this vocabulary. The UI-shaped call
> below decides whether Phases 1 and 5 bring in `/design-adopt`,
> `/design-new --comp` and `/design-review --mode diff`.

**Enumerate first.** Before classifying, list what is installed that bears on
the surface the ticket touches: the skills (project and plugin skills, as the
session lists them) and the connected servers (the session's server list), and
what was looked for and not found. Name only what bears on
the surface, never the whole list. A skill or server the flow remembers but
the session does not list is absent, and an absent one is said, never assumed.
The announcement carries the result in the one-line shape
`consulted: <skills, servers>; absent: <what was looked for and not found|none>`;
the absent half is always written, `none` when nothing looked for was missing.

Classify with the same five-kind vocabulary `/triage` uses at intake - one
classification language from inbox to PR. Pick one:

- **Bug** (a defect / regression against shipped behaviour): invoke a
  systematic-debugging discipline for Phase 1 (the superpowers plugin
  ships one as `superpowers:systematic-debugging`).
- **Task / Enhancement** (new work, feature, cleanup, migration): invoke a
  brainstorming discipline for Phase 1 (`superpowers:brainstorming`).
- **Decision-for-founder** (a product or scope decision wearing a task's
  clothes): EXIT the flow - present the decision with its options and
  evidence, and build nothing until it is made. A decision never silently
  becomes a task.
- **Info-only** (nothing to build - a fact, a status, a pointer): EXIT the
  flow - route the fact to the layer that owns it (progress log, hub, spoke;
  `framework/continuity-stack.md`) and say where it went.
- **Epic-sized** (the correct shape is several tickets): EXIT to `/epic-flow`,
  whose E0 takes this description as its input. This verdict belongs to
  Phase 0 only - scope that GROWS to epic size mid-flow is still the "scope
  exceeds the description" stop, never a mid-run escape hatch.

The three exits are verdicts, not failures: naming why an item is not
flow-shaped is this phase doing its job.

Announce the classification WITH its one-line rationale - "defect against
shipped behaviour: <what shipped, what broke>" · "new work: <what does not
exist yet>" · "decision-for-founder: <the decision, the options>" ·
"info-only: <the fact, the layer that owns it>" · "epic-sized: <why one
ticket cannot hold it>" - before anything else happens, so a misroute is
contestable before a single token is spent past it. If genuinely ambiguous,
ask.

**UI-shaped, one line, every class.** Beside the class, state whether the
work is UI-shaped: it changes something a user sees - a view, a component, a
state, copy, layout. A backend, infra or data ticket is not, and pays for
none of the design steps. A UI-shaped ticket triggers the design skills in
Phases 1 and 5, and they act only on the front and project this invocation
names: a design skill never reads another front's repo as a reference, a
pilot or a test bed.

**Size, risk class and altitude, every class that stays in the flow.** They
become the plan's frontmatter. **Size** is S, M or L, judged from the
description and the surface it touches: S fits one sitting and one unit, M is
several units or one shared surface, L crosses a boundary another team or
repository owns and is usually the epic-sized exit. **Risk class** is any of
auth, external-input, data-path, deploy-path, or none, from the surfaces the
description names. **Altitude** is unit, integration or e2e, with one line of
why. The whole announcement is one line, so a misroute is contestable:
"<class>: <rationale> · UI-shaped: <yes|no> · size: <S|M|L> · risk:
<classes|none> · altitude: <unit|integration|e2e> - <why> · consulted:
<skills, servers>; absent: <what was looked for and not found|none>".

**Reclassification.** Phase-1 evidence that flips the class (a "task" that is
really a defect; a "bug" that is really an undecided product behaviour)
re-enters this phase: announce the new classification with its rationale and
continue on the SAME ticket - one issue = one ticket, however many
classifications it takes (`_command/learning/04`). The Phase-1 discipline
switches with it; work already done remains evidence. Phase-1 evidence that
moves size, risk class or altitude re-announces it the same way.

## Phase 1 - Investigate (produces: plan.md)

> **Skills in play (examples; the Phase 0 enumeration is the roster for this run):**
> `superpowers:systematic-debugging` (bug path) ·
> `superpowers:brainstorming` (task path) · `feature-dev:code-explorer` for
> task-path reading (the bug path dispatches the Bash-carrying investigate
> row) · `/map-front`'s `_map.md` read for blast radius · for UI-shaped
> work, `/design-adopt` (no DESIGN.md yet) and `/design-new --comp` (a new
> view or pattern) · `framework/kit/templates/_plan.template.md`, the shape
> the phase's deliverable takes.

**Step zero, both paths: read the front before deciding anything
(`_command/learning/26`).** Open the front's hub, the repo's spoke and the
repo's own `AGENTS.md` or `CLAUDE.md` now, inline, and carry what they bind
into the approach: the base branch, the house PR and branch shape, the build
quirks, the gotchas. The harness surfaces the repo's agent file only once a
file inside it is touched, which is after the approach is formed: a PR once
shipped in the generic section shape because the house shape arrived late,
and one session paid three documented costs in full with the notes sitting at
known lines of the spoke. Read the spoke again before Phase 6, where the
environment traps bite. A documented cost paid a second time is a guess worn
as a finding; when it happens, date the existing note instead of adding one.

**First move, both paths: is this already delivered? (the ORCHESTRATOR runs
this inline, before any dispatch - one command that can end the flow should
not cost a dispatch.)** Before investigating, search the base branch's
history for the ticket key and the feature's terms -
`git log origin/<base> --grep=<key|terms>` - plus one targeted look at the
surface itself. On two real epics, 3 of 8 tickets were already delivered
before work started, caught only by exactly this probe. One command, and it
kills a whole flow's spend. A hit is a stop-with-evidence: present the
delivering commit(s); the founder decides whether anything remains (under
`--auto`, the run ends there with the commits named).

**Dispatched.** One investigator, whose record answers the Evidence checklist
below and so feeds the plan's Evidence section - typed by what the path
needs, per the dispatch-safety table: the BUG path's duties run commands
(telemetry pulls, repro, data-path probes), so its default is the investigate
row - `Bash`, no `Edit`/`Write`; the TASK path's reading-and-mapping default
is a read-only explorer (`feature-dev:code-explorer` where available),
escalated to the investigate row only when its probes genuinely need a shell.
A read-only agent cannot run the phase's commands, so it is never the bug
path's default. Split into two investigators only when a ticket has genuinely
independent sub-questions. The investigator's record is checked with
`bash <workspace>/tools/record-check.sh <record path> --kind research`
(`<workspace>` is this repository's root, where `tools/` lives) before it is
read, the way Phase 4 checks an implementer's.

- **For bugs (via systematic debugging):** reproduce, gather evidence at
  every component boundary, trace to the root cause, paste literal proof.
  **NO fixes yet - the Iron Law.**
- **For tasks/enhancements (via a brainstorming discipline, dispatched):**
  the flow is autonomous, so there is nobody to "align with" mid-run and the
  text does not pretend otherwise. The investigator returns the candidate
  approaches it sees (what's in scope, what's not) and the open forks; the
  orchestrator weighs them and decides. A genuine fork - a data-model or
  schema choice, an unsafe or unsettled mechanism, product-visible behaviour
  the request does not settle - routes to the misalignment stop. A trivial
  fork is settled by the orchestrator, with the choice and its rationale
  written into the plan's Decisions taken.

### Evidence - the checklist the investigator answers

The record answers each item, or says in one line why it does not apply.

- **Real telemetry first (deployed fronts).** Confirm read access (an
  interactive login is the founder's to run), then pull the ACTUAL prod error,
  frequency and latency from logs, error tracker or metrics before theorizing
  from source; payloads stay in the session scratch. Lived: a status-guard
  theory died to `raw-body: request aborted` 500s.
- **Data paths get the two probes (`_command/learning/06`, `/08`).** Resolve
  ONE real identifier end to end, from the code to the manifest, config or
  query naming the inputs (a benchmark was once built on files the app never
  reads); run any bulk retrieval or mutation on ONE item first and inspect it.
- **The requested mechanism, against ground truth (`_command/learning/02`).** A
  fix directive is a hypothesis: honor the GOAL, check the mechanism against
  real capacity, config and schema. Lived: "raise concurrency 8 -> 32" was
  unsafe and ineffective.
- **The existing pattern per touched surface (source first, all 13 layers).**
  Reference order: (1) this project's patterns, with its `REVIEW.md` as their
  written form where one exists; (2) sibling projects on the front; (3) the
  front's declared quality profile as override and tie-break. Deviating is a
  decision the plan states.
- **Cross-cutting behaviour.** A fix that grows into a MATRIX (status x role, a
  permission surface): audit the current behaviour from the gating code and,
  where its dispatch row allows, the running UI, present current-versus-target,
  and stop for the per-cell sign-off: the misalignment stop, not a new one.
  Lived: "closed cases are read-only" grew into a controls-leak pass.
- **Production-execution reality.** Reachability (a VPC-private datastore
  changes by a migration on the deploy path), where it runs (scheduler, worker,
  deploy path), what exists (secrets, roles, network, hooks; read `infra/` and
  the spoke). Lived: a prod backfill shipped as an unrunnable laptop script.
- **Blast radius (mapped fronts).** A surface on an INBOUND edge of the front's
  `_map.md` is a breaking-risk change: name the dependents, and each gets its
  own task per `framework/task-board.md`, or the founder accepts the risk in
  writing.
- **UI-shaped: designed before built (`framework/design-standard.md`).** Does
  the front have a DESIGN.md? Which views does the ticket touch? Which of the
  six-state matrix states (empty, loading, error, long content, direction,
  narrow) apply to each? The comps come from the orchestrator (the plan,
  below), never from the Phase 4 implementer.

The orchestrator copies the answers into the plan's Evidence section: what
exists, the delivered probe's result, the data path resolved once, the existing
pattern per surface, and on the bug path, the root cause with its literal
proof, the repro, expected and actual. Answers that bind the work itself (how
it runs in prod, a task per dependent, the views to comp) become Plan steps.

### The plan - written inline by the orchestrator

The orchestrator writes `plan.md` from
`framework/kit/templates/_plan.template.md` into the session scratchpad,
beside the Phase-1 record; Phase 2 moves both (the record protocol above). It
is never dispatched: the approaches and the decision between them are
judgment that only the orchestrator holds across the ticket and the front.
The shape is the template's; these are the judgment rules it does not carry.

- **Face:** size, risk class and altitude from Phase 0 go in the frontmatter.
  An epic child's Face points at its fragment brief for the criteria and
  outputs instead of restating them.
  - **Verifiable criteria** - each acceptance criterion names its evidence
    type, one of the types the template lists, as it is written. Phase 5's
    per-criterion verdicts are mechanical only when the criterion said up front
    what satisfies it; "works correctly" can never earn a `met`.
  - **The terminal assertion** - one line naming the command that proves the
    artifact the user consumes. Declared here, executed at Phase 6, which owns
    the swap rule.
  - **Parent output claims** - when the parent declares an output list (an epic
    implementing a plan phase), name which outputs THIS ticket claims: a phase
    split across tickets silently drops what no ticket claimed
    (`_command/learning/17`).
  - **Telemetry for new critical paths** - a new user-critical path names its
    log line, metric or alarm as a criterion, in the project's own idiom: nine
    production alarms once shipped that had never notified anyone
    (`_command/learning/16`).
- **Approaches** each say what they trade off and end `Recommended: <n>`;
  **Plan** steps carry an owner and a state.
- **Test plan:** the planted bug is the one assertion that will be broken on
  purpose to prove its red, which Phase 4 then does.
- **Pre-mortem:** one paragraph written as if the work already failed, then the
  line in the plan it names and the change made.
- **Decisions taken** and **Lesson candidates** start as "none" and fill
  through the run: Decisions taken as forks settle (each trivial fork with the
  alternative and the reason; a genuine fork still routes to the misalignment
  stop), Lesson candidates at Phase 8.
- **UI-shaped:** the ORCHESTRATOR dispatches
  `/design-adopt --front <this front>` where there is no DESIGN.md and
  `/design-new --comp <view>` per touched view, at the design-direction row of
  `framework/roles.md`, before plan.md is final, and records their Plan steps
  as `done`. A design fork the DESIGN.md does not settle routes to the
  misalignment stop.

Deliverable: plan.md, every section filled or saying in one line why it does not apply.

**Then the plan gate.** Before Phase 2 the plan passes the plan gate in
"When the flow stops", which is where its `status:` moves from `draft` to
`approved` (the values `framework/kit/templates/_plan.template.md` lists).

## Phase 2 - Ticket (produces: a tracked unit of work, In Progress)

> **Skills in play (by design; the Phase 0 enumeration adds nothing here):**
> none - the template, the tracker API, and the
> leak-guard hook are the floor. Bolting a skill on here for its own sake is
> the two-controls-one-job anti-pattern.

### First: is the issue already tracked? (every path)

Search the tracker for an existing ticket owning this ISSUE before creating
anything - JQL / `gh issue list --search` on the failing surface's terms, plus
the project's own board. A hit means EXTEND that ticket and its open PR: a
change of approach is a continuation of the same unit of work, never a new
ticket (`_command/learning/04` - a ticket filed as attempt #2 at an
already-tracked issue was rejected in plain words). New tickets are for new,
distinct work.

### Second: can the tracker be written? (every external-tracker path)

Verify write access before creating anything. A tracker that cannot be written
(the MCP unauthenticated, the transition refused) is a Phase-2 stop to raise
and settle, never a draft-for-paste deferral at the end: re-run the
authentication, re-surface the ask, and proceed only once a write has landed.
A run that limps through on local-only tracking leaves the ticket unassigned
and in Backlog while work lands, which is exactly what the founder catches at
the end. A stored service token is not the fallback; a token issued to a
colleague misattributes every write.

### Jira path

Determine child issue type by reading the parent - do NOT assume:
`getJiraIssue(parent)` for `issuetype.name` + `hierarchyLevel`.

| Given parent | Child issue type |
| --- | --- |
| **Epic** (hierarchyLevel 1) | **Task** (default) or **Bug** / **Story** if the work-kind clearly fits |
| **Task / Story / Bug** (hierarchyLevel 0) | **Subtask** (hierarchyLevel -1) |
| **Subtask** (hierarchyLevel -1) | Not allowed - re-parent to the subtask's parent |
| **No parent + no existing ticket** | STOP; ask which epic/task/story/bug |

Issue-type heuristic when creating under an Epic: **Bug** = a defect,
evidence-driven; **Task** = a scoped engineering chunk; **Story** = a
user-facing capability from the user's perspective.

Once created: transition to In Progress (read
`getTransitionsForJiraIssue` to discover the transition id - never assume
one), and assign to the founder or the named owner in the same turn, before
any work starts; a ticket left unassigned at filing is the recurring tell. The
tracker is the founder's live view, so every later state change - work starts,
a commit lands, a PR opens - is transitioned in the turn it happens, never
batched into a comment on a ticket still sitting in Backlog.

### GitHub Issues path

`gh issue create --title "<specific imperative title>" --body "<the full
description>"` with the same title + description floor as Jira; link the
parent tracking issue or milestone in the body; add the founder as
assignee. Move to the In Progress column if a project board exists.

### Trackerless path (the native board)

The task id is `T-NNN` at that board's next number, and it is the `<key>`
for branches, commits, and the PR. State `ready` (this flow is about to
work it), the full description as the body per the floor below. Regenerate
`_board.md`. The ticket folder itself is created by the step in "All
paths" below, which applies here too.

### All paths

**Create the local ticket folder. Every path, every tracker.** From
`framework/kit/templates/_task.template.md`, create

```
_command/portfolio/<front>/[<project>/]tasks/<ID>-<slug>/ticket.md
```

where `<ID>` is the tracker key (`ACME-113`, `#214`) or the native task id
(`T-NNN`). See `framework/task-board.md` for the folder layout.

**Move the plan in.** `plan.md` moves from the scratchpad into the folder,
beside `ticket.md`, verified per the record protocol, and Phase 2 fills its
`ticket:` frontmatter as it moves it: on the trackerless and new-Jira paths the
key does not exist before this phase. When the folder already holds a `plan.md`
(the already-tracked, EXTEND path), the old one is kept beside it as
`plan-superseded-<YYYY-MM-DD>.md` with `status: superseded`, and its Decisions
taken are carried into the new plan, never overwritten. `ticket.md` carries
`> Plan: ./plan.md` directly under its tracker pointer, or as its first line
where there is none, and that pointer replaces its Context, Acceptance criteria,
Terminal assertion and Out of scope (the plan's Non-goals own it), as
`_task.template.md`'s header comment says. The Definition of Done checklist and
the evidence log stay.

With an external tracker, replace Context / Acceptance criteria /
Out-of-scope with the one-line pointer `> Tracked in: JIRA <KEY> - <url>`
and **keep the Definition of Done checklist**. An EPIC CHILD (a `--parent`
naming an epic that carries a fragment brief) points at the BRIEF instead -
`> Tracked in: the epic brief - <path>`, with the plan line under it - and
carries only the checklist and the evidence log: criteria and outputs live
once, in the brief, whose `ticket:` field carries this child's key (one fact,
one layer). The remote issue is where
the work is tracked; this folder is where the work is measured, and the
checklist is the only thing that makes the integration-truth floor
enforceable per ticket rather than remembered. A ticket folder without
`ticket.md` leaves that floor unenforced for that ticket, which is the
common way a front ends up with tasks and no checklist at all.

Draft the tracker's issue (Jira, GitHub, the native board's body) FROM the
plan; the content rules for criteria, the terminal assertion, parent output
claims and telemetry are the Face's, in Phase 1, and are not restated here:
- **Specific title** - a Conventional-Commits-friendly imperative that
  mirrors the eventual PR title.
- **Comprehensive description** - the context of the ask; the Face's outcome,
  criteria, terminal assertion, parent output claims and non-goals; the
  Evidence, with the root cause, repro, expected and actual on the bug path;
  the recommended approach; the test plan; references; plus a
  **rollout/execution mechanism** whenever the work runs in or against prod
  (the Plan steps that carry the production-execution answer). No placeholders.
  (See `framework/learning-seed/11-delivery-hygiene.md`.)

Create it. Under `--confirm`, present the drafted title and description
first and wait for an explicit go.

## Phase 3 - Branch

> **Skills in play (by design; the Phase 0 enumeration adds nothing here):**
> none - doctrine executed inline by the orchestrator; a
> git write is never delegated.

**Never delegated.** This phase writes to git, and the upstream check below is
hard rule 8.

`bash <workspace>/tools/branch.sh <name> --base <base> --repo <repo path>` runs
these four lines and prints the proof line or stops with the inventory (the
workspace is this repository's root; the front's repo is never `.` there, so
`--repo` is required). The lines stay here because the Controller guard's
coverage test reads them, not the script. Its exits: 0 is the proof line; 1, 2
and 3 (git refused, a usage or remote fault, a dirty tree) are the blocking
impediment, so stop and report the lines it printed, nothing having changed;
4 (the upstream names the base) is the correction the `--no-track` entry below
describes.

From the repo root:

```
git status                                # dirty tree -> the protocol below
git fetch origin
git switch -c <type>/<key>-<kebab-slug> --no-track origin/<base-branch>
git rev-parse --abbrev-ref '@{upstream}'  # must NOT name the base branch
```

- **A dirty tree is a stop-with-inventory, never a stash.** The dirty files
  may be the founder's in-flight work. Inventory the paths, stop, and report
  WITH the file list - the founder answers "mine, hold" or "stale, proceed"
  from evidence. `stash` is never taken unasked; it sits on the enumerated ban
  for dispatches for the same reason.
- **Switching this checkout is a stack event.** A watch-mode dev server on
  this tree restarts on the switch, and every in-flight request fails with a
  network-level error that reads as a product bug. If a dev server is watching
  this tree, flag the switch before making it - the Phase-6 shared-stack rule
  applies from the FIRST switch, which happens here.
- **`--no-track` is not optional.** `git checkout -b <name> origin/<base>`
  sets the new branch's upstream to BASE, so every later `git push` from it
  aims at the base branch. Where the base also triggers a deploy, that push
  is an unreviewed production release. The `rev-parse` above must either
  error with "no upstream configured" or name the new branch; if it prints
  the base branch, re-point it before doing any work. This is a correction
  the flow makes on its own and notes in the Phase-8 report, not a stop; if
  it cannot be re-pointed, that is a failed gate. Say out loud which branch
  the upstream names before leaving this phase.
- `base-branch` comes from the repo's spoke
  (`_command/portfolio/<front>/[<project>/]<project>.md`) if one exists;
  fallback = `main` (`branch.sh` takes a plain branch name and prefixes
  `origin/` itself). An explicit `--base <branch>` (or a
  spoke-recorded `integration_branch`) overrides both. Native-board tickets: fill the task's
  `branch:` field and set state `in-progress` now.
- The enforceable naming rule is the script's name check (`tools/branch.sh`,
  `NAME_RE`): `<type>/<key>-<kebab-slug>`, where `<type>` is the intended
  commit prefix (`fix`, `feat`, `chore`, `refactor`, `docs`, `test`; `epic`
  is epic-flow's only use), `<key>` the lowercased ticket key or issue number
  and `<kebab-slug>` a short-hand of the summary. Example:
  `feat/tick-214-forward-invite-params`.

## Phase 4 - Implement (produces: 1-N phase commits, all green in isolation)

> **Skills in play (examples; the Phase 0 enumeration is the roster for this run):**
> `superpowers:test-driven-development` ·
> `superpowers:using-git-worktrees` (the CLI-native EnterWorktree/ExitWorktree
> tools are the mechanism) · `/log-deviation` before any unit's merge.
> **Denied here:** `commit-commands:commit` - it appends the AI-attribution
> trailer these commit rules ban.

**Dispatched, one agent per logical unit, each in its own worktree on its own
branch** off the ticket branch, whether one unit runs or several. Uniform on
purpose: git refuses to check out one branch in two worktrees
(`fatal: ... is already used by worktree at ...`), so per-unit branches are what
makes more than one agent possible at all, and a single unit taking the same
route means the common case is not the unprotected one. Each worktree stays
inside the front's folder: inside the repo where the CLI's worktree tool puts
it (`.claude/worktrees/`), or beside the repo as `fronts/<front>/<repo>-<slug>`,
never at the top of `fronts/`, where `/preflight` reports it as a front of its
own (`framework/task-board.md`, front placement). A Controller staffed by
`/console` uses the first form: its git runs only inside its console's
directory, and for a project's console, or a front's with one repo, that
directory is the repo itself.

The implement brief carries `REVIEW.md`'s commands, in check form, and its
idioms where the header names one, so an implementer never guesses the house
idiom; without one, the brief names the manifests it read instead. It also
carries plan.md's Test plan, and the red it must prove is the plan's planted
bug, the named assertion. The brief carries the schema's sweep questions
(`framework/kit/_record-schema.md`, The sweep) and the record answers them as
that section defines, ending with its NOT VERIFIED line.

The orchestrator merges each unit's branch back into the ticket branch as its
record arrives carrying the sweep block (`framework/kit/_record-schema.md`, The
sweep) - fast-forward when one unit ran - because Phase 5's diff and Phase 7's
push both read the ticket branch, and a commit that never lands there is a
commit nothing reviews. Each record runs through
`bash <workspace>/tools/record-check.sh <record path> --kind implementer`
(`<workspace>` is this repository's root, where `tools/` lives)
before it is read, one line per broken rule with its line number. A record
without the block, or with a PASS that carries neither a file:line nor a
command's output (a GAP by the schema's definition, so the record is wrong, not
read as one), goes back to its implementer once, for that line alone; a second
record with it fails the gate. An exit 2 means the record is unparsable and goes
back as such. Merge-back conflicts have a protocol: a trivial conflict (imports,
adjacent additions at a shared anchor) the orchestrator may resolve, noting it
in the tally; a semantic conflict re-dispatches the LATER unit rebased onto the
updated ticket branch in a fresh worktree - the orchestrator integrates from
records, it does not write code. The commit rules below bind the agent, and the
orchestrator verifies every tree afterwards.

**Bugs (TDD-shaped):**
1. `test(<key>): <failing test that pins the root cause>` - the RED test
   that proves the root cause is real.
2. `fix(<key>): <root-cause description>` - the minimal fix that turns it
   green.

**Tasks / enhancements:** one commit per subtask or logical unit:
`feat(<key>): ...`, `refactor(<key>): ...`, `chore(<key>): ...`, or
`docs(<key>): ...` as fits.

Commit rules (all types):
- **Conventional Commits + lowercase key.** Shape:
  `<type>(<key>): <lowercase imperative>`. Preserve canonical case for
  product names and API identifiers; everything else lowercase.
- **NEVER any AI-attribution trailer** (no `Co-Authored-By: <an AI>`, no
  "generated with" lines) or any process leakage - commits and PRs read as
  deliberately engineer-authored.
- **`git add` is scoped to explicit paths.** Never `-A` / `.` -
  accidental secret files, artifact bundles, and agent-internal files are
  the reason.
- Each commit must build green in isolation - no broken intermediate
  states that would fail `git bisect`.
- **Comments are frugal by default** (see
  `framework/learning-seed/11-delivery-hygiene.md`): default NO comment;
  when warranted, ONE tight line, never a docstring block. Context and
  reasoning go in the COMMIT MESSAGE + PR BODY, not the source file.

**Prove the red actually fired (`_command/learning/11`, `/13`).** A red check
whose edit never applied reports green and lies - two such no-ops happened in
one real session, and the remedy is the rule: verify the break APPLIED before
reading its result. Three parts. The red commit's pasted output must show the
failure MESSAGE matches the root cause, not merely any red. Every new check
gets the negative control once: break the guarded thing, see red, restore. And
a forced failure or injection must self-report firing, with the test asserting
it fired. A threshold equal to the current value, a mock missing the key the
code reaches for, and an expectation computed from empty config are all green
and all vacuous. The control's literal output - the break, the red, the
restore - lands in the unit's record; an unproven control is a comment.

**Read the red, do not count it (`_command/learning/13`, the appended
sections).** Four instruments lie in the same direction. The red run is read
by name: confirm the break applied by asserting on the edited text (a `grep -c`
for the broken form in the same command as the run), and the pasted output
names the assertion that failed, because a harness that died before reporting
also exits non-zero and proves nothing about the check. A status read after a
pipe measures the pager: `cmd | tail; echo $?` reports tail, which never
fails, so capture the exit status on the command's own line
(`cmd > log 2>&1; rc=$?`) and format the log afterwards; three real runs
printed a failure and `exit=0` in the same breath, one of them a security
gate. A gate that repairs its input cannot fail: a CI lint or format step runs
its check form (`--check`, `-l`, no `--fix`, `--write` or `--auto-correct`),
and the drift it had been hiding lands in the same change. A test rewritten to
cure vacuity is a new untested change: break the guarded thing again, because
the rewrite can be hollow for a reason the original was not.

**Each commit's green is evidence, not a claim.** The unit's record carries
per-commit literal output (build + affected tests at that commit); when a unit
produced more than two commits, the orchestrator spot-checks one mid-stack
commit itself. "Green in isolation" without output is inferred-done, which
this flow refuses everywhere else.

**Deviations are logged before they are merged.** An implement record declares
any deviation from the agreed approach, and the orchestrator logs it in the
project's deviations register (the log-deviation skill's format) BEFORE
accepting that unit's merge. Drift that does not trip the scope stop is
recorded, never silently absorbed.

## Phase 5 - Code review

> **Skills in play (examples; the Phase 0 enumeration is the roster for this run):**
> `/code-review --fix` (sized by the ladder) ·
> `superpowers:receiving-code-review` (findings verified, never blindly
> applied) · `/simplify` for the polish commit · `/security-review` on the
> risk-class trigger · the named lenses (silent-failure, test-coverage,
> type-design) dispatched as prompts on weak-tool agents with the diff file -
> never the stock full-toolset agents against a live tree · `/design-review
> --mode diff` as the design lens on UI-shaped tickets.

Three checks gate this phase, and `--auto` waives none: the ticket's
acceptance criteria are verified before any reviewer is dispatched, the
diff gets a distinct engineering-principles pass alongside the correctness
review, and an implement record that reached this phase without the sweep block
goes back to its implementer once, bounded like a not met verdict, for the
block alone; a second record without it fails the gate.
The same `record-check.sh` check runs on the records this phase reads, with
`--kind reviewer --stances <the assigned set>` for a reviewer record and
`--kind principles` for the principles pass, a specialty lens and a security
lens.

### Verify the acceptance criteria first

Reviewers read a diff for quality. Nothing else in this flow asks whether the
diff does what the ticket asked, so a change can be correct, well tested, and
still answer the wrong question. Discovering that after paying for review is
the expensive ordering.

The orchestrator runs this itself, before any dispatch: it already holds both
the ticket and the diff, and a sub-agent cannot close a ticket in any case
(`CONSTITUTION.local.md` rule 2). Escalate to one spec-compliance reviewer (mid
tier · medium, `framework/roles.md`) only when the diff exceeds ~1500 lines or
the ticket carries more than ~8 criteria.

The criteria are the plan's Face rows (an epic child's, its fragment
brief's), and the terminal assertion is the plan's. Report every criterion on
its own line, with exactly one verdict:

| Verdict | What it requires |
|---|---|
| **met** | the literal evidence: `file:line`, the test that covers it, or the command output |
| **not met** | what is missing. This stops the phase |
| **not verifiable here** | why, plus the Phase 6 command that will settle it |

`not verifiable here` is the verdict that rots if left loose, so it is bounded:
legitimate ONLY for a criterion that needs runtime evidence Phase 6 produces.
Anything settleable by reading the diff is settled now, and a criterion marked
`met` with no evidence beside it is not met. Every deferred criterion is
carried into the Phase 6 run list and ticked at the Phase 7 Definition of Done
settle, so it cannot evaporate on the way to the PR.

A `not met` verdict is not a new kind of stop. When more work can close it,
the run re-enters Phase 4 once, bounded, the way Phase 7 allows one re-entry
for a red caused by the diff, and the verdicts run again; a criterion still
not met after that is a phase's gate failing. Only when evidence shows the
criterion cannot be met as written is it the "acceptance criteria cannot be
satisfied as written" trigger in "When the flow stops", found earlier and
cheaper: name the criterion, present the choice, and wait; under `--auto`,
that row's last column resolves it instead. Do NOT dispatch
reviewers at a diff that does not satisfy its own ticket, and do not waive this
gate for `--auto` or `--spend lean`.

### Size the batch before dispatching it

State the fan-out for the whole phase in one line in the ORCHESTRATOR'S OWN
OUTPUT before the first dispatch (never in the record - the record is authored
by the agent and does not exist yet; the orchestration section owns this
rule), covering the correctness reviewers and the principles pass together: `N agents x model x effort ~ tokens`, within the
`CONSTITUTION.local.md` section 2 ceilings and the presets in
`framework/roles.md`. The criteria check above adds no agents at its default,
because it runs inline; say so rather than leaving it uncounted.

### Dispatch the reviewers

Run your code-review skill with fixes applied (`/code-review --fix` where
available; absent a review skill, dispatch one focused reviewer sub-agent
per the sizing table below).

Every reviewer brief carries `REVIEW.md`'s idioms and review questions where
the header names one, and the diff is judged against those idioms; its
questions feed the matching stance below and never replace a risk-triggered one.
Without a `REVIEW.md`, the Phase 1 reference order and the conformance lens
below stand on their own.

**The four stances.** The correctness batch reads the diff through the four
stances `framework/kit/templates/_review.template.md` names, each its own
pass: the operator at 2am, the attacker, the next maintainer and the skeptic.
What each asks is the template's own bullets under its four `###` stances, and
the repository's `REVIEW.md` questions where one exists. The sizing table below
picks the band, by lines or by kind of change, and the band picks the carrier:
the table's first band, one reviewer carries all four stances in one record;
its second band, two correctness reviewers take two each, the first the
operator and the skeptic, the second the attacker and the next maintainer, each
writing only its two headings, while a specialty lens the table names keeps its
own record beside them; its third band, one reviewer per stance, four, plus any specialty
lens the table names. Each stance is a section in the record (the reviewer
record in `framework/kit/_record-schema.md`) holding only what that stance
saw: a finding appears once, under the stance that found it, and a stance with
nothing to add writes the one line the reviewer record's shape asks for. A
reviewer record missing a stance heading it carries, or the pre-mortem, goes
back once for that section, bounded like a not met verdict; a second record
without it fails the gate. A specialty lens the table names (silent-failure,
test coverage, type design) keeps its own record, as the principles pass and a
risk-triggered lens do; the stances ride the correctness reviewers only.

**The pre-mortem over the diff.** Every correctness reviewer record carries
one paragraph after its findings, the pre-mortem the reviewer record's shape
defines: the incident this change causes, written as if it already happened.

**Default sizing (conservative - the founder pays for every reviewer):**

- **Up to ~500 changed lines or a typical bug-fix / small feature:**
  **1 focused reviewer** (correctness + silent-failure combined; the cheap
  tier is fine).
- **500-1500 lines or touches multiple layers:** **2 focused reviewers**
  (correctness OR silent-failure, plus one specialty: cross-file
  consistency, test coverage, or clarity).
- **Over 1500 lines or an architectural / cross-cutting change:** 3-5
  angles.
- **`--deep-review` flag:** the full multi-angle recall sweep. Reserved
  for pre-release / high-stakes changes.

Under `--spend lean` this table's cap applies to the CORRECTNESS batch only:
the principles and conformance passes run inline by the orchestrator, and
risk-triggered lenses are never waived by any spend dial (the Inputs section
owns this rule).

Rationale: on a moderate diff, five reviewers burn tokens without
producing five distinct classes of finding; most overlap. Prefer one agent
that reasons broadly for typical work; save the fan-out for changes with
genuinely different failure modes at different layers.

**The specialty slots are named lenses, not improvised prompts.** Choose by
what the diff touched: error handling / fallbacks -> a silent-failure lens;
heavy test changes -> a test-coverage lens; new or reshaped types -> a
type-design lens (the pr-review-toolkit agents carry these lenses where
installed). One caution, decided deliberately: those stock agents carry FULL
toolsets, which the dispatch-safety table forbids for reviewers - so dispatch
the LENS (its prompt and rubric) on a weak-tool agent with the pre-generated
diff file, never the stock agent against a live tree.

**Risk class trumps line count.** It is read from the plan's `risk:`. Auth or
external-input (authn/z, secrets handling, parsing of external input, an
exposed network boundary), named there or touched by the diff, gets one
security-lens pass regardless of size (a security-review skill where installed;
a dispatched security lens otherwise), run beside the attacker stance and never
replaced by it; data-path and deploy-path add the Phase
6 checks that carry those names, the bulk-completeness reconcile and the
deploy-path checks. Sixty lines of auth change
carry a different failure mode than six hundred lines of UI. Where the front
declares a compliance profile (the compliance-ref skill), the trigger list
widens to its control families - access control, encryption, audit logging,
data retention, sensitive-data paths - and a diff that ADDS a dependency
answers "why this dependency" in review. Fronts declaring nothing pay
nothing.

**Conformance lens (UI/UX and telemetry surfaces).** Does this diff match the
project it lands in? One-off styling beside an existing component, a novel
interaction where a house pattern exists, a silent new code path where the
project has a logging/metric idiom - findings, each naming the CONCRETE
counterpart (the component, the pattern, the idiom) it bypassed, same evidence
bar as the principles pass. The reference order is Phase 1's: this project
(its `REVIEW.md` where one exists), then its front's siblings, then the
declared quality profile.

**Design lens (UI-shaped tickets), run by `/design-review --mode diff`.**
One pass against the comp, the front's
DESIGN.md and the adopted sources in `framework/design-standard.md`, run on
the diff plus the rendered screenshots Phase 4 produced. Every finding names
its source - a heuristic by number, a WCAG criterion, a DESIGN.md rule, a law
- and the concrete element; "looks off" is not a finding. A raw value where a
token exists, a state from the matrix that renders undesigned, a second
saturated action on one view, and a target under 44 px are findings by
construction. The lens rides a weak-tool agent with the diff file and the
screenshots, never a live tree, per the dispatch-safety table.

### The engineering-principles pass

Correctness review catches defects. It does not catch a change that duplicates
logic the repo already has, or one that puts a responsibility in the wrong
place, so those pass review today because nobody is asked to look for them.
This is a distinct pass (Quality review, `framework/roles.md`) in the same
batch as the correctness reviewers, never an extra paragraph bolted onto one
of their prompts.

It reports per principle considered - single responsibility, the open-closed,
substitution, interface-segregation and dependency-inversion principles where
they bear on the change, DRY, and responsibility placement - with one of three
verdicts:

- **violated**, at `file:line`, naming the concrete counterpart: the existing
  code being duplicated, or the module that should own the behaviour.
- **applies, clean.**
- **not applicable**, and why.

A violation with no named counterpart is not reportable, and `not applicable`
is the honest answer for most small diffs. A generic assertion that the change
"follows SOLID" is not a finding, and neither is a violation manufactured to
fill the report; both are the vacuous-assertion failure mode
(`CONSTITUTION.local.md` rule 5) in a reviewer's clothing.

### Apply the findings

Verify each candidate finding against the diff before applying. Skip
refuted / out-of-scope / speculative findings - state the reason for each
skip. If fixes land, commit them as
`chore(<key>): code-review polish for <component>` (a single commit for
the review pass).

A finding skipped as REAL-but-out-of-scope must land somewhere that persists:
on this ticket when it sits in the change's blast radius, otherwise as a new
tracker/board item. "Skipped: out of scope" alone is a finding lost - the
lived pattern is recording the real gap on the ticket, and it is now the rule.

When the polish commit is more than trivial, its own diff gets ONE bounded
re-pass - a single reviewer or the inline criteria check, one round, never a
loop. Review fixes are code too.

## Phase 6 - Verify locally (produces: literal green terminal output)

> **Skills in play (examples; the Phase 0 enumeration is the roster for this run):**
> `superpowers:verification-before-completion` · `/run`
> (drive the real app) · Playwright MCP for the browser path · the
> chrome-devtools skills when the ticket is UI perf/a11y-facing · the
> declared compliance/quality profiles' checks.

**Hybrid.** An agent may run the gauntlet and return its literal output; the
orchestrator runs the terminal assertion itself. See "How this flow runs".

Run the repo's own gauntlet, respecting any Node/tool version pin the repo
declares (re-read the spoke's gotchas and the project's CLAUDE.md at this
point, not from memory: the gauntlet is where documented environment traps
bite, and one session paid three of them twice), with every command composed
for THIS machine - shell dialect and
tool availability per `_command/machine.local.md`. The gauntlet's commands are
`REVIEW.md`'s `## Commands` where the repository has one, run in their check
form; `bash <workspace>/tools/gauntlet.sh <repo path>/REVIEW.md` (`<workspace>`
is this repository's root, where `tools/` lives) runs that table, each exit
status on the command's own line, and lists the rows it did not run. Exit 1 is a
red row: nothing is pushed, and the failing row's log is read before anything
else. Exit 2 is a table that could not run (no rows ran, no table, an unreadable
file): report it as a check that did not run, never as a pass. Each `NOT RUN`
row is named in the Phase 8 report with its reason. Without one, say so in one line and compose them from the repository's
manifests, in this shape:

```
[version-manager use <pinned-version>]   # if pinned
<typecheck>                              # tsc, mypy, cargo check, ...
<lint>                                   # eslint, ruff, clippy, ...
<tests>                                  # vitest, pytest, cargo test, ...
```

Paste the literal terminal output - evidence before claims. Do NOT claim
green without pasting; do NOT push if anything is red.

**First, prove the gauntlet is testing the code you edited.** A stale build
artifact makes every result meaningless: a gitignored build output once
shadowed the edited source and the suite greenly exercised last week's code
(`_command/learning/15`). Confirm the artifact under test corresponds to the
edited source - a clean build, or a hash/mtime check on the built output. And
any ERROR-path verification carries two proofs of its own
(`_command/learning/11`): fidelity - the stub or emulator emits the EXACT
error production emits, quoted side by side - and firing - the injection
self-reports, and the test asserts it fired. A forced-failure test that
silently stops forcing anything is a happy-path test that still passes.

**Then prove the path is live (`_command/learning/32`, `/35`, `/34`, `/25`).**
Code that nothing calls passes every test it has, code that nothing configures
runs and does nothing, and a string a remote service parses has no local
validation. Three checks, each about one command. For every new service,
handler, job or provider, one test obtains it the way production does - from
the container, the route, the event or the scheduler - and a whole-repo grep
shows a call site outside the spec. For every value the code reads, name the
line that writes it in the environment it will run in, and for every list,
registry or allow-list entry added, ask whether a second one exists (a parse
list and a fetch list, a route table and a permission table). A query, a policy
document, a template, a regex or a cron expression is executed against the real
service before the PR, and a green suite is read as evidence about everything
except that string. A search that returns nothing is a claim about the search:
show the instrument finds a known positive, or reach the fact by a second
route, before reporting absence. Lived instances, all green at the time: a
duplicate check with no caller over 7,739 rows, a worker never registered in
its module, a queue URL no deploy path ever set, a query that threw on every
call after two reviews read it.

**The terminal assertion is the one the ticket declared.** Phase 1 wrote it
into the plan's Face; Phase 6 executes that pre-committed command, and the
orchestrator runs it itself. Choosing the proof after seeing the
implementation invites choosing what passes; a better assertion discovered
now is adopted as a LOGGED deviation, never a silent swap. Acceptance one
layer down is not the end - the artifact a human actually consumes is the one
that must answer (`_command/learning/16`).

**Bulk completeness is reconciled, never inferred.** When the change moves,
creates, or transforms N artifacts, or the plan's risk class names data-path:
probe ONE item before the bulk run (a
wrong pointer or schema assumption is almost always wrong for the whole set),
then reconcile the count - and at least one item's bytes - against the source
of truth after it. A bulk tool's exit 0 means the process ended, not that the
work is complete: a sync once exited 0 having transferred 65% of its objects
(`_command/learning/08`).

**Deploy-path changes get deploy-path checks.** When the diff touches
workflows, `infra/`, or config/secret-hydration surfaces, or the plan's risk
class names deploy-path, the gauntlet
includes the deploy path's own dry checks - the validate script, `cdk diff`
or the stack's equivalent, a lint of the changed workflow - BEFORE the PR
exists. Like telemetry reads, these may need cloud access - confirm it up
front (an interactive login is the founder's to run); a check that cannot run
is reported, never silently skipped (the shape of that report, and the tested
absent path an optional tool owes: `framework/engineering-standard.md`,
Optional augmentation). Two lived defects rode this gap: a
secret-hydration script that exited silently on an empty variable, and an
empty DB_HOST caught only by a hand-run validate before merge.

**Dependency vulnerabilities gate on the DELTA.** When the diff touches a
dependency manifest or lockfile, run the ecosystem's audit (`npm audit` /
`pip-audit` / `cargo audit`) against BASE and HEAD and diff the findings: a
NEW high/critical introduced by this change is red; pre-existing findings are
reported into the record - fileable per Phase 8's loose-ends rule - never
blocking. A gate that reds on inherited state gets waived into
meaninglessness: 44 pre-existing advisories once shipped as their own
remediation pass precisely because the per-ticket gate stayed green-able.

**Declared quality budgets are verified, not admired.** When the front's
quality profile declares performance budgets (e.g. Core Web Vitals) or an
accessibility contract, the gauntlet verifies them for the surfaces the diff
touched. Fronts declaring nothing pay nothing - the check exists only where a
declaration gives it teeth.

**Integration + e2e QA - REQUIRED when API or UI behaviour changed, and never
skipped for autonomy.** The unit/typecheck/lint gauntlet is the FLOOR, never
the ceiling, for a user-facing change (hard rules 1 + 5). Unit-green with a
mocked boundary is not "verified". Stand up the real stack locally and:
- **Backend (over the wire):** exercise the actual changed endpoints against
  the running api + db with `curl`/httpie - the happy path AND at least one
  failure/edge case the change targets. Paste the literal status + body. A
  contract proven only by a mocked unit test is not proven (hard rule 2).
- **Full flow (browser / Playwright):** drive the real UI through the
  user-visible path the ticket describes, including the failure path the fix
  targets. Reach the error state by whatever injection the stack allows (a
  client-side fetch override returning the exact status and body is one way,
  and it reaches states the UI gates against) and assert both the friendly
  message and the absence of any raw server detail on the page. Before
  asserting anything role-gated, assert the acting identity first, since a
  wrong-role default reads as a bug. Prefer seeding an exact precondition via
  the API or DB over clicking the UI into it.
  Paste/screenshot the outcome and any relevant server log line.
- **Rendered, at the sizes it ships (UI-shaped tickets):** screenshot each
  touched view at the front's shipping widths in every theme it ships, and in
  each state of its matrix row; set them beside the comp. Run axe-core in the
  same browser session where the stack has it, and report new violations as
  red. Where the front keeps visual baselines, a changed snapshot is either
  predicted by the comp or a regression; it is never refreshed to make the run
  pass. A suite that asserts what a change removes says nothing about what it
  leaves on screen (`_command/learning/30`); this check is the one that looks.

If the local stack genuinely cannot be brought up, that is a STOP-and-report
blocker (the founder decides to unblock or waive) - never a silent skip, and
never inferred-done from unit green. This is the Phase-6 manual smoke made a
firm gate; it was under-specified and got skipped once.

**The local stack is shared.** It is the founder's stack too, and it is often
running while they test. Do NOT switch branches or edit watched files while the
founder is live-testing without flagging it: a `--watch` dev server restarts
under the change and every in-flight request fails with a network-level error
that looks like a product bug. When a founder reports a network-level failure -
a raw "Failed to fetch", not a 4xx/5xx - first check the server's own
restart/health log and reproduce the endpoint over the wire before theorizing
about the client path; then separate the (often environmental) trigger from any
real bug it surfaced.

## Phase 7 - Push + PR

> **Skills in play (examples; the Phase 0 enumeration is the roster for this run):**
> the `gh` CLI · the Monitor tool for the bounded checks
> watch · the leak-guard hook on the PR body. **Denied here:**
> `commit-commands:commit-push-pr` (the banned trailer, and three gated
> actions fused into one call) and `superpowers:finishing-a-development-branch`
> (it re-opens the integration question this flow has already settled).

**Never delegated.** Pushing and opening a PR are outward-facing, and the
autonomy carve-out belongs to the orchestrator alone.

### Reconcile the ticket + PR to what shipped (conditional)

The ticket was written in Phase 2, before the code existed. If the
implementation diverged - scope added or dropped, an approach or parameter
changed, a deferred behaviour got built - the ticket description is now
stale. Before drafting the PR body: update the ticket (or task file)
so it describes the behaviour actually delivered, and write the PR body to
the final shipped state. Reconcile means the LOCAL ticket.md, the PR body and
a comment on the remote ticket: the remote description belongs to its
reporter and is edited only when it is yours or on explicit request; findings,
a stale premise and verified criteria go in a comment, where the record of
what was found sits beside the statement of intent instead of overwriting it.
The reconcile covers plan.md's Face and Decisions taken alongside ticket.md,
and the criteria table it reconciles is the plan's (an epic child's, its
brief's): if the acceptance
criteria changed after Phase 5's verdicts were produced - scope
moved by a logged deviation, an approach change - the CHANGED rows get fresh
verdicts before the PR opens. Skip only when nothing changed, and say so in
one line. A ticket or PR
that describes behaviour the code does not have is a defect in the
deliverable, not just stale prose. This applies on every run.

- `git push -u origin <branch>` - confirm the remote accepted.
- Confirm `gh auth status` is on the account that owns the target repo;
  switch with `gh auth switch --user <account>` if needed (record the
  account mapping in the repo's spoke).
- Draft the PR body in the kit's PR template shape,
  `framework/kit/ci/PULL_REQUEST_TEMPLATE.md` (installed on owned fronts by
  `/new-front`, so a PR opened by hand pre-fills it). The body carries the
  sections the template names, with Root cause read as Approach for new work.
  Blast radius comes from the front's `_map.md`, `none - no shared surface
  touched` where the map shows nothing; an unmapped front deletes the section.
  The closing keyword the tracker links on goes in References (`Closes #<n>`
  for GitHub Issues, the ticket key for Jira, the `T-NNN` id for trackerless). A
  repository that ships its own PR template keeps it: the flow fills that one.
- Title: identical Conventional-Commits shape to the primary commit
  (`<type>(<key>): <lowercase description>`).

Where the front declares a compliance profile, the PR is the surface its
monitor samples for change-management evidence: the closing keyword links the
ticket, review approval precedes merge, and CI evidence rides the checks. The
flow already performs change management; this step makes it sampleable.

### Settle the Definition of Done checklist first

Before drafting the PR, open the ticket's `ticket.md` and resolve every line
of its Definition of Done checklist. Each line is either ticked with the
evidence that satisfies it (the literal output, the query, the request and
response - Phase 6 produced most of it), or marked `N/A` with the reason it
does not apply. A line left blank is an open ticket, not a finished one, and
`Real path, end to end` in particular stays unticked while any `[STUB]`
remains. Then run `bash <workspace>/tools/dod-check.sh <ticket path>` (`<workspace>`
is this repository's root, where `tools/` lives) before the
PR is drafted: each line must be ticked `- [x]` and carry ` - ticked: <evidence>`
or ` - N/A: <reason>` after its bold title. Exit 0 means every item is settled;
on exit 1 do not open the PR, fix the lines it names; exit 2 means the ticket
has no checklist or cannot be read, so name that in the report and decide. The
check proves the shape of the checklist, never that the evidence is true; the
review reads that.

This is the step that makes the checklist enforceable instead of decorative.
Writing the file at Phase 2 and never reading it back leaves the whole floor
resting on recall.

### Open the PR

`gh pr create` with the drafted title and body. Under `--confirm`, present
them first and wait for an explicit go.

Once created: read the PR's mergeable state. A conflict with base is
reported with the conflicting paths - rebasing a reviewed branch is the
founder's decision, never the flow's. Then do NOT request review, tag
reviewers, mark ready, or auto-merge - those stay with the founder. Merging
is outward-facing and outside every invocation's scope.

### Watch the checks to green

The flow does not end at `gh pr create`; it ends when the PR's checks
conclude. Watch them bounded - `gh pr checks <n> --watch`, default timeout 30
minutes; the timeout path is a REPORT, never a hang. Green: recorded in the
Phase-8 report. Red caused by THIS diff: one bounded re-entry into the
Phase 4-6 loop - fix, verify, push, watch again, ONCE. Red from infra or
flake, or a second red: a founder-gated item in the report, never silently
left. An integration branch once sat red for five days with nothing noticing
; the flow now cannot end without saying what CI said. A repo with no
checks configured reports exactly that in one line.

## Phase 8 - Link back + capture (produces: two-way traceability, current front context)

> **Skills in play (examples; the Phase 0 enumeration is the roster for this run):**
> `/spend` (reads the tally's records) · `/debrief`
> (consumes the lesson candidates) · `/learn-from-session` ->
> `/promote-learnings` (the loop) · `/adr` per settled fork · `/as-built` at
> an epic's close.

### Link back

- Jira: post a comment on the ticket with the PR URL, then transition the
  ticket to its review/in-review state - transitions discovered from the API
  exactly as Phase 2 does, never assumed. Done stays with the founder, at
  merge. GitHub Issues: the closing keyword already links; add a one-line
  comment if the issue is a long-running tracker, and move the project-board
  column to review where one exists. Native board: fill the task's `pr:`
  field, set state `review`, regenerate `_board.md` (state `done` comes when
  the founder merges).
- Everywhere the founder reads - the comment, the PR, the report, the
  standup - name the work by its tracker key, never by an epic fragment
  number; the fragment numbering is the planning folder's, and "what is .9?"
  mid-deploy is friction the key would have spared.

### Update the front's context

A ticket teaches things about the front it ran on: how the project deploys,
which path reaches its data, which branch is a deploy trigger, which
constraint bit this time. None of that survives unless it lands where the
next session reads it before touching the project.

Choose ONE destination per fact, by what the fact binds:

| The fact binds | Destination |
|---|---|
| every project on the front | the hub, `_command/portfolio/<front>/_front.md`, under `## Cross-repo constraints` or a new `## Structural notes`. **Never `## Status`** - `/debrief` owns it and caps it at 5 lines |
| this repo only | the spoke, `_command/portfolio/<front>/[<project>/]<project>.md`, in `gotchas` or "How to work in it" |

**The bar is structural, not eventful.** A fact belongs here only if it
changes when the PROJECT's shape changes, never when you merely do work -
the reference-versus-state split in `framework/continuity-stack.md`. "The
RDS is VPC-private, so a data change ships as a migration" is structural.
"ACME-113 shipped on Tuesday" is state and belongs in `progress.md`. If a
future session would not act differently for knowing it, do not write it.

Three tie-breakers for the cases the bar alone does not settle:

- **A value is never structural; the mechanism that produces it is.** A
  rotated credential, a current endpoint, a token: never written here, and
  a secret never enters `_command/` at all. "Credentials come from the
  deploy role, not the developer's shell" is the structural half, and it is
  the half that keeps being true.
- **A defect somebody will fix is state; a defect nobody owns is
  structural.** "CI skips lint on forked PRs" belongs here only when no
  ticket owns fixing it. If a ticket owns it, the ticket is the record.
- **Generic doctrine already carried by this skill or `framework/` is not
  re-written per front.** Check before writing: a front-specific echo of a
  rule that already applies everywhere adds noise and rots separately.

This step is the reference layer only. `progress.md` still takes state at
`/debrief`, and transferable method still goes to the learning log at
`/learn-from-session`. One fact, one layer.

Read the destination before writing. Where an entry already covers the
ground, sharpen that entry rather than appending a near-duplicate. Also
check `_command/learning/` for a pending entry whose `Destination` names
this front's context: if one exists, that fact already has an owner in
`/promote-learnings` and writing it here too produces the duplicate both
skills are trying to avoid.

**Write nothing when the ticket taught nothing structural, and say so in the
report.** Most tickets teach nothing structural, and an invented entry is
worse than an empty one because it dilutes the entries that matter. The
close call, not the easy one: "this endpoint was slower than expected under
the seed data" feels like a finding and is not structural. It is one
observation about one dataset, it will not still be true after the next
index or the next seed, and no future session should change its approach for
it. That is a no. If the profiling instead established that the table has no
index on the column every read filters by, that is a yes.

**Never write into the front's own repo under `fronts/`.** A defect in a
front's code is a ticket on that front. This step writes only to the
management repo.

Confidential fronts stay pointers-only: nothing employer-owned enters
`_command/` beyond what that front's IP-boundary rules already permit.

### Report

- Report to the founder: key + PR URL + verification snapshot
  (typecheck/lint/test counts) + which manual smoke scenarios are still
  pending on their side + what was written to front context, or that
  nothing structural was learned.
- **Lesson candidates:** unvetted one-liners with an evidence pointer,
  consumed by `/debrief`'s learn-from-session step. The report line alone is
  terminal output and does not survive compaction, so the SAME candidates are
  APPENDED to plan.md's Lesson candidates section as they are reported - the
  durable half of the buffer; the debrief reads the day's touched ticket
  folders. This writes to NO lesson store - candidates die by default if the
  debrief's critique rejects them.
- **Decisions taken:** deviations logged (register ids), stops taken and how
  the founder resolved them, and a one-line `/adr` proposal for each settled
  design fork - filed only on the founder's yes, never self-approved.
- **Zero untracked loose ends:** every pending / deferred / pre-existing item
  named in the report carries a tracker or board id, or an explicit
  "not filed: <reason>". The flow does not end owning nothing.
- End with the per-phase tally from the records: which phase ran at which model
  and effort, and what it spent. One line per dispatch, and say `--inline` when
  the flow did not dispatch at all.

## Autonomy scope

A single `/mission-flow` invocation grants commit + push + `gh pr create`
authority for THIS ticket only. A dispatched agent inherits a strict subset: it
may commit inside its own worktree and nothing else. Push and PR stay with the
orchestrator, which is why an implement dispatch carries no usable git
credentials rather than a note asking it to refrain. Autonomy expires when the open PR's
checks conclude green (or the founder closes the loop) - not at the moment the
PR opens: a red caused by this diff is still this ticket's work, and it gets
exactly ONE bounded re-entry into the Phase 4-6 loop. Next task = re-ask. This skill is the
explicit carve-out from the standing "no git writes unasked" default; the
carve-out is exactly as wide as one invocation. It covers git writes and,
under `--auto`, the plan's approval and the forks the misalignment table
resolves, for this invocation only.

## The deny-list, consolidated (and why)

The rosters above are examples the Phase 0 enumeration completes; this list
is the boundary neither crosses. Denied outright, with the reason -
because the convenient built-in is sometimes the wrong tool:

- `commit-commands:commit` and `commit-commands:commit-push-pr` - both append
  an AI-attribution trailer Phase 4's commit rules ban outright, and the
  latter fuses commit, push, and PR into one call across three separately
  gated actions.
- `superpowers:finishing-a-development-branch` - it ASKS how to integrate
  (merge vs PR), a question this flow settles doctrinally; invoking it
  re-opens settled scope.

Cautioned: the pr-review-toolkit agents carry full
toolsets, which the reviewer safety row forbids - their LENSES ride weak-tool
dispatches with the diff file; the stock agents never touch a live tree.

"None" is a valid roster entry (Phases 2 and 3 carry it): a phase whose floor
is a template, an API, and a hook does not get a skill bolted on for its own
sake. The team-demo deck's skills-in-play strips mirror these rosters; when a
roster's skills change, the deck changes in the same ticket.

## Ordering rules

- Do NOT skip phases; do NOT reorder.
- Do NOT batch phase commits into a single commit "to save time" - commit
  hygiene is the deliverable.
- Do NOT invent a stop. The two lists and the plan gate in "When the flow
  stops" are exhaustive; a phase boundary is not a check-in.
- Under `--confirm`, do NOT infer approval from a "yes" said three messages
  earlier - approval is per-gate, in-moment.
- If any phase's gate fails, STOP and report; do not paper over it.

## Related doctrine

- `framework/learning-seed/10-scope-is-a-scalpel.md` - narrow overrides;
  one flow = one ticket = one branch.
- `framework/learning-seed/11-delivery-hygiene.md` - title + description
  floor; review fan-out sizing; frugal comments.
- `framework/learning-seed/07-evidence-discipline.md` - the bug-path
  Phase 0/1 anchor.
- `framework/roles.md` - reviewer model x effort presets.

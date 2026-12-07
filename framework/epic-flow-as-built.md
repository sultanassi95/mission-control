# epic-flow - as built

> The living record of the epic altitude: what shipped and the why that still
> matters. Usage lives in `.claude/skills/epic-flow/SKILL.md`; this doc is the
> rationale. Promoted 2026-09-03 from the MC-017 plan at the epic's close.
> (Home: framework/ - the repo allowlists its tracked roots and docs/ is not one.)

```mermaid
flowchart TB
  subgraph PLAN["PLAN - documents in the epic folder"]
    E0["E0 face + terminal assertion"] --> E1["E1 evidence audit"] --> E2["E2 lo-fi architecture<br/>reuse-first gate, forks -> founder"]
    E2 --> E3["E3 SOLID-cut fragments"] --> E4{"E4 coverage gate<br/>script, exit-coded"} --> E5["E5 walking-skeleton order"] --> E6["E6 FOUNDER TREE LOCK<br/>= the execution grant"]
  end
  E6 --> E7["E7 serial children<br/>full mission-flow each,<br/>one squashed commit per fragment"]
  E7 --> E8["E8 close: coverage vs shipped ·<br/>cross-fragment principles pass ·<br/>terminal assertion · /as-built"]
  E8 --> PR["one epic PR - commits are the review index<br/>founder merges; children batch to Done"]
```

## What it is

epic-flow plans work whose correct shape is several tickets and executes it by
composing mission-flow: gated planning stages E0-E6 produce a founder-locked
tree of fragment briefs; execution runs each fragment as a full child
mission-flow whose Phase 7 is replaced by a squash onto one epic branch; the
epic ends as a single PR whose commits are its review index. The epic folder
is the state machine - a cold session resumes any epic by reading it.

## The design, as built

- **A sibling skill, not a mission-flow flag.** mission-flow's one-ticket
  contract is its value; the epic altitude composes it and inherits every
  per-ticket standard unchanged. Phase 0 routes epic-sized verdicts here.
- **Standards bind at design time, where violations are cheapest:**
  reuse-first with named counterparts at E2; SRP/ISP/OCP as the decomposition
  rule at E3; DRY mechanical at E4 (`tools/epic-coverage` exits 1 on unclaimed
  remainders AND over-claims - two owners of one output is duplication
  scheduled in advance); "real path end to end" as E5's walking skeleton.
- **The E6 lock IS the autonomy grant**, and `--auto` makes the invocation
  that lock for a plan that already exists - exactly the locked tree, in order,
  no re-asking between children, nothing outside the tree ever. Stops stay
  per-child and pause a fragment plus its dependents; independent lanes
  continue.
- **One branch, one squash per fragment, one PR.** Bisect holds at ticket
  granularity; review weight moves to the end deliberately, kept tractable
  because every child was reviewed pre-squash and the PR indexes commits to
  tickets. Push authority extends to the epic branch alone.
- **E8 exists for what per-child review cannot see:** the cross-fragment
  principles pass over the whole epic diff (cross-child duplication and
  contract drift are invisible to reviewers who each saw one diff), coverage
  re-run against SHIPPED artifacts (ticket text is the weakest evidence), and
  the terminal assertion declared at E0 and executed literally at close.
- **`--decide minor`** settles only decisions passing all five rubric
  conditions (reversible in-branch; no schema choice; no cross-fragment
  contract change; no product-visible fork; no new dependency - dev deps and
  authored migrations included). Each decision: a real-time line, a
  `decide_log` entry in the brief, an E8 enumeration with founder-gated /adr
  proposals. The rubric is also the definition of a trivial fork for every
  child - one vocabulary. Under an `--auto` epic a child's forks resolve as
  mission-flow's `--auto` column says; a word-locked epic keeps the rubric.
- **Invalidation reverts, never rebases.** A dead fragment stops its lane;
  E3'/E4'/E6' re-plan and re-lock only the changed subtree; squashed work
  reverts on the epic branch with a logged deviation. Published history stays
  honest.

## The plan shape

An epic leaves the same eight sections a ticket's `plan.md` does
(`framework/kit/templates/_plan.template.md`), at its altitude, so a reader who
knows one shape knows both. The stage documents keep their names and their
content; the mapping is a naming of what each stage already produces, never a
restructuring. No file is renamed, no template is added, and E4's gate and the
E6 lock are unchanged. Each document is titled
`# <EPIC-ID> E<n> - <stage> (the plan's <section>)`.

| epic stage | plan section | file |
|---|---|---|
| E0 | Face | `00-face.md`: the outcome, non-goals, acceptance, the terminal assertion |
| E1 | Evidence | `10-current-state.md`: what exists, already delivered, the data path, the existing pattern per surface |
| E2 | Approaches and the decision | `20-architecture.md`: the reuse-first gate names the approaches, each settled fork is the decision, recorded by `/adr` |
| E3 | Plan | `30-fragments/`: one brief per step, the brief's `state` (its own vocabulary) playing the step's state |
| E4 | the Plan's mechanical check | `40-coverage.md`: generated by `tools/epic-coverage.sh` |
| E5 | Test plan, Pre-mortem | `50-sequence.md`: the walking skeleton is the altitude statement; the pre-mortem is the risks the sequence answers (the incident, the fragment or lane it names, the change to the order, riskiest-first the usual one); the runaway factor stays under the spend estimate |
| E8 step 6 | Decisions taken | the close report's list of decisions taken |
| E8 step 6 | Lesson candidates | the close report's list of lesson candidates |
| E6 | outside the shape | `60-tree-lock.md`: the lock |

## The why that still matters

- **Hi-fi planning is just-in-time** (each child's own Phase 1), never
  up-front for all fragments: detailed plans rot, and lived epics kept
  reshaping later fragments with earlier fragments' discoveries.
- **The coverage gate exists because of a real loss:** an 11-phase plan filed
  as 18 tickets once left four schema objects owned by no ticket, invisible
  because two tickets described them in detail while neither built them.
- **The batch-transition rule** (children park in review; Done arrives with
  the epic merge) keeps tracker truth aligned with what a reviewer can still
  reject.
- **Rejected alternatives:** a WIP-cap on child PRs (dissolved by the
  one-branch model - there are no child PRs); rebase-based cleanup (destroys
  the review index); up-front hi-fi specs (rot); a mission-flow `--epic` flag
  (would have grown the one-ticket contract into two).
- **Deviations reflected:** the E0 docs-viewer step may be skipped by logged
  deviation when generating a viewer is disproportionate (register W4-DEV-1);
  the step's purpose - the founder watching the plan live - is the test.

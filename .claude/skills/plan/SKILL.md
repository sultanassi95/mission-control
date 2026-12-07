---
name: plan
description: >-
  Writes one plan in a plain session, with no flow, no ticket and no branch:
  the size stated or judged in a line, the evidence gathered from the repo
  (by a read-only explorer for medium and large work), then the approaches,
  the decision, the test plan and the pre-mortem, all from the plan template,
  into the front's plans folder. It stops at the recommendation; the reader's
  yes is the plan gate. Use whenever the founder types /plan, asks for a plan
  before any ticket exists, or wants a thought written down as a plan instead
  of left in chat.
---

# Plan

Chat about work with no ticket yet has nowhere to land. This skill writes it
down as the plan `framework/kit/templates/_plan.template.md` defines, with the
evidence gathered from the repository and the decision shown beside the
approaches it beat, so a ticket opened later starts from a plan.

```mermaid
flowchart LR
  R[request] --> S[size, risk, altitude]
  S --> E[evidence: inline for S, explorer for M and L]
  E --> A[approaches and the decision]
  A --> P[plan file under plans/]
```

## Invocation

```
/plan <what> [--front <f>] [--project <p>] [--size S|M|L] [--out <path>]
```

**Scope guard.** The skill writes at most one file. It never creates a branch,
makes a commit, files a ticket or dispatches anything beyond the one explorer
at step 2 for M and L. It changes no code and no other document, and it never
widens the front or project the invocation names.

The front is the one whose `fronts/<front>/` holds the session's working
directory, else ask once; when `--out` is given and `--front` is not, write
there and ask nothing. `--project` picks the housing directory, and on a
multi-project front with no `--project`, ask once.

## Steps

1. **Size.** Take `--size` when given, otherwise judge it in one line. Name the
   risk class and the altitude as mission-flow Phase 0 states them ("Size,
   risk class and altitude, every class that stays in the flow"). Work whose
   correct shape is several tickets is not one plan: say so in that line, offer
   `/epic-flow` and write no file.
2. **Evidence.** Fill the template's Evidence section. For S, read the files
   yourself. For M and L, dispatch one read-only explorer at the
   Discovery / research row of `framework/roles.md` (mid x medium), its size
   stated in one line first (`1 explorer x model x effort ~ tokens`); you keep
   the judgment. Every line is a file:line or a command's output, the
   Already-delivered probe is run and pasted, and an explorer claim without an
   anchor is checked or dropped. A search that finds nothing says what it
   searched.
3. **The judgment sections.** Write them yourself: Face, Approaches, Plan, Test
   plan, Pre-mortem, Decisions taken, Lesson candidates. The rules are in
   mission-flow Phase 1, the plan section after the Evidence checklist (its
   heading starts "The plan - written inline"); read it and follow its bullets,
   not its location: the file goes where "Where it lives" says, not the
   scratchpad. Skip its UI-shaped dispatch bullet (a design fork is written
   into Approaches, never dispatched) and its parent-output-claims bullet (no
   epic). Its telemetry rule applies when the plan creates a user-critical path.
4. **Write the file** with `ticket: none` and `status: draft`, and the template's
   other keys filled: size, risk, altitude, why, created and updated. Every
   section is present (one that does not apply says why in one line). Read it
   back once and confirm each cited file:line says what its entry says.
   The name is today's date plus a lowercase kebab-case slug of at most five
   words from <what>.
5. **Stop.** End with one line naming the recommended approach and the path.
   The reader's yes is the plan gate; the skill never marks it approved. A
   ticket opened later points at this plan from its own plan.md, under Evidence.

## Where it lives

The `plans/` convention in `framework/task-board.md`, its section "Plain-session
plans", which owns the path and the file name. `--out <path>` overrides it, for
a project that has no front yet. Where a ticket's own plan lives is the task
board's rule and is not this skill's.

## Outputs

One plan file with all eight sections and `ticket: none`, its path, and the
recommended approach in one line; or, for several tickets, no file and an offer
of `/epic-flow`. No branch, no commit, no ticket.

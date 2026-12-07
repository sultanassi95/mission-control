---
ticket: <KEY>
size: <S|M|L>
risk: []
altitude: <unit|integration|e2e>
why: <one line: why this altitude matches the risk>
status: draft
created: <YYYY-MM-DD>
updated: <YYYY-MM-DD>
---

<!--
This file instantiates as tasks/<ID>-<slug>/plan.md, beside ticket.md. One shape
for every size of work: a small ticket fills each section in a line. The
sections are never deleted; a section that does not apply says why in one line.

A plan written in a plain session by `/plan`, with no ticket yet, reads
`ticket: none` and lives where `framework/task-board.md`'s "Plain-session plans"
section says. A ticket opened later cites that file by path under its own
plan.md's Evidence ("What exists"), so the plan is found from the ticket and not
only from the folder.

The plan owns the acceptance criteria and the terminal assertion. A ticket.md
with a plan beside it replaces its Context, Acceptance criteria, Terminal
assertion and Out of scope with the one line `> Plan: ./plan.md` and keeps the
Definition of Done checklist, the way an external tracker's pointer already
does. An epic child's criteria live in its fragment brief: its plan's Face
points at the brief instead of restating them.

risk: any of auth, external-input, data-path, deploy-path; empty is allowed.
altitude and why: the test plan's altitude, stated once, here.
status: draft | approved | superseded.
Plan step states: done (already landed) | now (this ticket does it) |
your call (waits on a decision only the owner can make) | after (a later ticket).
-->

## Face

**Outcome:** <what is true when this is done, in one or two sentences>

**Non-goals:** <what this deliberately does not do>

**Acceptance criteria:**

- <verifiable outcome> - evidence: <test | command output | file:line | runtime - Phase 6>
  (an epic child: `see <path to the fragment brief>`)

**Terminal assertion:** <the one command that proves the artifact the user
consumes - declared here, run before done>

## Evidence

**What exists:** <paths of the code, docs and records this change touches or builds on>

**Root cause (bug path):** <the mechanism, the file:line that proved it, the repro, expected and actual; new work: "none: new work">

**Already delivered?** `git log origin/<base> --grep=<key|terms>` -> <the command's result>

**Data path:** <one real identifier followed end to end, or "no data path: <why>">

**Existing pattern per touched surface:** <surface: the pattern the project already uses there, with its path>

## Approaches

1. <approach> - trades off: <what it costs and what it buys>
2. <approach> - trades off: <what it costs and what it buys>
3. <optional third approach> - trades off: <what it costs and what it buys>

Recommended: <n>

## Plan

1. <step> - owner: <who> - state: <done | now | your call | after>

## Test plan

| Property | Assertion | How it can fail |
|---|---|---|
| <what must hold> | <the check that proves it> | <the break that turns it red> |

**Planted bug:** <which assertion is broken on purpose once, to prove the red>

## Pre-mortem

**Incident:** <one paragraph, written as if it already happened: what broke, who noticed, how>

**Line it names:** <the line in this plan the incident points at> - **Change made:** <how the plan was changed in response>

## Decisions taken

<the choice, the alternative, the reason, the evidence pointer; one per line; allowed empty: write "none">

## Lesson candidates

<a lesson this work may teach, one per line; allowed empty: write "none">

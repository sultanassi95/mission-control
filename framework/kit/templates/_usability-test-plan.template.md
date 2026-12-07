---
product: <name>
status: <planned | run | skipped (reason)>
created: <YYYY-MM-DD>
updated: <YYYY-MM-DD>
---

<!--
Instantiates as portfolio/<front>/product/11-usability-test-plan.md.

Who fills it: the person running /product-flow, at Discover, beside
10-research.md. When: before the design gate, so the design pack can say which
tasks were tested and which were not.

Only `run` claims the risk was tested, and `run` needs the Result section's
participant count and its three measures (completion, time, errors) filled
with numbers. A Result without them keeps the plan at `planned`: one sentence
from memory of a chat is not a test. A plan that was not run leaves the
usability risk untested, and the design pack and the gate pack say so.
-->

# Usability test plan - <product name>

```mermaid
flowchart LR
  T[tasks] --> P[participants] --> M[measure] --> R[result] -->|tripped?| K{kill criterion}
```

## Tasks

| Task | Success condition |
|---|---|
| <id: what the participant is asked to do, in their words> | <what the screen or the participant shows when it is done> |

## Participants

<Who (the segment from the brief), how many, how recruited, what they are paid.>

## Measure

<Completion (tasks finished unaided), time per task, errors (wrong taps,
dead ends, a hint given), and the one question asked after: <the question>.>

## Kill criterion

<fewer than N of M participants finish task <id> unaided>

<!-- A number, a participant count and the task. No number: [UNVERIFIED]. This
plan owns the usability threshold; the product brief's Kill criteria carries a
line pointing here, so the gate pack's table (drawn from the brief) sees it. -->

## Result

<not run>

| Task | Participants seen | Completed unaided | Time | Errors |
|---|---|---|---|---|
| <id from Tasks> | <n> | <n of n> | <median> | <count> |

The answers to the one question: <verbatim, one line each>

---
name: design-adopt
description: >-
  Brings an existing product under the portfolio's design standard without a
  rewrite: derives its DESIGN.md from the shipped code, fills the six-state
  matrix from evidence, wires the token ratchet at today's counts, and lists
  the gaps as ticket candidates. Its change mode evolves an adopted front's
  system - adding or changing a token or a component and following it to
  every view it touches. Called by /mission-flow Phase 1 and /epic-flow E1
  when UI-shaped work lands on a front with no DESIGN.md. Use whenever the
  founder types /design-adopt, asks to bring a product onto the design
  system, or wants a token or component changed across a front.
---

# Design adopt

An existing product already has a design; it is just unwritten and
unchecked. This skill writes it down as the contract
`framework/design-standard.md` defines, then makes drift one-way. It changes
nothing a user sees.

```mermaid
flowchart LR
  C[shipped code] --> D[DESIGN.md, as built]
  C --> S[state matrix, from evidence]
  C --> R[ratchet at today's counts]
  D & S --> G[gaps -> ticket candidates]
  D -.->|change mode| X[token or component change, followed to every view]
```

## Invocation

```
/design-adopt --front <f> [--project <p>] [--change "<token or component change>"]
```

**Scope guard.** `--front` is required and the skill touches only that front's
repo, never widening a calling flow's front (`framework/task-board.md`, front
placement).

## Optional tools

Each tool below is an optional augmentation (`framework/engineering-standard.md`,
"Optional augmentation"): the skill completes without it. When a run would use
a tool below and the tool is not available, print its `DEGRADED:` line once, at
the step the row names, then do that step without the tool, as the row's third
cell says. `tools/token-lint.sh` and the files under
`framework/kit/verify/web/` ship with the product and are required, not
optional; the browser gates of that harness degrade as
`framework/kit/verify/web/README.md` says.

| Tool | What it adds | Lost without it | Line printed when absent |
|---|---|---|---|
| `impeccable` | its documenter, deriving the DESIGN.md from the shipped artifact (step 2) | the DESIGN.md is written by hand from the code, each value naming its source file | `DEGRADED: impeccable unavailable - documenter derivation skipped, DESIGN.md written by hand` |

## Adopt mode

1. **Read before writing.** The front's hub, spoke and agent file; then the
   code that carries the design: stylesheets and token files, theme objects,
   the shared components, the routes. Note what the repo already enforces
   (a palette test, a lint rule) - that idiom is kept, not duplicated.
2. **DESIGN.md, as built.** From `framework/kit/templates/_design.template.md`,
   recording what the code does, not what it should do. Every value names
   its source file. The deciding sentence comes from the product's job, not
   from taste. Executor where installed: the impeccable documenter, which
   derives the file from the shipped artifact.
3. **State matrix from evidence.** For each data-bearing view, each of the
   six states is either designed (point at the code) or **not designed**,
   stated plainly. A guess is never written into the matrix.
4. **Ratchet at today's count.** Measure raw colour, spacing and type values
   outside the token files, with `tools/token-lint.sh` or, where the repo has
   its own test idiom, a test in that idiom. Cross-check the count with the
   second counter before recording it. Show the ratchet red with one value
   added and green after removing it. Wire the other three gates the same
   day: copy `framework/kit/verify/web/` into the front's browser test path,
   fill its `verify.config.json` from the DESIGN.md (views, sizes, themes,
   the token file and every contrast pair), and record the first baselines
   outside the repository.
5. **Gaps.** Each undesigned state, missing scale, inaccessible pair or
   hand-rolled control becomes a one-line ticket candidate with its source
   (the standard's principle or the WCAG criterion), handed to `/triage`.
   Nothing is fixed here.

## Change mode (`--change`)

For a front that already has a DESIGN.md: one token or component change,
end to end. Name the change and why, find every view that uses the token or
component (grep the token name and the component's imports), update the
DESIGN.md entry and the inventory, and list the views whose comps change.
Run as part of a `/mission-flow` ticket, which owns the code change and its
Phase 6 rendered check; this mode supplies the ripple list and the contract
update.

## Outputs

The DESIGN.md, the ratchet with its baseline and its red-green proof, and
the gap list. On a front with a remote these land through that front's own
flow; this skill never pushes and never merges.

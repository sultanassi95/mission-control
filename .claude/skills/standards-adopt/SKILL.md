---
name: standards-adopt
description: >-
  Derives a repository's REVIEW.md from its own code: the check commands from
  its manifests and CI, the idioms from its shared modules and tests, and
  review questions from the incidents its tests, comments and error paths
  guard against, every entry sourced to a file:line and every value it cannot
  source left as a named gap. Writes at the repository root only where the
  spoke says trust is yours; anywhere else it writes a proposal into the
  ticket folder. Use whenever the founder types /standards-adopt, asks to
  write down a repository's own standard, or wants its review questions
  derived from the code.
---

# Standards adopt

A repository already has a standard; it is just unwritten. This skill writes
it down as the file `framework/kit/templates/_review.template.md` defines,
recording what the code does, never what it should. It changes no behaviour
and fixes nothing it finds.

```mermaid
flowchart LR
  C[manifests, CI, shared modules, tests] --> K[Commands, check form]
  C --> I[Idioms, with file:line]
  C --> Q[Review questions, from guarded incidents]
  K & I & Q --> R[REVIEW.md or REVIEW.proposed.md]
  R --> G[unsourced values -> gaps for /triage]
```

## Invocation

```
/standards-adopt --front <f> [--project <p>]
```

**Scope guard.** `--front` is required, and the skill reads and writes only
that front's repo, in a worktree off its recorded base branch when another
checkout is in use (inside the front's folder, never at the top of `fronts/`:
`framework/task-board.md`, front placement). When a delivery flow calls it, it
inherits that flow's front and never widens it. The one named exception to
"writes only that front's repo": for a repository that is not yours, the
proposal file in the ticket folder (Write posture, below).

## Adopt mode

1. **Read before writing.** The front's hub; the spoke, whose `trust:` decides
   the write posture below; the repo's agent file. Then the files that carry
   the standard: manifests, lockfiles, Makefile, CI workflows and scripts
   (the commands); the shared modules (the idioms); the existing tests (the
   layout). Note what the repo already enforces; that idiom is recorded, not
   duplicated.
2. **Commands.** Fill the template's table; its comment block is the rule for
   check form, absent rows, "none observed" and sourcing. Derive each command
   from the manifests and CI, or from the repository's own docs where no
   manifest carries one, with the file:line it came from.
3. **Idioms.** Fill the template's list from the shared modules and the tests:
   naming, error handling, logging and metrics, test layout, comments, each
   with its file:line.
4. **Review questions.** Two or three per stance, from this repository's own
   incidents and guards: what its tests, its comments and its error paths
   protect against. Written by the orchestrator from that evidence, never
   generated to fill a block; a stance with no evidence gets one line saying
   so. Each question points at the test or document that guards it.
5. **Sources and gaps.** The file:line list of everything cited. Each value
   that could not be sourced is a one-line gap written under Sources as
   `### Gaps` in the file itself, and handed to `/triage`. Nothing is fixed
   here. Before writing, re-open a sample of the sources and confirm each
   says what its entry says.

Steps 1 to 3 may be dispatched to a read-only explorer that returns the
sourced rows; step 4 and the write are the orchestrator's.

## Write posture

Read the spoke's `trust:`. Its values are the spoke template's (`yours |
partnered | employer | stakeholder`,
`framework/kit/templates/_repo-context.template.md`), and the rule is
"anything other than yours", never a match on one other word. Only
`trust: yours` writes `REVIEW.md` at the repository root, with `status: draft`;
it becomes `adopted` when the repository's owners confirm it. The write happens
on the ticket's branch inside the flow that called the skill; a run outside a
flow cuts that branch first, per the git rule. Any other trust level, or a
value this skill does not know, writes the derived file to the ticket folder as
`tasks/<ID>-<slug>/REVIEW.proposed.md`, names that path in the report, and
writes nothing in the repository.

## Outputs

REVIEW.md, or REVIEW.proposed.md with its path named in the report, and the
gap list. On a front with a remote the file lands through that front's own
flow; this skill never pushes and never merges.

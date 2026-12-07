# Sub-agent IO Record Schema

> Every sub-agent returns **exactly one** Markdown record. It is the audit trail - the "responsible CTO who reports" made literal.

**Filename:** `records/NN-<scope>-<agent>.md` (zero-padded sequence, so the trail reads in order).

## The brief - a hypothesis the agent can falsify

The record answers a brief, and the brief states a mechanism the orchestrator
has not executed. Write it so the agent can refute it, and read a refutation as
information rather than as the agent getting it wrong. Every brief carries
three parts, in this order:

```markdown
**Goal:** <the outcome, binding>
**Constraints:** <what must stay true - scope, files, bans, budgets - binding>
**Mechanism as belief:** <the orchestrator's current belief about HOW, each
item with the check that would settle it - "bound the client to one attempt,
and assert the attempt count in a test", never "set max_attempts to 1">
```

The agent holds the API, the file and the error message, so it is better placed
than the brief to be right about mechanism. When its evidence contradicts the
brief, the record says so (`status: brief refuted`, below) and the orchestrator
changes the brief AND the ticket's acceptance criteria, not only the code: a
criterion derived from a wrong mechanism fails a correct implementation at
review. Three briefs were refuted by their agents in one real session - a retry
key that counted retries rather than attempts, a shared helper hardened in
place that changed two unrelated production paths, a bucket assumed mesh-only
that also carried documents - and each refutation was cheaper than the defect.

A reviewer's brief adds one line: any finding the reviewer cannot settle from
the diff carries the one command that would confirm or refute it. A conditional
finding costs a command to close; an unhedged wrong one costs an argument or a
change.

## The record

```markdown
---
task: <one line - what this agent was asked to do>
agent: <agent name>
model_used: <model x effort as dispatched + reason in 3-6 words>
effort_used: <low|medium|high|xhigh|max + reason in 3-6 words>
inputs: <exact files / sections / URLs consumed>
date: <YYYY-MM-DD>
status: <complete | partial - reason | brief refuted - the claim, and the evidence that refutes it | failed - reason>
---

## Findings
<the scoped output, in the format the parent expects>

## Sources
- <URL> - <what it supports>   (real quotes < 15 words, one per source; paraphrase the rest)

## Notes for orchestrator
<assumptions made, gaps, anything flagged [UNVERIFIED]>
```

The `## Findings`, `## Sources` and `## Notes for orchestrator` sections are
the shape of a research or explore record (checked as `--kind research`). An implementer record, a reviewer
record and a principles record take the three shapes below: an implementer
record does not need those three sections and carries its own `## Sweep`; a
reviewer record and a principles record have no Sources section.

`status: failed - <reason>` is the record of a dispatch that returned no work,
such as an agent type without the capability the brief needs. mission-flow
Phase 4 stops the phase on it and the orchestrator chooses: re-dispatch,
re-decompose or do it inline. A `partial` hands back work that stands.

**Rules:** one job per agent · minimum context in · no side effects outside scope · if a task needs more than ~2 prior records as input, re-decompose. The parent integrates from records, never from raw sub-agent context.

**Two rules that keep a record a summary rather than a second context:**

- **Cap it at 150 lines.** A record past that is not a summary of the work, it is the work again, and the parent's context pays for it twice. A phase that cannot report inside the cap was scoped too wide.
- **Point, do not characterise.** Name artifacts by path - the diff, the output file, the failing test - rather than describing them. "A whole-file prefilter was added for performance" carries none of the detail that made such a change wrong once; the diff path does. A record that characterises an artifact without giving its path goes back to the agent rather than being integrated.

## The sweep

An implementer record carries `## Sweep`, answered after the code is
written and before the record is returned, while a fix is still cheap. The
brief carries the questions; each gets one verdict and one line of evidence:

- **conventions** - PASS: the repository's idioms held, `REVIEW.md`'s where one exists.
- **security and logging** - PASS: inputs validated, secrets absent from code and logs, failures logged where the operator looks.
- **reuse** - PASS: the counterpart the plan or a search names was used (cite it); when none exists, N/A with the search that found none.
- **purity** - PASS: no hidden side effect, no global state added, each function does what its name says.
- **coverage** - PASS: the plan's planted bug fired red, read by name from the output, as mission-flow Phase 4 requires (Prove the red actually fired).

Verdicts: **PASS**, **PARTIAL** (the line says which part does not hold),
**GAP**, or **N/A** (the line says why the property has no surface in this
unit, with the file:line or command that shows it). A verdict's evidence is a
file:line or a command's output; a PASS with neither is a GAP by definition.
The block closes with `NOT VERIFIED: <what, and why>`, or `NOT VERIFIED: none`.

```markdown
## Sweep
- conventions: <PASS|PARTIAL|GAP|N/A> - <evidence>
- security and logging: <PASS|PARTIAL|GAP|N/A> - <evidence>
- reuse: <PASS|PARTIAL|GAP|N/A> - <evidence>
- purity: <PASS|PARTIAL|GAP|N/A> - <evidence>
- coverage: <PASS|PARTIAL|GAP|N/A> - <evidence>

NOT VERIFIED: <what, and why | none>
```

## The implementer record

An implementer's record keeps the common frontmatter and takes the sections
the implement brief asks for, so the parent reads what was done, what proves it
and what is left.

```markdown
---
<frontmatter as every record>
---
## Summary
<what was built, named by path: the files, the branch>
## Commits
- <hash> <subject>   (`none` when the unit made no commit)
## Evidence
<the commands' literal output, every exit status on the command's own line>
## Sweep
<the block in The sweep, above>
## Decisions
<brief refutations and choices, each with the pointer to its evidence>
## Open
<gaps, [UNVERIFIED] items, anything the orchestrator must settle>
```

## The reviewer record

A correctness reviewer's record splits `## Findings` into the stances its
brief assigned, from the four the review template names, as `###` headings,
not `##` sections: the orchestrator reads `## Findings` first, and the fence
above already names it. The pre-mortem paragraph sits after the stances and
before the verdict.

```markdown
---
<frontmatter as every record>
---
## Findings
<only the stance headings the brief assigned; all four shown>
### The operator at 2am
- <blocking|should-fix|nit> · <file:line> · <what> · <the fix>
### The attacker
- <severity> · <file:line> · <what> · <the fix>
### The next maintainer
- <severity> · <file:line> · <what> · <the fix>
### The skeptic
- <severity> · <file:line> · <what> · <the fix>

## Pre-mortem
<one paragraph: the incident this change causes, written as if it already
happened, naming the line of the diff it points at>

## Verdict
<approve | request changes> - <one line>

## Notes for orchestrator
<assumptions, gaps, [UNVERIFIED]; a finding the diff cannot settle carries the
one command that would confirm or refute it>
```

A finding appears once, under the stance that found it. A stance with nothing
to add names what it checked, the question asked or the file:line read. A
reviewer carrying two stances writes those two headings. The principles pass, a
risk-triggered lens and a specialty lens keep their own records, the shape in
The principles record, below.

## The principles record

The principles pass, a specialty lens and a security lens take this shape: a
verdict on the change against the principles or the lens the brief names, with
no stances and no pre-mortem.

```markdown
---
<frontmatter as every record>
---
## Findings
- <principle or lens> · <applies|not applicable> · <file:line> · <what, and the fix>

## Verdict
<approve | request changes> - <one line>

## Notes for orchestrator
<assumptions, gaps, [UNVERIFIED]; a finding the diff cannot settle carries the
one command that would confirm or refute it>
```

A principle that does not apply says so in one line rather than being omitted,
so the record shows it was asked. A record without stance headings is read as a
principles record when `tools/record-check.sh` infers the kind.

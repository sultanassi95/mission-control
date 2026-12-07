---
task: MC-206 current-state exploration of the record checker's kinds
agent: general-purpose
model_used: worker model x medium - a read-only mapping of one script
effort_used: medium
inputs: tools/record-check.py (whole); framework/kit/_record-schema.md 37-70; tools/README.md 380-415
date: 2026-12-07
status: complete
---
## Findings

| item | where | state |
|---|---|---|
| kinds the checker knows | tools/record-check.py:25 | three: implementer, reviewer, principles |
| the common fence | framework/kit/_record-schema.md:50 | Findings, Sources, Notes for orchestrator |
| how a record in the common fence is read | tools/record-check.py:88 | inferred as principles |

- The common fence is the shape of a research or explore record, and no kind of the checker is named for it.

## Sources
- tools/record-check.py:25 - the KINDS tuple lists three kinds
- framework/kit/_record-schema.md:60 - names the three sections as a research or explore record

## Notes for orchestrator
[UNVERIFIED] whether any dispatch in the epic besides the exploration records used this shape.

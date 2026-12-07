---
task: MC-206 review through the four stances (the method's first run)
agent: feature-dev:code-reviewer
model_used: worker model x high - doctrine text in Phase 5 and a record shape
effort_used: high
inputs: diff.patch; mission-flow SKILL.md 915-1127; _record-schema.md 1-129; _review.template.md 40-84; REVIEW.md 80-147; CHANGELOG 1-26; MC-205 records/02; MC-206 plan.md and records/01; MC-193.12
date: 2026-12-07
status: complete
---
## Findings
### The operator at 2am
- should-fix · SKILL.md:1007-1010 · the carrier rule keyed on line count while the table it defers to also keys on kind of change (a 300-line cross-cutting diff: the table says 3-5 angles, the paragraph said one reviewer), so the fan-out could be counted two ways. APPLIED (polish): the table picks the band, the band picks the carrier; no restated numbers.
- should-fix · SKILL.md:1010-1013, schema :128-129 · no bounce-back for a reviewer record missing a stance or the pre-mortem, and "nothing to add" could not fail. APPLIED (polish): back once for that section, bounded like the sweep; the one line names what the stance checked.
### The attacker
- Nothing to add: doctrine text with no input or trust path; the feed sentence and the risk clause together keep the security lens beside the attacker stance.
### The next maintainer
- should-fix · the brief (MC-193.12) and plan lines still said "ends with" and "last" for the pre-mortem. APPLIED (orchestrator): all reconciled to "after the stances, before the verdict".
- should-fix · schema :129 · a specialty lens's record shape unsaid, and which two stances each second-band reviewer takes. APPLIED (polish): specialty lenses keep their own record; the correctness reviewer takes the operator and the skeptic, the specialty reviewer the attacker and the next maintainer.
- nit · the four half-line questions copied the template's bullets and drifted at birth. APPLIED (polish): names only, the template owns the questions.
- nit · two schema lines wrapped at 118 columns. APPLIED (polish): 80.
### The skeptic
- blocking · the declared terminal assertion's `grep -n 'pre-mortem'` is case-sensitive and the schema held only `## Pre-mortem`; the command passed on SKILL.md alone. APPLIED (polish): the schema prose says "pre-mortem" once; the ticket logs the swap the implementer made without logging it.
- should-fix · the planted bug (`grep -c` of a word anywhere in the file) proves a word, not a section; a vacuous variant reads 1 with the heading gone. APPLIED (polish): anchored on `^## Pre-mortem$` between Findings and Verdict, the vacuous variant shown. The dash check's control piped a literal, not the range. APPLIED: the diff's byte count beside the result.
- "adds no reviewer beyond it" was true only as 4 inside 3-5 and narrowed the band. APPLIED: the phrase is gone with the numbers.
## Pre-mortem
A 280-line change rewired the console guard across three layers. The orchestrator read "under about 500 lines one reviewer carries all four", stated one agent and dispatched one reviewer; the table would have sent three to five angles for a cross-cutting change. Three of the four stance sections said "nothing to add", and the cross-layer regression only a dedicated operator pass would have traced shipped.
## Verdict
request changes - the declared assertion could not find the pre-mortem in the schema, and the carrier keyed on lines where the table keys on kind; both fixed in the polish.
## Notes for orchestrator
- This record carried no principles pass; the schema requires it as its own record. Dispatched separately on the polished diff (records/03).
- The "130-line cap" was the orchestrator's dispatch wording, not a rule in any file.

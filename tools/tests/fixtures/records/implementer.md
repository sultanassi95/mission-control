---
task: MC-205 implement the sweep, then the review polish
agent: general-purpose
model_used: worker model x high - a contract in the schema and two sentences in mission-flow
effort_used: high
inputs: MC-205 plan.md; MC-193.11 fragment brief; framework/kit/_record-schema.md; .claude/skills/mission-flow/SKILL.md (Phase 4 brief and merge-back paragraphs, Phase 5 opening); CHANGELOG.md:1-24; REVIEW.md; the coordinator's polish list
date: 2026-12-07
status: complete
---

## Summary

Worktree `.worktrees/mc-205-u1`, branch `feat/mc-205-implement-sweep-u1`, two commits (below). State after the polish:

1. `framework/kit/_record-schema.md`: `## Sweep` in the record shape (:59-60); `## The sweep` at :70-97, after the record rules: the five questions (:76-80), four verdicts and the evidence rule (:82-86), the block's literal shape (:88-97). 97 lines.
2. `.claude/skills/mission-flow/SKILL.md:835-838`: Phase 4's brief carries the schema's sweep questions; the record answers them as that section defines.
3. `.claude/skills/mission-flow/SKILL.md:840-845`: the merge-back takes a record only with the sweep block, sends one without it back to its implementer once for the block alone, and reads a PASS with no file:line or command output as a GAP.
4. `.claude/skills/mission-flow/SKILL.md:931-936`: Phase 5's third clause, the bounded backstop: an implement record that reached the phase without the block goes back once; a second fails the gate.
5. `CHANGELOG.md:9-18`: the MC-205 entry carries `(latest)`; the MC-204 entry (:19) does not.

## Evidence

```
grep -c '^## The sweep': schema 1, SKILL.md 0
grep -c 'without the sweep block' SKILL.md -> 1 (Phase 5, :934); grep -c 'five' schema -> 0
check-refs: CHECK-REFS CLEAN: 436 references checked, all resolve.   rc=0
check-ignores: CHECK-IGNORES CLEAN: 27 must-ignore, 19 must-track, 231 tracked file(s) verified.   rc=0
leak-sweep promote: LEAK-SWEEP CLEAN: 0 hits across 215 file(s) ... PrivateTerms=34   rc=0
bun test tools/tests/skill-coverage.test.ts: 2 pass, 0 fail   rc=0
dash check on git diff epic/mc-193-next-level-inception: 0 lines
```
Planted bug (the Phase 5 clause deleted, on a scratchpad copy, lines 934-936 of SKILL.md): `grep -c 'sweep'` read 6 on the copy and 7 on the file, and `grep -c 'a second record without it fails the gate'` read 0 on the copy, so the edit applied.

## Decisions

- Phase 5's "two gating checks" were one prose sentence, not a numbered pair; the third clause matches that shape.
- The plan's "1 instead of 2" count did not match the file; the lower-then-higher pair is the proof.
- Line anchors in the plan moved after MC-204.
- The schema is 97 lines, over my first 90-line target: the polish asked for an 80-column wrap, a blank before `NOT VERIFIED:` and a split heading, each adding lines.

## Commits

- e444898 feat(mc-205): the implement brief carries a five-question sweep and Phase 5 integrates only a record that answers it
- 679739f fix(mc-205): the sweep gate sits at merge-back, verdicts gain N/A, and the coverage and reuse questions match the plan template
No push, no trailer.

## Open

- MC-206's record is the first the new gate will meet; no live flow run has used the text.
- The 80-column wrap covers the section's prose; the five question bullets stay one line each, as in the schema's rules.

## Polish

Applied all eleven points. Schema: four verdicts (N/A with its reason and evidence), the coverage and reuse lines as given, "five" dropped from the prose (`grep -c five` is 0), a blank line before `NOT VERIFIED:`, `## Sweep` and its note on separate lines in the record shape, the section moved after the rules and wrapped near 80 columns. mission-flow: Phase 4's brief sentence has no count and no copied verdict list; the gate sits at the merge-back sentence; Phase 5 is the bounded backstop. One wrap fix: the Phase 5 clause was reflowed so "without the sweep block" is on one line, which makes the expected grep count of 1 true. CHANGELOG says the schema gains The sweep and implementer records end with `## Sweep`, no count.

## Sweep
- conventions: PASS - no em or en dash in the diff (dash check 0 lines); REVIEW.md's check-refs, check-ignores and skill-coverage commands green (rc=0 each); entry order at CHANGELOG.md:9,19
- security and logging: N/A - text-only change with no input, secret or failure path; the diff touches only `framework/kit/_record-schema.md`, `.claude/skills/mission-flow/SKILL.md` and `CHANGELOG.md` (`git diff --stat epic/mc-193-next-level-inception..HEAD`), and leak-sweep promote read 0 hits
- reuse: PASS - Phase 5's clause extends the existing gating sentence (SKILL.md:931-936) and the merge-back clause the existing merge sentence (:840-845) instead of adding a list; the block is defined once, in the schema (:70)
- purity: N/A - no function or state exists in this unit; the diff holds three markdown files (`git diff --stat epic/mc-193-next-level-inception..HEAD`)
- coverage: PASS - the plan's planted bug, the Phase 5 clause left out, fired red by name: `grep -c 'sweep'` read 6 on the edited copy and 7 on SKILL.md, and `grep -c 'a second record without it fails the gate'` read 0 on the copy
NOT VERIFIED: Phase 4 refusing a record without the block in a live run, and MC-206's record carrying it, because no flow run has used the new text yet

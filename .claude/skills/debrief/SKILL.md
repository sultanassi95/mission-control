---
name: debrief
description: >-
  The evening wind-down (~15 minutes): roll up what actually happened into
  each touched project's progress.md, rewrite the daily pointer for
  tomorrow, surface founder-gated items, then capture the session's
  lessons by invoking learn-from-session as the final step. Use whenever
  the founder types /debrief, says "wrap up the day", "handoff", "end of
  day", or is about to leave the session after real work happened.
---

# Debrief

Continuity is part of done (`framework/learning-seed/04-continuity-is-part-of-done.md`).
The debrief is the hygiene tail that lets tomorrow's cold session resume
in seconds - run it as a literal checklist, self-triggered, never waiting
to be audited.

## Scope

`--front <name>` / `--project <name>`. **Scoped:** update ONLY that
slice - its task states + boards, its `progress.md`, its hub Status
block (max 5 lines), its one-line board row. A scoped debrief NEVER
touches `daily/today.md`: the day's consolidating debrief owns it. This
is also the concurrent-sessions convention - parallel per-front sessions
each run their scoped debrief; the last (or a dedicated) session runs
the unscoped one. **Unscoped (default):** the consolidating debrief -
all touched slices, then the `today.md` rewrite.

**Dials:** `--spend lean` = task states + the pointer only · `standard`
(default) = the full checklist · `deep` = adds the product-docs refresh
sweep and week context. `--verbosity` per the universal grammar - but
Step 4 (lessons) and the caps are discipline, never skipped at any tier.

## Step 1 - Roll up state (per touched front)

When Controllers are staffed (the mission-fleet plugin loaded), read the fleet
first: `/console list`, then `/console loops <CALL-SIGN>` for each staffed
console's last status. A front a Controller worked counts as touched, and its
status (shipped, next, blocked on you) goes into that front's `progress.md`
below with the rest. Flight writes these files; a Controller never does.

For each project this session touched, append to its `progress.md`:
- what moved (with the literal evidence: test counts, gate outputs, PR
  links - claims carry receipts),
- what is now next,
- anything deferred, with the reason.

Three persistence layers, three jobs - do not flatten them:
- **State** goes to `progress.md` (this step).
- **Method** goes to `learning/` (Step 4).
- **Product docs**: if this session changed what a README or overview
  claims (a feature landed, a design phase closed), update the doc NOW - a
  stale entry-point doc actively misleads.

Then the front-facing surfaces, to their caps: the hub's `## Status`
block (max 5 lines - the front's narrative lives HERE, not on the board)
and the front's one-line row in `trackers/fronts.md`.

## Step 2 - Update the queues + rewrite the daily pointer

Tasks touched this session get their states updated (started =
`in-progress`, stuck = `blocked` with the reason, PR opened = `review`,
merged = `done`) and the affected `_board.md`s regenerated - the queue a
cold session reads tomorrow must be true tonight.

**Sync the tracker, not just the conversation and local files.** The
roll-up must leave the SOURCE-OF-TRUTH tracker true - a debrief that only
tidies `progress.md` and `today.md` while the tracker still reads
yesterday's state has not landed continuity. For each front touched:
- **Jira / GitHub Issues fronts:** confirm every ticket touched this
  session is in the right state (in-progress / in-review / done), its PR
  link is posted on the ticket, and any scope that changed mid-session is
  reflected in the ticket description. A ticket still reading "To Do" for
  work now in review is a stale artifact a teammate or a cold session will
  act on wrongly. mission-flow syncs this per ticket as it goes; the
  debrief is the BACKSTOP that catches whatever a mid-session interruption,
  an added-scope request, or a manual step left un-synced. Reconcile it now
  (read the ticket, transition/comment as needed), don't assume it is
  current.
- **Native-board fronts:** the `tasks/_board.md` regeneration above IS the
  tracker - no separate system to reconcile.

`_command/daily/today.md` gets rewritten (not appended): tomorrow's next
action per front + the standing objective, referencing task ids. It is a
pointer, not a log. If the board (`trackers/fronts.md`) drifted from
reality today, fix its rows in the same pass.

## Step 3 - Surface founder-gated items

List, in one short block, everything that now waits on the founder: a PR
to review, a credential to rotate, a decision to make, a payment gate, and
every open question and to-do in `/console poll` (with its call sign) when Controllers
are staffed.
These items go at the TOP of `today.md` under a "Founder-gated" heading,
**each carrying its date**, so they cannot silently rot (`/retro` flags
any older than two weeks). Scoped debriefs hold their gated items in the
hub Status block instead; the consolidating debrief lifts them into
`today.md`.

## Step 4 - Capture the lessons (mandatory final step)

Invoke `/learn-from-session`. It scans the session, runs every candidate
through its 8-rule critique gate, and routes survivors to the right store
(session memory vs `_command/learning/`). Before it runs, gather the day's
DURABLE candidates: each mission-flow run appends its lesson-candidate
one-liners to its plan's Lesson candidates section, `plan.md` in the ticket
folder (the chat report does not survive compaction), so read the plans of
today's touched ticket folders, and the evidence log of a ticket that
predates the plan, and feed those candidates into the same critique gate - they get no special
treatment and die by default if the gate rejects them. The debrief is not
complete until it has run and reported.

## Step 5 - Close

One line back to the founder: the campsite is clean, tomorrow starts at
`today.md`, and anything founder-gated is named. Nothing else - the
debrief's value is that it is short.

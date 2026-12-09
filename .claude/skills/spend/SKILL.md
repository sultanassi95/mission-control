---
name: spend
description: >-
  The token-economy report: tallies which model x effort did which task -
  from the session's dispatch records - flags violations of the routing
  doctrine (frontier models on mechanical work, un-sized fan-outs), states
  the burn honestly, and ends with one routing adjustment to adopt. Use
  whenever the founder types /spend, asks "what did this session cost",
  "where did the tokens go", or at the end of a heavy multi-agent day.
---

# Spend

Cost discipline is doctrine (`framework/routing-grid.md`: "token economy
is a tracked metric"). This skill is the meter. It reads the records the
doctrine already requires - every dispatch record carries its model x
effort dials per `framework/kit/_record-schema.md` - and reports what the
work actually cost in routing terms.

## Scope

`--front <name>`: tally only dispatches attributable to that front (by
the identity header on each record). Unscoped (default): everything.

`--week`: the week's records and progress entries rather than only this
session (Step 1).

## Step 1 - Gather the evidence

- This session's dispatches: every sub-agent or review fan-out visible in
  the session, with its model, effort (where known), and task.
- For a `--week` scope: the week's records and progress entries that name
  dispatches.
- A staffed Controller's back room, where the console fleet ran: the
  back-room budget granted at `/console staff` bounds how many sub-agents it
  may have in flight, `/console list` shows the model each console's last
  request ran on, and `_command/fleet/audit.log` holds the staff, retune and
  budget-denied lines.
- **The token ledger, first.** Run `node tools/token-ledger.mjs <session id | log path>`
  (no argument reads `CLAUDE_CODE_SESSION_ID`). It reads the session's own log,
  the main thread and its subagents, and prints per model the input, output,
  cache creation and cache read tokens (cache read on its own line) and the USD
  from `tools/token-ledger.prices.json`. The token counts are the API's own and
  outrank every estimate below. The USD is a figure that can understate: it
  prices 1 hour cache writes at the 5 minute rate and applies no fast mode or
  regional multiplier, so quote it as "at least" and say so. It exits 1 and
  prints a line that names why when the figure is partial: `UNPRICED:` (no
  rate for a model: give its tokens, never a dollar figure for it),
  `INCOMPLETE:` (calls whose usage block was missing a field) or `SKIPPED:`
  (lines or files not read). A partial total is not the session's total, and
  the report says so. A `WARN:` line, or `STALE` on the `Prices:` line, means
  the rates are over 90 days old and need re-reading from their source before
  the USD is quoted as current. For a `--week` scope run it once per session.
- **Measured usage, when the spend recorder is loaded** (`tools/mods/spend-recorder`):
  call its `spend` tool. It returns this session's table, one line per agent
  (the main session and each subagent, labelled by the description it was
  started with): model, effort, calls, and input, cache-read, cache-write and
  output tokens. `--sessions` gives one line per recent session for a
  `--week` scope. These are the API's own counts, so they outrank every
  estimate below. When the ledger ran, take the USD from it, and when its
  figures and the recorder's disagree, report both and quote the ledger; when
  it did not run, price them with the model ladder in
  `_command/CONSTITUTION.local.md` section 2 (per MTok, input and output),
  cache reads and writes at the input rate unless that ladder says otherwise,
  and say which rate was used. Calls made before the recorder loaded are not
  in it: say so when the session started earlier.
- Harness-reported token usage where the environment surfaces it (usage
  panels, transcript reports). Never invent numbers: if only rough
  estimates are possible, label them as estimates.

**If records are missing their dials, that IS the finding** - report the
gap first; a spend report cannot be better than its records.

## Step 2 - The tally

One table: task, model x effort used, roughly proportional weight
(the ledger's tokens and USD when it ran, else the recorder's measured tokens
and their price, else tokens where known, else S/M/L), and the `framework/roles.md` preset for that task
class. Each row says whether its numbers are measured or estimated.

## Step 3 - Flag the mismatches

- **Over-routing:** frontier model or high effort on mechanical work
  (transcription, copying, reformatting, simple fixes).
- **Un-sized fan-outs:** any parallel batch that ran without a stated
  N x model x effort and an explicit go - a doctrine violation regardless
  of outcome.
- **Under-routing that cost a retry:** a cheap dispatch that failed and
  was re-run higher - honest to report, since the retry doubles the price.
- **Escalations without evidence:** re-runs on a bigger model where the
  smaller output had not actually failed.

State the burn plainly. No soft-pedaling: "roughly 60 percent of today's
tokens went to review fan-out on small diffs" is the sentence the founder
needs, not "usage was somewhat elevated."

## Step 4 - One adjustment

End with exactly ONE routing adjustment to adopt (not five) - the change
with the biggest expected saving, worded as a rule the founder can approve
into practice (and, if it keeps proving out, promote via
`/promote-learnings`). One adjustment per report keeps the dial-turning
deliberate.

## Epic runs aggregate per child

An epic run writes one set of dispatch records per CHILD, all on one branch.
Report it as a per-child table (child key, model x effort, tokens) plus the
epic total, so an expensive child is visible rather than averaged away. The
no-invented-numbers rule is unchanged: where the harness surfaced nothing, say
so for that child rather than estimating it.

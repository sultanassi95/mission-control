# The Skills - Mission Control's rituals, installable

```mermaid
flowchart LR
  subgraph DAY["a working day"]
    B["/briefing<br/>morning · lock the day"] --> W["/mission-flow · /triage<br/>the work itself"]
    W -.->|too big for one ticket| E["/epic-flow<br/>plan · lock · run children"]
    E -.->|one child at a time| W
    PF["/product-flow<br/>idea to launch"] -.->|each epic| E
    PN["/plan<br/>a plan before a ticket"] -.->|then the ticket| W
    DS["/design-new · /design-review<br/>called for UI-shaped work"] -.-> W
    CN["/console<br/>Controllers per front"] -.->|runs flows in parallel| W
    W --> SU["/standup<br/>paste-ready report"]
    W --> D["/debrief<br/>evening · campsite clean"]
  end
  D -->|invokes| LS["/learn-from-session"]
  R["/retro<br/>Friday · close the week"] --> LS
  LS -.->|reinforced lessons| PL["/promote-learnings<br/>into standing rules"]
  P["/preflight · /spend<br/>on demand"] -.- DAY
```

Twenty-nine skills, six groups - each maps to a ritual a real engineering
lead already runs. None overlaps another's job. The portfolio-wide ones
take `--front <name>` / `--project <name>` scope flags: unscoped keeps
the whole-portfolio default; scoped invocations read and write only that
slice (which is also how parallel per-front sessions coexist - see the
concurrency convention in `framework/continuity-stack.md`).

## Universal dials

Three dials any varying skill accepts, resolved by precedence (the flag >
your standing preference in `CONSTITUTION.local.md` > the framework
default):

- **`--spend <lean | standard | deep>`** - how much the invocation may
  COST. Each skill's SKILL.md defines what its tiers buy; at `lean`,
  sub-agent dispatches also step one routing tier down (always within
  your ceilings - the flag can spend less than your posture, never more
  than your caps). Your liftoff cost posture sets the standing default
  (frugal = lean, balanced = standard). Not to be confused with
  **`/spend`**, the skill: that is the METER (retrospective, reads the
  records); `--spend` is the DIAL (prospective, sets one invocation's
  posture).
- **`--thinking <low | medium | high | xhigh | max>`** - how HARD the agent
  reasons about the judgments inside one invocation. The vocabulary is
  the routing grid's effort dial on purpose - one dial, one vocabulary.
  Three real effects, one honest limit: it sets deliberation depth in
  the running session (alternatives enumerated and self-checked at
  `high`+; the direct path at `low` - stepping DOWN on mechanical work
  is where savings hide), it sets the literal effort on any sub-agent
  the invocation dispatches, and each skill's default comes from
  `framework/roles.md`'s preset for its work class. The limit: it cannot
  re-dial the harness's own session effort - a large mismatch is
  surfaced in one line, never silently fought. Taken by the judgment-set
  skills only; `low` thins deliberation, never discipline.
- **`--verbosity <quiet | normal | narrated>`** - how much the agent
  TALKS in conversation. `quiet`: only STOP gates, decision-changing
  findings, and the final report. `normal` (default): brief status at
  direction changes - rigor, delivered invisibly. `narrated`:
  step-by-step commentary, built for your first week; costs more and
  says so. Verbosity shapes narration, NEVER discipline: gate
  artifacts, evidence pastes, and reports are exempt at every tier.
  Your standing default is captured at liftoff (the how-you-talk
  question) and applies to plain sessions too.

| Group | Skill | One line | When |
|---|---|---|---|
| **Cadence** | `briefing` | Read the board, report state per front, lock today's ONE objective | every morning |
| | `debrief` | Roll up progress, rewrite the pointer, surface founder-gated items, capture lessons | every evening |
| | `retro` | Shipped / live / stuck per front, scoreboard, week-scale lessons, next week locked | Fridays |
| **Delivery** | `mission-flow` | One ticket to a checks-green PR: the fixed playbook, Phase 0 to 8 (Jira, GitHub Issues, or the native task board) | per work item |
| | `plan` | One plan in a plain session, from the plan template: size, evidence from the repo (a read-only explorer for M and L), approaches and the decision, test plan, pre-mortem; written to the front's `plans/`, no ticket, no branch, no git | before a ticket exists, when a thought needs a plan |
| | `product-flow` | A product from an idea to launch: frame, research, define, design, architect, then each epic via epic-flow, verify, deploy, beta, launch; five founder gates, at irreversibility, money and the design; `--learn` weeks later | an idea, a vision or a problem to build for |
| | `fleet` | Flight's fleet, run with `/console`: staff kept-alive Controllers, any number per front or project, call and retune it, keep the poll of the questions and to-dos it leaves you, stand it down; the Mission Control App drives the same. Needs the `mission-fleet` mod loaded | when work runs on several fronts at once |
| | `share` | Shares one file on this Mac with the Mission Control App so it opens from the phone (`--list`, `--revoke <path>`); nothing is shared by default | to read a report, research or a screenshot on the phone |
| | `epic-flow` | Work too big for one ticket: gated stages E0-E6 plan it into decoupled fragments behind a founder-locked tree, E7 runs each fragment as a mission-flow child - one squashed commit each - and E8 closes with one epic PR | when the shape is several tickets |
| | `triage` | Messy inbox to per-project task boards, one table, STOP-gated | when items pile up |
| | `log-deviation` | Canonical register row + body, logged BEFORE the fix | on any drift from plan |
| | `standup` | Paste-ready standup for Slack / Jira / WhatsApp | end of day |
| **Learning** | `learn-from-session` | Session lessons through an 8-rule critique gate into the right store | at debrief, or anytime |
| | `promote-learnings` | Reinforced lessons drafted into standing rules, founder-gated | periodically |
| **Portfolio** | `new-front` | Detect-first onboarding of a new project: hub, spokes, board row | new project |
| | `retire-front` | Founder-gated archive of a finished front: history intact, rotation cleared | engagement ends |
| | `map-front` | Dependency graph per front at chosen depth (`--depth 1|2|3`); feeds mission-flow's blast radius | intersecting projects |
| | `preflight` | Instance health check + cold-read proof + size-cap enforcement | after pulls / changes |
| | `spend` | The token-economy meter: model x effort tally, doctrine violations, one adjustment | heavy days |
| | `compliance-ref` | Binds a per-front profile - which standards apply, which collector samples the evidence - that mission-flow's review, verify and PR steps then read | once per front with obligations |
| | `standards-adopt` | Derive a repository's REVIEW.md from its code: check commands, idioms and review questions, each sourced to a file:line, gaps named; writes at the root only where the repo is yours, else a proposal | existing repo with no REVIEW.md |
| **Docs** | `as-built` | Promote a done+verified plan into a living doc; retire the plan | feature ships |
| | `doc-voice` | Neutral professional register pass; removes AI tells and process leakage | before a doc ships |
| | `adr` | Decision record: context, decision, alternatives rejected, consequences | decisions |
| | `docs-viewer` | Live local docs browser with Mermaid rendered as diagrams | anytime (needs Node) |
| **Design** | `design-new` | A product from scratch, web or mobile, under the design standard; comp mode for one new view | new product · called by the flows for a new view |
| | `design-adopt` | Derive a front's DESIGN.md from its code, ratchet it at today's counts, list the gaps; change mode for a token or component | existing product · called when a UI front has no DESIGN.md |
| | `design-review` | Product, proposal, diff or whole epic against the standard; every finding names its source and element | reviews · called as the design lens and at epic close |
| | `design-artifact` | Pages, decks and reports for the founder, a team or a client, on the product's own system | deliverables · never automatic |

## Install

Nothing to install: these skills live at `.claude/skills/` inside the
repo, so the harness discovers them the moment you clone, and
`git pull upstream main` updates them in place - no stale copies.

Want them in ALL your projects, not just this portfolio? Copy the
folders to `~/.claude/skills/` (and re-copy after doctrine pulls, since
global copies do not auto-update).

`fleet` is the one exception: the `/console` commands it describes come from
the `mission-fleet` mod (`tools/mods/mission-fleet`, with the local app in
`tools/app`), which must be loaded into the session. How to load it, and the
app, are in `tools/README.md`. Never name a skill `console`, here or in
`~/.claude/skills/`: the engine gives the name to the skill and refuses the
mod's command, and a typed `/console` can then load the skill's text instead
of running.

Invoke as `/<name>` (e.g. `/briefing`). Skills are plain markdown - read
any `SKILL.md` to see exactly what it will do before you run it. Name
collision with your global `~/.claude/skills`? Inside this portfolio the
project-scoped copies win (most specific wins).

## The authority note

`mission-flow` carries a scoped git grant: one invocation authorizes
commit + push + PR creation for that one ticket, expiring when the PR
opens. `epic-flow`'s lock, or its `--auto` invocation, carries the same
grant for the epic branch alone: landing each child as one squashed commit,
pushing that branch, and opening the epic PR, never merging it into the base.
`product-flow` grants only what each of its five gates writes into its pack:
the blueprint gate grants creating the product's repo, committing its
skeleton, and running each epic stacked on the one before, each with its own
PR that the founder merges; the deploy and go-public gates grant the deploy
and the launch steps. It never merges a PR, and nothing is ever posted, sent
or paid on the founder's behalf.
A Controller, staffed by Flight with `/console staff`, may commit, push its
own feature branches and open PRs inside its scope. It never merges a PR,
never pushes a base or deploy branch, never force-pushes and never stashes;
the mission-fleet guard refuses those calls
(`tools/mods/mission-fleet/hooks/controller.ts`, `guards.ts`).
Every other skill observes the standing default: no git writes
unless the founder asks in the moment. Skills that write files
(`triage`, `as-built`, `promote-learnings`, `retire-front`) carry their
own STOP gates.

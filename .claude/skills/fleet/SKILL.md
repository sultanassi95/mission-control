---
name: fleet
description: >-
  Flight's console fleet: staff a kept-alive Controller for one front or
  project, call it, retune its model and effort, ask the founder the
  questions it raises and relay the to-dos it leaves, and stand it down - from the
  terminal or the Mission Control App. Use whenever the founder asks to put an
  agent on a front or project, to check on or redirect one, or to answer a
  Controller's question. The commands are /console,
  which the mission-fleet mod (tools/mods/mission-fleet) adds, so the mod
  must be loaded in the session.
---

# Fleet

This skill is the guide to the `/console` commands. They belong to the
mission-fleet mod, so the skill carries a different name: a skill named
`console` would take `/console` from the mod, and a typed command could then
load this text instead of running.

The orchestrator session is **Flight**. Each **Controller** owns one front or
one project of a front, staffed on a **console** with a call sign. A
Controller's own sub-agents are its **back room**; messages between them are
the **loops**; whatever needs the founder Flight asks as **its own question**
(AskUserQuestion), one per decision with the options the Controller wrote,
and each action only the founder can take is a **to-do** in Flight; the
**Mission Control App** is the Front Room (the console's own name for it).

```mermaid
flowchart LR
  F[Flight] -->|/console staff| C[Controller]
  C --> B[back room]
  C -->|status check| L[loops]
  L -->|decisions| Q[queue: 4 at a time, urgent first]
  Q -->|when Flight is idle: one prompt| F
  F -->|AskUserQuestion, header = id| U[founder, in the app or at the Mac]
  U -->|the pick| M[mod]
  M -->|delivers it| C
  L -->|to-dos| T[to-do cards in Flight]
  T -->|Done| C
  A[Front Room app] -->|prompt with a one-time code| F
  F -->|fleet, questions, to-dos, loops| A
```

## Commands (the console tool takes the same arguments, plus `--code <code>` when the app relays one)

| Command | What it does |
|---|---|
| `/console staff <front> [--project <p>] [--name <label>] [--model <alias\|alias@generation\|full id>] [--effort low\|medium\|high\|xhigh\|max] [--budget <n>] [--cwd <dir>]` | starts a Controller as the `mission-fleet:controller` agent type, in its scope's repo directory (or `--cwd`), with a staffing order naming the hub, spokes, progress log and back-room budget; `--budget` is a whole number from 0 to 20, default 4. Any number of Controllers can hold one front or project: `--name swd-05` gives `<FRONT>[-<PROJECT>]-SWD-05` (letters, digits, - and _, 1 to 24 characters, starting with a letter or digit), and with no `--name` the plain sign is taken when free, else the lowest free `-2`, `-3`. A sign a staffed Controller holds is refused, and so is a front console's `--name` that reads as one of its projects' signs, or a sign another front or project has ever held (the numbering skips such signs too). When others hold the same scope, the staffing order names them. Advisories held for a front go to the first Controller staffed on it; a Tell them answered while several are staffed reaches each. A bare alias leaves the id to the engine at staff, and any other form (`opus@5`, a full id) is resolved against the table of known ids and refused, with the allowed forms named, when it is not in it |
| `/console list` | the fleet: state, the model its last request ran on, type, scope |
| `/console call <sign> <message>` | a message to one Controller, taken whole: words that start with two dashes and new lines reach it as written; its answer comes back as a status check. A call never closes a question or to-do, even one it names by id: `/console answer <id>` does |
| `/console retune <sign> <alias\|alias@generation\|full id\|-> [<effort>]` | changes model and effort from the Controller's next request |
| `/console poll` · `/console loops [<sign>]` | what waits on the founder, each open question with its numbered options and each to-do (read-only; Flight asks the questions), then a separate `For Flight` block for the engineering questions and `flight:` to-dos Flight decides itself; recent traffic. One item per thing: a report that lists again a question or to-do the founder answered, checked off or dismissed in the last 14 days (the same words from the same agent; an old id named in a new line does not count) opens nothing and logs `repeat <id>`; when its Controller was never told how it closed, the fleet relays `tell <id>` to Flight once per report (`; relayed tell` on the line). The poll lists each item closed but not yet told as `closed, <SIGN> not yet told: <id> <title>` |
| `/console done <id>` | checks off a to-do and tells the Controller that left it. The founder may check off any to-do; Flight's tool only a `flight:` or `engineering:` one (anything else is refused with a pointer to the founder), and the audit line carries `by Flight` |
| `/console dismiss-gate <id>` | **the founder's alone**: closes a question or to-do that no longer matters and tells its Controller to drop it; the app's Dismiss closes the card at once and sends that message through Flight as `tell <id>` |
| `/console tell <id>` | **the founder's alone** (or relayed with a one-time code): sends a closed item's outcome to the agent that raised it while its console is staffed, once (audit `told <id> <SIGN>: <state>`, or `told <id> NOT told: <reason>`); idempotent: an item already told answers so |
| `/console answer <n\|text>[ \| <n\|text>]` · `/console answer <id> <n\|text>` | answers a question Flight sent to the app, from the Mac (an option number or free text, ` \| ` between several questions); a Controller's question is answered this way too. With an id, answers that open question wherever it waits: on Flight's screen it is that question's answer, otherwise it is recorded and sent to its Controller at once (an option label, then its number, else words). The id form is the only way to close an item by id; An answer Flight types itself is Flight's: on an engineering item the audit carries `by Flight`, on a founder item `by Flight, reporting the founder's words`; otherwise it carries `by founder`. An unknown id, an id with no answer, and an advisory's id are refused |
| `/console stand-down <sign>` | asks the Controller for a dated handoff to the front's progress log, headed with its call sign so two Controllers on one front never write the same one, and lists it stood down as soon as the request is delivered; the Controller writes the handoff, reports it and ends |
| `/console dismiss <sign>` | the end, nothing written (tests, or no work done) |
| `/console app [<name>\|stop]` | **the founder's alone**: starts this session's Front Room on 127.0.0.1 under `<name>` (no name: the profile's name), one app per named session; it comes back by itself after the server dies, a plugin reload or a crash, and stops only on `/console app stop` or when the session ends |

## How Flight staffs

1. **Size it first** (Prime Directive 5): one line, `<n> Controllers x <model> x <effort>, back-room budget <b> each`, and the founder's go. The budget granted at staff time is the Controller's envelope for its back room; a spawn beyond it is refused by the mod and audited, and the Controller reports it as a blocker so the founder can grant more (restaff with a larger `--budget`).
2. **Cheapest model that holds the bar**, retuned on evidence: a Controller doing mechanical work runs on haiku; retune up when its reports show it struggling, down when the hard part is done.
3. **A console per line of work.** A multi-project front gets a console per project that has work, or a front console that runs in the directory its projects share. Two pieces of work in one scope (two epics on one front) each get their own console, named with `--name` after the work; the back-room budget stays per Controller, and keeping their git work apart (a worktree per ticket) stays each Controller's job. A back room may commit only inside its console's directory, so in a worktree beside the repo the Controller commits itself.
4. **Stand down when the work ends.** A console left staffed costs nothing while idle but its context grows; the progress log is its memory, so a new console starts cold without loss.
5. **Auto mode needs no switch.** The auto mode classifier gives no verdict on a call a plugin raises, so the fleet approves its own: a Controller spawn under a console name it is staffing, and a message to a staffed Controller. Settings rules and the other hooks still decide first; only the ask the mode cannot settle becomes an allow. Each approval leaves an `approve` line with the call sign in the fleet's audit log. A call to a fleet seat that the fleet does not approve, because it was raised outside the fleet's own loop or a rule beneath denied it, leaves an `approve-miss` line with the reason and is decided as usual.

## Flight's duties while consoles run

- **Route advisories.** A Controller's `contract:` line opens an advisory naming the fronts whose `_map.md` names its scope. It is asked as Tell them or Don't tell; on Tell them it reaches the dependent consoles, or waits for them to be staffed. A `contract:` line with no dependent front opens nothing.
- **Ask what the fleet puts to you.** A prompt that starts `[mission-fleet]` lists up to four Controllers' questions, each with its id and options. Ask them before anything else, in one AskUserQuestion call: each header exactly its id, the question and options exactly as given. The fleet delivers each answer to its Controller and puts a line after the tool's result saying what became of it; when a delivery failed, that line says how to relay it (`/console call <sign> <the answer>`).
- **Single writer.** Only Flight writes `_command/trackers/fronts.md`, `_command/daily/today.md` and `_command/fleet/`; Controllers propose, Flight writes.
- **The day's edges read the fleet.** `/briefing` and `/debrief` read each staffed console's last status (`/console list`, `/console loops <sign>`) and the open questions and to-dos (`/console poll`), and put a Controller blocked on the founder first. `/standup` and `/retro` read git, the tracker and the boards only. Between them, use `/console list`, `/console poll` and `/console call <sign> <message>`.
- **Verify before relaying.** A Controller's state is only as fresh as its front's files; check a PR's real state (`gh pr view`) before reporting it to the founder.
- **Mark a message about Controllers.** When a message to the founder is about one or more Controllers, its first line is their call signs in bold, spelled as `/console list` shows them, on a line of their own and joined by a middle dot: `**MISSION-CONTROL**`, or `**<CALL-SIGN> · <CALL-SIGN>**` for several. The Front Room badges the message with each one in its Controller's colour, the colour it also wears on Consoles and Loops; the terminal shows the line as a bold header. A message in which Flight speaks for itself carries no marker. A name the fleet does not know, or a bold first word, stays text and badges nothing. The console tool's description carries the same rule.
- **Never answer a question.** An answer is the founder's, picked in the question Flight asks; Flight never picks one or sends one itself. Ask the founder in chat when a question needs explaining, and leave the answer to them.

## What a Controller's report opens

A Controller's status check may add, below its four lines, a `decisions:`
block, a `notes:` line and a `for you to do:` block:

    decisions:
    - founder: Retry failed card charges once, or three times? | 1) Once: fewer duplicate-charge risks | 2) Three times: recovers more revenue
    notes: the leak sweep found 0 hits
    for you to do:
    - Close PR #31, superseded by #37 https://github.com/OWNER/REPO/pull/31
    - flight: Rebuild the index

- Each `decisions:` line starts with who reads it: `founder:` (product, strategy,
  money, risk, anything irreversible or outward-facing) or `engineering:`
  (how the work is built). The marker may sit before or after `urgent: `. An
  engineering question, and a line with no marker, goes to Flight alone: it
  never reaches the app's cards or the founder's prompt. Flight is handed it
  to decide and answers with `/console answer <id> <n|text>`, and the
  Controller is told Flight answered. A decision whose question,
  option labels, option descriptions or raw line (even an option dropped for want
  of a second) name money (a dollar or other currency amount included), a merge,
  a push to a base or deploy branch, a deploy, a deletion, a credential,
  production, a release or ship, a live system or an apply, a plan upgrade, or a
  message to a person or a third party, in any inflection, goes to the founder
  whatever its marker, as does a to-do naming one. The broad words (token,
  key, email, pay, partner, vendor, client) route to the founder, with only the
  benign cases carved out (a design token, a token file, a primary key, an email
  field or column, paying attention, a partner API). A head
  carrying a founder marker among any number of engineering ones is the
  founder's, at most one `urgent:` is read, markers may be wrapped in bold or
  backticks, and the rest is the question. A question or to-do whose first clause
  (up to the first colon, ` - `, question mark, period or `|`, at most six
  words) names the founder is the founder's, marked or not. Flight's prompt puts the founder's
  questions first and says to close every engineering question with
  `/console answer`. A
  question the founder reads is never lowered to Flight by a later line, and a
  report that replaces one files every new question as the founder's; a
  repeated to-do is raised the same way. Each routed item writes
  `route <id> engineering|founder` to the audit log, and a raise writes
  `route <id> founder (was engineering)`. An answer Flight
  types itself with `/console answer` is Flight's: on a founder item the
  Controller reads "Flight answered <id>, reporting the founder's words" and the
  audit says the same, and it never reads "The founder answered". The founder's
  answer in Flight's own question, or an app op passed on with its code, reads
  "The founder answered <id> (passed on by Flight)". An answer binds to an
  item only when its header is the item's poll id and its question is the item's
  text, together: on any item, a match by text alone, or a header naming the
  item over another question, delivers nothing, the item stays open, the audit
  says so and Flight is told. An engineering question answered
  through its own question becomes the founder's. An item stored before the marker existed reads as the
  founder's.
- Each `decisions:` line opens one question with its options (two to four,
  the most AskUserQuestion shows; past four the rest are dropped, and a line
  with fewer than two is asked as Go or No-go). A question that starts
  `urgent: ` is asked before older ones. An indented `1)` line under a
  decision is one more of its options. A report that lists decisions, or says
  `decisions: none`, is that console's whole list: a question listed again
  (the same words, ignoring case and spacing) keeps its id and takes the
  options as now written, and an open one left out is replaced. A question
  Flight is asking at that moment is never replaced. A `decisions:` header
  whose items do not parse changes nothing, so a malformed block never
  withdraws the open questions.
- Each `for you to do:` line opens a to-do. One that opens with `flight:` or
  `engineering:` is Flight's: Flight runs it and closes it with
  `/console done <id>` (Flight's tool may close only such a to-do), and the app
  never shows it. Any other is the founder's, and stays so when it only
  mentions Flight. A founder's to-do is checked off with
  `/console done <id>` or the app's Done, which tells the Controller, or
  closed with the app's Dismiss (`/console dismiss-gate <id>`), which tells
  the Controller to drop it. A to-do with the same words and links as one
  still open from the same Controller (markdown, quotes and trailing
  punctuation aside) is not opened again, nor is one repeated inside a
  report; nor is one the founder checked off or dismissed in the last 14
  days, whose Controller is told how it closed instead, once.
- `notes:` opens nothing, nor do `nothing`, `none` or `nothing new`.
- A report from a Controller staffed before this format, with a
  `blocked on you:` line and no `decisions:`, `for you to do:` or `notes:`
  line, opens one item asked as Go or No-go, which replaces only that
  console's earlier such item. In the new format the blocked line only points
  at the blocks below and opens nothing itself.

## How a Controller's question reaches the founder

- **Queued, then put to Flight.** Each open question waits in the fleet's
  queue. When Flight is idle (at once, or when its current turn ends), the
  mod submits one prompt that lists up to four of them, urgent first, then
  oldest, each with its id and options, and marks them put. Flight asks them
  with one AskUserQuestion call; while the Front Room runs, that question is a
  card in its Flight tab and on the phone, and `/console answer` answers it at
  the Mac; without the app it is the terminal dialog. A question put to
  Flight and not asked within 10 minutes is put again.
- **The answer goes straight to its Controller.** The mod matches each answer
  to its question by the header (the id), else by the question's text, and
  sends it to the Controller that raised it while that Controller is staffed:
  the option's label and what it does, or the founder's own words, with the
  question and the time of the report it answers. The item is recorded as
  answered whatever the delivery, and a line after the tool's result tells
  Flight what became of each answer. A Controller that has stood down gets
  nothing; Flight is told to call the next one if it still matters.
- **Questions while Flight works.** The app's Flight tab lists the questions
  Flight has not asked yet ("Flight asks them here when its turn ends"), and
  `/console poll` lists every open one.
- **To-dos.** Each is a card in the app's Flight tab with its links live.
  Done checks it off and tells the Controller that left it (`/console done
  <id>` at the Mac); Dismiss closes it and tells the Controller to drop it
  (`/console dismiss-gate <id>`). From the app both close the card at once;
  only the message to the Controller goes through Flight, as `tell <id>`,
  and a Controller is told each outcome once.
  It survives an app reload: the fleet sends it with every state push.
- **Stored before this change.** At session start the fleet reads its stored
  items once: an answer that never reached its Controller, or waited for the
  next one, is open again and asked again, and nothing open is dropped; the
  audit log reads `poll migrate open <before> -> <after>; reopened <ids>`.

## Ops from the app

The Front Room never messages a Controller or starts one from its own loop,
which auto mode refuses. A tap, or a `/console` command typed in the app, that
would (`staff`, `call`, `dismiss`, `stand-down`, and `tell`, which sends a closed item's outcome after a Dismiss or a Done) reaches Flight as a prompt in
the founder's name:

    From the Mission Control App, the founder sent: call FIELDKIT ship it after the release
    Run it now with the console tool, args exactly: call FIELDKIT ship it after the release --code <code>

- **Run it as given.** Call the console tool with exactly those args, the code
  included. The code is 32 hex characters, minted for those args, good for one
  try within 10 minutes, and kept in memory, so a plugin reload drops it. A
  code that is unknown, used, expired or minted for other args is refused and
  nothing runs; the founder sends it again from the app.
- **Straight from the app**, as the founder and with no prompt:
  `dismiss-gate`, `retune` and `app stop`, and an answer to a question Flight
  asked. A Dismiss or a Done writes the item closed at once, before its
  message reaches Flight, so the card is gone on the next push.

## Alerts and watches

A Controller's report that opens a **new** question sends one fixed line to
the founder (desktop, or the phone while Remote Control is connected): "<SIGN>
asks you a question: Flight asks it in the app and at the Mac." (or "N
questions", with "(urgent)" when one is). A report that opens to-dos says
"<SIGN> left you a to-do: see the app's Flight tab, or /console poll." A question listed again opens nothing and alerts nothing. A PR a
Controller names in its own `state:` or `shipped:` line is watched every ten
minutes; once its checks finish, a change in state, reviews, comments or check
results wakes that Controller to act and report. Merged or closed PRs and
stood-down consoles drop out of the watch.

## What the guard enforces, and what it does not

The mission-fleet guard refuses, for Controllers and their back rooms: unpinned git and gh calls (every call runs as `cd <repo> && git ...` or `git -C <repo> ...`; the fleet follows each agent's shell from where it starts (the console's directory, or its parent's shell for a back room) through the commands it runs, and loses it on any program outside the guard's known list (make, node, python, docker, a script, as well as a `cd` it cannot read, `pushd`, `eval`, a function, an alias, `noglob`), on a command that failed and on a reload of the fleet; it pins a bare call only by rewriting it with a `cd` to that directory, so the rewrite's `cd` makes the directory true, and judges it there; once the shell is lost, a bare call is refused with `Pin the repo` and the way back, which is to run `cd <absolute repo path>` on its own line, then the call; a call it cannot pin is refused), pushes to base or deploy branches, force pushes and deletions, stash, PR merges, writes to Flight's files, the Claude CLI, the app's port and other processes' environments. What a Controller may do inside its scope: commit, push its own feature branches and open PRs; it never merges a PR (`controller.ts`, `guards.ts`). In git, a back room may only read, add and commit. The guard is a text guard: it catches mistakes and steered agents, and it is **not a sandbox**. Base branches are held by server-side branch protection with administrators included (`framework/remote-access.md`).

A Controller runs what the skills run in its own repo, from the repo itself or a worktree beside it (`fronts/<front>/<repo>-<slug>`, for a console whose directory is a repo one level under its front's folder, and only when that folder's `.git` file registers it under `<repo>/.git/worktrees/`, so a separate repository named the same way is refused):

- **gh**: `pr create`, `view`, `list`, `checks`, `diff`, `status`, `comment`, `edit` and `ready`; `issue` but `delete` and `transfer`; `run list`, `view`, `watch` and `rerun`. gh reads the repo from the pinned directory, so a write verb names its PR or issue by number or branch, never by URL.
- **gh api**: reads (GET) anywhere; writes only to the pinned repo, spelled `repos/{owner}/{repo}/...`, and only to its PR, issue, comment and CI-rerun endpoints (`pulls/N`, `issues/N/comments`, `actions/runs/N/rerun` and the like). Refused by name: `-X DELETE`, a merge endpoint, `graphql`, `--hostname`, a method-override header and clustered short options.
- **Jira through the Atlassian execute tools**: `executeRead` passes for an operation named as a read (get, list, search, lookup, fetch), `executeWrite` passes only for `createJiraIssueLink` (an issue link), and `executeDestructive` is refused; a web link (`createJiraIssueRemoteIssueLink`) stays refused, since nothing removes one. Other MCP tools named for a shell or exec are refused as before.
- **Kept refused**: pushes to a base or deploy branch, force pushes, remote branch deletion, `--mirror` and `--all`, `gh pr merge`, stash, `gh auth switch` (it changes the account every session on this Mac uses), `gh issue develop` (it creates a branch under any name, in any repo), the app's token and ports, starting another `claude`, and the Workflow tool unless the founder turns Controller workflows on.
- **Controller workflows** (off by default; `/console workflows on|off`, typed by the founder): with them on, a Controller (never its back room) may run an inline Workflow script. The guard parses it with a JavaScript parser and admits it only when every `agent()` is a direct call with a literal `model` and `effort`, nothing reaches the global object, a constructor or `eval`, no saved workflow, script file or resumed run is named, and the number of agents the code can start (counted from top-level calls, `[..].map(...)`, `parallel([..])` and `pipeline([..], ...)`; a loop counts as unbounded) fits the room left in the back-room budget. Each agent the run starts is capped by that count and recorded as the Controller's back room, so the guard holds it to back-room rules. While a run is recent, an agent the fleet cannot place is refused shell and write tools.
- **Known gap**: `gh run rerun` takes any run id, and a rerun of an old deploy run deploys its original commit again. Deploy environments need required reviewers on the server side.

Which skills a Controller runs, and which stay Flight's with the reason, is `FLIGHT_ONLY` in `tools/mods/mission-fleet/hooks/skill-coverage.ts`; `bun test tools/tests/skill-coverage.test.ts` fails when a Controller skill names a git or gh command the guard refuses and the fleet does not keep on purpose.

A Controller may also clone any repository into any front of the portfolio:

- **Source**: a repository URL git fetches over the network, from any owner or
  host: `https://HOST/PATH` or `http://`, `ssh://[USER@]HOST[:PORT]/PATH` (or
  `git+ssh://`, `ssh+git://`), `git://HOST/PATH`, or `USER@HOST:PATH`. Refused by
  name: a remote helper (`HELPER::`, such as `ext::`), which runs a program; a
  `file://` or local-path source, which reads this Mac's folders, other fronts'
  repositories included; this Mac as the host (`localhost`, `*.localhost`,
  `127.x.x.x`, `0.x.x.x`) or a host written as a number other than `a.b.c.d`
  (`127.1` is `127.0.0.1`), which reads the same folders over ssh or reaches
  this Mac's own services; and a host or user starting with `-`, which ssh
  would take as an option. A name that resolves to this Mac by DNS is not
  caught: the guard reads text.
- **Where**: one level under a front's folder, `fronts/<front>/<repo>`, for any
  front with a hub under `_command/portfolio/` when the console was staffed, its
  own or another, whether or not that front's folder is itself a repository.
  `<repo>` is the folder git names for the URL, usually its last path part less
  `.git`, and never one starting with `.`, which tools read as their settings.
  The clone runs from exactly a front's folder
  (`cd <front folder> && git clone <source>`) or exactly the console's own
  directory with a destination one level under a front's folder (`../<repo>`
  from a repository there), named by its full path with no `..`, and with
  nothing but `-C <dir>` before `clone`. In the destination a `..` may only
  lead: after a folder name, it would step out through any link a cloned
  repository holds there. A destination that resolves anywhere else, a front's
  folder itself included, is refused, naming the command to use. A front's
  folder takes nothing but a clone.
- **Options**, by exact spelling only: `--depth N`, `--branch NAME` or `-b NAME`,
  `--single-branch`, `--no-single-branch`, `--filter=blob:none`, `--origin NAME`,
  `-q` or `--quiet`, `--no-tags`. Anything else is refused by name.
- **Literal words**: no variables, globs or substitutions.
- **Who**: any Controller, a project console included; its staffing order states
  the rule in one line. A console staffed before cloning was allowed is refused
  until it is stood down and staffed again, one staffed while a clone landed only
  in its own front still lands only there (from any source) until then, and a
  back room never clones.

## Remote

The Front Room on the founder's phone goes through `tailscale serve` only:
`framework/remote-access.md`.

# DESIGN - Mission Control App

```mermaid
flowchart LR
  T[public/tokens.css + tokens.json] --> C[components: tab bar, sheet, card, agent row, question card, to-do card, chip, composer]
  C --> V[views: Flight, Consoles, Loops, Agents]
  V --> S[state matrix]
```

## Identity

The founder runs a fleet of agents from a phone, often away from the desk, in
short glances between other things: is anything waiting on me, what is each
console doing, answer it, move on. The same page opens on the laptop beside the
terminal. It is a control surface, read in seconds and operated with a thumb.

**The deciding sentence:** a glance answers "is anything waiting on me", and one
tap answers it; everything else is one sheet away.

Concept approved by the founder on 2026-10-15 (artifact "Mission Control App",
B341vXjnNZyzQiHRGJwGPq). The palette is the portfolio's own page system
(`.claude/skills/DESIGN.md`) extended with five state pairs, so a report and the
app read as one family.

## Tokens - `public/tokens.css` (mirrored in `tokens.json`, DTCG)

No raw value is written outside the token file. `tools/token-lint.sh tools/app`
holds the count of exceptions to the baseline in `.token-lint.json`, which is at
the floor: hex 0, spacing 0. Any raw colour or spacing value added to a view
fails the check.

| Role | Light | Dark | Use | Contrast pair (light / dark) |
|---|---|---|---|---|
| `--bg` | `#FFFFFF` | `#111819` | page ground | |
| `--surface` | `#F1F5F5` | `#182123` | composer, chips, panels | |
| `--raised` | `#FFFFFF` | `#1D2729` | cards, sheets | |
| `--line` | `#D3DDDE` | `#2B3A3D` | rules, borders | decorative |
| `--ink` | `#1B2A2E` | `#E4EDEE` | text | on bg 14.82 / 15.10 |
| `--ink-soft` | `#44575C` | `#B3C3C6` | secondary text | on surface 6.92 / 9.01 |
| `--ink-faint` | `#56696E` | `#94A8AC` | captions, times | on surface 5.25 / 6.60 |
| `--accent` | `#0A6A70` | `#5CC4CB` | the one primary action, active tab | on bg 6.35 / 8.74 |
| `--accent-ink` | `#FFFFFF` | `#0B1415` | text on accent | on accent 6.35 / 9.08 |
| `--run` / `--run-tint` | `#0A6A70` / `#DDF0F1` | `#5CC4CB` / `#173538` | running | 5.38 / 6.37 |
| `--wait` / `--wait-tint` | `#8A5A00` / `#FBEFD5` | `#F0C26A` / `#3A2E14` | waiting on the founder | 5.20 / 7.99 |
| `--fail` / `--fail-tint` | `#A3262A` / `#F8E1E1` | `#F29A9C` / `#3D1E1F` | stopped, no-go, errors | 5.87 / 7.04 |
| `--done` / `--done-tint` | `#2E6B2F` / `#E2F1E0` | `#8FD48F` / `#1E3520` | go, done | 5.49 / 7.56 |
| `--idle` / `--idle-tint` | `#56696E` / `#E9EEEF` | `#94A8AC` / `#222D2F` | idle, stood down | 4.93 / 5.70 |

Ratios computed with the WCAG relative-luminance formula on 2026-10-15; the
lowest text pair is idle on its tint, 4.93:1, above 4.5:1. Text on a solid `.go` button uses
`--bg` on `--done` (6.44 / 10.25).

**Call-sign colours** `--slot-1` to `--slot-8`: each Controller's own colour,
the fill of its call-sign chip wherever the app names it (Call-sign chip, below).
Chip text is `--bg` on the fill; the outlined Loops filter uses the colour as text
on `--surface`.

| Slot | Light | Dark | `--bg` on the fill (light / dark) | As text on surface (light / dark) |
|---|---|---|---|---|
| `--slot-1` | `#1C4E88` | `#458FE9` | 8.42 / 5.44 | 7.66 / 4.97 |
| `--slot-2` | `#A4592B` | `#D2743A` | 5.20 / 5.39 | 4.73 / 4.92 |
| `--slot-3` | `#824AE4` | `#BEAEF2` | 5.19 / 9.01 | 4.72 / 8.22 |
| `--slot-4` | `#86256D` | `#ED48C2` | 8.40 / 5.40 | 7.65 / 4.92 |
| `--slot-5` | `#746F2A` | `#968F38` | 5.19 / 5.38 | 4.72 / 4.91 |
| `--slot-6` | `#2E748E` | `#52C5ED` | 5.24 / 9.04 | 4.77 / 8.25 |
| `--slot-7` | `#8F30AA` | `#D580EE` | 6.62 / 6.98 | 6.03 / 6.37 |
| `--slot-8` | `#3233CE` | `#899EED` | 8.40 / 7.00 | 7.65 / 6.39 |

Measured 2026-10-16 with the same formula; every pair is above 4.5:1. Slots are
handed out lowest first, so the first ones are the most distinct: CIEDE2000
distance between any two of the first four is at least 21.7 light and 22.9 dark,
and between any two of all eight at least 11.1 and 10.7. The nearest state
colour is `--run` to `--slot-6` (10.5 / 10.6). Under simulated protanopia and
deuteranopia some pairs come close (as low as 1.6), so colour is never the only
carrier: the chip always shows the call sign. A call sign with no slot (a ninth
live Controller, or one stood down before colours were kept) is drawn with the
`--idle` fill, `--bg` text 5.77 / 7.24.

**Spacing scale:** `--s1` 4 · `--s2` 8 · `--s3` 12 · `--s4` 16 · `--s5` 24 · `--s6` 32 px.
**Type scale:** `--t-xs` 12/16 · `--t-sm` 13/18 · `--t-md` 15/22 · `--t-lg` 18/24 px; system faces
only (`--sans` and `--mono`, the full stacks in `public/tokens.css`), because the app is served
from the founder's machine and must load nothing remote.
**Layout and motion tokens:** `--target` 44 px (the minimum target) · `--r-field` 12 px (fields, buttons) · `--lh-*` line heights paired with each `--t-*` · `--scrim` (sheet backdrop) · `--rise` 220 ms (sheet entry) · `--pulse` 1.2 s and `--pulse-step` .2 s (the working dots) · `--dim` .25 (their low point) · `--bubble` 88% (message width) · `--toast-lift` 96 px (toast above the bars) · `--prof-max` the smaller of 9.5 em and 40% of the screen (the session switcher's widest; a longer name ends in an ellipsis) · `--att-name` 8 em (a file's name in the attachment tray before its ellipsis) · `--cell-long` 12 em (the narrowest a long table cell wraps to).
**Letter spacing:** `--ls-1` .03em (button labels) · `--ls-2` .04em (call signs) · `--ls-3` .06em (small caps tags) · `--ls-4` .08em (section labels).
**Radius · elevation · motion:** `--r-chip` 999px · `--r-card` 16px · `--r-sheet` 22px;
no shadows; sheets rise 220 ms ease-out, and nothing
moves under `prefers-reduced-motion: reduce`.

## Components

| Component | States | Pattern it follows | Notes |
|---|---|---|---|
| Tab bar | default, selected, badge, focus | iOS tab bar / Material navigation bar (4 destinations: Flight, Consoles, Loops, Agents) | bottom, thumb zone; the tab list sits inside a `nav` named "Views"; the Flight tab's badge (its number hidden from screen readers, which read ", 3 waiting" with the tab's name) = what waits on the founder: the Controllers' open questions (Flight asks them) and open to-dos |
| Composer | empty, typing, with attachments, sending, queued, refused | messaging composer | `/` opens the command sheet; the paperclip attaches files (Attachments); Enter sends on desktop. A queued message shows as the founder's bubble until Flight's transcript holds it, or until the fleet answers its op itself (a console command such as list); a slash command reads back as typed, never as the engine's command tags |
| Command sheet | open, filtered, empty result | bottom sheet + search | grouped by source; "at the Mac" mark for terminal menus |
| Console card | running, waiting, idle, stood down, stopped, focus | list card with a state stripe | stripe + pill, never colour alone; the words are in Words for a state, below. The line under the call sign is the console's state with how long ago that report came in ("Lane 3 under way · 2 h"); with no report it is the console's newest reply, marked "Reply:" and followed by its age when the snapshot carries one (`saidAt`), so a reply never reads as an aged report; with neither, "No status check yet.". A card opens a sheet, so it is a button and answers a hover and a press with an `--accent` border |
| Agent row | running, starting, waiting on its work, idle, finished (done, stopped), ended, long name | `.card` with a state stripe, in the Agents tab | one row per sub-agent the session itself started, never a Controller or a Controller's back room (those are the Consoles tab's). The head is the name, or the first line of its task when it has none, in `.task` (three lines, then an ellipsis; an unbroken word wraps anywhere), then a state pill; the meta line is the model in a `.tag` (left out when the engine never said), then "started 10:42 · 3 min" while it runs and "ran 12 min · ended 10:54" once it ended. Not a button: nothing is steered from here, so the row sits flat on `--surface` with no border, where a console card is `--raised` with a `--line` border and answers a hover and a press. Stripe and pill carry the state, the label always says it (Words for a state, below): Starting and Running use `--run`, Waiting on its work (held on work it owns, never on the founder), Idle and Ended (left the engine's list, outcome unknown) use `--idle`, Done `--done`, Stopped `--fail` |
| Console sheet | default, retuning, confirming stand-down | bottom sheet | Call, Retune, Stand down; destructive action confirms in-page |
| To-do card | open, sending Done | action card in the Flight tab, beneath the messages, oldest first | `.gate.todo`: an action only the founder can take. The meta line is the call-sign chip, then `· id · time`; the title in regular weight with its links live; Done (`.go.secondary`) checks it off and tells the Controller that left it, and the card leaves; the report it came from sits behind a details row, "The report it came from" |
| Waiting questions | one, several, urgent | `.notice` in the Flight tab, above Flight's question | a named section, not a live region (a new question never re-reads the rest): the Controllers' open questions Flight has not asked yet, a list item each: the call-sign chip, "asks" ("asks (urgent)"), the question; then "Flight asks it here when its turn ends." A question on the Question card below is not listed again |
| Question card | unanswered, option picked, typing, sending (Send answer disabled until one question is answered) | action card in the Flight tab | Flight's own question, a Controller's included: Flight asks a Controller's decision with its options and the id as the header, which the card draws as the Controller's call-sign chip then `· id` (and `· urgent`); the question carries its own context, since the Controller writes it for a phone, so the card has no report row. Each question shows its options (single or pick-any), an "Or type your own answer" box, or a text or number input; one answer is enough to send; the answer returns to the session as the question tool's own answer, and the fleet delivers a Controller's answer to that Controller; at the Mac the same question is answered with `/console answer` |
| Destructive button | default, focus | `.danger`, tinted fill | stand down, dismiss all, stop the server; always behind an in-page confirm |
| Tags | default | `.tag` for values (model, budget), `.kindtag` for a loop row's kind | two jobs, two looks, on purpose; a call sign is never a tag, it is a Call-sign chip |
| Call-sign chip | slot 1 to 8, no slot (idle fill), Loops filter (outlined in the slot colour; pressed, filled) | identity chip: one colour per person, as in chat and calendar apps | `.call` plus `.slot-N`; wherever the app names a Controller: Flight message headers, a Controller's question on the Question card, to-do cards and waiting questions, Consoles rows and sheets, Loops filters and rows. The colour comes from the snapshot's `slots`, which the fleet keeps per call sign in its store: given at staffing, kept across reloads and sessions, and never shared by two live Controllers. A Flight message carries chips only when its first line is the marker (`public/badge.js`): its call signs in bold, joined by a middle dot or a space, every one known to the fleet, the marker ending at a space, a colon or the line's end; a bold call sign run into a word, or one named in the body, stays text. The label carries the identity; the colour only helps the eye find it |
| State chip | five states | tinted pill | label carries the state |
| Loop row | status, call, decision, advisory | timeline row | advisory rows tinted `--wait-tint` |
| Toast | info, error | snackbar | announced via `role="status"`; an op Flight runs later reads as sent, never done (Relayed console actions, below) |
| Session switcher | hidden (before the first listing, while fewer than two sessions are listed, or while the Mac cannot be reached), current, attention dot, sheet open, not answering | header button + bottom sheet of `.prof` rows | shows the current session's name, always a listed one, while another is running to switch to: the app names and connects to none until the first listing, and the first listing that names a session opens the remembered session if it is listed, else the front door's own (the session whose server holds 4777), else the first listed; the dot means another session has something waiting on the founder (`busy` colour) or is working (`live`); each row is the session's name with its Claude profile beneath in the muted `.sub` style, then a state chip; the choice is remembered per device, and so is an automatic move; a long name ends in an ellipsis in the button and wraps in its row |
| Attachments | hidden, picked (1 to 10), sending (locked), refused (toast) | paperclip button beside `/` + a tray above the composer | the paperclip ("Attach photos or files") opens a picker for several files: photos, downscaled on the device to 1600 px JPEG, and PDF, `.txt`, `.md`, `.csv` or `.json` files, sent as they are. At most 8 MB a file, 10 files and 32 MB a message, checked in the page before a file joins and again by the server, which reads each file's own bytes; files not added are named in one toast with why. The tray scrolls sideways in its own row: each item, on `--surface` with a `--line` border and `--r-field` corners, holds a photo thumbnail or a type badge (`.ftype`, the extension in mono), the name ending in an ellipsis at `--att-name`, and a remove button of `--target` size named "Remove <name>"; a hint line reads "3 of 10 files · 4.1 of 32 MB". A slash command with attachments is refused ("Remove the attachments to run a command."). Each file travels as one line at the end of the message naming its stored path; the line is never shown |
| Sent photos | one, several, loading, gone | inside the sent bubble, above its text | one at most 40 vh high; several in a two-column grid of square crops; a photo still loading, or no longer on the Mac, is a `--surface` placeholder that says so |
| Document chip | loading, ready (a link), gone | inline chip in the sent bubble, below its photos | on `--surface` with a `--line` border, `--r-field` corners and `--target` high: the type badge and the name, ending in an ellipsis. Ready, it opens the file in a new tab from a blob of a fixed type (a PDF as PDF, every text file as plain text), fetched with the token in a header so the token never sits in the page; loading reads "<name> · loading", gone "<name> · no longer on the Mac". On the accent bubble its focus ring is `--accent-ink` |
| Theme choice | System (default), Light, Dark | a segmented control in the menu sheet | kept per device in localStorage; `public/theme.js` sets `data-theme` on `<html>` before first paint (the CSP allows no inline script); `tokens.css` applies the dark palette for a dark device unless Light is chosen, and always for Dark |
| Markdown reply | default, badged (a first-line call-sign marker) | rendered by `public/md.js` | headings, emphasis, code, lists, quotes, http(s) links in a new tab, tables in their own horizontal scroll: the reply then takes the chat column's whole width, a cell of up to 24 characters keeps to one line and a longer one wraps at its spaces (at least `--cell-long` wide), so a word never breaks to fit, and a shadow at an edge shows more lies that way; the scroll box is a named region a keyboard can reach; text escaped before markup; a first-line marker becomes Call-sign chips beside FLIGHT and leaves the text |

## Relayed console actions

A staffing, call, dismissal, stand-down or Done sent from the app reaches Flight as a
prompt and runs once Flight's current turn ends, so the app never reports one as
done: its words are "sent to Flight" and "runs once Flight is free", as in the
fleet's own result toast. Dismissing an item, retuning and stopping the app run
at once. A tap that sends several ops says what it sent in
one toast: Dismiss all reads "2 dismissals sent to Flight; they run once Flight
is free.", and when an op is not sent the toast is an error naming each console
left out, with the reason. The fleet's toast for each op that summary covers is
not shown over it.

## Words for a state

One word per state in every view, so the same red never carries two names and a word never changes its meaning between tabs.

| State | Word | Colour | Where |
|---|---|---|---|
| About to run | Starting | `--run` | Consoles, Agents |
| Doing its work | Running | `--run` | Consoles, Agents |
| Needs the founder | Waiting on you | `--wait` | Consoles only: an open question or to-do names the Controller |
| Held on work it owns | Waiting on its work | `--idle` | Agents only; never the founder, so never the waiting colour |
| Nothing in flight | Idle | `--idle` | Consoles, Agents |
| Finished without a failure | Done | `--done` | Agents |
| Ended without finishing, whether it crashed or was killed | Stopped | `--fail` | Consoles (the "stopped" tile counts it), Agents |
| Left the engine's list, outcome unknown | Ended | `--idle` | Agents |
| Retired on purpose | Stood down | `--idle` | Consoles |

A span of time reads the same wherever it appears: "under 1 min", "5 min", "3 h", "2 d". An age on a card's meta line keeps its case when the line is upper case (the `.age` span), so "3 h" never reads "3 H". The group heading over rows that have not ended is "Active", because it holds Starting, Running, Waiting on its work and Idle rows alike.

## State matrix

| View | Empty | Loading | Error | Long content | Direction | Narrow |
|---|---|---|---|---|---|---|
| Flight | "No messages yet. Ask Flight anything, or tap / for a command." With no open question or to-do nothing more shows. A message with no marker reads FLIGHT alone; a marker naming a call sign the fleet does not know stays text, unbadged | the link line reads "Connecting to Flight…"; a sent file not yet fetched reads "loading" in its place | link line "Reconnecting…" (EventSource retries); a refused send shows the server's reason; a sent file the Mac no longer keeps reads "no longer on the Mac"; an answer that could not reach its Controller is told to Flight, which says so in the chat | messages wrap; code blocks scroll in their own box; several chips wrap beside FLIGHT; a long call sign wraps inside its chip; several photos sit in a two-column grid and document chips wrap, each name ending in an ellipsis; to-do cards stack oldest first, a link wrapping in its title; the waiting questions list one line each | LTR only, stated | 320 px, one column |
| Attachment tray | hidden | the items lock (remove buttons, the paperclip and the draft disabled) and the hint reads "Sending 2 of 3…" | a refused pick names each file and why in one toast; a failed upload names the file and the server's reason and keeps the tray for a retry, which does not send a stored file twice | names end in an ellipsis, the full name kept in the remove button's name; ten items scroll in their own row | LTR | 320 px: the row scrolls sideways with no page scroll |
| Consoles | "No consoles staffed." + the `/console staff` hint | four grey summary tiles | as Flight; a call sign with no slot gets the idle chip | task text wraps to 3 lines; the sheet shows all | LTR | 320 px |
| Loops | "No loop traffic yet." | none (data arrives with state) | as Flight | first line only; tap expands; a row's route names each known Controller with its chip | LTR | 320 px, filter chips scroll sideways in their own row |
| Agents | "No sub-agents yet. Flight starts them for a prompt; they show here while they run and for an hour after they end." (plain, as the Consoles one) | before the first state: "Checking the fleet…" (data arrives with state) | the engine's agent list could not be read: plain `.sys` text, not the amber `.notice` that means the founder must act, "The engine's agent list can't be read, so sub-agents are not shown. They appear again by themselves once the engine answers. Consoles and Loops are unaffected.", and no rows; a snapshot from a mod that sends no list reads the same | a name wraps to 3 lines then ends in an ellipsis, an unbroken word wraps anywhere; "Active" rows first (newest first), then a "Finished in the last hour" group (newest first, at most 40); a model the engine never named is left out | LTR | 320 px, one column; from 1024 px the rows sit in one column at `--read` like Loops |
| Header and sessions sheet | no session listed: the front door's own Flight is shown unnamed, switcher hidden, the remembered session kept and nothing said about it, and the next listing that names a session decides as on open; a sheet left open reads "No session is running. Type /console app <name> in a Claude session." | before the first listing: no session named, switcher hidden, link line "Connecting to Flight…"; a send waits with "Still connecting to Flight. Try again in a moment." | Mac unreachable: link line "Not connected: sign in to Tailscale, or open the link /console app printed", switcher hidden; an open sessions sheet reads "Can't reach the Mac to list sessions; trying again."; the Mac reached but the current session's Flight not answering: link line "Flight not answering; retrying", the cause first so a narrow header still shows it; a remembered or current session that stopped: one line, "Engine is not running; showing Work." | many sessions: the sheet lists every one and scrolls; a long name ends in an ellipsis in the header button and wraps in its row | LTR | 320 px: title, switcher and menu stay on one line |

## Agents tab comp

The Agents tab lists the sub-agents this session started for the founder's prompts, apart from the Controllers: a Controller holds a scope, a repository grant and questions (Consoles); a sub-agent holds one task. The mod's snapshot carries `agents` (id, name, model, status, startedAt, endedAt) and `agentsListed`; the page draws only that. A finished agent stays for sixty minutes, the last forty kept.

```mermaid
stateDiagram-v2
  [*] --> NoList: agentsListed is not true
  [*] --> Empty: listed, no rows
  [*] --> Rows: listed, rows
  Rows --> OneLive: one running row
  Rows --> Many: several rows
  Rows --> Finished: ended rows, kept 60 min
  Rows --> LongName: a name past three lines
```

The six states at 390 px (light and dark use the same tokens; a row is a `.card`, its state a `.pill`, its model a `.tag`, a group a `.section-label`):

```
1 EMPTY                               2 ONE LIVE
+-----------------------------------+ +-----------------------------------+
| No sub-agents yet. Flight starts  | | ACTIVE                            |
| them for a prompt; they show here | | |# Read the transcript   Running  |
| while they run and for an hour    | | |# [sonnet] started 10:42 · 3 min |
| after they end.                   | +-----------------------------------+
+-----------------------------------+

3 MANY                                4 FINISHED
+-----------------------------------+ +-----------------------------------+
| ACTIVE                            | | FINISHED IN THE LAST HOUR         |
| |# probe batch 3         Running  | | |# probe batch 1         Done     |
| |# probe batch 2         Starting | | |# [haiku] ran 12 min · ended 10:54|
| |# research agent  Waiting on its  | | |# reader                Stopped  |
| |#                 work            | | |# scout                 Ended    |
| FINISHED IN THE LAST HOUR         | | |# ran 20 min · ended 10:30        |
| |# probe batch 1         Done     | +-----------------------------------+
+-----------------------------------+

5 LONG NAME                           6 NO ENGINE LIST
+-----------------------------------+ +-----------------------------------+
| ACTIVE                            | | The engine's agent list can't be  |
| |# Compare every row of the       | | read, so sub-agents are not       |
| |# quarterly export against the   | | shown. They appear again by       |
| |# ledger and report each ...     | | themselves once the engine        |
| |# [opus] started 09:12 · 1 h     | | answers. Consoles and Loops are   |
+-----------------------------------+ | unaffected.                       |
                                      +-----------------------------------+
```

`|#` is the row's state stripe. A row that left the engine's list reads Ended with the same "ran ... · ended ..." line as any finished one; the page draws no further line about the outcome being unknown, so the pill word is all it says. The model tag shows whatever model id the engine reports, an alias or a full id, as given. Nothing new is drawn: `--raised`, `--line`, `--r-card`, `--s2` to `--s4`, `--t-sm` and `--t-xs` with their `--lh-*`, the state colours of the table above, and the existing `.card` and its stripe, `.pill`, `.tag`, `.section-label`, `.empty`, `.notice` and `.sys`. The tab icon is a parent node over two child nodes, stroke only like the other three, `aria-hidden`; the tab's own text names it "Agents". Each group is a list labelled "Active sub-agents" or "Finished sub-agents", under its visible group label. A row is not a control, so it takes no focus; the list is scrolled by the page itself, so while rows show the page (`main`, named "Sub-agents") is one Tab stop and the arrow and page keys scroll it, its focus ring drawn inside its edge. The no-list note is `.sys` text, the plain voice for an outage, never `.notice`, which is the colour of what waits on the founder.

## Desktop (1024 px and wider)

The four destinations move to a left navigation rail (`--rail`) with the Flight badge beside its label; Flight's conversation and composer sit at a reading width (`--read`); Consoles lays its cards in columns (`--card-min`); Agents keeps one column of rows at `--read`, as Loops does; sheets float as centred panels. Below 1024 px the phone layout is unchanged.

## Sessions

One server runs per named session: `/console app <name>` starts it, and `/console app` with no name uses the session's Claude profile name, so several sessions of one profile each have their own app. A name is unique on the Mac. The server that holds the shared front-door port, 4777, serves the app and every other session's data through `/p/<name>/`, so one URL and one token cover every session, and the front door survives any single session closing. The session switcher in the header names the current session and lists the live sessions, each with its profile beneath as a muted label, with an attention dot while two or more are running; with one running there is nothing to switch to, so it is hidden, as it is while no session is listed or the Mac cannot be reached. The remembered choice is a wish, not the state: on open the app names no session and connects to none until the first listing, and the first listing that names a session decides: the remembered session when it is listed, else the front door's own, else the first listed, remembering the one it opened and saying so in one line when the remembered one was not running. A browser that remembered a profile before sessions had names opens the session by that name once, which is the one a profile's unnamed app runs as. A listing with no session in it opens the front door's own Flight unnamed and leaves the remembered choice alone. A session missing from two timed listings in a row (a restarting server misses one) is left the same way, and that move is remembered too, so a session that starts again never pulls the app back unasked. The listing a tap on the switcher asks for refreshes the sheet but is never counted as a miss. A name already running refuses a second server, naming the process and profile that hold it.

## Platform (mobile fronts)

A web app installed to the home screen (PWA manifest, standalone display). It
follows iOS and Material behaviour where they agree: bottom navigation with four
destinations, bottom sheets for detail, 44 px minimum targets, safe-area insets
on the bars; a sheet closes with its close button, the scrim or Escape. Departures: the system back gesture does not close a sheet yet (no history entries are pushed); no
pull-to-refresh (the stream is live), no swipe actions (one tap is enough and
discoverable).

## Quality bar

- Contrast: every pair above at 4.5:1 or more in both themes, recomputed when a value changes. `verify/web/verify.config.json` owns the pair list and is what recomputes the ratios (`npm run verify:web`).
- Shipping sizes: 320, 390 and 1280 px wide.
- Themes: light and dark, following the system setting unless the founder picks Light or Dark in the menu (Theme choice).
- Offline: no http(s) load other than the app's own origin (CSP `default-src 'self'`).
- Accessibility: every control reachable by keyboard with a visible focus, and every region that scrolls without a control in it (the Agents list) a Tab stop of its own, since axe's `scrollable-region-focusable` fails it otherwise; every icon-only control (tab icons, the `/` button, sheet close) carries an accessible name; live regions for toasts and the link line; the composer is a `section` named "Composer" and the tab list sits in a `nav` named "Views", so no control sits outside a landmark; the gate is axe-core with no violations, run on a view when it changes with the best-practice rules on (`axeTags` in `verify/web/verify.config.json`), which is what reports a control outside every landmark.
- Visual baselines: screenshots at 390 px, light and dark, taken when a view changes and kept with that change's evidence, not in this repo.

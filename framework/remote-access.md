# Remote access - the Mission Control App from anywhere

> The app runs on the founder's machine and listens on 127.0.0.1 only. Reaching
> it from a phone in another city goes through a private network that only the
> founder's own devices join. Nothing is exposed to the public internet, ever.

```mermaid
flowchart LR
  P["phone, any network<br/>Tailscale app on"] -->|"WireGuard, end to end"| M["the machine<br/>tailscale serve (HTTPS, tailnet only)"]
  M --> D["127.0.0.1:4777<br/>front door"]
  D -->|"/p/alpha/*"| A["one app server<br/>per named session"]
  D -->|"/p/beta/*"| A2["another session's server"]
  A <-->|state, relayed taps| F["Flight<br/>via the mission-fleet mod"]
```

## What this protects and what it does not

| Layer | Holds against | Does not hold against |
|---|---|---|
| 127.0.0.1 bind | every other device on any network | a process on the same machine |
| Tailscale `serve` | anyone not signed into the founder's tailnet | a device the founder added to the tailnet |
| Tailnet sign-in | a request that does not come through `tailscale serve` on this Mac's own tailnet name, or that carries another Tailscale login | a same-user process that sets both headers itself |
| App token | other local web pages, other browsers, a stale link | a same-user process that reads the token file or the session transcript where the link was printed |
| Fleet guard | Controllers and their back rooms reaching the app's ports (4777 to 4797) or naming the app's home (`~/.mission-control`: the token and the session registry) in a command or a tool call | a path spelled so the guard cannot see it (a glob, a value assembled by a pipeline or an interpreter, a copy of the home folder read later), and a script file an agent writes and runs later (see the guard's header); closing these takes an OS-level boundary; a same-user process outside the fleet can read the token file |

## How a request is let in

A data request to the app (`/op`, `/events`, `/state.json`, `/flights.json`,
uploads, `/file`, `/file-ticket`, `/files.json`, `/p/*`) is accepted on either of two proofs:

- **Tailnet sign-in.** A request that arrives through `tailscale serve` on this
  Mac's own tailnet name carries the viewer's Tailscale login, and `serve` sets
  that header itself. When the login is the owner's, no token is needed. The
  server reads the owner's login and this Mac's tailnet name once from the local
  Tailscale client; with Tailscale absent, the token is the only way in. Funnel
  requests carry no login.
- **The app token.** One persistent token, kept at `~/.mission-control/app-token`
  (mode 0600) and shared by every session's server. The first server writes it,
  the rest read it, and it survives restarts. Revoke it by deleting the file and
  restarting every session's app; the next start issues a new one.

The Host header must be loopback or a Tailscale name, and a POST must come from
the page's own origin.

## One front door, one server per named session

Each session that runs `/console app <name>` runs its own app server under that
name. `/console app` with no name uses the session's Claude profile name (work,
personal, and so on), so one session per profile works as before and several
sessions of one profile each get their own. A name is unique on the Mac: a
second server under a name already held is refused, naming the holder's process
and profile. The servers all try to hold port 4777; whichever holds it is the
front door, serves the page and routes `/p/<name>/*` to that session's server,
so the door survives any one session closing. The app opens on a session that
is running: the one this browser showed last, else the session whose server
holds the front door, else the first by name. The header's session switcher
lists each session by name with its profile beneath, and shows while two or
more run. All of them share the one token.

The app runs only in a session where `/console app` was typed, and stops only
on `/console app stop` or when that session ends. Anything else that takes it
down (the server dying, a plugin reload, Claude itself crashing and the session
resumed) brings it back under the same name by itself.

## What the app does

- Shows the fleet and the loops, and sends prompts and commands to Flight. A
  Flight reply that opens with call signs in bold shows each one as a chip in
  its Controller's colour.
- **Answers Flight's questions, a Controller's included.** While the app runs,
  a question Flight would ask at the terminal goes to the app instead (and
  raises a phone alert). Answer it there, or at the Mac with `/console answer`.
  Without the app the terminal dialog is used. A Controller's decision reaches
  the founder this way: the fleet puts it to Flight, Flight asks it with the
  options the Controller wrote, and the fleet delivers the pick to that
  Controller. The Flight tab lists the questions Flight has not asked yet.
- **To-dos.** Each action only the founder can do is a card in the Flight tab
  with its links live; Done checks it off and tells the Controller. A
  `/console staff`, `/console call`, dismissal or stand-down typed in the app
  reaches Flight as a prompt in the founder's name with a one-time code (one
  try, those exact arguments, 10 minutes, lost on a plugin reload), which
  Flight runs with the console tool once its current turn ends. Done on a to-do is
  relayed the same way, since it tells the Controller; dismissing an item,
  retuning and stopping the app run at once. The
  fleet skill (`.claude/skills/fleet/SKILL.md`) has the details.
- **Photos.** A photo attached in the app is stored under `_command/fleet/uploads`
  so the session can read it. Photos are pruned after 7 days, and the folder
  never holds more than 200 photos or 256 MB (oldest first).
- **Files on the Mac.** Nothing on the Mac is reachable from the phone by
  default. The founder or Flight shares one file at a time with `/share
  <path>` (`.claude/skills/share/SKILL.md`), which prints its tailnet link;
  `/share --list` shows what is shared and `/share --revoke <path>` stops it.
  The list holds each file's real path and lives in the instance's own state
  beside the app's state file, never in the repository; the fleet guard
  refuses the share script to every Controller and back-room agent (a check
  on the command's text, so a speed bump rather than a lock: an agent running
  as the same Mac user could change the list another way, and what it shared
  would still open only for the owner). The instance's own state and the
  app's home are never shared. A path in
  a message or card links to the viewer (`view.html`, a new tab, so the
  console keeps its place) only when that file is shared; any other path
  stays plain text. Markdown renders as in the chat, text and images show in
  the viewer, and a PDF or HTML report opens as itself through a single-use
  ticket the server issues for that one file (it works once, within a
  minute), so no URL ever carries the app's token. The server shows a shared
  file read-only, as it is now: one that moved, or whose path now resolves
  somewhere else (a symlink put in its place), is a 404. A `..` in the path, a
  folder, a symlink, anything in a `.git`, `node_modules`, `secrets`, `.aws`,
  `.ssh`, `.gnupg`, `.config`, `gcloud`, `launch` or `credentials` folder, a
  data file (`.json`, `.txt`, `.yml`, `.yaml`, `.log`, `.csv`) whose name holds
  key, secret, token, credential, passw or private, and a service account,
  Firebase admin key, `.env`, key, certificate or Terraform variable or state
  file is refused when shared and again when requested, even if added to the
  list by hand. Every file is sent with a locking-down Content-Security-Policy
  (sandboxed, so an HTML report runs no script and never shares the app's
  origin; a PDF without the sandbox flag, which some PDF viewers refuse),
  `Cross-Origin-Resource-Policy: same-origin` and `Referrer-Policy:
  no-referrer`.

## One-time setup

1. **The machine.** Install Tailscale (`brew install --cask tailscale` or the App
   Store), open it, sign in. In the admin console: turn on **MagicDNS** and
   **HTTPS certificates**, and **disable key expiry** for this machine so it does
   not drop off the tailnet while the founder is away.
2. **The account.** Two-factor authentication on the identity the tailnet signs
   in with. Optional and stronger: **Tailnet Lock**, so a new device needs an
   existing device's approval.
3. **The phone.** Install the Tailscale app, sign in with the same account, and
   turn the VPN on. Only one VPN runs at a time on iOS.

## Each time

1. At the terminal: `/console app` starts the app and prints its link. It runs
   in the session where it was typed, and comes back by itself after a crash or
   a reload, until `/console app stop` or that session ends.
2. Serve it to the tailnet: `tailscale serve --bg 4777` (the port the link
   names). The HTTPS name is `https://<machine>.<tailnet>.ts.net`.
3. On the phone: open `https://<machine>.<tailnet>.ts.net/`. Signed in to the
   founder's Tailscale login, it needs no token. If it asks for one, open
   `https://<machine>.<tailnet>.ts.net/?t=<token>` once; the page keeps the token
   in its own storage and drops it from the address bar. Add it to the home
   screen for a full-screen app.

The machine must stay awake and online: `caffeinate -dis` beside the session, on
power. A lid-closed Mac sleeps unless it is on power with an external display.

## Phone alerts

When a Controller's report asks a new question or leaves a to-do, the
mission-fleet mod sends one line
through Claude Code's notification tool. It reaches the phone only while
**Remote Control** is connected to this session; otherwise it is a desktop
notification, and the tool skips it entirely while the founder is at the
terminal. The audit log records which (`alert ... -> Mobile push not sent
(Remote Control inactive)`). The app's Flight tab badge counts the same items either way.

## Never

- **Never `tailscale funnel`.** Funnel publishes to the public internet; this
  app can start agents and answer their questions.
- **Never ngrok or any tunnel without its own login in front.**
- **Never bind the server to 0.0.0.0** or a LAN address.

## Kill switches

| From | Do | Effect |
|---|---|---|
| The app | menu, then "Stop the app server" | the server stops; the link dies |
| The app | menu, then "Dismiss every console" | every Controller ends, nothing written; each dismissal goes to Flight and runs once its current turn ends |
| The terminal | `/console app stop` | the server stops |
| The phone, without the app | turn the Tailscale VPN off, or remove the device in the admin console | remote access ends at once |
| The machine | `tailscale serve reset` | the tailnet route is removed |

## Base branches: the control that holds

The fleet guard catches a Controller pushing to a base or deploy branch; it is a
text guard and not a sandbox. The control that holds is server-side branch
protection with administrators included, because Controllers push with the
founder's credentials:

- required pull request before merging (0 approvals for a solo founder);
- **include administrators** on; force pushes and deletions blocked.

Private repositories need a paid plan for branch protection (GitHub Pro for a
personal account, Team for an organization). Record each repo's state in its
spoke; a repo without protection is one where a Controller's push guard is the
only line.

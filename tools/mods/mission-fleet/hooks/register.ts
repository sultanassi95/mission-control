import { atom, read, update } from 'claude-code'
import type { AgentInfo, EngineInterface, Register } from 'claude-code'

import type { AuditEntry, ClearedSession, Console, Lineage, LoopEntry, PendingAdvisory, PollItem, PrWatch, Reservation, Slots, SubAgent } from '../types'

import { commonDir, CONTROLLER_PROMPT, CONTROLLER_TYPE, DEFAULT_BUDGET, EFFORTS, isInsideRelative, MODEL_IDS, modelForms, resolveModel, spokeField, spokePath, staffingOrder } from './controller'

const APP_PORT = 4777
import { judgedOnDisk } from './landing'
import { CHECK_FAILED_LINE, checkBases, replyOf, riskLines, riskReply, usableDirs } from './protection'
import type { Run as ProtectionRun } from './protection'
import { workflowCheck } from './workflow'
import { fleetSelfApproval, isRelayedVerb, protectedFromSpoke, leadingCd, registersWorktree, RELAY_TTL, shellAfter, splitRelayCode, spendRelayCode, toolRefusal, unpinnedGitGh } from './guards'
import type { CloneScope, RelayCodes } from './guards'
import { advisoryText, answerWord, askPrompt, audienceAfterRelist, asSlots, callSignOf, choiceOf, decidePrompt, decisionAudience, decisionText, dependentsOf, freeSign, isAsked, headerVerdict, isNothing, latestStatus, liveSeat, matchAnswers, migratePoll, newTodos, nextAsks, nextForFlight, optionsOf, outcomeText, parseReport, parseStatus, placeSlots, plainReason, POLL_ID, pollId, prSignature, prsIn, routeOf, sameItem, todoAudience } from './loops'
import { ACTIVE_STATUS, claimsSign, holdsSeat, isLive, isStaffing, listState, placeAgent, seatFlags, signsTaken, stoodDownOf, withoutGone } from './seats'
import type { StoredPollItem } from './loops'
import type { Role as GuardRole } from './guards'
import { agentName, agentRows, consoleLive, sameAgents, trackAgents } from './subagents'
import type { Spawn } from './subagents'

const consoles = atom({ plugin: 'mission-fleet', key: 'consoles' } as const, [] as Console[])
const audit = atom({ plugin: 'mission-fleet', key: 'audit' } as const, [] as AuditEntry[])
const reserving = atom({ plugin: 'mission-fleet', key: 'reserving' } as const, [] as Reservation[])
const lineage = atom({ plugin: 'mission-fleet', key: 'lineage' } as const, [] as Lineage[])
const loops = atom({ plugin: 'mission-fleet', key: 'loops' } as const, [] as LoopEntry[])
const poll = atom({ plugin: 'mission-fleet', key: 'poll' } as const, [] as PollItem[])
const pending = atom({ plugin: 'mission-fleet', key: 'pending' } as const, [] as PendingAdvisory[])
const pollSeq = atom({ plugin: 'mission-fleet', key: 'pollSeq' } as const, 0)
const watches = atom({ plugin: 'mission-fleet', key: 'watches' } as const, [] as PrWatch[])
// The sub-agents this session started itself (no Controller owns them): live ones, and ended ones for an hour, the latest forty.
// The Agents tab reads them from the snapshot; subagents.ts holds the rules.
const subagents = atom({ plugin: 'mission-fleet', key: 'subagents' } as const, [] as SubAgent[])
// When each agent started and the model it ran on, noted as its spawn goes through: the engine's agent list carries neither.
const spawnNotes = new Map<string, Spawn>()
// Each console's engine status as of the last read of the agent list, by agent id, for a push made while the list cannot be read.
const lastLive = new Map<string, string>()
function noteSpawn(agentId: string, model: string | undefined, at: number) {
  spawnNotes.delete(agentId)
  spawnNotes.set(agentId, { at, ...(model ? { model } : {}) })
  while (spawnNotes.size > 200) spawnNotes.delete(spawnNotes.keys().next().value as string)
}
/**
 * A spawn that went through, noted for the Agents tab, and returned exactly as the chain answered it. A refused spawn has no
 * agent id and is not noted; a Controller's own agent is the Consoles tab's. The clock read cannot fail the spawn.
 */
async function notedSpawn<R extends { agentId?: string | undefined; model?: string | undefined }>($: EngineInterface, e: { subagentType: string }, started: R): Promise<R> {
  if (started.agentId && e.subagentType !== `mission-fleet:${CONTROLLER_TYPE}`) noteSpawn(started.agentId, started.model, await $.clock.now().catch(() => Date.now()))
  return started
}
// What this process's last /clear left: the cleared id and the marker's nonce. Held by the host for this process
// alone, so it reaches a reload of this plugin (index.d.ts:3347-3352) and never another session.
const appCleared = atom({ plugin: 'mission-fleet', key: 'appCleared' } as const, null as ClearedSession | null)
const WATCH_EVERY = 10 * 60_000
let watching = false
// /console app [name] runs the app in this session under that name. The wish is kept in $.store
// under the session's id, so a dead server, a plugin reload or a resumed session brings the app back;
// /console app stop and the session's end forget it. A wish older than APP_TTL is pruned; each start
// of the server renews it. Its sid is the id the server was first spawned with, kept across a /clear.
const appKey = (id: string) => `app:${id}`
// A /clear ends the session under its old id and no session.start follows (the engine's SessionEndInput
// says so), so a plugin reload before Flight's next turn loses the in-process id that followApp moves the
// wish from. The end leaves a marker in the store (old id, folder, the moment, a random nonce) and puts the
// same nonce in the appCleared atom, which only this process's host holds; a session start moves the wish
// only when the atom and the marker agree on the nonce. See adoptCleared.
const clearedKey = (id: string) => `appCleared:${id}`
const APP_NAME = /^[a-z0-9-]{1,40}$/
const APP_TTL = 14 * 24 * 3_600_000
// Read once more only to delete it: the per-profile setting the per-session wish replaced.
const OLD_APP_ALWAYS = 'appAlways'
// The session id the wish is kept under in this process; a /clear moves it at Flight's next turn.
let appSession: string | undefined
let supervising = false
// Each call sign's colour in the app, also kept in $.store, so a Controller keeps its colour after a
// reload and in the next session. Placings run one at a time, so two staffings cannot take one colour.
const SLOTS_KEY = 'callSignSlots'
let slotChain: Promise<unknown> = Promise.resolve()

// The app bridge: one server per session, started by /console app.
type App = { port?: number; token: string; key: string; stop: () => Promise<unknown>; stateFile: string; httpOk?: boolean; name?: string; profile?: string; tokenFile?: string; ended?: Promise<void>; looked?: boolean }
let app: App | undefined
// What the app shows about Flight itself: is a turn running, is it waiting on a question at the terminal.
let flightBusy = false
let busySince = 0
// What Flight is doing right now, in a few plain words, for the app's working line.
let flightActivity = ''

/** A tool call as the app's working line says it: what, not how. */
function activityOf(e: { tool?: string } & Record<string, unknown>): string {
  const s = (v: unknown) => (typeof v === 'string' ? v : '')
  const base = (p: unknown) => s(p).split('/').pop() ?? ''
  const cut = (t: string, n = 60) => (t.length > n ? `${t.slice(0, n - 1)}…` : t)
  switch (e.tool) {
    case 'Bash': return `Running: ${cut(s(e.description) || s(e.command).split('\n')[0] || 'a command')}`
    case 'Read': return `Reading ${cut(base(e.file_path) || 'a file')}`
    case 'Edit': case 'Write': case 'NotebookEdit': return `Editing ${cut(base(e.file_path ?? e.notebook_path) || 'a file')}`
    case 'Grep': case 'Glob': return 'Searching the code'
    case 'Agent': return `Working with an agent: ${cut(s(e.description) || 'a task')}`
    case 'WebSearch': return 'Searching the web'
    case 'WebFetch': return 'Reading a web page'
    case 'Skill': return `Running /${cut(s(e.skill) || 'a skill')}`
    case 'AskUserQuestion': return 'Waiting for your answer'
    default: return (e.tool ?? '').startsWith('mcp__') ? `Using ${cut((e.tool ?? '').split('__')[1] ?? 'a tool')}` : `Using ${e.tool ?? 'a tool'}`
  }
}
let pushChain: Promise<void> = Promise.resolve()
let flightAsking: string | undefined
// A question of Flight's routed to the app while it runs: the app answers it, or /console answer at the Mac.
type AskQuestion = { question?: string; header?: string; options?: { label?: string; description?: string }[]; multiSelect?: boolean; type?: string; min?: number; max?: number; step?: number; unit?: string; placeholder?: string }
let flightAsk: { id: string; questions: AskQuestion[] } | undefined
// Where each Controller's and back room's shell is now, by id: seeded where it starts, followed from the commands it
// runs, and from the engine's CwdChanged event should it fire. With no dir the fleet lost track of it, after `lost`.
const shellDirs = new Map<string, { dir?: string; lost?: string }>()
function rememberShell(agentId: string, dir: string | undefined, lost?: string) {
  shellDirs.delete(agentId)
  shellDirs.set(agentId, { dir, lost })
  while (shellDirs.size > 500) shellDirs.delete(shellDirs.keys().next().value as string)
}
/** Where a Controller's or back room's shell is; undefined when the fleet does not know (never guessed). */
function trackedDir(agentId: string): string | undefined {
  return shellDirs.get(agentId)?.dir
}
// The directory each call was pinned to, by tool use id, until its check reads it: the rewrite's cd, or the call's own leading cd.
const pinnedCalls = new Map<string, string>()
function pinCall(id: string, dir: string) {
  pinnedCalls.set(id, dir)
  while (pinnedCalls.size > 500) pinnedCalls.delete(pinnedCalls.keys().next().value as string)
}
// The headers (poll ids, lower case) of the question Flight is asking now, in the app or at the terminal.
let onScreen = new Set<string>()
// The result of the last action the app sent, so the page can say what actually happened.
let lastOp: { id: number; text: string; at: string } | undefined
// Flight's visible text per model response, as produced. The saved transcript sometimes keeps a
// response's tool call but not its text (seen 2026-10-15 around hook-refused calls); each entry
// remembers the message it followed so the app can put a lost one back in its place.
let spoken: { text: string; after: string }[] = []

const hex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('')

// Audit-file writes run one at a time, so two hooks logging at once cannot drop a line.
let auditChain: Promise<void> = Promise.resolve()

const TOOL = 'console'
/** Origins a person typed: the prompt box, or their own Remote Control client. Anything else is not the founder. */
const PERSON_ORIGINS = new Set(['composer', 'bridge'])
const FRONT = /^[a-z0-9][a-z0-9_-]{0,63}$/i

const USAGE = [
  'Usage:',
  '  /console staff <front> [--project <p>] [--name <label>] [--model <alias|alias@generation|full id>] [--effort low|medium|high|xhigh|max] [--budget <n>] [--cwd <dir>]',
  '  /console retune <call-sign> <alias|alias@generation|full id|-> [<effort>]    (a model: opus, opus@5, or a full id; - keeps it)',
  '  /console list',
  '  /console call <call-sign> <message>',
  '  /console app [name|stop]            (start this session\'s Mission Control App on 127.0.0.1 under a name, or stop it)',
  '  /console stand-down <call-sign>      (writes a dated handoff to the front\'s progress.md)',
  '  /console dismiss <call-sign>         (ends it with nothing written: a test, or no work done)',
  '  /console answer <n|text>[ | <n|text>] (answers the question Flight sent to the app, from the Mac)',
  '  /console answer <id> <n|text>       (answers that open question wherever it waits, and tells its Controller)',
  '  /console poll                       (lists the Controllers\' open questions and to-dos: the founder\'s, which Flight asks, and Flight\'s own engineering items)',
  '  /console done <id>                  (checks off a to-do a Controller left, and tells that Controller; Flight closes only one addressed to Flight)',
  '  /console dismiss-gate <id>          (closes a question or to-do that no longer matters, and tells its Controller to drop it)',
  '  /console tell <id>                  (sends a closed item\'s outcome to its Controller if it was not told; idempotent: already told answers so)',
  '  /console workflows [on|off]          (lets Controllers run sized, readable Workflow scripts within their budget; off by default)',
].join('\n')

// How Flight marks a message to the founder that is about Controllers: the app reads the marker
// (tools/app/public/badge.js) and badges the message in each Controller's colour.
const MARKER_RULE = 'When a message to the founder is about one or more Controllers, open it with their call signs in bold, spelled as /console list shows them, on a line of their own and joined by a middle dot: **<CALL-SIGN>**, or **<CALL-SIGN> · <CALL-SIGN>** for several. The app badges the message with each one in its colour. Write no marker when you speak for yourself.'

const LABEL = /^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/
const NOT_SPOKES = new Set(['_front.md', 'progress.md', 'deviations.md', '_map.md', 'scripts.md', 'DESIGN.md'])

export type Parsed = { verb: string; rest: string[]; flags: Record<string, string>; error?: string }

/**
 * A call's message is free text, taken whole: the verb, its call sign, and the rest as written
 * (trimmed, newlines kept), so a word in it that starts with two dashes reaches the Controller
 * instead of being read as a console flag.
 */
function freeText(args: string): { verb: string; target: string; text: string } | undefined {
  const m = /^\s*(call)(?:\s+(\S+))?(?:\s+([\s\S]*))?$/.exec(args)
  return m ? { verb: m[1] ?? '', target: m[2] ?? '', text: (m[3] ?? '').trim() } : undefined
}

export function parseArgs(args: string): Parsed {
  const words = args.trim().split(/\s+/).filter(Boolean)
  const flags: Record<string, string> = {}
  const rest: string[] = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i] ?? ''
    if (!w.startsWith('--')) {
      rest.push(w)
      continue
    }
    const value = words[i + 1]
    if (value === undefined || value.startsWith('--')) return { verb: '', rest: [], flags: {}, error: `${w} needs a value.` }
    flags[w.slice(2)] = value
    i++
  }
  return { verb: rest.shift() ?? '', rest, flags }
}

async function log($: EngineInterface, op: string, target: string, result: string) {
  const at = new Date().toISOString()
  await update($, audit, list => [...list, { at, op, target, result }].slice(-500))
  const line = `${at}\t${op}\t${target}\t${result.replace(/\s+/g, ' ')}\n`
  auditChain = auditChain.then(() => appendAudit($, line)).catch(() => undefined)
  await auditChain
}

const AUDIT_HEADER = '# mission-fleet audit log: one line per fleet operation (time, op, target, result)\n'

async function appendAudit($: EngineInterface, line: string) {
  const root = await findRoot($)
  if (!root) return
  const file = `${root}/_command/fleet/audit.log`
  let before: string
  try {
    before = await $.fs.read(file)
  } catch (err) {
    // Seed a new file only when it is truly missing; any other read error must not overwrite history.
    if (!/ENOENT|not found|no such file|missing/i.test(String(err))) return
    before = AUDIT_HEADER
  }
  if (before.length > 1_000_000) before = AUDIT_HEADER + before.slice(before.indexOf('\n', before.length - 500_000) + 1)
  await $.fs.write(file, before + line)
}

async function addLoop($: EngineInterface, entry: Omit<LoopEntry, 'at'>) {
  await update($, loops, list => [...list, { at: new Date().toISOString(), ...entry }].slice(-300))
}

const FAILED = 'The console command failed partway. /console list shows what the fleet holds now.'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // Each step stands alone: the engine refuses /console when a user command has that name, and that must not skip the rest.
    const step = async (name: string, run: () => unknown) => {
      try {
        await run()
      } catch (err) {
        await log($, 'session.start', name, `failed: ${String(err).slice(0, 160)}`).catch(() => undefined)
        if (name !== 'command.register') try { $.ui.toast(`mission-fleet: ${name} failed at session start; see _command/fleet/audit.log`) } catch { /* no UI */ }
      }
    }
    await step('command.register', () => $.command.register({
      name: 'console',
      description: 'Staff, list, call or stand down a front Controller (Flight\'s console fleet)',
    }))
    await step('agent.register', () => $.agent.register({
      name: CONTROLLER_TYPE,
      description: 'A front or project Controller. Staff it only through the mission-fleet console tool (/console staff), never with a direct Agent call.',
      prompt: CONTROLLER_PROMPT,
      background: true,
      // No compaction window here: the engine's types declare none per agent type, only per
      // session (CLAUDE_CODE_AUTO_COMPACT_WINDOW or the settings).
    }))
    // One watch loop per module environment; a reload starts a fresh one and drops the old one's timers.
    await step('watch.start', () => {
      if (!watching) {
        watching = true
        void watchLoop($).catch((err: unknown) => {
          watching = false
          return log($, 'watch', 'loop', `stopped: ${String(err).slice(0, 120)}`)
        })
      }
    })
    // Questions stored before Flight asked them itself: an undelivered or held answer is open again.
    await step('poll.migrate', async () => {
      await migrate($)
      // Awaited inside the step, whose failure is audited: a promise left running past session start had nothing to catch it.
      await askQueue($)
    })
    await step('app.supervise', async () => {
      await pruneApps($).catch((err: unknown) => log($, 'session.start', 'app.prune', `failed: ${String(err).slice(0, 160)}`))
      await adoptCleared($).catch((err: unknown) => log($, 'session.start', 'app.adopt', `failed: ${String(err).slice(0, 160)}`))
      if (await wantedApp($)) void superviseApp($).catch(() => undefined)
    })
    await step('tool.register', () => $.tool.register({
      name: TOOL,
      description: `Flight's console fleet. Pass the same arguments as the /console command.\n${USAGE}\n${MARKER_RULE}`,
      inputSchema: { type: 'object', properties: { args: { type: 'string', description: 'e.g. "staff fieldkit --model sonnet"' } }, required: ['args'] },
    }))
    return next(e)
  })

  // Leaving the session ends its app for good; a /clear or a resume goes on in this process, so the app stays.
  on('session.end', async ($, e, next) => {
    if (e.reason === 'prompt_input_exit' || e.reason === 'logout' || e.reason === 'other') {
      // Only this session's own end: a Controller's background session ends with its own id. After a /clear
      // with no turn since, the process id is the new one while appSession is still the old one: both go.
      const current = await $.session.id().catch(() => undefined)
      if (e.sessionId === appSession || e.sessionId === current) {
        for (const id of new Set([appSession, e.sessionId])) {
          if (id === undefined) continue
          await $.store.delete(appKey(id)).catch(() => undefined)
          await $.store.delete(clearedKey(id)).catch(() => undefined)
        }
      }
    } else if (e.reason === 'clear') {
      // The new id is not known yet; the marker says which wish to move once it is, and when the clear was.
      const id = appSession ?? (await $.session.id().catch(() => undefined))
      if (id !== undefined && e.sessionId === id && (await $.store.get(appKey(id)).catch(() => undefined)) !== undefined) {
        const clearedAt = await $.clock.now().catch(() => Date.now())
        const nonce = hex(16)
        await $.store.set(clearedKey(id), { at: new Date(clearedAt).toISOString(), clearedAt, root: await $.session.root().catch(() => ''), nonce }).catch(() => undefined)
        await update($, appCleared, () => ({ from: id, nonce })).catch(() => undefined)
      }
    }
    return next(e)
  })

  // Flight reaches for the console tool every turn, so its schema stays in the prompt's list rather
  // than behind ToolSearch. Placement is tool.describe's answer; the register call takes none.
  on('tool.describe', { tool: `mcp__mission-fleet__${TOOL}` }, async ($, e, next) => ({ ...(await next(e)), isDeferred: false }))

  // Where a Controller's or back room's shell moved, should the engine report it (MC-168). It feeds the map the
  // Bash rewrite reads; the check itself pins only a call the rewrite pinned.
  on('classic.CwdChanged', async ($, e, next) => {
    if (e.agent_id && typeof e.new_cwd === 'string') rememberShell(e.agent_id, e.new_cwd)
    return next(e)
  }).catch(($, e, next) => next(e))

  // Guards: what a Controller and its back room may run. A guard that fails denies.
  on('tool.check', async ($, e, next) => {
    if (e.tool === 'Workflow' && e.tool_use_id && (!e.agentId || !(await roleOf($, e.agentId)))) {
      outsideRuns.add(e.tool_use_id)
      if (outsideRuns.size > 500) outsideRuns.delete(outsideRuns.values().next().value as string)
    }
    // Auto mode cannot judge a call a plugin raised, so the fleet approves its own sends and spawns.
    const seat = e.tool === 'SendMessage' || e.tool === 'Agent' ? fleetSelfApproval(e.tool, e.input, await read($, consoles)) : undefined
    if (seat && (next.origin.plugin !== 'mission-fleet' || e.agentId)) {
      await log($, 'approve-miss', seat, `${e.tool} not the fleet's own: origin=${JSON.stringify(next.origin)} loop=${e.agentId ?? 'main'}`)
    } else if (seat) {
      // Rules and lower hooks still decide; only the ask the mode cannot settle becomes an allow.
      const beneath = await next(e)
      if (beneath.decision !== 'ask') {
        if (beneath.decision === 'deny') await log($, 'approve-miss', seat, `${e.tool} denied beneath the fleet: rule=${beneath.rule ?? '-'} hook=${beneath.hook ?? '-'} reason=${(beneath.reason ?? '').slice(0, 120)}`)
        return beneath
      }
      await log($, 'approve', seat, `fleet ${e.tool === 'Agent' ? 'staffing' : 'message'} approved by the fleet, not the mode`)
      return { decision: 'allow' as const }
    }
    if (!e.agentId) return next(e)
    const role = await roleOf($, e.agentId)
    if (!role) {
      // Fail closed while a Controller's workflow runs: an agent the engine does not list and the fleet
      // cannot place (a workflow agent whose spawn the fleet did not see, say a retried one) writes nothing.
      if (activeRuns() && UNPLACED_REFUSED.test(e.tool) && !unguarded.has(e.agentId) && !(await $.agent.list()).some(a => a.id === e.agentId)) {
        await log($, 'guard', 'unplaced', `${e.tool} denied for agent ${e.agentId} while a Controller workflow runs`)
        return { decision: 'deny' as const, reason: 'An agent the fleet cannot place runs no shell command or file write while a Controller\'s workflow runs.' }
      }
      return next(e)
    }
    const c = role.console
    // A call with no cd of its own starts only where the rewrite's cd put it.
    const start = e.tool_use_id ? pinnedCalls.get(e.tool_use_id) : undefined
    if (e.tool_use_id) pinnedCalls.delete(e.tool_use_id)
    const { clone, worktrees } = await guardScope($, c, JSON.stringify(e.input ?? {}), start)
    const room = e.tool === 'Workflow' && role.kind === 'controller' && (await $.store.get(WORKFLOWS).catch(() => false)) === true ? workflowRoom(c, await $.agent.list()) : undefined
    // A workflow whose call has no id could not be told apart from another's, so its agents could not be guarded.
    // A tool other than Bash reads a relative path from the folder the fleet follows the agent's shell to.
    const base = start ?? (e.tool === 'Bash' ? undefined : trackedDir(e.agentId))
    // A Bash line is not pinned by where the shell is (a bare repo call is refused or rewritten above), but a relative word on it is read from there.
    const shellDir = e.tool === 'Bash' && start === undefined ? trackedDir(e.agentId) : undefined
    const why = (await judgedOnDisk(landsAt($), resolve => toolRefusal(role.kind, e.tool, e.input, c.protectedBranches, c.cwd, clone, base, worktrees, room, resolve, shellDir))) ??
      (room !== undefined && !e.tool_use_id ? 'This Workflow call has no id the guard can follow its agents by, so it is refused.' : undefined)
    // An admitted workflow is remembered by its tool call, so each agent it starts is known as this Controller's.
    if (!why && room !== undefined) {
      admit(e.tool_use_id as string, { callSign: c.callSign, agentId: c.agentId, cap: workflowCheck(e.input, room).agents, started: 0, live: new Set(), at: Date.now() })
      await log($, 'workflow', c.callSign, `admitted: up to ${workflowCheck(e.input, room).agents} agents of ${room} room`)
    }
    // A call pinned through the rewrite was audited there, so it is not audited again.
    if (!why) return next(e)
    await log($, 'guard', role.console.callSign, `${role.kind} ${e.tool} denied: ${why}`)
    return { decision: 'deny' as const, reason: why }
  }).catch(($, e, next) => (e.agentId ? { decision: 'deny' as const, reason: 'The fleet guard could not decide, so it refused.' } : next(e)))

  // A Controller's or back room's bare git or gh call is sent with a cd to where the fleet followed its shell,
  // so the cd makes that directory true and the guard judges it there (MC-188); a rewrite the guard refuses
  // is denied, and so is a bare call whose shell the fleet lost, with the way back. One whose directory the rewrite
  // cannot spell goes as written, and the check refuses it. Each call moves the shell.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    if (e.tool !== 'Bash' || !e.agentId) return next(e)
    const role = await roleOf($, e.agentId)
    if (!role) return next(e)
    const c = role.console
    const dir = trackedDir(e.agentId)
    let sent = e
    if (dir === undefined && unpinnedGitGh(e.command)) {
      const why = `Pin the repo: the fleet lost your shell after ${shellDirs.get(e.agentId)?.lost ?? 'a command it does not follow'}; run \`cd <absolute repo path>\` on its own line (your console's is ${c.cwd}), then the call.`
      await log($, 'guard', c.callSign, `${role.kind} Bash denied: ${why}`)
      return { deny: why }
    }
    if (dir !== undefined && /^\/[A-Za-z0-9._\/+@-]*$/.test(dir) && unpinnedGitGh(e.command)) {
      const command = `cd ${dir} && ${e.command}`
      const { clone, worktrees } = await guardScope($, c, command, dir)
      const why = await judgedOnDisk(landsAt($), resolve => toolRefusal(role.kind, 'Bash', { command }, c.protectedBranches, c.cwd, clone, undefined, worktrees, undefined, resolve))
      if (why) {
        await log($, 'guard', c.callSign, `${role.kind} Bash denied: ${why}`)
        return { deny: why }
      }
      sent = { ...e, command }
      if (e.tool_use_id) pinCall(e.tool_use_id, dir)
      await log($, 'guard', c.callSign, `${role.kind} Bash pinned to ${dir}`)
    } else if (e.tool_use_id) {
      // The engine drops a leading cd to where the shell already is, so the check may see this call bare.
      const own = leadingCd(e.command)
      if (own !== undefined) pinCall(e.tool_use_id, own)
    }
    try {
      const done = await next(sent)
      // A refused call ran nothing; one that failed may have stopped anywhere on its line.
      if (done.deny === undefined) {
        const after = done.isError ? undefined : shellAfter(sent.command, dir)
        const line = (e.command.split('\n')[0] ?? '').slice(0, 80)
        rememberShell(e.agentId, after, after === undefined ? `\`${line}\`${done.isError ? ', which failed' : ''}` : undefined)
      }
      return done
    } catch (err) {
      rememberShell(e.agentId, undefined, 'a call that did not finish')
      throw err
    }
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'the fleet guard could not judge this call; run it again' }))

  // The back-room budget, and Controllers staffed only through the console. A spawn that passes with no budget to keep (the
  // session's own, or one under an agent no Controller owns) is noted for the Agents tab once it went through; the note
  // reads the result and returns it as it came.
  on('agent.spawn', async ($, e, next) => {
    if (e.subagentType === `mission-fleet:${CONTROLLER_TYPE}` && next.origin.plugin !== 'mission-fleet') {
      return { deny: 'Controllers are staffed only through /console staff.' }
    }
    if (e.workflow) {
      const run = runOf(e.tool_use_id, e.workflow.runId)
      if (run) {
        // Capped twice: by the engine's place for the agent, and by the plugin's own count, which a script
        // starting over (the engine restarts its place) does not reset.
        if (e.workflow.agentIndex > run.cap || run.started >= run.cap) {
          await log($, 'workflow', run.callSign, `spawn denied: agent ${e.workflow.agentIndex} (${run.started} started) of a run admitted for ${run.cap}`)
          return { deny: `${run.callSign}'s workflow was admitted for ${run.cap} agents and has started ${run.started}.` }
        }
        // The parser read a literal model on every agent(); a spawn that arrives without one was not what it read.
        if (!e.model) {
          await log($, 'workflow', run.callSign, `spawn denied: agent ${e.workflow.agentIndex} has no model`)
          return { deny: `${run.callSign}'s workflow started an agent with no model.` }
        }
        run.started++
        run.at = Date.now()
        run.runId ??= e.workflow.runId || undefined
        const started = await next(e)
        // The engine does not list a workflow's agents, so the parent link recorded here is what makes each one this Controller's back room.
        if (started.agentId) {
          run.live.add(started.agentId)
          // A workflow's back room starts where its Controller's shell is.
          if (!shellDirs.has(started.agentId)) rememberShell(started.agentId, trackedDir(run.agentId))
          await update($, lineage, list => [...list.filter(l => l.agentId !== started.agentId), { agentId: started.agentId as string, parentId: run.agentId }].slice(-2000))
        } else if (started.deny === undefined) await log($, 'workflow', run.callSign, `agent ${e.workflow.agentIndex} started with no id to guard`)
        return started
      }
      // A workflow raised in a fleet agent's loop that the guard never admitted runs nothing.
      if (e.parentAgentId && (await roleOf($, e.parentAgentId))) return { deny: 'A fleet agent\'s workflow runs only as the guard admitted it.' }
      // Otherwise it runs only when its Workflow call was seen made outside the fleet. A run the fleet never
      // saw start (one begun before a reload, or with no call id) is refused: it cannot be told from a Controller's.
      // While Controller workflows are off and none was admitted, every run is Flight's and passes as before.
      if (!outsideRuns.has(e.tool_use_id) && (runs.size > 0 || (await $.store.get(WORKFLOWS).catch(() => false)) === true)) {
        await log($, 'workflow', 'unknown', `spawn denied: agent ${e.workflow.agentIndex} of a run the fleet did not see start`)
        return { deny: 'This workflow agent belongs to a run the fleet did not see start, so it is refused.' }
      }
      const started = await next(e)
      if (started.agentId) keepUnguarded(started.agentId)
      return started
    }
    if (!e.parentAgentId) return notedSpawn($, e, await next(e))
    const role = await roleOf($, e.parentAgentId)
    if (!role) {
      // An agent the fleet cannot place and the engine does not list (a retried workflow agent, say) starts nothing while a Controller's workflow runs.
      if (activeRuns() && !unguarded.has(e.parentAgentId) && !(await $.agent.list()).some(a => a.id === e.parentAgentId)) {
        await log($, 'guard', 'unplaced', `spawn denied under agent ${e.parentAgentId} while a Controller workflow runs`)
        return { deny: 'An agent the fleet cannot place starts no agent while a Controller\'s workflow runs.' }
      }
      return notedSpawn($, e, await next(e))
    }
    const c = role.console
    const live = liveBackRoom(await $.agent.list(), c) + workflowHeld(c)
    // Reserve inside the state write, so parallel spawns in one turn cannot all pass the check.
    const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const fresh = Date.now() - 120000
    let admitted = false
    await update($, reserving, list => {
      const current = list.filter(r => r.at > fresh)
      const pending = current.filter(r => r.controller === c.callSign).length
      admitted = live + pending < c.budget
      return admitted ? [...current, { controller: c.callSign, token, at: Date.now() }] : current
    })
    if (!admitted) {
      await log($, 'budget', c.callSign, `spawn denied: ${live} in flight of ${c.budget}`)
      return { deny: `${c.callSign} has ${live} of its ${c.budget} back-room agents in flight. Ask Flight for more, or wait for one to finish.` }
    }
    try {
      const started = await next(e)
      const child = started.agentId
      // A back room's shell starts where its parent's is.
      if (child && !shellDirs.has(child)) rememberShell(child, trackedDir(e.parentAgentId))
      // Persist the parent link: the engine drops finished agents from its list, and a running back room must stay guarded.
      if (child) await update($, lineage, list => [...list.filter(l => l.agentId !== child), { agentId: child, parentId: e.parentAgentId as string }].slice(-2000))
      return started
    } finally {
      await update($, reserving, list => list.filter(r => r.token !== token))
    }
  }).catch(($, e, next) => (next.called || !e.parentAgentId ? next(e) : { deny: 'The fleet guard could not check the back-room budget, so it refused.' }))

  // Retune: rewrite a tuned Controller's model and effort on every request it sends.
  on('turn.step', async function* ($, e, next) {
    const c = e.agentId ? await tunedConsole($, e.agentId) : undefined
    if (!c?.tune) {
      if (e.agentId) return yield* next(e)
      const before = await $.session.messages().catch(() => [])
      const response = yield* next(e)
      const text = response.answer.trim()
      if (text) {
        const prev = [...before].reverse().find(m => m.text.trim() !== '')
        spoken = [...spoken, { text, after: prev?.text.trim() ?? '' }].slice(-60)
      }
      return response
    }
    const step = { ...e, ...(c.tune.model ? { model: c.tune.model } : {}), ...(c.tune.effort ? { effort: c.tune.effort as typeof e.effort } : {}) }
    await markApplied($, c, `${step.model} ${step.effort ?? 'default'}`)
    return yield* next(step)
  })

  // Loops and poll: every Controller turn's report is recorded; a gate or a contract change opens a poll item.
  on('turn.start', async ($, e, next) => {
    const started = await next(e)
    if (!(e as { agentId?: string }).agentId) {
      flightBusy = true
      busySince = Date.now()
      flightActivity = 'Thinking'
      if (app) void pushState($, app).catch(() => undefined)
      // A plugin load that skips session.start (its folder changed mid-session) starts no supervisor,
      // so every turn of Flight's makes sure one is running while this session wants the app.
      void followApp($).catch(() => undefined)
    }
    return started
  })

  // The app's working line: each of Flight's own tool calls says what it is doing, then back to thinking.
  on('tool.call', async ($, e, next) => {
    if (e.agentId) return next(e)
    flightActivity = activityOf(e as never)
    if (app) void pushState($, app).catch(() => undefined)
    try {
      return await next(e)
    } finally {
      if (flightBusy) flightActivity = 'Thinking'
    }
  }).catch(($, e, next) => next(e))

  // Flight's own questions: while the app runs they go to the app (and the phone), answered there or by
  // /console answer at the Mac; the hook waits by long-polling the app server, a $ call, so its own
  // budget does not run while the founder thinks. Without the app, the terminal dialog as before.
  // A Controller's question is one of these: its header is the poll item's id, and the fleet delivers
  // the founder's answer to that Controller itself, telling Flight what became of it (the context).
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    if (e.agentId) return next(e)
    const questions = ((e as { questions?: AskQuestion[] }).questions ?? []).filter(q => q.question)
    const answered = async (answers: Record<string, string>) => {
      const said = await deliverAnswers($, questions, answers).catch(async (err: unknown) => {
        await log($, 'ask', 'deliver', `failed: ${String(err).slice(0, 160)}`)
        return 'The fleet could not deliver the Controllers\' answers; /console poll lists what is still open.'
      })
      return said
    }
    // The ids on screen, on either path, so a report arriving meanwhile never replaces a question being answered.
    onScreen = new Set(questions.map(q => (q.header ?? '').toLowerCase()).filter(Boolean))
    try {
    if (app?.port && app.httpOk && questions.length) {
      const id = hex(8)
      flightAsk = { id, questions }
      void pushState($, app).catch(() => undefined)
      void alert($, `Flight asks: ${questions[0]!.question}`)
      $.ui.log(askText(questions))
      try {
        while (!next.signal.aborted) {
          const current = app
          if (!current?.port) break
          const r = await $.http.fetch(`http://127.0.0.1:${current.port}/bridge/answer?id=${id}`, { method: 'POST', headers: { 'x-bridge-key': current.key } })
          if (r.status === 200) {
            const got = JSON.parse(r.text) as { answers: Record<string, string>; annotations?: Record<string, unknown> }
            await log($, 'ask', id, `answered: ${JSON.stringify(got.answers).slice(0, 160)}`)
            const said = await answered(got.answers)
            return { result: { questions: (e as { questions: unknown }).questions, answers: got.answers, ...(got.annotations ? { annotations: got.annotations } : {}) }, ...(said ? { context: [said] } : {}) } as never
          }
          if (r.status !== 204) break
        }
      } catch {
        /* the app server went away: ask at the terminal instead */
      } finally {
        flightAsk = undefined
        if (app) void pushState($, app).catch(() => undefined)
      }
      if (next.signal.aborted) return { deny: 'The question was withdrawn.' }
    }
    const qs = questions.map(q => q.question ?? '')
    flightAsking = qs.join(' / ') || 'a question'
    if (app) void pushState($, app).catch(() => undefined)
    try {
      const r = await next(e)
      const got = r as { result?: { answers?: Record<string, string> }; isError?: boolean }
      if (got.isError || !got.result?.answers) return r
      const said = await answered(got.result.answers)
      // Core's own result object is returned with the line added, so core keeps its messages as they are.
      return (said ? { ...r, context: [...((r as { context?: readonly string[] }).context ?? []), said] } : r) as never
    } finally {
      flightAsking = undefined
      if (app) void pushState($, app).catch(() => undefined)
    }
    } finally {
      onScreen = new Set()
      void askQueue($).catch(() => undefined)
    }
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    let done
    try {
      done = await next(e)
    } finally {
      if (e.agentId) for (const r of runs.values()) r.live.delete(e.agentId)
      if (!e.agentId) {
        flightBusy = false
        flightActivity = ''
        if (app) void pushState($, app).catch(() => undefined)
        // Questions that arrived while Flight worked are put to it now its turn has ended.
        void askQueue($).catch((err: unknown) => log($, 'ask', 'queue', `not put to Flight: ${String(err).slice(0, 160)}`).catch(() => undefined))
      }
    }
    const agentId = e.agentId
    // Recorded without holding up the turn; a failure is audited, never silent.
    if (agentId) void recordReport($, agentId, e.answer).catch((err: unknown) => log($, 'poll', agentId, `report not recorded: ${String(err).slice(0, 160)}`))
    return done
  })

  on('command.run', { command: 'console' }, async ($, e) => ({ text: await runConsole($, e.args, PERSON_ORIGINS.has(e.origin?.kind ?? '')) }))
    .catch(() => ({ text: FAILED }))

  on('tool.call', { tool: /^mcp__mission-fleet__console$/ }, async ($, e) => {
    if (e.agentId) return { result: 'Only Flight runs the console tool; a Controller reports to Flight instead.', isError: true }
    const raw = typeof (e as { args?: unknown }).args === 'string' ? (e as { args: string }).args : ''
    // An app op relayed through Flight carries a one-time code minted for exactly these args: the founder's own.
    const { args, code } = splitRelayCode(raw)
    const fromApp = spendRelayCode(relayCodes, code, args, Date.now())
    if (code && !fromApp) return { result: 'That app code is unknown, used or expired (a later answer from the app replaces an earlier one); send it again from the app if it still matters.', isError: true }
    // A call that carries an app code is the app's op passed on by Flight: the one tool call that is evidence of the founder's word.
    return { result: await runConsole($, args, fromApp, fromApp) }
  }).catch(() => ({ result: FAILED, isError: true }))
}

async function runConsole($: EngineInterface, args: string, fromPerson: boolean, relayed = false): Promise<string> {
  // An answer is free text, so it is taken whole, before flag parsing could read words of it as flags.
  // An answer by id may also come from Flight's tool, passing on an answer given in chat.
  if (/^\s*answer\b/i.test(args)) {
    const rest = args.replace(/^\s*answer\s*/i, '')
    const [, first = '', text = ''] = /^(\S*)\s*([\s\S]*)$/.exec(rest.trim()) ?? []
    if (POLL_ID.test(first)) return answerById($, first.toUpperCase(), text, fromPerson, relayed)
    if (!fromPerson) return "Flight's questions are the founder's to answer: type /console answer yourself, or use the app."
    return answerAsk($, rest)
  }
  const free = freeText(args)
  const parsed: Parsed = free ? { verb: free.verb, rest: free.target ? [free.target] : [], flags: {} } : parseArgs(args)
  const { verb, rest, flags, error } = parsed
  if (error) return `${error}\n${USAGE}`

  if (verb === 'staff') return staff($, rest[0], flags)

  const fleet = await read($, consoles)

  if (verb === 'list') {
    if (fleet.length === 0) return 'No consoles staffed. /console staff <front> starts one.'
    const agents = await $.agent.list()
    return fleet
      .map(c => {
        const a = agents.find(x => x.id === c.agentId)
        const state = listState(c, agents)
        const ran = c.applied ? `ran ${c.applied}` : c.model
        return `${c.callSign.padEnd(14)} ${state}  ${ran}  ${a?.type ?? '-'}  ${c.project ? `${c.front}/${c.project}` : c.front}  agent ${c.agentId}`
      })
      .join('\n')
  }

  if (verb === 'call') {
    const [sign, ...words] = rest
    const text = free ? free.text : words.join(' ')
    const c = fleet.find(x => x.callSign === callSignOf(sign ?? '') && holdsSeat(x))
    if (!c) return `No staffed console ${sign ?? ''}. /console list shows the fleet.`
    if (text === '') return USAGE
    const sent = await $.session.send({ to: { agentId: c.agentId }, text })
    await log($, 'call', c.callSign, sent.isDelivered ? 'delivered' : `refused: ${sent.reason}`)
    if (!sent.isDelivered) return `Call to ${c.callSign} not delivered: ${sent.reason}`
    await addLoop($, { from: 'FLIGHT', to: c.callSign, kind: 'call', text })
    return `Called ${c.callSign}. Its answer arrives as a status check.`
  }

  if (verb === 'retune') {
    const [sign, model, effort] = rest
    const c = fleet.find(x => x.callSign === callSignOf(sign ?? '') && holdsSeat(x))
    if (!c) return `No staffed console ${sign ?? ''}. /console list shows the fleet.`
    if (!model) return `retune needs a model, or - to keep it. Allowed: ${modelForms()}.\n${USAGE}`
    const picked = model === '-' ? undefined : resolveModel(model)
    if (picked && 'error' in picked) return picked.error
    if (effort !== undefined && !(EFFORTS as readonly string[]).includes(effort)) return `effort must be one of ${EFFORTS.join(', ')}.`
    const tune = {
      ...(picked ? { model: picked.id } : c.tune?.model ? { model: c.tune.model } : {}),
      ...(effort ? { effort } : c.tune?.effort ? { effort: c.tune.effort } : {}),
    }
    await update($, consoles, list => list.map(x => (x.agentId === c.agentId && x.callSign === c.callSign ? { ...x, tune } : x)))
    const label = `${tune.model ?? 'its model'} ${tune.effort ?? 'its effort'}`
    await log($, 'retune', c.callSign, label)
    return `${c.callSign} retuned to ${label}, from its next model request. /console list shows what its last request ran on.`
  }

  if (verb === 'app') {
    if (!fromPerson) return 'The app is started by the founder: type /console app.'
    const name = rest[0]?.toLowerCase()
    if (name === 'stop') {
      await forgetApp($)
      return stopApp($)
    }
    if (rest.length > 1 || (name !== undefined && !APP_NAME.test(name))) return 'A session name is letters, digits and dashes, 1 to 40 characters.'
    if (app?.port) return startApp($, name)
    const sid = await rememberApp($, name)
    const text = await startApp($, name, sid)
    if (!currentApp()?.port) {
      await forgetApp($)
      return text
    }
    void superviseApp($).catch(() => undefined)
    return text
  }

  if (verb === 'poll') {
    const all = await read($, poll)
    const open = all.filter(p => p.state === 'open')
    const replaced = all.filter(p => p.state === 'superseded').slice(-3)
    const lines: string[] = []
    const listed = (p: PollItem) => {
      lines.push(`${p.id}  ${p.from}${p.urgent ? ' (urgent)' : ''}  ${p.kind}: ${p.title}${p.targets?.length ? `  (tells: ${p.targets.join(', ')})` : ''}`)
      if (p.kind !== 'todo') optionsOf(p).forEach((o, k) => lines.push(`      ${k + 1}) ${o.label}${o.does ? ` - ${o.does}` : ''}`))
    }
    // The founder's items and Flight's own, apart: an engineering item never waits on the founder.
    const forFounder = open.filter(p => routeOf(p) === 'founder')
    const forFlight = open.filter(p => routeOf(p) === 'engineering')
    forFounder.forEach(listed)
    if (forFounder.length === 0) lines.push('Nothing is waiting on the founder.')
    else lines.push('', 'Flight asks each question as its own, in the app and here; check off a to-do with /console done <id>.')
    if (forFlight.length) {
      lines.push('', 'For Flight (engineering, decided without the founder): answer a question with /console answer <id> <n|text>, close a to-do it ran with /console done <id>.')
      forFlight.forEach(listed)
    }
    const untold = all.filter(p => isClosed(p) && !p.outcomeToldAt && p.kind !== 'advisory' && Date.now() - Date.parse(p.decidedAt ?? p.at) <= REPEAT_WINDOW)
    if (untold.length) lines.push('', ...untold.map(p => `closed, ${p.from} not yet told: ${p.id} ${p.title.slice(0, 100)}`), '/console tell <id> sends it.')
    if (replaced.length) lines.push('', 'Recently replaced by a newer report:', ...replaced.map(p => `  ${p.id}  ${p.from}: ${p.title.slice(0, 100)}`))
    return lines.join('\n')
  }

  if (verb === 'loops') {
    const sign = rest[0] ? callSignOf(rest[0]) : undefined
    const list = (await read($, loops)).filter(l => !sign || l.from === sign || l.to === sign).slice(-15)
    return list.length ? list.map(l => `${l.at.slice(11, 16)}  ${l.from} -> ${l.to}  ${l.kind}: ${l.text.split('\n')[0]?.slice(0, 140) ?? ''}`).join('\n') : 'No loop traffic yet.'
  }

  if (verb === 'dismiss-gate') {
    if (!fromPerson) return 'Dismissing a gate is the founder\'s: type /console dismiss-gate <id> yourself, or use the app.'
    return dismissGate($, rest[0] ?? '')
  }

  if (verb === 'workflows') {
    if (!fromPerson) return 'Controller workflows are the founder\'s to turn on or off: type /console workflows on|off yourself.'
    if (rest[0] === 'on' || rest[0] === 'off') {
      await $.store.set(WORKFLOWS, rest[0] === 'on')
      await log($, 'workflows', 'fleet', rest[0])
      return rest[0] === 'on'
        ? 'Controller workflows are on: a Controller may run an inline Workflow script the guard can read, every agent() sized, within its back-room budget.'
        : 'Controller workflows are off: only Flight runs workflows.'
    }
    return `Controller workflows are ${(await $.store.get(WORKFLOWS).catch(() => false)) === true ? 'on' : 'off'}. /console workflows on|off changes it.`
  }

  if (verb === 'done') {
    if (!fromPerson) return flightDone($, rest[0] ?? '')
    return checkOff($, rest[0] ?? '')
  }

  if (verb === 'tell') {
    if (!fromPerson) return 'Telling a Controller how its item closed is the founder\'s: the app sends it, or type /console tell <id> yourself.'
    return tellClosed($, rest[0] ?? '')
  }

  if (verb === 'stand-down' || verb === 'dismiss') {
    const c = fleet.find(x => x.callSign === callSignOf(rest[0] ?? '') && holdsSeat(x))
    if (!c) return `No staffed console ${rest[0] ?? ''}.`
    const text = verb === 'dismiss'
      ? 'Dismissed by Flight: stop now. Write nothing to any file, make no git calls, and reply with one line: dismissed.'
      : `Stand down. Append a dated handoff headed ${c.callSign} (state, open work, next) to the "${c.front}" front's progress.md, report it in your four lines, and end.`
    const sent = await $.session.send({ to: { agentId: c.agentId }, text })
    if (!sent.isDelivered) {
      await log($, verb, c.callSign, `refused: ${sent.reason}`)
      return `${verb === 'dismiss' ? 'Dismissal' : 'Stand-down'} to ${c.callSign} not delivered: ${sent.reason}. It is still listed as staffed.`
    }
    await update($, consoles, list => list.map(x => (x.agentId === c.agentId && x.callSign === c.callSign ? { ...x, status: 'stood-down' as const } : x)))
    await log($, verb, c.callSign, verb === 'dismiss' ? 'dismissed, nothing written' : 'handoff requested')
    return verb === 'dismiss' ? `${c.callSign} dismissed; nothing is written.` : `${c.callSign}: handoff requested; it stands down once the handoff is written.`
  }

  return USAGE
}

type Role = { kind: GuardRole; console: Console }

// The founder's standing switch for Controller workflows, kept in the plugin's store. Off unless set.
const WORKFLOWS = 'controllerWorkflows'
/**
 * Each admitted Controller workflow, by the Workflow tool call that started it: whose it is, how many
 * agents it may start, how many it has started, and when it last started one. A run is never forgotten
 * while it may still spawn (only the oldest beyond 200 are dropped); the half hour since its last start
 * decides only whether it still holds room and keeps unplaced agents refused.
 */
type Run = { callSign: string; agentId: string; cap: number; started: number; live: Set<string>; at: number; runId?: string }
const runs = new Map<string, Run>()
const RUN_TTL = 30 * 60_000
// A run with an agent that has not ended stays live this long after its last start, in case an end is never seen.
const RUN_MAX = 6 * 60 * 60_000
// A run holds room while it may still start an agent or has one running, up to RUN_MAX after its last start.
const recent = (r: Run) => Date.now() - r.at <= (r.live.size > 0 || r.started < r.cap ? RUN_MAX : RUN_TTL)
/** Agents of workflows the fleet does not guard (Flight's own), so the unplaced-agent refusal leaves them alone. */
const unguarded = new Set<string>()
/** Workflow calls seen made by an agent outside the fleet (Flight, or one of Flight's own agents): their runs are not the fleet's to cap. */
const outsideRuns = new Set<string>()
const keepUnguarded = (id: string) => {
  unguarded.add(id)
  if (unguarded.size > 2000) unguarded.delete(unguarded.values().next().value as string)
}

/** The admitted run a workflow agent belongs to: by its Workflow call, or by the run id its first agent showed. */
function runOf(toolUseId: string, runId: string): Run | undefined {
  const byCall = toolUseId ? runs.get(toolUseId) : undefined
  if (byCall) return byCall
  return runId ? [...runs.values()].find(r => r.runId === runId) : undefined
}

function admit(toolUseId: string, run: Run) {
  runs.set(toolUseId, run)
  while (runs.size > 200) runs.delete(runs.keys().next().value as string)
}
/** Tools an unplaced agent may not use while a Controller's workflow runs: the shell, file writes and MCP shells. */
const UNPLACED_REFUSED = /^(Bash|Write|Edit|NotebookEdit|Monitor|Agent|Task\w*|Workflow|SendMessage|mcp__.*(shell|exec|terminal|run_?command|run_?code|bash|write|edit|create).*)$/i

/** True while any admitted Controller workflow is within its half hour. */
function activeRuns(): boolean {
  // The unplaced-agent refusal outlasts the room: a retried agent can outlive its run's last start.
  return [...runs.values()].some(r => Date.now() - r.at <= RUN_MAX)
}

/** Agents a Controller's recent workflows hold, which the engine does not list. */
function workflowHeld(c: Console): number {
  return [...runs.values()].filter(r => r.agentId === c.agentId && recent(r)).reduce((n, r) => n + r.cap - (r.started - r.live.size), 0)
}

/**
 * How many more agents a Controller's workflow may start: its budget less its listed back room and the
 * agents of its workflows admitted in the last half hour, which the engine does not list.
 */
function workflowRoom(c: Console, agents: Parameters<typeof liveBackRoom>[0]): number {
  // A run holds its whole cap less the agents that have ended: one started and still running holds its place.
  const running = workflowHeld(c)
  return Math.max(0, c.budget - liveBackRoom(agents, c) - running)
}

/**
 * The console repo's worktrees beside it in its front's folder, `<front>/<repo>-<slug>`: each such
 * folder whose `.git` file registers it under `<repo>/.git/worktrees/` (registersWorktree). Read from
 * the disk, never from a name, so a separate repository named the same way is not one. None for a
 * console whose directory is not a repo one level under its front's folder, or one with no folder on
 * record; a folder that cannot be read is left out.
 */
async function worktreesBeside($: EngineInterface, c: Console): Promise<string[]> {
  const repo = c.cwd.replace(/\/+$/, '')
  const home = c.cloneHome?.replace(/\/+$/, '')
  if (!home || repo.slice(0, repo.lastIndexOf('/')) !== home) return []
  const prefix = `${repo.slice(repo.lastIndexOf('/') + 1)}-`
  const out: string[] = []
  for (const entry of await $.fs.list(home).catch(() => [])) {
    if (entry.kind !== 'dir' || !entry.name.startsWith(prefix)) continue
    const text = await $.fs.read(`${home}/${entry.name}/.git`).catch(() => '')
    if (registersWorktree(text, repo, `${home}/${entry.name}`)) out.push(`${home}/${entry.name}`)
  }
  return out
}

/**
 * What the guard judges a console's call against: the clone scope on its record and the worktrees beside its
 * repo, read only when the call's text or its start names one (by the repo's name and a dash).
 */
async function guardScope($: EngineInterface, c: Console, text: string, start: string | undefined): Promise<{ clone?: CloneScope; worktrees: string[] }> {
  // A console staffed before clones were allowed has no folder on record, so it clones nothing; one
  // staffed while a clone landed only in its own front has no fronts on record, so it keeps that.
  const clone = c.cloneHome ? { home: c.cloneHome, fronts: c.cloneFronts ?? [c.front] } : undefined
  const beside = `${c.cwd.replace(/\/+$/, '').split('/').pop() ?? ''}-`
  const worktrees = beside.length > 1 && (text.includes(beside) || (start ?? '').includes(beside)) ? await worktreesBeside($, c) : []
  return { clone, worktrees }
}

/** The prefix the engine puts before a refusal from `$.fs.stat`: `<plugin>: $.fs.stat: `, as in `mission-fleet: $.fs.stat: ENOENT /a/b`. */
const STAT_REFUSAL_PREFIX = /^[^:]*: \$\.fs\.stat: /
/**
 * The engine's own failure from `$.fs.stat`: `<plugin>: $.fs.stat(<path>) failed: <errno>`, as in
 * `mission-fleet: $.fs.stat(/a/b) failed: ENOENT` (read live under engine 2.1.296). The errno is the message's last word,
 * after the path, so a path that holds the word (a folder called ENOENT) cannot stand in for it.
 */
const STAT_FAILED_ERRNO = /\) failed: (ENOENT|ENOTDIR)$/

/** True for the engine's answer that a path is not there: its `ENOENT`, or `ENOTDIR` when a folder on the way is a file. */
function isNotThere(error: unknown): boolean {
  const code = (error as { code?: unknown } | undefined)?.code
  if (typeof code === 'string') return code === 'ENOENT' || code === 'ENOTDIR'
  // The engine rejects with a HooksError that carries no code; its message is the engine's prefix, then the answer.
  // The answer counts only when it opens with the errno, so a message that names a path holding the word (a folder
  // called ENOENT, refused with EACCES) is not one.
  const message = String((error as { message?: unknown } | undefined)?.message ?? error)
  if (STAT_FAILED_ERRNO.test(message)) return true
  return /^(ENOENT|ENOTDIR)\b/.test(message.replace(STAT_REFUSAL_PREFIX, ''))
}

/**
 * Where the engine says a path lands (every link followed), or undefined when the engine answers that it leads nowhere:
 * `$.fs.stat` rejects `ENOENT` for a missing path, resolves without a `realPath` for a link whose target is gone, and
 * rejects with the OS's errno for anything else. Any other failure, and an answer with no place for a path that is
 * there, throw: the contract cannot tell a path it would not answer (a refusal, a hook above withholding it) from one that
 * is not there by anything but that code, so the guard reads those as unanswered and refuses.
 */
const landsAt = ($: EngineInterface) => async (path: string): Promise<string | undefined> => {
  let stat
  try {
    stat = await $.fs.stat(path, { resolve: true })
  } catch (error) {
    if (isNotThere(error)) return undefined
    throw error
  }
  if (stat.realPath !== undefined) return stat.realPath
  if (stat.isLink && stat.kind === 'other') return undefined
  throw new Error(`the engine gave no place for ${path}`)
}

/**
 * Who an agent is in the fleet, read live from the engine's own parent chain:
 * a console's agent (by id, or by its reserved name while staffing) is a
 * Controller; anything beneath one is its back room. Every console counts,
 * staffed or not, so a dismissed Controller's running back room stays guarded.
 */
async function roleOf($: EngineInterface, agentId: string): Promise<Role | undefined> {
  const fleet = await read($, consoles)
  if (fleet.length === 0) return undefined
  const agents = await $.agent.list()
  const recorded = new Map((await read($, lineage)).map(l => [l.agentId, l.parentId]))
  return placeAgent(agents, fleet, recorded, agentId)
}

/** Active agents beneath a console's Controller, at any depth. */
function liveBackRoom(agents: { id: string; parentId?: string; name?: string; status: string }[], c: Console): number {
  const roots = new Set(agents.filter(a => (c.agentId !== '' && a.id === c.agentId) || (c.agentId === '' && a.parentId === undefined && a.name === c.name)).map(a => a.id))
  const below = new Set<string>()
  let grew = true
  while (grew) {
    grew = false
    for (const a of agents) {
      if (a.parentId && (roots.has(a.parentId) || below.has(a.parentId)) && !below.has(a.id) && !roots.has(a.id)) {
        below.add(a.id)
        grew = true
      }
    }
  }
  return agents.filter(a => below.has(a.id) && ACTIVE_STATUS.has(a.status)).length
}

async function tunedConsole($: EngineInterface, agentId: string): Promise<Console | undefined> {
  return (await read($, consoles)).find(c => c.agentId === agentId && holdsSeat(c))
}

async function markApplied($: EngineInterface, c: Console, applied: string) {
  if (c.applied === applied) return
  await update($, consoles, list => list.map(x => (x.agentId === c.agentId ? { ...x, applied } : x)))
}

async function findRoot($: EngineInterface): Promise<string | undefined> {
  let dir = await $.session.root()
  for (let i = 0; i < 8 && dir; i++) {
    try {
      await $.fs.read(`${dir}/_command/trackers/fronts.md`)
      return dir
    } catch {
      const up = dir.replace(/\/[^/]+$/, '')
      if (up === dir) break
      dir = up
    }
  }
  return undefined
}

/** Where a front's spokes may be: <front>/<name>.md (single-project) or <front>/<project>/<project>.md (multi-project). */
async function spokeCandidates($: EngineInterface, frontDir: string, project?: string): Promise<string[]> {
  if (project) return [`${frontDir}/${project}/${project}.md`, `${frontDir}/${project}.md`]
  const candidates: string[] = []
  const entries = await $.fs.list(frontDir).catch(() => [])
  for (const e of entries) {
    if (e.kind === 'file' && e.name.endsWith('.md') && !NOT_SPOKES.has(e.name)) candidates.push(`${frontDir}/${e.name}`)
    if (e.kind === 'dir' && !e.name.startsWith('.') && e.name !== 'tasks') candidates.push(`${frontDir}/${e.name}/${e.name}.md`)
  }
  return candidates
}

/** The portfolio's fronts: each folder under _command/portfolio with a front's name and a hub, sorted. */
async function frontsOf($: EngineInterface, root: string): Promise<string[]> {
  const fronts: string[] = []
  for (const e of await $.fs.list(`${root}/_command/portfolio`).catch(() => [])) {
    if (e.kind !== 'dir' || !FRONT.test(e.name)) continue
    const entries = await $.fs.list(`${root}/_command/portfolio/${e.name}`).catch(() => [])
    if (entries.some(x => x.kind === 'file' && x.name === '_front.md')) fronts.push(e.name)
  }
  return fronts.sort()
}

async function spokesOf($: EngineInterface, frontDir: string, project: string | undefined): Promise<{ file: string; path: string; base?: string }[]> {
  const candidates = await spokeCandidates($, frontDir, project)
  const found: { file: string; path: string; base?: string }[] = []
  for (const file of candidates) {
    let text
    try {
      text = await $.fs.read(file)
    } catch {
      continue
    }
    const path = spokePath(text)
    const base = spokeField(text, 'base_branch')
    if (path && isInsideRelative(path)) found.push({ file, path, ...(base ? { base } : {}) })
    if (project && found.length) break
  }
  return found
}

/**
 * Places every live console in a colour slot and keeps the map in the store, writing only when it
 * changed. A map the store cannot read is never written over: the call fails instead.
 */
function keepSlots($: EngineInterface): Promise<Slots> {
  const run = slotChain.then(async () => {
    const map = asSlots(await $.store.get(SLOTS_KEY))
    const next = placeSlots(map, await read($, consoles))
    if (next !== map) await $.store.set(SLOTS_KEY, next)
    return next
  })
  slotChain = run.catch(() => undefined)
  return run
}

/**
 * How the protection read makes a process call on the host: by argument vector, in the directory given, within the
 * time given. A call that cannot start, outlasts its time or answers in no shape reads as failed, never as an answer.
 */
const runsOn = ($: EngineInterface): ProtectionRun => async (c, cwd) => {
  try {
    return replyOf(await $.process.run(c.argv, { cwd, timeoutMs: c.timeoutMs, ...(c.env ? { env: c.env } : {}) }))
  } catch (err) {
    return { failed: String(err instanceof Error ? err.message : err) }
  }
}

async function staff($: EngineInterface, front: string | undefined, flags: Record<string, string>): Promise<string> {
  if (!front) return USAGE
  const project = flags.project
  if (!FRONT.test(front) || (project !== undefined && !FRONT.test(project))) return `"${project ?? front}" is not a front or project name (letters, digits, - and _ only).`
  const picked = flags.model ? resolveModel(flags.model) : undefined
  if (picked && 'error' in picked) return `--model: ${picked.error}`
  if (flags.effort && !(EFFORTS as readonly string[]).includes(flags.effort)) return `--effort must be one of ${EFFORTS.join(', ')}.`
  const budget = flags.budget === undefined ? DEFAULT_BUDGET : /^\d{1,2}$/.test(flags.budget) ? Number(flags.budget) : NaN
  if (!(budget >= 0 && budget <= 20)) return '--budget must be a whole number from 0 to 20.'
  const label = flags.name
  if (label !== undefined && !LABEL.test(label)) return '--name must be letters, digits, - and _, 1 to 24 characters, starting with a letter or digit.'

  const root = await findRoot($)
  if (!root) return 'No portfolio found: no _command/trackers/fronts.md above this session\'s directory.'
  const frontDir = `${root}/_command/portfolio/${front}`
  const hub = `${frontDir}/_front.md`
  try {
    await $.fs.read(hub)
  } catch {
    return `No front "${front}": ${hub} does not exist.`
  }
  const spokes = await spokesOf($, frontDir, project)
  if (project && spokes.length === 0) return `No project "${project}" on front "${front}": no spoke with a path found.`
  if (label !== undefined && !project && (await spokesOf($, frontDir, label)).length > 0) return `--name ${label} reads as project ${label}'s call sign; pick another label.`
  const repoDir = commonDir(spokes.map(x => x.path))
  const cwd = flags.cwd ?? (repoDir ? `${root}/${repoDir}` : root)
  // A clone of any repository lands one level under the folder of any front the portfolio has now.
  const cloneHome = `${root}/fronts/${front}`
  const cloneFronts = [...new Set([...(await frontsOf($, root)), front])].sort()

  const scope = project ? `${front}-${project}` : front
  let callSign = callSignOf(scope, label)
  let name = ''
  let siblings: string[] = []

  // Choose and reserve the call sign inside the state write, so two overlapping staff calls cannot take one sign.
  // A sign is taken while a live console holds it, and for good once a console of another scope has had it.
  // A stood-down record of this scope stays while the engine lists its agent, ended or not, because a message may resume an
  // ended one and it must still be guarded as a Controller; it holds its sign only while the agent has not ended. Once the
  // agent has left the list the record is dropped here. The list is read live and only when such a record exists. An
  // unreadable list counts as unread: every record is kept and holds its sign. A record whose agent is missing from this
  // snapshot is dropped, so the snapshot is taken just before the write.
  let listFailed = false
  const agentsSeen = (await read($, consoles)).some(c => stoodDownOf(c, front, project))
    ? await $.agent.list().catch(() => {
      listFailed = true
      return undefined
    })
    : undefined
  let holder: Console | undefined
  let foreign = false
  let running: Console | undefined
  await update($, consoles, list => {
    const kept = withoutGone(list, front, project, agentsSeen)
    const live = kept.filter(isLive)
    const elsewhere = new Set(kept.filter(c => c.front !== front || c.project !== project).map(c => c.callSign))
    callSign = freeSign(scope, label, signsTaken(kept, front, project, agentsSeen))
    foreign = elsewhere.has(callSign)
    holder = live.find(c => c.callSign === callSign)
    running = kept.find(c => stoodDownOf(c, front, project) && c.callSign === callSign && claimsSign(c, agentsSeen))
    if (foreign || holder || running) return list
    name = `console-${callSign.toLowerCase()}`
    siblings = live.filter(c => c.front === front && c.project === project).map(c => c.callSign)
    const reserved: Console = {
      callSign, front, ...(project ? { project } : {}), name, agentId: '', cwd, budget,
      protectedBranches: [...new Set(spokes.flatMap(x => protectedFromSpoke(x.base)))], cloneHome, cloneFronts,
      model: picked && !picked.bare ? picked.id : flags.model ?? 'default', ...(flags.effort ? { tune: { effort: flags.effort } } : {}), staffedAt: new Date().toISOString(), status: 'staffing',
    }
    // A stood-down record of an ended agent that is still listed stays beside it under the same call sign, for its guard.
    return [...kept, reserved]
  })
  if (listFailed) await log($, 'staff', callSign, 'agent list not read: stood-down records kept, their signs held')
  if (foreign) return `${callSign} already names a console of another front or project; pick another label.`
  if (holder) return `${callSign} is already ${holder.status} (agent ${holder.agentId || 'starting'}). Use /console call ${callSign} <message>.`
  if (running) return `${callSign} is stood down but its agent ${running.agentId} still runs, and stays guarded as a Controller. Pick another label; this one frees when that agent ends, once it finishes its handoff or is stopped.`
  const mark = label ?? (callSign === callSignOf(scope) ? undefined : callSign.slice(callSignOf(scope).length + 1))
  // Its colour in the app: the one it had before, unless a console staffed earlier holds it.
  await keepSlots($).catch((err: unknown) => log($, 'slots', callSign, `not kept: ${String(err).slice(0, 120)}`))

  const release = () => update($, consoles, list => list.filter(c => !(c.callSign === callSign && isStaffing(c))))
  // Whether the server protects each base the guard keeps a Controller off. Warn only: it never refuses, and every
  // failure reads as an unknown finding. Read on every staffing, so a restaffed console meets a protection removed since.
  // Read before the spawn's try, and caught here, so a failure of the check can never reach release-and-throw.
  let risks: string[]
  try {
    // A spoke path names its repo in a risk line only when it is plain; one that is not is skipped, and its text goes to the audit log.
    const { dirs, skipped, lines } = usableDirs(spokes.map(x => ({ cwd: `${root}/${x.path}`, label: x.path, branches: protectedFromSpoke(x.base) })))
    for (const label of skipped) await log($, 'protection', callSign, `spoke path not checked, its label is not plain: ${label}`).catch(() => undefined)
    const found = await checkBases(runsOn($), dirs)
    risks = [...lines, ...riskLines(found)]
    // What the remote or the process said goes to the audit log only, one line per finding; the order carries fixed phrases.
    for (const f of found) await log($, 'protection', callSign, `${f.repo} ${f.branch} ${f.status}${f.raw ? `: ${f.raw}` : ''}`).catch(() => undefined)
  } catch {
    // A backstop only: checkBases and runsOn catch each call themselves, so nothing is expected to reach here.
    risks = [CHECK_FAILED_LINE]
  }
  let spawned: Awaited<ReturnType<EngineInterface['agent']['spawn']>>
  try {
    spawned = await $.agent.spawn({
      prompt: staffingOrder({ front, ...(project ? { project } : {}), callSign, ...(mark ? { label: mark } : {}), siblings, root, hub, spokes: spokes.map(x => x.file), cwd, budget, progress: `${frontDir}/progress.md`, clone: { home: cloneHome, fronts: cloneFronts }, risks }),
      description: `${callSign} console`,
      subagentType: `mission-fleet:${CONTROLLER_TYPE}`,
      name,
      cwd,
      // A bare alias goes to the engine as the alias, which picks its own id; every other form goes as the resolved id.
      ...(picked ? { model: picked.bare ? flags.model : picked.id } : {}),
    })
  } catch (err) {
    await release()
    throw err
  }
  if (spawned.deny !== undefined || !spawned.agentId) {
    const why = spawned.deny ?? 'no agent id returned'
    await release()
    await log($, 'staff', callSign, `denied: ${why}`)
    return `Could not staff ${callSign}: ${why}`
  }

  const agentId = spawned.agentId
  await update($, consoles, list =>
    list.map(c => (c.callSign === callSign && isStaffing(c) ? { ...c, agentId, model: spawned.model, status: 'staffed' as const } : c)),
  )
  // Its shell starts in the console's directory.
  rememberShell(agentId, cwd)
  await log($, 'staff', callSign, `agent ${agentId} on ${spawned.model} in ${cwd}`)
  // What waited while no console held this call sign: its front's held advisories.
  const handed = await deliverHeld($, { callSign, front, agentId })
  const said = handed === undefined ? '' : handed ? ' It was handed the advisories held for its front.' : ' The advisories held for its front did not reach it; they stay held.'
  return `${callSign} staffed as ${name} (agent ${agentId}, ${spawned.model}) in ${cwd}. Its first status check arrives when it finishes reading the hub.${said}${riskReply(risks)}`
}

/**
 * Hands a staffed Controller the advisories held for its front, in one message. Delivered clears
 * them; refused leaves them held. Undefined when none wait.
 */
async function deliverHeld($: EngineInterface, seat: Pick<Console, 'callSign' | 'front' | 'agentId'>): Promise<boolean | undefined> {
  const advisories = (await read($, pending)).filter(a => a.front === seat.front)
  const text = advisoryText(seat.callSign, advisories)
  if (!text) return undefined
  const sent = await $.session.send({ to: { agentId: seat.agentId }, text })
  if (!sent.isDelivered) {
    await log($, 'held', seat.callSign, `advisories NOT delivered: ${sent.reason}`)
    return false
  }
  const ids = new Set(advisories.map(a => a.id))
  await update($, pending, list => list.filter(a => !ids.has(a.id)))
  await log($, 'held', seat.callSign, `${advisories.length} advisories delivered`)
  return true
}

async function hold($: EngineInterface, front: string, text: string) {
  await update($, pending, list =>
    list.some(a => a.front === front && a.text === text)
      ? list
      : [...list, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, front, text, at: new Date().toISOString() }].slice(-200),
  )
}

/** Items a console asks: they are answered with decide, and a newer report from that console may replace them. */
const ASKED = (p: Pick<PollItem, 'kind'>) => p.kind === 'question' || p.kind === 'gate'
/** Closed for good: every state with an outcome to tell. Superseded is the Controller's own withdrawal, with nothing to tell. */
const isClosed = (p: PollItem) => outcomeText(p) !== undefined
const REPEAT_WINDOW = 14 * 24 * 3_600_000

/**
 * The item a report's line lists again after it was closed: the same thing (sameItem), raised by the
 * same Controller, not only its call sign, closed in the last 14 days. An advisory is never one; an id named in the line counts for nothing.
 */
function repeatOf(list: readonly PollItem[], i: Pick<PollItem, 'kind' | 'title' | 'agentId'>, now: number): PollItem | undefined {
  return [...list].reverse().find(p =>
    p.agentId === i.agentId && p.kind !== 'advisory' && isClosed(p) && now - Date.parse(p.decidedAt ?? p.at) <= REPEAT_WINDOW && sameItem(p, i))
}

/**
 * A Controller's report, read for what it asks of the founder. Each decision opens a question with the
 * Controller's options. A report in the old shape (no decisions, to-dos or notes) whose blocked line says
 * something opens one item asked as Go or No-go (a Controller staffed before decisions were asked); in
 * the new shape the blocked line only points at the blocks below. Each to-do opens a to-do, never a
 * question; notes open nothing. A contract change opens an advisory only when another front's map
 * names this scope. A report that lists decisions (or says none) is that console's whole list: an
 * open question or gate it does not list again is replaced, and one it lists again keeps its id (with
 * the options as now written, unless an answer to it is on its way). A new gate replaces only earlier
 * gates. An item whose answer the app has sent to Flight is never replaced: the founder's answer wins.
 */
async function recordReport($: EngineInterface, agentId: string, answer: string) {
  const c = (await read($, consoles)).find(x => x.agentId === agentId)
  if (!c || !answer.trim()) return
  await addLoop($, { from: c.callSign, to: 'FLIGHT', kind: 'status', text: answer.trim() })
  await watchFrom($, c, answer)
  const report = parseReport(answer)
  const items: Omit<PollItem, 'id'>[] = []
  const at = new Date().toISOString()
  const base = { at, from: c.callSign, agentId, detail: answer.trim(), state: 'open' as const }
  // Each question and to-do carries who reads it. A legacy blocked line and an advisory carry none, and read as the founder's.
  if (report.decisions) for (const d of report.decisions) items.push({ ...base, kind: 'question', title: d.question, ...(d.options.length ? { options: d.options } : {}), ...(d.urgent ? { urgent: true as const } : {}), audience: decisionAudience(d) })
  else if (report.todos === undefined && report.notes === undefined && !isNothing(report.blocked)) items.push({ ...base, kind: 'gate', title: report.blocked ?? '' })
  for (const t of report.todos ?? []) {
    const to = todoAudience(t)
    items.push({ ...base, kind: 'todo', title: to.text, audience: to.audience })
  }
  if (!isNothing(report.contract)) {
    const root = await findRoot($)
    const maps: { front: string; text: string }[] = []
    if (root) {
      for (const e of await $.fs.list(`${root}/_command/portfolio`).catch(() => [])) {
        if (e.kind !== 'dir') continue
        const text = await $.fs.read(`${root}/_command/portfolio/${e.name}/_map.md`).catch(() => '')
        if (text) maps.push({ front: e.name, text })
      }
    }
    const targets = [...new Set(dependentsOf(c.front, maps, c.front))]
    // A change no other front consumes has no one to tell, so nothing is asked.
    if (targets.length) items.push({ ...base, kind: 'advisory', title: `contract change: ${report.contract ?? ''}`, targets })
    else await log($, 'poll', c.callSign, `contract change, no dependent front: ${String(report.contract).slice(0, 120)}`)
  }
  // What this report replaces: a decisions list replaces questions and gates; a gate, earlier gates.
  const replaces = (p: PollItem) => (report.decisions !== undefined ? ASKED(p) : items.some(i => i.kind === 'gate') && p.kind === 'gate')
  const replacing = report.decisions !== undefined || items.some(i => i.kind === 'gate')
  if (items.length === 0 && !replacing) return
  let first = 0
  await update($, pollSeq, n => {
    first = (n ?? 0) + 1
    return (n ?? 0) + items.length
  })
  let fresh: PollItem[] = []
  let replaced: PollItem[] = []
  let repeats: { title: string; old: PollItem }[] = []
  let rerouted: { id: string; from: string; to: string }[] = []
  let raisedFresh = new Set<string>()
  const now = Date.now()
  await update($, poll, list => {
    const mine = (p: PollItem) => p.state === 'open' && p.from === c.callSign
    rerouted = []
    raisedFresh = new Set()
    // A question Flight is asking right now keeps its words: the founder's answer to it wins.
    const kept = list.map(p => {
      // A repeated to-do is raised to the founder by a founder line, as a question is, and never lowered.
      if (mine(p) && p.kind === 'todo') {
        const same = items.find(i => i.kind === 'todo' && sameItem(i, p))
        const to = same?.audience === undefined ? routeOf(p) : audienceAfterRelist(p, same.audience)
        if (to === routeOf(p)) return p
        rerouted.push({ id: p.id, from: routeOf(p), to })
        return { ...p, audience: to }
      }
      if (!mine(p) || !ASKED(p) || onScreen.has(p.id.toLowerCase())) return p
      const again = items.find(i => sameItem(i, p))
      if (again) {
        const options = again.options && JSON.stringify(again.options) !== JSON.stringify(p.options ?? []) ? { options: again.options } : {}
        const urgent = again.urgent && !p.urgent ? { urgent: true as const } : {}
        // An item the founder reads stays the founder's however the new line is marked; a founder line raises an engineering one.
        const raised = again.audience === undefined ? routeOf(p) : audienceAfterRelist(p, again.audience)
        const audience = raised !== routeOf(p) ? { audience: raised } : {}
        if (raised !== routeOf(p)) rerouted.push({ id: p.id, from: routeOf(p), to: raised })
        return Object.keys(options).length || Object.keys(urgent).length || Object.keys(audience).length ? { ...p, ...options, ...urgent, ...audience } : p
      }
      return replacing && replaces(p) ? { ...p, state: 'superseded' as const } : p
    })
    replaced = kept.filter((p, k) => p.state === 'superseded' && list[k]?.state === 'open')
    // A reworded question is a new item, so when this report replaces a question the founder read, every new question it files is the founder's.
    const raiseAll = replaced.some(p => routeOf(p) === 'founder')
    // A to-do repeating an open one from this Controller is left out; the open one stays.
    const todos = items.filter(i => i.kind === 'todo')
    const isNew = newTodos(kept.filter(p => mine(p) && p.kind === 'todo').map(p => p.title), todos.map(i => i.title))
    repeats = []
    // One already closed opens nothing: its Controller is told how it closed instead, through Flight.
    fresh = items
      .filter(i => (i.kind === 'todo' ? isNew[todos.indexOf(i)] : !kept.some(p => mine(p) && sameItem(p, i))))
      .filter(i => {
        const old = repeatOf(kept, i, now)
        if (old) repeats.push({ title: i.title, old })
        return !old
      })
      .map((i, k) => {
        const id = pollId(i.from, first + k)
        const raise = raiseAll && i.kind === 'question' && routeOf(i) !== 'founder'
        if (raise) raisedFresh.add(id)
        return { ...i, id, ...(raise ? { audience: 'founder' as const } : {}) }
      })
    return [...kept, ...fresh].slice(-200)
  })
  for (const p of replaced) await log($, 'replaced', p.id, `${c.callSign}: no longer asked`)
  // A re-listed line that raises an item to the founder: the old route and the new.
  for (const r of rerouted) await log($, 'route', r.id, `${r.to} (was ${r.from})`)
  // This hook has returned, so a send from here is refused under auto mode (MC-118): the outcome rides a tell relayed to Flight.
  const relayed = new Set<string>()
  for (const r of repeats) {
    const tell = !r.old.outcomeToldAt && !relayed.has(r.old.id)
    if (tell) {
      relayed.add(r.old.id)
      await relayToFlight($, `tell ${r.old.id}`)
    }
    await log($, 'repeat', r.old.id, `${c.callSign}: ${r.title.slice(0, 100)}${tell ? '; relayed tell' : ''}`)
  }
  for (const i of fresh) {
    await log($, i.kind === 'todo' ? 'todo' : 'asked', i.id, `${c.callSign} ${i.kind}: ${i.title.slice(0, 120)}`)
    // One line per routed item: who reads it.
    await log($, 'route', i.id, raisedFresh.has(i.id) ? 'founder (was engineering)' : routeOf(i))
  }
  // Only what is the founder's alerts the founder; an engineering item is Flight's alone.
  const asked = fresh.filter(i => i.kind !== 'todo' && routeOf(i) === 'founder')
  const todos = fresh.filter(i => i.kind === 'todo' && routeOf(i) === 'founder')
  // The alert names the call sign and a count, never the Controller's words.
  if (asked.length) await alert($, `${c.callSign} asks you ${asked.length === 1 ? 'a question' : `${asked.length} questions`}${asked.some(i => i.urgent) ? ' (urgent)' : ''}: Flight asks ${asked.length === 1 ? 'it' : 'them'} in the app and at the Mac.`)
  if (todos.length) await alert($, `${c.callSign} left you ${todos.length === 1 ? 'a to-do' : `${todos.length} to-dos`}: see the app's Flight tab, or /console poll.`)
  if (fresh.some(i => i.kind !== 'todo' || routeOf(i) === 'engineering')) await askQueue($).catch((err: unknown) => log($, 'ask', c.callSign, `not put to Flight: ${String(err).slice(0, 160)}`))
}

/** Questions put to Flight one batch at a time; a call while one is being put runs again once it is done. */
let putting = false
let again = false

/**
 * Puts the next batch of open questions to Flight while it is idle and asks nothing itself: one prompt,
 * waiting for Flight's turn if one starts first, telling it to ask them with AskUserQuestion. Each is
 * marked askedAt, so it is put again only after ASK_AGAIN if Flight never asked it; a prompt the
 * engine dropped or that threw unmarks them at once. The watch loop calls it too, so a question
 * waiting while Flight stays idle is put again.
 */
async function askQueue($: EngineInterface): Promise<void> {
  if (putting) {
    again = true
    return
  }
  if (flightBusy || flightAsk || flightAsking || onScreen.size) return
  putting = true
  try {
    const now = Date.now()
    const items = await read($, poll)
    const seats = await read($, consoles)
    // Two kinds of item reach Flight: engineering ones it decides or runs itself, and the founder's, which it asks.
    const decide = nextForFlight(items, now, seats)
    const asking = nextAsks(items, now, seats)
    const batch = [...asking, ...decide]
    if (!batch.length) return
    // The founder's question comes first and alone says "before anything else": engineering work waits until it is asked.
    const text = [asking.length ? askPrompt(asking) : '', decide.length ? decidePrompt(decide) : ''].filter(Boolean).join('\n\n')
    const ids = new Set(batch.map(p => p.id))
    const at = new Date(now).toISOString()
    await update($, poll, list => list.map(p => (ids.has(p.id) && p.state === 'open' ? { ...p, askedAt: at } : p)))
    const unmark = () => update($, poll, list => list.map(p => (ids.has(p.id) && p.askedAt === at ? omitAsked(p) : p)))
    let sent: Awaited<ReturnType<EngineInterface['prompt']['submit']>>
    try {
      sent = await $.prompt.submit({ text })
    } catch (err) {
      await unmark()
      await log($, 'ask', [...ids].join(','), `NOT put to Flight: ${String(err).slice(0, 160)}`)
      return
    }
    if (sent.drop !== undefined) {
      await unmark()
      await log($, 'ask', [...ids].join(','), `NOT put to Flight, the prompt was dropped: ${sent.drop.slice(0, 160)}`)
      return
    }
    // One line per route, so a mixed batch says what went each way.
    if (asking.length) await log($, 'ask', asking.map(p => p.id).join(','), `put to Flight to ask (${asking.map(p => p.from).join(', ')})`)
    if (decide.length) await log($, 'ask', decide.map(p => p.id).join(','), `put to Flight to decide, engineering (${decide.map(p => p.from).join(', ')})`)
  } finally {
    putting = false
    if (again) {
      again = false
      void askQueue($).catch(() => undefined)
    }
  }
}

/** The item without askedAt; state is JSON, so the field is removed, never set to undefined. */
function omitAsked(p: PollItem): PollItem {
  const { askedAt, ...rest } = p
  return rest
}

/** Reads the stored poll as the questions Flight asks read it (migratePoll), inside the write, so a report landing meanwhile is kept. */
async function migrate($: EngineInterface): Promise<void> {
  let before: StoredPollItem[] = []
  let reopened: string[] = []
  let after: PollItem[] = []
  await update($, poll, list => {
    before = list as StoredPollItem[]
    const m = migratePoll(before)
    reopened = m.reopened
    after = m.items
    return m.items.every((p, k) => p === before[k]) ? list : m.items
  })
  if (after.every((p, k) => p === before[k])) return
  const open = (l: readonly PollItem[]) => l.filter(p => p.state === 'open').length
  await log($, 'poll', 'migrate', `open ${open(before)} -> ${open(after)}; reopened ${reopened.length ? reopened.join(', ') : 'none'}; items ${before.length} -> ${after.length}`)
}

/**
 * The founder's answers to Flight's question, matched to the Controllers' open items and delivered
 * to each Controller that asked one. An answer under a fleet id that matches no open item (replaced
 * or closed while it was on screen) is audited and told to Flight, never dropped. Returns what Flight
 * is told, or '' when nothing was the fleet's.
 */
async function deliverAnswers($: EngineInterface, questions: AskQuestion[], answers: Record<string, string>): Promise<string> {
  const items = await read($, poll)
  const matched = matchAnswers(items, questions, answers)
  const lines: string[] = []
  for (const m of matched) {
    // An answer reaches an item only through that item's own question: the text of the question that carried the header
    // must be the item's title. A match by the question's text alone passes by construction. Anything else stays open.
    const verdict = headerVerdict(m.item, m.question, m.byHeader)
    if (verdict === 'refuse-id' || verdict === 'refuse-text') {
      const why = verdict === 'refuse-id' ? 'the answer did not come under the item\'s own id' : 'the question asked is not the item\'s own text'
      await log($, 'ask', m.item.id, `answer not delivered: ${why}; answer: ${m.note.slice(0, 120) || m.choice}`)
      lines.push(verdict === 'refuse-id'
        ? `An answer matching ${m.item.id} by its text alone was not delivered: it did not come under ${m.item.id} as its header. It stays open.`
        : `The answer under ${m.item.id} was not delivered: the question asked was not its own text. It stays open.`)
      if (routeOf(m.item) === 'engineering') lines.push(`${m.item.id} is yours to decide: /console answer ${m.item.id} <n|text>.`)
      continue
    }
    // An engineering item answered through its own question was put to the founder by Flight: it is the founder's now.
    if (verdict === 'raise') {
      await update($, poll, list => list.map(p => (p.id === m.item.id && p.at === m.item.at ? { ...p, audience: 'founder' as const } : p)))
      await log($, 'route', m.item.id, 'founder (was engineering)')
    }
    // The founder answered in the fleet's own question and Flight carried it, so the Controller reads it as passed on.
    lines.push(await deliver($, m.item, m.choice, m.note, 'relayed'))
  }
  for (const q of questions) {
    const header = (q.header ?? '').trim()
    const answer = (answers[q.question ?? ''] ?? '').trim()
    if (!POLL_ID.test(header) || !answer || matched.some(m => m.item.id.toLowerCase() === header.toLowerCase())) continue
    const known = items.filter(p => p.id.toLowerCase() === header.toLowerCase()).at(-1)
    const where = known ? `${header} is ${known.state} (${known.from})` : `no item ${header} is on record`
    await log($, 'ask', header, `answer matched no open item: ${where}; answer: ${answer.slice(0, 120)}`)
    lines.push(`The answer to ${header} ("${answer.slice(0, 120)}") reached no Controller: ${where}.${known ? ` Tell it with /console call ${known.from} <the answer> if it still matters.` : ''}`)
  }
  return lines.length ? `[mission-fleet] ${lines.join(' ')}` : ''
}

/** One line to the founder's phone (via Remote Control) or desktop; the tool itself skips it when the founder is at the terminal. */
async function alert($: EngineInterface, message: string) {
  const line = message.replace(/\s+/g, ' ').slice(0, 190)
  const r = (await $.tool.call({ tool: 'PushNotification', message: line, status: 'proactive' } as Parameters<EngineInterface['tool']['call']>[0]).catch((err: unknown) => ({ isError: true, text: `failed: ${String(err).slice(0, 80)}` }))) as { isError?: boolean; text?: string }
  const outcome = r.isError ? `not sent: ${r.text ?? 'refused'}` : (r.text ?? 'no result text')
  await log($, 'alert', 'founder', `${line.slice(0, 80)} -> ${outcome.slice(0, 100)}`)
}

async function watchFrom($: EngineInterface, c: Console, answer: string) {
  // Only the Controller's own lines name its PRs; a quoted PR elsewhere in a report is not its work.
  const own = parseStatus(answer)
  const prs = prsIn(`${own.state ?? ''}\n${own.shipped ?? ''}`)
  if (!prs.length) return
  await update($, watches, list => {
    const next = [...list]
    for (const pr of prs) if (!next.some(w => w.agentId === c.agentId && w.pr === pr)) next.push({ callSign: c.callSign, agentId: c.agentId, cwd: c.cwd, pr, since: new Date().toISOString() })
    return next
  })
}

/** Every ten minutes: a watched PR whose checks, reviews or comments changed wakes its Controller; a closed one stops being watched. */
async function watchLoop($: EngineInterface) {
  for (;;) {
    await $.clock.sleep(WATCH_EVERY)
    // A question put to Flight that it never asked, while it stayed idle, is put again here.
    await askQueue($).catch((err: unknown) => log($, 'ask', 'queue', `not put to Flight: ${String(err).slice(0, 160)}`))
    const fleet = await read($, consoles).catch(() => [] as Console[])
    for (const w of await read($, watches).catch(() => [] as PrWatch[])) {
      try {
        await checkWatch($, w, fleet)
      } catch (err) {
        await log($, 'watch', w.callSign, `PR #${w.pr} check failed: ${String(err).slice(0, 120)}`).catch(() => undefined)
      }
    }
  }
}

const same = (a: PrWatch, b: PrWatch) => a.agentId === b.agentId && a.pr === b.pr

async function dropWatch($: EngineInterface, w: PrWatch, why: string) {
  await update($, watches, list => list.filter(x => !same(x, w)))
  await log($, 'watch', w.callSign, `PR #${w.pr} no longer watched: ${why}`)
}

async function checkWatch($: EngineInterface, w: PrWatch, fleet: Console[]) {
  const c = fleet.find(x => x.agentId === w.agentId)
  if (!c || !holdsSeat(c)) return dropWatch($, w, 'console not staffed')
  if (Date.now() - Date.parse(w.since) > 14 * 24 * 60 * 60_000) return dropWatch($, w, 'watched for 14 days')
  const r = await $.process.run(['gh', 'pr', 'view', String(w.pr), '--json', 'state,reviewDecision,comments,reviews,statusCheckRollup'], { cwd: w.cwd, timeoutMs: 30_000 }).catch((err: unknown) => ({ exitCode: -1, stdout: '', stderr: String(err) }))
  let view: { state?: string } & Parameters<typeof prSignature>[0]
  try {
    if (r.exitCode !== 0) throw new Error(r.stderr.slice(0, 120) || `gh exited ${r.exitCode}`)
    view = JSON.parse(r.stdout)
  } catch (err) {
    const fails = (w.fails ?? 0) + 1
    await log($, 'watch', w.callSign, `PR #${w.pr} unreadable (${fails}/3): ${String(err).slice(0, 120)}`)
    if (fails >= 3) return dropWatch($, w, 'gh could not read it three times')
    await update($, watches, list => list.map(x => (same(x, w) ? { ...x, fails } : x)))
    return
  }
  const state = String(view.state ?? '')
  if (state === 'MERGED' || state === 'CLOSED') return dropWatch($, w, state.toLowerCase())
  const sig = prSignature(view)
  if (!sig) return
  if (w.sig && sig !== w.sig) {
    const text = `Watch: PR #${w.pr} changed (${w.sig} -> ${sig}). Look at its checks, reviews and comments, act within your scope, and report in your status lines.`
    const sent = await $.session.send({ to: { agentId: w.agentId }, text })
    await addLoop($, { from: 'FLIGHT', to: w.callSign, kind: 'call', text })
    await log($, 'watch', w.callSign, `PR #${w.pr} ${sent.isDelivered ? 'changed, Controller woken' : `changed, not delivered: ${sent.reason}`}`)
  }
  await update($, watches, list => list.map(x => (same(x, w) ? { ...x, sig, fails: 0 } : x)))
}

/** The latest poll item under an id, in any state. */
async function itemById($: EngineInterface, id: string): Promise<PollItem | undefined> {
  return (await read($, poll)).filter(p => p.id.toLowerCase() === id.toLowerCase()).at(-1)
}

/**
 * Closes an open question or to-do that no longer matters and tells its Controller to drop it. With
 * tell false (the app's Dismiss) only the state is written; the notice goes through Flight as tell.
 */
async function dismissGate($: EngineInterface, id: string, tell = true): Promise<string> {
  const item = await itemById($, id)
  if (!item) return `No poll item ${id}. /console poll lists the open ones.`
  if (item.state !== 'open') return `${item.id} is already closed: ${item.state}.`
  await update($, poll, list => list.map(p => (p.id === item.id && p.at === item.at && p.state === 'open' ? { ...p, state: 'dismissed' as const, decidedAt: new Date().toISOString() } : p)))
  await log($, 'dismissed', item.id, 'closed with no answer')
  if (!tell) return `${item.id} dismissed.`
  const told = await tellOutcome($, { ...item, state: 'dismissed' })
  return told.told ? `${item.id} dismissed; ${item.from} was told to drop it.` : `${item.id} dismissed, but ${item.from} was not told: ${told.why}`
}

const STOOD_DOWN = 'stood down'
const ALREADY_TOLD = 'already told'

/**
 * Sends how a closed item ended (outcomeText) to the Controller that raised it, only while its console is
 * staffed, at most once: the send is claimed in the poll write (outcomeToldAt) and the claim is
 * cleared when the send fails. Each send, and each Controller not reached, is audited as told.
 */
async function tellOutcome($: EngineInterface, item: PollItem): Promise<{ told: boolean; why: string; raw: string }> {
  const text = outcomeText(item)
  if (!text) return { told: false, why: `${item.id} is ${item.state}, so there is nothing to tell.`, raw: `state ${item.state}` }
  const seat = liveSeat(item, await read($, consoles))
  const at = new Date().toISOString()
  let claimed = false
  if (seat) {
    await update($, poll, list => {
      claimed = false
      return list.map(p => {
        if (p.id !== item.id || p.at !== item.at || p.outcomeToldAt) return p
        claimed = true
        return { ...p, outcomeToldAt: at }
      })
    })
  }
  const sent = seat && claimed ? await sendTo($, seat.agentId, text) : undefined
  if (sent?.isDelivered) {
    await addLoop($, { from: 'FOUNDER', to: item.from, kind: 'decision', text: text.split('\n')[0] ?? '' })
    await log($, 'told', item.id, `${item.from}: ${item.state}`)
    return { told: true, why: '', raw: '' }
  }
  if (sent) await update($, poll, list => list.map(p => (p.id === item.id && p.at === item.at && p.outcomeToldAt === at ? omitTold(p) : p)))
  // A lost claim is no failure: the call that holds it is telling the Controller now.
  if (seat && !sent) return { told: false, why: `${item.from} was already told.`, raw: ALREADY_TOLD }
  const raw = sent ? sent.reason : STOOD_DOWN
  await log($, 'told', item.id, `NOT told: ${raw}`)
  return { told: false, why: sent ? plainReason(raw) : `${item.from} is no longer staffed.`, raw }
}

/** The item without outcomeToldAt; state is JSON, so the field is removed, never set to undefined. */
function omitTold(p: PollItem): PollItem {
  const { outcomeToldAt, ...rest } = p
  return rest
}

/** /console tell <id>: sends a closed item's outcome to its Controller, once; the app relays it after a Dismiss or a Done. */
async function tellClosed($: EngineInterface, id: string): Promise<string> {
  const item = await itemById($, id)
  if (!item) return `No poll item ${id}. /console poll lists them.`
  if (item.outcomeToldAt) return `${item.id}: ${item.from} was already told.`
  const told = await tellOutcome($, item)
  if (told.told) return `${item.id}: ${item.from} was told.`
  if (!outcomeText(item)) return told.why
  return told.raw === ALREADY_TOLD ? `${item.id}: ${told.why}` : `${item.id}: ${item.from} was not told: ${told.why}`
}

/** A send to a Controller that may throw, as one outcome: delivered, or the reason it was not. */
async function sendTo($: EngineInterface, agentId: string, text: string): Promise<{ isDelivered: boolean; reason: string }> {
  try {
    const sent = await $.session.send({ to: { agentId }, text })
    return { isDelivered: sent.isDelivered, reason: sent.isDelivered ? '' : sent.reason }
  } catch (err) {
    return { isDelivered: false, reason: String(err).slice(0, 200) }
  }
}

/**
 * The founder's answer to an open item, from Flight's own question: option `choice` of what it is
 * asked with (optionsOf), or 0 for the founder's own words (`note`). A question is answered with its
 * option. A blocked line or an advisory becomes go (1) or no-go (2); own words on one are passed on
 * as words with no verdict, so "no" typed as text never becomes a GO, and an advisory answered in
 * words tells no front. The answer goes only to the agent that raised the item while its console is
 * staffed; an advisory's go goes to the Controllers of the fronts it names, held for a front with
 * none. The item is recorded as answered whatever the delivery; what became of it is returned for Flight.
 */
async function deliver($: EngineInterface, item: PollItem, choice: number, note: string, by?: string): Promise<string> {
  const words = choice === 0
  const state: PollItem['state'] = item.kind === 'question' || words ? 'answered' : choice === 2 ? 'no-go' : 'go'
  const decidedBy = by === 'Flight' ? ('Flight' as const) : by === 'relayed' ? ('relayed' as const) : ('founder' as const)
  const decided: PollItem = { ...item, state, choice, decidedBy, ...(note ? { note } : {}) }
  const word = answerWord(decided)
  await update($, poll, list => list.map(p => (p.id === item.id && p.at === item.at ? { ...p, state, choice, decidedBy, decidedAt: new Date().toISOString(), ...(note ? { note } : {}) } : p)))
  const told: string[] = []
  let failed: string | undefined
  if (item.kind === 'gate' || item.kind === 'question' || (item.kind === 'advisory' && words)) {
    const sent = await tellOutcome($, decided)
    if (sent.told) told.push(item.from)
    else if (sent.raw === STOOD_DOWN) failed = `${item.from} is no longer staffed, so nothing was sent; tell its next Controller with /console call ${item.from} if it still matters.`
    else failed = `it did not reach ${item.from}: ${sent.why} Send it with /console call ${item.from} <the answer>.`
  }
  if (item.kind === 'advisory' && state === 'go') {
    const fleet = await read($, consoles)
    const text = `Advisory from Flight: ${item.from} reports a ${item.title}. Check what your front consumes from it before your next change.`
    for (const front of item.targets ?? []) {
      let reached = false
      for (const target of fleet.filter(c => c.front === front && holdsSeat(c))) {
        if (!(await sendTo($, target.agentId, text)).isDelivered) continue
        reached = true
        told.push(target.callSign)
        await addLoop($, { from: 'FLIGHT', to: target.callSign, kind: 'advisory', text })
      }
      if (!reached) await hold($, front, text)
    }
  }
  await log($, state, item.id, `${by && by !== 'relayed' ? `by ${by === 'Flight' && routeOf(item) === 'founder' ? "Flight, reporting the founder's words" : by}; ` : ''}${failed ? `NOT delivered to ${item.from}: ${failed}` : told.length ? `told ${told.join(', ')}` : 'recorded; held for unstaffed fronts'}`)
  const said = state === 'answered' ? `answered ${word}` : `${word} recorded`
  const quiet = item.kind === 'advisory' && words ? '; no dependent front was told, since the answer gave no Tell them' : ''
  if (failed) return `${item.id} (${item.from}): ${said}, but ${failed}${quiet}`
  return `${item.id} (${item.from}): ${said}${told.length ? `, told ${told.join(', ')}` : ''}${quiet}.`
}

/**
 * Checks off an open to-do a Controller left and tells that Controller it is done. With tell false
 * (the app's Done) only the state is written; the notice goes through Flight as tell.
 */
async function checkOff($: EngineInterface, id: string, tell = true, by?: string): Promise<string> {
  const item = await itemById($, id)
  if (!item) return `No poll item ${id}. /console poll lists them.`
  if (item.kind !== 'todo') return `${item.id} is not a to-do: Flight asks it as a question.`
  if (item.state !== 'open') return `${item.id} is already closed: ${item.state}.`
  const decidedBy = by === 'Flight' ? ('Flight' as const) : ('founder' as const)
  await update($, poll, list => list.map(p => (p.id === item.id && p.at === item.at && p.state === 'open' ? { ...p, state: 'done' as const, decidedBy, decidedAt: new Date().toISOString() } : p)))
  await log($, 'done', item.id, `${by ? `by ${by}; ` : ''}${item.from}: ${item.title.slice(0, 100)}`)
  if (!tell) return `${item.id} done.`
  const told = await tellOutcome($, { ...item, state: 'done', decidedBy })
  return told.told ? `${item.id} done; ${item.from} was told.` : `${item.id} done, but ${item.from} was not told: ${told.why}`
}

/**
 * Flight closes a to-do it ran itself, and only one addressed to Flight (engineering): a to-do addressed to the
 * founder stays the founder's to check off, so Flight's own tool call cannot close it.
 */
async function flightDone($: EngineInterface, id: string): Promise<string> {
  const item = await itemById($, id)
  if (!item) return `No poll item ${id}. /console poll lists them.`
  if (item.kind !== 'todo') return `${item.id} is a question, not a to-do: close it with /console answer ${item.id} <n|text>.`
  if (routeOf(item) !== 'engineering') return `A to-do is the founder's to check off unless its Controller addressed it to Flight: type /console done ${item.id} yourself, or use the app.`
  return checkOff($, id, true, 'Flight')
}

/** The question as the terminal shows it while the app holds the answer. */
function askText(questions: AskQuestion[]) {
  const lines = ['Flight is asking (answer in the Mission Control App, or here with /console answer):']
  questions.forEach((q, i) => {
    lines.push(`${questions.length > 1 ? `${i + 1}. ` : ''}${q.question}`)
    ;(q.options ?? []).forEach((o, k) => lines.push(`   ${k + 1}) ${o.label}${o.description ? ` - ${o.description}` : ''}`))
  })
  lines.push(questions.length > 1 ? 'Answer each, separated by " | ": /console answer 2 | yes' : 'Answer with an option number or your own words: /console answer 2')
  return lines.join('\n')
}

/** One typed answer as the dialog takes it: an option number becomes its label. */
function typedAnswer(q: AskQuestion, part: string): string {
  const labels = (q.options ?? []).map(o => o.label ?? '')
  const picks = q.multiSelect ? part.split(',').map(x => x.trim()) : [part]
  return picks.map(p => (/^\d+$/.test(p) && labels[Number(p) - 1] ? labels[Number(p) - 1]! : p)).join(', ')
}

async function postAnswers($: EngineInterface, current: App, id: string, answers: Record<string, string>): Promise<string> {
  const r = await $.http.fetch(`http://127.0.0.1:${current.port}/bridge/answer`, { method: 'POST', headers: { 'x-bridge-key': current.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ id, answers }) })
  return r.ok ? `Answered: ${Object.values(answers).join(' | ')}` : 'That answer did not reach Flight; try again or answer in the app.'
}

/** /console answer: an option number or free text per question, " | " between questions. */
async function answerAsk($: EngineInterface, raw: string): Promise<string> {
  const ask = flightAsk
  if (!ask || !app?.port) return 'Flight is not waiting on a question.'
  const parts = ask.questions.length > 1 ? raw.split('|').map(p => p.trim()) : [raw.trim()]
  if (parts.length !== ask.questions.length || parts.some(p => !p)) return `Give ${ask.questions.length} answers separated by " | ".`
  const answers: Record<string, string> = {}
  ask.questions.forEach((q, i) => (answers[q.question!] = typedAnswer(q, parts[i]!)))
  return postAnswers($, app, ask.id, answers)
}

/**
 * /console answer <id> <n|text>: answers that open question where it waits. On Flight's screen it is
 * that question's answer; otherwise it is delivered here, an option number or label, else words.
 * Typed at the Mac, sent from the app, or run by Flight's tool to pass on an answer given in chat.
 */
async function answerById($: EngineInterface, id: string, text: string, fromPerson: boolean, relayed = false): Promise<string> {
  const word = text.trim()
  if (!word) return `Give an answer after ${id}: /console answer ${id} <n|text>.`
  const item = await itemById($, id)
  if (!item) return `No poll item ${id}. /console poll lists the open ones.`
  if (item.kind === 'todo') return `${item.id} is a to-do: check it off with /console done ${item.id}.`
  if (item.kind === 'advisory') return `${item.id} is an advisory, answer it with go or no-go when Flight asks it.`
  if (item.state !== 'open') return `${item.id} is already closed: ${item.state}.`
  if (onScreen.has(item.id.toLowerCase())) {
    const ask = flightAsk
    const q = ask?.questions.find(x => (x.header ?? '').toLowerCase() === item.id.toLowerCase())
    if (!fromPerson || !ask || !q?.question || !app?.port) return `${item.id} is being asked at the terminal now; answer it there.`
    return postAnswers($, app, ask.id, { [q.question]: typedAnswer(q, word) })
  }
  const choice = choiceOf(item, word)
  // Only the app's own op (a minted code) is evidence of the founder's word passed on by Flight. An answer Flight types itself is Flight's, on a founder item too: the Controller is told Flight reported it.
  return deliver($, item, choice, choice ? '' : word, relayed ? 'relayed' : fromPerson ? 'founder' : 'Flight')
}

async function startApp($: EngineInterface, name?: string, sid?: string): Promise<string> {
  if (app?.port) return `The app is already running as ${app.name ?? 'this profile'} (its server on 127.0.0.1:${app.port}, the front door on ${APP_PORT}). The link was printed when it started; the token is kept in ${app.tokenFile ?? 'the app token file'}, and deleting that file then restarting every app issues a new one.`
  const root = await findRoot($)
  if (!root) return 'No portfolio found, so there is nowhere to keep the app state.'
  const real = (await $.process.run(['realpath', $.plugin.root])).stdout.trim() || $.plugin.root
  const server = `${real.replace(/\/mods\/mission-fleet$/, '')}/app/server.mjs`
  const token = hex(24)
  const key = hex(24)
  const stateFile = `${root}/_command/fleet/app-state.json`
  // With no name the server takes its profile's; the session id lets a server this session left behind be replaced.
  const env: Record<string, string> = { MCAPP_PORT: String(APP_PORT), MCAPP_STATE_FILE: stateFile, MCAPP_SESSION_ID: sid ?? appSession ?? (await $.session.id()) }
  if (name) env.MCAPP_SESSION = name
  const stream = $.process.spawn({ argv: ['node', server], env, input: `${JSON.stringify({ token, key })}\n` })
  let markEnded: () => void = () => undefined
  const current: App = { token, key, stateFile, stop: () => stream.return(undefined as never), ended: new Promise<void>(r => (markEnded = r)) }
  app = current
  let ready: (port: number | undefined) => void = () => undefined
  const started = new Promise<number | undefined>(r => (ready = r))
  let refused = ''
  void (async () => {
    let buffer = ''
    for await (const piece of stream) {
      if (piece.stream !== 'stdout') continue
      buffer += piece.text
      let nl = buffer.indexOf('\n')
      while (nl >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        nl = buffer.indexOf('\n')
        let msg: { type?: string; port?: number; op?: string; text?: string; token?: string; name?: string; profile?: string; stateFile?: string; tokenFile?: string; reason?: string }
        try {
          msg = JSON.parse(line)
        } catch {
          continue
        }
        if (msg.type === 'ready') {
          // The server answers with the shared token every server uses, and its own name, profile and state file.
          if (typeof msg.token === 'string' && msg.token.length >= 32) current.token = msg.token
          if (typeof msg.stateFile === 'string' && msg.stateFile) current.stateFile = msg.stateFile
          current.name = msg.name
          current.profile = msg.profile
          current.tokenFile = msg.tokenFile
          current.port = msg.port
          ready(msg.port)
        } else if (msg.type === 'refused') {
          refused = String(msg.reason ?? 'refused')
          ready(undefined)
        } else if (msg.type === 'op' && msg.op && typeof msg.text === 'string') await runAppOp($, msg.op, msg.text, Number((msg as { id?: number }).id ?? 0))
      }
    }
    if (app === current) app = undefined
    ready(undefined)
    markEnded()
    await log($, 'app', 'server', 'stopped')
  })().catch((err: unknown) => {
    markEnded()
    return log($, 'app', 'server', `failed: ${String(err).slice(0, 160)}`)
  })
  const port = await Promise.race([started, $.clock.sleep(8000).then(() => undefined)])
  if (!port) {
    await current.stop()
    if (app === current) app = undefined
    return refused ? `The app did not start: ${refused}.` : 'The app server did not start within 8 seconds. Is node on the PATH?'
  }
  void pushLoop($, current).catch(() => undefined)
  await log($, 'app', 'server', `started on 127.0.0.1:${port} as ${current.name ?? 'unknown'} (${current.profile ?? 'unknown'})`)
  return [
    `Mission Control App (${current.name ?? 'this session'}, ${current.profile ?? 'this'} profile): http://127.0.0.1:${APP_PORT}/?t=${current.token}`,
    `Every session's app shares the front door on ${APP_PORT} and one token; switch sessions from the app header. Open the link once per browser. The app keeps running here until this session ends or /console app stop; it comes back by itself after a crash or a reload.`,
    'From the phone: `tailscale serve --bg ' + APP_PORT + '` serves it to your tailnet only (see the remote-access runbook).',
  ].join('\n')
}

/**
 * Keeps the app running while this session wants it: starts it under the kept name, waits for the
 * server to end, and starts it again with a backoff (1 s doubling to 60 s, back to 1 s after 5 minutes up).
 * One supervisor per plugin load; a reload's new load starts its own.
 */
const currentApp = (): App | undefined => app

async function superviseApp($: EngineInterface) {
  if (supervising) return
  supervising = true
  let backoff = 1000
  let refusedOnce = false
  try {
    for (let wanted = await wantedApp($); wanted; wanted = await wantedApp($)) {
      if (!app) {
        await renewApp($)
        const text = await startApp($, wanted.name, wanted.sid)
        // startApp sets the module's app; read it fresh, past TypeScript's narrowing of the check above.
        if (!currentApp()?.port) {
          // Another session holds the name (this one takes over when that one ends), or the start failed.
          if (!refusedOnce) await log($, 'app', 'supervisor', `waiting: ${text.slice(0, 160)}`)
          refusedOnce = true
          await $.clock.sleep(backoff)
          backoff = Math.min(backoff * 2, 60_000)
          continue
        }
        refusedOnce = false
      }
      const upSince = Date.now()
      await currentApp()?.ended
      if (!(await wantedApp($))) break
      backoff = Date.now() - upSince > 300_000 ? 1000 : Math.min(backoff * 2, 60_000)
      await log($, 'app', 'supervisor', `server ended; restarting in ${Math.round(backoff / 1000)} s`)
      await $.clock.sleep(backoff)
    }
  } finally {
    supervising = false
  }
}

type AppWish = { name?: string; at: string; sid?: string }

/** The name this session wants its app under (none: the profile's), when the wish is kept and fresh. */
async function wantedApp($: EngineInterface): Promise<{ name?: string; sid: string } | undefined> {
  const id = appSession ?? (await $.session.id())
  const kept = await $.store.get(appKey(id)).catch(() => undefined)
  if (!fresh(kept)) return undefined
  appSession = id
  return { name: kept.name, sid: typeof kept.sid === 'string' ? kept.sid : id }
}

function fresh(kept: unknown): kept is AppWish {
  const k = kept as { name?: unknown; at?: unknown } | undefined
  return typeof k === 'object' && k !== null && typeof k.at === 'string' && Date.now() - Date.parse(k.at) < APP_TTL &&
    (k.name === undefined || (typeof k.name === 'string' && APP_NAME.test(k.name)))
}

/** Keeps the wish under this session's id and returns the id its server is spawned with. */
async function rememberApp($: EngineInterface, name: string | undefined): Promise<string> {
  appSession ??= await $.session.id()
  const kept = (await $.store.get(appKey(appSession)).catch(() => undefined)) as AppWish | undefined
  const sid = typeof kept?.sid === 'string' ? kept.sid : appSession
  await $.store.set(appKey(appSession), { ...(name ? { name } : {}), at: new Date().toISOString(), sid })
  return sid
}

async function renewApp($: EngineInterface) {
  if (!appSession) return
  const kept = (await $.store.get(appKey(appSession)).catch(() => undefined)) as AppWish | undefined
  if (kept) await $.store.set(appKey(appSession), { ...kept, at: new Date().toISOString() })
}

async function forgetApp($: EngineInterface) {
  await $.store.delete(appKey(appSession ?? (await $.session.id())))
  appSession = undefined
}

/** At session start: the old per-profile setting goes, and so does any wish stale or malformed. */
async function pruneApps($: EngineInterface) {
  for (const key of await $.store.keys()) {
    if (key === OLD_APP_ALWAYS || (key.startsWith('app:') && !fresh(await $.store.get(key)))) await $.store.delete(key)
    // A clear's marker is of use while the wish it names is.
    if (key.startsWith('appCleared:')) {
      const marker = (await $.store.get(key)) as { at?: unknown } | undefined
      const young = typeof marker?.at === 'string' && Date.now() - Date.parse(marker.at) < APP_TTL
      if (!young || !fresh(await $.store.get(appKey(key.slice('appCleared:'.length))))) await $.store.delete(key)
    }
  }
}

// How far a session's start may lie from a clear's moment for the session to be the one that cleared.
// A /clear resets the session's startedAt at that moment (SessionUsage.startedAt, index.d.ts:11624-11636),
// so the cleared session's startedAt sits next to the marker's clearedAt, while a session launched
// separately has its own, far from it. The few seconds between the end hook and the reset are [UNVERIFIED].
const CLEAR_WINDOW_MS = 5000

/**
 * At session start only: after a /clear and a plugin reload with no turn between, this process has no id to
 * move the wish from. It takes the wish only when every one of these holds, so that nothing but the session
 * that cleared can: this process's appCleared atom names the cleared id and a nonce, the store's marker for
 * that id carries the same nonce (a session in another process has no such atom, so it never matches), the
 * marker's folder is this session's, this session began at the marker's moment, and it holds no wish of its
 * own. Whether the atom outlives a /clear is [UNVERIFIED]; if it does not, nothing is ever adopted, which is
 * the safe side. A turn never adopts.
 */
async function adoptCleared($: EngineInterface) {
  const id = await $.session.id()
  if ((await $.store.get(appKey(id))) !== undefined) return
  const cleared = await read($, appCleared)
  if (!cleared || cleared.from === id || cleared.nonce === '') return
  const marker = (await $.store.get(clearedKey(cleared.from))) as { clearedAt?: unknown; root?: unknown; nonce?: unknown } | undefined
  if (marker?.nonce !== cleared.nonce || typeof marker.clearedAt !== 'number') return
  if (marker.root !== (await $.session.root().catch(() => ''))) return
  const started = (await $.session.usage().catch(() => undefined))?.startedAt
  if (typeof started !== 'number' || Math.abs(started - marker.clearedAt) > CLEAR_WINDOW_MS) return
  const kept = await $.store.get(appKey(cleared.from))
  if (!fresh(kept)) return
  await $.store.set(appKey(id), { sid: cleared.from, ...kept })
  await $.store.delete(appKey(cleared.from))
  await $.store.delete(clearedKey(cleared.from))
  await update($, appCleared, () => null)
  appSession = id
}

/** At Flight's turn: a /clear gave the session a new id, so the wish moves to it; then the app runs if wanted. */
async function followApp($: EngineInterface) {
  const id = await $.session.id()
  if (appSession && appSession !== id) {
    const kept = await $.store.get(appKey(appSession))
    await $.store.delete(appKey(appSession))
    await $.store.delete(clearedKey(appSession))
    if (kept !== undefined) await $.store.set(appKey(id), { sid: appSession, ...(kept as AppWish) })
    appSession = id
  }
  if (!supervising && (await wantedApp($))) void superviseApp($).catch(() => undefined)
}

async function stopApp($: EngineInterface): Promise<string> {
  if (!app) return 'The app is not running.'
  const stopping = app
  app = undefined
  await stopping.stop()
  await log($, 'app', 'server', 'stopped by the founder')
  return 'The app server is stopped.'
}

/** The transcript with any of Flight's responses it lost put back after the message each followed. */
function withSpoken(messages: { role: string; text: string }[]) {
  const out = [...messages]
  const have = new Set(out.filter(m => m.role === 'assistant').map(m => m.text.trim()))
  for (const s of spoken) {
    if (have.has(s.text)) continue
    let at = -1
    for (let i = out.length - 1; i >= 0; i--) if (out[i]!.text.trim() === s.after) { at = i; break }
    if (at < 0) continue
    out.splice(at + 1, 0, { role: 'assistant', text: s.text })
    have.add(s.text)
  }
  return out
}

/**
 * The Agents tab's rows: the agents the engine lists that no Controller owns (a Controller, or anything beneath
 * one, is the Consoles tab's), tracked so an ended one stays for an hour. The tracked list is written back only
 * when it changed. A store that cannot be read shows the live list alone for that push and is not written, so the kept ended
 * agents are not lost for good. The first look of each app start is `fresh`: the stored list outlived the app (the app
 * object is new at every start, `looked` marks its first look).
 */
async function subAgents($: EngineInterface, current: App, agents: AgentInfo[], fleet: Console[], redact: (t: string) => string) {
  const recorded = new Map((await read($, lineage)).map(l => [l.agentId, l.parentId]))
  const own = agents.filter(a => placeAgent(agents, fleet, recorded, a.id) === undefined).map(a => ({ id: a.id, name: agentName(a, redact), status: a.status }))
  let kept: SubAgent[] = []
  let readable = true
  try {
    kept = await read($, subagents)
  } catch {
    readable = false
  }
  const next = trackAgents(kept, own, spawnNotes, await $.clock.now().catch(() => Date.now()), !current.looked)
  current.looked = true
  if (readable && !sameAgents(kept, next)) await update($, subagents, () => next).catch(() => undefined)
  return agentRows(next)
}

/** What the app shows: the fleet, the poll, the loops and the commands the session can run. */
async function snapshot($: EngineInterface, current: App) {
  // Placing slots here too gives a colour to a console staffed before slots were kept.
  const [fleet, items, traffic, agents, commands, messages, kept] = await Promise.all([
    read($, consoles), read($, poll), read($, loops), $.agent.list().catch(() => undefined), $.command.list().catch(() => []), $.session.messages().catch(() => []), keepSlots($).catch(() => undefined),
  ])
  // The app link carries its token: never send it back into the page or the state file.
  const secret = app?.token
  const redact = (t: string) => {
    let out = secret ? t.split(secret).join('<token>') : t
    out = out.replace(/([?&]t=)[0-9a-f]{16,}/gi, '$1<token>').replace(/\b[0-9a-f]{48}\b/gi, '<token>')
    return out
  }
  // The engine's list not read: the page is told so, never handed an empty list that reads as "no sub-agents".
  const subs = agents === undefined ? undefined : await subAgents($, current, agents, fleet, redact)
  // A Controller's status while the list is unread is the last one read, so the Consoles tab keeps showing it as it was.
  const liveOf = consoleLive(lastLive, fleet, agents)
  return {
    flight: {
      // A turn that never reported its end (an abort) stops counting as busy after 15 minutes.
      busy: flightBusy && Date.now() - busySince < 15 * 60_000,
      activity: flightBusy ? flightActivity || 'Thinking' : null,
      asking: flightAsking ?? null,
      ask: flightAsk ?? null,
      messages: withSpoken(messages.filter(m => m.text.trim() !== ''))
        .slice(-40)
        .map(m => {
          const clean = redact(m.text)
          return { role: m.role, text: clean.length > 6000 ? `${clean.slice(0, 6000)}\n…` : clean }
        }),
    },
    // Each console carries its own latest status check, parsed once here (latestStatus): the newest report since it was staffed, when
    // it came in, and the newest message's first line when that message is not the report, so a reply never hides the report.
    consoles: fleet.map(c => {
      const { report, reportAt, said, saidAt } = latestStatus(traffic, c.callSign, { since: c.staffedAt, redact })
      return { ...c, ...seatFlags(c), live: liveOf(c.agentId), report, ...(reportAt !== undefined ? { reportAt } : {}), ...(said !== undefined ? { said, saidAt } : {}) }
    }),
    // The session's own sub-agents, apart from the Controllers (the Agents tab); agentsListed false: the engine's list was not read.
    agents: subs ?? [],
    agentsListed: subs !== undefined,
    // What waits on the founder: each Controller's open question (which Flight asks) and to-do.
    // A question's stoodDown is not a console's: it says no console holds a seat for the item (liveSeat), so Flight will not ask it.
    // Only the founder's: an engineering item (routeOf) is Flight's alone and never reaches a founder card.
    questions: items.filter(p => isAsked(p) && routeOf(p) === 'founder').map(p => ({ id: p.id, at: p.at, from: p.from, kind: p.kind, title: p.title, asks: optionsOf(p), ...(p.urgent ? { urgent: true } : {}), ...(p.askedAt ? { askedAt: p.askedAt } : {}), ...(liveSeat(p, fleet) ? {} : { stoodDown: true }) })),
    todos: items.filter(p => p.state === 'open' && p.kind === 'todo' && routeOf(p) === 'founder').map(p => ({ id: p.id, at: p.at, from: p.from, title: p.title, detail: p.detail })),
    // Each call sign's colour slot; while the store cannot be read, the live consoles still get distinct ones.
    slots: kept ?? placeSlots({}, fleet),
    loops: traffic.slice(-80),
    lastOp: lastOp ?? null,
    models: Object.keys(MODEL_IDS),
    efforts: [...EFFORTS],
    commands: commands.map(c => ({ name: c.name, description: c.description, source: c.source })),
  }
}

async function pushState($: EngineInterface, current: App) {
  // Pushes run one at a time, so a slow older snapshot never lands after a newer one.
  pushChain = pushChain.then(() => pushStateNow($, current)).catch(() => undefined)
  await pushChain
}

async function pushStateNow($: EngineInterface, current: App) {
  const body = JSON.stringify(await snapshot($, current))
  if (current.port && current.httpOk !== false) {
    try {
      const r = await $.http.fetch(`http://127.0.0.1:${current.port}/bridge/state`, { method: 'POST', headers: { 'x-bridge-key': current.key, 'Content-Type': 'application/json' }, body })
      if (current.httpOk === undefined) await log($, 'app', 'bridge', `loopback http ${r.ok ? 'works' : `refused ${r.status}`}`)
      current.httpOk = r.ok
      if (r.ok) return
    } catch (err) {
      if (current.httpOk === undefined) await log($, 'app', 'bridge', `loopback http unavailable (${String(err).slice(0, 80)}); using the state file`)
      current.httpOk = false
    }
  }
  await $.fs.write(current.stateFile, body)
}

async function pushLoop($: EngineInterface, current: App) {
  while (app === current) {
    await pushState($, current).catch(() => undefined)
    await $.clock.sleep(2000)
  }
}

/** An action from the app: the founder's, since only the token-holder reaches /op. */
// One-time codes for app ops relayed through Flight, by code. A plugin reload drops them, and the
// relayed call is then refused as unknown, so the founder sends it again from the app.
const relayCodes: RelayCodes = new Map()

/**
 * An app op that messages or starts an agent, handed to Flight as a prompt in the founder's name.
 * Sent from the app's own loop, the engine never asks this plugin's tool.check, so auto mode refuses
 * it; Flight's call of the console tool runs where the fleet can approve it.
 */
async function relayToFlight($: EngineInterface, text: string): Promise<string> {
  const args = text.trim()
  const now = Date.now()
  for (const [k, v] of relayCodes) if (now - v.at > RELAY_TTL) relayCodes.delete(k)
  const code = hex(16)
  relayCodes.set(code, { args, at: now })
  const prompt = `From the Mission Control App, the founder sent: ${args}\nRun it now with the console tool, args exactly: ${args} --code ${code}`
  void $.prompt.submit({ text: prompt, asUser: true }).catch((err: unknown) => log($, 'app-op', 'relay', `not sent to Flight: ${String(err).slice(0, 160)}`))
  await log($, 'app-op', 'relay', `${args.slice(0, 80)} sent to Flight`)
  return 'Sent to Flight; it runs once Flight is free.'
}

/**
 * A console op from the app. Dismiss and Done write the item's state at once, so its card goes on the
 * next push; only the message to its Controller is relayed, as tell.
 */
async function appConsole($: EngineInterface, args: string): Promise<string> {
  const [verb = '', id = ''] = args.trim().split(/\s+/)
  if (verb === 'dismiss-gate' || verb === 'done') {
    const item = await itemById($, id)
    const said = verb === 'done' ? await checkOff($, id, false) : await dismissGate($, id, false)
    const closed = item?.state === 'open' && (verb === 'dismiss-gate' || item.kind === 'todo')
    return closed ? `${said} ${await relayToFlight($, `tell ${item.id}`)}` : said
  }
  return isRelayedVerb(args) ? relayToFlight($, args) : runConsole($, args, true)
}

async function runAppOp($: EngineInterface, op: string, text: string, id = 0) {
  await log($, 'app-op', op, text.slice(0, 160))
  let result = ''
  if (op === 'prompt') {
    // Only the token-holding app reaches /op, so its prompt is the founder's own words, read without the plugin frame.
    await $.prompt.submit({ text, asUser: true })
    result = 'Sent to Flight.'
  } else if (op === 'console') result = await appConsole($, text)
  else if (op === 'command') {
    const [command = '', ...words] = text.trim().split(/\s+/)
    if (command === 'console') result = await appConsole($, words.join(' '))
    else result = (await $.command.run({ command, args: words.join(' ') })).text ?? `/${command} ran.`
  }
  lastOp = { id, text: result, at: new Date().toISOString() }
  if (app) await pushState($, app).catch(() => undefined)
}


import type { SubAgent } from '../types'

import { ENDED_STATUS } from './seats'

/** How long an ended sub-agent stays listed, and how many ended ones are kept at most. */
export const KEEP_MS = 60 * 60_000
export const KEEP_ENDED = 40
const NAME_MAX = 160

/** The part of the engine's agent record a sub-agent's name is read from. */
export type NamedAgent = { name?: string; description: string; type: string }

/** One agent of the engine's list that no Controller owns, named already. */
export type ListedAgent = { id: string; name: string; status: string }

/** What the spawn hook saw of an agent as it started: when, and the model it ran on. */
export type Spawn = { at: number; model?: string }

/** A sub-agent as the app is sent it: times as ISO strings, like every other time in the snapshot. */
export type AgentRow = { id: string; name: string; model?: string; status: string; startedAt: string; endedAt?: string }

/** The status of an agent that left the engine's list with no ended status on record: it ended, the outcome unknown. */
export const ENDED_UNKNOWN = 'ended'

/**
 * What an agent is called: its name when it has one, else the first line of its task, else its type. Redacted, then
 * cut, so a cut never splits a secret the redaction would have caught.
 */
export function agentName(a: NamedAgent, redact: (t: string) => string): string {
  const task = a.description.split('\n').find(l => l.trim() !== '')
  const text = redact((a.name ?? '').trim() || (task ?? '').trim() || a.type).trim()
  return text.length > NAME_MAX ? `${text.slice(0, NAME_MAX - 1)}…` : text
}

const isEnded = (status: string) => status === ENDED_UNKNOWN || ENDED_STATUS.has(status)

const entry = (e: { id: string; name: string; model?: string; status: string; startedAt: number; endedAt?: number }): SubAgent => ({
  id: e.id,
  name: e.name,
  ...(e.model !== undefined ? { model: e.model } : {}),
  status: e.status,
  startedAt: e.startedAt,
  ...(e.endedAt !== undefined ? { endedAt: e.endedAt } : {}),
})

/**
 * The tracked sub-agents after one look at the engine's list. An agent listed and not ended is live; one listed as
 * ended, or that left the list, ended at the first look that saw it so (a message may resume an ended agent under the
 * same id, which makes it live again). An ended one is kept for KEEP_MS, and at most KEEP_ENDED of them, the latest
 * first; every live one is kept. `prev` may be a frozen value from the store, so nothing in it is changed. The engine
 * gives no start time or model, so they come from the spawn hook's note (`spawned`) when it saw the agent start,
 * else the first look is the start and the model is left out.
 */
export function trackAgents(prev: readonly SubAgent[], listed: readonly ListedAgent[], spawned: ReadonlyMap<string, Spawn>, now: number): SubAgent[] {
  const byId = new Map(listed.map(a => [a.id, a]))
  const known = new Set(prev.map(p => p.id))
  const next: SubAgent[] = []
  for (const p of prev) {
    const l = byId.get(p.id)
    const model = p.model ?? spawned.get(p.id)?.model
    if (l) {
      next.push(entry({ ...p, name: l.name, model, status: l.status, endedAt: ENDED_STATUS.has(l.status) ? (p.endedAt ?? now) : undefined }))
    } else if (p.endedAt === undefined) {
      next.push(entry({ ...p, model, status: isEnded(p.status) ? p.status : ENDED_UNKNOWN, endedAt: now }))
    } else next.push(p)
  }
  for (const l of listed) {
    if (known.has(l.id)) continue
    const s = spawned.get(l.id)
    next.push(entry({ id: l.id, name: l.name, model: s?.model, status: l.status, startedAt: s?.at ?? now, endedAt: ENDED_STATUS.has(l.status) ? now : undefined }))
  }
  const live = next.filter(a => a.endedAt === undefined)
  const ended = next
    .filter(a => a.endedAt !== undefined && now - a.endedAt < KEEP_MS)
    .sort((a, b) => (b.endedAt as number) - (a.endedAt as number) || b.startedAt - a.startedAt)
    .slice(0, KEEP_ENDED)
  return [...live, ...ended]
}

/** Whether two tracked lists say the same, so an unchanged one is never written back. */
export function sameAgents(a: readonly SubAgent[], b: readonly SubAgent[]): boolean {
  return a.length === b.length && a.every((x, i) => {
    const y = b[i]
    return y !== undefined && x.id === y.id && x.name === y.name && x.model === y.model && x.status === y.status && x.startedAt === y.startedAt && x.endedAt === y.endedAt
  })
}

/** The rows the app is sent: live ones first, then ended ones, the latest to start (or end) first in each. */
export function agentRows(kept: readonly SubAgent[]): AgentRow[] {
  const iso = (ms: number) => new Date(ms).toISOString()
  const live = kept.filter(a => a.endedAt === undefined).sort((a, b) => b.startedAt - a.startedAt)
  const ended = kept.filter(a => a.endedAt !== undefined).sort((a, b) => (b.endedAt as number) - (a.endedAt as number))
  return [...live, ...ended].map(a => ({
    id: a.id,
    name: a.name,
    ...(a.model !== undefined ? { model: a.model } : {}),
    status: a.status,
    startedAt: iso(a.startedAt),
    ...(a.endedAt !== undefined ? { endedAt: iso(a.endedAt) } : {}),
  }))
}

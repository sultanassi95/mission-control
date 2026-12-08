import type { Console } from '../types'

/** The part of an engine agent record a seat is judged by. */
export type AgentSeen = { id: string; status: string }

/** Where an agent's loop has ended; a message may yet resume one, but it no longer runs. */
const ENDED = new Set(['completed', 'failed', 'killed'])

/** Whether the agent is listed and has not ended: pending, running, waiting and idle all still run. */
export function agentRuns(agents: AgentSeen[], agentId: string): boolean {
  return agentId !== '' && agents.some(a => a.id === agentId && !ENDED.has(a.status))
}

/** A stood-down record whose agent still runs: the guard still reaches that agent as a Controller. */
export function stoodDownRunning(c: Console, agents: AgentSeen[]): boolean {
  return c.status === 'stood-down' && agentRuns(agents, c.agentId)
}

/**
 * The fleet with the ended stood-down records of one scope dropped. A stood-down record stays while its agent
 * runs, so the guard keeps judging that agent as a Controller, and is dropped once the agent has ended, which
 * frees its call sign. Records of any other scope are never dropped, and `agents` undefined (the list was not
 * read) keeps everything, so a guard is never lost for want of a read.
 */
export function withoutEnded(list: Console[], front: string, project: string | undefined, agents: AgentSeen[] | undefined): Console[] {
  if (agents === undefined) return list
  return list.filter(c => !(c.status === 'stood-down' && c.front === front && c.project === project && !agentRuns(agents, c.agentId)))
}

/** The call signs no new staff may take: every record left in the fleet holds its sign. */
export function signsTaken(list: Console[]): Set<string> {
  return new Set(list.map(c => c.callSign))
}

/** What `/console list` shows for a record: a staffed one by its agent's state, a stood-down one that still runs as such. */
export function listState(c: Console, agents: AgentSeen[]): string {
  if (c.status === 'staffed') return agents.find(a => a.id === c.agentId)?.status ?? 'unknown'
  return stoodDownRunning(c, agents) ? 'stood-down (running)' : c.status
}

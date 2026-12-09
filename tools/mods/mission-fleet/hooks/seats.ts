import type { Console } from '../types'

/** The part of an engine agent record a seat is judged by. */
export type AgentSeen = { id: string; status: string }

/** The part of a console record the seat tests read: its status. */
export type Seated = { status: string }

/**
 * Whether a console holds a seat: its record is `staffed`, so its Controller runs under its call sign and may be
 * called, retuned, told a decision or stood down. A console still being staffed (`staffing`, no agent yet) and a
 * stood-down one hold none. Every place that asks this asks here, so the answer cannot drift between the guard,
 * the loops, the fleet and the snapshot the app reads.
 */
export function holdsSeat(c: Seated): boolean {
  return c.status === 'staffed'
}

/** Whether a console is being staffed: its record is written, its agent is not spawned yet (`staffing`). */
export function isStaffing(c: Seated): boolean {
  return c.status === 'staffing'
}

/**
 * Whether a console is live: staffed, or being staffed. A stood-down console is not. This is for counting and placing
 * (colour slots, the staff call's live list); delivery, calls and the guard's approval use `holdsSeat`, never `isLive`,
 * because a console still being staffed has no agent to reach.
 */
export function isLive(c: Seated): boolean {
  return holdsSeat(c) || isStaffing(c)
}

/** Whether a console was stood down: its record is kept, but it holds no seat. */
export function isStoodDown(c: Seated): boolean {
  return c.status === 'stood-down'
}

/**
 * What the app is told about a console's seat, so it never tests a status of its own: stood down, or still being staffed.
 * It covers console rows only. A question's own `stoodDown` is another fact: no console holds a seat for that item.
 */
export function seatFlags(c: Seated): { stoodDown: boolean; staffing: boolean } {
  return { stoodDown: isStoodDown(c), staffing: isStaffing(c) }
}

/**
 * Where a loop has ended. The engine says a message may yet resume an ended agent under the same id
 * (AgentStatus, completed, failed and killed alike), so an ended agent that is still listed stays guarded,
 * but it no longer claims a call sign.
 */
export const ENDED_STATUS = new Set(['completed', 'failed', 'killed'])

/**
 * The agents that hold work toward a Controller's back-room budget. `idle` is not here: an idle agent holds no work.
 * A stood-down Controller's sign is claimed by every status that is not ended, `idle` included, because a message
 * wakes an idle agent and it is then still a Controller.
 */
export const ACTIVE_STATUS = new Set(['pending', 'running', 'waiting'])

/** Whether the engine lists the agent at all, ended or not. */
export function agentListed(agents: AgentSeen[], agentId: string): boolean {
  return agentId !== '' && agents.some(a => a.id === agentId)
}

/** Whether the agent is listed and has not ended: pending, running, waiting and idle all count. */
export function agentRuns(agents: AgentSeen[], agentId: string): boolean {
  return agentId !== '' && agents.some(a => a.id === agentId && !ENDED_STATUS.has(a.status))
}

/** A stood-down record of one scope, the front and the project a staff call names (a project undefined for a front's own console). */
export function stoodDownOf(c: Console, front: string, project: string | undefined): boolean {
  return isStoodDown(c) && c.front === front && c.project === project
}

/**
 * The fleet with the stood-down records of one scope whose agent the engine no longer lists dropped. A record stays
 * while its agent is listed, so the guard keeps judging that agent as a Controller whatever its status, since a
 * message may resume an ended one. Records of any other scope are never dropped, and `agents` undefined (the list
 * was not read) keeps everything, so a guard is never lost for want of a read.
 */
export function withoutGone(list: Console[], front: string, project: string | undefined, agents: AgentSeen[] | undefined): Console[] {
  if (agents === undefined) return list
  return list.filter(c => !(stoodDownOf(c, front, project) && !agentListed(agents, c.agentId)))
}

/**
 * Whether a record holds its call sign. Every record does, except a stood-down one whose agent has ended: its
 * guard stays, its sign is free. With the list unread, every record holds its sign.
 */
export function claimsSign(c: Console, agents: AgentSeen[] | undefined): boolean {
  return !isStoodDown(c) || agents === undefined || agentRuns(agents, c.agentId)
}

/** The call signs a staff of `front` and `project` may not take: a record of another scope holds its sign for good, one of this scope while it claims it. */
export function signsTaken(list: Console[], front: string, project: string | undefined, agents: AgentSeen[] | undefined): Set<string> {
  return new Set(list.filter(c => !stoodDownOf(c, front, project) || claimsSign(c, agents)).map(c => c.callSign))
}

/** What `/console list` shows for a record: a staffed one by its agent's state, a stood-down one that still runs as such. */
export function listState(c: Console, agents: AgentSeen[]): string {
  if (holdsSeat(c)) return agents.find(a => a.id === c.agentId)?.status ?? 'unknown'
  return isStoodDown(c) && agentRuns(agents, c.agentId) ? 'stood-down (running)' : c.status
}

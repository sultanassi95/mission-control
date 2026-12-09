import { expect, test } from 'claude-code/testing'

import type { SubAgent } from '../types'
import { agentName, agentRows, consoleLive, ENDED_UNKNOWN, KEEP_ENDED, KEEP_MS, sameAgents, trackAgents } from './subagents'
import type { ListedAgent, Spawn } from './subagents'

const T0 = Date.parse('2026-12-09T10:00:00.000Z')
const MIN = 60_000
const live = (id: string, status = 'running'): ListedAgent => ({ id, name: `agent ${id}`, status })
const none = new Map<string, Spawn>()
// What the store hands back: frozen all the way down, so a change to it throws.
const frozen = <T>(v: T): T => {
  if (v && typeof v === 'object') for (const k of Object.values(v)) frozen(k)
  return Object.freeze(v)
}

test('an agent is named by its name, else the first task line that has text, else its type; the name is redacted, then cut', () => {
  const secret = (t: string) => t.replace(/s3cret/g, '<token>')
  expect(agentName({ name: 'reader', description: 'Read the transcript', type: 'Explore' }, secret)).toBe('reader')
  expect(agentName({ description: '\n  \nRead the s3cret file\nthen report', type: 'Explore' }, secret)).toBe('Read the <token> file')
  expect(agentName({ name: '  ', description: '', type: 'Explore' }, secret)).toBe('Explore')
  const long = agentName({ description: 'x'.repeat(400), type: 'Explore' }, secret)
  expect(long).toHaveLength(160)
  expect(long.endsWith('…')).toBe(true)
})

test('a new agent starts when the spawn hook saw it start, else at the first look; its model is the one the hook saw, else left out', () => {
  const seen = new Map<string, Spawn>([['a1', { at: T0 - 5 * MIN, model: 'sonnet' }]])
  const out = trackAgents([], [live('a1'), live('a2')], seen, T0)
  expect(out.find(a => a.id === 'a1')).toEqual({ id: 'a1', name: 'agent a1', model: 'sonnet', status: 'running', startedAt: T0 - 5 * MIN })
  const second = out.find(a => a.id === 'a2')
  expect(second).toEqual({ id: 'a2', name: 'agent a2', status: 'running', startedAt: T0 })
  expect('model' in (second as object)).toBe(false)
  expect('endedAt' in (second as object)).toBe(false)
})

test('an agent the engine lists as completed, failed or killed ended at the look that saw it, and one that left the list ended with its outcome unknown', () => {
  for (const status of ['completed', 'failed', 'killed']) {
    const [a] = trackAgents([], [live('a1', status)], none, T0)
    expect(a).toMatchObject({ status, startedAt: T0, endedAt: T0 })
  }
  const first = trackAgents([], [live('a1')], none, T0)
  const gone = trackAgents(frozen(first), [], none, T0 + 2000)
  expect(gone).toEqual([{ id: 'a1', name: 'agent a1', status: ENDED_UNKNOWN, startedAt: T0, endedAt: T0 + 2000 }])
  // A later look does not move the end.
  expect(trackAgents(frozen(gone), [], none, T0 + 20 * MIN)[0]?.endedAt).toBe(T0 + 2000)
})

test('a message that resumes an ended agent makes it live again', () => {
  const ended = trackAgents([], [live('a1', 'completed')], none, T0)
  const again = trackAgents(frozen(ended), [live('a1', 'running')], none, T0 + MIN)
  expect(again).toEqual([{ id: 'a1', name: 'agent a1', status: 'running', startedAt: T0 }])
})

test('an ended agent is kept for sixty minutes and dropped at sixty', () => {
  const ended = trackAgents([], [live('a1', 'completed')], none, T0)
  expect(trackAgents(frozen(ended), [], none, T0 + KEEP_MS - 1)).toHaveLength(1)
  expect(trackAgents(frozen(ended), [], none, T0 + KEEP_MS)).toEqual([])
  // A live agent is never dropped for its age.
  const old = trackAgents([], [live('a1')], none, T0)
  expect(trackAgents(frozen(old), [live('a1')], none, T0 + 5 * KEEP_MS)).toHaveLength(1)
})

test('at most forty ended agents are kept, the latest to end; every live agent is kept besides', () => {
  let kept: SubAgent[] = []
  // 45 agents, each listed live then ended, one second after the one before it.
  for (let i = 0; i < 45; i++) {
    const id = `e${String(i).padStart(2, '0')}`
    kept = trackAgents(frozen(kept), [live(id)], none, T0 + i * 1000)
    kept = trackAgents(frozen(kept), [live(id, 'completed')], none, T0 + i * 1000 + 1)
  }
  kept = trackAgents(frozen(kept), [live('now-1'), live('now-2')], none, T0 + 50_000)
  const ended = kept.filter(a => a.endedAt !== undefined).map(a => a.id)
  expect(KEEP_ENDED).toBe(40)
  expect(ended).toHaveLength(40)
  expect(ended).not.toContain('e00')
  expect(ended).not.toContain('e04')
  expect(ended).toContain('e05')
  expect(ended).toContain('e44')
  expect(kept.filter(a => a.endedAt === undefined).map(a => a.id).sort()).toEqual(['now-1', 'now-2'])
})

test('tracking changes nothing in the value it was given', () => {
  const prev = frozen(trackAgents([], [live('a1'), live('a2', 'completed')], none, T0))
  expect(() => trackAgents(prev, [live('a1', 'completed')], none, T0 + MIN)).not.toThrow()
  expect(prev.find(a => a.id === 'a1')?.endedAt).toBeUndefined()
})

test('two tracked lists are the same only when every field of every entry is', () => {
  const a = trackAgents([], [live('a1'), live('a2')], none, T0)
  expect(sameAgents(a, trackAgents(frozen(a), [live('a1'), live('a2')], none, T0 + 2000))).toBe(true)
  expect(sameAgents(a, trackAgents(frozen(a), [live('a1', 'idle'), live('a2')], none, T0 + 2000))).toBe(false)
  expect(sameAgents(a, trackAgents(frozen(a), [live('a1')], none, T0 + 2000))).toBe(false)
})

test('the rows list live agents first, the latest to start first, then ended ones, the latest to end first, with ISO times', () => {
  const kept: SubAgent[] = [
    { id: 'old', name: 'old', status: 'completed', startedAt: T0 - 30 * MIN, endedAt: T0 - 20 * MIN },
    { id: 'a', name: 'a', status: 'running', startedAt: T0 - 10 * MIN },
    { id: 'recent', name: 'recent', model: 'sonnet', status: 'failed', startedAt: T0 - 9 * MIN, endedAt: T0 - 2 * MIN },
    { id: 'b', name: 'b', status: 'idle', startedAt: T0 - MIN },
  ]
  expect(agentRows(kept).map(r => r.id)).toEqual(['b', 'a', 'recent', 'old'])
  expect(agentRows(kept)[2]).toEqual({ id: 'recent', name: 'recent', model: 'sonnet', status: 'failed', startedAt: '2026-12-09T09:51:00.000Z', endedAt: '2026-12-09T09:58:00.000Z' })
  expect('endedAt' in agentRows(kept)[0]!).toBe(false)
})

test('the first look after the app started drops a live entry the engine no longer lists, instead of ending it at the restart, and keeps the rest', () => {
  const before = trackAgents([], [live('a1'), live('a2'), live('a3', 'completed')], none, T0)
  // Four hours later the app starts again: a1 left the list while the app was off, a2 is still listed, a3 ended long ago.
  const later = T0 + 4 * 60 * MIN
  const first = trackAgents(frozen(before), [live('a2')], none, later, true)
  expect(first.map(a => a.id)).toEqual(['a2'])
  expect(first[0]).toEqual({ id: 'a2', name: 'agent a2', status: 'running', startedAt: T0 })
  // Without `fresh` the same look ends it at the look, as a running app's would.
  expect(trackAgents(frozen(before), [live('a2')], none, T0 + 2000).find(a => a.id === 'a1')).toMatchObject({ status: ENDED_UNKNOWN, endedAt: T0 + 2000 })
  // An ended entry still inside its hour survives a fresh look.
  const recent = trackAgents(frozen(before), [live('a2')], none, T0 + 5 * MIN, true)
  expect(recent.map(a => a.id).sort()).toEqual(['a2', 'a3'])
})

test('a console keeps its last known status while the engine list is unread, and has none once a read says its agent is not listed', () => {
  const memory = new Map<string, string>()
  const consoles = [{ agentId: 'f1' }, { agentId: 'f2' }]
  const read = consoleLive(memory, consoles, [{ id: 'f1', status: 'running' }, { id: 'f2', status: 'idle' }])
  expect([read('f1'), read('f2'), read('zz')]).toEqual(['running', 'idle', null])
  const unread = consoleLive(memory, consoles, undefined)
  expect([unread('f1'), unread('f2')]).toEqual(['running', 'idle'])
  // A console never read has none, and a console that left the fleet is forgotten.
  expect(consoleLive(memory, [{ agentId: 'f1' }, { agentId: 'f3' }], undefined)('f3')).toBeNull()
  expect(memory.has('f2')).toBe(false)
  // A read that does not list a console's agent clears what was remembered for it.
  expect(consoleLive(memory, consoles, [{ id: 'f2', status: 'idle' }])('f1')).toBeNull()
  expect(consoleLive(memory, consoles, undefined)('f1')).toBeNull()
})

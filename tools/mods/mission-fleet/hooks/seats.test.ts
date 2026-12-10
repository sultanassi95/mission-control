import { expect, test } from 'claude-code/testing'

import type { Console } from '../types'
import { ACTIVE_STATUS, agentListed, agentRuns, claimsSign, ENDED_STATUS, holdsSeat, isLive, isStaffing, isStoodDown, listState, placeAgent, seatFlags, signsTaken, stoodDownOf, withoutGone } from './seats'

const FK: Console = {
  callSign: 'FIELDKIT', front: 'fieldkit', name: 'console-fieldkit', agentId: 'f1', cwd: '/p/fronts/fieldkit', budget: 4, protectedBranches: [],
  model: 'opus', staffedAt: '2026-10-16T09:00:00.000Z', status: 'stood-down',
}
const SHELF: Console = { ...FK, callSign: 'SHELF', front: 'shelf', name: 'console-shelf', agentId: 's1' }
const WEB: Console = { ...FK, callSign: 'FIELDKIT-WEB', project: 'web', name: 'console-fieldkit-web', agentId: 'w1' }
const seen = (status: string) => [{ id: 'f1', status }]

test('the status words split every engine status once: ended, or active for the budget, or idle between turns', () => {
  expect([...ENDED_STATUS].sort()).toEqual(['completed', 'failed', 'killed'])
  expect([...ACTIVE_STATUS].sort()).toEqual(['pending', 'running', 'waiting'])
  expect(ENDED_STATUS.has('idle') || ACTIVE_STATUS.has('idle')).toBe(false)
  for (const status of ENDED_STATUS) expect(ACTIVE_STATUS.has(status)).toBe(false)
})

test('an agent runs while it is listed and has not completed, failed or been killed; it is listed in any status', () => {
  for (const status of ['pending', 'running', 'waiting', 'idle']) expect(agentRuns(seen(status), 'f1')).toBe(true)
  for (const status of ['completed', 'failed', 'killed']) {
    expect(agentRuns(seen(status), 'f1')).toBe(false)
    expect(agentListed(seen(status), 'f1')).toBe(true)
  }
  expect(agentRuns([], 'f1')).toBe(false)
  expect(agentListed([], 'f1')).toBe(false)
  expect(agentRuns([{ id: 'f2', status: 'running' }], 'f1')).toBe(false)
  expect(agentRuns([{ id: '', status: 'running' }], '')).toBe(false)
  expect(agentListed([{ id: '', status: 'running' }], '')).toBe(false)
})

test('a stood-down record is kept while its agent is listed in any status, and dropped once it leaves the list', () => {
  expect(withoutGone([FK], 'fieldkit', undefined, seen('running'))).toEqual([FK])
  for (const status of ['completed', 'failed', 'killed']) expect(withoutGone([FK], 'fieldkit', undefined, seen(status))).toEqual([FK])
  expect(withoutGone([FK], 'fieldkit', undefined, [])).toEqual([])
  expect(withoutGone([FK], 'fieldkit', undefined, [{ id: 'f2', status: 'running' }])).toEqual([])
})

test('only the scope being staffed is pruned, and a list that was not read prunes nothing', () => {
  expect(stoodDownOf(FK, 'fieldkit', undefined)).toBe(true)
  expect(stoodDownOf(FK, 'fieldkit', 'web')).toBe(false)
  expect(stoodDownOf(WEB, 'fieldkit', 'web')).toBe(true)
  expect(stoodDownOf({ ...FK, status: 'staffed' }, 'fieldkit', undefined)).toBe(false)
  expect(withoutGone([FK, SHELF, WEB], 'fieldkit', undefined, [])).toEqual([SHELF, WEB])
  expect(withoutGone([FK, SHELF, WEB], 'fieldkit', 'web', [])).toEqual([FK, SHELF])
  expect(withoutGone([FK, SHELF, WEB], 'fieldkit', undefined, undefined)).toEqual([FK, SHELF, WEB])
  const staffed: Console = { ...FK, status: 'staffed' }
  expect(withoutGone([staffed], 'fieldkit', undefined, [])).toEqual([staffed])
})

test('a stood-down record holds its sign only while its agent has not ended; an unread list holds every sign', () => {
  expect(claimsSign(FK, seen('running'))).toBe(true)
  expect(claimsSign(FK, seen('idle'))).toBe(true)
  for (const status of ['completed', 'failed', 'killed']) expect(claimsSign(FK, seen(status))).toBe(false)
  expect(claimsSign(FK, [])).toBe(false)
  expect(claimsSign(FK, undefined)).toBe(true)
  expect(claimsSign({ ...FK, status: 'staffed' }, [])).toBe(true)
  expect(claimsSign({ ...FK, status: 'staffing', agentId: '' }, [])).toBe(true)
})

test('the signs taken: a running stood-down sign, a record of another scope for good, an ended or gone one of this scope not', () => {
  const fleet = [FK, SHELF, WEB]
  expect([...signsTaken(fleet, 'fieldkit', undefined, seen('running'))].sort()).toEqual(['FIELDKIT', 'FIELDKIT-WEB', 'SHELF'])
  expect([...signsTaken(fleet, 'fieldkit', undefined, seen('completed'))].sort()).toEqual(['FIELDKIT-WEB', 'SHELF'])
  expect([...signsTaken(fleet, 'fieldkit', undefined, [])].sort()).toEqual(['FIELDKIT-WEB', 'SHELF'])
  expect([...signsTaken(fleet, 'fieldkit', undefined, undefined)].sort()).toEqual(['FIELDKIT', 'FIELDKIT-WEB', 'SHELF'])
  expect([...signsTaken([FK, { ...FK, status: 'staffed', agentId: 'f9' }], 'fieldkit', undefined, [])]).toEqual(['FIELDKIT'])
})

test('/console list shows a stood-down record whose agent still runs as such', () => {
  expect(listState(FK, seen('running'))).toBe('stood-down (running)')
  expect(listState(FK, seen('completed'))).toBe('stood-down')
  expect(listState(FK, [])).toBe('stood-down')
  expect(listState({ ...FK, status: 'staffed' }, seen('running'))).toBe('running')
  expect(listState({ ...FK, status: 'staffed' }, [])).toBe('unknown')
  expect(listState({ ...FK, status: 'staffing', agentId: '' }, seen('running'))).toBe('staffing')
})

test('only a staffed console holds a seat: a stood-down one and one still being staffed hold none', () => {
  expect(holdsSeat({ ...FK, status: 'staffed' })).toBe(true)
  expect(holdsSeat({ ...FK, status: 'staffing' })).toBe(false)
  expect(holdsSeat(FK)).toBe(false)
  expect(holdsSeat({ status: 'unknown' })).toBe(false)
})

test('a console is live while staffed or being staffed, and stood down only when its record says so', () => {
  const by = (status: Console['status']) => ({ ...FK, status })
  expect(isLive(by('staffed'))).toBe(true)
  expect(isLive(by('staffing'))).toBe(true)
  expect(isLive(by('stood-down'))).toBe(false)
  expect(isStaffing(by('staffed'))).toBe(false)
  expect(isStaffing(by('staffing'))).toBe(true)
  expect(isStaffing(by('stood-down'))).toBe(false)
  expect(isStoodDown(by('staffed'))).toBe(false)
  expect(isStoodDown(by('staffing'))).toBe(false)
  expect(isStoodDown(by('stood-down'))).toBe(true)
})

test('the flags the snapshot carries for each console say what its status says, one status at a time', () => {
  expect(seatFlags({ ...FK, status: 'staffed' })).toEqual({ stoodDown: false, staffing: false })
  expect(seatFlags({ ...FK, status: 'staffing' })).toEqual({ stoodDown: false, staffing: true })
  expect(seatFlags({ ...FK, status: 'stood-down' })).toEqual({ stoodDown: true, staffing: false })
})

test('an agent is a Controller when a console names it, and back room when anything above it in the engine list or the recorded lineage is one; an agent of no console is placed nowhere', () => {
  const fleet = [FK, SHELF]
  const agents = [
    { id: 'f1', status: 'running' },
    { id: 'f2', parentId: 'f1', status: 'running' },
    { id: 'f3', parentId: 'f2', status: 'running' },
    { id: 'solo', name: 'reader', status: 'running' },
    { id: 'solo-child', parentId: 'solo', status: 'running' },
  ]
  const none = new Map<string, string>()
  expect(placeAgent(agents, fleet, none, 'f1')).toEqual({ kind: 'controller', console: FK })
  expect(placeAgent(agents, fleet, none, 'f2')).toEqual({ kind: 'back room', console: FK })
  expect(placeAgent(agents, fleet, none, 'f3')).toEqual({ kind: 'back room', console: FK })
  expect(placeAgent(agents, fleet, none, 'solo')).toBeUndefined()
  expect(placeAgent(agents, fleet, none, 'solo-child')).toBeUndefined()
  // The engine dropped a finished agent from its list; the lineage the plugin recorded still places it and what it started.
  expect(placeAgent([], fleet, new Map([['gone', 's1']]), 'gone')).toEqual({ kind: 'back room', console: SHELF })
  expect(placeAgent([], fleet, new Map([['gone', 'unknown']]), 'gone')).toBeUndefined()
  expect(placeAgent(agents, [], none, 'f1')).toBeUndefined()
})

test('a console still being staffed owns the agent Flight started under its reserved name, and only one with no parent', () => {
  const staffing: Console = { ...FK, status: 'staffing', agentId: '' }
  const agents = [
    { id: 'x1', name: 'console-fieldkit', status: 'running' },
    { id: 'x2', name: 'console-fieldkit', parentId: 'solo', status: 'running' },
    { id: 'x3', status: 'running' },
  ]
  const none = new Map<string, string>()
  expect(placeAgent(agents, [staffing], none, 'x1')).toEqual({ kind: 'controller', console: staffing })
  expect(placeAgent(agents, [staffing], none, 'x2')).toBeUndefined()
  expect(placeAgent(agents, [staffing], none, 'x3')).toBeUndefined()
  // A staffed record with an empty agent id never matches an agent by that empty id.
  expect(placeAgent([{ id: '' }], [{ ...FK, status: 'staffed', agentId: '' }], none, '')).toBeUndefined()
})

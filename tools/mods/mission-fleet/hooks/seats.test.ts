import { expect, test } from 'claude-code/testing'

import type { Console } from '../types'
import { agentRuns, listState, signsTaken, stoodDownRunning, withoutEnded } from './seats'

const FK: Console = {
  callSign: 'FIELDKIT', front: 'fieldkit', name: 'console-fieldkit', agentId: 'f1', cwd: '/p/fronts/fieldkit', budget: 4, protectedBranches: [],
  model: 'opus', staffedAt: '2026-10-16T09:00:00.000Z', status: 'stood-down',
}
const SHELF: Console = { ...FK, callSign: 'SHELF', front: 'shelf', name: 'console-shelf', agentId: 's1' }
const WEB: Console = { ...FK, callSign: 'FIELDKIT-WEB', project: 'web', name: 'console-fieldkit-web', agentId: 'w1' }

test('an agent runs while it is listed and has not completed, failed or been killed', () => {
  for (const status of ['pending', 'running', 'waiting', 'idle']) expect(agentRuns([{ id: 'f1', status }], 'f1')).toBe(true)
  for (const status of ['completed', 'failed', 'killed']) expect(agentRuns([{ id: 'f1', status }], 'f1')).toBe(false)
  expect(agentRuns([], 'f1')).toBe(false)
  expect(agentRuns([{ id: 'f2', status: 'running' }], 'f1')).toBe(false)
  expect(agentRuns([{ id: '', status: 'running' }], '')).toBe(false)
})

test('a stood-down record is kept while its agent runs and dropped once the agent ended or left the list', () => {
  const running = [{ id: 'f1', status: 'running' }]
  expect(withoutEnded([FK], 'fieldkit', undefined, running)).toEqual([FK])
  expect(withoutEnded([FK], 'fieldkit', undefined, [{ id: 'f1', status: 'completed' }])).toEqual([])
  expect(withoutEnded([FK], 'fieldkit', undefined, [])).toEqual([])
})

test('only the scope being staffed is pruned, and a list that was not read prunes nothing', () => {
  expect(withoutEnded([FK, SHELF, WEB], 'fieldkit', undefined, [])).toEqual([SHELF, WEB])
  expect(withoutEnded([FK, SHELF, WEB], 'fieldkit', 'web', [])).toEqual([FK, SHELF])
  expect(withoutEnded([FK, SHELF, WEB], 'fieldkit', undefined, undefined)).toEqual([FK, SHELF, WEB])
  const staffed: Console = { ...FK, status: 'staffed' }
  expect(withoutEnded([staffed], 'fieldkit', undefined, [])).toEqual([staffed])
})

test('a running stood-down record keeps its sign taken, so the next staff takes the next free one; an ended one frees it', () => {
  const running = [{ id: 'f1', status: 'running' }]
  expect([...signsTaken(withoutEnded([FK], 'fieldkit', undefined, running))]).toEqual(['FIELDKIT'])
  expect([...signsTaken(withoutEnded([FK], 'fieldkit', undefined, []))]).toEqual([])
})

test('/console list shows a stood-down record whose agent still runs as such', () => {
  const running = [{ id: 'f1', status: 'running' }]
  expect(stoodDownRunning(FK, running)).toBe(true)
  expect(listState(FK, running)).toBe('stood-down (running)')
  expect(listState(FK, [])).toBe('stood-down')
  expect(listState({ ...FK, status: 'staffed' }, running)).toBe('running')
  expect(listState({ ...FK, status: 'staffed' }, [])).toBe('unknown')
  expect(listState({ ...FK, status: 'staffing', agentId: '' }, running)).toBe('staffing')
})

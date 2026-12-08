import { expect, test } from 'claude-code/testing'

import { judgedOnDisk, LANDING_ROUNDS } from './landing'
import type { PathResolver } from './guards'

// A disk that moves every path one folder over: where a path lands is the path with `!` added.
const moved = (calls: string[] = []) => async (path: string) => {
  calls.push(path)
  return `${path}!`
}

// A judgement that follows a chain of `depth` steps, each step asked from where the one before landed, so a step's
// path is known only once the step before it has been answered. It reports how far it got.
const chain = (depth: number) => (resolve: PathResolver): string => {
  let at = '/start'
  try {
    for (let i = 0; i < depth; i++) at = resolve(at)
    return `reached ${at}`
  } catch {
    return 'refused'
  }
}

test('a judgement that asks about nothing is judged once, with no question put to the disk', async () => {
  const calls: string[] = []
  let runs = 0
  expect(await judgedOnDisk(moved(calls), () => { runs++; return 'no paths' })).toBe('no paths')
  expect([runs, calls]).toEqual([1, []])
})

test('a path is asked of the disk and the judgement runs again with the answer', async () => {
  const calls: string[] = []
  expect(await judgedOnDisk(moved(calls), resolve => resolve('/a/b'))).toBe('/a/b!')
  expect(calls).toEqual(['/a/b'])
})

test('a path that leads nowhere makes the resolver throw, so the judgement refuses', async () => {
  const judge = (resolve: PathResolver) => {
    try { return resolve('/gone') } catch { return 'refused' }
  }
  expect(await judgedOnDisk(async () => undefined, judge)).toBe('refused')
})

test('a chain of paths each asked from the last answer is followed up to the round cap and refused beyond it', async () => {
  // Each round learns one more step, so a chain as long as the cap is answered whole and one step longer is not.
  expect(await judgedOnDisk(moved(), chain(3))).toBe('reached /start!!!')
  expect(await judgedOnDisk(moved(), chain(LANDING_ROUNDS))).toBe(`reached /start${'!'.repeat(LANDING_ROUNDS)}`)
  expect(await judgedOnDisk(moved(), chain(LANDING_ROUNDS + 1))).toBe('refused')
  expect(await judgedOnDisk(moved(), chain(LANDING_ROUNDS + 5))).toBe('refused')
})

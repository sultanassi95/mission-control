import { expect, test } from 'claude-code/testing'

import { judgedOnDisk, LANDING_ROUNDS, statNotThere } from './landing'
import { PathNotAnswered, toolRefusal } from './guards'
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

test('after the round cap the resolver throws PathNotAnswered for a path it never asked, and a plain Error for one the disk answered as not there', async () => {
  // Reports which error the last step of a chain met, so the two are told apart by class and not by their text.
  const meets = (depth: number) => (resolve: PathResolver): string => {
    let at = '/start'
    try {
      for (let i = 0; i < depth; i++) at = resolve(at)
      return 'reached'
    } catch (e) {
      return e instanceof PathNotAnswered ? 'not answered' : 'leads nowhere'
    }
  }
  expect(await judgedOnDisk(moved(), meets(LANDING_ROUNDS))).toBe('reached')
  expect(await judgedOnDisk(moved(), meets(LANDING_ROUNDS + 1))).toBe('not answered')
  expect(await judgedOnDisk(async () => undefined, meets(1))).toBe('leads nowhere')
})

// A disk of links in which each /yN/lN+1 leads to /yN+1/z and each /yN/t to the system temp folder: a path that goes down
// a link and back up with `..` has its next folder known only once the step before it is answered, so each hop costs a round.
const TEMP = '/private/tmp'
const UID = ['claude', '501'].join('-')
const links = new Map<string, string>([['/x/A/l1', '/y1/z']])
for (let i = 1; i < 12; i++) links.set(`/y${i}/l${i + 1}`, `/y${i + 1}/z`)
for (let i = 1; i <= 12; i++) links.set(`/y${i}/t`, TEMP)
// realpath over the table, taking each `..` from the folder the part before it landed in, as the disk does.
function real(path: string): string {
  let at: string[] = []
  const parts = path.split('/').filter(p => p !== '' && p !== '.')
  for (const part of parts) {
    if (part === '..') {
      at.pop()
      continue
    }
    at.push(part)
    const to = links.get(`/${at.join('/')}`)
    if (to) at = to.split('/').filter(x => x !== '')
  }
  return `/${at.join('/')}`
}
const hops = (depth: number) => Array.from({ length: depth }, (_, i) => `/l${i + 1}/..`).join('')

test('a task output link reached by more hops than the round cap is refused, not allowed as leading nowhere', async () => {
  const NOTICE = 'arrive by notification'
  const landsAt = async (path: string) => real(path)
  for (const depth of [1, LANDING_ROUNDS - 1, LANDING_ROUNDS, LANDING_ROUNDS + 1, LANDING_ROUNDS + 3]) {
    // The instrument: after `depth` hops the walk stands in /y<depth>, whose `t` leads to the temp folder, so the line does reach the links.
    expect(`depth ${depth} lands at ${real(`/x/A${hops(depth)}/t/${UID}`)}`).toBe(`depth ${depth} lands at ${TEMP}/${UID}`)
    const bash = await judgedOnDisk(landsAt, resolve => toolRefusal('controller', 'Bash', { command: `cat /x/A${hops(depth)}/t/${UID}/*/*/tasks/*` }, ['main'], '/x/A', undefined, undefined, [], undefined, resolve))
    expect(`Bash at depth ${depth}: ${bash ?? 'allowed'}`).toContain(NOTICE)
    const read = await judgedOnDisk(landsAt, resolve => toolRefusal('controller', 'Read', { file_path: `/x/A${hops(depth)}/t/${UID}/p/s/tasks/abc` }, ['main'], '/x/A', undefined, '/x/A', [], undefined, resolve))
    expect(`Read at depth ${depth}: ${read ?? 'allowed'}`).toContain(NOTICE)
  }
  // A control that is no link: within the cap a file that is not the links is allowed, so the refusal above is the links' and not the hops'.
  const ordinary = await judgedOnDisk(landsAt, resolve => toolRefusal('controller', 'Bash', { command: `cat /x/A${hops(LANDING_ROUNDS - 1)}/z/notes.txt` }, ['main'], '/x/A', undefined, undefined, [], undefined, resolve))
  expect(`ordinary: ${ordinary ?? 'allowed'}`).toBe('ordinary: allowed')
})

test('a path the engine could not answer is refused, and a path it answered as not there keeps its parent fallback', async () => {
  const meets = (resolve: PathResolver): string => {
    try {
      resolve('/x/A/f.txt')
      return 'reached'
    } catch (e) {
      return e instanceof PathNotAnswered ? 'not answered' : 'leads nowhere'
    }
  }
  const broken = async (): Promise<string | undefined> => { throw new Error('EACCES /x/A') }
  expect(await judgedOnDisk(broken, meets)).toBe('not answered')
  expect(await judgedOnDisk(async () => undefined, meets)).toBe('leads nowhere')
  // Through the guard: a read of an ordinary file is refused when the engine would not answer for its path, and allowed when it answered not there.
  const read = (landsAt: (path: string) => Promise<string | undefined>) =>
    judgedOnDisk(landsAt, resolve => toolRefusal('controller', 'Bash', { command: 'cat /x/A/f.txt' }, ['main'], '/x/A', undefined, undefined, [], undefined, resolve))
  expect(`broken: ${(await read(broken)) ?? 'allowed'}`).toContain('arrive by notification')
  expect(`not there: ${(await read(async () => undefined)) ?? 'allowed'}`).toBe('not there: allowed')
})

test('the engine\'s own answer for a missing path, "$.fs.stat(<path>) failed: ENOENT", reads as not there only whole and for the path asked (MC-239)', () => {
  // Read live under engine 2.1.296 on 2026-12-10, when every word a Controller typed that was not on disk was refused:
  // a HooksError with no code, this message, keys message, name, stack, line, column.
  const live = (text: string) => Object.assign(new Error(text), { name: 'HooksError' })
  const asked = '/p/fronts/fieldkit/hello'
  expect(statNotThere(live(`mission-fleet: $.fs.stat(${asked}) failed: ENOENT`), asked)).toBe(true)
  expect(statNotThere(live(`mission-fleet: $.fs.stat(${asked}) failed: ENOTDIR`), asked)).toBe(true)
  // Not the engine's answer for this path: another path, another errno, and a path crafted to end in the words.
  expect(statNotThere(live(`mission-fleet: $.fs.stat(/elsewhere) failed: ENOENT`), asked)).toBe(false)
  expect(statNotThere(live(`mission-fleet: $.fs.stat(${asked}) failed: EACCES`), asked)).toBe(false)
  const crafted = '/p/fronts/fieldkit/x) failed: ENOENT'
  expect(statNotThere(live(`mission-fleet: $.fs.stat(${crafted}) failed: EACCES`), crafted)).toBe(false)
  // A hook's refusal counts only when it opens with the errno; a folder named ENOENT refused with EACCES does not.
  expect(statNotThere(live('mission-fleet: $.fs.stat: ENOENT /p/fronts/fieldkit/ghost/x.md'), '/p/fronts/fieldkit/ghost/x.md')).toBe(true)
  expect(statNotThere(live('mission-fleet: $.fs.stat: EACCES /p/fronts/fieldkit/ENOENT/x.md'), '/p/fronts/fieldkit/ENOENT/x.md')).toBe(false)
  expect(statNotThere(live(`mission-fleet: $.fs.stat: $.fs.stat(${asked}) failed: ENOENT`), asked)).toBe(false)
  // No answer at all, and an error that names its code.
  expect(statNotThere(live('no implementation for fs.stat'), asked)).toBe(false)
  expect(statNotThere(Object.assign(new Error('x'), { code: 'ENOENT' }), asked)).toBe(true)
  expect(statNotThere(Object.assign(new Error('x'), { code: 'EACCES' }), asked)).toBe(false)
})

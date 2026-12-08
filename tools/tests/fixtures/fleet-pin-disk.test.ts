// Run: bun test ./tools/tests/fixtures/fleet-pin-disk.test.ts   (or bash tools/tests/fleet-pin-disk.tests.sh)
// The guard judges a git pin by where it lands on disk through a resolver it is handed. This runs it over a scratch
// tree with real links and the native resolver the fleet's file system gives it, so it runs under bun with the file
// system, not under `claude plugin test` (whose environment has none). The table-driven cases are in guards.test.ts.
import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { shellRefusal } from '../../mods/mission-fleet/hooks/guards'

// <root>/fronts/acme is the console's directory; acme-wt is a worktree beside it; globex is another front.
// acme/out is a link into globex, and <root>/linked is a link to the fronts folder (a linked folder as /tmp is on macOS).
const root = mkdtempSync(join(tmpdir(), 'fleet-pin-disk-'))
const real = realpathSync(root)
for (const dir of ['fronts/acme/sub', 'fronts/acme/x', 'fronts/acme-wt/src', 'fronts/globex/sub']) mkdirSync(join(real, dir), { recursive: true })
symlinkSync(join(real, 'fronts/globex/sub'), join(real, 'fronts/acme/out'))
symlinkSync(join(real, 'fronts'), join(real, 'linked'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

// The call as the fleet judges it: under `base`, one of the spellings of the fronts folder, with the native resolver or none.
const judge = (base: string, command: string, resolve?: (path: string) => string) =>
  shellRefusal('controller', command, [], join(base, 'acme'), { home: base, fronts: ['acme', 'globex'] }, undefined, [join(base, 'acme-wt')], resolve)
// Node's realpathSync folds a .. as text before it follows a link; .native asks the OS, which takes it from the link's target.
const js = (path: string) => realpathSync(path)
const native = (path: string) => realpathSync.native(path)

test('a pin through a real link that leaves the console directory is refused, and is allowed as text alone', () => {
  const base = join(real, 'fronts')
  const through = `git -C ${`${base}/acme/out/..`} commit -m x`
  // The instrument: with no resolver the same call is read as text, where `out/..` folds back to acme, and passes.
  expect(judge(base, through)).toBeUndefined()
  expect(judge(base, through, native)).toContain(`lands at ${base}`)
  // A resolver that folds the .. as text first lands on acme; the guard takes each .. itself, so it is refused the same.
  expect(js(`${base}/acme/out/..`)).toBe(join(base, 'acme'))
  expect(judge(base, through, js)).toContain(`lands at ${base}`)
  expect(judge(base, `git -C ${join(base, 'acme/out')} status`, native)).toContain(`lands at ${join(base, 'globex/sub')} on disk`)
  expect(judge(base, `cd ${join(base, 'acme/out')} && git status`, native)).toContain('on disk, outside your console')
})

test('a pin to a folder that is not there is refused', () => {
  const base = join(real, 'fronts')
  expect(judge(base, `git -C ${join(base, 'acme/ghost')} status`)).toBeUndefined()
  expect(judge(base, `git -C ${join(base, 'acme/ghost')} status`, native)).toContain('cannot be resolved on disk')
})

test('a pin inside the console directory, and in its registered worktree, passes the native resolver', () => {
  const base = join(real, 'fronts')
  expect(judge(base, `git -C ${join(base, 'acme')} status`, native)).toBeUndefined()
  expect(judge(base, `git -C ${`${base}/acme/sub/..`} status`, native)).toBeUndefined()
  expect(judge(base, `cd ${join(base, 'acme/sub')} && git status`, native)).toBeUndefined()
  expect(judge(base, `git -C ${join(base, 'acme-wt')} status`, native)).toBeUndefined()
  expect(judge(base, `cd ${join(base, 'acme-wt/src')} && gh pr checks 3`, native)).toBeUndefined()
  expect(judge(base, `git -C ${join(base, 'globex')} status`, native)).toContain('outside your console')
})

test('a console spelled through a linked folder is judged against the same landing as its pin', () => {
  // The scope root, the clone folder and the worktree are all spelled through <root>/linked, where the pin lands in fronts.
  const base = join(real, 'linked')
  expect(judge(base, `git -C ${join(base, 'acme')} status`, native)).toBeUndefined()
  expect(judge(base, `cd ${join(base, 'acme/sub')} && git status`, native)).toBeUndefined()
  expect(judge(base, `git -C ${join(base, 'acme-wt')} status`, native)).toBeUndefined()
  expect(judge(base, `git -C ${join(base, 'acme/out')} status`, native)).toContain(`lands at ${join(real, 'fronts/globex/sub')} on disk`)
  // The temp folder as the platform spells it (a link on macOS), against its resolved form.
  expect(judge(join(root, 'fronts'), `git -C ${join(root, 'fronts/acme')} status`, native)).toBeUndefined()
})

test('a line that swaps the pinned folder for a link before its call is refused, and a front with no folder of its own is not', () => {
  const base = join(real, 'fronts')
  const swap = `rm -rf ${base}/acme/x && ln -s ${base}/globex ${base}/acme/x && git -C ${base}/acme/x commit -m y`
  // The instrument: before the swap the folder is a real one in scope, and the resolved pin passes alone.
  expect(judge(base, `git -C ${base}/acme/x status`, native)).toBeUndefined()
  expect(judge(base, swap, native)).toContain('changes the folder your call is pinned to')
  expect(judge(base, `cd ${base}/acme && rm -rf node_modules && git status`, native)).toBeUndefined()
  // A clone folder that is not there (research has none) leaves a pin in scope allowed.
  const noHome = shellRefusal('controller', `git -C ${base}/acme status`, [], join(base, 'acme'), { home: join(base, 'research'), fronts: ['research'] }, undefined, [], native)
  expect(noHome).toBeUndefined()
})

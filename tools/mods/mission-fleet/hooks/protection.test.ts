import { expect, test } from 'claude-code/testing'

import { checkBases, GH_TIMEOUT_MS, GIT_TIMEOUT_MS, githubRepoOf, judgeProtection, riskLines, riskReply } from './protection'
import type { Finding, Reply } from './protection'
import { adminsNotEnforced, deletionsAllowed, forcePushesAllowed, httpError, ok, protectedBody } from './protection.fixtures'

const judge = (reply: Reply): Finding => judgeProtection('acme/widget', 'main', reply)

test('a protected branch with administrators enforced, force pushes and deletions off is protected and adds no risk line', () => {
  const f = judge(ok(protectedBody()))
  expect(f).toEqual({ repo: 'acme/widget', branch: 'main', status: 'protected', missing: [] })
  expect(riskLines([f])).toEqual([])
})

test('administrators not enforced is a weak branch that names it', () => {
  const f = judge(ok(adminsNotEnforced()))
  expect(f.status).toBe('weak')
  expect(f.missing).toEqual(['administrators not enforced'])
})

test('force pushes allowed is a weak branch that names it', () => {
  const f = judge(ok(forcePushesAllowed()))
  expect(f.status).toBe('weak')
  expect(f.missing).toEqual(['force pushes allowed'])
})

test('deletions allowed is a weak branch that names it', () => {
  const f = judge(ok(deletionsAllowed()))
  expect(f.status).toBe('weak')
  expect(f.missing).toEqual(['deletions allowed'])
})

test('every gap on one branch is named, each once', () => {
  const f = judge(ok(protectedBody({ allow_force_pushes: { enabled: true }, allow_deletions: { enabled: true }, enforce_admins: { enabled: false } })))
  expect(f.missing).toEqual(['force pushes allowed', 'deletions allowed', 'administrators not enforced'])
})

test('a 404 "Branch not protected" is unprotected, read from the body or from gh\'s own line', () => {
  const f = judge(httpError(404, 'Branch not protected'))
  expect(f).toEqual({ repo: 'acme/widget', branch: 'main', status: 'unprotected', missing: ['no branch protection'] })
  expect(judge({ exitCode: 1, stdout: '', stderr: 'gh: Branch not protected (HTTP 404)' }).status).toBe('unprotected')
})

test('a plan that does not offer protection (403) is unprotected, and says why', () => {
  const f = judge(httpError(403, 'Upgrade to GitHub Pro or make this repository public to enable this feature.'))
  expect(f.status).toBe('unprotected')
  expect(f.missing).toEqual(['no branch protection (the plan does not offer it)'])
  expect(judge(httpError(404, 'Upgrade to GitHub Team to enable this feature.')).status).toBe('unprotected')
})

test('a timed-out or failed call reads as unknown, never as protected', () => {
  const f = judge({ failed: 'process still running after 10000ms' })
  expect(f.status).toBe('unknown')
  expect(f.status).not.toBe('protected')
  expect(f.missing).toEqual(['protection unknown: process still running after 10000ms'])
  expect(riskLines([f])).toEqual(['Known risk: acme/widget branch main: protection unknown: process still running after 10000ms.'])
})

test('an HTTP error that is not a missing protection reads as unknown', () => {
  for (const reply of [httpError(404, 'Branch not found'), httpError(404, 'Not Found'), httpError(403, 'API rate limit exceeded'), httpError(401, 'Bad credentials')]) {
    const f = judge(reply)
    expect(f.status).toBe('unknown')
    expect(f.missing[0]).toContain('protection unknown: ')
  }
  expect(judge({ exitCode: 4, stdout: '', stderr: '' }).missing).toEqual(['protection unknown: gh exited 4'])
})

test('a 200 the judge cannot read is unknown: not JSON, or without the three fields it judges on', () => {
  expect(judge(ok('<html>proxy error</html>')).missing).toEqual(['protection unknown: the response was not JSON'])
  expect(judge(ok('{}')).status).toBe('unknown')
  expect(judge(ok('null')).status).toBe('unknown')
  const noAdmins = JSON.parse(protectedBody()) as Record<string, unknown>
  delete noAdmins.enforce_admins
  expect(judge(ok(JSON.stringify(noAdmins))).missing).toEqual(['protection unknown: the response lacks enforce_admins'])
  expect(judge(ok(protectedBody({ allow_deletions: 'no' }))).missing).toEqual(['protection unknown: the response lacks allow_deletions'])
})

test('a reason that came from outside is cut to one short line', () => {
  const f = judge({ failed: `boom\n${'x'.repeat(300)}` })
  expect(f.missing[0]).not.toContain('\n')
  expect((f.missing[0] ?? '').length).toBeLessThan(140)
})

test('owner and repo come from an origin URL: https, ssh, a github ssh alias; not another host', () => {
  expect(githubRepoOf('https://github.com/acme/widget.git\n')).toBe('acme/widget')
  expect(githubRepoOf('https://github.com/acme/widget')).toBe('acme/widget')
  expect(githubRepoOf('git@github.com:acme/widget.git')).toBe('acme/widget')
  expect(githubRepoOf('git@personal-github:acme/widget.git')).toBe('acme/widget')
  expect(githubRepoOf('ssh://git@github.com/acme/widget.git')).toBe('acme/widget')
  expect(githubRepoOf('https://codeberg.org/acme/widget.git')).toBeUndefined()
  expect(githubRepoOf('git@gitlab.com:acme/widget.git')).toBeUndefined()
  expect(githubRepoOf('https://evil.example/github.com/acme/widget')).toBeUndefined()
  expect(githubRepoOf('git@github.com:../widget.git')).toBeUndefined()
  expect(githubRepoOf('')).toBeUndefined()
})

// A stand-in for the engine's process.run: it answers by argv and records every call.
type Call = { argv: readonly string[]; cwd?: string; timeoutMs?: number }
const engine = (answer: (argv: readonly string[], cwd?: string) => Reply | Promise<Reply>) => {
  const calls: Call[] = []
  const $ = {
    process: {
      run: async (argv: readonly string[], init?: { cwd?: string; timeoutMs?: number }) => {
        calls.push({ argv, ...(init?.cwd ? { cwd: init.cwd } : {}), ...(init?.timeoutMs ? { timeoutMs: init.timeoutMs } : {}) })
        const r = await answer(argv, init?.cwd)
        if ('failed' in r) throw new Error(r.failed)
        return { ...r, isStdoutTruncated: false, isStderrTruncated: false }
      },
    },
  } as unknown as Parameters<typeof checkBases>[0]
  return { $, calls }
}
const originIs = (url: string) => (argv: readonly string[]): Reply | undefined => (argv[0] === 'git' ? ok(`${url}\n`) : undefined)

test('each protected base is read once through gh with a short timeout, in its repo, after the origin is read', async () => {
  const { $, calls } = engine(argv => originIs('git@github.com:acme/widget.git')(argv) ?? ok(protectedBody()))
  const found = await checkBases($, [{ cwd: '/p/fronts/acme/widget', label: 'fronts/acme/widget', branches: ['main', 'release/prod'] }])
  expect(found.map(f => `${f.repo} ${f.branch} ${f.status}`)).toEqual(['acme/widget main protected', 'acme/widget release/prod protected'])
  expect(calls[0]).toEqual({ argv: ['git', 'remote', 'get-url', 'origin'], cwd: '/p/fronts/acme/widget', timeoutMs: GIT_TIMEOUT_MS })
  const gh = calls.filter(c => c.argv[0] === 'gh')
  expect(gh.map(c => c.argv.join(' '))).toEqual(['gh api repos/acme/widget/branches/main/protection', 'gh api repos/acme/widget/branches/release/prod/protection'])
  expect(gh.every(c => c.cwd === '/p/fronts/acme/widget' && c.timeoutMs === GH_TIMEOUT_MS)).toBe(true)
  expect(GH_TIMEOUT_MS).toBeLessThanOrEqual(10_000)
})

test('a gh call that cannot run or outlasts its time is an unknown finding, and the other branches are still read', async () => {
  const { $ } = engine(argv => originIs('https://github.com/acme/widget')(argv) ?? (argv[2]?.includes('/branches/main/') ? { failed: 'timed out' } : httpError(404, 'Branch not protected')))
  const found = await checkBases($, [{ cwd: '/p/w', label: 'w', branches: ['main', 'dev'] }])
  expect(found.map(f => `${f.branch} ${f.status}`)).toEqual(['main unknown', 'dev unprotected'])
})

test('an origin that cannot be read or is not GitHub is unknown, named by the spoke path, and gh is never called', async () => {
  const { $, calls } = engine((argv, cwd) => (argv[0] === 'git' ? (cwd === '/p/a' ? ok('https://codeberg.org/acme/widget.git') : { exitCode: 2, stdout: '', stderr: 'fatal: no such remote' }) : ok(protectedBody())))
  const found = await checkBases($, [
    { cwd: '/p/a', label: 'fronts/a', branches: ['main'] },
    { cwd: '/p/b', label: 'fronts/b', branches: ['main'] },
  ])
  expect(found.map(f => [f.repo, f.status, f.missing[0]])).toEqual([
    ['fronts/a', 'unknown', 'protection unknown: origin is not a GitHub repository'],
    ['fronts/b', 'unknown', 'protection unknown: no origin remote'],
  ])
  expect(calls.filter(c => c.argv[0] === 'gh')).toEqual([])
})

test('two spokes on one repository read it once, and a spoke with no protected base makes no call', async () => {
  const { $, calls } = engine(argv => originIs('git@github.com:acme/widget.git')(argv) ?? ok(protectedBody()))
  const found = await checkBases($, [
    { cwd: '/p/a', label: 'a', branches: ['main'] },
    { cwd: '/p/b', label: 'b', branches: ['main'] },
    { cwd: '/p/c', label: 'c', branches: [] },
  ])
  expect(found).toHaveLength(1)
  expect(calls.filter(c => c.argv[0] === 'gh')).toHaveLength(1)
  expect(calls.filter(c => c.cwd === '/p/c')).toEqual([])
})

test('a branch name that would change the API path is never sent', async () => {
  const { $, calls } = engine(argv => originIs('git@github.com:acme/widget.git')(argv) ?? ok(protectedBody()))
  const found = await checkBases($, [{ cwd: '/p/a', label: 'a', branches: ['a/../../x', 'main'] }])
  expect(found.map(f => f.status)).toEqual(['unknown', 'protected'])
  expect(calls.filter(c => c.argv[0] === 'gh').map(c => c.argv[2])).toEqual(['repos/acme/widget/branches/main/protection'])
})

test('one risk line per finding that is not protected; the staff reply carries the same lines', () => {
  const findings: Finding[] = [
    { repo: 'acme/widget', branch: 'main', status: 'protected', missing: [] },
    { repo: 'acme/widget', branch: 'release/prod', status: 'weak', missing: ['force pushes allowed', 'administrators not enforced'] },
    { repo: 'acme/gadget', branch: 'main', status: 'unprotected', missing: ['no branch protection'] },
    { repo: 'acme/gizmo', branch: 'main', status: 'unknown', missing: ['protection unknown: timed out'] },
  ]
  const lines = riskLines(findings)
  expect(lines).toEqual([
    'Known risk: acme/widget branch release/prod: force pushes allowed; administrators not enforced.',
    'Known risk: acme/gadget branch main: no branch protection.',
    'Known risk: acme/gizmo branch main: protection unknown: timed out.',
  ])
  expect(riskReply(lines)).toBe(`\n${lines.join('\n')}`)
  expect(riskReply([])).toBe('')
})

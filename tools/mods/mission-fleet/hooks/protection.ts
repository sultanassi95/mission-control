import type { EngineInterface } from 'claude-code'

/**
 * Whether the server protects the base branches a Controller is staffed beside. The fleet guard reads
 * shell text and can be walked past; GitHub's own branch protection cannot. This module asks GitHub
 * (`GET repos/{owner}/{repo}/branches/{branch}/protection`, through the gh CLI) and judges the answer.
 * It only warns: staffing never waits on, and never refuses because of, what it finds.
 */

/** What one repository's branch reads as. `unknown` is never `protected`: a failed or unreadable call proves nothing. */
export type Finding = {
  /** owner/repo when the origin remote was read, else the spoke's own path. */
  repo: string
  branch: string
  status: 'protected' | 'unprotected' | 'weak' | 'unknown'
  /** What is missing, one phrase each; empty only for `protected`. */
  missing: string[]
}

/** What the gh call came back with, or why it never did (it could not start, or outlasted its time). */
export type Reply = { exitCode: number; stdout: string; stderr: string } | { failed: string }

/** The gh call may take this long before it reads as unknown, so a network that is down never holds staffing. */
export const GH_TIMEOUT_MS = 10_000
/** The git call that reads the origin remote is local; it gets less. */
export const GIT_TIMEOUT_MS = 5_000

const FORCE = 'force pushes allowed'
const DELETE = 'deletions allowed'
const ADMINS = 'administrators not enforced'
const NONE = 'no branch protection'

const unknown = (repo: string, branch: string, why: string): Finding =>
  ({ repo, branch, status: 'unknown', missing: [`protection unknown: ${why}`] })

/** One line of text for a reason that came from outside: no control characters, a bounded length. */
function plain(text: string): string {
  // eslint-disable-next-line no-control-regex
  const one = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return one.length > 100 ? `${one.slice(0, 100)}...` : one
}

/** The message of a failed gh api call: the body's `message`, else gh's own `gh: <message> (HTTP nnn)` line. */
function failureMessage(stdout: string, stderr: string): string {
  try {
    const body: unknown = JSON.parse(stdout)
    const message = body && typeof body === 'object' ? (body as { message?: unknown }).message : undefined
    if (typeof message === 'string' && message.trim()) return message.trim()
  } catch {
    // not JSON: gh's line below
  }
  const line = stderr.split('\n').map(l => l.trim()).find(l => l !== '') ?? ''
  return line.replace(/^gh:\s*/, '').replace(/\s*\(HTTP \d+\)\s*$/, '')
}

/** GitHub's answer when the plan does not offer protection on this repository (a private repository on Free). */
const NO_PLAN = /upgrade to github (pro|team)|make this repository public|(not available|unavailable).{0,40}\bplan\b/i

/**
 * The judge. A pure function over one reply: protected only when GitHub answered 200 with the three
 * fields it is judged on all present, force pushes and deletions off and administrators enforced. A
 * missing protection (404 "Branch not protected", or the plan not offering it) is `unprotected`. Anything
 * else, a failed or timed-out call, another HTTP error, a body it cannot read, is `unknown`.
 */
export function judgeProtection(repo: string, branch: string, reply: Reply): Finding {
  if ('failed' in reply) return unknown(repo, branch, plain(reply.failed) || 'the call failed')
  if (reply.exitCode !== 0) {
    const message = failureMessage(reply.stdout, reply.stderr)
    if (/\bbranch not protected\b/i.test(message)) return { repo, branch, status: 'unprotected', missing: [NONE] }
    if (NO_PLAN.test(message)) return { repo, branch, status: 'unprotected', missing: [`${NONE} (the plan does not offer it)`] }
    return unknown(repo, branch, plain(message) || `gh exited ${reply.exitCode}`)
  }
  let body: unknown
  try {
    body = JSON.parse(reply.stdout)
  } catch {
    return unknown(repo, branch, 'the response was not JSON')
  }
  const field = (name: string): boolean | undefined => {
    const v = body && typeof body === 'object' ? (body as Record<string, unknown>)[name] : undefined
    const enabled = v && typeof v === 'object' ? (v as { enabled?: unknown }).enabled : undefined
    return typeof enabled === 'boolean' ? enabled : undefined
  }
  const force = field('allow_force_pushes')
  const deletions = field('allow_deletions')
  const admins = field('enforce_admins')
  const absent = [['allow_force_pushes', force], ['allow_deletions', deletions], ['enforce_admins', admins]].filter(([, v]) => v === undefined).map(([n]) => n)
  if (absent.length > 0) return unknown(repo, branch, `the response lacks ${absent.join(', ')}`)
  const missing = [...(force ? [FORCE] : []), ...(deletions ? [DELETE] : []), ...(admins ? [] : [ADMINS])]
  return missing.length === 0 ? { repo, branch, status: 'protected', missing } : { repo, branch, status: 'weak', missing }
}

/**
 * owner/repo from an origin URL. A URL with a scheme must name github.com; an scp-style `user@host:owner/repo`
 * must name a host with "github" in it (a plain host or an ssh alias such as personal-github). Anything else is not read as GitHub.
 */
export function githubRepoOf(url: string): string | undefined {
  const u = url.trim()
  const web = /^(?:https?|ssh|git):\/\/(?:[^@/\s]+@)?(?:www\.)?github\.com(?::\d+)?\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/i.exec(u)
  const scp = /^[A-Za-z0-9._-]+@([A-Za-z0-9._-]*github[A-Za-z0-9._-]*):([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/i.exec(u)
  const owner = web ? web[1] : scp?.[2]
  const name = web ? web[2] : scp?.[3]
  if (!owner || !name || /^\.+$/.test(owner) || /^\.+$/.test(name)) return undefined
  return `${owner}/${name}`
}

/** A branch name safe to put in the API path: the characters protectedFromSpoke lets through, and no `..` segment. */
const checkable = (branch: string): boolean => /^[A-Za-z0-9._/-]+$/.test(branch) && !branch.startsWith('/') && !branch.split('/').includes('..')

type Seam = Pick<EngineInterface, 'process'>
type Dir = { /** The repo's directory, where its origin remote is read. */ cwd: string; /** How a finding names it when its origin cannot be read. */ label: string; branches: string[] }

/** The call's reply as the judge reads it; a call that cannot run or outlasts its time is `failed`. */
async function run($: Seam, argv: string[], cwd: string, timeoutMs: number, env?: Record<string, string>): Promise<Reply> {
  try {
    const r = await $.process.run(argv, { cwd, timeoutMs, ...(env ? { env } : {}) })
    return { exitCode: r.exitCode, stdout: r.stdout, stderr: r.stderr }
  } catch (err) {
    return { failed: String(err instanceof Error ? err.message : err) }
  }
}

async function repoOf($: Seam, dir: Dir): Promise<{ repo: string } | { why: string }> {
  const r = await run($, ['git', 'remote', 'get-url', 'origin'], dir.cwd, GIT_TIMEOUT_MS)
  if ('failed' in r) return { why: `origin not read: ${plain(r.failed)}` }
  if (r.exitCode !== 0) return { why: 'no origin remote' }
  const repo = githubRepoOf(r.stdout)
  return repo ? { repo } : { why: 'origin is not a GitHub repository' }
}

/**
 * One finding per repo and protected branch. The branches are each spoke's own; a repo two spokes share is read once.
 * Never throws and never refuses: every failure, down to a remote that cannot be read, is an `unknown` finding.
 */
export async function checkBases($: Seam, dirs: Dir[]): Promise<Finding[]> {
  const origins = await Promise.all(dirs.map(d => (d.branches.length ? repoOf($, d) : Promise.resolve(undefined))))
  const seen = new Set<string>()
  const jobs: Promise<Finding>[] = []
  dirs.forEach((dir, i) => {
    const origin = origins[i]
    if (!origin) return
    for (const branch of dir.branches) {
      const repo = 'repo' in origin ? origin.repo : dir.label
      const key = `${repo}#${branch}`
      if (seen.has(key)) continue
      seen.add(key)
      if (!('repo' in origin)) jobs.push(Promise.resolve(unknown(repo, branch, origin.why)))
      else if (!checkable(branch)) jobs.push(Promise.resolve(unknown(repo, branch, 'the branch name cannot be put in an API path')))
      else {
        const argv = ['gh', 'api', `repos/${origin.repo}/branches/${branch}/protection`]
        jobs.push(run($, argv, dir.cwd, GH_TIMEOUT_MS, { GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' }).then(reply => judgeProtection(repo, branch, reply)))
      }
    }
  })
  return Promise.all(jobs)
}

/** One known-risk line per finding that is not fully protected; a protected base adds none. */
export function riskLines(findings: Finding[]): string[] {
  return findings.filter(f => f.status !== 'protected').map(f => `Known risk: ${f.repo} branch ${f.branch}: ${f.missing.join('; ')}.`)
}

/** What the staff reply to Flight adds: the same lines the staffing order carries, or nothing. */
export function riskReply(lines: string[]): string {
  return lines.length ? `\n${lines.join('\n')}` : ''
}

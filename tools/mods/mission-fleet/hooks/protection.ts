/**
 * Whether the server protects the base branches a Controller is staffed beside. The fleet guard reads
 * shell text and can be walked past; GitHub's own branch protection cannot. This module judges what
 * GitHub answers to `GET repos/{owner}/{repo}/branches/{branch}/protection` (asked through the gh CLI).
 * It only warns: staffing never waits on, and never refuses because of, what it finds.
 *
 * It holds no engine handle. The process calls are made by register.ts (`runsOn`), which hands this module
 * a `Run`; everything here is a pure function of the calls' answers, so the engine's loader never has to
 * follow `$` across this import and the whole module runs under bun.
 */

/** What one repository's branch reads as. `unknown` is never `protected`: a failed or unreadable call proves nothing. */
export type Finding = {
  /** owner/repo when the origin remote was read, else the spoke's own path. */
  repo: string
  branch: string
  status: 'protected' | 'unprotected' | 'weak' | 'unknown'
  /** What is missing, one fixed phrase each; empty only for `protected`. Nothing a remote service wrote is ever in it. */
  missing: string[]
  /** What the remote or the process actually said, one bounded line, for the audit log only. Never in a prompt or a reply. */
  raw?: string
}

/** What a call came back with, or why it never did (it could not start, or outlasted its time). */
export type Reply = { exitCode: number; stdout: string; stderr: string } | { failed: string }

/** One process call: an argument vector, no shell, with how long it may run and the variables it adds. */
export type Call = { argv: readonly string[]; timeoutMs: number; env?: Record<string, string> }

/** How a call is made on the host, in the directory given. register.ts supplies it, from `$.process.run`. */
export type Run = (call: Call, cwd: string) => Promise<Reply>

// Time bounds. Per repository the calls run one after another (origin, then for an ssh alias its resolve, then the
// protection read), so a down network holds staffing at most 3 + 3 + 8 = 14 s; repositories and branches run side by
// side. git and `ssh -G` only read local files, so they seldom use theirs; the gh call is the one that waits on a network.
export const GIT_TIMEOUT_MS = 3_000
export const SSH_TIMEOUT_MS = 3_000
export const GH_TIMEOUT_MS = 8_000

/** gh must never prompt, check for updates, or print debug text into the answer. */
export const GH_ENV: Record<string, string> = { GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', GH_DEBUG: '' }

export const originCall = (): Call => ({ argv: ['git', 'remote', 'get-url', 'origin'], timeoutMs: GIT_TIMEOUT_MS })
/** Resolves an ssh host alias to the host it names; only an alias of letters, digits, _ and - (never starting with -) is sent. */
export const sshCall = (alias: string): Call => ({ argv: ['ssh', '-G', alias], timeoutMs: SSH_TIMEOUT_MS })
export const protectionCall = (repo: string, branch: string): Call =>
  ({ argv: ['gh', 'api', `repos/${repo}/branches/${branch}/protection`], timeoutMs: GH_TIMEOUT_MS, env: GH_ENV })

// The only reasons an unknown finding states. A reason a remote service or a process wrote is never worded into a finding.
const WHY = {
  read: 'the protection read failed',
  gh: 'gh is not available',
  origin: 'origin is not on github.com',
  noOrigin: 'no origin remote',
  originRead: 'origin not read',
  unreadable: 'the response was not readable',
}
const FORCE = 'force pushes allowed'
const DELETE = 'deletions allowed'
const ADMINS = 'administrators not enforced'
const DIRECT = 'direct pushes allowed (no pull request required)'
const NONE = 'no classic branch protection (rulesets not read)'
const NONE_PLAN = 'no classic branch protection (the plan does not offer it; rulesets not read)'

/** The one line staffing carries when the whole check could not run, so a failure of it never reaches the spawn. */
export const CHECK_FAILED_LINE = 'Known risk: base protection not read: the check failed.'

const unknown = (repo: string, branch: string, why: string, raw?: string): Finding =>
  ({ repo, branch, status: 'unknown', missing: [`protection unknown: ${why}`], ...(raw ? { raw } : {}) })

/** One line of text for the audit log: no control characters, a bounded length. */
export function plain(text: string): string {
  // eslint-disable-next-line no-control-regex
  const one = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return one.length > 160 ? `${one.slice(0, 160)}...` : one
}

/** A process answer as a Reply: a result that is not `{ exitCode, stdout, stderr }` of a number and two strings reads as failed. */
export function replyOf(result: unknown): Reply {
  const r = result as { exitCode?: unknown; stdout?: unknown; stderr?: unknown } | null | undefined
  if (r && typeof r === 'object' && typeof r.exitCode === 'number' && typeof r.stdout === 'string' && typeof r.stderr === 'string') {
    return { exitCode: r.exitCode, stdout: r.stdout, stderr: r.stderr }
  }
  return { failed: 'the process result was malformed' }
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

/** The HTTP status of a failed gh api call, as digits: the body's `status`, else gh's `(HTTP nnn)`. */
function httpStatus(stdout: string, stderr: string): string | undefined {
  try {
    const body: unknown = JSON.parse(stdout)
    const status = body && typeof body === 'object' ? (body as { status?: unknown }).status : undefined
    if ((typeof status === 'string' || typeof status === 'number') && /^\d{3}$/.test(String(status))) return String(status)
  } catch {
    // not JSON: gh's line below
  }
  return /\(HTTP (\d{3})\)/.exec(stderr)?.[1]
}

/** GitHub's answer when the plan does not offer protection on this repository (a private repository on Free). */
const NO_PLAN = /upgrade to github (pro|team)|make this repository public/i
/** What a gh account without admin rights on the repository is answered. */
const NOT_ADMIN = /^not found$|must have admin rights/i

/**
 * The judge. A pure function over one reply: protected only when GitHub answered 200 with the fields it is
 * judged on all present, force pushes and deletions off, administrators enforced, and a direct push closed
 * (pull requests required, pushes restricted, or the branch locked). A missing protection (404 "Branch not
 * protected", or the plan not offering it) is `unprotected`. Anything else, a failed or timed-out call, another
 * HTTP error, a body it cannot read, is `unknown`, in a fixed phrase.
 */
export function judgeProtection(repo: string, branch: string, reply: Reply): Finding {
  if ('failed' in reply) return unknown(repo, branch, /ENOENT|not found|no such file/i.test(reply.failed) ? WHY.gh : WHY.read, plain(reply.failed))
  if (reply.exitCode !== 0) {
    const message = failureMessage(reply.stdout, reply.stderr)
    const raw = plain(`exit ${reply.exitCode}: ${message}`)
    if (/\bbranch not protected\b/i.test(message)) return { repo, branch, status: 'unprotected', missing: [NONE], raw }
    if (NO_PLAN.test(message)) return { repo, branch, status: 'unprotected', missing: [NONE_PLAN], raw }
    if (NOT_ADMIN.test(message)) return { repo, branch, status: 'unknown', missing: [`protection unreadable: the gh account cannot administer ${repo}`], raw }
    const status = httpStatus(reply.stdout, reply.stderr)
    return unknown(repo, branch, status ? `HTTP ${status}` : WHY.read, raw)
  }
  let body: unknown
  try {
    body = JSON.parse(reply.stdout)
  } catch {
    return unknown(repo, branch, WHY.unreadable, 'the response was not JSON')
  }
  const top = (name: string): Record<string, unknown> | undefined => {
    const v = body && typeof body === 'object' ? (body as Record<string, unknown>)[name] : undefined
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : undefined
  }
  const enabled = (name: string): boolean | undefined => {
    const e = top(name)?.enabled
    return typeof e === 'boolean' ? e : undefined
  }
  const force = enabled('allow_force_pushes')
  const deletions = enabled('allow_deletions')
  const admins = enabled('enforce_admins')
  const absent = [['allow_force_pushes', force], ['allow_deletions', deletions], ['enforce_admins', admins]].filter(([, v]) => v === undefined).map(([n]) => n)
  if (absent.length > 0) return unknown(repo, branch, WHY.unreadable, `the response lacks ${absent.join(', ')}`)
  const pushClosed = top('required_pull_request_reviews') !== undefined || top('restrictions') !== undefined || enabled('lock_branch') === true
  const missing = [...(force ? [FORCE] : []), ...(deletions ? [DELETE] : []), ...(admins ? [] : [ADMINS]), ...(pushClosed ? [] : [DIRECT])]
  return missing.length === 0 ? { repo, branch, status: 'protected', missing } : { repo, branch, status: 'weak', missing }
}

/** An origin remote read apart: its host (exact, lower case), owner/repo, and whether it is reached over ssh (where the host may be an alias). */
export type Origin = { host: string; repo: string; viaSsh: boolean }

/** The host and owner/repo of an origin URL: https://, ssh://, git:// or scp-style `[user@]host:owner/repo`. Anything else is undefined. */
export function parseOrigin(url: string): Origin | undefined {
  const u = url.trim()
  const web = /^(https?|ssh|git):\/\/(?:[^@/\s]+@)?([A-Za-z0-9.-]+)(?::\d+)?\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/i.exec(u)
  const scp = /^(?:[A-Za-z0-9._-]+@)?([A-Za-z0-9.-]+):([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(u)
  const host = web ? web[2] : scp?.[1]
  const owner = web ? web[3] : scp?.[2]
  const name = web ? web[4] : scp?.[3]
  if (!host || !owner || !name || /^\.+$/.test(owner) || /^\.+$/.test(name)) return undefined
  return { host: host.toLowerCase(), repo: `${owner}/${name}`, viaSsh: web ? web[1]?.toLowerCase() === 'ssh' : true }
}

/** The host name an ssh host alias is configured to reach, from `ssh -G <alias>` output (its `hostname` line). */
export function hostnameOf(sshG: string): string | undefined {
  const line = sshG.split('\n').map(l => l.trim()).find(l => /^hostname\s+\S+$/i.test(l))
  return line?.split(/\s+/)[1]?.toLowerCase()
}

/** An ssh host with no dot is an alias of the ssh config, and only `ssh -G` can say which host it reaches. */
export const isAlias = (o: Origin): boolean => o.viaSsh && /^[A-Za-z0-9_][A-Za-z0-9_-]*$/.test(o.host)

/**
 * A branch name safe to put in the API path: the characters guards.ts's protectedFromSpoke lets through, with no empty,
 * `.` or `..` segment (so no leading or trailing slash). A slash inside a name is fine: GitHub routes it unencoded.
 */
export const checkable = (branch: string): boolean => /^[A-Za-z0-9._/-]+$/.test(branch) && branch.split('/').every(s => s !== '' && s !== '.' && s !== '..')

type Dir = { /** The repo's directory, where its origin remote is read. */ cwd: string; /** How a finding names it when its origin cannot be read. */ label: string; branches: string[] }

/** The owner/repo of a directory's origin, only when that origin is github.com; otherwise why not, in a fixed phrase. */
async function repoOf(run: Run, dir: Dir): Promise<{ repo: string } | { why: string; raw?: string }> {
  const r = await run(originCall(), dir.cwd)
  if ('failed' in r) return { why: WHY.originRead, raw: plain(r.failed) }
  if (r.exitCode !== 0) return { why: WHY.noOrigin }
  const origin = parseOrigin(r.stdout)
  if (!origin) return { why: WHY.origin, raw: 'origin could not be parsed' }
  if (origin.host === 'github.com') return { repo: origin.repo }
  if (!isAlias(origin)) return { why: WHY.origin, raw: `host ${origin.host}` }
  const s = await run(sshCall(origin.host), dir.cwd)
  const reached = 'failed' in s || s.exitCode !== 0 ? undefined : hostnameOf(s.stdout)
  return reached === 'github.com' ? { repo: origin.repo } : { why: WHY.origin, raw: `alias ${origin.host} reaches ${reached ?? 'nothing read'}` }
}

/**
 * One finding per repo and protected branch. The branches are each spoke's own; a repo two spokes share is read once.
 * Never throws and never refuses: a call that fails or answers in no shape, down to a remote that cannot be read, is an
 * `unknown` finding. An origin that is not github.com makes no protection read.
 */
export async function checkBases(run: Run, dirs: Dir[]): Promise<Finding[]> {
  const origins = await Promise.all(dirs.map(d => (d.branches.length ? repoOf(run, d).catch(() => ({ why: WHY.originRead })) : Promise.resolve(undefined))))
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
      if (!('repo' in origin)) jobs.push(Promise.resolve(unknown(repo, branch, origin.why, 'raw' in origin ? origin.raw : undefined)))
      else if (!checkable(branch)) jobs.push(Promise.resolve(unknown(repo, branch, WHY.read, 'the branch name cannot be put in an API path')))
      else jobs.push(run(protectionCall(origin.repo, branch), dir.cwd).then(reply => judgeProtection(repo, branch, reply)).catch(() => unknown(repo, branch, WHY.read)))
    }
  })
  return Promise.all(jobs)
}

/** One known-risk line per finding that is not protected; a protected base adds none. */
export function riskLines(findings: Finding[]): string[] {
  return findings.filter(f => f.status !== 'protected').map(f => `Known risk: ${f.repo} branch ${f.branch}: ${f.missing.join('; ')}.`)
}

/** What the staff reply to Flight adds: the same lines the staffing order carries, or nothing. */
export function riskReply(lines: string[]): string {
  return lines.length ? `\n${lines.join('\n')}` : ''
}

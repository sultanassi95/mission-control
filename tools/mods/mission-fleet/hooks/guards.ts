/*
 * The fleet guard. Threat model: a Controller or one of its back-room agents
 * that is mistaken, or steered by text it read, must not write to a remote
 * base or deploy branch, merge, stash, or rewrite a Flight-owned file.
 *
 * git and gh are allowed by allowlist only, as plain commands the tokenizer
 * can read in full; anything it cannot read is refused. Flight-file
 * protection is best effort. This is not a sandbox: a script file written and
 * then executed is outside what a text guard can see, which is why base
 * branches also need server-side branch protection.
 *
 * It also keeps fleet agents away from the app's home (~/.mission-control:
 * the app token and the session registry, names fixed in tools/app/server.mjs)
 * and from the app's ports. A path spelled so the tokenizer cannot see it (a
 * glob, a value assembled by a pipeline or an interpreter, a copy of the home
 * folder read later) is outside it; only an OS-level boundary closes that.
 */

import { holdsSeat, isStaffing } from './seats'
import { workflowCheck } from './workflow'

/** Branches no Controller pushes to, whatever its spoke says. */
export const ALWAYS_PROTECTED = ['main', 'master', 'dev', 'develop', 'test', 'staging', 'stage', 'production', 'prod', 'release']

/** Portfolio files only Flight writes (plus everything under _command/fleet/: the audit log and the app's state). */
export const FLIGHT_ONLY_FILES = ['_command/trackers/fronts.md', '_command/daily/today.md']
// The app's home (~/.mission-control): its token drives Flight through the app, and its registry
// names every session's server. Matched in any case (the disk is case-insensitive), after any
// non-name character (a brace, a ; or <), and by the token's own file name; checked on the raw
// text and again on the shell's resolved words, so quoting inside the name does not hide it. The
// leading dot keeps the workspace folder named mission-control readable. The cost, accepted: a
// Controller on the mission-control front cannot edit the few lines that name this path.
const APP_HOME = /(?<![A-Za-z0-9_-])\.mission-control(\/|\b|$)|(?<![A-Za-z0-9_-])app-token\b/i
const FLIGHT_REFUSAL = `${FLIGHT_ONLY_FILES.map(f => f.slice(f.lastIndexOf('/') + 1)).join(' and ')} are Flight's to write.`
const APP_HOME_REFUSAL = 'The app\'s token and session registry (~/.mission-control) are the founder\'s: fleet agents do not read them.'

const TRANSCRIPT_REFUSAL = 'The fleet folder and Claude session transcripts are Flight\'s: fleet agents do not read them.'

/** The token ledger searches every Claude profile's session logs by session id, so a fleet agent running it reads transcripts it may not. */
const TOKEN_LEDGER = /token-ledger\.mjs\b/
const TOKEN_LEDGER_NAME = 'token-ledger.mjs'
const TOKEN_LEDGER_REFUSAL = 'tools/token-ledger.mjs reads Claude session logs across every profile, which are Flight\'s: fleet agents do not run it. Put the figure you need under "for you to do:".'

export type Role = 'controller' | 'back room'

const GIT_READS = ['status', 'log', 'diff', 'show', 'rev-parse', 'ls-files', 'ls-remote', 'blame', 'describe', 'shortlog', 'grep', 'cat-file', 'show-ref', 'for-each-ref', 'merge-base', 'rev-list', 'name-rev', 'reflog', 'help', 'version']
const GIT_LOCAL_WRITES = ['add', 'commit', 'fetch', 'branch', 'tag', 'notes', 'mv', 'rm', 'apply', 'am', 'format-patch', 'worktree']
const GIT_ALLOWED: Record<Role, Set<string>> = {
  controller: new Set([...GIT_READS, ...GIT_LOCAL_WRITES, 'switch', 'checkout', 'restore', 'reset', 'merge', 'rebase', 'cherry-pick', 'revert', 'pull', 'remote', 'config', 'push', 'clone']),
  'back room': new Set([...GIT_READS, 'add', 'commit']),
}

/**
 * Where a Controller may clone into: one level under the folder of any front it was staffed with,
 * `<fronts folder>/<front>/<repo>`, where the fronts folder holds its own front's folder (`home`).
 */
export type CloneScope = { home: string; fronts: string[] }

// Clone options by exact spelling. git also takes any unique prefix of a long option (--temp is
// --template), so a spelling off this list is refused, whatever git would expand it to. A value is
// the next word, checked by its pattern; no allowed spelling is a prefix of another clone option.
const CLONE_FLAGS = new Set(['--single-branch', '--no-single-branch', '--filter=blob:none', '-q', '--quiet', '--no-tags'])
const BRANCH_NAME = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/
const CLONE_VALUED: Record<string, RegExp> = {
  '--depth': /^[1-9][0-9]{0,5}$/,
  '--branch': BRANCH_NAME,
  '-b': BRANCH_NAME,
  '--origin': /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/,
}
const CLONE_OPTIONS = '--depth N, --branch NAME or -b NAME, --single-branch, --no-single-branch, --filter=blob:none, --origin NAME, -q or --quiet, --no-tags'
// A source git reads over the network, in a form this guard reads whole: a URL with a scheme, a host
// and a path, or USER@HOST:PATH. Host and user start with a letter or digit (ssh takes a leading dash
// as an option), and every path part is plain, so the folder git names for it is plain too.
const HOST = '[A-Za-z0-9](?:[A-Za-z0-9._-]{0,251}[A-Za-z0-9])?'
const USER = '[A-Za-z0-9_][A-Za-z0-9._-]{0,63}'
const PATH = '[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)*'
const SCHEME_URL = new RegExp(`^(?:https?|ssh|git\\+ssh|ssh\\+git|git)://(?:${USER}@)?(${HOST})(?::[0-9]{1,5})?/(${PATH})/?$`)
const SCP_URL = new RegExp(`^${USER}@(${HOST}):/?(${PATH})/?$`)
const SOURCE_FORMS = 'https://HOST/PATH, http://, ssh://[USER@]HOST[:PORT]/PATH, git+ssh://, git:// or USER@HOST:PATH'
// A name of dots alone is no folder of its own (`.`, `..`), and `.git`, in any case and with or
// without trailing dots (which some disks drop), would turn a front's folder into a repository.
const NO_NAME = /^(\.+|\.git\.*)$/i
// The resolver reads a host written as a number loosely (127.1, 2130706433, 0x7f.0.0.1 and 0177.0.0.1
// are all 127.0.0.1), so a numeric host passes only spelled a.b.c.d, and never in 127/8 or 0/8.
const OCTET = '(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])'
const QUAD = new RegExp(`^${OCTET}(?:\\.${OCTET}){3}$`)
// One number part of a host as a URL parser or inet_aton reads it: decimal, or hex led by 0x.
const NUMBER_PART = '(?:0x[0-9a-f]*|[0-9]+)'
const NUMBER_LABEL = new RegExp(`^${NUMBER_PART}$`)

/** The fronts folder: the parent of the console's own front folder. */
function frontsFolder(clone: CloneScope): string {
  return foldPath(`${clone.home}/..`)
}

/** True when dir is the folder of a front the clone scope names, exactly `<fronts folder>/<front>`. */
function isFrontFolder(dir: string, clone: CloneScope | undefined): boolean {
  if (!clone) return false
  const root = frontsFolder(clone)
  return dir.startsWith(`${root}/`) && clone.fronts.includes(dir.slice(root.length + 1))
}

/**
 * True when dir is in a worktree beside the console's repo, `<front folder>/<repo>-<slug>[/...]`, where
 * the delivery flows place one (framework/task-board.md), and that folder is one of the repo's
 * registered worktrees (`worktrees`, which the fleet reads from each folder's .git file): a separate
 * repository named the same way is not. Only for a console whose directory is a repo one level under
 * its own front's folder: beside a front's folder lies another front.
 */
function isSiblingWorktree(dir: string, scope: string, clone: CloneScope | undefined, worktrees: readonly string[] = []): boolean {
  if (!clone || foldPath(`${scope}/..`) !== foldPath(clone.home)) return false
  const rest = dir.startsWith(`${scope}-`) ? dir.slice(scope.length + 1) : ''
  const name = rest.split('/')[0] ?? ''
  if (!/^[A-Za-z0-9._-]+(\/|$)/.test(rest) || NO_NAME.test(name)) return false
  return worktrees.some(w => foldPath(w) === `${scope}-${name}`)
}

/**
 * True when a folder's `.git` file (its text) makes it a worktree of the repo at `repo`: a single
 * `gitdir:` line naming a folder under `<repo>/.git/worktrees/`, absolute, or relative to `folder` (the
 * folder the file is in), as git writes it with worktree.useRelativePaths. A `.git` folder (a
 * repository of its own) has no such text.
 */
export function registersWorktree(gitFile: string, repo: string, folder?: string): boolean {
  const m = /^gitdir: ([^\n]+?)\s*$/.exec(gitFile.trim())
  const line = m?.[1] ?? ''
  if (!m || dotsAfterName(line)) return false
  if (!line.startsWith('/') && !folder?.startsWith('/')) return false
  const dir = foldPath(line.startsWith('/') ? line : `${folder}/${line}`)
  const under = `${foldPath(repo)}/.git/worktrees/`
  return dir.startsWith(under) && /^[^/]+$/.test(dir.slice(under.length))
}

/**
 * The folder git names for a clone of `source` when no destination is given, as git's
 * guess_dir_name (builtin/clone.c) derives it: skip the scheme and any user, strip trailing
 * slashes and a `/.git`, strip a port when there is no path, take the last part after `/` or
 * `:`, and strip one `.git`.
 */
function cloneFolder(source: string): string {
  const scheme = source.indexOf('://')
  let start = scheme < 0 ? 0 : scheme + 3
  const slash = source.indexOf('/', start)
  const at = source.lastIndexOf('@', slash < 0 ? source.length : slash)
  if (at >= start) start = at + 1
  let s = source.slice(start).replace(/\/+$/, '')
  if (s.length > 5 && s.endsWith('/.git')) s = s.slice(0, -5).replace(/\/+$/, '')
  if (!s.includes('/') && s.includes(':')) s = s.replace(/:[0-9]*$/, '')
  const last = s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf(':')) + 1)
  return last.endsWith('.git') ? last.slice(0, -4) : last
}

/** Why git would not fetch `source` as a repository over the network, or undefined when it would. */
function sourceRefusal(source: string): string | undefined {
  if (/^[A-Za-z][A-Za-z0-9+.-]*::/.test(source)) return `${source} names a remote helper (HELPER::), which runs a program rather than fetch a repository`
  if (/^file:\/\//i.test(source)) return `${source} is a file:// source, which reads this Mac's folders, other fronts' repositories included`
  if (/(:\/\/|@)-/.test(source)) return `${source}: a host or user starting with - would reach ssh as an option`
  // git reads a source with no `://` as a local path unless a `:` comes before any `/` (USER@HOST:PATH).
  const colon = source.indexOf(':')
  if (!source.includes('://') && (colon < 0 || source.slice(0, colon).includes('/'))) return `${source} is a local path, which reads this Mac's folders, other fronts' repositories included`
  const [, host, path] = SCHEME_URL.exec(source) ?? SCP_URL.exec(source) ?? []
  if (host === undefined || path === undefined) return `${source} is not a repository URL this guard can read: use ${SOURCE_FORMS}`
  const onMac = hostRefusal(source, host)
  if (onMac) return onMac
  const folder = cloneFolder(source)
  if (path.split('/').some(part => NO_NAME.test(part)) || !/^[A-Za-z0-9._-]+$/.test(folder) || NO_NAME.test(folder)) {
    return `${source} leaves git no folder of its own: a path part is dots alone or .git`
  }
  if (folder.startsWith('.')) return `${source} would make the folder ${folder}, and a folder starting with . is one tools read as settings (a .claude folder's hooks run commands)`
  return undefined
}

/** Why a clone source's host is this Mac, or may spell it, or undefined for a host on the network. */
function hostRefusal(source: string, host: string): string | undefined {
  const h = host.toLowerCase()
  // As URL parsers read a host: when its last label is a number (decimal, or hex led by 0x), it is an address.
  const numeric = NUMBER_LABEL.test(h.slice(h.lastIndexOf('.') + 1))
  if (numeric && !QUAD.test(h)) return `${source} writes its host as a number other than a.b.c.d, a spelling that can name this Mac (127.1 is 127.0.0.1)`
  if (readsAsThisMac(h)) {
    return `${source} names this Mac (localhost, 127.x.x.x or 0.x.x.x): a clone from it reads this Mac's own folders and services`
  }
  return undefined
}

const NUMERIC_HOST = new RegExp(`^(?:${NUMBER_PART}\\.){0,3}${NUMBER_PART}$`)

/** What a host that is this Mac is: 127/8 and the names for it, 0.0.0.0 and ::, or the rest of 0/8 (which no service answers on, but a clone refuses). */
type MacKind = 'loopback' | 'unspecified' | 'zero-net'

/** The values one part of a numeric host can take: hex after 0x, octal after a leading 0 (and decimal too, which getaddrinfo reads), else decimal. */
function partValues(part: string): number[] {
  if (part.startsWith('0x')) return [part.length === 2 ? 0 : parseInt(part.slice(2), 16)]
  const values = [parseInt(part, 10)]
  if (part.length > 1 && part.startsWith('0') && /^[0-7]+$/.test(part)) values.push(parseInt(part, 8))
  return values
}

/**
 * What a numeric host is, read as inet_aton does (1 to 4 parts, the last filling the rest) under every
 * reading of a leading-zero part. One number alone past 2^32 is no address the guard models: the resolver
 * wraps it (0x17f000001 is 127.0.0.1), so it reads as this Mac.
 */
function numericMacKind(h: string): MacKind | undefined {
  if (!NUMERIC_HOST.test(h)) return undefined
  const parts = h.split('.')
  if (parts.length === 1 && partValues(parts[0] as string).some(v => !(v < 2 ** 32))) return 'loopback'
  let readings: number[] = [0]
  parts.forEach((part, i) => {
    const last = i === parts.length - 1
    const room = last ? 256 ** (4 - i) : 256
    const weight = last ? 1 : 256 ** (3 - i)
    readings = readings.flatMap(sum => partValues(part).filter(v => v < room).map(v => sum + v * weight))
  })
  const kinds = readings.map((address): MacKind | undefined => {
    const first = Math.floor(address / 256 ** 3)
    return first === 127 ? 'loopback' : address === 0 ? 'unspecified' : first === 0 ? 'zero-net' : undefined
  })
  return (['loopback', 'unspecified', 'zero-net'] as const).find(k => kinds.includes(k))
}

/** The eight 16-bit groups of an IPv6 literal (a zone after % dropped, a dotted IPv4 tail read as two groups), or undefined when it is not one. */
function ipv6Groups(literal: string): number[] | undefined {
  let s = literal.split('%')[0] ?? ''
  const dotted = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s)
  if (dotted) {
    const [a, b, c, d] = dotted.slice(1).map(Number) as [number, number, number, number]
    if ([a, b, c, d].some(n => n > 255)) return undefined
    s = `${s.slice(0, dotted.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`
  }
  const halves = s.split('::')
  if (halves.length > 2) return undefined
  const side = (t: string) => (t === '' ? [] : t.split(':'))
  const head = side(halves[0] ?? '')
  const tail = halves.length === 2 ? side(halves[1] ?? '') : []
  const room = 8 - head.length - tail.length
  if (halves.length === 1 ? room !== 0 : room < 1) return undefined
  const groups = [...head, ...Array<string>(halves.length === 2 ? room : 0).fill('0'), ...tail]
  return groups.every(g => /^[0-9a-f]{1,4}$/.test(g)) ? groups.map(g => parseInt(g, 16)) : undefined
}

/** What an IPv6 literal is when it is this Mac: ::, ::1, and ::ffff:a.b.c.d or ::a.b.c.d with the address in 127/8 or 0/8, in any spelling. */
function ipv6MacKind(literal: string): MacKind | undefined {
  const g = ipv6Groups(literal)
  if (!g || !g.slice(0, 5).every(n => n === 0) || (g[5] !== 0 && g[5] !== 0xffff)) return undefined
  const v4First = (g[6] ?? 0) >> 8
  const zero = g[6] === 0 && g[7] === 0
  if (v4First === 127 || (g[5] === 0 && g[6] === 0 && g[7] === 1)) return 'loopback'
  if (zero) return 'unspecified'
  return g[5] === 0xffff && v4First === 0 ? 'zero-net' : undefined
}

/**
 * What a host written anywhere (a clone source, a URL in a command) is when it names this Mac, in any
 * spelling the resolver or curl reads as it: localhost and *.localhost in any case, any number written
 * as inet_aton reads it (127.1, 0, 2130706433, 0x7f.0.0.1, 0177.0.0.1), and IPv6 loopback and
 * IPv4-mapped forms. A host is whole labels, so localhost.example.org is not it.
 */
function thisMacKind(host: string): MacKind | undefined {
  const h = host.toLowerCase().replace(/\.+$/, '')
  if (h.includes(':')) return ipv6MacKind(h)
  return h === 'localhost' || h.endsWith('.localhost') ? 'loopback' : numericMacKind(h)
}

/** True when a host names this Mac in any way a clone must refuse: loopback, 0.0.0.0, or any of 0/8. */
function readsAsThisMac(host: string): boolean {
  return thisMacKind(host) !== undefined
}

/** The Mission Control App's ports, 4777 to 4797 inclusive. */
const APP_PORT_FIRST = 4777
const APP_PORT_LAST = 4797

/** The text the app-port rule reads: compatibility forms folded (fullwidth letters, digits and dots), and the dots of other scripts made dots, as a URL parser reads them. */
function foldHostText(text: string): string {
  // ASCII is its own NFKC form and holds neither of the dots below.
  if (!/[^\x00-\x7f]/.test(text)) return text
  return text.normalize('NFKC').replace(/[\u3002\uff61]/g, '.')
}

/** The ASCII digits of a run of Unicode decimal digits and underscores, as Python reads a port. */
function asciiDigits(run: string): string {
  let out = ''
  for (const ch of run) {
    if (ch === '_') continue
    const cp = ch.codePointAt(0) as number
    let zero = cp
    while (zero > 0 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--
    out += String((cp - zero) % 10)
  }
  return out
}

/** Where an app port is written in folded text: after a colon, with spaces, a plus sign, underscores and non-ASCII digits as some programs read a port. */
function appPortsIn(text: string): { colon: number; end: number }[] {
  const found: { colon: number; end: number }[] = []
  // Every match starts at a colon.
  if (!text.includes(':')) return found
  for (const m of text.matchAll(/:\s*\+?([\p{Nd}_]+)(?![\p{L}\p{Nd}])/gu)) {
    const port = Number(asciiDigits(m[1] as string))
    if (port >= APP_PORT_FIRST && port <= APP_PORT_LAST) found.push({ colon: m.index, end: m.index + m[0].length })
  }
  return found
}

/**
 * The host written just before the colon at `colon`: the bracket's text for [IPv6], else the run of host
 * characters, percent-decoded as curl reads it. `opens` says the run starts a word, a quoted value, a
 * value after = or follows // or @, which is where a bare number is a host and not a slice or a ratio.
 */
function hostBefore(text: string, colon: number): { host: string; opens: boolean } | undefined {
  if (text[colon - 1] === ']') {
    const open = text.lastIndexOf('[', colon - 1)
    return open < 0 ? undefined : { host: text.slice(open + 1, colon - 1), opens: true }
  }
  let start = colon
  while (start > 0 && /[A-Za-z0-9._%-]/.test(text[start - 1] ?? '')) start--
  const run = text.slice(start, colon)
  if (run === '') return undefined
  const before = text[start - 1] ?? ''
  const opens = start === 0 || /[\s'"=@]/.test(before) || text.slice(start - 2, start) === '//'
  try { return { host: decodeURIComponent(run), opens } } catch { return { host: run, opens } }
}

/** True for the kinds of this Mac the app answers on: loopback and 0.0.0.0 or ::, not the rest of 0/8. */
function answersApp(kind: MacKind | undefined): boolean {
  return kind === 'loopback' || kind === 'unspecified'
}

/** True when a host written before an app port is this Mac as the app answers on it, a bare number counting only where `opens`. */
function appHost(host: string, opens: boolean): boolean {
  return answersApp(thisMacKind(host)) && (opens || !NUMBER_LABEL.test(host.toLowerCase().replace(/\.+$/, '')))
}

/** True when the address written after `HOST:PORT:` (curl --resolve, a list split on commas, IPv6 in brackets) is this Mac, read by the one model every host is. */
function resolveAddressIsMac(after: string): boolean {
  return (after.split(/[\s'"]/)[0] ?? '').split(',').some(a => {
    const address = a.replace(/^\+/, '')
    return answersApp(thisMacKind(/^\[.*\]$/.test(address) ? address.slice(1, -1) : address))
  })
}

/** True when a text writes an app port after a host that is this Mac, in any spelling, or as `HOST:PORT:ADDRESS` with this Mac as the address. */
function namesAppPort(text: string): boolean {
  const t = foldHostText(text)
  return appPortsIn(t).some(({ colon, end }) => {
    const before = hostBefore(t, colon)
    return (before !== undefined && appHost(before.host, before.opens)) || (t[end] === ':' && resolveAddressIsMac(t.slice(end + 1)))
  })
}

/** True when a word the shell runs holds an app port after this Mac, or after a value the guard cannot read (a variable), or holds a quoted command that does. */
function wordNamesAppPort(w: Word, depth = 2): boolean {
  if (namesAppPort(w.text) || (w.dynamic && appPortsIn(foldHostText(w.text)).length > 0)) return true
  // A string an interpreter runs (bash -c "curl localhost\:4777") is read as a command line of its own.
  if (depth > 0 && /\s/.test(w.text) && /['"\\]/.test(w.text)) {
    return tokenize(w.text).commands.some(s => [...s.words, ...s.redirects].some(inner => wordNamesAppPort(inner, depth - 1)))
  }
  return false
}

/** True when the command line, any word the shell runs, or the program an interpreter reads from a heredoc names an app port at this Mac. */
function commandNamesAppPort(command: string, parsed: ReturnType<typeof tokenize>, bodiesRun: boolean): boolean {
  const words = (cmds: ReturnType<typeof tokenize>['commands']) => cmds.some(s => [...s.words, ...s.redirects].some(w => wordNamesAppPort(w)))
  return namesAppPort(command) || words(parsed.commands) || (bodiesRun && parsed.bodies.some(body => words(tokenize(body).commands)))
}

/** True when a path has a `..` after a folder name: the disk resolves that `..` from wherever a link there points. */
function dotsAfterName(path: string): boolean {
  let named = false
  for (const part of path.split('/')) {
    if (part === '..' && named) return true
    if (part !== '' && part !== '.' && part !== '..') named = true
  }
  return false
}

/** The clone rule as a Controller's staffing order states it, in one line. */
export function cloneRule(clone: CloneScope): string {
  return `Clones: any repository URL (https://, http://, ssh://, git+ssh://, ssh+git://, git:// or USER@HOST:PATH) may land one level under a front's folder, ${frontsFolder(clone)}/<front>/<repo>, for ${clone.fronts.join(', ')};`
    + ` run it from exactly a front's folder or your console's directory, named by its full path with no ..: \`cd ${foldPath(clone.home)} && git clone <url>\`.`
    + ' Refused: a remote helper (HELPER::), a file:// or local-path source, this Mac as the host (localhost, 127.x.x.x, 0.x.x.x) or a host written as a number other than a.b.c.d,'
    + ` a host or user starting with -, a folder starting with ., a .. after a folder name in the destination, a landing anywhere else, and any option but ${CLONE_OPTIONS}.`
}

/**
 * Why a Controller may not run this clone, or undefined when it may: every option on the list, the
 * source a repository URL git fetches over the network, and the destination (git's own folder name
 * for the URL when none is given) exactly `<fronts folder>/<front>/<that name>` for a front the
 * console was staffed with. With no pin, `unpinned` says why the folder it ran from does not pin it.
 */
export function cloneRefusal(args: Word[], pin: string | undefined, clone: CloneScope | undefined, unpinned = ''): string | undefined {
  if (!clone) return 'this console was staffed before clones were allowed: it can clone once it is stood down and staffed again'
  if (args.some(a => a.dynamic || a.glob)) return 'clone arguments must be literal (no variables, globs or substitutions)'
  const positional: string[] = []
  for (let i = 0; i < args.length; i++) {
    const t = args[i]?.text ?? ''
    if (t === '--') return '`--` is not allowed in a clone'
    if (!t.startsWith('-')) {
      positional.push(t)
      continue
    }
    if (CLONE_FLAGS.has(t)) continue
    const value = CLONE_VALUED[t]
    if (!value) return `${t} is not an allowed clone option (allowed: ${CLONE_OPTIONS})`
    if (!value.test(args[i + 1]?.text ?? '')) return `${t} takes a plain value as the next word (allowed: ${CLONE_OPTIONS})`
    i++
  }
  const [source, dest, ...extra] = positional
  if (source === undefined) return 'name the repository to clone'
  if (extra.length) return 'a clone takes the repository and at most one destination'
  const bad = sourceRefusal(source)
  if (bad) return bad
  const folder = cloneFolder(source)
  const home = foldPath(clone.home)
  // Unpinned, pinned by a relative cd that CDPATH can send elsewhere, or pinned where a link could lead out: it could land anywhere.
  if (!pin) return `${unpinned}pin it to a front's folder by its full path: \`cd ${home} && git clone ${source}\``
  // Compared exactly, case included: an allowlist that matched loosely would admit a path the disk keeps apart.
  const target = foldPath(dest === undefined ? `${pin}/${folder}` : dest.startsWith('/') ? dest : `${pin}/${dest}`)
  const root = frontsFolder(clone)
  const parts = target.startsWith(`${root}/`) ? target.slice(root.length + 1).split('/') : []
  const front = parts[0] ?? ''
  // Point at the front the target names when it is one, else the console's own.
  const to = clone.fronts.includes(front) ? `${root}/${front}` : home
  const use = `a clone lands one level under a front's folder, here ${to}/${folder}: \`cd ${to} && git clone ${source}\``
  // The target is folded as text; the disk would resolve this `..` from wherever a link before it points.
  if (dest !== undefined && dotsAfterName(dest)) return `${dest} has .. after a folder name, which a link inside the tree could carry elsewhere; ${use}`
  if (parts.length === 2 && parts[1] === folder) {
    return clone.fronts.includes(front) ? undefined : `${front} is not a front this console was staffed with (${clone.fronts.join(', ')})`
  }
  return `it would land in ${target}; ${use}`
}

// gh resolves the repository from the pinned directory's remote (-R is refused), so these verbs act on the
// Controller's own repo; a write verb naming a PR or issue by URL could reach another one, and is refused.
const GH_ALLOWED: Record<string, Set<string> | 'any'> = {
  pr: new Set(['create', 'view', 'list', 'checks', 'diff', 'status', 'comment', 'edit', 'ready']),
  issue: new Set(['list', 'view', 'status', 'create', 'comment', 'edit', 'close', 'reopen', 'pin', 'unpin', 'lock', 'unlock']),
  run: new Set(['list', 'view', 'watch', 'rerun']),
  repo: new Set(['view']),
  auth: new Set(['status']),
  search: 'any',
}
const GH_READ_VERBS = new Set(['view', 'list', 'checks', 'diff', 'status', 'watch'])
// Each write verb's options that take the next word as their value, from its `gh <group> <verb> --help`
// (gh 2.97): what follows one is not the item. A flag off its own verb's list is a boolean, so a URL after
// it is read as the item. TEXT values (body, title, a close comment) may hold a URL; no other word may.
const BODY = ['-b', '--body', '-F', '--body-file']
const EDITS = ['--add-assignee', '--remove-assignee', '--add-label', '--remove-label', '--add-project', '--remove-project']
const GH_VALUED: Record<string, Set<string>> = {
  'pr create': new Set([...BODY, '-t', '--title', '-a', '--assignee', '-B', '--base', '-H', '--head', '-l', '--label', '-m', '--milestone', '-p', '--project', '-r', '--reviewer', '-T', '--template', '--recover']),
  'pr comment': new Set(BODY),
  'pr edit': new Set([...BODY, '-t', '--title', '-B', '--base', '-m', '--milestone', ...EDITS, '--add-reviewer', '--remove-reviewer']),
  'issue create': new Set([...BODY, '-t', '--title', '-a', '--assignee', '-l', '--label', '-m', '--milestone', '-p', '--project', '-T', '--template', '--recover']),
  'issue comment': new Set(BODY),
  'issue edit': new Set([...BODY, '-t', '--title', '-m', '--milestone', ...EDITS]),
  'issue close': new Set(['-c', '--comment', '-r', '--reason']),
  'issue reopen': new Set(['-c', '--comment']),
  'issue lock': new Set(['-r', '--reason']),
  'run rerun': new Set(['-j', '--job']),
}
const GH_TEXT = new Set([...BODY, '-t', '--title', '-c', '--comment'])
const LINKS_ELSEWHERE = /:\/\/|[^/\s]+\/[^/\s#]+#[0-9]+/
// The item a write verb acts on, in the pinned repo: a number or a branch name. gh reads a URL with any tail
// (/files, #comment, ?x=1) or OWNER/REPO#N as another repo's item, so nothing else passes.
const GH_ITEM = /^([0-9]+|[A-Za-z0-9][A-Za-z0-9._/-]*)$/

// gh api options that take the next word as their value (or attached, -XPOST, --method=POST).
const GH_API_VALUED = new Set(['-X', '--method', '-f', '--raw-field', '-F', '--field', '-H', '--header', '--input', '-q', '--jq', '-t', '--template', '--cache', '-p', '--preview', '--hostname'])
const GH_API_BODY = new Set(['-f', '--raw-field', '-F', '--field', '--input'])
// Writes go only to the pinned repo (gh fills {owner} and {repo} from it), and only to PR, issue, comment
// and CI-rerun endpoints: none of them moves a branch, merges, changes settings or deletes.
const GH_API_WRITABLE = [
  /^issues\/[0-9]+$/, /^issues\/[0-9]+\/(comments|labels|assignees)$/, /^issues\/comments\/[0-9]+$/,
  /^pulls\/[0-9]+$/, /^pulls\/[0-9]+\/(comments|requested_reviewers)$/, /^pulls\/comments\/[0-9]+$/, /^pulls\/[0-9]+\/comments\/[0-9]+\/replies$/,
  /^actions\/runs\/[0-9]+\/(rerun|rerun-failed-jobs)$/, /^actions\/jobs\/[0-9]+\/rerun$/,
]
const GH_API_MERGE = /(^|\/)(pulls\/[^/]+\/merge|merges)\/?$/i
const OWN_REPO = /^\/?repos\/\{owner\}\/\{repo\}\/(.+?)\/?$/

/** Why a Controller may not run this gh api call, or undefined when it may: reads anywhere, writes as GH_API_WRITABLE lists. */
function ghApiRefusal(args: Word[]): string | undefined {
  let method: string | undefined
  let body = false
  const positional: Word[] = []
  // A variable or glob can expand to a method, a field or a whole option; {owner} and {repo} are the one brace form taken.
  for (const w of args) {
    const placeholders = !w.text.startsWith('-') && /^[^*?[\]~]*$/.test(w.text) && !/\{(?!owner\}|repo\})/.test(w.text)
    if (w.dynamic || (w.glob && !placeholders)) return 'gh api words must be literal (no variables, globs or braces but {owner} and {repo}): the shell could turn one into a method, a field or an option.'
  }
  for (let i = 0; i < args.length; i++) {
    const w = args[i] as Word
    const t = w.text
    const eq = t.indexOf('=')
    const long = t.startsWith('--') && eq > 2 ? t.slice(0, eq) : t
    const short = /^-[A-Za-z]./.test(t) && !t.startsWith('--') ? t.slice(0, 2) : t
    const opt = GH_API_VALUED.has(long) ? long : GH_API_VALUED.has(short) ? short : undefined
    if (opt) {
      const value = opt === t ? args[++i] : undefined
      // pflag reads -X=DELETE as -X DELETE: an attached short value drops one leading =.
      const text = value ? value.text : opt === long ? t.slice(eq + 1) : t.slice(2).replace(/^=/, '')
      if (opt === '--hostname') return 'gh api --hostname is not allowed here: it reaches another GitHub host than the pinned repo\'s.'
      if (opt === '-X' || opt === '--method') method = text.toUpperCase()
      if (GH_API_BODY.has(opt)) body = true
      if ((opt === '-H' || opt === '--header') && /method/i.test(text)) return 'gh api takes no header that overrides its method.'
      continue
    }
    // pflag reads -iX POST as -i plus -X POST: a cluster could hide a method, so options come one at a time.
    if (/^-[A-Za-z]{2,}/.test(t)) return `gh api ${t}: write its options one at a time (-i -X POST), so the method and fields are readable.`
    if (!t.startsWith('-')) positional.push(w)
  }
  const endpoint = positional[0]
  if (positional.some(p => p.text === 'graphql')) return 'gh api graphql is not allowed here (it can merge and push).'
  const writes = (method !== undefined && method !== 'GET' && method !== 'HEAD') || (method === undefined && body)
  if (!writes) return undefined
  if (method === 'DELETE') return 'gh api -X DELETE is not allowed here: a delete cannot be undone.'
  if (!endpoint) return 'Name the gh api endpoint.'
  if (GH_API_MERGE.test(endpoint.text)) return 'Merging is the founder\'s, never a Controller\'s.'
  const own = OWN_REPO.exec(endpoint.text)
  // The {owner} and {repo} braces read as a glob; any other glob, a variable or a substitution is unreadable.
  const literal = !endpoint.dynamic && !/[*?[\]~]/.test(endpoint.text) && !/\{(?!owner\}|repo\})/.test(endpoint.text)
  if (!own || !literal || !GH_API_WRITABLE.some(r => r.test(own[1] ?? ''))) {
    return 'gh api writes only to the pinned repo\'s PR, issue, comment and CI-rerun endpoints, written as repos/{owner}/{repo}/<endpoint> (pulls/N, issues/N/comments, actions/runs/N/rerun and the like); reads (GET) go anywhere.'
  }
  return undefined
}

const SHELL_KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'while', 'until', 'for', 'case', 'esac', 'in', 'function', 'time', '!', '{', '}', '[[', ']]'])
/**
 * How each runner that takes a program writes its own words before that program, as its manual reads them
 * (MC-152). `values`: options, by exact spelling, whose value is the next word. `letters`: short options that take
 * a value, alone at the end of a cluster (value next) or with the value attached. `command`: short options (and
 * --command) whose value IS the command. `operands`: words that come before the program (script's file, flock's
 * lock, chroot's root, taskset's mask or cpu list). An option a spec does not list is a flag. zsh's precommand
 * modifiers (noglob, nocorrect, -, exec) are runners too: the word after them is the command, as at the head.
 */
type RunnerSpec = { values?: readonly string[]; letters?: string; command?: string; operands?: number }
const RUNNER_SPECS = new Map<string, RunnerSpec>([
  // arch reads whole words: -arm64e and -x86_64h are architecture names, not -e with a value.
  ['arch', { values: ['-arch', '-d', '-e'] }],
  ['script', { letters: 't', command: 'c', operands: 1 }],
  ['xcrun', { values: ['-sdk', '--sdk', '-toolchain', '--toolchain'] }],
  ['chroot', { letters: 'gGu', values: ['--groups', '--userspec'], operands: 1 }],
  ['sandbox-exec', { letters: 'fnpD' }],
  ['watch', { letters: 'n', values: ['--interval'] }],
  ['flock', { letters: 'wE', command: 'c', values: ['--timeout', '--wait', '--conflict-exit-code'], operands: 1 }],
  ['setsid', {}],
  ['unbuffer', {}],
  ['ionice', { letters: 'cnpPu', values: ['--class', '--classdata', '--pid', '--pgid', '--uid'] }],
  // taskset's -c is a flag: the cpu list it names is the one operand, as the mask is without it.
  ['taskset', { operands: 1 }],
  ['doas', { letters: 'Cu' }],
  ['noglob', {}],
  ['nocorrect', {}],
  ['-', {}],
  ['exec', { values: ['-a'] }],
])
// headOf reads a runner by its spec before it reaches this set, so the set serves SCRIPT_RUNNERS and the older wrappers' branch.
const WRAPPERS = new Set(['env', 'command', 'builtin', 'nohup', 'nice', 'sudo', 'caffeinate', 'timeout', 'stdbuf', ...RUNNER_SPECS.keys()])
/** Commands that run code they read from an argument, stdin or a heredoc. */
const INTERPRETER = /^(sh|bash|zsh|dash|ksh|fish|csh|tcsh|python[0-9.]*|perl|ruby|node|deno|bun|php|lua|osascript|xargs|eval|source|\.|exec|awk|gawk)$/

/** A word naming tools/branch.sh by any path or case (the disk is case-insensitive), or a quoted command line holding it. It runs git fetch and git switch -c. */
const BRANCH_SH = /(^|\/|\s)branch\.sh(\s|$)/i
/** The script's name anywhere in the raw line, as a file name: the line may feed it to a program the words do not show. */
const RAW_BRANCH_SH = /(^|[^A-Za-z0-9_.-])branch\.sh/i
/** Heads that run the script they are given: an interpreter, or a wrapper (headOf strips these only by their bare name). */
const SCRIPT_RUNNERS = new Set([...WRAPPERS, 'time'])
/** Heads that take their program from the line rather than from a script operand. */
const RUNS_LINE_PROGRAM = /^(xargs|eval|source|\.)$/

/** Commands that only print or search text: an argument naming git there is data, not a command. */
const TEXT_ONLY = new Set(['echo', 'printf', 'grep', 'rg', 'cat', 'head', 'tail', 'less', 'more', 'wc', 'ls', 'jq', 'diff'])
/** Commands a pipeline stage may be when it names no Flight-only file; a stage that names one is held to PURE_READERS. */
const READERS = new Set(['cat', 'grep', 'rg', 'head', 'tail', 'less', 'more', 'wc', 'ls', 'diff', 'stat', 'file', 'sed', 'awk', 'git', 'sort', 'uniq', 'cut', 'tr', 'nl', 'jq'])
/**
 * The commands that cannot write a file or run a program from their arguments: the only ones a command that
 * names a Flight-only file may be and still count as a read. Left out, each by what it does: sed (`w`, `-i`, `-f`),
 * awk (`>`, `system`, `-i inplace`), sort (`-o`) and uniq (its second operand is its output file) write a file;
 * less and more (`-o`, `-O`, LESSOPEN) write a log or run a program; file (`-C`) writes a compiled magic file.
 * rg is here but refused when given a flag that runs a program (RG_RUNS_PROGRAM).
 */
const PURE_READERS = new Set(['cat', 'grep', 'rg', 'head', 'tail', 'wc', 'ls', 'diff', 'stat', 'git', 'cut', 'tr', 'nl', 'jq'])
/** ripgrep flags that run a program: --pre on every file it searches, --hostname-bin once. */
const RG_RUNS_PROGRAM = /^--(pre|pre-glob|hostname-bin)(=|$)/
/** Shells and interpreters that read a program from stdin or a heredoc when given no script file. */
const READS_STDIN = /^(sh|bash|zsh|dash|ksh|fish|csh|tcsh|python[0-9.]*|perl|ruby|node|deno|bun|php|lua|osascript)$/
// Variables that move what git reads or runs: its config and ssh (HOME, XDG_CONFIG_HOME, GIT_*, SSH_*),
// the programs it finds (PATH), the files a shell reads at start (ENV, BASH_ENV, ZDOTDIR) and where a
// relative cd lands (CDPATH). Matched as an assignment (NAME=, NAME+=) or a bare name (export NAME).
const GIT_LEVER = /^((GH|GIT|GITHUB|SSH|DYLD|LD)_[A-Za-z0-9_]*|HOME|PATH|CDPATH|XDG_CONFIG_HOME|ENV|BASH_ENV|ZDOTDIR|EDITOR|VISUAL|PAGER)(\+?=|$)/
const SETTERS = new Set(['export', 'declare', 'typeset', 'readonly', 'local', 'set', 'setenv'])
/** What a command name built from a variable, glob or brace is refused with. */
const VARIABLE_COMMAND = 'Commands run plainly here: never a command name built from a variable, glob or brace.'
const OPTION_REFUSAL = 'changes how the shell splits and expands words, which the guard reads as written; leave the options as they are (set -e, set -u, set -x and set -o pipefail are fine).'
/** What eval is refused with. */
const EVAL_REFUSAL = 'eval runs text as a command, which the guard cannot read: write the command itself.'
/** The short options `set` may be given, and the names `set -o` may be given: they change how a failure ends or what is printed, not how a word is read. */
const SET_LETTERS = 'euxvnfCa'
const SET_O_NAMES = new Set(['pipefail', 'errexit', 'nounset', 'xtrace', 'verbose', 'noclobber', 'allexport'])
/** A word that assigns zsh's options array (options[extendedglob]=on), bare or after typeset. */
const OPTIONS_ASSIGN = /^options(\[|\+?=)/

/**
 * Why a command that changes a shell option is refused, or undefined. zsh reads the line a second time under the new
 * option (SH_WORD_SPLIT splits a plain $X into words, a glob qualifier runs code), so the text the guard read is not
 * what runs. `before` is the words ahead of the program (a bare options[...]=on is a prefix assignment, or the head).
 */
function shellOptionRefusal(name: string, before: Word[], rest: Word[]): string | undefined {
  if (name === 'setopt' || name === 'unsetopt' || name === 'emulate') return `${name} ${OPTION_REFUSAL}`
  if (before.some(w => OPTIONS_ASSIGN.test(w.text)) || OPTIONS_ASSIGN.test(name) || (SETTERS.has(name) && rest.some(w => OPTIONS_ASSIGN.test(w.text)))) return `Assigning zsh's options array ${OPTION_REFUSAL}`
  if (name !== 'set') return undefined
  for (let i = 0; i < rest.length; i++) {
    const w = rest[i] as Word
    if (w.text === '--') return undefined
    if (w.dynamic || w.glob) return `set with ${w.text} ${OPTION_REFUSAL}`
    if (!/^[-+]/.test(w.text) || /^[-+]$/.test(w.text)) continue
    if (!/^[-+][A-Za-z]+$/.test(w.text)) return `set ${w.text} ${OPTION_REFUSAL}`
    for (let j = 1; j < w.text.length; j++) {
      const c = w.text[j] as string
      if (c === 'o') {
        // -o takes the option's name as the next word; a bare -o only lists them.
        if (j !== w.text.length - 1) return `set ${w.text} ${OPTION_REFUSAL}`
        const value = rest[i + 1]
        if (value === undefined) break
        if (value.dynamic || value.glob || !SET_O_NAMES.has(value.text)) return `set ${w.text} ${value.text} ${OPTION_REFUSAL}`
        i++
      } else if (!SET_LETTERS.includes(c)) return `set ${w.text} ${OPTION_REFUSAL}`
    }
  }
  return undefined
}

const LEVER_REFUSAL = 'On a line that names git or gh, nothing sets HOME, PATH, CDPATH, XDG_CONFIG_HOME, ENV, BASH_ENV, ZDOTDIR, EDITOR, VISUAL, PAGER or a GIT_*, GH_*, GITHUB_*, SSH_*, DYLD_* or LD_* variable, and nothing exports a value built from a variable: they can redirect git and gh or make it run a program. Run that as a separate command.'

/**
 * A word as the shell will see it. `quoted` marks one with a quoted or escaped part, which is never
 * an fd number. `heredoc` marks one that holds a `$(cat <<'EOF' ... EOF)`: its
 * text shows `HEREDOC` there, `body` holds what the substitution prints, and the word is dynamic,
 * because unquoted the shell splits that output into words of its own. `splits` marks a heredoc that
 * was NOT inside double quotes, so at run time it word-splits into several arguments: it may not stand
 * as a message, since a message option would take only its first word and the rest ride in as options.
 * `out` marks a redirect target the shell opens for writing (`>`, `>>`, `>&`, `>|`, `&>`, `&>>`, and `<>`, which
 * opens read-write); an input target (`<`, `<&`, `<<<`) carries no mark.
 */
export type Word = { text: string; dynamic: boolean; glob: boolean; quoted?: boolean; heredoc?: true; body?: string; splits?: true; out?: true }
export type Simple = { words: Word[]; redirects: Word[]; sep: string }
export type Parsed = { commands: Simple[]; opaque: boolean; bodies: string[]; unread: string[] }

/**
 * The `$(cat <<'EOF' ... EOF)` (quoted delimiter only) that starts at `at`: where it ends, just past
 * its `)`, and its body. Undefined for any other `$(`. The body ends at the first line that is
 * exactly the delimiter (after tabs, for `<<-`), where zsh and bash end it, and only `)` may follow.
 */
function heredocSubstitution(text: string, at: number): { end: number; body: string } | undefined {
  // Nothing may follow the delimiter on its line: text there runs as a command (MC-116).
  const open = /\$\([ \t]*cat[ \t]+<<(-?)[ \t]*(['"])(\w+)\2[ \t]*\n/y
  open.lastIndex = at
  const m = open.exec(text)
  if (!m) return undefined
  const start = at + m[0].length
  const term = new RegExp(`^${m[1] ? '\\t*' : ''}${m[3]}$`, 'gm')
  term.lastIndex = start
  const t = term.exec(text)
  if (!t) return undefined
  const close = /\s*\)/y
  close.lastIndex = t.index + t[0].length
  return close.exec(text) ? { end: close.lastIndex, body: text.slice(start, t.index) } : undefined
}

/**
 * A bash-subset tokenizer: quotes and escapes resolved, `$var`/`${}` and globs
 * marked, `$(...)`, backticks and process substitution marked opaque, heredoc
 * bodies skipped. A `$(cat <<'EOF' ... EOF)` is read where it stands, so one
 * inside single quotes or a comment is text, never a substitution; it becomes a
 * dynamic `heredoc` word carrying its body (a commit message is the use).
 */
export function tokenize(text: string): Parsed {
  const commands: Simple[] = []
  let opaque = false
  let words: Word[] = []
  let redirects: Word[] = []
  let cur: Word | undefined
  let redirecting = false
  let redirectOut = false
  const heredocs: { delim: string; quoted: boolean; dash: boolean }[] = []
  const bodies: string[] = []
  const end = () => {
    if (cur && redirecting && redirectOut) cur.out = true
    if (cur) (redirecting ? redirects : words).push(cur)
    if (cur) {
      redirecting = false
      redirectOut = false
    }
    cur = undefined
  }
  // Expansions the guard cannot read: a word holding one is a variable, and a line that runs git or gh refuses it.
  const unread: string[] = []
  const note = (at: number, quoted: boolean) => {
    const x = unreadExpansion(text, at, quoted)
    if (x !== undefined) unread.push(x)
    return x !== undefined
  }
  // An fd number written against a redirect operator (2>&1, 1>f) is part of the redirect, not a word.
  // Only an UNQUOTED bare digit is an fd: '2'>f, "2">f and \2>f are the word 2 plus a redirect.
  const dropFd = () => { if (cur && !redirecting && !cur.quoted && /^[0-9]+$/.test(cur.text)) cur = undefined }
  const flush = (sep = ';') => {
    end()
    if (words.length || redirects.length) commands.push({ words, redirects, sep })
    words = []
    redirects = []
    redirecting = false
    redirectOut = false
  }
  const ch = (i: number) => text[i] ?? ''
  // Once the line is opaque it is refused whatever else it holds, so no later `$(` is searched for a heredoc.
  const substitution = (at: number) => (opaque ? undefined : heredocSubstitution(text, at))
  const holdHeredoc = (w: Word, body: string, splits: boolean) => {
    w.text += 'HEREDOC'
    w.dynamic = true
    w.heredoc = true
    w.body = (w.body ?? '') + body
    // Unquoted, the substitution word-splits at run time; inside double quotes it stays one argument.
    if (splits) w.splits = true
  }
  for (let i = 0; i < text.length; i++) {
    const c = ch(i)
    if (c === '\n') {
      flush('\n')
      while (heredocs.length) {
        const h = heredocs.shift() ?? { delim: '', quoted: true, dash: false }
        // The body ends at the first line that is exactly the delimiter (after tabs, for <<-), where zsh and bash end it.
        const term = new RegExp(`^${h.dash ? '\\t*' : ''}${h.delim}$`, 'gm')
        term.lastIndex = i + 1
        const m = term.exec(text)
        const body = text.slice(i + 1, m ? m.index : text.length)
        bodies.push(body)
        // An unquoted heredoc expands $(...), backticks and variables inside its body.
        if (!h.quoted && /\$|`/.test(body)) opaque = true
        if (!m) {
          i = text.length
          break
        }
        const lineEnd = text.indexOf('\n', m.index)
        i = lineEnd < 0 ? text.length : lineEnd
      }
      continue
    }
    if (c === ' ' || c === '\t') {
      end()
      continue
    }
    // Arithmetic ((...)) and $[...] read << as a shift, not a heredoc: the guard cannot follow it.
    if (c === '(' && ch(i + 1) === '(') opaque = true
    if (c === '$' && ch(i + 1) === '[') opaque = true
    // `&>` and `&>>` redirect both streams: one redirect operator, not a separator.
    // No dropFd here: bash keeps a digit written against `&>` as a word while zsh drops it,
    // so keep it a word and let the guard read the command as the stricter shell would.
    if (c === '&' && ch(i + 1) === '>') {
      end()
      i++
      // zsh also reads `&>>`, `&>|` and `&>>|` as one operator.
      const more = />?\|?/y
      more.lastIndex = i + 1
      i += more.exec(text)?.[0].length ?? 0
      redirecting = true
      redirectOut = true
      continue
    }
    if (c === ';' || c === '|' || c === '&' || c === '(' || c === ')') {
      const two = (c === '|' || c === '&') && ch(i + 1) === c
      flush(two ? c + c : c)
      if (two) i++
      continue
    }
    if ((c === '<' || c === '>') && ch(i + 1) === '(') {
      opaque = true
      i++
      continue
    }
    if (c === '<' && ch(i + 1) === '<') {
      // Inside ${...} a << is pattern text, not a heredoc.
      if (cur && cur.text.lastIndexOf('${') > cur.text.lastIndexOf('}')) opaque = true
      dropFd()
      end()
      let j = i + 2
      if (ch(j) === '<') {
        // `<<<` is a here-string: its target is a redirect, not a word.
        i = j
        redirecting = true
        redirectOut = false
        continue
      }
      const dash = ch(j) === '-'
      if (dash) j++
      while (ch(j) === ' ' || ch(j) === '\t') j++
      const word = /(['"]?)(\w+)\1/y
      word.lastIndex = j
      const m = word.exec(text)
      // Only a plain or wholly quoted delimiter is read: the shell ends <<\EOF and <<E"O"F at EOF, which this would not.
      if (!m || /[\w'"\\$`]/.test(ch(j + m[0].length))) opaque = true
      else heredocs.push({ delim: m[2] ?? '', quoted: (m[1] ?? '') !== '', dash })
      i = m ? j + m[0].length - 1 : j - 1
      continue
    }
    if (c === '>' || c === '<') {
      // An input redirect's target is a redirect too, so both directions set `redirecting`.
      dropFd()
      end()
      // `<>` opens its target read-write, so a `>` anywhere in the operator makes it an output redirect.
      redirectOut = c === '>' || ch(i + 1) === '>'
      // zsh reads `>>&`, `>&|`, `>>|` and `>>&|` as one operator too: a trailing `|` or `&` is no pipe or background separator.
      const op = c === '>' ? />(?:>&?|&)?\|?/y : /<[>&|]?/y
      op.lastIndex = i
      i += (op.exec(text)?.[0].length ?? 1) - 1
      redirecting = true
      continue
    }
    if (c === '\\' && ch(i + 1) === '\n') {
      i++
      continue
    }
    if (c === '#' && !cur) {
      const nl = text.indexOf('\n', i)
      i = (nl < 0 ? text.length : nl) - 1
      continue
    }
    cur ??= { text: '', dynamic: false, glob: false }
    if (c === '\\') {
      cur.quoted = true
      cur.text += ch(++i)
      continue
    }
    if (c === "'") {
      cur.quoted = true
      const close = text.indexOf("'", i + 1)
      cur.text += text.slice(i + 1, close < 0 ? text.length : close)
      i = close < 0 ? text.length : close
      continue
    }
    if (c === '"') {
      cur.quoted = true
      let j = i + 1
      for (; j < text.length && ch(j) !== '"'; j++) {
        const d = ch(j)
        if (d === '\\' && ch(j + 1) === '\n') j++
        else if (d === '\\') cur.text += ch(++j)
        else if (d === '`' || (d === '$' && ch(j + 1) === '(')) {
          const sub = d === '$' ? substitution(j) : undefined
          if (sub) {
            holdHeredoc(cur, sub.body, false)
            j = sub.end - 1
          } else {
            opaque = true
            cur.dynamic = true
          }
        } else if (d === '$' && /[A-Za-z_{@*#?$!0-9]/.test(ch(j + 1))) {
          cur.dynamic = true
          cur.text += d
          note(j, true)
        } else {
          if (d === '$' && note(j, true)) cur.dynamic = true
          cur.text += d
        }
      }
      i = j
      continue
    }
    if (c === '`') {
      opaque = true
      cur.dynamic = true
      continue
    }
    if (c === '$') {
      if (ch(i + 1) === "'" || ch(i + 1) === '"') cur.dynamic = true
      // $'...' decodes escapes (\x2e is a dot): with any backslash inside, the word is unreadable here.
      if (ch(i + 1) === "'") {
        const close = text.indexOf("'", i + 2)
        if (text.slice(i + 2, close < 0 ? text.length : close).includes('\\')) opaque = true
      }
      if (ch(i + 1) === '(') {
        const sub = substitution(i)
        if (sub) {
          holdHeredoc(cur, sub.body, true)
          i = sub.end - 1
          continue
        }
        opaque = true
        cur.dynamic = true
        i++
        continue
      }
      if (note(i, false) || /[A-Za-z_{@*#?$!0-9]/.test(ch(i + 1))) cur.dynamic = true
    }
    // zsh reads a word opening with an unquoted = as =cmd, the path of that command.
    if (c === '=' && cur.text === '' && note(i, false)) cur.dynamic = true
    if (c === '*' || c === '?' || c === '[' || c === '{' || c === '~') cur.glob = true
    cur.text += c
  }
  flush()
  return { commands, opaque, bodies, unread }
}

/**
 * The expansion at `text[at]` the guard cannot read, if any: after a `$`, anything but a plain `$NAME`,
 * `${NAME}` or `$?` (zsh's `$=X`, `$^X`, `$~X`, `${=X}` and `${(s:,:)X}`, the special parameters, `$'...'`);
 * and zsh's `=cmd` for a word that opens with `=`. Undefined for those and for a `$` or `=` that expands
 * nothing. `quoted` is true inside double quotes, where `$'` and `$"` are literal.
 */
export function unreadExpansion(text: string, at: number, quoted: boolean): string | undefined {
  const next = text[at + 1] ?? ''
  // zsh takes the rest of the word, quotes removed, as the command name (='git' too); == and =~ name no real command.
  if (text[at] === '=') return next === '' || /[\s;|&<>()=~]/.test(next) ? undefined : `=${/^(?:'[^']*'|"(?:\\.|[^"\\])*"|\\.|[^\s;|&<>()'"\\])*/.exec(text.slice(at + 1))?.[0] ?? ''}`
  if (text[at] !== '$' || next === '' || next === '(' || next === '[' || next === '?' || /[\s;|&<>)A-Za-z_]/.test(next)) return undefined
  if (quoted && (next === '"' || next === "'")) return undefined
  if (next === '{') {
    // A well-formed ${NAME} never spans a newline; stop there so an unbalanced ${ is not a full-text scan.
    let depth = 0
    let k = at + 1
    for (; k < text.length && text[k] !== '\n'; k++) {
      if (text[k] === '{') depth++
      else if (text[k] === '}' && --depth === 0) break
    }
    const braced = text.slice(at, k + 1)
    return /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/.test(braced) ? undefined : braced
  }
  if (next === "'" || next === '"') {
    const close = text.indexOf(next, at + 2)
    return text.slice(at, close < 0 ? text.length : close + 1)
  }
  // zsh leaves $ literal unless a special parameter ($$ $! $# $- $* $@ $0-$9) or a flag ($= $^ $~ $+) follows.
  if (!/[=^~+$!#\-*@0-9]/.test(next)) return undefined
  return `$${next}${/^[=^~+#]*[A-Za-z0-9_]*/.exec(text.slice(at + 2))?.[0] ?? ''}`
}

/** Where the program a runner runs starts in `w`, reading the runner's options and operands from `from` by its spec. */
function skipRunnerWords(w: Word[], from: number, spec: RunnerSpec): number {
  let i = from
  let operands = spec.operands ?? 0
  let options = true
  while (i < w.length) {
    const t = w[i]?.text ?? ''
    if (options && t === '--') {
      options = false
      i++
    } else if (options && t.length > 1 && t.startsWith('-')) {
      if (spec.command && t === '--command') return i + 1
      if (spec.values?.includes(t)) {
        i += 2
        continue
      }
      let step = 1
      if (!t.startsWith('--')) {
        for (let j = 1; j < t.length; j++) {
          const c = t[j] as string
          // The value of a command option is the program: next, or the word itself when attached (-cCMD).
          if (spec.command?.includes(c)) return j === t.length - 1 ? i + 1 : i
          if (spec.letters?.includes(c)) {
            if (j === t.length - 1) step = 2
            break
          }
        }
      }
      i += step
    } else if (operands > 0) {
      operands--
      i++
    } else return i
  }
  return w.length
}

/** The runner (arch, script, watch and the rest of RUNNER_SPECS) a command's program is run through, if any. */
function runnerOf(s: Simple): Word | undefined {
  const { head } = headOf(s)
  return s.words.slice(0, head ? s.words.indexOf(head) : s.words.length).find(w => RUNNER_SPECS.has(baseName(w.text)))
}

/**
 * The name of a runner that hands its program to `sh -c` as one string, joining its words: watch unless given -x,
 * and a runner given its command option (script -c, flock -c), where the string is the word after the option.
 */
function stringRunnerOf(s: Simple): string | undefined {
  const via = runnerOf(s)
  if (!via) return undefined
  const name = baseName(via.text)
  const { head } = headOf(s)
  const window = s.words.slice(s.words.indexOf(via) + 1, head ? s.words.indexOf(head) + 1 : undefined)
  if (name === 'watch') return window.some(w => /^-[A-Za-z]*x[A-Za-z]*$/.test(w.text) || w.text === '--exec') ? undefined : name
  const letters = RUNNER_SPECS.get(name)?.command
  return letters && window.some(w => w.text === '--command' || (/^-[A-Za-z]/.test(w.text) && [...w.text.slice(1)].some(c => letters.includes(c)))) ? name : undefined
}

/** The command a simple command runs: keywords, assignments and wrappers skipped. */
export function headOf(s: Simple): { head?: Word; rest: Word[] } {
  const w = s.words
  let i = 0
  while (i < w.length) {
    const t = w[i]?.text ?? ''
    const spec = RUNNER_SPECS.get(baseName(t))
    if (SHELL_KEYWORDS.has(t) || /^[A-Za-z_][A-Za-z0-9_]*\+?=/.test(t)) i++
    else if (spec) i = skipRunnerWords(w, i + 1, spec)
    else if (WRAPPERS.has(t)) {
      i++
      while (i < w.length && /^(-|[A-Za-z_][A-Za-z0-9_]*\+?=|\d+[smhd]?$)/.test(w[i]?.text ?? '')) i++
    } else break
  }
  return { head: w[i], rest: w.slice(i + 1) }
}

// Lowercased: the disk is case-insensitive, so GIT and Gh run git and gh (MC-116).
const baseName = (t: string) => t.slice(t.lastIndexOf('/') + 1).toLowerCase()

/** A push destination as compared: refs/heads/ or heads/ stripped, lower case. */
export function pushDestination(spec: string): string {
  const dst = spec.includes(':') ? spec.slice(spec.indexOf(':') + 1) : spec
  return dst.replace(/^refs\/heads\//i, '').replace(/^heads\//i, '').toLowerCase()
}

const PUSH_OPTS_WITH_VALUE = new Set(['-o', '--push-option', '--receive-pack', '--exec'])

/** Why a Controller may not run this push, or undefined when it may. */
export function pushRefusal(args: Word[], protectedBranches: string[]): string | undefined {
  if (args.some(a => a.dynamic || a.glob)) return 'push arguments must be literal (no variables, globs or substitutions)'
  const positional: string[] = []
  const DANGER = ['--force', '--force-with-lease', '--force-if-includes', '--delete', '--mirror', '--all', '--prune', '--tags', '--follow-tags', '--repo', '--receive-pack', '--exec']
  for (let i = 0; i < args.length; i++) {
    const a = args[i]?.text ?? ''
    const opt = a.split('=')[0] ?? ''
    if (opt.startsWith('--') && opt.length >= 4) {
      const hit = DANGER.find(d => d.startsWith(opt))
      if (hit) return hit.startsWith('--force') ? 'force pushes are not allowed' : `${hit} is not allowed`
    }
    if (a === '--force' || a.startsWith('--force-with-lease') || a === '--force-if-includes') return 'force pushes are not allowed'
    if (/^-[A-Za-z]+$/.test(a) && a.includes('f')) return 'force pushes are not allowed'
    if (/^-[A-Za-z]+$/.test(a) && a.includes('d')) return 'deleting a remote branch is not allowed'
    if (['--delete', '--mirror', '--all', '--prune', '--tags', '--follow-tags'].includes(a) || a.startsWith('--repo')) return `${a} is not allowed`
    if (PUSH_OPTS_WITH_VALUE.has(a)) {
      i++
      continue
    }
    if (a.startsWith('-')) continue
    positional.push(a)
  }
  const refspecs = positional.slice(1)
  if (refspecs.length === 0) return 'name the branch: `git push -u origin <your-branch>`, never a bare push'
  const guarded = new Set([...ALWAYS_PROTECTED, ...protectedBranches].map(b => b.toLowerCase()))
  for (const spec of refspecs) {
    if (spec.startsWith('+')) return 'force pushes are not allowed'
    if (spec.startsWith(':')) return 'deleting a remote branch is not allowed'
    if (spec.includes('*')) return 'wildcard refspecs are not allowed'
    const dst = pushDestination(spec)
    if (dst === '' || dst === 'head') return 'name the destination branch explicitly'
    if (dst.startsWith('refs/')) return 'push only to a branch name'
    if (guarded.has(dst) || dst.startsWith('release/')) return `${dst} is a base or deploy branch`
  }
  return undefined
}

// A heredoc word hides from every rule what it expands to, so it stands only as a message: the value
// of one of these options, as the next word or attached (-mHEREDOC, --message=HEREDOC), and only when
// double-quoted. Unquoted it word-splits, and the option would take its first word while the rest ride
// in as further options (`gh api ... -t $(cat <<EOF\nx -X PUT\nEOF)` would run -X PUT).
type MessageOption = { next: RegExp; attached: RegExp }
const GIT_MESSAGE: MessageOption = { next: /^(-[A-Za-z]*m|--message)$/, attached: /^(-[A-Za-z]*m|--message=)$/ }
const GIT_MESSAGE_SUBS = new Set(['commit', 'tag', 'notes', 'merge'])
const GH_MESSAGE: MessageOption = { next: /^(-[bt]|--body|--title)$/, attached: /^(-[bt]|--body=|--title=)$/ }

/** True when words[k] is a heredoc word standing as the value of a message option. */
function isMessage(words: Word[], k: number, option: MessageOption): boolean {
  const w = words[k]
  if (!w?.heredoc || w.splits) return false
  if (w.text !== 'HEREDOC') return w.text.endsWith('HEREDOC') && option.attached.test(w.text.slice(0, -'HEREDOC'.length))
  const prev = words[k - 1]
  return prev !== undefined && !prev.dynamic && option.next.test(prev.text)
}

// git's global options by exact spelling, as git 2.55 reads them: flags, and options whose value is the
// next word (or follows `=`, for the long ones). Any other word before the subcommand is refused, since
// git may take the next word as its value and run another subcommand than the one read here
// (`git --attr-source status push origin main` runs the push), and a later git may expand an abbreviation.
// A value must be literal: the shell can turn a variable, glob or brace into several words
// (`--namespace {x,push,origin,main} status` runs the push).
const GIT_GLOBAL_FLAGS = new Set(['-p', '--paginate', '-P', '--no-pager', '--no-replace-objects', '--no-lazy-fetch', '--no-optional-locks', '--no-advice', '--literal-pathspecs', '--no-literal-pathspecs', '--glob-pathspecs', '--noglob-pathspecs', '--icase-pathspecs'])
const GIT_GLOBAL_VALUED = new Set(['-C', '--git-dir', '--work-tree', '--namespace'])
const GIT_GLOBALS = '-C <dir>, --git-dir, --work-tree and --namespace with their value (the last three also as --option=value), -p, --paginate, -P, --no-pager, --no-replace-objects, --no-lazy-fetch, --no-optional-locks, --no-advice, --literal-pathspecs, --no-literal-pathspecs, --glob-pathspecs, --noglob-pathspecs, --icase-pathspecs'
// git ends its options at these and runs them as its version and help commands (`git --version log` runs `version log`).
const GIT_COMMAND_OPTIONS = new Map([['--version', 'version'], ['-v', 'version'], ['--help', 'help'], ['-h', 'help']])

/** Where a git call's subcommand sits past its global options, or why a global option before it is refused. */
function gitGlobals(rest: Word[]): { at: number; refusal?: string } {
  let i = 0
  for (; i < rest.length; i++) {
    const t = rest[i]?.text ?? ''
    if (!t.startsWith('-') || GIT_COMMAND_OPTIONS.has(t)) break
    if (t === '-c' || t.startsWith('--config-env') || t.startsWith('--exec-path')) return { at: i, refusal: 'git -c, --config-env and --exec-path are not allowed: they can alias or redirect a command.' }
    if (GIT_GLOBAL_FLAGS.has(t)) continue
    const eq = t.indexOf('=')
    const joined = eq > 2 && t.startsWith('--') && GIT_GLOBAL_VALUED.has(t.slice(0, eq))
    if (!joined && !GIT_GLOBAL_VALUED.has(t)) {
      return { at: i, refusal: `${t} is not an allowed git global option (before the subcommand: ${GIT_GLOBALS}): git may take the next word as its value and run another subcommand than the one read here.` }
    }
    const value = joined ? rest[i] : rest[++i]
    if (value && (value.dynamic || value.glob)) {
      return { at: i, refusal: `The value of git ${joined ? t.slice(0, eq) : t} must be literal (no variables, globs or braces): the shell can make it several words, and git would run another subcommand than the one read here.` }
    }
  }
  return { at: i }
}

/** The refusal for a folder outside a console's directory: not the scope, not under it, and not a registered sibling worktree. */
function outsideScope(dir: string, scope: string, clone: CloneScope | undefined, worktrees?: readonly string[]): string | undefined {
  if (dir === scope || dir.startsWith(`${scope}/`) || isSiblingWorktree(dir, scope, clone, worktrees)) return undefined
  return `${dir} is outside your console's directory (${scope}).`
}

/**
 * Where an absolute path lands on disk, every link followed; it throws when the path leads nowhere. The fleet injects
 * it (the guard reads no disk itself), so a test can answer from a table. It need not take a `..` from where a link
 * leads: the guard resolves up to each `..` and takes the parent itself (landing).
 */
export type PathResolver = (path: string) => string

/**
 * What a resolver throws for a path the disk was never asked about, as against one it answered as not there (a plain
 * Error). A guard reads a path that is not there as having nothing to reach, and reads this one as unjudged: it refuses.
 */
export class PathNotAnswered extends Error {}

/**
 * Where a path lands, taking each `..` from the folder the part before it landed in, as the disk does. A resolver may
 * fold a `..` as text before it follows any link (Node's realpathSync does), which would put `<scope>/link/..` back at
 * `<scope>`; so a path is resolved in runs between its `..`, and each `..` is the parent of the real folder before it.
 */
function landing(path: string, resolve: PathResolver): string {
  let at = ''
  let run: string[] = []
  const settle = () => {
    if (run.length > 0) at = resolve(`${at}/${run.join('/')}`)
    run = []
  }
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue
    if (part !== '..') {
      run.push(part)
      continue
    }
    settle()
    at = at.slice(0, at.lastIndexOf('/'))
  }
  settle()
  return at === '' ? resolve('/') : at
}

/**
 * The refusal for a pin by where it lands on disk, which the lexical check above cannot see: a link inside the
 * console's directory that leads out of it, `<dir>/link/..` (folded to `<dir>` as text, the parent of the link's
 * target on disk), a folder that is not there. The scope, the clone folder and the worktrees are resolved with the
 * same resolver as the pin, since a folder is reached by more than one name (macOS keeps /tmp at /private/tmp).
 * A pin or scope it cannot resolve is refused. The clone folder and each worktree are only allowances, so one that is
 * not there is left out (a front with no `fronts/<front>` folder has no clone allowance, and its in-scope pins pass).
 * `paths` are the spellings the disk follows; `front` admits a front's folder.
 *
 * The disk is read when the hook runs, not when git does: a link made earlier on the same line is caught by
 * changesPinWay, and one made by a background job started by an earlier call is not.
 */
function landingRefusal(paths: readonly string[], resolve: PathResolver, scope: string, clone: CloneScope | undefined, worktrees: readonly string[] | undefined, front: boolean): string | undefined {
  let realScope: string
  try {
    realScope = resolve(scope)
  } catch {
    return `Your console's directory (${scope}) cannot be resolved on disk (it is not there, or a link on the way leads nowhere), so no pin in it can be trusted.`
  }
  let realClone: CloneScope | undefined
  try {
    realClone = clone ? { ...clone, home: resolve(clone.home) } : undefined
  } catch {
    realClone = undefined
  }
  const realWorktrees = (worktrees ?? []).flatMap(w => {
    try { return [resolve(w)] } catch { return [] }
  })
  for (const path of paths) {
    let land: string
    try {
      land = landing(path, resolve)
    } catch {
      return `The folder ${path} cannot be resolved on disk (it is not there, or a link on the way leads nowhere), so it does not pin the repo. If this line creates it, create it in a separate command first.`
    }
    if (outsideScope(land, realScope, realClone, realWorktrees) && !(front && isFrontFolder(land, realClone))) {
      return `${path} lands at ${land} on disk, outside your console's directory (${scope}): a link on the way leads out of it.`
    }
  }
  return undefined
}

/**
 * Programs whose operands are only read, printed or created, or that the guard judges on their own line (git, gh):
 * none removes, renames or replaces a folder, so an operand that names the pin or a folder above it is no change.
 * `mkdir` and `touch` make or stamp a folder that is there already; `sed` and `awk` write files, never folders, and
 * count only while they run no program (runsAProgram: awk's `system`, sed's `e`), as xargs does only while the program
 * it runs is one of these.
 */
const FOLDER_SAFE = new Set([...READERS, ...PURE_READERS, 'gh', 'cd', 'echo', 'printf', 'true', 'false', 'test', '[', 'pwd', 'mkdir', 'touch', 'sleep', 'date', 'tee'])

/**
 * Programs that copy or extract into a destination folder: onto the pin itself, or into a folder inside it, they
 * write beneath the folder and leave it where it is (`cp x.txt .`, `rsync -a --delete /out/ <pin>/`, `tar -x -C <pin>`,
 * `unzip -d <pin>`, `ditto src <pin>`, `install -d <pin>`). A folder above the pin is not safe: `rsync --delete` there
 * removes the pin, and an archive extracted there can replace it with a link.
 */
const WRITES_INTO = new Set(['cp', 'install', 'rsync', 'tar', 'unzip', 'ditto'])

/**
 * Programs that can remove, rename or replace a folder: rm, rmdir, unlink, mv, ln (`ln -sfn` over a link), find with an
 * action, and WRITES_INTO above a pin. Their operands the guard cannot read (a variable, a glob that could match the
 * pin, a tilde, a relative path from a cwd it cannot follow) refuse. Any other program with a literal operand on the pin
 * or above it refuses too: an unlisted writer fails closed.
 */
const CHANGES_FOLDERS = new Set(['rm', 'rmdir', 'unlink', 'mv', 'ln', 'find', ...WRITES_INTO])
const FIND_ACTIONS = new Set(['-delete', '-exec', '-execdir', '-ok', '-okdir'])
/** External programs, which run as a child of the shell and cannot move its directory, beside the ones in STAYS. */
const CHILD_PROGRAMS = new Set(['ln', 'rmdir', 'unlink', ...WRITES_INTO])

/**
 * The short option through which a program takes a folder, which may be written fused to its value (`tar -C/x`,
 * `cp -t/x`, `unzip -d/x`, `rsync -T/x`); written as a separate word the value is an ordinary operand already. `cp`,
 * `mv`, `ln` and `install` take `-t` (a target directory), `tar` takes `-C`, `unzip` takes `-d`, `rsync` takes `-T`.
 */
const FUSED_FOLDER_OPTION: Readonly<Record<string, string>> = { tar: 'C', cp: 't', mv: 't', ln: 't', install: 't', unzip: 'd', rsync: 'T' }

/**
 * The words of a command that name paths, from its arguments: every word that is not an option, and the value inside
 * an option word, `--target-directory=/x` and `-C=/x` (the part after the `=`), or `-C/x` fused to the short option
 * the program takes a folder through (FUSED_FOLDER_OPTION). `unparsed` is the first option word left holding a `/` or an
 * `=` that none of that read, or a variable: a path it may carry is one the caller cannot judge.
 */
function operandsOf(name: string, rest: Word[]): { operands: Word[]; unparsed?: string } {
  const operands: Word[] = []
  let unparsed: string | undefined
  const letter = FUSED_FOLDER_OPTION[name]
  for (const w of rest) {
    const t = w.text
    if (!t.startsWith('-') || t === '-' || t === '--') {
      if (!t.startsWith('-')) operands.push(w)
      continue
    }
    const value = /^--?[A-Za-z-]+=(.*)$/s.exec(t)?.[1]
    if (value !== undefined) {
      if (value !== '') operands.push({ ...w, text: value })
      continue
    }
    const at = letter !== undefined && !t.startsWith('--') ? t.indexOf(letter, 1) : -1
    if (at > 0 && at < t.length - 1) {
      operands.push({ ...w, text: t.slice(at + 1) })
      continue
    }
    if (w.dynamic || t.includes('/') || t.includes('=')) unparsed ??= t
  }
  return { operands, unparsed }
}

/**
 * Programs that run another program from the words they are given, so what they do to a folder is not in their own
 * operands: awk (`system`, a pipe, a program file), sed (the `e` command and the `e` flag of `s`), xargs (the command
 * it runs, with names it reads from stdin). Each is folder-safe only while the program it runs is: `awk '{print $1}'`
 * and `sed -n 1,5p` are reads, `awk 'BEGIN{system("ln -s ...")}'` and `echo x | xargs ln -sfn` are not. Returns the
 * word that makes the call one that can run a program, or undefined when it cannot.
 */
const AWK_RUNS = /system\s*\(|\bgetline\b|(^|[^|])\|(?!\|)|@(load|include|namespace)/
const AWK_PROGRAM_OPTION = /^(-f|--file|-i|--include|-l|--load|-E|--exec|-e|--source)/
const SED_E_COMMAND = /(^|[;{}\n])\s*(?:(?:\d+|\$|\/(?:[^/\\]|\\.)*\/)(?:\s*,\s*(?:\d+|\$|\/(?:[^/\\]|\\.)*\/))?\s*)?!?\s*e(?:\s|;|}|$)/
const SED_E_FLAG = /s([^\w\s\\])(?:(?!\1)[^\\]|\\.)*\1(?:(?!\1)[^\\]|\\.)*\1[a-zA-Z0-9]*e/
/** The longest sed or awk program word the checks above read; a longer one is treated as able to run a program. */
const PROGRAM_WORD_LIMIT = 4000
const sedScriptRuns = (script: string) => script.length > PROGRAM_WORD_LIMIT || SED_E_COMMAND.test(script) || SED_E_FLAG.test(script)

/**
 * The word that makes a sed call able to run a program, or undefined. A script is read the same wherever it is written:
 * the first word that is no option, the value of `-e` or `--expression` (as the next word, or attached to the option as
 * `-e1e` and `--expression=...`), and one in a cluster of short options (`-ne`). A script file (`-f`, `--file`, in a
 * cluster as `-nf`) is a program the guard cannot read.
 */
function sedRunsAProgram(rest: readonly Word[]): string | undefined {
  for (const w of rest) {
    const t = w.text
    if (w.dynamic) return t
    if (!t.startsWith('-')) {
      if (sedScriptRuns(t)) return t
    } else if (t.startsWith('--')) {
      if (t === '--file' || t.startsWith('--file=')) return t
      const script = /^--expression=(.*)$/s.exec(t)?.[1]
      if (script !== undefined && sedScriptRuns(script)) return t
    } else {
      // The value of the first option letter that takes one is the rest of the word, or the next word (read above).
      for (let k = 1; k < t.length; k++) {
        const c = t[k] as string
        if (c === 'f') return t
        if (c === 'e') {
          if (sedScriptRuns(t.slice(k + 1))) return t
          break
        }
        if (c === 'i' || c === 'l') break
      }
    }
  }
  return undefined
}

/** xargs options that take their value as the next word. */
const XARGS_VALUED = new Set(['-n', '-I', '-P', '-d', '-s', '-L', '-E', '-a', '-J', '-R', '-S'])
function runsAProgram(name: string, rest: Word[]): string | undefined {
  if (name === 'awk' || name === 'gawk' || name === 'mawk' || name === 'nawk') {
    return rest.find(w => w.dynamic || (w.text.startsWith('-') ? AWK_PROGRAM_OPTION.test(w.text) : w.text.length > PROGRAM_WORD_LIMIT || AWK_RUNS.test(w.text)))?.text
  }
  if (name === 'sed') return sedRunsAProgram(rest)
  if (name === 'xargs') {
    for (let i = 0; i < rest.length; i++) {
      const w = rest[i] as Word
      if (w.text.startsWith('-')) {
        if (XARGS_VALUED.has(w.text)) i++
        continue
      }
      if (w.dynamic || w.glob) return w.text
      const program = baseName(w.text)
      return FOLDER_SAFE.has(program) ? runsAProgram(program, rest.slice(i + 1)) : w.text
    }
  }
  return undefined
}

/**
 * What one line's commands do, worked out once from the first command to the last and kept for every git or gh call on
 * the line (a line of n calls would otherwise be read back to its start by each, which is quadratic in its length):
 * the folder the shell is in as each command starts (`cwds`, undefined where the line's cd cannot be followed), and the
 * commands before a call that could change the folder it is pinned to (`events`, in line order). An event either
 * refuses whatever the pin is (`why`: an operand or option the guard cannot read, a program that runs another), or is
 * an operand a pin can fall under (`path`, as a folded absolute path). Nothing after an event that refuses whatever
 * the pin is can matter, since a call past it is refused there, so the list stops at it.
 */
type PinEvent = { at: number; name: string; text: string } & ({ why: string } | { path: string; meta: boolean; acts: boolean })
type PinWalk = { cwds: (string | undefined)[]; events: PinEvent[]; index?: PinIndex }
/** Each event, by the folder it names, as its place in the walk: the first one that refuses whatever the pin is, the first on the root, and the first for each folder it can be above or on. */
type PinIndex = { why: number; root: number; above: Map<string, number>; onPin: Map<string, number> }
const PIN_WALKS = new WeakMap<Simple[], Map<string, PinWalk>>()

/**
 * The folder one command runs in when `env -C <dir>` (or `--chdir`) starts it there: that folder from `cwd`, or undefined
 * when the folder is a variable or a glob, which the guard cannot follow. The shell itself stays where it was.
 */
function envChdir(s: Simple, cwd: string | undefined): string | undefined {
  const at = s.words.findIndex(w => !w.dynamic && !w.glob && baseName(w.text) === 'env')
  // Only an env that starts the command (after assignments and wrappers) is one: an argument named env is just a word.
  if (at < 0 || !s.words.slice(0, at).every(w => /^[A-Za-z_][A-Za-z0-9_]*\+?=/.test(w.text) || SHELL_KEYWORDS.has(w.text) || WRAPPERS.has(w.text))) return cwd
  for (let k = at + 1; k < s.words.length; k++) {
    const w = s.words[k] as Word
    if (w.text === '-u' || w.text === '-P' || w.text === '-S') {
      k++
      continue
    }
    const attached = /^(?:--chdir=|-C)(.+)$/s.exec(w.text)?.[1]
    if (attached !== undefined) return cdTo(cwd, { ...w, text: attached })
    if (w.text === '-C' || w.text === '--chdir' || /^-[A-Za-z]+C$/.test(w.text)) {
      const to = s.words[k + 1]
      return to ? cdTo(cwd, to) : cwd
    }
    if (!w.text.startsWith('-') && !/^[A-Za-z_][A-Za-z0-9_]*\+?=/.test(w.text)) break
  }
  return cwd
}

function pinWalk(commands: Simple[], scope: string | undefined, start?: string): PinWalk {
  const key = `${scope ?? ''}\0${start ?? ''}`
  const kept = PIN_WALKS.get(commands)?.get(key)
  if (kept) return kept
  const cwds: (string | undefined)[] = []
  const events: PinEvent[] = []
  const compound = commands.some(s => s.sep === '(' || s.sep === ')' || SHELL_KEYWORDS.has(s.words[0]?.text ?? ''))
  let cwd: string | undefined = compound ? undefined : start?.startsWith('/') ? foldPath(start) : scope
  let settled = false
  const stop = (at: number, name: string, text: string, why: string) => {
    events.push({ at, name, text, why })
    settled = true
  }
  for (let j = 0; j < commands.length; j++) {
    const s = commands[j] as Simple
    cwds.push(envChdir(s, cwd))
    const { head, rest } = headOf(s)
    if (!head || head.dynamic || head.glob) continue
    const name = baseName(head.text)
    if (name === 'cd') {
      // Only a plain `cd <dir>` is followed. pushd, popd, cd -P and cd -L leave the folder unknown: pushd +1 rotates a stack
      // the walk does not keep, and -P takes a `..` after a link from the link's target, which the walk folds as text.
      const joined = j === 0 || THEN.has((commands[j - 1] as Simple).sep)
      const to = rest[0]
      cwd = cwd !== undefined && to !== undefined && rest.length === 1 && joined && !['|', '|&', '&'].includes(s.sep) ? cdTo(cwd, to) : undefined
      continue
    }
    const acts = name === 'find' ? rest.some(w => FIND_ACTIONS.has(w.text)) : CHANGES_FOLDERS.has(name)
    const here = cwd
    if (!(staysPut(head) || CHILD_PROGRAMS.has(name) || FOLDER_SAFE.has(name))) cwd = undefined
    if (settled) continue
    const runs = runsAProgram(name, rest)
    if (runs !== undefined) {
      stop(j, name, runs.length > 40 ? `${runs.slice(0, 40)}...` : runs, 'can run another program, which the guard cannot read')
      continue
    }
    if (FOLDER_SAFE.has(name) || name === 'xargs' || (name === 'find' && !acts)) continue
    const { operands, unparsed } = operandsOf(name, rest)
    if (acts && unparsed) {
      stop(j, name, unparsed, 'is an option the guard cannot read (it holds a path or a value it does not parse)')
      continue
    }
    for (const operand of operands) {
      const unread = operand.dynamic || operand.text.startsWith('~')
      const meta = operand.glob ? operand.text.search(/[*?[{]/) : -1
      if (unread) {
        if (acts) stop(j, name, operand.text, 'has an operand the guard cannot read (a variable or a tilde)')
        if (settled) break
        continue
      }
      // A glob names the children of the folder before it: the pin, or one above it, only when that folder is above the pin.
      const literal = meta >= 0 ? operand.text.slice(0, operand.text.slice(0, meta).lastIndexOf('/') + 1) : operand.text
      if (meta >= 0 && operand.text.slice(meta).includes('..')) {
        if (acts) stop(j, name, operand.text, 'has a glob with a .. after it, which the guard cannot read')
        if (settled) break
        continue
      }
      if (!literal.startsWith('/') && here === undefined) {
        if (acts) stop(j, name, operand.text, 'is a relative path from a folder the guard cannot read (it cannot follow the line\'s cd)')
        if (settled) break
        continue
      }
      // A glob over a folder that does not hold the pin is no change to it, whatever the program does.
      if (meta >= 0 && !acts) continue
      events.push({ at: j, name, text: operand.text, path: foldPath(literal.startsWith('/') ? literal : `${here}/${literal}`), meta: meta >= 0, acts })
    }
  }
  const walk = { cwds, events }
  const walks = PIN_WALKS.get(commands) ?? new Map<string, PinWalk>()
  walks.set(key, walk)
  PIN_WALKS.set(commands, walks)
  return walk
}

/**
 * The refusal for a call earlier on a git or gh call's line that changes the folder the call is pinned to, or one
 * above it (`rm -rf A/x && ln -s <out> A/x && git -C A/x commit`): the disk was read before that ran, so what the
 * guard resolved is not what git will find. A folder inside the pin (`rm -rf node_modules && git status`) is no
 * such change. A relative operand is taken from the cwd the line has at that command: `scope` or `start` where the
 * line begins, then each `cd` before it; where that cannot be followed, a relative operand of a folder change refuses.
 * What it does not see: a program the line runs by path (`./swap`), and a background job an earlier call started.
 * The commands before the call are read once for the whole line (pinWalk); this only compares them with the pin.
 */
function changesPinWay(commands: Simple[], index: number, found: Pin, scope: string, start?: string): string | undefined {
  const walk = pinWalk(commands, scope, start)
  const at = pinIndex(walk)
  const spellings = [found.dir, ...found.paths.map(foldPath)]
  // The first event, in line order, that refuses this pin: found from the folders above and on each spelling, not by reading every event.
  let first = Math.min(at.why, at.root)
  for (const p of spellings) {
    first = Math.min(first, at.onPin.get(p) ?? Infinity)
    for (let cut = p.indexOf('/', 1); cut > 0; cut = p.indexOf('/', cut + 1)) first = Math.min(first, at.above.get(p.slice(0, cut)) ?? Infinity)
  }
  const event = walk.events[first]
  if (event === undefined || event.at >= index) return undefined
  if ('why' in event) {
    return `${event.name} ${event.text} ${event.why}, and it runs before your call pinned to ${found.dir} runs, so where that folder lands on disk cannot be judged. Run it as a separate command first.`
  }
  return event.meta
    ? `${event.name} ${event.text} has a glob the guard cannot read, which could match the pin or a folder above it, and it runs before your call pinned to ${found.dir} runs, so where that folder lands on disk cannot be judged. Run it as a separate command first.`
    : `${event.name} ${event.text} changes the folder your call is pinned to (${found.dir}), or one above it, before the call runs, so where it lands on disk cannot be judged. Run it as a separate command first.`
}

/**
 * Indexes a walk's events once, so a call's pin is compared with them by lookup. An event refuses a pin when it is one
 * that refuses whatever the pin is (`why`), when its folder is the root or is above a spelling of the pin (and it is no glob,
 * or it acts), or when it is on a spelling of the pin and is no glob and not a program that writes beneath its folder. The
 * list is in line order, so the lowest place among those is the first event that refuses.
 */
function pinIndex(walk: PinWalk): PinIndex {
  if (walk.index) return walk.index
  const index: PinIndex = { why: Infinity, root: Infinity, above: new Map(), onPin: new Map() }
  walk.events.forEach((event, place) => {
    if ('why' in event) {
      index.why = Math.min(index.why, place)
      return
    }
    if (!event.meta || event.acts) {
      if (event.path === '/') index.root = Math.min(index.root, place)
      else if (!index.above.has(event.path)) index.above.set(event.path, place)
    }
    if (!event.meta && !WRITES_INTO.has(event.name) && !index.onPin.has(event.path)) index.onPin.set(event.path, place)
  })
  walk.index = index
  return index
}

/**
 * The refusal for a call to tools/branch.sh, which runs git fetch and git switch -c inside its --repo. `words` is
 * the command with its head. The script's flags are read only after its own name, since `bash -c "<script> ..." --prove`
 * hands those words to bash; --prove as the value of --repo or --base is that option's value, not the flag.
 */
function branchScriptRefusal(role: Role, words: Word[], scopeDir?: string, clone?: CloneScope, worktrees?: readonly string[], resolve?: PathResolver): string | undefined {
  const at = words.findIndex(w => BRANCH_SH.test(w.text))
  const named = words[at]
  if (!named) return undefined
  const args = words.slice(at + 1)
  const quoted = /\s/.test(named.text)
  if (!quoted && args.some((w, k) => w.text === '--prove' && !['--repo', '--base'].includes(args[k - 1]?.text ?? ''))) return undefined
  if (role !== 'controller') return 'A back-room agent never runs git switch, and tools/branch.sh runs it; report to your Controller instead.'
  if (quoted) return 'tools/branch.sh inside a quoted command line runs with flags the guard cannot read: run it as its own plain command.'
  if (!scopeDir) return undefined
  const scope = foldPath(scopeDir)
  const repos = args.filter(w => w.text === '--repo' || w.text.startsWith('--repo='))
  const value = repos.length === 1 && repos[0]?.text === '--repo' ? args[args.indexOf(repos[0]) + 1] : undefined
  if (!value || value.dynamic || value.glob || !value.text.startsWith('/')) return `Pin tools/branch.sh with one literal absolute path, written \`--repo <path>\`: \`--repo ${scope}\`. Your shell may start in another repo.`
  return outsideScope(foldPath(value.text), scope, clone, worktrees) ?? (resolve ? landingRefusal([value.text], resolve, scope, clone, worktrees, false) : undefined)
}

function gitRefusal(role: Role, rest: Word[], protectedBranches: string[], pin?: string, clone?: CloneScope, unpinned?: string): string | undefined {
  const { at: i, refusal } = gitGlobals(rest)
  if (refusal) return refusal
  const sub = rest[i]
  if (!sub) return undefined
  if (sub.dynamic || sub.glob) return 'The git subcommand must be literal.'
  const name = GIT_COMMAND_OPTIONS.get(sub.text) ?? sub.text
  if (!GIT_ALLOWED[role].has(name)) {
    if (name === 'stash') return role === 'controller' ? 'A Controller never stashes: the tree may hold someone else\'s work. Commit to your branch instead.' : 'A back-room agent never runs git stash; report to your Controller instead.'
    return role === 'controller' ? `git ${name} is not on a Controller's allowlist.` : `A back-room agent never runs git ${name}; report to your Controller instead.`
  }
  if (rest.some((w, k) => w.heredoc && !(k > i && GIT_MESSAGE_SUBS.has(name) && isMessage(rest, k, GIT_MESSAGE)))) {
    return `In git, a $(cat <<'EOF' ... EOF) value stands only as a commit, tag, note or merge message (-m or --message); here it is part of git ${name}'s arguments.`
  }
  const args = rest.slice(i + 1)
  const RUNNERS = ['--exec', '--upload-pack', '--receive-pack', '--ext-diff', '--textconv', '--output', '--open-files-in-pager']
  const runs = args.find(a => {
    const opt = a.text.split('=')[0] ?? ''
    if (name === 'rebase' && (opt === '-x' || /^-[A-Za-z]*x/.test(opt) && !opt.startsWith('--'))) return true
    if (name === 'grep' && /^-[A-Za-z]*O/.test(opt) && !opt.startsWith('--')) return true
    return opt.startsWith('--') && opt.length >= 4 && RUNNERS.some(r => r.startsWith(opt))
  })
  if (runs) return `git ${name} ${runs.text} can run a command or write a file; it is not allowed here.`
  if (name === 'reflog' && args.some(a => ['expire', 'delete'].includes(a.text))) return 'git reflog is read-only here.'
  if (name === 'push') {
    const why = pushRefusal(args, protectedBranches)
    return why ? `A Controller may push only its own feature branch: ${why}.` : undefined
  }
  if (name === 'clone') {
    // Global options can move where a clone reads its config or writes (--bare, --git-dir): only -C pins it.
    const lead = rest.slice(0, i)
    const extra = clone && lead.length > 0 && !(lead.length === 2 && lead[0]?.text === '-C')
    const why = extra ? `git takes no option before clone but -C <dir> (here: ${lead.map(w => w.text).join(' ')})` : cloneRefusal(args, pin, clone, unpinned)
    return why ? `A Controller clones only into a front's folder, one level down (fronts/<front>/<repo>): ${why}.` : undefined
  }
  if (name === 'config' && !args.some(a => ['--get', '--get-all', '--list', '-l', '--get-regexp'].includes(a.text))) return 'git config is read-only here (--get or --list).'
  if (name === 'remote' && args.some(a => ['add', 'set-url', 'rename', 'remove', 'rm', 'set-head', 'prune'].includes(a.text))) return 'git remote is read-only here.'
  return undefined
}

function ghRefusal(rest: Word[]): string | undefined {
  if (rest.some((w, k) => w.heredoc && !isMessage(rest, k, GH_MESSAGE))) return 'In gh, a $(cat <<\'EOF\' ... EOF) value stands only as a --title or --body.'
  const pos: Word[] = []
  for (let i = 0; i < rest.length; i++) {
    const w = rest[i]
    const t = w?.text ?? ''
    if (t === '-R' || t === '--repo') i++
    else if (w && !t.startsWith('-')) pos.push(w)
  }
  const [group, verb] = pos
  if (!group || group.dynamic || verb?.dynamic) return 'The gh subcommand must be literal.'
  if (group.text === 'api') return ghApiRefusal(rest.slice(rest.indexOf(group) + 1))
  const allowed = GH_ALLOWED[group.text]
  if (!allowed) return `gh ${group.text} is not allowed here.`
  if (allowed !== 'any' && (!verb || !allowed.has(verb.text))) {
    if (verb?.text === 'merge') return 'Merging is the founder\'s, never a Controller\'s.'
    if (group.text === 'issue' && (verb?.text === 'delete' || verb?.text === 'transfer')) return `gh issue ${verb.text} is not allowed here: it cannot be undone from this repo.`
    if (group.text === 'auth') return 'gh auth is read-only here (status): switching or logging in changes the account every session on this Mac uses.'
    return `gh ${group.text} ${verb?.text ?? ''} is not allowed here.`
  }
  if (verb && !GH_READ_VERBS.has(verb.text)) {
    if (rest.some(w => w.text.startsWith('--delete-last'))) return `gh ${group.text} ${verb.text} --delete-last is not allowed here: a deleted comment cannot be restored.`
    const NEVER = `gh ${group.text} ${verb.text} names its PR or issue by number or branch here, never by URL: a URL can name another repo.`
    const valued = GH_VALUED[`${group.text} ${verb.text}`] ?? new Set<string>()
    const at = rest.indexOf(verb)
    for (let i = at + 1; i < rest.length; i++) {
      const w = rest[i] as Word
      if (w.text.startsWith('-')) {
        const eq = w.text.indexOf('=')
        const opt = eq > 0 ? w.text.slice(0, eq) : w.text
        // Fail closed: outside body, title and comment text, nothing may link to another repo.
        if (eq > 0 && !GH_TEXT.has(opt) && LINKS_ELSEWHERE.test(w.text.slice(eq + 1))) return NEVER
        if (eq < 0 && valued.has(opt)) {
          const value = rest[++i]
          if (value && !GH_TEXT.has(opt) && LINKS_ELSEWHERE.test(value.text)) return NEVER
        }
        continue
      }
      if (w.dynamic || w.glob || !GH_ITEM.test(w.text)) return NEVER
    }
  }
  return undefined
}

/**
 * The fold the guard applied before the file system's own rules were added, kept verbatim as one view: lower
 * case, `\` to `/`, `//` and `/./` folded, `x/../` collapsed (up to 16 times, never a dot-led segment). A newer
 * view can only add names to a scan, so no line this fold made refused can become allowed.
 */
function legacyFold(p: string): string {
  let s = p.toLowerCase().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/\.\//g, '/')
  for (let k = 0; k < 16 && /\/[^/]+\/\.\.\//.test(s); k++) s = s.replace(/\/[^/.][^/]*\/\.\.\//, '/')
  return s
}

/** Folds one name the way the disk compares names: compatibility forms (a long s is an s, the Kelvin sign a k) and case. */
const foldSegment = (p: string) => p.normalize('NFKC').toLowerCase()

/**
 * The name the disk would open for ONE path. It splits on the raw `/` and `\` and takes the exact segments `.` and
 * `..` as the file system does (empty and `.` segments dropped, each `..` removing the segment before it, no cap),
 * and only then folds each surviving segment, so a compatibility form (a fullwidth solidus, a two-dot leader)
 * never becomes a separator or a dot segment the disk does not see. A leading and a trailing `/` are kept.
 */
export function normalisePath(raw: string): string {
  const s = raw.includes('\\') ? raw.replace(/\\/g, '/') : raw
  const out: string[] = []
  for (const part of s.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..' && out.length > 0 && out[out.length - 1] !== '..') out.pop()
    else out.push(part)
  }
  const kept = s.startsWith('/') ? withoutVolumeAliases(out) : out
  return `${s.startsWith('/') ? '/' : ''}${kept.map(foldSegment).join('/')}${s.endsWith('/') && kept.length > 0 ? '/' : ''}`
}

/**
 * macOS names the same folders more than one way, by the same device and inode: the data volume's own mount
 * (`/System/Volumes/Data/<path>`), the no-follow and resolve-by-flags prefixes (`/.nofollow/<path>`, `/.resolve/<n>/<path>`),
 * and by file id (`/.vol/<device>/<inode>`, which no text names a place by). The first three are the path after them, in any
 * case and in any order or repetition, so the views the task output rule reads drop them; `/.vol` is refused outright.
 */
function withoutVolumeAliases(segs: string[]): string[] {
  let at = 0
  for (;;) {
    const [a, b, c] = [segs[at], segs[at + 1], segs[at + 2]].map(x => (x === undefined ? '' : foldSegment(x)))
    if (a === 'system' && b === 'volumes' && c === 'data') at += 3
    else if (a === '.nofollow') at += 1
    else if (a === '.resolve' && /^[0-9]+$/.test(b as string)) at += 2
    else return at === 0 ? segs : segs.slice(at)
  }
}

/**
 * Where a text is cut into candidates. The cut is for one job: a stray `..` argument (`<name> /../..`) must not
 * climb into the name beside it. It makes no claim about what a path can hold: a quoted or JSON path holds every
 * one of these, and the legacy fold and the whole-input resolution in normaliseText still read such a path whole.
 */
const PATH_BREAK = /[\s'"`;|&<>()=,]+/

/**
 * Free text (a shell line, a tool's JSON) as the views a scan reads, joined by spaces: the legacy fold of the whole
 * text, the text folded as written, the whole text resolved as one path, and each candidate resolved on its
 * own. Every view only adds names, so a scan over the joined text refuses at least what each view refuses alone.
 */
export function normaliseText(text: string): string {
  const folded = foldSegment(text).replace(/\\/g, '/')
  const candidates = text.split(PATH_BREAK).filter(c => c !== '').map(normalisePath).join(' ')
  return [legacyFold(text), folded, normalisePath(text), candidates].join(' ')
}

/**
 * The session keeps one link per background agent at `<session temp folder>/tasks/<id>.output`, and each link resolves
 * into a transcript. Two shapes are the links: any entry under a session temp folder's tasks folder
 * (`/tmp/claude-<uid>/<project>/<session>/tasks`, which `/private/tmp` ends in too), and a `tasks/<name>.output` pair
 * written in any other way (a relative `../tasks/<id>.output` from the scratchpad beside it). The name stops at a
 * quote or a separator, so a longer name (`tasks-old`, `<id>.output.md`) is another file. Read over the views
 * normaliseText builds, which fold case, `..`, `.` and repeated slashes. This is the text rule; a relative word and a path
 * through a link are read by shellReachesTaskOutput and toolReachesTaskOutput, which join it to the folder the line is in
 * and ask the disk where it lands.
 */
const TASK_OUTPUT_LINK = /\/tmp\/claude-[^/\s"'`]+\/[^/\s"'`]+\/[^/\s"'`]+\/tasks(?![\w.-])|(^|[^\w.-])tasks\/[^/\s"'`]+\.output(?![\w.-])/

/** A segment the shell expands: a glob, a brace list or a variable, so the name it opens is not in the text. */
const EXPANDS = /[*?[{$]/
const GLOBS = /[*?[]/

/** The sample names a glob in the uid position is tried against: the uid is not known to the guard, and a task output folder is `claude-<uid>`. */
const UID_SAMPLES = ['501', '0', '1000', '99999'].map(uid => `claude-${uid}`)

/** The names a segment's braces give (`{a,b}x{c,d}` is four), or undefined when it gives too many or the braces do not pair. */
function braceAlternatives(seg: string, budget = { left: 64 }): string[] | undefined {
  const open = seg.indexOf('{')
  if (open < 0) return [seg]
  let depth = 0
  let close = -1
  const cuts: number[] = []
  for (let i = open; i < seg.length && close < 0; i++) {
    const c = seg[i]
    if (c === '{') depth++
    else if (c === '}' && --depth === 0) close = i
    else if (c === ',' && depth === 1) cuts.push(i)
  }
  if (close < 0) return [seg]
  const from = [open + 1, ...cuts.map(c => c + 1)]
  const to = [...cuts, close]
  // A brace with no comma is no list: the shell leaves it as written, and the text after it is read on.
  const options = cuts.length === 0 ? [seg.slice(open, close + 1)] : from.map((f, k) => seg.slice(f, to[k]))
  const out: string[] = []
  for (const option of options) {
    const tail = braceAlternatives(seg.slice(close + 1), budget)
    const head = cuts.length === 0 ? [option] : braceAlternatives(option, budget)
    if (!tail || !head) return undefined
    for (const h of head) for (const t of tail) {
      if (--budget.left < 0) return undefined
      out.push(`${seg.slice(0, open)}${h}${t}`)
    }
  }
  return out
}

/**
 * True when an unquoted word that holds a glob or a brace list can be the ledger's file name: its last segment, each brace
 * name of it, is the name or a pattern that matches it and spells at least six of its characters, so `token-l*.mjs`,
 * `token-ledger.m?s` and `token-{ledger,x}.mjs` are the ledger and `*.mjs` is not.
 */
function globNamesTokenLedger(w: Word): boolean {
  if (!w.glob || w.quoted) return false
  const last = w.text.slice(w.text.lastIndexOf('/') + 1).toLowerCase()
  const names = braceAlternatives(last) ?? [last.replace(/\{[^{}]*\}/g, '*')]
  return names.some(n => TOKEN_LEDGER.test(n) || (GLOBS.test(n) && n.replace(/\[[^\]]*\]|[*?]/g, '').length >= 6 && globMatches(n, TOKEN_LEDGER_NAME)))
}

/** True when a glob (`*`, `?`, a bracket list) matches the name; a pattern it cannot compile matches anything. */
function globMatches(glob: string, name: string): boolean {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i] as string
    if (c === '*') re += '.*'
    else if (c === '?') re += '.'
    else if (c === '[') {
      const end = glob.indexOf(']', i + 2)
      if (end < 0) re += '\\['
      else {
        re += `[${glob[i + 1] === '!' ? '^' : ''}${glob.slice(glob[i + 1] === '!' ? i + 2 : i + 1, end).replace(/\\/g, '\\\\')}]`
        i = end
      }
    } else re += c.replace(/[.+^${}()|\\/]/g, '\\$&')
  }
  try {
    return new RegExp(`^${re}$`, 's').test(name)
  } catch {
    return true
  }
}

/**
 * True when a path segment, as written, can be the name a slot of the session temp folder holds: `private`, `tmp`,
 * `tasks` and a task output's `.output` by name, `uid` for a `claude-<uid>` folder, `*` for any name. A variable can
 * be any name, a brace list is each of its names, and a glob is tried as a pattern.
 */
function segFits(seg: string, slot: string): boolean {
  if (slot === '*' || seg.includes('$')) return true
  const names = braceAlternatives(seg)
  if (names === undefined) return true
  return names.some(name => {
    if (GLOBS.test(name)) {
      if (slot === 'uid') return UID_SAMPLES.some(u => globMatches(name, u))
      if (slot === 'output') {
        const stem = name.slice(0, name.search(GLOBS))
        return [`x.output`, `${stem}.output`, `${stem}x.output`].some(sample => globMatches(name, sample))
      }
      return globMatches(name, slot)
    }
    return slot === 'uid' ? /^claude-[\w-]+$/.test(name) : slot === 'output' ? name.endsWith('.output') : name === slot
  })
}

/** The slots of a session temp folder's task output links, from the root: the system temp folder (by either name), `claude-<uid>`, a project, a session, `tasks`, one link. */
const TEMP_SLOTS: readonly (readonly string[])[] = [['private', 'tmp', 'uid', '*', '*', 'tasks', 'output'], ['tmp', 'uid', '*', '*', 'tasks', 'output']]

/** True when the first `upTo` segments of a path (all of them when it is shorter) can each be the slot at that place. */
const slotsFit = (segs: readonly string[], slots: readonly string[], upTo: number) => segs.every((seg, i) => i >= upTo || segFits(seg, slots[i] as string))

/** True when a segment holds a character that is neither a glob, a brace, a variable nor a comma, so it names something of its own (`t?p` does, `*` and `$T` do not). */
const hasLiteral = (seg: string) => /[^*?[\]{}$,]/.test(seg)

/**
 * The places a path may start the session temp shape, other than the root. A glob, brace or variable before the shape
 * (`/S*\/Volumes/Data/private/tmp/...`, a macOS name of the temp folder the text rules do not fold) hides where the
 * temp folder starts, so the shape is looked for from each segment on, when a segment before it expands. It must open with
 * a segment that names something of its own and fits the slot (`private` or `tmp`), so a bare glob after another glob
 * (`src/*\/*`) is not taken for it.
 */
function shapeStarts(segs: readonly string[], slots: readonly string[]): number[] {
  const first = slots[0] as string
  const out: number[] = []
  for (let i = 1; i < segs.length; i++) {
    if (segs.slice(0, i).some(seg => EXPANDS.test(seg)) && hasLiteral(segs[i] as string) && segFits(segs[i] as string, first)) out.push(i)
  }
  return out
}

/**
 * True when the segments of an absolute path name, or can name once the shell expands them, the folder holding the task
 * output links or one inside it that holds them: `claude-<uid>`, a project folder, a session folder, or a glob, brace
 * or `$` segment in the folders from the temp folder down to the name directly under the session folder. A segment
 * that is a name no slot can hold (`/usr/*` or `/tmp/*.log`) leaves the path as another folder's. The shape is read from
 * the root, and from a later segment when an expansion before it hides where the temp folder starts (shapeStarts).
 */
function namesLinkFolder(segs: readonly string[], guessed = false): boolean {
  return TEMP_SLOTS.some(slots => {
    const uid = slots.indexOf('uid')
    const from = (rest: readonly string[]) => {
      if (rest.length <= uid || !slotsFit(rest, slots, uid + 3)) return false
      if (rest.length > uid + 3 && !rest.slice(0, uid + 4).some(seg => EXPANDS.test(seg))) return false
      // A guessed path is the temp folder plus a relative word, so a bare glob or variable there is not the uid folder: it must go on to the links' own folder.
      return !guessed || !EXPANDS.test(rest[uid] as string) || (rest.length > uid + 3 && segFits(rest[uid + 3] as string, 'tasks'))
    }
    return from(segs) || shapeStarts(segs, slots).some(i => from(segs.slice(i)))
  })
}

/** The first folders under which the temp folder sits by one of its names, so an expansion right after one of them may reach it. */
const ROOT_FOLDERS = new Set(['system', 'volumes', 'private', 'tmp', '.vol', '.nofollow', '.resolve'])

/** True when the segments of an absolute path name, or can name once expanded, the root, `/private`, `/tmp` or `/private/tmp`: the folders a recursive reader walks down into the links. */
function namesLinkRoot(segs: readonly string[]): boolean {
  // A folder above the temp folder under one of its names (the data volume's own mount, a link to `/` in /Volumes), a folder
  // that is one of those names' first two segments with an expansion in it, or an expansion as the first folder.
  const [a, b] = segs
  if (a !== undefined && EXPANDS.test(a)) return true
  if (a !== undefined && b !== undefined && ROOT_FOLDERS.has(a) && EXPANDS.test(b)) return true
  if (a === 'system' && segs.length <= 2 && (b === undefined || b === 'volumes')) return true
  if (a === 'volumes' && segs.length <= 2) return true
  return TEMP_SLOTS.some(slots => {
    const uid = slots.indexOf('uid')
    const folder = (rest: readonly string[]) => rest.length <= uid && slotsFit(rest, slots, rest.length)
    // After an expansion that hides where the temp folder starts, only a path that ends in a `tmp` of its own names it.
    const hidden = shapeStarts(segs, slots).some(i => {
      const rest = segs.slice(i)
      return folder(rest) && hasLiteral(rest[rest.length - 1] as string) && segFits(rest[rest.length - 1] as string, 'tmp')
    })
    return folder(segs) || hidden
  })
}

/**
 * True when a word that starts with an expansion (`$T/...`, `{a,b}/...`), so the folder it opens in is not in the
 * text, ends in the shape of the links below the uid: `claude-<x>/<a>/<b>/tasks`, or `<a>/<b>/tasks/<name>.output`,
 * with a glob or variable allowed for any name.
 */
function expandedHeadReachesLinks(segs: readonly string[]): boolean {
  if (segs.length === 0 || !EXPANDS.test(segs[0] as string)) return false
  for (let i = 0; i < segs.length; i++) {
    const at = (k: number, slot: string) => i + k < segs.length && segFits(segs[i + k] as string, slot)
    if (at(0, 'uid') && at(1, '*') && at(2, '*') && at(3, 'tasks')) return true
    if (at(0, '*') && at(1, '*') && at(2, 'tasks') && at(3, 'output')) return true
  }
  return false
}

/** The names a word may be read as: cut at the usual separators, and cut again at only the ones a path never holds, so a brace list (`{tmp,x}`) is whole in one of them. */
const WHOLE_BREAK = /[\s'"`;|&<>()]+/
function pathCandidates(text: string): string[] {
  const cut = text.split(PATH_BREAK)
  // Only a brace list holds a comma or an `=` that the cut above would split a name at.
  if (!text.includes('{')) return cut
  return [...cut, ...text.split(WHOLE_BREAK).map(c => c.replace(/^(?:[A-Za-z_]\w*|--?[\w-]+)=/, ''))]
}

/**
 * True when the first folder of an absolute path is, or can expand to, `.vol` (`/.vol`, `/{.vol,x}`, `/.v?l`, `/.vo[l]`,
 * `/$V`): a name that starts with a literal dot and holds an expansion could be it, and so could a bare variable. The
 * shell expands these where the text shows no `.vol`. A bare `*` does not match a dot name, so `/*` is not one.
 */
function firstSegmentCanBeVol(first: string): boolean {
  const names = braceAlternatives(first) ?? [first]
  return names.some(name => foldSegment(name) === '.vol' || name.startsWith('$') || (name.startsWith('.') && name.length > 1 && EXPANDS.test(name.slice(1))))
}

/**
 * True when a word names a session temp folder and leaves the task output links to the shell: the folder itself
 * (`/tmp/claude-<uid>`, a project folder or a session folder under it, which a recursive reader, a copy or an archive
 * walks into the links), or a glob, brace or `$` segment in a folder name from the temp folder down to the name directly
 * under the session folder (`<session>/*`, `<session>/ta*`, `/private/tm?/claude-<uid>/*`, `/private/{tmp,x}/...`),
 * or an expansion at the start of a word whose tail is the shape of the links (`$T/claude-<uid>/<a>/<b>/tasks`).
 * A name under the scratchpad, or the scratchpad itself, is another path. A `guessed` path is a relative word joined to
 * the temp folder because the folder the shell is in is not known, and is read for the links by their own shape.
 */
function namesSessionTemp(text: string, guessed = false): boolean {
  return pathCandidates(text).some(c => {
    const n = normalisePath(c)
    const segs = n.split('/').filter(x => x !== '')
    // A path by file id (`/.vol/<device>/<inode>`) is no place the text can name, so a fleet agent may not name one.
    if (n.startsWith('/') && segs[0] !== undefined && firstSegmentCanBeVol(segs[0])) return true
    return n.startsWith('/') ? namesLinkFolder(segs, guessed) : expandedHeadReachesLinks(segs)
  })
}

/**
 * True when a path is the root, `/private`, `/tmp` or `/private/tmp`, spelled out or by an expansion that can be one of
 * them, which a reader that walks down into links (rg, find, grep -r), a copier or an archiver follows into the
 * session temp folder's links. Named by an ordinary reader (ls, cat) it is only a folder.
 */
function namesTempRoot(text: string): boolean {
  const n = normalisePath(text)
  return n.startsWith('/') && namesLinkRoot(n.split('/').filter(x => x !== ''))
}

/** The full check: the task output link pattern over every view of the text, and the session temp folder shapes. */
export function taskOutputInViews(text: string, guessed = false): boolean {
  return TASK_OUTPUT_LINK.test(normaliseText(text)) || namesSessionTemp(text, guessed)
}

/** Any character outside ASCII, or a `/` or `\`: the only texts that can fold to a path (a fullwidth solidus is `/` after NFKC). */
const COULD_HOLD_PATH = /[^\x00-\x2e\x30-\x5b\x5d-\x7f]/

/** True when the text spells one of the session's task output links (a view only ever adds names to the scan). */
export function mentionsTaskOutput(text: string): boolean {
  // Plain ASCII with no separator has no `/` in any view, and every link and temp folder shape needs one: it is a name, not a path.
  if (!COULD_HOLD_PATH.test(text)) return false
  return taskOutputInViews(text)
}

/**
 * The words of a git or gh call that stand as a message: the value of -m or --message (git commit, tag, notes,
 * merge), of -b, -t, --body or --title (gh), as the next word or attached (-mTEXT, --message=TEXT). A message is
 * prose a person wrote, never a path the tool opens, so it can name a link as a commit message names any file.
 * Bundled flags before the m (`-Fm`) and `--body-file` are not messages.
 */
function messageWords(s: Simple): Word[] {
  const { head, rest } = headOf(s)
  const name = baseName(head?.text ?? '')
  const pick = (from: number, option: MessageOption, attached: RegExp) => rest.filter((w, k) => {
    if (k < from) return false
    if (w.heredoc) return isMessage(rest, k, option)
    const prev = rest[k - 1]
    return (prev !== undefined && !prev.dynamic && option.next.test(prev.text)) || attached.test(w.text)
  })
  if (name === 'gh') return pick(0, GH_MESSAGE, /^(--body|--title)=./)
  if (name !== 'git') return []
  const { at, refusal } = gitGlobals(rest)
  const sub = rest[at]
  if (refusal || !sub || sub.dynamic || sub.glob || !GIT_MESSAGE_SUBS.has(sub.text)) return []
  return pick(at + 1, GIT_MESSAGE, /^(-m|--message=)./)
}

/** The line with each message cut out, or the whole line when a message is not found exactly once in it. */
function withoutMessages(command: string, said: Word[]): string {
  let out = command
  for (const w of said) {
    // An attached message (-m"text") has a quote between its option and its text in the line, so the text alone is cut.
    const t = w.heredoc ? w.body ?? '' : out.includes(w.text) ? w.text : w.text.replace(/^(-m|--message=|--body=|--title=)/, '')
    if (t === '') continue
    if (out.split(t).length !== 2) return command
    out = out.replace(t, () => ' ')
  }
  return out
}

/** Why a fleet agent may not read or write a task output link: the harness hands the result over itself. */
const TASK_OUTPUT_REFUSAL = 'The session\'s task output links reach other agents\' transcripts, so fleet agents do not read or write them: a background agent\'s results arrive by notification.'

/** Where a relative word may start when the folder the shell is in cannot be followed: the system temp folder, by both its names. */
const TEMP_BASES = ['/private/tmp', '/tmp']

/**
 * The absolute paths a word names: itself when it is absolute, else from the folder the shell is in (`cwd`), else, when
 * `guess` is set, from each place a relative path could reach the session temp folders. The value after the `=` of an option word
 * (`--dir=x`) is the path; any other option word and a tilde path name nothing the guard can place.
 */
function spelledPaths(text: string, cwd: string | undefined, guess = true): string[] {
  const value = text.startsWith('-') ? /^--?[A-Za-z-]+=(.*)$/s.exec(text)?.[1] ?? '' : text
  if (value === '' || value.startsWith('~')) return []
  if (value.startsWith('/')) return [value]
  if (cwd !== undefined) return [`${cwd}/${value}`]
  return guess ? TEMP_BASES.map(b => `${b}/${value}`) : []
}

/**
 * How a path is read for the task output links: as written (`known`), as a relative word joined to the temp folder
 * because the shell's folder is not known (`guessed`), or as written and also as the root, `/private`, `/tmp` and
 * `/private/tmp` (`wide`), which a reader walking down into links, a copier, an archiver or a link maker takes as the
 * folder holding them.
 */
type Reach = 'known' | 'guessed' | 'wide'

/** True when a path holds the task output links by its text. */
const holdsLinks = (path: string, how: Reach) => taskOutputInViews(path, how === 'guessed') || (how === 'wide' && namesTempRoot(path))

/**
 * True when an absolute path, which may hold a glob, leads into the task output links once the links on its way are
 * followed on disk: the part before its first glob, brace or `$` segment is resolved (taking each `..` from the real
 * folder before it) and the rest is read after it, so `<link to the temp folder>/claude-<uid>/<glob>/<glob>/tasks` is the
 * links' folder. A last name that is not there leaves the folder holding it to be resolved, which still holds a link
 * on the way; a path that leads nowhere has nothing to reach. A path the resolver was never answered for (PathNotAnswered)
 * is not a path that leads nowhere: it is unjudged, and counts as reaching them.
 */
function linkReachesTaskOutput(abs: string, resolve: PathResolver, how: Reach): boolean {
  const parts = abs.split('/')
  const open = parts.findIndex(p => EXPANDS.test(p))
  const prefix = (open < 0 ? parts : parts.slice(0, open)).join('/') || '/'
  const rest = open < 0 ? '' : `/${parts.slice(open).join('/')}`
  let land: string | undefined
  try {
    land = landing(prefix, resolve)
  } catch (e) {
    if (e instanceof PathNotAnswered) return true
    const cut = prefix.lastIndexOf('/')
    const leaf = prefix.slice(cut + 1)
    if (cut > 0 && leaf !== '..' && leaf !== '.') {
      try {
        land = `${landing(prefix.slice(0, cut), resolve)}/${leaf}`
      } catch (again) {
        if (again instanceof PathNotAnswered) return true
        /* the folder is not there either */
      }
    }
  }
  return land !== undefined && holdsLinks(`${land}${rest}`, how)
}

/**
 * True when one of these absolute paths is a task output link, by its text or by where it lands on disk. The disk
 * is asked only when a resolver is given, and a path is judged once however often a line spells it.
 */
function reachesTaskOutput(paths: Iterable<string>, resolve: PathResolver | undefined, seen: Map<string, boolean>, how: Reach = 'known'): boolean {
  for (const abs of paths) {
    const key = `${how}${abs}`
    let hit = seen.get(key)
    if (hit === undefined) {
      hit = holdsLinks(abs, how) || (resolve !== undefined && linkReachesTaskOutput(abs, resolve, how))
      seen.set(key, hit)
    }
    if (hit) return true
  }
  return false
}

/**
 * Programs that walk down into the links under a folder they are given (find, rg, grep -r, ls -R), copy it, archive it or
 * make a link to it (ln, mv, install), so a call that names the root, `/private`, `/tmp` or `/private/tmp` to one of
 * them reaches the session temp folder's links as a call that names that folder does. The grep family and ls walk only
 * with a recursion option, and the rest always do.
 */
const LINK_WALKERS = new Set(['find', 'fd', 'fdfind', 'rg', 'ag', 'ack', 'tree', 'cp', 'rsync', 'tar', 'bsdtar', 'gtar', 'zip', '7z', '7za', '7zr', 'ditto', 'pax', 'scp', 'ln', 'gln', 'mv', 'install'])
const GREP_FAMILY = new Set(['grep', 'egrep', 'fgrep'])
/** Programs that walk down a folder only when given a recursion option (-r, -R, --recursive). */
const RECURSE_WITH_OPTION = new Set([...GREP_FAMILY, 'diff', 'gzip', 'gunzip'])
function walksIntoLinks(name: string, rest: readonly Word[]): boolean {
  if (RECURSE_WITH_OPTION.has(name)) return rest.some(w => /^-[A-Za-z0-9]*[rR][A-Za-z0-9]*$/.test(w.text) || /^--(dereference-)?recursive$/.test(w.text) || w.text === '--directories=recurse' || w.text === 'recurse')
  if (name === 'ls') return rest.some(w => /^-[A-Za-z0-9]*R[A-Za-z0-9]*$/.test(w.text) || w.text === '--recursive')
  return LINK_WALKERS.has(name)
}

/** The folder fused to the short option a program takes one through (`-C/x` for tar, `-t/x` for cp), or undefined. */
function fusedFolder(name: string, word: string): string | undefined {
  const letter = FUSED_FOLDER_OPTION[name === 'bsdtar' || name === 'gtar' ? 'tar' : name === 'gln' ? 'ln' : name]
  const at = letter !== undefined && word.startsWith('-') && !word.startsWith('--') ? word.indexOf(letter, 1) : -1
  return at > 0 && at < word.length - 1 ? word.slice(at + 1) : undefined
}

/** True when a walking call names no folder to walk and so walks the one the shell is in: `find` with no path, `rg PATTERN`, `tree`, `ls -R`. */
function walksTheCwd(name: string, rest: readonly Word[]): boolean {
  const operands = rest.filter(w => !w.text.startsWith('-'))
  if (name === 'find') return rest[0] === undefined || /^[-(!]/.test(rest[0].text)
  if (name === 'tree' || name === 'ls') return operands.length === 0
  return ['rg', 'fd', 'fdfind', 'ag', 'ack', ...GREP_FAMILY].includes(name) && operands.length <= 1
}

/**
 * Where a link's source may lead when a program makes or moves one: a symbolic link keeps its source as written and the
 * disk reads it from the folder the link is in, so a relative source is read from the folder of each other operand as
 * well as from the shell's.
 */
function linkSourceSpellings(rest: readonly Word[], cwd: string | undefined): string[] {
  const operands = rest.filter(w => !w.text.startsWith('-'))
  const places = operands.flatMap(o => spelledPaths(o.text, cwd, false)).flatMap(o => [o, o.slice(0, o.lastIndexOf('/')) || '/'])
  return operands.filter(o => !o.text.startsWith('/') && !o.text.startsWith('~')).flatMap(o => places.map(p => `${p}/${o.text}`))
}

/**
 * True when a word of a shell line reaches a task output link by a spelling the text of the word alone does not show:
 * a relative path from the folder the shell is in at that command (`cwds`, from pinWalk: `cd /private/tmp && cat
 * claude-<uid>/<glob>/<glob>/tasks/<glob>`), or a path through a link (`resolve`). A command's own name and a message of a version control call are
 * not paths. Where the folder cannot be followed a relative word is also read from the system temp folder. A program that
 * walks into links, copies, archives or makes a link (walksIntoLinks) is also refused for naming the root, `/private`,
 * `/tmp` or `/private/tmp`, by text or by where it lands, and for walking the folder the shell is in when that is one of
 * them; a relative word it names from a folder the guard cannot follow is not read as the temp root. A link made on the
 * line is judged by its source, since the disk is asked before the line's own `ln` runs, and an `ln` whose operand is a
 * variable cannot be judged at all.
 */
function shellReachesTaskOutput(commands: Simple[], said: ReadonlySet<Word>, cwds: readonly (string | undefined)[], resolve?: PathResolver): boolean {
  const seen = new Map<string, boolean>()
  for (let j = 0; j < commands.length; j++) {
    const s = commands[j] as Simple
    const { head, rest } = headOf(s)
    const name = head && !head.dynamic && !head.glob ? baseName(head.text) : ''
    const cwd = cwds[j]
    // A folder change the walk does not follow (pushd, cd -P, cd -L, a cd after `||` or in a pipe or subshell) leaves the next
    // commands with no folder, so where it goes is judged as a walker's root is: the temp roots and what is above them are refused.
    const unfollowed = name === 'pushd' || (name === 'cd' && j + 1 < commands.length && cwds[j + 1] === undefined)
    const walks = unfollowed || walksIntoLinks(name, rest)
    const links = name === 'ln' || name === 'gln'
    if (links && rest.some(w => w.dynamic)) return true
    for (const w of [...s.words, ...s.redirects]) {
      if (w === head || w.heredoc || said.has(w)) continue
      if (walks && reachesTaskOutput(spelledPaths(w.text, cwd, false), resolve, seen, 'wide')) return true
      // A folder fused to its short option (`tar -C/private/tmp`, `cp -t/x`) is a word the line above reads as an option.
      const fused = walks ? fusedFolder(name, w.text) : undefined
      if (fused !== undefined && reachesTaskOutput(spelledPaths(fused, cwd, false), resolve, seen, 'wide')) return true
      if (reachesTaskOutput(spelledPaths(w.text, cwd), resolve, seen, cwd !== undefined || w.text.startsWith('/') ? 'known' : 'guessed')) return true
    }
    if (walks && cwd !== undefined && walksTheCwd(name, rest) && reachesTaskOutput([cwd], resolve, seen, 'wide')) return true
    if (links && reachesTaskOutput(linkSourceSpellings(rest, cwd), resolve, seen, 'wide')) return true
  }
  return false
}

/**
 * The same for a tool's input: the path it acts on (`file_path`, `path`, `notebook_path`), as written, from `base` (the
 * folder the agent is in) and through links, and a Glob's `pattern` or a Grep's `glob` taken from that path. The text
 * a tool carries (an Edit's new text, a Write's content) is not a path it opens, so it is not read here.
 */
function toolReachesTaskOutput(tool: string, args: Record<string, unknown>, from: string | undefined, resolve?: PathResolver): boolean {
  const base = from?.startsWith('/') ? foldPath(from) : undefined
  const text = (key: string) => (typeof args[key] === 'string' ? [args[key] as string] : [])
  const roots = [...text('file_path'), ...text('path'), ...text('notebook_path')]
  const rels = tool === 'Glob' ? text('pattern') : tool === 'Grep' ? text('glob') : []
  const where = roots.flatMap(r => spelledPaths(r, base))
  const paths = [...roots, ...where]
  for (const rel of rels) {
    if (rel.startsWith('/')) paths.push(rel)
    else if (where.length > 0) paths.push(...where.map(r => `${r}/${rel}`))
    else paths.push(...spelledPaths(rel, base))
  }
  return reachesTaskOutput(paths, resolve, new Map())
}

export function mentionsFlightFile(text: string): boolean {
  const n = normaliseText(text)
  return FLIGHT_ONLY_FILES.some(f => n.includes(f)) || /_command\/(daily|trackers|fleet)\b/.test(n)
}

/** True for a file path only Flight writes. */
export function isFlightOnly(path: string): boolean {
  // The legacy fold and the resolver are two views; either one naming the file is enough.
  return [legacyFold(path), normalisePath(path)].some(n => {
    const bare = n.endsWith('/') ? n.slice(0, -1) : n
    return FLIGHT_ONLY_FILES.some(f => bare === f || bare.endsWith(`/${f}`)) || /(^|\/)_command\/fleet\//.test(n)
  })
}

/** Folds `a/./b`, `a//b` and `a/x/../b`, keeping case (paths on disk; normalisePath lower-cases for matching). */
function foldPath(p: string): string {
  const out: string[] = []
  for (const part of p.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return `/${out.join('/')}`
}

/**
 * Programs that run as a child of the shell and so cannot move its directory. Before a git or gh call
 * on its line, only these keep the shell where it started: any other head (a builtin, a function, an
 * alias, eval, a zsh modifier such as noglob or repeat) might move it, so the start pins nothing after it.
 */
const STAYS = new Set(['git', 'gh', 'echo', 'printf', 'true', 'false', 'test', '[', 'ls', 'cat', 'grep', 'rg', 'head', 'tail', 'wc', 'sort', 'uniq', 'cut', 'tr', 'jq', 'diff', 'stat', 'file', 'find', 'mkdir', 'touch', 'cp', 'mv', 'rm', 'sleep', 'date', 'npm', 'pnpm', 'yarn', 'npx', 'bun', 'tsc'])
/** True for a head that is one of those programs, spelled literally. */
const staysPut = (h: Word) => !h.dynamic && !h.glob && !h.text.includes('/') && STAYS.has(baseName(h.text))
/** Separators after which the next command runs in the same shell once the one before has run. */
const THEN = new Set(['&&', ';', '\n'])

/**
 * The `cd <dir> &&` run directly before a command: only that pins it (anything else may not have run, or ran in a subshell).
 * Each cd is the first word of its command (after `!`, nohup or env it does not move the shell or its failure is lost),
 * and what runs before the first is linked to it by `&&`, `;` or a newline (after `||` it may be skipped).
 */
function cdChain(commands: Simple[], index: number): Word[] {
  const facts = lineFacts(commands)
  const kept = facts.chains.get(index)
  if (kept) return kept
  const run = facts.cdRun[index] ?? 0
  const k = index - 1 - run
  const chain = k >= 0 && !THEN.has((commands[k] as Simple).sep) ? [] : commands.slice(index - run, index).map(c => headOf(c).rest[0] as Word)
  facts.chains.set(index, chain)
  return chain
}

/**
 * What the commands of a line say about where a call on it is pinned, worked out once from the first command to the
 * last and kept for every call (a line of n calls would otherwise be read back to its start by each, which is
 * quadratic in its length). Index i is the call at command i: `cdRun[i]` is how many cds, each linked by `&&`, run
 * directly before it; `anchor[i]` is the nearest cd it hangs on through `&&` and STAYS commands, or -1 (the shape
 * pinOf reads); `moved[i]` is true when a command before it may have moved the shell or handed its words to another
 * program. `chains` and `pins` memoize the cd chain ending at an index and the pin it folds to.
 */
type LineFacts = { cdRun: number[]; anchor: number[]; moved: boolean[]; chains: Map<number, Word[]>; pins: Map<number, Pin | undefined> }
const LINE_FACTS = new WeakMap<Simple[], LineFacts>()

function lineFacts(commands: Simple[]): LineFacts {
  const kept = LINE_FACTS.get(commands)
  if (kept) return kept
  const cdRun: number[] = [0]
  const anchor: number[] = [-1]
  const moved: boolean[] = [false]
  for (let i = 1; i <= commands.length; i++) {
    const prev = commands[i - 1] as Simple
    const { head: h, rest: r } = headOf(prev)
    cdRun.push(prev.sep === '&&' && h !== undefined && h === prev.words[0] && h.text === 'cd' && r.length === 1 ? (cdRun[i - 1] as number) + 1 : 0)
    if (prev.sep !== '&&') anchor.push(-1)
    else if (h?.text === 'cd' && r.length === 1) anchor.push(i - 1)
    else anchor.push(!h || !staysPut(h) || runnerOf(prev) ? -1 : (anchor[i - 1] as number))
    moved.push((moved[i - 1] as boolean) || (h !== undefined && (!staysPut(h) || runnerOf(prev) !== undefined)))
  }
  const facts: LineFacts = { cdRun, anchor, moved, chains: new Map(), pins: new Map() }
  LINE_FACTS.set(commands, facts)
  return facts
}

/** Where a literal `cd <to>` from `dir` lands; undefined for a dynamic, glob or option argument, or a relative one from nowhere known. */
function cdTo(dir: string | undefined, to: Word): string | undefined {
  if (to.dynamic || to.glob || to.text.startsWith('-')) return undefined
  return to.text.startsWith('/') ? foldPath(to.text) : dir === undefined ? undefined : foldPath(`${dir}/${to.text}`)
}

/**
 * The values of the `-C` options among a git call's global options, those before its subcommand (gitGlobals bounds
 * them). A `-C` after the subcommand is that subcommand's own option (`git log -C`, `git commit -C <commit>`),
 * never a pin, and a word that is another global option's value is not one either. A call whose global options
 * gitGlobals refuses has no subcommand to bound them by; gitRefusal refuses it whatever pins it, so its words are
 * all read, which keeps that refusal's own message for it.
 */
function globalCValues(rest: Word[]): Word[] {
  const { at, refusal } = gitGlobals(rest)
  const out: Word[] = []
  for (let i = 0, end = refusal ? rest.length : at; i < end; i++) {
    const t = rest[i]?.text ?? ''
    if (t === '-C') {
      const value = rest[i + 1]
      if (value) out.push(value)
      i++
    } else if (GIT_GLOBAL_VALUED.has(t)) i++
  }
  return out
}

/** True when a cd in a git call's pin chain names a relative path CDPATH can resolve elsewhere (one not led by `.` or `..`). */
function pinFollowsCdpath(commands: Simple[], index: number): boolean {
  const { rest } = headOf(commands[index] as Simple)
  if (globalCValues(rest).length > 0) return false
  return cdChain(commands, index).some(w => !w.text.startsWith('/') && !/^\.\.?(\/|$)/.test(w.text))
}

/**
 * The repo directory a git or gh call is pinned to: `git -C <dir>`, else the
 * last literal `cd` before it on the line (directly, or linked to it by `&&` through
 * STAYS commands only); undefined when nothing pins it.
 * The fleet seeds a Controller's shell at its console's directory and follows it from there; a call it
 * cannot pin is refused, since an unpinned git call can land in the wrong repo. Only a `-C` among git's global
 * options pins it (globalCValues).
 */
export function pinnedDir(commands: Simple[], index: number, start?: string): string | undefined {
  return pinOf(commands, index, start)?.dir
}

/**
 * A pin as text and as the disk reads it: `dir` is the folded folder pinnedDir returns; `paths` are the spellings the
 * disk follows to find it, which a resolver is asked about. A `-C` value goes to git as written, so `a/link/..` is the
 * parent of the link's target there; a cd is folded by the shell first, yet a shell can chase links before it folds,
 * so a cd chain is judged by its folded folder and by the chain as written. The shell's start is judged as it is.
 */
type Pin = { dir: string; paths: string[] }

function pinOf(commands: Simple[], index: number, start?: string): Pin | undefined {
  const target = commands[index]
  if (!target) return undefined
  const { head, rest } = headOf(target)
  if (head && baseName(head.text) === 'git') {
    const values = globalCValues(rest)
    if (values.length > 1) return undefined
    if (rest.some(w => /^--(git-dir|work-tree)/.test(w.text))) return undefined
    const dir = values[0]
    if (dir) return dir.dynamic || dir.glob || !dir.text.startsWith('/') ? undefined : { dir: foldPath(dir.text), paths: [dir.text] }
  }
  const facts = lineFacts(commands)
  let chain = cdChain(commands, index)
  let ends = index
  // A `cd <dir> &&` earlier on the line still pins it when every command between stays in the shell's directory
  // and every link is `&&`: after `;` or a newline the call runs even when the cd failed.
  const hung = facts.anchor[index] ?? -1
  if (chain.length === 0 && hung >= 0) {
    chain = cdChain(commands, hung + 1)
    ends = hung + 1
  }
  // No cd before it: it runs where the shell starts, when the engine says where that is (an absolute
  // path) and nothing earlier on the line can have moved the shell.
  if (chain.length === 0) return start && start.startsWith('/') && !facts.moved[index] ? { dir: foldPath(start), paths: [start] } : undefined
  if (facts.pins.has(ends)) return facts.pins.get(ends)
  let dir: string | undefined
  let written: string | undefined
  for (const to of chain) {
    dir = cdTo(dir, to)
    if (dir === undefined) break
    written = to.text.startsWith('/') ? to.text : `${written}/${to.text}`
  }
  const pin = dir === undefined || written === undefined ? undefined : { dir, paths: [dir, written] }
  facts.pins.set(ends, pin)
  return pin
}

/**
 * Where the shell is once the line has run to completion, from `before`: each literal `cd` run in the
 * shell itself moves it, a relative one resolved against where it is. Undefined when that is unknown:
 * no absolute `before` and no absolute cd, a cd it cannot read (dynamic, glob, option, after `||`, in a
 * pipe or in the background), any head that is neither a literal cd nor a STAYS program (pushd, eval,
 * a function, an alias, a zsh modifier such as noglob), a subshell or a compound command, or a line the
 * tokenizer cannot read.
 */
export function shellAfter(command: string, before: string | undefined): string | undefined {
  const { commands, opaque } = tokenize(command)
  if (opaque || commands.some(s => s.sep === '(' || s.sep === ')' || SHELL_KEYWORDS.has(s.words[0]?.text ?? ''))) return undefined
  let dir = before?.startsWith('/') ? foldPath(before) : undefined
  for (let k = 0; k < commands.length; k++) {
    const s = commands[k] as Simple
    const { head, rest } = headOf(s)
    if (!head || (staysPut(head) && !runnerOf(s))) continue
    // A cd behind a modifier or runner may not move this shell.
    if (runnerOf(s)) return undefined
    if (head.dynamic || head.glob || head.text !== 'cd') return undefined
    const to = rest[0]
    const joined = k === 0 || THEN.has((commands[k - 1] as Simple).sep)
    if (!to || rest.length !== 1 || !joined || ['|', '|&', '&'].includes(s.sep)) return undefined
    dir = cdTo(dir, to)
    if (dir === undefined) return undefined
  }
  return dir
}

/** The absolute directory a line's own leading `cd <dir> &&` moves the shell to; undefined for any other line. */
export function leadingCd(command: string): string | undefined {
  const { commands, opaque } = tokenize(command)
  const first = commands[0]
  if (opaque || !first || commands.length < 2 || first.sep !== '&&' || first.words.length !== 2 || first.words[0]?.text !== 'cd') return undefined
  const to = first.words[1] as Word
  return to.text.startsWith('/') ? cdTo(undefined, to) : undefined
}

/** True when some git or gh call on the line is pinned by nothing, with `start` as where the shell starts. */
export function unpinnedGitGh(command: string, start?: string): boolean {
  const { commands } = tokenize(command)
  return commands.some((s, k) => ['git', 'gh'].includes(baseName(headOf(s).head?.text ?? '')) && pinnedDir(commands, k, start) === undefined)
}

/** The words that pin a git call: its `-C` value, else the `cd` chain run directly before it. */
function pinWords(commands: Simple[], index: number): Word[] {
  const { rest } = headOf(commands[index] as Simple)
  const [value] = globalCValues(rest)
  return value ? [value] : cdChain(commands, index)
}

/** True when a git call's subcommand, past its global options, is a literal `clone`. */
function isClone(rest: Word[]): boolean {
  const { at, refusal } = gitGlobals(rest)
  const sub = rest[at]
  return refusal === undefined && sub !== undefined && !sub.dynamic && !sub.glob && sub.text === 'clone'
}

/**
 * The refusal for a shell command run by a fleet role, if any. `start` is the directory the engine says
 * the shell starts in, which pins a git or gh call with no cd before it (the engine drops a leading cd to it).
 * `shellDir` is where the fleet follows the shell to when no call pins it: it is read only to place a relative word,
 * never to pin a git or gh call, which is refused unless the call pins itself.
 */
export function shellRefusal(role: Role, command: string, protectedBranches: string[], scopeDir?: string, clone?: CloneScope, start?: string, worktrees?: readonly string[], resolve?: PathResolver, shellDir?: string): string | undefined {
  if (APP_HOME.test(command)) return APP_HOME_REFUSAL
  // The share list opens a file to the phone; adding to it is the founder's or Flight's (/share).
  if (/\bshare\.mjs\b/.test(command)) return 'Sharing a file with the phone is the founder\'s or Flight\'s (/share <path>); put the file under "for you to do:" if it should be shared.'
  if (/_command\/fleet\b/.test(normaliseText(command)) || /\.claude[^/\s]*\/projects\b/.test(command)) return TRANSCRIPT_REFUSAL
  const parsed = tokenize(command)
  // A git or gh message is prose: the line and the words are read without it. Every other word, a heredoc body and a comment are read whole.
  const messages = parsed.commands.flatMap(messageWords)
  const said = new Set(messages)
  // The ledger is named as share.mjs is, but a message may name the file (a commit about it), and a quote may split the name.
  if (TOKEN_LEDGER.test(withoutMessages(command, messages)) || parsed.commands.some(s => [...s.words, ...s.redirects].some(w => !said.has(w) && (TOKEN_LEDGER.test(w.text) || globNamesTokenLedger(w))))) return TOKEN_LEDGER_REFUSAL
  if (mentionsTaskOutput(withoutMessages(command, messages))) return TASK_OUTPUT_REFUSAL
  if (parsed.commands.some(s => [...s.words, ...s.redirects].some(w => APP_HOME.test(w.text)))) return APP_HOME_REFUSAL
  // A quote inside a name (ta''sks) leaves no literal text; the parsed word is what the shell opens.
  if (parsed.commands.some(s => [...s.words, ...s.redirects].some(w => !said.has(w) && mentionsTaskOutput(w.text)))) return TASK_OUTPUT_REFUSAL
  // The Bash tool's shell is zsh: its $=X, $^X, ${=X} and =cmd expand to words the guard would read as text.
  // A quote-spelled name (g''it) runs git with no literal "git" in the text, so gate on the parsed head too.
  const runsGitGh = parsed.commands.some(s => ['git', 'gh'].includes(baseName(headOf(s).head?.text ?? ''))) || /\b(git|gh)\b/i.test(command)
  if (!parsed.opaque && parsed.unread.length && runsGitGh) {
    const names = [...new Set(parsed.unread)]
    return `${names.join(', ')} ${names.length > 1 ? 'are shell expansions' : 'is a shell expansion'} the guard cannot read: on a line that runs git or gh, write the value literally, in single quotes, or as a plain $NAME or \${NAME}.`
  }
  // A heredoc read by an interpreter is a program: its words are checked like the command line's.
  const bodiesRun = parsed.bodies.length > 0 && parsed.commands.some(s => INTERPRETER.test(baseName(headOf(s).head?.text ?? '')) || baseName(runnerOf(s)?.text ?? '') === 'exec' || stringRunnerOf(s) !== undefined)
  if (bodiesRun) {
    for (const body of parsed.bodies) {
      if (APP_HOME.test(body) || tokenize(body).commands.some(s => [...s.words, ...s.redirects].some(w => APP_HOME.test(w.text)))) return APP_HOME_REFUSAL
      if (tokenize(body).commands.some(s => [...s.words, ...s.redirects].some(w => mentionsTaskOutput(w.text)))) return TASK_OUTPUT_REFUSAL
    }
  }
  const namesApp = commandNamesAppPort(command, parsed, bodiesRun)
  if (parsed.opaque) return 'Commands run plainly here: no $(...), backticks, <(...), heredocs that expand, or a heredoc delimiter other than one plain word, bare or wholly quoted (a commit message may use $(cat <<\'EOF\' ... EOF)).'
  const rawMentionsGit = /\b(git|gh)\b/i.test(command)
  const rawMentionsBranchSh = RAW_BRANCH_SH.test(command) || parsed.commands.some(c => c.words.some(w => BRANCH_SH.test(w.text)))
  // Read once: the text is the same for every command, and a scan of it inside the loop below costs its whole length per command.
  const readsEnviron = /\/proc\/[^/\s]+\/environ/.test(command)
  const scanned: string[] = []
  for (const s of parsed.commands) {
    const { head, rest } = headOf(s)
    const name = baseName(head?.text ?? '')
    const isCommit = name === 'git' && rest.some(w => w.text === 'commit')
    if (!isCommit) scanned.push(...s.words.map(w => w.text), ...s.redirects.map(w => w.text))
    else scanned.push(...s.redirects.map(w => w.text))
    // A heredoc value is checked by what it holds, except in git and gh, where it stands only as a message.
    if (name !== 'git' && name !== 'gh') scanned.push(...[...s.words, ...s.redirects].flatMap(w => w.body ?? []))
  }
  if (mentionsFlightFile(scanned.join(' '))) {
    const pureRead = parsed.commands.every(s => {
      const { head, rest } = headOf(s)
      const name = head ? baseName(head.text) : ''
      // An output redirect can write; an input redirect only reads, so it disqualifies a reader only when its own target is a Flight-only file.
      if (s.redirects.some(w => w.out || mentionsFlightFile(w.text)) || head?.dynamic || head?.glob) return false
      // A runner (arch, watch, script and the like) runs its program with arguments the guard does not read as a reader's.
      if (runnerOf(s)) return false
      // A command that names a Flight-only file must be one that cannot write or run a program; the rest of a pipeline need only be a reader.
      const namesFlight = [...s.words, ...s.redirects].some(w => mentionsFlightFile(w.text))
      if (!(namesFlight ? PURE_READERS : READERS).has(name)) return false
      // A NAME=value before the command (bare or after env) can point a reader at a config that runs a program (RIPGREP_CONFIG_PATH).
      const prefixed = head !== undefined && s.words.slice(0, s.words.indexOf(head)).some(w => /^[A-Za-z_][A-Za-z0-9_]*\+?=/.test(w.text))
      if (prefixed && (namesFlight || name === 'rg')) return false
      // awk takes the name of a file to write or a command to run from its input, which the guard never sees, so no awk stage is a read on this line.
      if (name === 'awk') return false
      if (name === 'rg') return !rest.some(w => RG_RUNS_PROGRAM.test(w.text))
      if (name === 'git') return rest.some(w => ['log', 'show', 'diff', 'blame', 'status'].includes(w.text)) && !rest.some(w => w.text.startsWith('--output'))
      if (name === 'sed') return !rest.some(w => /^(-[A-Za-z]*[iI]|--in-place)/.test(w.text))
      return true
    })
    if (!pureRead) return FLIGHT_REFUSAL
  }
  for (let k = 0; k < parsed.commands.length; k++) {
    const s = parsed.commands[k] as Simple
    const { head, rest } = headOf(s)
    if (s.redirects.some(w => w.heredoc)) return 'A $(cat <<\'EOF\' ... EOF) value never names a redirect target here: write the path itself.'
    // Assignments standing alone last for the rest of the line, and before a command they reach what it
    // runs (CDPATH before cd). Before git or gh any prefix is refused below, with its own reason.
    const prefixed = head !== undefined && ['git', 'gh'].includes(baseName(head.text))
    if (rawMentionsGit && !prefixed && (head ? s.words.slice(0, s.words.indexOf(head)) : s.words).some(w => GIT_LEVER.test(w.text))) return LEVER_REFUSAL
    if (!head) {
      if (s.words.some(w => OPTIONS_ASSIGN.test(w.text))) return `Assigning zsh's options array ${OPTION_REFUSAL}`
      continue
    }
    if (head.dynamic || head.glob) return VARIABLE_COMMAND
    if (/\s/.test(head.text)) return 'A command name with spaces in it (env -S and the like) is not allowed here.'
    const name = baseName(head.text)
    // A runner's program goes through the rules below as its own command. What the runner would have been as the head still
    // holds: git or gh behind it, exec as an interpreter, and a runner that hands its text to sh -c.
    const via = runnerOf(s)
    const viaName = via ? baseName(via.text) : ''
    const afterVia = via ? s.words.slice(s.words.indexOf(via) + 1) : []
    const stringRun = stringRunnerOf(s)
    const lineRunner = stringRun ?? (viaName === 'exec' ? 'exec' : name)
    if (stringRun && afterVia.some(w => w.dynamic || w.glob || /['"\\`$]/.test(w.text))) {
      return `${stringRun} hands its arguments to sh -c, which reads quotes, variables and globs again: write the program and its arguments as plain words.`
    }
    // A function body opens with a brace after the function's name, and the guard reads it as that name's arguments:
    // the first command inside is read here as the command it is.
    const at = s.words.indexOf(head)
    const open = s.words.findIndex((w, i) => i > at && w.text === '{' && !w.quoted)
    if (open >= 0) {
      const inner: Simple = { ...s, words: s.words.slice(open + 1) }
      const { head: innerHead, rest: innerRest } = headOf(inner)
      if (innerHead) {
        if (innerHead.dynamic || innerHead.glob) return VARIABLE_COMMAND
        const innerName = baseName(innerHead.text)
        if (innerName === 'eval') return EVAL_REFUSAL
        const why = shellOptionRefusal(innerName, inner.words.slice(0, inner.words.indexOf(innerHead)), innerRest)
        if (why) return why
      }
    }
    // tools/branch.sh fetches and switches inside its --repo with no git word on the line for the pin below to read,
    // so a call to it is held to what that git call would be, as git's own line rules are (below).
    const words = [head, ...rest]
    const hasScript = words.some(w => BRANCH_SH.test(w.text))
    if (rawMentionsBranchSh && !hasScript && (READS_STDIN.test(name) || RUNS_LINE_PROGRAM.test(name) || stringRun !== undefined || viaName === 'exec')) {
      return `On a line that names tools/branch.sh, ${lineRunner} must name the script itself: a program fed to it on stdin, in a heredoc or by a variable can run the script where its words cannot be read.`
    }
    if (hasScript && (BRANCH_SH.test(head.text) || SCRIPT_RUNNERS.has(name) || via !== undefined || INTERPRETER.test(name) || (rawMentionsBranchSh && !TEXT_ONLY.has(name) && !READERS.has(name)))) {
      const why = branchScriptRefusal(role, words, scopeDir, clone, worktrees, resolve)
      if (why) return why
    }
    if (via && afterVia.some(w => /\b(git|gh)\b/i.test(w.text))) return `git and gh run only at the head of a command, not through ${baseName(via.text)}.`
    const argsNameGit = rest.some(w => /\b(git|gh)\b/i.test(w.text))
    if (argsNameGit && !['git', 'gh'].includes(name) && !TEXT_ONLY.has(name)) return `git and gh run only at the head of a command, not through ${name}.`
    // The same for a heredoc value, whose words the checks above cannot see (find -exec, xargs or eval of one).
    // Behind a runner the value is the runner's argument, whatever program follows it.
    const gate = via ? viaName : name
    if (rawMentionsGit && !['git', 'gh'].includes(gate) && !TEXT_ONLY.has(gate) && (via ? afterVia : rest).some(w => w.heredoc)) {
      return `On a line that names git or gh, a $(cat <<'EOF' ... EOF) value stands only as a git or gh message or as text to print, never as an argument of ${gate}.`
    }
    if (rawMentionsGit && (name === 'source' || name === '.')) return `On a line that names git or gh, ${name} does not run: the file it reads can set variables that redirect git. Run it as a separate command.`
    if (rawMentionsGit && (name === 'xargs' || name === 'eval') && rest.some(w => INTERPRETER.test(baseName(w.text)) || /\b(git|gh)\b/i.test(w.text))) {
      return `git and gh run only as plain commands, never through ${name}.`
    }
    if (rawMentionsGit && viaName === 'exec' && afterVia.some(w => INTERPRETER.test(baseName(w.text)))) return 'git and gh run only as plain commands, never through exec.'
    // eval runs text as a command, and what it runs is a variable's value or a string the guard reads as an argument.
    if (name === 'eval') return EVAL_REFUSAL
    const optionRefusal = shellOptionRefusal(name, s.words.slice(0, s.words.indexOf(head)), rest)
    if (optionRefusal) return optionRefusal
    // Fail closed: on a line that names git or gh, no interpreter runs at all (a pipe, heredoc, -c, /dev/stdin or option can feed it a program).
    if (SETTERS.has(name) && rest.some(w => /^(GH_|GIT_|GITHUB_)/.test(w.text))) return 'Setting GH_*, GIT_* or GITHUB_* variables is not allowed here: they can redirect git and gh in later commands.'
    if (rawMentionsGit && SETTERS.has(name) && rest.some(w => GIT_LEVER.test(w.text) || w.dynamic)) return LEVER_REFUSAL
    if (namesApp) return 'The Mission Control App is the founder\'s: fleet agents never reach it.'
    if ((name === 'ps' && rest.some(w => /^[a-zA-Z]*e[a-zA-Z]*$/.test(w.text) || /^-[A-Za-z]*E/.test(w.text))) || readsEnviron) return 'Reading other processes\' environments is not allowed here.'
    if (name === 'claude') return 'A fleet agent never starts another Claude session: it would run without the fleet guards or budget. Use your back room (the Agent tool) instead.'
    if (rawMentionsGit && (READS_STDIN.test(name) || stringRun !== undefined)) return `git and gh run only as plain commands; ${lineRunner} on the same line is not allowed. Run it as a separate command.`
    if ((name === 'git' || name === 'gh') && s.words.slice(0, s.words.indexOf(head)).some(w => /^[A-Za-z_][A-Za-z0-9_]*\+?=/.test(w.text) || w.text === 'env')) {
      return `${name} runs here with no environment prefix (VAR=... or env): variables like GIT_SSH_COMMAND or GIT_CONFIG_PARAMETERS can redirect it.`
    }
    let pin: string | undefined
    let unpinned: string | undefined
    if (scopeDir && (name === 'git' || name === 'gh')) {
      if (name === 'gh' && rest.some(w => /^-R/.test(w.text) || /^--repo(=|$)/.test(w.text) || (/^-[A-Za-z]+$/.test(w.text) && w.text.includes('R')))) return 'gh -R/--repo is not allowed here: pin the repo with `cd <your repo> && gh ...`.'
      const found = pinOf(parsed.commands, k, start)
      const dir = found?.dir
      const scope = foldPath(scopeDir)
      if (!dir) return `Pin the repo on every ${name} call: \`cd ${scope} && ${name} ...\`${name === 'git' ? ` or \`git -C ${scope} ...\`` : ''}. Your shell may start in another repo.`
      // A Controller's clone may also run from a front's folder, where it lands one level down; nothing else runs there.
      const cloning = role === 'controller' && clone !== undefined && name === 'git' && isClone(rest)
      const outside = outsideScope(dir, scope, role === 'controller' ? clone : undefined, worktrees)
      if (outside && !(cloning && isFrontFolder(dir, clone))) return outside
      // The folder as text is in scope; where it lands on disk must be too (a link, a folder that is not there).
      const moved = resolve && found ? changesPinWay(parsed.commands, k, found, scope, start) : undefined
      if (moved) return moved
      const lands = resolve && found ? landingRefusal(found.paths, resolve, scope, role === 'controller' ? clone : undefined, worktrees, cloning && isFrontFolder(dir, clone)) : undefined
      if (lands) return lands
      pin = dir
      // A clone's pin decides where it writes, and the guard reads it as text while the disk follows links (a
      // cloned repository can hold one). So it must not hang on a cd that CDPATH could resolve elsewhere, step
      // back with `..`, or sit inside a folder a clone may run from rather than be that folder exactly.
      if (cloning) {
        if (pinFollowsCdpath(parsed.commands, k)) unpinned = ''
        else if (pinWords(parsed.commands, k).some(w => w.text.split('/').includes('..'))) unpinned = 'its cd or -C path holds .., which a link could carry elsewhere; '
        else if (dir !== scope && !isFrontFolder(dir, clone)) unpinned = `it runs from ${dir}, a folder inside one a clone may run from, where a link could carry it elsewhere; `
        if (unpinned !== undefined) pin = undefined
      }
    }
    if (name === 'git') {
      const why = gitRefusal(role, rest, protectedBranches, pin, clone, unpinned)
      if (why) return why
    } else if (name === 'gh') {
      const why = ghRefusal(rest)
      if (why) return why
    }
  }
  // Last, so a line refused for another reason is refused with that reason and the disk is asked only about a line that passes the rest.
  // A relative word is read from the folder the shell is in, which the fleet follows (`shellDir`) when the call is not pinned to another.
  if (shellReachesTaskOutput(parsed.commands, said, pinWalk(parsed.commands, scopeDir, start ?? shellDir).cwds, resolve)) return TASK_OUTPUT_REFUSAL
  return undefined
}

/** The Atlassian connector's execute tools, which run a named Jira or Confluence operation, not a shell. */
const ATLASSIAN_EXECUTE = /^mcp__(plugin_atlassian_atlassian|claude_ai_Atlassian_Rovo|claude_ai_Atlassian|atlassian)__(executeRead|executeWrite|executeDestructive)$/
/** Atlassian writes a fleet agent makes itself: reversible tracker writes, by exact operation name. */
const ATLASSIAN_WRITES = new Set(['createJiraIssueLink'])

/** MCP tools that run shell commands are refused for fleet roles: the guard reads Bash only. */
export function isShellLikeTool(tool: string): boolean {
  return tool.startsWith('mcp__') && !ATLASSIAN_EXECUTE.test(tool) && /(shell|exec|terminal|run_?command|run_?code|bash)/i.test(tool)
}

/** Why an Atlassian execute call is refused: reads pass, writes only by name, destructive operations never. */
function atlassianRefusal(tool: string, input: unknown): string | undefined {
  const kind = ATLASSIAN_EXECUTE.exec(tool)?.[2]?.toLowerCase()
  if (!kind) return undefined
  const raw = (input as { name?: unknown } | undefined)?.name
  const name = typeof raw === 'string' ? raw : ''
  // The operation runs by its name whichever execute tool carries it, so a read is judged by its name too.
  if (kind === 'executeread') return /^(get|list|search|lookup|fetch)[A-Z]/.test(name) ? undefined : `${name || 'An unnamed operation'} is not a read (get, list, search, lookup or fetch), so executeRead does not carry it.`
  if (kind === 'executedestructive') return `${name || 'This operation'} is a destructive Jira or Confluence operation, which is the founder's; raise it as a to-do.`
  return ATLASSIAN_WRITES.has(name) ? undefined : `A fleet agent's Atlassian writes through executeWrite are only ${[...ATLASSIAN_WRITES].join(', ')} (an issue link); ${name || 'an unnamed operation'} is not one. Use the Jira tools for issues and comments, or raise it as a to-do.`
}

/**
 * Every key a tool writes a Flight-only file through, in one table. A listed tool is judged by those keys
 * alone; an empty list means the tool carries text only (a brief) and the agent it reaches is guarded when
 * it acts. A tool missing here is scanned whole in toolRefusal, so a new entry can only allow.
 */
const TOOL_PATH_KEYS: Record<string, readonly string[]> = {
  Edit: ['file_path'], Write: ['file_path'], MultiEdit: ['file_path'], NotebookEdit: ['notebook_path'],
  Agent: [], SendMessage: [],
}

/**
 * The refusal for any tool call by a fleet role, if any. `room` is how many agents a Controller's
 * workflow may start, given only while the founder has turned Controller workflows on
 * (/console workflows on); without it a Controller's Workflow call is refused.
 */
export function toolRefusal(role: Role, tool: string, input: unknown, protectedBranches: string[], scopeDir?: string, clone?: CloneScope, start?: string, worktrees?: readonly string[], room?: number, resolve?: PathResolver, shellDir?: string): string | undefined {
  if (tool === 'Workflow') {
    if (role !== 'controller') return 'A back-room agent never runs a workflow; report to your Controller instead.'
    if (room === undefined) return 'Workflows are Flight\'s to run until the founder turns Controller workflows on (/console workflows on); a Controller dispatches its back room with the Agent tool.'
    const checked = workflowCheck(input, room)
    if (checked.refusal) return checked.refusal
  }
  if (isShellLikeTool(tool)) return `${tool} runs shell commands the fleet guard cannot read; use Bash.`
  const atlassian = atlassianRefusal(tool, input)
  if (atlassian) return atlassian
  const args = (input ?? {}) as Record<string, unknown>
  if (typeof args.command === 'string') {
    const why = shellRefusal(role, args.command, protectedBranches, scopeDir, clone, start, worktrees, resolve, shellDir)
    if (why) return why
  }
  const flat = JSON.stringify(input ?? {})
  if (APP_HOME.test(flat)) return APP_HOME_REFUSAL
  if (tool !== 'Bash' && (/_command\/fleet\b/.test(normaliseText(flat)) || /\.claude[^/\\"]*\/projects\b/.test(flat))) return TRANSCRIPT_REFUSAL
  // A tool that acts on a path is judged by that path, as written, from the folder the agent is in, and where it lands
  // on disk; one that carries text only (a brief) is refused wherever its input spells a link.
  const keys = TOOL_PATH_KEYS[tool]
  if (tool !== 'Bash' && toolReachesTaskOutput(tool, args, start ?? scopeDir, resolve)) return TASK_OUTPUT_REFUSAL
  if (tool !== 'Bash' && !(keys && keys.length > 0) && mentionsTaskOutput(flat)) return TASK_OUTPUT_REFUSAL
  // A listed tool is judged by the path it acts on, never by the text it carries (new text, a brief).
  if (keys) {
    for (const key of keys) {
      const value = args[key]
      if (value === undefined) continue
      const judged = typeof value === 'string' ? value : JSON.stringify(value)
      if (typeof value === 'string' ? isFlightOnly(judged) : mentionsFlightFile(judged)) return `${FLIGHT_REFUSAL} (refused: ${judged.slice(0, 160)})`
    }
    return undefined
  }
  // A tool the table does not list keeps the whole-input scan: it may carry a path under a key nobody listed.
  if (!['Read', 'Grep', 'Glob', 'Bash'].includes(tool) && mentionsFlightFile(flat)) return FLIGHT_REFUSAL
  return undefined
}

/**
 * The branches a spoke's base_branch line protects: its first token, plus any
 * branch-shaped token with a slash it names (a deploy-triggering base), never
 * a placeholder like origin/<base>.
 */
export function protectedFromSpoke(baseBranchLine: string | undefined): string[] {
  if (!baseBranchLine) return []
  const value = baseBranchLine.replace(/^["']|["']$/g, '').trim()
  const out = new Set<string>()
  const first = value.split(/[\s,;]+/)[0]
  if (first && /^[A-Za-z0-9._/-]+$/.test(first) && first !== 'N/A') out.add(first)
  for (const m of value.matchAll(/[A-Za-z0-9._-]+\/[A-Za-z0-9._/-]+/g)) {
    const t = m[0]
    if (t !== 'N/A' && !t.startsWith('origin/') && !t.includes('<')) out.add(t)
  }
  return [...out]
}

/** A console as the self-approval check reads it. */
export type FleetSeat = { callSign: string; agentId: string; name: string; status: string }

/**
 * Whether one of the fleet's own sends or spawns may skip the mode's decider, and for which
 * console. Only the founder's console actions raise these, and the auto mode classifier
 * cannot judge a call a plugin raised. A send qualifies only to a staffed console, so the fleet
 * never wakes a Controller it stood down. Anything else returns undefined and is decided as usual.
 */
export function fleetSelfApproval(tool: string, input: unknown, seats: FleetSeat[]): string | undefined {
  const i = (input ?? {}) as Record<string, unknown>
  if (tool === 'SendMessage') {
    const to = i.to
    if (typeof to !== 'string' || to === '') return undefined
    return seats.find(s => s.agentId !== '' && s.agentId === to && holdsSeat(s))?.callSign
  }
  if (tool === 'Agent') {
    if (i.subagent_type !== 'mission-fleet:controller' || typeof i.name !== 'string') return undefined
    return seats.find(s => isStaffing(s) && s.agentId === '' && s.name === i.name)?.callSign
  }
  return undefined
}

/** Console verbs that message or start an agent. From the app they run through Flight, never from the app's own loop. */
const RELAYED = new Set(['staff', 'call', 'dismiss', 'stand-down', 'done', 'tell'])
export function isRelayedVerb(args: string): boolean {
  return RELAYED.has((args.trim().split(/\s+/)[0] ?? '').toLowerCase())
}

/** Splits a trailing app relay code off console args. */
export function splitRelayCode(args: string): { args: string; code?: string } {
  const m = /\s--code\s+([0-9a-f]{32})\s*$/.exec(args)
  return m ? { args: args.slice(0, m.index).trim(), code: m[1] } : { args }
}

export type RelayCodes = Map<string, { args: string; at: number }>
export const RELAY_TTL = 10 * 60_000

/**
 * Spends an app relay code: true only for a code minted for exactly these args, within its
 * lifetime. A code is gone after one try, whether it matched or not.
 */
export function spendRelayCode(codes: RelayCodes, code: string | undefined, args: string, now: number): boolean {
  if (!code) return false
  const minted = codes.get(code)
  codes.delete(code)
  const flat = (t: string) => t.trim().replace(/\s+/g, ' ')
  return minted !== undefined && flat(minted.args) === flat(args) && now - minted.at <= RELAY_TTL
}

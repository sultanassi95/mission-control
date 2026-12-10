import { PathNotAnswered } from './guards'
import type { PathResolver } from './guards'

/** The most rounds of asking the disk a judgement gets before it is judged with only the answers it has. */
export const LANDING_ROUNDS = 6

/** The prefix the engine puts before a hook's refusal of `$.fs.stat`: `<plugin>: $.fs.stat: `, as in `mission-fleet: $.fs.stat: ENOENT /a/b`. */
const STAT_REFUSAL_PREFIX = /^[^:]*: \$\.fs\.stat: /
/**
 * The engine's own failure from `$.fs.stat`, whole: `<plugin>: $.fs.stat(<path>) failed: <errno>`, as in
 * `mission-fleet: $.fs.stat(/a/b) failed: ENOENT` (read live under engine 2.1.296 on 2026-12-10). The path between the
 * parentheses must be the path that was asked and the errno must end the message, so neither a path that holds the
 * words nor a refusal from a hook above that ends in them can stand in for the engine's answer.
 */
const STAT_FAILED = /^[^:]*: \$\.fs\.stat\((.*)\) failed: (ENOENT|ENOTDIR)$/

/**
 * True for the engine's answer that `path` is not there: its `ENOENT`, or `ENOTDIR` when a folder on the way is a file.
 * A code names it when the error carries one. The engine's HooksError carries none: its own failure is read whole, with
 * the asked path in place, and a hook's refusal counts only when it opens with the errno, so a refusal that names a path
 * holding the word (a folder called ENOENT, refused with EACCES) is not one. Anything else is no answer, and the guard
 * refuses rather than guess.
 */
export function statNotThere(error: unknown, path: string): boolean {
  const code = (error as { code?: unknown } | undefined)?.code
  if (typeof code === 'string') return code === 'ENOENT' || code === 'ENOTDIR'
  const message = String((error as { message?: unknown } | undefined)?.message ?? error)
  const failed = STAT_FAILED.exec(message)
  if (failed) return failed[1] === path
  return /^(ENOENT|ENOTDIR)\b/.test(message.replace(STAT_REFUSAL_PREFIX, ''))
}

/**
 * Runs a pure judgement that wants to know where paths land on disk. A hooks module has no file system of its own,
 * only the engine's `$.fs.stat`, which is asynchronous, so the judgement runs with a resolver that records the paths
 * it asks about, `landsAt` answers for them, and it runs again until a run asks about nothing new. `landsAt` gives
 * where a path lands, or undefined when it leads nowhere; the resolver then throws an Error, which a guard reads as a
 * path with nothing to reach. `landsAt` throws when it cannot tell (the engine would not answer), and the resolver then
 * throws PathNotAnswered, as it does for a path never asked. A judgement still asking about new paths after
 * LANDING_ROUNDS rounds is run once more with no more answers than it has, and the resolver throws PathNotAnswered
 * for a path it never asked about, which a guard reads as unjudged and refuses.
 */
export async function judgedOnDisk<R>(landsAt: (path: string) => Promise<string | undefined>, judge: (resolve: PathResolver) => R): Promise<R> {
  const landed = new Map<string, string | undefined>()
  // A path `landsAt` threw for: the engine would not say where it lands, which is no answer that it is not there.
  const failed = new Set<string>()
  const known = (path: string): string => {
    if (failed.has(path)) throw new PathNotAnswered(`${path} could not be answered by the disk`)
    if (!landed.has(path)) throw new PathNotAnswered(`${path} was never asked of the disk`)
    const real = landed.get(path)
    if (real === undefined) throw new Error(`${path} leads nowhere`)
    return real
  }
  for (let round = 0; round < LANDING_ROUNDS; round++) {
    const asked = new Set<string>()
    const result = judge(path => {
      if (landed.has(path) || failed.has(path)) return known(path)
      asked.add(path)
      return path
    })
    if (asked.size === 0) return result
    await Promise.all([...asked].map(async path => {
      try {
        landed.set(path, await landsAt(path))
      } catch {
        failed.add(path)
      }
    }))
  }
  return judge(known)
}

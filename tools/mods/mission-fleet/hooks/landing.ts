import { PathNotAnswered } from './guards'
import type { PathResolver } from './guards'

/** The most rounds of asking the disk a judgement gets before it is judged with only the answers it has. */
export const LANDING_ROUNDS = 6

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

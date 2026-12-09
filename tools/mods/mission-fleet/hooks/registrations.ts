/**
 * Every event a hooks module registers with no matcher, counted from its source. The engine refuses to load a module
 * that registers one event twice without a matcher, and it does so for the whole module, so one duplicate disables every
 * hook beside it. A registration with a matcher (`on('tool.call', { tool: 'Bash' }, ...)`) is its own, however many there
 * are. Comment lines are skipped.
 */
export function unmatchedRegistrations(source: string): Map<string, number> {
  const counts = new Map<string, number>()
  for (const line of source.split('\n')) {
    const text = line.trim()
    if (text.startsWith('//') || text.startsWith('*') || text.startsWith('/*')) continue
    for (const m of text.matchAll(/(?<![\w.$])on\(\s*'([^']+)'\s*,\s*(\{)?/g)) {
      if (m[2] === undefined) counts.set(m[1] as string, (counts.get(m[1] as string) ?? 0) + 1)
    }
  }
  return counts
}

/** The events a module registers more than once without a matcher, each with how many times. */
export function duplicateRegistrations(source: string): string[] {
  return [...unmatchedRegistrations(source)].filter(([, n]) => n > 1).map(([event, n]) => `${event} x${n}`)
}

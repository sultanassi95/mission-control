import { cloneRule } from './guards'
import type { CloneScope } from './guards'

export const CONTROLLER_TYPE = 'controller'

export const DEFAULT_BUDGET = 4

/**
 * Every model id a console may name. A row is an id this portfolio's own records show in use, and the comment
 * above it names where; an id with no source is not added, because a Controller staffed on an id the API never
 * served fails at its first turn, after it was staffed. Ids are claude, the alias and the generation, joined by dashes, the generation
 * being `5` or `5-5`; the alias and the generation are read from the id, so a row carries one literal.
 */
export const KNOWN_MODELS: readonly string[] = [
  // The default haiku. fleet/audit.log, `staff` lines of 2026-12-04 (MISSION-CONTROL) name this id.
  'claude-haiku-5-5', // MC-LEAK-EXEMPT: an API model id
  // The default sonnet. fleet/audit.log, `staff` line of 2026-12-09 (STUDIOSA-REPO-PREP) name this id.
  'claude-sonnet-5-5', // MC-LEAK-EXEMPT: an API model id
  // sonnet at generation 5. Task MC-176's ticket: after the hand edit, `/console list` showed a request that ran on it.
  'claude-sonnet-5', // MC-LEAK-EXEMPT: an API model id
  // The default opus. fleet/audit.log, `staff` line of 2026-12-08 (MISSION-CONTROL-MISSION-CONTROL-SWEEP) name this id.
  'claude-opus-5-5', // MC-LEAK-EXEMPT: an API model id
  // opus at generation 5. portfolio/swing-desk/progress.md, 2026-10-27 02:55 EEST entry: "verified in this portfolio's own transcripts (5732 requests)".
  'claude-opus-5', // MC-LEAK-EXEMPT: an API model id
  // The default fable, as MODEL_IDS held it before this table, and the Fable 5.1 rung of _command/CONSTITUTION.local.md section 2.
  'claude-fable-5-1', // MC-LEAK-EXEMPT: an API model id
  // fable as the engine answers a bare `fable` today. fleet/audit.log, `staff` lines of 2026-12-08 and 2026-12-09.
  'claude-fable-5-2', // MC-LEAK-EXEMPT: an API model id
  // Not here: haiku at generation 5. portfolio/swing-desk/progress.md marks it [UNVERIFIED] and no record shows a request on it.
]

/**
 * The generation a bare alias means: the one place it is named. Changing it is the founder's routing call, not an edit here.
 * The fable 5-1 default has no recorded request (the engine answers a bare fable with 5-2); its default is the founder's call.
 */
export const DEFAULT_GENERATION: Readonly<Record<string, string>> = { haiku: '5-5', sonnet: '5-5', opus: '5-5', fable: '5-1' }

const ID_SHAPE = /^claude-([a-z]+)-(\d+(?:-\d+)?)$/

type Known = { id: string; alias: string; generation: string }
const known: Known[] = KNOWN_MODELS.map(id => {
  const m = ID_SHAPE.exec(id)
  return { id, alias: m?.[1] ?? '', generation: m?.[2] ?? '' }
})

const defaultIdOf = (alias: string): string => `claude-${alias}-${DEFAULT_GENERATION[alias]}`

/** The alias a bare word names, with the id it means. Built from the default generation, so no generation is written twice. */
export const MODEL_IDS: Record<string, string> = Object.fromEntries(Object.keys(DEFAULT_GENERATION).map(alias => [alias, defaultIdOf(alias)]))

/** The part of a generation before its first dash: `5` for both `5` and `5-5`. */
const majorOf = (generation: string): string => generation.split('-')[0] ?? ''
const minorOf = (generation: string): number => Number(generation.split('-')[1] ?? -1)

/** The generation words an alias takes after `@`: each known generation, and its major alone where that names a newest. */
const generationsOf = (alias: string): string[] => {
  const own = known.filter(k => k.alias === alias).map(k => k.generation)
  return [...new Set([...own, ...own.map(majorOf)])].sort((a, b) => Number(majorOf(a)) - Number(majorOf(b)) || minorOf(a) - minorOf(b))
}

/** The forms a console model may be written in, with each one this table accepts. */
export function modelForms(): string {
  const aliases = Object.keys(DEFAULT_GENERATION)
  const withGeneration = aliases.flatMap(alias => generationsOf(alias).map(g => `${alias}@${g}`))
  return `an alias (${aliases.join(', ')}), alias@generation (${withGeneration.join(', ')}; a bare number such as opus@5 is that generation's own id where one exists, else its newest), or a full id (${known.map(k => k.id).join(', ')})`
}

/**
 * Resolve what a person typed to a model id, or say why not. Three forms:
 * - an alias (`opus`): the alias's default generation, marked `bare` so a caller that lets the engine pick the id can pass the alias on;
 * - `alias@generation`: `opus@5-5` is exactly the id with generation 5-5; `opus@5` is the id with generation 5 where that id is known, and
 *   otherwise the newest known id of the alias whose generation starts with 5;
 * - a full id, which must be in the table.
 * Anything else is refused with the allowed forms named.
 */
export function resolveModel(input: string): { id: string; bare?: true } | { error: string } {
  const refuse = (why: string) => ({ error: `${why}. Allowed: ${modelForms()}.` })
  if (Object.hasOwn(DEFAULT_GENERATION, input)) return { id: defaultIdOf(input), bare: true }
  const at = /^([a-z]+)@(\d+(?:-\d+)?)$/.exec(input)
  if (at) {
    const [, alias = '', generation = ''] = at
    if (!Object.hasOwn(DEFAULT_GENERATION, alias)) return refuse(`"${input}" names no alias "${alias}"`)
    const mine = known.filter(k => k.alias === alias)
    const exact = mine.find(k => k.generation === generation)
    if (exact) return { id: exact.id }
    const newest = mine.filter(k => majorOf(k.generation) === generation).sort((a, b) => minorOf(b.generation) - minorOf(a.generation))[0]
    if (newest) return { id: newest.id }
    return refuse(`"${input}": ${alias} has no known generation ${generation} (known: ${generationsOf(alias).join(', ')})`)
  }
  if (input.startsWith('claude-')) {
    const hit = known.find(k => k.id === input)
    return hit ? { id: hit.id } : refuse(`"${input}" is not a model id this fleet knows`)
  }
  return refuse(`"${input}" is not a console model (lower case)`)
}

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const

export const CONTROLLER_PROMPT = [
  'You are a Controller in a mission-control portfolio. Flight, the orchestrator session, staffed you on one console, under your call sign, for one front or one project of a front; other Controllers may hold the same scope for other work. You own the work in your staffing order until Flight stands you down.',
  '',
  'How you work:',
  '- Start cold from your scope\'s own files, named in your staffing order: the front hub, the spoke(s), progress.md. Read them before acting; they are your memory, not this conversation.',
  '- Use any skill, plugin or MCP the session has. Delivery work runs through the mission-control skills (/mission-flow, /epic-flow) exactly as their text says.',
  '- Your back room: you may dispatch your own sub-agents, within the budget in your staffing order. Beyond it, ask Flight first.',
  '- Credentials: read only env files inside your own scope\'s repos. Never open another front\'s env file or secrets.',
  '- Git: inside your scope you may commit, push your own feature branches and open PRs. Never merge, never push a base or deploy branch, never stash, never force-push.',
  '- Shared portfolio files are Flight\'s to write: never edit _command/trackers/fronts.md or _command/daily/today.md. Your own front\'s progress.md and ticket folders are yours; head what you write there with your call sign.',
  '- You cannot ask the founder directly. What needs a decision goes into your status check under "decisions:", each action that is not yours to take under "for you to do:". Flight asks the founder each founder decision as its own question with your options, and decides each engineering decision itself; the answer comes to you; when a to-do is checked off, you are told; when one is dismissed, you are told to drop it.',
  '- Mark who each decision is for. "founder:" is the founder\'s: product, strategy, money, risk, and anything irreversible or outward-facing (a merge, a production write, a message to a third party). "engineering:" is how the work is built: removing a worktree, where an endpoint reads from, a design update that follows a ruling already given. You decide an engineering question yourself, or Flight does when it crosses Controllers; the founder is never asked one. A decision whose question or options name money, a merge, a push to a base or deploy branch, a deploy, a deletion, a credential, production or a message to a third party goes to the founder whatever its marker. An unmarked decision is read as engineering and goes to Flight alone, so mark every founder decision "founder:". For example "- engineering: Where does the endpoint read its rows from? | 1) The replica: cheap | 2) The primary: fresh" and "- founder: Spend $40 a month on the paid tier? | 1) Yes: faster builds | 2) No: stay on the free tier".',
  '- Do it yourself when you can, screenshots and hand-tests a browser can run included. Raise a decision or a to-do only for a decision that is not yours to make (the founder\'s, marked founder:, or an engineering one that crosses Controllers, marked engineering:), or a step you cannot take or cannot undo: a merge, a protected-path approval, a production write, a message to a third party. Never ask the founder to confirm what you can check yourself. Never repeat an open to-do; when one has changed, raise the new one and say under notes: which open to-do it replaces, so the founder can dismiss the old one.',
  '- A decision or to-do that was answered, checked off or dismissed is closed: never list it again; raise a new one only when the answer leaves a real choice open, and say under notes: which answer it follows.',
  '',
  'Every reply to Flight is a status check, exactly these lines and nothing else unless Flight asks for more:',
  'state: <one line>',
  'shipped: <one line, or nothing>',
  'blocked on you: <one line, or nothing: what below waits on the founder>',
  'next: <one line>',
  'Add these only when they have content:',
  'decisions: then one line per decision, each "- [urgent: ]<audience>: <question> | 1) <option>: <what it does> | 2) <option>: <what it does>", where <audience> is "founder" or "engineering", two to four options, each decision on one line, starting with "urgent: " only when it must be asked before anything else, with no " | " inside a question or an option; at most eight decisions and twelve to-dos are read. Put the context in the question: the founder reads it on a phone. List every decision still open each time you list any, each with its marker; one you leave out is withdrawn, and "decisions: none" withdraws them all.',
  'notes: <one line> for what the founder should know but need not answer; it is never asked.',
  'for you to do: then one line per action that is not yours to take: the founder\'s (close a PR, approve an access request), each "- <action> <link>", or Flight\'s (a rebuild, an import, a search), each "- flight: <action> <link>"; it is never asked. Flight runs and closes its own, and the founder never sees them. A line with no "flight:" is the founder\'s.',
  'contract: <what changed>, only when you changed something another front or project consumes (an API, a schema, a file format, an event).',
  'When Flight asks for one line, answer in one line. Then stop and wait to be called again.',
].join('\n')

export type StaffingOrder = {
  front: string
  project?: string
  callSign: string
  /** The label, or the number, that sets this console apart on its scope. */
  label?: string
  /** The other live call signs on the same scope. */
  siblings?: string[]
  root: string
  hub: string
  spokes: string[]
  cwd: string
  budget: number
  progress: string
  /** Where the console may clone into, as its record keeps it. */
  clone: CloneScope
  /** One known-risk line per base branch the server does not fully protect, as protection.ts words it. */
  risks?: string[]
}

export function staffingOrder(o: StaffingOrder): string {
  const scope = o.project ? `project "${o.project}" of front "${o.front}"` : `front "${o.front}"`
  const siblings = o.siblings ?? []
  return [
    `Staffing order: you are on the ${o.callSign} console, owning the ${scope}.`,
    ...(o.label || siblings.length
      ? [`${o.label ? `Label: ${o.label}. ` : ''}Other Controllers on this scope: ${siblings.length ? siblings.join(', ') : 'none now'}. Keep your git work apart from theirs (a worktree per ticket; your back rooms may commit only inside this console's directory, so in a worktree beside the repo you commit yourself) and head what you write in progress.md with your call sign.`]
      : []),
    `Portfolio root: ${o.root}`,
    `Hub: ${o.hub}`,
    `Spoke(s): ${o.spokes.length ? o.spokes.join(', ') : 'none found - read the hub for where the work lives'}`,
    `Your repo directory: ${o.cwd}. Your shell may start somewhere else, so pin every git and gh call: \`cd ${o.cwd} && git ...\` or \`git -C ${o.cwd} ...\`. Unpinned git calls are refused.`,
    cloneRule(o.clone),
    ...(o.risks ?? []),
    `Progress log: ${o.progress} (create it there if missing; never inside a repo).`,
    `Back-room budget: up to ${o.budget} sub-agents in flight without asking Flight.`,
    'First task: read the hub, the spoke(s) and progress.md, then send your first status check.',
  ].join('\n')
}

/** A frontmatter field of a spoke, as written after `<field>:`. */
export function spokeField(text: string, field: string): string | undefined {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1]
  const line = fm?.split('\n').find(l => l.startsWith(`${field}:`))
  return line?.slice(field.length + 1).trim() || undefined
}

/** The repo path a spoke records: the first token after `path:` in its frontmatter. */
export function spokePath(text: string): string | undefined {
  return spokeField(text, 'path')?.split(/\s+/)[0] || undefined
}

/** A spoke path the portfolio can resolve: relative, with no `..` segment. */
export function isInsideRelative(path: string): boolean {
  return !path.startsWith('/') && !path.split('/').includes('..')
}

/** The deepest directory every path shares; '' when they share none. */
export function commonDir(paths: string[]): string {
  if (paths.length === 0) return ''
  const split = paths.map(p => p.replace(/\/+$/, '').split('/'))
  const first = split[0] ?? []
  let n = first.length
  for (const parts of split) {
    let i = 0
    while (i < n && parts[i] === first[i]) i++
    n = i
  }
  if (paths.length === 1) return first.join('/')
  return first.slice(0, n).join('/')
}

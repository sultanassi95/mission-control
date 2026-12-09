import type { DecisionOption, LoopEntry, PendingAdvisory, PollItem, Slots } from '../types'

import { holdsSeat, isLive } from './seats'

export type StatusCheck = {
  state?: string
  shipped?: string
  blocked?: string
  next?: string
  contract?: string
}

const FIELDS: [keyof StatusCheck, RegExp][] = [
  ['state', /^\s*state\s*:\s*(.*)$/i],
  ['shipped', /^\s*shipped\s*:\s*(.*)$/i],
  ['blocked', /^\s*blocked on you\s*:\s*(.*)$/i],
  ['next', /^\s*next\s*:\s*(.*)$/i],
  ['contract', /^\s*contract\s*:\s*(.*)$/i],
]

/** The status-check lines of a Controller's report; the last occurrence wins (the check ends a report). */
export function parseStatus(answer: string): StatusCheck {
  const { state, shipped, blocked, next, contract } = parseReport(answer)
  const out: StatusCheck = {}
  for (const [k, v] of [['state', state], ['shipped', shipped], ['blocked', blocked], ['next', next], ['contract', contract]] as const) if (v !== undefined) out[k] = v
  return out
}

/** The most characters (code points) of a console's latest plain reply the card shows. */
export const SAID_MAX = 160

/** What a console's card and sheet read from its status entries. */
export type LatestStatus = {
  /** The newest report: the status check of the newest entry that states a `state`; {} when no entry does. */
  report: StatusCheck
  /** When that entry was recorded. */
  reportAt?: string
  /** The first line of the newest entry, when that entry is not the report (a plain reply, or a note with some other field line). */
  said?: string
  /** When that entry was recorded, so a card can say how old the reply is. */
  saidAt?: string
}

/**
 * A console's latest status check. A Controller ends every turn with a status entry, report or not, so the newest entry
 * alone often is not one. The report is the newest entry of the call sign that states a `state` (a reply carrying only a
 * `next:` or `blocked on you:` line is not a report, so it never replaces one); one search from the newest entry
 * backwards. Only entries at or after `since` count, so a restaffed call sign never shows its predecessor's state.
 * `redact` runs on the reply line before it is bounded, so a secret cut by the bound cannot survive in part.
 */
export function latestStatus(entries: LoopEntry[], callSign: string, opts: { since?: string; redact?: (text: string) => string } = {}): LatestStatus {
  const from = opts.since === undefined ? NaN : Date.parse(opts.since)
  const mine = entries.filter(e => e.from === callSign && e.kind === 'status' && (Number.isNaN(from) || !(Date.parse(e.at) < from)))
  let report: StatusCheck = {}
  let reportAt: string | undefined
  let chosen: LoopEntry | undefined
  for (let i = mine.length - 1; i >= 0; i--) {
    const parsed = parseStatus(mine[i]!.text)
    if (parsed.state !== undefined && parsed.state.trim() !== '') {
      report = parsed
      reportAt = mine[i]!.at
      chosen = mine[i]
      break
    }
  }
  const newest = mine[mine.length - 1]
  const out: LatestStatus = { report }
  if (reportAt !== undefined) out.reportAt = reportAt
  if (newest !== undefined && newest !== chosen) {
    const said = oneLine(newest.text, opts.redact)
    if (said !== undefined) {
      out.said = said
      out.saidAt = newest.at
    }
  }
  return out
}

/** The first non-blank line of a text, redacted, then bounded to SAID_MAX code points (never splitting a surrogate pair). */
function oneLine(text: string, redact: (text: string) => string = t => t): string | undefined {
  const line = text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).find(l => l !== '')
  if (line === undefined) return undefined
  const chars = [...redact(line)]
  return chars.length > SAID_MAX ? `${chars.slice(0, SAID_MAX - 1).join('')}…` : chars.join('')
}

/** True for a status value that says there is nothing ("", none, nothing, n/a, -). */
export function isNothing(value: string | undefined): boolean {
  return value === undefined || /^(|none|nothing|n\/a|-|no blockers?)( (new|open))?( (yet|for now|so far|right now|now|pending|at the moment|to report|from (me|the founder)))?[.!]?$/i.test(value.trim())
}

/** PR numbers a report says were opened or are in flight ("PR #12", "pull/12"). */
export function prsIn(text: string): number[] {
  const out = new Set<number>()
  for (const m of text.matchAll(/\b(?:PR|pull request)\s*#(\d{1,6})\b|\/pull\/(\d{1,6})\b/gi)) out.add(Number(m[1] ?? m[2]))
  return [...out]
}

/** A one-line signature of a PR's state, to notice when anything worth waking a Controller for changed. */
export function prSignature(view: { state?: string; reviewDecision?: string; comments?: unknown[]; reviews?: unknown[]; statusCheckRollup?: { conclusion?: string; status?: string }[] }): string | undefined {
  const rollup = view.statusCheckRollup ?? []
  // While any check is still running the PR is mid-flight: no signature, so a CI tick never wakes anyone.
  if (rollup.some(c => !c.conclusion && c.status && c.status !== 'COMPLETED')) return undefined
  const checks = rollup.map(c => c.conclusion || c.status || '?').sort().join(',')
  return [view.state ?? '?', view.reviewDecision ?? '-', `c${(view.comments ?? []).length}`, `r${(view.reviews ?? []).length}`, checks].join('|')
}

/** A short, stable id for a poll item: two letters from the call sign and a counter. */
export function pollId(callSign: string, n: number): string {
  return `${callSign.replace(/[^A-Z]/g, '').slice(0, 2) || 'XX'}${n}`
}

/** A scope's call sign, with a label or number after it when given: FIELDKIT-API, FIELDKIT-SWD-05. */
export const callSignOf = (scope: string, label?: string) => (label ? `${scope}-${label}` : scope).toUpperCase().replace(/[^A-Z0-9]+/g, '-')

/** The call sign a new console on a scope takes: the label's as given, else the plain one when not taken, else the lowest free -N from 2. */
export function freeSign(scope: string, label: string | undefined, taken: Set<string>): string {
  if (label !== undefined) return callSignOf(scope, label)
  let suffix: string | undefined
  for (let n = 2; taken.has(callSignOf(scope, suffix)); n++) suffix = String(n)
  return callSignOf(scope, suffix)
}

const URL_IN_TEXT = /https?:\/\/[^\s)>\]]+/g

/**
 * What makes two to-dos the same: the same links (every URL, tracker key and #number in the text)
 * and the same words once markdown marks, quotes, brackets and trailing punctuation are set aside.
 */
export function todoKey(text: string): string {
  const urls = (text.match(URL_IN_TEXT) ?? []).map(u => u.replace(/[.,;:!?*_`~"'\u2018\u2019\u201c\u201d]+$/, ''))
  const refs = text.match(/\b[A-Z][A-Z0-9]+-\d+\b|#\d+\b/g) ?? []
  const words = text
    .replace(URL_IN_TEXT, ' ')
    .toLowerCase()
    .replace(/[*_`~"'‘’“”()[\]<>]/g, ' ')
    .replace(/[.,;:!?]+(?=\s|$)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return `${words}|${[...new Set([...urls, ...refs])].sort().join(' ')}`
}

/**
 * Which of a report's to-dos are new, in order: one matching an open to-do from the same Controller,
 * or one earlier in the same report, is not.
 */
export function newTodos(open: readonly string[], incoming: readonly string[]): boolean[] {
  const seen = new Set(open.map(todoKey))
  return incoming.map(t => {
    const key = todoKey(t)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** A poll id in the shape pollId makes it, two letters and a number, read in any case; ids are stored upper case. */
export const POLL_ID = /^[A-Z]{2}\d+$/i

const askKey = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * Two items are the same thing: two to-dos by todoKey, any other two by kind and title, ignoring case
 * and spacing. A re-listed question may reword its options.
 */
export function sameItem(a: Pick<PollItem, 'kind' | 'title'>, b: Pick<PollItem, 'kind' | 'title'>): boolean {
  if (a.kind !== b.kind) return false
  return a.kind === 'todo' ? todoKey(a.title) === todoKey(b.title) : askKey(a.title) === askKey(b.title)
}

/** Fronts whose dependency map names this scope, from (front, map text) pairs. */
export function dependentsOf(scope: string, maps: { front: string; text: string }[], own: string): string[] {
  const needle = new RegExp(`\\b${scope.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
  return maps.filter(m => m.front !== own && needle.test(m.text)).map(m => m.front)
}

/** A console as the seat checks read it. */
export type Seat = { callSign: string; agentId: string; status: string }

/**
 * The console whose Controller may hear an item's answer now: the agent that raised it, while its
 * console holds a seat, and never a later console under the same call sign. An item opened before
 * agent ids were recorded falls back to the console holding a seat under its call sign.
 */
export function liveSeat<S extends Seat>(item: Pick<PollItem, 'agentId' | 'from'>, seats: readonly S[]): S | undefined {
  return item.agentId
    ? seats.find(s => s.agentId === item.agentId && holdsSeat(s))
    : seats.find(s => s.callSign === item.from && holdsSeat(s))
}

/** A decision the founder made that is sent to a Controller: a go, a no-go or an answered question. */
export function isDecided(state: PollItem['state']): boolean {
  return state === 'go' || state === 'no-go' || state === 'answered'
}

/** An open item a Controller asks the founder: a question, a legacy blocked line or a contract change; a to-do is never asked. */
export function isAsked(item: Pick<PollItem, 'kind' | 'state'>): boolean {
  return item.state === 'open' && item.kind !== 'todo'
}

/** What the next Controller under a call sign is told when it is staffed: the advisories held for its front. Empty when none wait. */
export function advisoryText(callSign: string, advisories: readonly PendingAdvisory[]): string {
  if (advisories.length === 0) return ''
  return [`Held for the next ${callSign} Controller, which is you. Say in your next status check what you will do with each.`, '', 'Advisories Flight held for your front:', ...advisories.map(a => `- ${a.at.slice(0, 16)} ${a.text}`)].join('\n')
}

/**
 * One plain sentence in place of an engine refusal, which is often written for the model ("Issue the
 * action again once..."). The raw text stays in the audit log.
 */
export function plainReason(raw: string): string {
  if (/auto mode|classifier/i.test(raw)) return 'Auto mode blocked the message.'
  if (/no agent recorded/i.test(raw)) return 'No Controller was staffed to receive it.'
  if (/not found|no agent named|no such|nobody|unknown (agent|recipient)|no longer|not running|has ended/i.test(raw)) return 'The Controller could not be found; its session may have ended.'
  if (/denied|permission|not allowed/i.test(raw)) return 'A permission rule blocked the message.'
  return 'The message could not be delivered.'
}

/** A poll item as it was stored before MC-163: an answer could be left undelivered, held or on its way from the app. */
export type StoredPollItem = PollItem & { undelivered?: string; held?: string; sentAt?: string }

/**
 * The stored poll as the questions Flight asks read it. An answer that never reached its Controller
 * (undelivered) or waited for the next one (held) is open again, so Flight asks it again; the app's
 * send marks are dropped. Everything else is kept as it was, so nothing open is lost.
 */
export function migratePoll(items: readonly StoredPollItem[]): { items: PollItem[]; reopened: string[] } {
  const reopened: string[] = []
  const out = items.map(p => {
    if (p.undelivered === undefined && p.held === undefined && p.sentAt === undefined) return p
    const { undelivered, held, sentAt, ...rest } = p
    if (isDecided(p.state) && (undelivered || held)) {
      reopened.push(p.id)
      const { choice, decidedAt, ...open } = rest
      return { ...open, state: 'open' as const }
    }
    return rest
  })
  return { items: out, reopened }
}

/** How many questions one AskUserQuestion call takes (the engine's limit), and the most options each. */
export const ASK_BATCH = 4
export const MAX_OPTIONS = 4
/** A question Flight was asked to ask and has not asked is put to it again after this long. */
export const ASK_AGAIN = 10 * 60_000

/**
 * The next questions to put to Flight: open, raised by a Controller still staffed (an answer to one
 * that stood down reaches nobody), not put to Flight within ASK_AGAIN, urgent first, then oldest; at
 * most ASK_BATCH.
 */
export function nextAsks(items: readonly PollItem[], now: number, seats: readonly Seat[]): PollItem[] {
  return dueFor(items, now, seats, p => isAsked(p) && routeOf(p) === 'founder').slice(0, ASK_BATCH)
}

/** Open items not put to Flight within ASK_AGAIN, raised by a Controller still staffed, urgent first, then oldest. */
function dueFor(items: readonly PollItem[], now: number, seats: readonly Seat[], wanted: (p: PollItem) => boolean): PollItem[] {
  const due = items.filter(p => wanted(p) && liveSeat(p, seats) && (!p.askedAt || now - Date.parse(p.askedAt) > ASK_AGAIN))
  return [...due].sort((a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)) || a.at.localeCompare(b.at))
}

/** How many engineering items one prompt hands Flight to decide or run. */
export const DECIDE_BATCH = 6

/**
 * The next items Flight is handed to decide or run itself: open engineering questions and to-dos
 * addressed to Flight, on the same terms as nextAsks (a Controller still staffed, not put within
 * ASK_AGAIN, urgent first, then oldest), at most DECIDE_BATCH. None of them is ever asked of the founder.
 */
export function nextForFlight(items: readonly PollItem[], now: number, seats: readonly Seat[]): PollItem[] {
  return dueFor(items, now, seats, p => p.state === 'open' && p.kind !== 'advisory' && routeOf(p) === 'engineering').slice(0, DECIDE_BATCH)
}

/**
 * What a text names, when it names one of the irreversible or outward-facing things that are the founder's: money, a
 * merge, a push to a base or deploy branch, a deploy, a deletion, a credential, production, a release or a ship, a live
 * system or an apply, a plan upgrade, or a message to a person or a third party. Every inflection counts (merge, merged,
 * merging). A decision or to-do that names one goes to the founder whatever its marker (decisionAudience, todoAudience).
 * The broad words (token, key, email, pay, partner, vendor, client) go to the founder as the fallback, and only the benign
 * cases are carved out: a design or color token, a token file, a primary key, an email field or column, paying
 * attention, a partner API, a vendor folder, client-side code.
 */
const FOUNDER_KINDS: [string, RegExp][] = [
  ['money', /\$\s?\d|[\u20ac\u00a3\u00a5\u20ba]\s?\d|\d\s?[\u20ac\u00a3\u00a5\u20ba]|\b\d[\d,.]*\s?(?:EUR|GBP|TRY|EGP|USD|AED|SAR)\b|\b(?:money|budget|spend|spending|cost|costs|price|pricing|paid|payment|billing|invoice|purchase|refund|subscription)\b|\bpay(?:s|ing)?\b(?!\s+(?:attention|heed|off\b|per\b|grade|stub|day|roll))/i],
  ['a merge', /\bmerg(?:e|es|ed|ing)\b/i],
  ['a push to a base or deploy branch', /\bforce[- ]push\w*|\bpush(?:es|ed|ing)?\s+(?:with\s+)?(?:-f\b|--force)|\bpush(?:es|ed|ing)?\b[^?|]{0,40}\b(?:main|master|base|deploy|release|prod|production)\b|\b(?:main|master|base|deploy|release|prod|production)\b[^?|]{0,40}\bpush(?:es|ed|ing)?\b/i],
  ['a deploy', /\bdeploy(?:s|ed|ing|ment|ments)?\b/i],
  ['a deletion', /\b(?:delet(?:e|es|ed|ing)|destroy(?:s|ed|ing)?|wip(?:e|es|ed|ing)|purg(?:e|es|ed|ing)|drop(?:s|ped|ping)?\s+(?:the\s+)?(?:old\s+)?(?:\w+\s+)?(?:table|database|db|bucket|branch|index)|(?:table|tables|database|db|bucket|branch|branches|index)\s+(?:be\s+|was\s+|were\s+|is\s+|are\s+)?dropped)\b/i],
  ['a credential', /\b(?:api[- ]?keys?|access keys?|private keys?|ssh keys?|(?:access|auth|bearer|api|personal access|refresh|oauth|session)[- ]tokens?|secrets?|passwords?|credentials?|rotat(?:e|es|ed|ing))\b|(?<!\b(?:design|colou?r|css|theme|spacing|style|badge|font|icon)\s)\btokens?\b(?!\s+(?:file|files|list|lists|set|sets|stylesheet|css|scale|palette|name|names|values?|json))|(?<!\b(?:primary|foreign|sort|cache|map|object|unique|partition|composite|dictionary|hash|translation|i18n|react|lookup|join)\s)\bkeys?\b(?!\s+(?:decisions?|metrics?|results?|points?|features?|parts?|differences?|insights?|takeaways?|benefits?|values?|names?|path|props?|frames?|bindings?|constraints?|columns?|order|ordering|type))/i],
  ['production', /\bprod(?:uction)?\b/i],
  ['a release or a ship', /\breleas(?:e|es|ed|ing)\b|\bship(?:s)?\s+(?:it|this|the|to|that|them)\b|\bshipped\s+to\b|\bland(?:s|ed|ing)?\s+(?:the\s+|this\s+)?(?:PR|pull request|#\d+|it\b|on main|to main)/i],
  ['a live system or an apply', /\blive\s+(?:database|db|system|site|data|environment|traffic|server)\b|\bgo(?:ing)?\s+live\b|\bterraform\s+apply\b|\bapply(?:ing)?\b[^?|]{0,30}\b(?:terraform|infra|infrastructure|migrations?)\b/i],
  ['a plan upgrade', /\bupgrad(?:e|es|ed|ing)\b[^?|]{0,30}\b(?:plan|tier|subscription|licen[sc]e)\b|\b(?:plan|tier)\s+upgrad\w*/i],
  ['a third party', /\b(?:third[- ]party|customers?|slack|publish(?:es|ing)?|announce\w*|tweet\w*|post(?:ing)? to)\b|\bvendors?\b(?![/\s]+(?:dir|directory|folder|code|lib|bundle))|\bpartners?\b(?!\s+(?:api|apis|sdk|integration|endpoint|service|code))|\bclients?\b(?![- ](?:side|code|app|lib|library|sdk|component))|\be-?mails?\b(?!\s+(?:fields?|columns?|inputs?|templates?|validators?|validation|format|regex|parser|headers?|body|type|domains?|schema|index|uniqueness|addresses?\s+(?:field|column)))|\be-?mail(?:ing|ed)\b/i],
  ['a message to a person', /\b(?:[Mm]essag(?:e|es|ing)|[Rr]epl(?:y|ies|ying)|DM)\s+(?:to\s+)?(?:the\s+|our\s+)?(?:@?[A-Z][a-z]+\b|client|customer|team|user|partner|vendor)/],
]

export function founderKind(text: string): string | undefined {
  const names = FOUNDER_KINDS.filter(([, re]) => re.test(text)).map(([name]) => name)
  return names.length ? names.join(', ') : undefined
}

/**
 * What Flight is told about the engineering items: decide each itself and never ask the founder. A question is
 * answered with `/console answer <id> <n|text>` (an option's number, or words) and a to-do Flight ran is closed with
 * `/console done <id>`. An item that names an irreversible or outward-facing action never arrives here: it is routed to the
 * founder when it is filed (founderKind). One that is still the founder's by Flight's own judgment is asked with
 * AskUserQuestion, header its id.
 */
export function decidePrompt(batch: readonly PollItem[]): string {
  const n = batch.length
  const lines = [
    `[mission-fleet] ${n === 1 ? 'A Controller hands Flight an engineering item' : `Controllers hand Flight ${n} engineering items`}: ${n === 1 ? 'it is' : 'they are'} yours to decide or run, not the founder's. Do them after the founder's questions above, if any.`,
    'Close every engineering question with the console tool, args: answer <id> <option number, or your own words>, even when all you decide is that it is handled: an item closed any other way is handed to you again every 10 minutes. Run a to-do yourself, then close it with the console tool, args: done <id>. The fleet delivers each to the Controller that raised it.',
    "Decide from the repository, the spoke and the Controllers' records. If a question needs another Controller's work, call that Controller. An item that is a product, strategy, money, risk or outward-facing question is the founder's: ask it with AskUserQuestion (header exactly its id) instead of deciding it.",
  ]
  for (const p of batch) {
    lines.push('', `id ${p.id} (${p.from}${p.urgent ? ', urgent' : ''}${p.kind === 'todo' ? ', to-do for Flight' : ''}): ${p.title}`)
    if (p.kind !== 'todo') optionsOf(p).forEach((o, k) => lines.push(`  ${k + 1}) ${o.label}${o.does ? `: ${o.does}` : ''}`))
  }
  return lines.join('\n')
}

/**
 * What Flight is told to ask: one AskUserQuestion call, each question's header its id, its text and
 * options exactly as the Controller wrote them. The fleet delivers each answer itself.
 */
export function askPrompt(batch: readonly PollItem[]): string {
  const n = batch.length
  const lines = [
    `[mission-fleet] ${n === 1 ? 'A Controller asks the founder a question' : `Controllers ask the founder ${n} questions`}. Before anything else, ask ${n === 1 ? 'it' : 'them'} with one AskUserQuestion call, in this order: for each, header exactly its id, question exactly the text given, and its options as given (label, with "what it does" as the description), multiSelect false.`,
    'The fleet delivers each answer to the Controller that asked it. Do not send the answers yourself, and do not ask them again in your own words.',
  ]
  for (const p of batch) {
    lines.push('', `id ${p.id} (${p.from}${p.urgent ? ', urgent' : ''}): ${p.title}`)
    optionsOf(p).forEach((o, k) => lines.push(`  ${k + 1}) ${o.label}${o.does ? `: ${o.does}` : ''}`))
  }
  return lines.join('\n')
}

/** A question as AskUserQuestion carries it. */
export type AskedQuestion = { question?: string; header?: string }

/**
 * The founder's answers matched to the poll items they answer: by header (the item's id), else by the question's
 * text, a match marked byHeader false. Each answer is an option's label (choice counts from 1), its number, or the
 * founder's own words (choice 0, the words as the note). The question that matched stays with the item. A match by
 * text alone is kept so the caller can refuse it and say so (headerVerdict); it never displaces a match by header
 * for the same item, whichever comes first.
 */
export function matchAnswers(items: readonly PollItem[], questions: readonly AskedQuestion[], answers: Record<string, string>): { item: PollItem; choice: number; note: string; question?: string; byHeader: boolean }[] {
  const found: { item: PollItem; choice: number; note: string; question?: string; byHeader: boolean }[] = []
  for (const q of questions) {
    const answer = (answers[q.question ?? ''] ?? '').trim()
    if (!answer) continue
    const named = items.find(p => isAsked(p) && p.id.toLowerCase() === askKey(q.header ?? ''))
    const item = named ?? items.find(p => isAsked(p) && askKey(p.title) === askKey(q.question ?? ''))
    if (!item) continue
    const choice = choiceOf(item, answer)
    found.push({ item, choice, note: choice ? '' : answer, ...(q.question !== undefined ? { question: q.question } : {}), byHeader: named !== undefined })
  }
  return found.filter(m => {
    const same = found.filter(o => o.item.id === m.item.id)
    return (same.find(o => o.byHeader) ?? same[0]) === m
  })
}

/** Whether the question that carried an item's header is that item's own question: its text equals the item's title, ignoring case and spacing. */
export function askedThroughHeader(item: Pick<PollItem, 'title'>, question: string | undefined): boolean {
  return question !== undefined && askKey(question) === askKey(item.title)
}

/**
 * What an answer matched to an item does. It binds only when BOTH the header named the item's id and the question that
 * carried it is the item's own text: 'refuse-id' for a match by text alone (the header is no item's id, or is missing),
 * 'refuse-text' when the header names the item but the question is not its text. Either way the item stays open and
 * nothing is delivered. Otherwise 'raise' for an engineering item (which Flight put to the founder, so it becomes the
 * founder's), else 'deliver'.
 */
export function headerVerdict(item: Pick<PollItem, 'title' | 'audience'>, question: string | undefined, byHeader: boolean): 'refuse-id' | 'refuse-text' | 'raise' | 'deliver' {
  if (!byHeader) return 'refuse-id'
  if (!askedThroughHeader(item, question)) return 'refuse-text'
  return routeOf(item) === 'engineering' ? 'raise' : 'deliver'
}

/** The option a typed answer names: its label first, ignoring case and spacing, then its number; 0 for an answer in words. */
export function choiceOf(item: Partial<Pick<PollItem, 'kind' | 'options' | 'targets'>>, answer: string): number {
  const options = optionsOf(item)
  const byLabel = options.findIndex(o => askKey(o.label) === askKey(answer)) + 1
  const n = /^\d{1,2}$/.test(answer.trim()) ? Number(answer.trim()) : 0
  return byLabel || (n >= 1 && n <= options.length ? n : 0)
}

/** How many colours the app gives call signs: the tokens --slot-1 to --slot-8. */
export const SLOT_COUNT = 8

/** The slot map as the store holds it, keeping only entries whose slot is a whole number in range. */
export function asSlots(value: unknown): Slots {
  const out: Slots = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const [sign, slot] of Object.entries(value as Record<string, unknown>)) {
    if (typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 && slot < SLOT_COUNT) out[sign] = slot
  }
  return out
}

/** A console as slot placing reads it. */
export type Staffed = { callSign: string; status: string; staffedAt?: string }

/**
 * Gives every live console (staffed, or being staffed) a colour slot no other live console holds.
 * In staffing order, each keeps its remembered slot unless a console staffed before it holds that
 * slot. One with no slot, or whose slot is held, takes the lowest free slot no other call sign
 * remembers, else the lowest free slot; with every slot held it has none, and the app draws its chip
 * plain. A stood-down call sign keeps its entry. Returns the same map when nothing changes.
 */
export function placeSlots(map: Slots, seats: readonly Staffed[]): Slots {
  // One seat per call sign, as staffing writes them; a second record under one call sign is ignored.
  const live: Staffed[] = []
  for (const s of seats) if (isLive(s) && !live.some(l => l.callSign === s.callSign)) live.push(s)
  live.sort((a, b) => (a.staffedAt ?? '').localeCompare(b.staffedAt ?? ''))
  const held = new Set<number>()
  const unplaced: string[] = []
  for (const s of live) {
    const slot = map[s.callSign]
    if (slot !== undefined && !held.has(slot)) held.add(slot)
    else unplaced.push(s.callSign)
  }
  if (unplaced.length === 0) return map
  const out: Slots = { ...map }
  let changed = false
  for (const sign of unplaced) {
    const remembered = new Set(Object.entries(out).filter(([other]) => other !== sign).map(([, slot]) => slot))
    const free = Array.from({ length: SLOT_COUNT }, (_, n) => n).filter(n => !held.has(n))
    const slot = free.find(n => !remembered.has(n)) ?? free[0]
    if (slot === undefined) {
      if (sign in out) {
        delete out[sign]
        changed = true
      }
      continue
    }
    held.add(slot)
    if (out[sign] !== slot) {
      out[sign] = slot
      changed = true
    }
  }
  return changed ? out : map
}

// ---- Decisions asked in Flight's chat (MC-125) ----

/** A decision as a Controller's report asks it: the question, and the options with what each does. */
export type Decision = {
  question: string
  options: DecisionOption[]
  urgent?: true
  /** The audience the line's markers name (a founder marker wins over an engineering one); absent when it carried none, and decisionAudience reads that as UNMARKED_AUDIENCE. */
  audience?: Audience
}

/** Who a poll item is for: the founder, or Flight alone (engineering: Flight decides it or runs it, and it never reaches the founder). */
export type Audience = NonNullable<PollItem['audience']>

/**
 * The audience of a question whose line carries no marker. A question the Controller did not mark is
 * engineering, so a Controller still writing the old format sends Flight its questions, never the founder.
 */
export const UNMARKED_AUDIENCE: Audience = 'engineering'

/** The audience of a stored item with no `audience` field, an item written before MC-175: asked as it always was, to the founder. */
export const STORED_AUDIENCE: Audience = 'founder'

/** A marker word opening a decision or to-do line: `founder:`, `engineering:`, or `flight:` (the same as engineering), bare or wrapped in markdown marks (`**founder:**`, a backtick). */
const AUDIENCE_MARK = /^[*_`]*(founder|engineering|flight)[*_`]*\s*:[*_`]*\s*/i
/** Any marker a decision line opens with: the audience words and `urgent`. */
const LINE_MARK = /^[*_`]*(urgent|founder|engineering|flight)[*_`]*\s*:[*_`]*\s*/i

/**
 * The markers opening a line, read from its head: at most one `urgent:` and any number of audience words, in any order.
 * What follows is the text, so a marker word later in a question is part of the question. A founder word among the
 * audience words makes the audience the founder's, wherever it stands in the head: a line cannot say both and be taken
 * as Flight's.
 */
function readMarks(line: string, marks: RegExp): { rest: string; urgent: boolean; audience?: Audience } {
  let rest = line.trim()
  let urgent = false
  const words: string[] = []
  for (let m = marks.exec(rest); m; m = marks.exec(rest)) {
    const word = (m[1] ?? '').toLowerCase()
    if (word === 'urgent') {
      if (urgent) break
      urgent = true
    } else {
      words.push(word)
    }
    rest = rest.slice(m[0].length)
  }
  return { rest, urgent, ...(words.length ? { audience: words.includes('founder') ? ('founder' as const) : ('engineering' as const) } : {}) }
}

/**
 * The first clause of a line once its markers are off: its text up to the first colon, " - " separator, question
 * mark, period or "|", and at most its first six words when none of those comes sooner.
 */
export function firstClause(text: string): string {
  const end = text.search(/:|\s-\s|\?|\.|\|/)
  return (end >= 0 ? text.slice(0, end) : text).split(/\s+/).filter(Boolean).slice(0, 6).join(' ')
}

/** True when the first clause names the founder as a whole word, in any case ("Founder - ...", "for the founder: ...", "FOUNDER DECISION ..."). */
const namesFounder = (text: string): boolean => /\bfounder\b/i.test(firstClause(text))

/**
 * The audience a decision is recorded with. The founder's when its marker says so, when its first clause names the founder
 * (firstClause), or when its question or an option's label or description names an irreversible or outward-facing action (founderKind), whatever the marker; otherwise its marker,
 * else UNMARKED_AUDIENCE.
 */
export function decisionAudience(d: Pick<Decision, 'question' | 'options' | 'audience'>): Audience {
  if (d.audience === 'founder' || namesFounder(d.question) || founderKind([d.question, ...d.options.flatMap(o => [o.label, o.does ?? ''])].join(' '))) return 'founder'
  return d.audience ?? UNMARKED_AUDIENCE
}

/**
 * A to-do line with its markers taken off. A to-do is the founder's unless its line opens with `flight:` or
 * `engineering:`, names no irreversible or outward-facing action (founderKind) and does not name the founder in its
 * first clause (firstClause): a line that only mentions Flight
 * stays the founder's, so a to-do is never taken from the founder by a word in its middle. (A question with no marker
 * is the Controller's engineering question; a to-do with none stays the founder's, since a to-do is by its own
 * definition a step only the founder can take.)
 */
export function todoAudience(text: string): { audience: Audience; text: string } {
  const { rest, audience } = readMarks(text, AUDIENCE_MARK)
  if (audience === undefined) return { audience: 'founder', text }
  return { audience: audience === 'engineering' && !namesFounder(rest) && !founderKind(rest) ? 'engineering' : 'founder', text: rest }
}

/** The audience of a stored item once a report lists its line again: the founder's stays the founder's, and a founder line raises an engineering item. */
export function audienceAfterRelist(stored: Pick<PollItem, 'audience'>, listed: Audience): Audience {
  return routeOf(stored) === 'founder' || listed === 'founder' ? 'founder' : 'engineering'
}

/** Where a poll item goes: the founder, or Flight alone. The one place the stored audience is read. */
export function routeOf(item: Pick<PollItem, 'audience'>): Audience {
  return item.audience ?? STORED_AUDIENCE
}

/** A Controller's report: the status check, its decisions, its note and its to-dos for the founder. */
export type Report = StatusCheck & {
  /** Every decision still open, when the report lists any; [] when it says none; absent when it says nothing. */
  decisions?: Decision[]
  notes?: string
  /** Actions only the founder can take, each with its link. */
  todos?: string[]
}

/** The most decisions one report opens, and the most to-dos; the rest are dropped. */
export const MAX_DECISIONS = 8
export const MAX_TODOS = 12
const QUESTION_MAX = 400
/** The longest decision line read; the rest is dropped before it is split. */
const LINE_MAX = 4000
const LABEL_MAX = 120
const DOES_MAX = 300

/** The two options a decision with none of its own is asked with: a report's blocked line, or a question without options. */
export const GO_NOGO: DecisionOption[] = [
  { label: 'Go', does: 'go ahead as the report says' },
  { label: 'No-go', does: 'do not go ahead' },
]

const BULLET = /^[-*]\s+/
const ITEM = /^\s*(?:[-*\u2022]|\d+[.)])\s+(.*)$/
/** An option written on its own indented line under a decision: `  1) <option>: <what it does>`. */
const OPTION_LINE = /^\s+\(?\d+[):]\s+\S/
const BLOCKS: ['decisions' | 'todos', RegExp][] = [
  ['decisions', /^\s*decisions\s*:\s*(.*)$/i],
  ['todos', /^\s*for you to do\s*:\s*(.*)$/i],
]
const NOTES = /^\s*notes?\s*:\s*(.*)$/i
const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1)}\u2026` : text)

/**
 * One decision line, `[urgent: ][founder: or engineering: ]<question> | 1) <option>: <what it does> | 2) ...`. The numbers are
 * optional; an option's label ends at its first ": ". Fewer than two options is no choice, so it keeps
 * none and is asked as Go or No-go; past MAX_OPTIONS the rest are dropped (AskUserQuestion takes four).
 */
export function parseDecision(line: string): Decision {
  // A line is bounded before it is split or scanned, so a very long one costs nothing.
  const text = line.slice(0, LINE_MAX)
  const [head = '', ...rest] = text.split(/\s+\|\s+/)
  const options = rest
    .map(part => {
      const body = part.trim().replace(/^\(?\d+[).:]\s*/, '')
      const at = body.indexOf(': ')
      const label = clip((at > 0 ? body.slice(0, at) : body).trim(), LABEL_MAX)
      const does = at > 0 ? clip(body.slice(at + 2).trim(), DOES_MAX) : ''
      return does ? { label, does } : { label }
    })
    .filter(o => o.label)
    .slice(0, MAX_OPTIONS)
  const marks = readMarks(head, LINE_MARK)
  const question = marks.rest
  const { urgent } = marks
  // The raw line is scanned, so an option dropped for want of a second cannot hide an irreversible action.
  const audience: Audience | undefined = marks.audience === 'founder' || founderKind(text) ? 'founder' : marks.audience
  return { question: clip(question, QUESTION_MAX), options: options.length >= 2 ? options : [], ...(urgent ? { urgent: true as const } : {}), ...(audience ? { audience } : {}) }
}

/**
 * A Controller's report read whole. Status lines are read as parseStatus reads them. `decisions:` and
 * `for you to do:` open a block of item lines (`- `, `* ` or `1. `); a blank line, a status line or
 * any other line ends it, so a bulleted status line is never an item. The last block of a kind wins,
 * like the last status line, and a nothing-like item opens nothing.
 *
 * A decisions block is the console's whole list, so it is read only when it says something certain:
 * items that parse, or a header that says none. Text on the header line is an item only when it has
 * options (` | `); a header with other text and no item that parses leaves decisions absent, so a
 * malformed block never withdraws the open questions. An indented numbered line under a decision is
 * one more of its options.
 */
export function parseReport(answer: string): Report {
  const status: StatusCheck = {}
  const blocks: { decisions?: string[]; todos?: string[] } = {}
  let saysNone = false
  let notes: string | undefined
  let open: 'decisions' | 'todos' | undefined
  for (const raw of answer.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(BULLET, '')
    const header = BLOCKS.find(([, re]) => re.test(line))
    if (header) {
      const inline = (header[1].exec(line)?.[1] ?? '').trim()
      const kind = header[0]
      // An empty header is not a none: its items say what it is.
      if (kind === 'decisions') saysNone = inline !== '' && isNothing(inline)
      blocks[kind] = isNothing(inline) || (kind === 'decisions' && !/\s\|\s/.test(inline)) ? [] : [inline]
      open = kind
      continue
    }
    const note = NOTES.exec(line)
    const field = FIELDS.find(([, re]) => re.test(line))
    if (open && !note && !field) {
      const list = blocks[open] ?? []
      if (open === 'decisions' && list.length && OPTION_LINE.test(raw)) {
        list[list.length - 1] += ` | ${raw.trim()}`
        continue
      }
      const item = ITEM.exec(raw)
      if (item) {
        const text = (item[1] ?? '').trim()
        if (!isNothing(text)) list.push(text)
        else if (open === 'decisions') saysNone = true
        continue
      }
    }
    open = undefined
    if (note) notes = (note[1] ?? '').trim()
    else if (field) status[field[0]] = (field[1].exec(line)?.[1] ?? '').trim()
  }
  const out: Report = { ...status }
  if (blocks.decisions && (blocks.decisions.length || saysNone)) out.decisions = blocks.decisions.slice(0, MAX_DECISIONS).map(parseDecision)
  if (blocks.todos) out.todos = blocks.todos.slice(0, MAX_TODOS).map(t => clip(t, QUESTION_MAX))
  if (notes !== undefined && !isNothing(notes)) out.notes = notes
  return out
}

/** The options an open item is asked with: a question's own, Go or No-go for a blocked line, Tell or not for a contract change. */
export function optionsOf(item: Partial<Pick<PollItem, 'kind' | 'options' | 'targets'>>): DecisionOption[] {
  if (item.kind === 'question' && item.options && item.options.length >= 2) return item.options
  if (item.kind === 'advisory') {
    const who = (item.targets ?? []).join(', ') || 'the fronts that depend on it'
    return [
      { label: 'Tell them', does: `send it to the Controllers of ${who}; a front with none staffed gets it when one is` },
      { label: 'Don\'t tell', does: 'close it; nothing is sent' },
    ]
  }
  return GO_NOGO
}

/** A decision in a word or two, as the poll and the app say it: GO, NO-GO, or the chosen option. */
export function answerWord(item: Pick<PollItem, 'state'> & Partial<PollItem>): string {
  if (item.state === 'answered') {
    const n = item.choice ?? 0
    return n === 0 ? 'in their own words' : `${n}) ${optionsOf(item)[n - 1]?.label ?? '?'}`
  }
  return item.state === 'no-go' ? 'NO-GO' : 'GO'
}

/** Who answered an item as its Controller is told: Flight when Flight decided it, the founder otherwise (also when Flight passed on the founder's answer, see via), whatever the item's audience. */
const answerer = (item: Pick<PollItem, 'decidedBy'>): string => (item.decidedBy === 'Flight' ? 'Flight' : 'The founder')
/** Said after the answer when Flight typed it for the founder's item: Flight spoke, and the Controller is not told the founder did. */
const report = (item: Pick<PollItem, 'decidedBy' | 'audience'>): string => (item.decidedBy === 'Flight' && routeOf(item) === 'founder' ? ", reporting the founder's words" : '')
/** Said after the item's id when Flight only passed on the founder's own answer. */
const via = (item: Pick<PollItem, 'decidedBy'>): string => (item.decidedBy === 'relayed' ? ' (passed on by Flight)' : '')

/**
 * What a decision tells the Controller that raised the item. A question: the option chosen and what
 * it does, the founder's note, and the question it answers, never the other options or questions. A
 * blocked line or an advisory: GO or NO-GO (option 1 or 2) with the note and the report it answers.
 */
export function decisionText(item: PollItem, choice: number, note: string): string {
  if (choice === 0) {
    return [item.decidedBy === 'Flight' ? `Flight answered ${item.id}${report(item)}: ${note}` : `${answerer(item)} answered ${item.id}${via(item)} in their own words: ${note}`, `Your question: ${item.title}`, `It answers your report of ${item.at.slice(0, 16)}.`].join('\n')
  }
  if (item.kind === 'question') {
    const o = optionsOf(item)[choice - 1]
    return [
      `${answerer(item)} answered ${item.id}${via(item)}${report(item)}: ${choice}) ${o?.label ?? '?'}${o?.does ? ` - ${o.does}` : ''}.${note ? ` Note: ${note}` : ''}`,
      `Your question: ${item.title}`,
      `It answers your report of ${item.at.slice(0, 16)}.`,
    ].join('\n')
  }
  return [
    `${choice === 2 ? 'NO-GO' : 'GO'} from the founder on ${item.id}${note ? `: ${note}` : '.'}`,
    `It answers your report of ${item.at.slice(0, 16)}:`,
    item.detail,
  ].join('\n')
}

/** What the Controller that raised a closed item is told of how it closed; undefined while open or superseded. */
export function outcomeText(item: PollItem): string | undefined {
  if (item.state === 'dismissed') return `The founder dismissed ${item.id}: ${item.title}. Drop it; do not raise it again.`
  if (item.state === 'done') return item.decidedBy === 'Flight' ? `Flight ran your to-do ${item.id}: ${item.title}` : `The founder checked off your to-do ${item.id}: ${item.title}`
  if (item.state === 'answered') return decisionText(item, item.choice ?? 0, item.note ?? '')
  if (item.state === 'go' || item.state === 'no-go') return decisionText(item, item.choice ?? (item.state === 'no-go' ? 2 : 1), item.note ?? '')
  return undefined
}

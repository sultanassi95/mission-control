import { expect, test } from 'claude-code/testing'

import type { LoopEntry, PollItem } from '../types'
import { advisoryText, answerWord, ASK_AGAIN, ASK_BATCH, askPrompt, asSlots, choiceOf, DECIDE_BATCH, decidePrompt, decisionAudience, decisionText, dependentsOf, freeSign, GO_NOGO, isAsked, isNothing, latestStatus, liveSeat, matchAnswers, MAX_DECISIONS, MAX_OPTIONS, MAX_TODOS, askedThroughHeader, headerVerdict, audienceAfterRelist, founderKind, migratePoll, newTodos, nextAsks, nextForFlight, optionsOf, outcomeText, parseDecision, parseReport, parseStatus, placeSlots, plainReason, POLL_ID, pollId, prSignature, prsIn, routeOf, sameItem, SAID_MAX, SLOT_COUNT, todoAudience } from './loops'
import type { StoredPollItem } from './loops'

// The refusal MI1's GO met on 2026-10-16, in part: written for the model, not for the founder.
const AUTO_MODE = 'The server-side auto mode classifier gave no verdict for SendMessage: the request that produced this action did not ask for one. Issue the action again once, as-is; if it is denied again, continue with other tasks and tell the user.'

const item = (over: Partial<PollItem>): PollItem => ({ id: 'MI1', at: '2026-10-16T00:30:12.000Z', from: 'MISSION-CONTROL', kind: 'gate', title: 'approve the plan', detail: 'blocked on you: approve the plan', state: 'go', agentId: 'a1', ...over })
// One entry per call sign, as staffing writes them: MISSION-CONTROL was staffed again (a1 replaced a0).
const SEATS = [
  { callSign: 'MISSION-CONTROL', agentId: 'a1', status: 'staffed' },
  { callSign: 'ACME', agentId: 'k1', status: 'stood-down' },
]

test('a status check is read wherever its lines sit, bullets allowed', () => {
  expect(parseStatus('quoted earlier: blocked on you: fake\nstate: ok\nblocked on you: real one').blocked).toBe('real one')
  const s = parseStatus('Results above.\n- state: tests green\nshipped: PR #4\nblocked on you: approve the schema change\nnext: wait\ncontract: /v1/media now returns ids')
  expect(s).toEqual({ state: 'tests green', shipped: 'PR #4', blocked: 'approve the schema change', next: 'wait', contract: '/v1/media now returns ids' })
  expect(parseStatus('dismissed')).toEqual({})
})

const REPORT_TEXT = 'Results above.\nstate: lane 3 under way\nshipped: PR #4\nblocked on you: nothing\nnext: wait'
let clockMin = 0
// Entries in recording order, one minute apart from 2026-12-09T09:00Z unless an instant is given.
const entry = (from: string, text: string, kind: LoopEntry['kind'] = 'status', at?: string): LoopEntry => ({ at: at ?? new Date(Date.parse('2026-12-09T09:00:00.000Z') + clockMin++ * 60_000).toISOString(), from, to: 'FLIGHT', kind, text })
const TOKEN = '0123456789abcdef0123456789abcdef0123456789abcdef'
const redact = (t: string) => t.replace(/\b[0-9a-f]{48}\b/gi, '<token>')

test('a console keeps its latest report when a plain reply came after it, and says the reply beside it', () => {
  const report = entry('MC', REPORT_TEXT)
  const got = latestStatus([report, entry('MC', 'The merge order is settled and the suite is running.')], 'MC')
  expect(got.report.state).toBe('lane 3 under way')
  expect(got.reportAt).toBe(report.at)
  expect(got.said).toBe('The merge order is settled and the suite is running.')
  // The newest report wins over an older one, and a plain reply between them changes nothing.
  const older = entry('MC', 'state: old')
  const newer = entry('MC', 'state: new')
  const two = latestStatus([older, entry('MC', 'only prose'), newer], 'MC')
  expect(two.report.state).toBe('new')
  expect(two.reportAt).toBe(newer.at)
  expect(two.said).toBeUndefined()
})

test('a reply with one field line never replaces the last report', () => {
  // The reply carries a next: line, the shape a note takes; the report before it still stands.
  const report = entry('MC', REPORT_TEXT)
  const next = latestStatus([report, entry('MC', 'Merged into the epic.\nNext: run the suite and report.')], 'MC')
  expect(next.report).toEqual({ state: 'lane 3 under way', shipped: 'PR #4', blocked: 'nothing', next: 'wait' })
  expect(next.said).toBe('Merged into the epic.')
  // A bare blocked line is a reply too.
  const blocked = latestStatus([report, entry('MC', 'blocked on you: nothing')], 'MC')
  expect(blocked.report.state).toBe('lane 3 under way')
  expect(blocked.said).toBe('blocked on you: nothing')
  // With no report before it, such a note leaves the report empty and the card its line.
  const alone = latestStatus([entry('MC', 'blocked on you: nothing')], 'MC')
  expect(alone.report).toEqual({})
  expect(alone.said).toBe('blocked on you: nothing')
})

test('a console with no report in its entries has an empty report, and other call signs and kinds are not read', () => {
  expect(latestStatus([entry('MC', 'only prose')], 'MC').report).toEqual({})
  expect(latestStatus([], 'MC')).toEqual({ report: {} })
  expect(latestStatus([entry('OTHER', REPORT_TEXT), entry('MC', REPORT_TEXT, 'call')], 'MC')).toEqual({ report: {} })
  // A line that names the state with nothing after it is not a report.
  expect(latestStatus([entry('MC', 'state:')], 'MC').report).toEqual({})
})

test('only entries recorded since the console was staffed count, so a restaffed call sign never shows its predecessor', () => {
  const before = entry('MC', REPORT_TEXT, 'status', '2026-12-09T08:00:00.000Z')
  const at = entry('MC', 'state: first light', 'status', '2026-12-09T09:00:00.000Z')
  const prose = entry('MC', 'Reading the hub.', 'status', '2026-12-09T09:30:00.000Z')
  const since = '2026-12-09T09:00:00.000Z'
  const fresh = latestStatus([before, prose], 'MC', { since })
  expect(fresh.report).toEqual({})
  expect(fresh.reportAt).toBeUndefined()
  expect(fresh.said).toBe('Reading the hub.')
  // An entry at the very instant of staffing counts.
  expect(latestStatus([before, at, prose], 'MC', { since }).report.state).toBe('first light')
  // Without a staffing time (or one that is not a time) nothing is cut.
  expect(latestStatus([before, prose], 'MC').report.state).toBe('lane 3 under way')
  expect(latestStatus([before, prose], 'MC', { since: 'not a time' }).report.state).toBe('lane 3 under way')
})

test('the line a console said is the first line of its newest entry, bounded to one line', () => {
  expect(latestStatus([entry('MC', 'older'), entry('MC', '\n  Merged the epic.  \nSecond line.')], 'MC').said).toBe('Merged the epic.')
  const long = latestStatus([entry('MC', 'x'.repeat(SAID_MAX + 50))], 'MC').said!
  expect([...long].length).toBe(SAID_MAX)
  expect(long.endsWith('…')).toBe(true)
  expect(latestStatus([entry('OTHER', 'hi'), entry('MC', 'ping', 'call')], 'MC').said).toBeUndefined()
  expect(latestStatus([entry('MC', '   \n ')], 'MC').said).toBeUndefined()
})

test('the reply line is redacted before it is bounded, so a token the bound would cut never survives in part', () => {
  // The token starts before the bound and ends after it: cut first, its 30-odd leading characters would be too short for any pattern to match.
  const line = `${'z'.repeat(SAID_MAX - 20)} ${TOKEN} after`
  const said = latestStatus([entry('MC', line)], 'MC', { redact }).said!
  expect(said).toContain('<token>')
  expect(said).not.toMatch(/[0-9a-f]{8}/)
})

test('the reply line is bounded by code points, so a surrogate pair is never split', () => {
  const said = latestStatus([entry('MC', `${'a'.repeat(SAID_MAX - 2)}\u{1F600}${'b'.repeat(5)}`)], 'MC').said!
  expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(said)).toBe(false)
  expect([...said].length).toBe(SAID_MAX)
  expect(said.endsWith('\u{1F600}…')).toBe(true)
})

test('nothing-values do not open a gate', () => {
  for (const v of ['', 'none', 'Nothing.', 'nothing from the founder', 'n/a', '-', undefined]) expect(isNothing(v)).toBe(true)
  expect(isNothing('nothing yet')).toBe(true)
  expect(isNothing('nothing yet. The design decision is whether to import it.')).toBe(false)
  expect(isNothing('none of this is safe to merge until you approve')).toBe(false)
  expect(isNothing('merge PR #19')).toBe(false)
})

test('poll ids are short and stable, dependents come from other fronts\' maps', () => {
  expect(pollId('FIELDKIT-API', 3)).toBe('FI3')
  expect(dependentsOf('api', [{ front: 'fieldkit', text: 'api --> web' }, { front: 'shelf', text: 'uses fieldkit api for media' }, { front: 'initech', text: 'nothing' }], 'fieldkit')).toEqual(['shelf'])
})

test('a free call sign is the plain one, else the lowest free number, and a label\'s sign as given', () => {
  expect(freeSign('fieldkit', undefined, new Set())).toBe('FIELDKIT')
  expect(freeSign('fieldkit', undefined, new Set(['FIELDKIT']))).toBe('FIELDKIT-2')
  expect(freeSign('fieldkit', undefined, new Set(['FIELDKIT', 'FIELDKIT-2']))).toBe('FIELDKIT-3')
  expect(freeSign('fieldkit-api', undefined, new Set(['FIELDKIT', 'FIELDKIT-API']))).toBe('FIELDKIT-API-2')
  expect(freeSign('fieldkit', 'swd_05', new Set(['FIELDKIT-SWD-05']))).toBe('FIELDKIT-SWD-05')
})

test('PRs named in a report are found, and a PR signature changes when checks or comments do', () => {
  expect(prsIn('shipped: opened PR #236; see https://github.com/o/r/pull/17 and pull request #9')).toEqual([236, 17, 9])
  expect(prsIn('state: nothing')).toEqual([])
  const a = prSignature({ state: 'OPEN', comments: [], statusCheckRollup: [{ conclusion: 'FAILURE' }] })
  const b = prSignature({ state: 'OPEN', comments: [{}], statusCheckRollup: [{ conclusion: 'SUCCESS' }] })
  expect(a === b).toBe(false)
  expect(prSignature({ state: 'OPEN', comments: [{}] })).toBe(prSignature({ state: 'OPEN', comments: [{}] }))
  expect(prSignature({ state: 'OPEN', statusCheckRollup: [{ status: 'IN_PROGRESS' }] })).toBeUndefined()
})

test('a decision reaches only the staffed console of the agent that raised it', () => {
  expect(liveSeat(item({ agentId: 'a1' }), SEATS)?.agentId).toBe('a1')
  // An older agent under the same call sign is not reached through the console staffed now.
  expect(liveSeat(item({ agentId: 'a0' }), SEATS)).toBeUndefined()
  expect(liveSeat(item({ agentId: 'k1', from: 'ACME' }), SEATS)).toBeUndefined()
  // An item opened before agent ids were recorded goes to the console staffed under its call sign.
  expect(liveSeat(item({ agentId: '' }), SEATS)?.agentId).toBe('a1')
  expect(liveSeat(item({ agentId: '', from: 'ACME' }), SEATS)).toBeUndefined()
})

test('a refusal reads as one plain sentence, never as the engine\'s instructions to the model', () => {
  expect(plainReason(AUTO_MODE)).toBe('Auto mode blocked the message.')
  expect(plainReason('no agent recorded for this item')).toBe('No Controller was staffed to receive it.')
  expect(plainReason('No agent named a9 was found')).toBe('The Controller could not be found; its session may have ended.')
  expect(plainReason('Permission to use SendMessage denied by a rule')).toBe('A permission rule blocked the message.')
  expect(plainReason('socket closed')).toBe('The message could not be delivered.')
})

test('the next Controller is told each advisory held for its front, in one message', () => {
  const advisory = { id: 'p1', front: 'mission-control', text: 'Advisory from Flight: ACME reports a contract change: /v1 ids.', at: '2026-10-16T00:40:00.000Z' }
  const text = advisoryText('MISSION-CONTROL', [advisory])
  expect(text).toContain('Held for the next MISSION-CONTROL Controller')
  expect(text).toContain('ACME reports a contract change: /v1 ids.')
  expect(advisoryText('MISSION-CONTROL', [])).toBe('')
})

// ---- Call-sign colours (MC-129) ----

const T0 = '2026-10-16T08:00:00.000Z'
const T1 = '2026-10-16T09:00:00.000Z'
const T2 = '2026-10-16T09:05:00.000Z'
const seat = (callSign: string, staffedAt: string, status = 'staffed') => ({ callSign, staffedAt, status })

test('two Controllers staffed together never share a colour, the first staffed taking the lowest', () => {
  expect(placeSlots({}, [seat('SHELF', T2), seat('FIELDKIT', T1)])).toEqual({ FIELDKIT: 0, SHELF: 1 })
  // A console still being staffed holds its colour as well.
  expect(placeSlots({ FIELDKIT: 0 }, [seat('FIELDKIT', T1), seat('SHELF', T2, 'staffing')])).toEqual({ FIELDKIT: 0, SHELF: 1 })
})

test('a call sign staffed again keeps its colour, and the same map comes back when nothing moves', () => {
  const map = { FIELDKIT: 3, SHELF: 5 }
  expect(placeSlots(map, [seat('FIELDKIT', T1), seat('SHELF', T2)])).toBe(map)
  // A second record under one call sign is not a second console.
  expect(placeSlots(map, [seat('FIELDKIT', T1), seat('FIELDKIT', T2, 'staffing'), seat('SHELF', T2)])).toBe(map)
})

test('when a console staffed earlier holds the colour a call sign remembers, the later one moves to a colour no other call sign remembers', () => {
  const map = { FIELDKIT: 2, SHELF: 2, 'MISSION-CONTROL': 0 }
  expect(placeSlots(map, [seat('SHELF', T2), seat('FIELDKIT', T1), seat('MISSION-CONTROL', T0, 'stood-down')])).toEqual({ FIELDKIT: 2, SHELF: 1, 'MISSION-CONTROL': 0 })
})

test('a stood-down Controller keeps its colour, and one staffed after it takes another while one is free', () => {
  expect(placeSlots({ 'MISSION-CONTROL': 0 }, [seat('MISSION-CONTROL', T0, 'stood-down'), seat('FIELDKIT', T1)])).toEqual({ 'MISSION-CONTROL': 0, FIELDKIT: 1 })
  // Every free colour remembered by another call sign: the lowest free one is taken.
  const all = Object.fromEntries(Array.from({ length: SLOT_COUNT }, (_, n) => [`OLD-${n}`, n]))
  expect(placeSlots(all, [seat('FIELDKIT', T1)]).FIELDKIT).toBe(0)
})

test('a ninth Controller staffed beside eight has no colour, so the app draws its chip plain', () => {
  const eight = Array.from({ length: SLOT_COUNT }, (_, n) => seat(`FRONT-${n}`, `2026-10-16T09:0${n}:00.000Z`))
  const map = { ...Object.fromEntries(eight.map((s, n) => [s.callSign, n])), NINTH: 3 }
  const placed = placeSlots(map, [...eight, seat('NINTH', '2026-10-16T09:30:00.000Z')])
  expect(placed.NINTH).toBeUndefined()
  expect(eight.map(s => placed[s.callSign])).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
})

test('a stored slot map keeps only whole slot numbers in range', () => {
  expect(asSlots({ FIELDKIT: 1, SHELF: SLOT_COUNT, A: -1, B: 1.5, C: '2', D: null })).toEqual({ FIELDKIT: 1 })
  for (const bad of [undefined, null, 'x', 3, [1, 2]]) expect(asSlots(bad)).toEqual({})
})

// ---- Decisions asked in Flight's chat (MC-125) ----

const REPORT = [
  'state: MC-136 planned',
  'shipped: nothing',
  'blocked on you: two decisions below',
  'next: build once answered',
  'decisions:',
  '- Which branch should MC-136 build on? | 1) The epic branch: lands with MC-124\'s PR | 2) Its own branch off main: a separate PR after MC-124',
  '- Keep the old Poll for a week? | 1) Keep it: both views for a week | 2) Drop it: read-only from today',
  'notes: the sweep found 0 hits',
  'for you to do:',
  '- Close PR #31 https://github.com/o/r/pull/31',
].join('\n')

test('a report\'s decisions, notes and to-dos are read as blocks, each decision with its options and what each does', () => {
  const r = parseReport(REPORT)
  expect(r.state).toBe('MC-136 planned')
  expect(r.blocked).toBe('two decisions below')
  expect(r.next).toBe('build once answered')
  expect(r.notes).toBe('the sweep found 0 hits')
  expect(r.todos).toEqual(['Close PR #31 https://github.com/o/r/pull/31'])
  expect(r.decisions).toEqual([
    { question: 'Which branch should MC-136 build on?', options: [{ label: 'The epic branch', does: 'lands with MC-124\'s PR' }, { label: 'Its own branch off main', does: 'a separate PR after MC-124' }] },
    { question: 'Keep the old Poll for a week?', options: [{ label: 'Keep it', does: 'both views for a week' }, { label: 'Drop it', does: 'read-only from today' }] },
  ])
  // The status check the console card reads is the same as before.
  expect(parseStatus(REPORT)).toEqual({ state: 'MC-136 planned', shipped: 'nothing', blocked: 'two decisions below', next: 'build once answered' })
})

test('a decision with fewer than two options keeps none, and is asked as Go or No-go', () => {
  expect(parseDecision('Which port?')).toEqual({ question: 'Which port?', options: [] })
  expect(parseDecision('Which port? | 1) 4777: the default')).toEqual({ question: 'Which port?', options: [] })
  // A merge is the founder's, so the audience says so even when the option is dropped.
  expect(parseDecision('Merge PR #12 now? | 1) Yes: merge it')).toEqual({ question: 'Merge PR #12 now?', options: [], audience: 'founder' })
  // An option with no "what it does" keeps its label alone; a label may hold a colon with no space after it.
  expect(parseDecision('Port? | 1) 4777 | 2) 8080:alt')).toEqual({ question: 'Port?', options: [{ label: '4777' }, { label: '8080:alt' }] })
  expect(optionsOf({ kind: 'question', options: [] })).toEqual(GO_NOGO)
  expect(optionsOf({ kind: 'gate' })).toEqual(GO_NOGO)
  expect(GO_NOGO.map(o => o.label)).toEqual(['Go', 'No-go'])
  const tell = optionsOf({ kind: 'advisory', targets: ['shelf'] })
  expect(tell.map(o => o.label)).toEqual(['Tell them', 'Don\'t tell'])
  expect(tell[0]?.does).toContain('shelf')
})

test('nothing-like lines open nothing: an empty decisions block is an empty list, a missing one is no list', () => {
  expect(parseReport('state: ok\nnotes: fyi only\ncontract: none').decisions).toBeUndefined()
  expect(parseReport('state: ok\ndecisions: none').decisions).toEqual([])
  expect(parseReport('decisions:\n- none\nnext: wait').decisions).toEqual([])
  expect(parseReport('for you to do: nothing').todos).toEqual([])
  expect(parseReport('state: ok').todos).toBeUndefined()
  // The lines that opened empty gates on 2026-10-16 (SM31, TA26).
  for (const v of ['none new.', 'nothing new', 'Nothing new from me', 'none open']) expect(isNothing(v)).toBe(true)
  expect(isNothing('nothing new is safe to merge until you approve')).toBe(false)
})

test('a decisions block withdraws the open questions only when it is certain: items that parse, or a header that says none', () => {
  // Said none, in more words than "none".
  for (const v of ['none right now', 'none pending', 'nothing at the moment']) expect(parseReport(`decisions: ${v}`).decisions).toEqual([])
  // Header text that is not a decision, and nothing beneath that parses: no list, so nothing is withdrawn.
  expect(parseReport('decisions: see below\nWhich branch? A or B\nnext: wait').decisions).toBeUndefined()
  expect(parseReport('decisions:\nWhich branch? A or B').decisions).toBeUndefined()
  // Header text with options is a decision.
  expect(parseReport('decisions: Ship it? | 1) Yes: ship | 2) No: wait').decisions?.map(d => d.question)).toEqual(['Ship it?'])
  // Options on their own indented lines belong to the decision above them.
  const folded = parseReport('decisions:\n- Which branch?\n  1) The epic: one review\n  2) Main: a later PR\n- Keep the old Poll? | 1) Yes: a week | 2) No: today').decisions
  expect(folded?.map(d => `${d.question} ${d.options.map(o => o.label).join('/')}`)).toEqual(['Which branch? The epic/Main', 'Keep the old Poll? Yes/No'])
  // CRLF reads as LF.
  expect(parseReport('state: ok\r\ndecisions: none\r\nfor you to do:\r\n- Close PR #31\r\n').todos).toEqual(['Close PR #31'])
  expect(parseReport('state: ok\r\ndecisions: none\r\n').decisions).toEqual([])
})

test('a status line ends a block, and a bulleted status line inside one is never a decision', () => {
  const r = parseReport('decisions:\n- Ship it? | 1) Yes: ship | 2) No: wait\n- next: wait for the founder\n- state: planned')
  expect(r.decisions?.map(d => d.question)).toEqual(['Ship it?'])
  expect(r.next).toBe('wait for the founder')
  expect(r.state).toBe('planned')
  // A blank line ends a block too; the line after it is not an item.
  expect(parseReport('for you to do:\n- close #3\n\n- an aside').todos).toEqual(['close #3'])
  // The last decisions block is the one that counts, like the last status line.
  expect(parseReport('decisions:\n- old? | 1) a: x | 2) b: y\nstate: s\ndecisions:\n- new? | 1) c: x | 2) d: y').decisions?.map(d => d.question)).toEqual(['new?'])
})

test('a report holds at most MAX_DECISIONS decisions and MAX_TODOS to-dos, and long text is cut', () => {
  const many = ['decisions:', ...Array.from({ length: MAX_DECISIONS + 3 }, (_, k) => `- Q${k}? | 1) a: x | 2) b: y`), 'for you to do:', ...Array.from({ length: MAX_TODOS + 3 }, (_, k) => `- T${k}`)].join('\n')
  const r = parseReport(many)
  expect(r.decisions).toHaveLength(MAX_DECISIONS)
  expect(r.todos).toHaveLength(MAX_TODOS)
  expect(parseDecision(`${'q'.repeat(900)} | 1) a: x | 2) b: y`).question.length).toBeLessThanOrEqual(400)
})

const QUESTION = item({ id: 'MI7', kind: 'question', state: 'open', title: 'Which branch should MC-136 build on?', options: [{ label: 'The epic branch', does: 'lands with MC-124\'s PR' }, { label: 'Its own branch off main', does: 'a separate PR after MC-124' }] })

test('an answered question reads as the option chosen, or as the founder\'s own words', () => {
  expect(answerWord({ ...QUESTION, state: 'answered', choice: 2 })).toBe('2) Its own branch off main')
  expect(answerWord({ ...QUESTION, state: 'answered', choice: 0, note: 'neither' })).toBe('in their own words')
  expect(answerWord(item({ state: 'no-go' }))).toBe('NO-GO')
})

test('the Controller is told the option chosen and what it does, and only that question', () => {
  const text = decisionText(QUESTION, 2, 'after the sweep')
  expect(text).toContain('The founder answered MI7: 2) Its own branch off main - a separate PR after MC-124.')
  expect(text).toContain('Note: after the sweep')
  expect(text).toContain('Your question: Which branch should MC-136 build on?')
  expect(text).not.toContain('The epic branch')
  // An answer in the founder's own words is passed on as written.
  expect(decisionText(QUESTION, 0, 'wait for MC-124 to merge')).toContain('The founder answered MI7 in their own words: wait for MC-124 to merge')
  // A legacy gate keeps its GO or NO-GO and the report it answers.
  const gate = decisionText(item({ state: 'open' }), 2, '')
  expect(gate).toContain('NO-GO from the founder on MI1.')
  expect(gate).toContain('blocked on you: approve the plan')
})

// ---- Flight asks the Controllers' questions itself (MC-163) ----

test('a decision takes at most four options, the most AskUserQuestion shows, and may be marked urgent', () => {
  const six = parseDecision('Which? | 1) a: x | 2) b: x | 3) c: x | 4) d: x | 5) e: x | 6) f: x')
  expect(six.options.map(o => o.label)).toEqual(['a', 'b', 'c', 'd'])
  expect(MAX_OPTIONS).toBe(4)
  expect(parseDecision('urgent: Roll back the deploy? | 1) Yes: roll back | 2) No: keep it')).toEqual({ question: 'Roll back the deploy?', options: [{ label: 'Yes', does: 'roll back' }, { label: 'No', does: 'keep it' }], urgent: true, audience: 'founder' })
  expect(parseDecision('Roll back? | 1) Yes: now | 2) No: wait').urgent).toBeUndefined()
})

test('the stored poll is migrated with nothing open lost: an undelivered or held answer is open again, send marks dropped', () => {
  const stored: StoredPollItem[] = [
    item({ id: 'MI1', state: 'go', choice: 1, decidedAt: '2026-10-16T00:37:00.000Z' }),
    { ...item({ id: 'MI2', state: 'go', choice: 1, decidedAt: '2026-10-16T00:37:00.000Z' }), undelivered: 'auto mode' },
    { ...QUESTION, id: 'MI3', state: 'answered', choice: 2, held: '2026-10-16T01:00:00.000Z' },
    { ...QUESTION, id: 'MI4', sentAt: '2026-10-16T01:00:00.000Z' },
    item({ id: 'MI5', kind: 'todo', state: 'open', title: 'Close PR #31' }),
    { ...item({ id: 'MI6', state: 'dismissed' }), undelivered: 'auto mode' },
  ]
  const { items, reopened } = migratePoll(stored)
  expect(reopened).toEqual(['MI2', 'MI3'])
  expect(items.map(p => `${p.id} ${p.state}`)).toEqual(['MI1 go', 'MI2 open', 'MI3 open', 'MI4 open', 'MI5 open', 'MI6 dismissed'])
  expect(items).toHaveLength(stored.length)
  expect(items.filter(p => p.state === 'open')).toHaveLength(stored.filter(p => p.state === 'open').length + 2)
  for (const p of items as StoredPollItem[]) expect(`${p.id} ${'undelivered' in p} ${'held' in p} ${'sentAt' in p}`).toBe(`${p.id} false false false`)
  expect(items[2]?.choice).toBeUndefined()
  expect(items[0]).toBe(stored[0])
  // Read twice, nothing changes the second time.
  expect(migratePoll(items).items.every((p, k) => p === items[k])).toBe(true)
})

const asked = (id: string, at: string, over: Partial<PollItem> = {}): PollItem => ({ ...QUESTION, id, at, ...over })

test('Flight is put at most four open questions at a time, urgent first, then oldest, and one it never asked again later', () => {
  const now = Date.parse('2026-10-20T12:00:00.000Z')
  const items = [
    asked('MI1', '2026-10-20T10:00:00.000Z'),
    asked('MI2', '2026-10-20T09:00:00.000Z'),
    asked('MI3', '2026-10-20T11:00:00.000Z', { urgent: true }),
    asked('MI4', '2026-10-20T08:00:00.000Z', { kind: 'todo' }),
    asked('MI5', '2026-10-20T08:30:00.000Z', { kind: 'gate', options: undefined }),
    asked('MI6', '2026-10-20T07:00:00.000Z', { state: 'answered', choice: 1 }),
    asked('MI7', '2026-10-20T11:30:00.000Z'),
    asked('MI8', '2026-10-20T07:30:00.000Z', { askedAt: new Date(now - 60_000).toISOString() }),
    asked('MI9', '2026-10-20T07:40:00.000Z', { askedAt: new Date(now - ASK_AGAIN - 1).toISOString() }),
  ]
  expect(ASK_BATCH).toBe(4)
  expect(nextAsks(items, now, SEATS).map(p => p.id)).toEqual(['MI3', 'MI9', 'MI5', 'MI2'])
  expect(nextAsks([], now, SEATS)).toEqual([])
  // A question from a Controller no longer staffed is not asked: its answer would reach nobody.
  expect(nextAsks([asked('MI0', '2026-10-20T06:00:00.000Z', { agentId: 'a0' }), asked('AC1', '2026-10-20T06:00:00.000Z', { from: 'ACME', agentId: 'k1' }), ...items], now, SEATS).map(p => p.id)).toEqual(['MI3', 'MI9', 'MI5', 'MI2'])
  expect(isAsked(items[3]!)).toBe(false)
})

test('the prompt tells Flight to ask with one AskUserQuestion call, each header its id, and to leave delivery to the fleet', () => {
  const text = askPrompt([{ ...QUESTION, urgent: true }, item({ id: 'MI2', state: 'open', title: 'merge the fix' })])
  expect(text).toContain('Controllers ask the founder 2 questions')
  expect(text).toContain('one AskUserQuestion call')
  expect(text).toContain('header exactly its id')
  expect(text).toContain('Do not send the answers yourself')
  expect(text).toContain('id MI7 (MISSION-CONTROL, urgent): Which branch should MC-136 build on?')
  expect(text).toContain('  2) Its own branch off main: a separate PR after MC-124')
  expect(text).toContain('id MI2 (MISSION-CONTROL): merge the fix')
  expect(text).toContain('  1) Go: go ahead as the report says')
  expect(askPrompt([QUESTION])).toContain('A Controller asks the founder a question')
})

test('answers are matched to the questions they answer, by id in the header, else by the question\'s text (marked as a text-only match)', () => {
  const items = [QUESTION, item({ id: 'MI2', state: 'open', title: 'merge the fix' }), asked('MI3', QUESTION.at, { title: 'A closed one', state: 'answered' })]
  const qs = [
    { header: 'MI7', question: 'Which branch should MC-136 build on?' },
    { header: 'Merge', question: 'merge  the FIX' },
    { header: 'MI3', question: 'A closed one' },
    { header: 'Other', question: 'Something Flight asked itself' },
  ]
  const answers = { 'Which branch should MC-136 build on?': 'Its own branch off main', 'merge  the FIX': '2', 'A closed one': 'Go', 'Something Flight asked itself': 'yes' }
  expect(matchAnswers(items, qs, answers).map(m => `${m.item.id} ${m.choice} ${m.note}`)).toEqual(['MI7 2 ', 'MI2 2 '])
  // The founder's own words are choice 0, kept as the note; an empty answer matches nothing.
  expect(matchAnswers(items, [qs[0]!], { [qs[0]!.question]: 'neither, wait for the merge' }).map(m => `${m.choice} ${m.note}`)).toEqual(['0 neither, wait for the merge'])
  expect(matchAnswers(items, [qs[0]!], { [qs[0]!.question]: '  ' })).toEqual([])
})

// ---- To-dos that repeat an open one (MC-170) ----

test('a to-do with the same words and links as an open one is not new, however it is marked up; a different link or wording is', () => {
  const open = ['Merge annotation-studio #225 https://github.com/o/annotation-studio/pull/225']
  expect(newTodos(open, [
    'Merge annotation-studio #225 https://github.com/o/annotation-studio/pull/225',
    '**Merge** annotation-studio #225: https://github.com/o/annotation-studio/pull/225.',
    'merge `annotation-studio` #225 (https://github.com/o/annotation-studio/pull/225)',
    'Merge annotation-studio #226 https://github.com/o/annotation-studio/pull/226',
    'Merge annotation-studio #225 once CI is green https://github.com/o/annotation-studio/pull/225',
    'Merge annotation-studio #225 **https://github.com/o/annotation-studio/pull/225**',
    'Merge annotation-studio #225 `https://github.com/o/annotation-studio/pull/225`',
    'Merge annotation-studio #225 "https://github.com/o/annotation-studio/pull/225".',
  ])).toEqual([false, false, false, true, true, false, false, false])
  // A tracker key is a link: the same words with another issue key are a different to-do.
  expect(newTodos(['Link VEN-263 to VEN-209'], ['Link VEN-263 to VEN-209.', 'Link VEN-267 to VEN-211'])).toEqual([false, true])
})

test('a to-do repeated inside one report opens once; with nothing open, the first of each opens', () => {
  expect(newTodos([], ['Hand-test the release', 'Hand-test the release.', 'Close PR #31'])).toEqual([true, false, true])
  expect(newTodos([], [])).toEqual([])
})

test('two items are the same thing: to-dos by their words and links, others by kind and title, never across kinds', () => {
  const q = item({ kind: 'question', title: 'Which base for MC-136?' })
  expect(sameItem(q, { kind: 'question', title: '  which BASE for  MC-136? ' })).toBe(true)
  expect(sameItem(q, { kind: 'gate', title: 'Which base for MC-136?' })).toBe(false)
  expect(sameItem(q, { kind: 'question', title: 'After MI7: which base for MC-136?' })).toBe(false)
  const t = item({ kind: 'todo', title: '**Close** PR #31: https://github.com/o/r/pull/31.' })
  expect(sameItem(t, { kind: 'todo', title: 'Close PR #31 https://github.com/o/r/pull/31' })).toBe(true)
  expect(sameItem(t, { kind: 'todo', title: 'Close PR #32 https://github.com/o/r/pull/32' })).toBe(false)
  expect(sameItem(t, { kind: 'question', title: 'Close PR #31 https://github.com/o/r/pull/31' })).toBe(false)
})

test('a closed item\'s outcome is what its Controller is told; an open or superseded one has none', () => {
  const q = item({ id: 'MI7', kind: 'question', title: 'Squash or merge?', options: [{ label: 'Squash', does: 's' }, { label: 'Merge', does: 'm' }] })
  expect(outcomeText({ ...q, state: 'answered', choice: 2 })?.split('\n')[0]).toBe('The founder answered MI7: 2) Merge - m.')
  expect(outcomeText({ ...q, state: 'answered', choice: 0, note: 'wait' })?.split('\n')[0]).toBe('The founder answered MI7 in their own words: wait')
  expect(outcomeText({ ...item({}), state: 'no-go' })?.split('\n')[0]).toBe('NO-GO from the founder on MI1.')
  expect(outcomeText({ ...q, state: 'dismissed' })).toBe('The founder dismissed MI7: Squash or merge?. Drop it; do not raise it again.')
  expect(outcomeText({ ...q, kind: 'todo', state: 'done' })).toBe('The founder checked off your to-do MI7: Squash or merge?')
  expect(outcomeText({ ...q, state: 'open' })).toBeUndefined()
  expect(outcomeText({ ...q, state: 'superseded' })).toBeUndefined()
})

test('a typed answer is an option by its label first, ignoring case and spacing, then by its number, else 0 for words', () => {
  const q = item({ kind: 'question', options: [{ label: 'Keep it' }, { label: 'Drop it' }] })
  expect(choiceOf(q, 'drop  it')).toBe(2)
  expect(choiceOf(q, ' 1 ')).toBe(1)
  expect(choiceOf(q, '3')).toBe(0)
  expect(choiceOf(q, 'neither')).toBe(0)
  expect(choiceOf(item({ kind: 'question', options: [{ label: '2' }, { label: 'Other' }] }), '2')).toBe(1)
  expect(choiceOf(item({ kind: 'gate' }), 'no-go')).toBe(2)
})

test('a poll id is two letters and a number, read in any case', () => {
  for (const id of ['MI7', 'mi7', 'Ta24']) expect(POLL_ID.test(id)).toBe(true)
  for (const id of ['M7', 'MIS7', 'MI', '7', 'MI7x']) expect(POLL_ID.test(id)).toBe(false)
})

// ---- Who reads each decision and to-do (MC-175) ----

/** A report's decisions and to-dos as recordReport files them: each with the audience it routes by. */
const filed = (report: string): PollItem[] => {
  const r = parseReport(report)
  const base = { at: '2026-12-09T08:00:00.000Z', from: 'MISSION-CONTROL', agentId: 'a1', detail: report, state: 'open' as const }
  return [
    ...(r.decisions ?? []).map((d, k): PollItem => ({ ...base, id: `MI${k + 1}`, kind: 'question', title: d.question, audience: decisionAudience(d) })),
    ...(r.todos ?? []).map((t, k): PollItem => ({ ...base, id: `MI${k + 5}`, kind: 'todo', title: todoAudience(t).text, audience: todoAudience(t).audience })),
  ]
}
const NOW = Date.parse('2026-12-09T09:00:00.000Z')

test('a decision line carries its audience as a marker, in either order with urgent, and an unmarked one carries none', () => {
  expect(parseDecision('founder: Spend $40 a month? | 1) Yes: faster | 2) No: slower')).toEqual({ question: 'Spend $40 a month?', options: [{ label: 'Yes', does: 'faster' }, { label: 'No', does: 'slower' }], audience: 'founder' })
  expect(parseDecision('engineering: Where does it read from?')).toEqual({ question: 'Where does it read from?', options: [], audience: 'engineering' })
  expect(parseDecision('Flight: Which endpoint?').audience).toBe('engineering')
  expect(parseDecision('urgent: founder: Roll back?')).toEqual({ question: 'Roll back?', options: [], urgent: true, audience: 'founder' })
  expect(parseDecision('FOUNDER: urgent: Roll back?')).toEqual({ question: 'Roll back?', options: [], urgent: true, audience: 'founder' })
  expect(parseDecision('Which endpoint first?')).toEqual({ question: 'Which endpoint first?', options: [] })
  // A marker word later in the question is part of the question.
  expect(parseDecision('Ask the founder: which one?').question).toBe('Ask the founder: which one?')
})

test('an unmarked question routes to Flight, never to the founder; a marked founder question routes to the founder', () => {
  const items = filed('state: planned\ndecisions:\n- Which branch should it build on? | 1) A: a | 2) B: b\n- founder: Buy the paid tier? | 1) Yes: y | 2) No: n\n- engineering: Remove the old worktree? | 1) Yes: y | 2) No: n\nnext: wait')
  expect(items.map(p => `${p.title} ${p.audience}`)).toEqual([
    'Which branch should it build on? engineering',
    'Buy the paid tier? founder',
    'Remove the old worktree? engineering',
  ])
  expect(decisionAudience({ question: 'Which branch should it build on?', options: [] })).toBe('engineering')
  expect(nextAsks(items, NOW, SEATS).map(p => p.title)).toEqual(['Buy the paid tier?'])
  expect(nextForFlight(items, NOW, SEATS).map(p => p.title)).toEqual(['Which branch should it build on?', 'Remove the old worktree?'])
  expect(items.map(routeOf)).toEqual(['engineering', 'founder', 'engineering'])
})

test('an item stored before the audience field is the founder\'s, so it is asked as it always was', () => {
  const old = item({ id: 'MI3', kind: 'question', state: 'open', title: 'An old question', options: [{ label: 'a' }, { label: 'b' }] })
  expect(old.audience).toBeUndefined()
  expect(routeOf(old)).toBe('founder')
  expect(nextAsks([old], NOW, SEATS).map(p => p.id)).toEqual(['MI3'])
  expect(nextForFlight([old], NOW, SEATS)).toEqual([])
  // A legacy blocked line and an advisory carry no audience either, and are asked of the founder.
  expect(nextAsks([item({ id: 'MI4', kind: 'gate', state: 'open' })], NOW, SEATS).map(p => p.id)).toEqual(['MI4'])
})

test('a to-do is the founder\'s unless its line opens with flight: or engineering:, and a word later in the line changes nothing', () => {
  expect(todoAudience('Close PR #31 https://github.com/o/r/pull/31')).toEqual({ audience: 'founder', text: 'Close PR #31 https://github.com/o/r/pull/31' })
  expect(todoAudience('flight: rebuild the index')).toEqual({ audience: 'engineering', text: 'rebuild the index' })
  expect(todoAudience('Engineering: import the sheet')).toEqual({ audience: 'engineering', text: 'import the sheet' })
  expect(todoAudience('founder: approve the access request')).toEqual({ audience: 'founder', text: 'approve the access request' })
  expect(todoAudience('Ask Flight to rebuild the index, then approve it')).toEqual({ audience: 'founder', text: 'Ask Flight to rebuild the index, then approve it' })
  const items = filed('state: ok\nfor you to do:\n- flight: rebuild the index\n- Close PR #31 https://github.com/o/r/pull/31')
  expect(items.map(p => `${p.title} ${routeOf(p)}`)).toEqual(['rebuild the index engineering', 'Close PR #31 https://github.com/o/r/pull/31 founder'])
  expect(nextForFlight(items, NOW, SEATS).map(p => p.title)).toEqual(['rebuild the index'])
  expect(nextAsks(items, NOW, SEATS)).toEqual([])
})

test('Flight is handed at most DECIDE_BATCH engineering items, urgent first, then oldest, not one put within ASK_AGAIN, none from a stood-down Controller, and never an advisory', () => {
  const eng = (id: string, at: string, over: Partial<PollItem> = {}): PollItem => ({ ...QUESTION, id, at, audience: 'engineering', ...over })
  const items = [
    eng('MI1', '2026-12-09T05:00:00.000Z'),
    eng('MI2', '2026-12-09T04:00:00.000Z', { kind: 'todo', title: 'rebuild' }),
    eng('MI3', '2026-12-09T06:00:00.000Z', { urgent: true }),
    eng('MI4', '2026-12-09T03:00:00.000Z', { askedAt: new Date(NOW - 60_000).toISOString() }),
    eng('MI5', '2026-12-09T03:30:00.000Z', { askedAt: new Date(NOW - ASK_AGAIN - 1).toISOString() }),
    eng('MI6', '2026-12-09T02:00:00.000Z', { state: 'answered', choice: 1 }),
    eng('AC1', '2026-12-09T02:00:00.000Z', { from: 'ACME', agentId: 'k1' }),
    eng('MI7', '2026-12-09T02:30:00.000Z', { kind: 'advisory' }),
    asked('MI8', '2026-12-09T01:00:00.000Z'),
  ]
  expect(DECIDE_BATCH).toBe(6)
  expect(nextForFlight(items, NOW, SEATS).map(p => p.id)).toEqual(['MI3', 'MI5', 'MI2', 'MI1'])
  expect(nextForFlight(Array.from({ length: 9 }, (_, k) => eng(`MI${k + 1}`, `2026-12-09T0${k}:00:00.000Z`)), NOW, SEATS)).toHaveLength(DECIDE_BATCH)
})

test('Flight\'s prompt for engineering items tells it to decide, answer with /console answer, close a to-do with /console done and not ask the founder', () => {
  const q: PollItem = { ...QUESTION, audience: 'engineering', urgent: true }
  const todo: PollItem = item({ id: 'MI9', kind: 'todo', state: 'open', title: 'rebuild the index', audience: 'engineering' })
  const text = decidePrompt([q, todo])
  expect(text).toContain('Controllers hand Flight 2 engineering items')
  expect(text).toContain('yours to decide or run, not the founder\'s')
  expect(text).toContain('Do them after the founder\'s questions above, if any.')
  expect(text).toContain('answer <id> <option number, or your own words>')
  expect(text).toContain('done <id>')
  expect(text).toContain('id MI7 (MISSION-CONTROL, urgent): Which branch should MC-136 build on?')
  expect(text).toContain('  2) Its own branch off main: a separate PR after MC-124')
  expect(text).toContain('id MI9 (MISSION-CONTROL, to-do for Flight): rebuild the index')
  expect(text).not.toContain('AskUserQuestion call')
  expect(decidePrompt([q])).toContain('A Controller hands Flight an engineering item')
})

test('a text that names money, a merge, a push to a base branch, a deploy, a deletion, a credential, production or a third party is founder-kind; one that names none is not', () => {
  expect(founderKind('Spend $40 a month on the paid tier?')).toBe('money')
  expect(founderKind('Merge the epic PR?')).toBe('a merge')
  expect(founderKind('Push the fix to main?')).toBe('a push to a base or deploy branch')
  expect(founderKind('Force-push the branch?')).toBe('a push to a base or deploy branch')
  expect(founderKind('Deploy the engine?')).toBe('a deploy')
  expect(founderKind('Delete the old bucket?')).toBe('a deletion')
  expect(founderKind('Rotate the API key?')).toBe('a credential')
  expect(founderKind('Run it against production?')).toBe('production')
  expect(founderKind('Email the vendor about the invoice?')).toBe('money, a third party')
  for (const calm of ['Where does the endpoint read its rows from?', 'Which branch should it build on?', 'Remove the old worktree?', 'Rebuild the index', 'Which branch should MC-136 build on?']) expect(founderKind(calm)).toBeUndefined()
})

test('an option whose label or description names an irreversible action makes the question the founder\'s', () => {
  expect(decisionAudience({ question: 'Ready?', options: [{ label: 'Merge it' }, { label: 'Hold' }], audience: 'engineering' })).toBe('founder')
  expect(decisionAudience({ question: 'Remove the old worktree?', options: [{ label: 'Yes', does: 'it is stale' }, { label: 'No' }], audience: 'engineering' })).toBe('engineering')
  expect(decisionAudience({ question: 'Remove the old worktree?', options: [{ label: 'Yes', does: 'then merge the branch' }, { label: 'No' }], audience: 'engineering' })).toBe('founder')
  expect(decisionAudience({ question: 'Pick one?', options: [] })).toBe('engineering')
})



// ---- A founder item stays the founder's (MC-175, security review) ----

test('an engineering-marked question that names an irreversible action reaches the founder, whatever its marker; so does a flight: to-do naming a deploy', () => {
  const items = filed('state: planned\ndecisions:\n- engineering: Merge the epic PR? | 1) Yes: now | 2) No: later\n- flight: Delete the old bucket? | 1) Yes: y | 2) No: n\n- engineering: Where does the endpoint read its rows from? | 1) The replica: cheap | 2) The primary: fresh\nfor you to do:\n- flight: Deploy the engine to production\n- flight: Rebuild the index')
  expect(items.map(p => `${p.title} ${routeOf(p)}`)).toEqual([
    'Merge the epic PR? founder',
    'Delete the old bucket? founder',
    'Where does the endpoint read its rows from? engineering',
    'Deploy the engine to production founder',
    'Rebuild the index engineering',
  ])
  expect(nextAsks(items, NOW, SEATS).map(p => p.title)).toEqual(['Merge the epic PR?', 'Delete the old bucket?'])
  expect(nextForFlight(items, NOW, SEATS).map(p => p.title)).toEqual(['Where does the endpoint read its rows from?', 'Rebuild the index'])
})

test('a founder item listed again as engineering keeps its audience, and an engineering item is raised to the founder by a founder line', () => {
  expect(audienceAfterRelist({ audience: 'founder' }, 'engineering')).toBe('founder')
  expect(audienceAfterRelist({}, 'engineering')).toBe('founder')
  expect(audienceAfterRelist({ audience: 'engineering' }, 'founder')).toBe('founder')
  expect(audienceAfterRelist({ audience: 'engineering' }, 'engineering')).toBe('engineering')
})

test('a head carrying a founder marker and an engineering or flight marker is the founder\'s, in any order, and a second urgent starts the question', () => {
  for (const head of ['founder: engineering: Pick one?', 'engineering: founder: Pick one?', 'flight: founder: Pick one?', 'founder: flight: Pick one?']) expect(parseDecision(head)).toEqual({ question: 'Pick one?', options: [], audience: 'founder' })
  expect(parseDecision('urgent: engineering: founder: Pick one?')).toEqual({ question: 'Pick one?', options: [], urgent: true, audience: 'founder' })
  expect(parseDecision('engineering: urgent: founder: Pick one?')).toEqual({ question: 'Pick one?', options: [], urgent: true, audience: 'founder' })
  // A second urgent is question text.
  expect(parseDecision('urgent: urgent: Pick one?')).toEqual({ question: 'urgent: Pick one?', options: [], urgent: true })
  expect(todoAudience('flight: founder: approve the access request')).toEqual({ audience: 'founder', text: 'approve the access request' })
  expect(todoAudience('founder: flight: approve the access request')).toEqual({ audience: 'founder', text: 'approve the access request' })
})

test('the Controller is told who answered or closed an item, whatever its audience: Flight when Flight did, the founder otherwise', () => {
  const eng: PollItem = { ...QUESTION, audience: 'engineering', state: 'answered', choice: 2 }
  // An engineering item the founder answered reads as the founder's, and a founder item Flight answered reads as Flight's.
  expect(outcomeText(eng)).toContain('The founder answered MI7: 2) Its own branch off main')
  expect(outcomeText({ ...eng, decidedBy: 'Flight' })).toContain('Flight answered MI7: 2) Its own branch off main')
  expect(decisionText({ ...eng, decidedBy: 'Flight' }, 0, 'neither')).toContain('Flight answered MI7: neither')
  expect(decisionText(eng, 0, 'neither')).toContain('The founder answered MI7 in their own words: neither')
  expect(outcomeText({ ...QUESTION, state: 'answered', choice: 2 })).toContain('The founder answered MI7: 2)')
  expect(outcomeText({ ...QUESTION, state: 'answered', choice: 2, decidedBy: 'Flight' })).toContain('Flight answered MI7, reporting the founder\'s words: 2)')
  const todo = item({ id: 'MI9', kind: 'todo', state: 'done', audience: 'engineering', title: 'rebuild' })
  expect(outcomeText(todo)).toBe('The founder checked off your to-do MI9: rebuild')
  expect(outcomeText({ ...todo, decidedBy: 'Flight' })).toBe('Flight ran your to-do MI9: rebuild')
  expect(outcomeText(item({ id: 'MI9', kind: 'todo', state: 'done', title: 'close the PR', decidedBy: 'Flight' }))).toBe('Flight ran your to-do MI9: close the PR')
})

test('a marker wrapped in markdown marks, bold, italics or backticks, is still a marker, on a decision and on a to-do', () => {
  expect(parseDecision('**founder:** Spend $40?').audience).toBe('founder')
  expect(parseDecision('**engineering**: Where does it read from?')).toEqual({ question: 'Where does it read from?', options: [], audience: 'engineering' })
  expect(parseDecision('`flight:` Where does it read from?')).toEqual({ question: 'Where does it read from?', options: [], audience: 'engineering' })
  expect(parseDecision('__urgent:__ _founder:_ Pick one?')).toEqual({ question: 'Pick one?', options: [], urgent: true, audience: 'founder' })
  expect(todoAudience('**flight:** rebuild the index')).toEqual({ audience: 'engineering', text: 'rebuild the index' })
  expect(todoAudience('`flight:` Deploy to production')).toEqual({ audience: 'founder', text: 'Deploy to production' })
  // A starred word that is no marker stays text.
  expect(parseDecision('*Flight* needs the answer: which one?').audience).toBeUndefined()
})

test('the combined prompt puts the founder\'s question first and only it says before anything else; the engineering block follows and says to close each item with /console answer', () => {
  const eng: PollItem = { ...QUESTION, audience: 'engineering' }
  const text = decidePrompt([eng])
  expect(text).not.toMatch(/before anything else/i)
  expect(text).toContain('Close every engineering question with the console tool, args: answer <id> <option number, or your own words>')
  expect(text).toContain('handed to you again every 10 minutes')
  expect(askPrompt([QUESTION])).toContain('Before anything else')
})

test('an option whose description names a merge makes the question the founder\'s, so a question engineering-marked with such an option reaches the founder', () => {
  expect(decisionAudience({ question: 'Ready?', options: [{ label: 'Proceed', does: 'merges the epic PR' }, { label: 'Hold' }], audience: 'engineering' })).toBe('founder')
  const items = filed('state: planned\ndecisions:\n- engineering: Ready? | 1) Proceed: merges the epic PR | 2) Hold: waits\nnext: wait')
  expect(items.map(p => `${p.title} ${routeOf(p)}`)).toEqual(['Ready? founder'])
})

test('a founder marker anywhere in the leading markers makes the line the founder\'s, however many markers come before it', () => {
  expect(parseDecision('engineering: flight: founder: Pick one?')).toEqual({ question: 'Pick one?', options: [], audience: 'founder' })
  expect(parseDecision('flight: engineering: engineering: founder: Pick one?')).toEqual({ question: 'Pick one?', options: [], audience: 'founder' })
  expect(parseDecision('urgent: flight: engineering: founder: Pick one?')).toEqual({ question: 'Pick one?', options: [], urgent: true, audience: 'founder' })
  expect(todoAudience('flight: engineering: founder: approve the access request')).toEqual({ audience: 'founder', text: 'approve the access request' })
})

test('a first clause that names the founder makes the decision or to-do the founder\'s, however it is written, and a founder word later in the text does not', () => {
  const lines = ['Founder - pick the plan? | 1) A: a | 2) B: b', 'for the founder: which plan? | 1) A: a | 2) B: b', 'FOUNDER DECISION which plan? | 1) A: a | 2) B: b', 'engineering: Founder - pick the plan? | 1) A: a | 2) B: b']
  for (const line of lines) expect(decisionAudience(parseDecision(line))).toBe('founder')
  // A to-do marked for Flight whose first clause names the founder is the founder's.
  expect(todoAudience('flight: for the founder: approve the plan')).toEqual({ audience: 'founder', text: 'for the founder: approve the plan' })
  // The founder named after the first clause (a question mark, a colon, a separator or six words in) is only text.
  expect(decisionAudience(parseDecision('Which branch should it build on? The founder already chose the plan. | 1) A: a | 2) B: b'))).toBe('engineering')
  expect(decisionAudience(parseDecision('Which branch should it build on - the founder chose a plan | 1) A: a | 2) B: b'))).toBe('engineering')
  expect(decisionAudience(parseDecision('Which of these two branches should it build on for the founder | 1) A: a | 2) B: b'))).toBe('engineering')
  expect(todoAudience('flight: rebuild the search index for the engine, the founder asked for it')).toEqual({ audience: 'engineering', text: 'rebuild the search index for the engine, the founder asked for it' })
  // The marker shape is still read as before: a marker word later in a question is part of the question.
  expect(parseDecision('Ask the founder: which one?').audience).toBeUndefined()
})

// ---- The founder-kind words, round 4 ----

test('every inflection of an irreversible verb is founder-kind in a question, a label, a description and a to-do; removing a worktree is not', () => {
  for (const text of ['Can #54 be merged now?', 'Should the stale branches be deleted?', 'Was the bucket destroyed?', 'Wipe the staging data?', 'Is the cache purged?', 'Should the table be dropped?', 'Drop the old table?']) expect(founderKind(text)).toBeDefined()
  expect(founderKind('Remove the old worktree?')).toBeUndefined()
  expect(decisionAudience(parseDecision('engineering: Can #54 be merged now? | 1) Yes: a | 2) No: b'))).toBe('founder')
  expect(decisionAudience(parseDecision('engineering: Ready? | 1) Yes: the branches are deleted | 2) No: b'))).toBe('founder')
  expect(todoAudience('flight: the stale branches can be deleted').audience).toBe('founder')
  expect(decisionAudience(parseDecision('engineering: Remove the old worktree? | 1) Yes: it is stale | 2) No: keep it'))).toBe('engineering')
})

test('a push in any form reaches the founder: -f, --force, a version or a file name on the way, and the branch before the verb', () => {
  for (const text of ['Push -f the epic branch?', 'Push with --force?', 'Push v1.2 to main?', 'Push config.yml to main?', 'Rebase onto main and push?', 'Force-push the branch?']) expect(founderKind(text)).toContain('push')
  expect(founderKind('Which branch should we push to?')).toBeUndefined()
})

test('a decision with fewer than two options is scanned on its raw line, so its dropped option cannot hide an irreversible action', () => {
  expect(parseDecision('engineering: Ready? | 1) Merge it: now')).toEqual({ question: 'Ready?', options: [], audience: 'founder' })
  expect(parseDecision('engineering: Where does it read from?')).toEqual({ question: 'Where does it read from?', options: [], audience: 'engineering' })
})

test('landing, shipping, releasing, rotating, a plan upgrade, a client, a message to a person, a live system, an apply, and a non-dollar amount are founder-kind', () => {
  for (const text of ['Land PR #54 on main?', 'Ship it to users?', 'Cut the v1.2 release?', 'Rotate the key in .env?', 'Upgrade the Railway plan?', 'Message the client?', 'Reply to Samet on the PR?', 'Run the migration on the live database?', 'Terraform apply the infra change?', 'Spend 40 EUR a month?', 'Is 25 GBP too much?', 'Pay 1,200 TRY?', 'Budget 900 EGP?', 'About 30 € a month?']) expect(founderKind(text)).toBeDefined()
  // A word that only sounds like one stays engineering: a branch's lands-with text, a plain land, a commit message.
  for (const text of ['The epic branch lands with the next PR', 'Which error message should it show?', 'Which shipping label size?']) expect(founderKind(text)).toBeUndefined()
})

test('the broad words are narrowed: design tokens, pay attention, an email field and a partner API stay engineering; an access token, an email to someone and a partner team do not', () => {
  for (const text of ['Design tokens for the badge?', 'Pay attention to flakiness?', 'Add an email field validator?', 'Our partner API returns 500s']) expect(founderKind(text)).toBeUndefined()
  for (const text of ['Rotate the access token?', 'Which bearer token should it send?', 'Pay for the plan?', 'Send an email to the team?', 'Email the vendor about it?', 'Ask the partner team?', 'Build the production bundle?']) expect(founderKind(text)).toBeDefined()
})

test('the Controller is told when Flight passed on the founder\'s answer, and when Flight decided an engineering item itself', () => {
  const relayed: PollItem = { ...QUESTION, state: 'answered', choice: 2, decidedBy: 'relayed' }
  expect(outcomeText(relayed)).toContain('The founder answered MI7 (passed on by Flight): 2) Its own branch off main')
  expect(decisionText(relayed, 0, 'wait')).toContain('The founder answered MI7 (passed on by Flight) in their own words: wait')
  expect(outcomeText({ ...relayed, audience: 'engineering', decidedBy: 'Flight' })).toContain('Flight answered MI7: 2)')
})

test('a very long decision line is bounded before it is split, so a 50k-space line parses at once', () => {
  const t = performance.now()
  const d = parseDecision(`founder:${' '.repeat(50_000)}Pick one? | 1) A: a | 2) B: b`)
  const long = parseDecision(`engineering: ${'push '.repeat(20_000)}`)
  expect(performance.now() - t).toBeLessThan(500)
  expect(d.question.length).toBeLessThan(500)
  expect(long.question.length).toBeLessThanOrEqual(401)
})

// ---- Round 5: who spoke, the header gate, the broad words ----

test('an answer Flight types on a founder item reads as Flight reporting the founder\'s words, never as the founder answering', () => {
  const byFlight: PollItem = { ...QUESTION, audience: 'founder', state: 'answered', choice: 2, decidedBy: 'Flight' }
  expect(outcomeText(byFlight)).toContain('Flight answered MI7, reporting the founder\'s words: 2) Its own branch off main')
  expect(outcomeText(byFlight)).not.toContain('The founder answered')
  expect(outcomeText({ ...byFlight, audience: undefined })).toContain('Flight answered MI7, reporting the founder\'s words: 2)')
  expect(decisionText({ ...byFlight, choice: 0 }, 0, 'wait for MC-124')).toContain('Flight answered MI7, reporting the founder\'s words: wait for MC-124')
  expect(decisionText({ ...byFlight, choice: 0 }, 0, 'wait for MC-124')).not.toContain('The founder answered')
  // Flight deciding an engineering item itself says nothing of the founder.
  const eng = outcomeText({ ...byFlight, audience: 'engineering' })
  expect(eng).toContain('Flight answered MI7: 2) Its own branch off main')
  expect(eng).not.toContain('founder')
  // The founder's own answer, and one passed on with evidence, still read as the founder's.
  expect(outcomeText({ ...byFlight, decidedBy: 'founder' })).toContain('The founder answered MI7: 2)')
  expect(outcomeText({ ...byFlight, decidedBy: 'relayed' })).toContain('The founder answered MI7 (passed on by Flight): 2)')
})

test('a header names an engineering item only when the question that carried the header is its own text, however the rest of the batch reads', () => {
  const A: PollItem = { ...QUESTION, id: 'MI1', audience: 'engineering', title: 'Which branch should it build on?' }
  const B: PollItem = { ...QUESTION, id: 'MI2', audience: 'engineering', title: 'Which port?' }
  expect(askedThroughHeader(A, 'Which branch should it build on?')).toBe(true)
  expect(askedThroughHeader(A, '  which branch  should it build on?  ')).toBe(true)
  expect(askedThroughHeader(A, 'Which port?')).toBe(false)
  expect(askedThroughHeader(A, undefined)).toBe(false)
  // Question 1's header names A but carries B's title, and question 2's header names B with B's title: A is not asked.
  const same = matchAnswers([A, B], [{ header: 'MI1', question: 'Which port?' }, { header: 'MI2', question: 'Which port?' }], { 'Which port?': '1' })
  expect(same.map(m => `${m.item.id} ${askedThroughHeader(m.item, m.question)}`)).toEqual(['MI1 false', 'MI2 true'])
  // Each header carries the other item's title: no item is asked, though the batch holds both titles.
  const crossed = matchAnswers([A, B], [{ header: 'MI1', question: 'Which port?' }, { header: 'MI2', question: 'Which branch should it build on?' }], { 'Which port?': '1', 'Which branch should it build on?': '1' })
  expect(crossed.map(m => `${m.item.id} ${askedThroughHeader(m.item, m.question)}`)).toEqual(['MI1 false', 'MI2 false'])
})

test('the broad words route to the founder, and only the benign cases are carved out: a design token, a token file, a primary key, an email field or column, paying attention, a partner API', () => {
  for (const text of ['rotate the token', 'send the email to the client', 'Where is the token stored?', 'Where do we keep the key?', 'Who gets the email?', 'Does it pay out?', 'Is the token expired?']) expect(founderKind(text)).toBeDefined()
  for (const text of ['the design token file', 'Add a color token for the badge?', 'Design tokens for the badge?', 'Is the token file in the repo?', 'Which primary key should the table use?', 'The key decision is the schema', 'Add an email column?', 'Add an email field validator?', 'Pay attention to flakiness?', 'Our partner API returns 500s', 'Is the vendor folder ignored?', 'Is the client-side code split?']) expect(founderKind(text)).toBeUndefined()
})

test('a flight: to-do that names a merge, a push to base, a deploy, a deletion, a credential, production, a release or a third party is the founder\'s, so Flight may not close it', () => {
  for (const line of ['flight: merge the epic PR', 'flight: push the fix to main', 'flight: deploy the engine', 'flight: delete the old bucket', 'flight: rotate the token', 'flight: run it on production', 'flight: cut the v1.2 release', 'flight: email the vendor']) expect(todoAudience(line).audience).toBe('founder')
  expect(todoAudience('flight: rebuild the index').audience).toBe('engineering')
})

test('an answer reaches an item only through that item\'s own question: a founder item whose header does not match its title is refused, whatever its audience', () => {
  const founder: PollItem = { ...QUESTION, id: 'MI1', audience: 'founder', title: 'Which branch should it build on?' }
  const legacy: PollItem = { ...founder, id: 'MI2', audience: undefined }
  const eng: PollItem = { ...founder, id: 'MI3', audience: 'engineering' }
  const gate = item({ id: 'MI4', kind: 'gate', state: 'open', title: 'merge the fix' })
  expect(headerVerdict(founder, 'Which port?', true)).toBe('refuse-text')
  expect(headerVerdict(legacy, 'Which port?', true)).toBe('refuse-text')
  expect(headerVerdict(eng, 'Which port?', true)).toBe('refuse-text')
  expect(headerVerdict(gate, 'Which port?', true)).toBe('refuse-text')
  expect(headerVerdict(founder, undefined, true)).toBe('refuse-text')
  // Its own question, in any case and spacing, delivers; an engineering item's own question raises it to the founder.
  expect(headerVerdict(founder, '  which branch  should it build on? ', true)).toBe('deliver')
  expect(headerVerdict(legacy, 'Which branch should it build on?', true)).toBe('deliver')
  expect(headerVerdict(gate, 'merge  the FIX', true)).toBe('deliver')
  expect(headerVerdict(eng, 'Which branch should it build on?', true)).toBe('raise')
  // A match by the question's text alone (the header is no item's id) no longer passes: the id must match too.
  const byText = matchAnswers([founder], [{ header: 'Other', question: 'which branch should it build on?' }], { 'which branch should it build on?': '1' })
  expect(byText.map(m => `${m.item.id} ${headerVerdict(m.item, m.question, m.byHeader)}`)).toEqual(['MI1 refuse-id'])
  // By header, a question that is not the item's text is refused.
  const byHeader = matchAnswers([founder], [{ header: 'MI1', question: 'Which port?' }], { 'Which port?': '1' })
  expect(byHeader.map(m => `${m.item.id} ${headerVerdict(m.item, m.question, m.byHeader)}`)).toEqual(['MI1 refuse-text'])
})

// ---- Round 8: an answer binds to an item by its id and its text together ----

test('an answer binds to an item only when its header is the item\'s id and its question is the item\'s text: a text-only match, or another item\'s id, is refused', () => {
  const A: PollItem = { ...QUESTION, id: 'MI1', audience: 'founder', title: 'Which branch should it build on?' }
  const B: PollItem = { ...QUESTION, id: 'MI2', audience: 'engineering', title: 'Which port?' }
  const verdicts = (qs: { header?: string; question: string }[]) => matchAnswers([A, B], qs, Object.fromEntries(qs.map(q => [q.question, '1']))).map(m => `${m.item.id} ${headerVerdict(m.item, m.question, m.byHeader)}`)
  // The question's text equals an item's title but the header is no item's id, or is another item's id.
  expect(verdicts([{ header: 'Other', question: A.title }])).toEqual(['MI1 refuse-id'])
  expect(verdicts([{ question: B.title }])).toEqual(['MI2 refuse-id'])
  expect(verdicts([{ header: 'MI2', question: A.title }])).toEqual(['MI2 refuse-text'])
  // Both match: the founder item is delivered, the engineering item is raised.
  expect(verdicts([{ header: 'MI1', question: A.title }])).toEqual(['MI1 deliver'])
  expect(verdicts([{ header: 'MI2', question: B.title }])).toEqual(['MI2 raise'])
  // A text-only match never displaces a faithful one for the same item, whichever comes first.
  expect(verdicts([{ header: 'Other', question: A.title }, { header: 'MI1', question: A.title }])).toEqual(['MI1 deliver'])
  expect(verdicts([{ header: 'MI1', question: A.title }, { header: 'Other', question: A.title }])).toEqual(['MI1 deliver'])
})

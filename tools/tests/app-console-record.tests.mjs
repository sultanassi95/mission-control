// Tests for the console a call sign names in the app: a kept stood-down record (an ended agent the engine may
// still resume, so its guard stays) can share its call sign with the console staffed after it, and it sits
// first in the list. The live record must win wherever the app resolves one record from a sign: the console
// sheet and the report on each card.
// app.js runs here whole, against a stub page; a state is pushed the way the stream pushes it, a card is
// pressed through the click handler the page registered, and the HTML the page painted is read back.
// Run: node --test tools/tests/app-console-record.tests.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'

const read = name => readFileSync(new URL(`../app/public/${name}`, import.meta.url), 'utf8')

function boot(tab = 'flight') {
  const els = new Map()
  const stub = () => {
    const own = {}
    const el = new Proxy(function () {}, {
      get: (_t, k) => (k in own ? own[k] : k === 'classList' ? { add() {}, remove() {}, toggle() {}, contains: () => false } : k === 'dataset' ? {} : k === 'style' ? { setProperty() {} } : () => el),
      set: (_t, k, v) => ((own[k] = v), true),
      apply: () => el,
    })
    return el
  }
  const byId = id => (els.has(id) ? els.get(id) : (els.set(id, stub()), els.get(id)))
  const streams = []
  const clicks = []
  const menuClicks = []
  const posts = []
  const window = { addEventListener() {} }
  const sandbox = {
    window,
    document: {
      getElementById: byId,
      querySelector: () => stub(),
      querySelectorAll: () => [],
      addEventListener: (type, fn) => type === 'click' && clicks.push(fn),
      activeElement: null,
      visibilityState: 'visible',
    },
    location: { search: '', pathname: '/' },
    history: { replaceState() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: key => (key === 'mcapp-tab' ? tab : null), setItem() {}, removeItem() {} },
    CSS: { escape: s => s },
    URLSearchParams,
    EventSource: class {
      constructor() {
        streams.push(this)
      }
      close() {}
    },
    fetch: async (url, init) => {
      if (String(url).endsWith('/op')) posts.push(JSON.parse(init.body))
      return { ok: true, json: async () => [{ name: 'work', self: true }] }
    },
    setInterval() {},
    setTimeout() {},
    clearTimeout() {},
    console,
  }
  sandbox.globalThis = sandbox
  // The fleet menu button is wired directly, not through the click handler: keep its listener so a test can tap it.
  byId('menu').addEventListener = (type, fn) => type === 'click' && menuClicks.push(fn)
  for (const f of ['transcript.js', 'badge.js', 'md.js']) runInNewContext(read(f), sandbox)
  runInNewContext(read('app.js'), sandbox)
  return {
    posts,
    // Taps the fleet menu button and returns the sheet the page painted.
    async openMenu() {
      assert.ok(menuClicks.length, 'the page wired the fleet menu button')
      await menuClicks[0]()
      return byId('sheet-root').innerHTML
    },
    async show(fleet) {
      for (let i = 0; i < 20 && !streams.length; i++) await new Promise(r => setTimeout(r, 5))
      assert.ok(streams.length, 'the page opened its state stream')
      streams[streams.length - 1].onmessage({ data: JSON.stringify({ at: new Date().toISOString(), fleet }) })
      return byId('main').innerHTML
    },
    // Presses the element carrying data-a and data-v, as a tap on it would, and returns the sheet the page painted.
    async press(a, v) {
      assert.ok(clicks.length, 'the page registered a click handler')
      await clicks[0]({ target: { closest: () => ({ dataset: { a, v } }) } })
      return byId('sheet-root').innerHTML
    },
  }
}

const record = (status, state, extra = {}) => ({
  callSign: 'FIELDKIT', front: 'fieldkit', name: 'console-fieldkit', agentId: status === 'stood-down' ? 'f1' : 'f9', cwd: '/p/fronts/fieldkit',
  budget: 4, model: 'opus', staffedAt: '2026-12-08T09:00:00.000Z', status, report: { state }, ...extra,
})
const fleet = consoles => ({ flight: { messages: [] }, consoles, slots: {}, questions: [], todos: [], loops: [] })
// The kept stood-down record first, as the fleet keeps it, then the console staffed after it under the same sign.
const SHARED = fleet([record('stood-down', 'ENDED-AGENT-REPORT', { live: 'completed' }), record('staffed', 'LIVE-CONSOLE-REPORT', { live: 'running' })])

test('the console sheet for a shared call sign shows the live console, its report and its controls', async () => {
  const page = boot()
  await page.show(SHARED)
  const sheet = await page.press('open', 'FIELDKIT')
  assert.match(sheet, /LIVE-CONSOLE-REPORT/)
  assert.doesNotMatch(sheet, /ENDED-AGENT-REPORT/)
  assert.match(sheet, /data-a="standdown"/)
  assert.doesNotMatch(sheet, /This console is stood down/)
})

test('the console sheet for a call sign only a stood-down record holds still opens, as stood down', async () => {
  const page = boot()
  await page.show(fleet([record('stood-down', 'ENDED-AGENT-REPORT', { live: 'completed' })]))
  const sheet = await page.press('open', 'FIELDKIT')
  assert.match(sheet, /ENDED-AGENT-REPORT/)
  assert.match(sheet, /This console is stood down/)
  assert.doesNotMatch(sheet, /data-a="standdown"/)
})

test('a card for a shared call sign shows the live console\'s report, never the ended agent\'s', async () => {
  const html = await boot('consoles').show(SHARED)
  assert.match(html, /LIVE-CONSOLE-REPORT/)
  assert.doesNotMatch(html, /ENDED-AGENT-REPORT/)
})

// Whether a console is stood down is the mod's word, sent on each console of the snapshot (stoodDown, staffing). The page tests no
// status of its own while the field is there; a snapshot from an older mod carries neither field and the record's status decides.
test('a console the snapshot says is stood down is drawn stood down, whatever its status field reads', async () => {
  const flagged = fleet([record('staffed', 'FLAGGED-REPORT', { live: 'running', stoodDown: true, staffing: false })])
  const sheet = await (async () => {
    const page = boot()
    await page.show(flagged)
    return page.press('open', 'FIELDKIT')
  })()
  assert.match(sheet, /This console is stood down/)
  assert.doesNotMatch(sheet, /data-a="standdown"/)
})

test('a console the snapshot says is live keeps its controls, whatever its status field reads', async () => {
  const page = boot()
  await page.show(fleet([record('stood-down', 'FLAGGED-REPORT', { live: 'running', stoodDown: false, staffing: false })]))
  const sheet = await page.press('open', 'FIELDKIT')
  assert.match(sheet, /data-a="standdown"/)
  assert.doesNotMatch(sheet, /This console is stood down/)
})

test('a snapshot from an older mod, with no stoodDown or staffing field, falls back to the record status', async () => {
  const old = record('stood-down', 'ENDED-AGENT-REPORT', { live: 'completed' })
  assert.equal('stoodDown' in old, false)
  const page = boot()
  await page.show(fleet([old]))
  assert.match(await page.press('open', 'FIELDKIT'), /This console is stood down/)
  const live = boot()
  await live.show(fleet([record('staffed', 'LIVE-CONSOLE-REPORT', { live: 'running' })]))
  const sheet = await live.press('open', 'FIELDKIT')
  assert.match(sheet, /data-a="standdown"/)
  assert.doesNotMatch(sheet, /This console is stood down/)
})

test('a console the snapshot says is being staffed shows Starting, and an older mod\'s staffing record does too', async () => {
  const flagged = await boot('consoles').show(fleet([record('staffed', 'R', { staffing: true, stoodDown: false })]))
  assert.match(flagged, /Starting/)
  const older = await boot('consoles').show(fleet([record('staffing', 'R')]))
  assert.match(older, /Starting/)
  const plain = await boot('consoles').show(fleet([record('staffed', 'R', { staffing: false, stoodDown: false, live: 'running' })]))
  assert.doesNotMatch(plain, /Starting/)
})

// Flags that contradict the status: the page must follow the flags, so each site that resolves a console reads the field and not the
// record's status. Each case below is built so a site that tests the status instead gives a different answer.
const contradicting = (sign, status, stoodDown, extra = {}) => record(status, `${sign}-REPORT`, { callSign: sign, name: `console-${sign.toLowerCase()}`, stoodDown, staffing: false, ...extra })

test('a shared call sign whose flags contradict the status opens the console the flags call live', async () => {
  const page = boot()
  // First, as the fleet keeps it: the kept record, its status staffed but the mod says stood down; then the live one, its status stood-down but the mod says live.
  await page.show(fleet([record('staffed', 'KEPT-REPORT', { stoodDown: true, staffing: false, live: 'completed' }), record('stood-down', 'LIVE-REPORT', { stoodDown: false, staffing: false, live: 'running' })]))
  const sheet = await page.press('open', 'FIELDKIT')
  assert.match(sheet, /LIVE-REPORT/)
  assert.doesNotMatch(sheet, /KEPT-REPORT/)
  assert.match(sheet, /data-a="standdown"/)
  assert.doesNotMatch(sheet, /This console is stood down/)
})

test('the consoles tab puts a console the flags call stood down last, whatever its status reads', async () => {
  const downByFlag = contradicting('DOWNFLAG', 'staffed', true, { live: 'running' })
  const liveByFlag = contradicting('LIVEFLAG', 'stood-down', false, { live: 'running' })
  const html = await boot('consoles').show(fleet([downByFlag, liveByFlag]))
  assert.ok(html.indexOf('data-v="LIVEFLAG"') >= 0 && html.indexOf('data-v="DOWNFLAG"') >= 0, 'both cards are painted')
  assert.ok(html.indexOf('data-v="LIVEFLAG"') < html.indexOf('data-v="DOWNFLAG"'), 'the live console comes before the stood-down one')
})

// Two consoles the flags call stood down though their status reads staffed, one the flags call live though its status reads stood-down.
const FLAGGED = fleet([contradicting('DOWNONE', 'staffed', true), contradicting('DOWNTWO', 'staffed', true), contradicting('LIVEONE', 'stood-down', false)])

test('the fleet menu counts the consoles the flags call live, and dismiss-all disables only when none is', async () => {
  const page = boot()
  await page.show(FLAGGED)
  const sheet = await page.openMenu()
  assert.match(sheet, /<dd>1 staffed<\/dd>/)
  assert.doesNotMatch(sheet, /data-a="stopask" disabled/)
  const none = boot()
  await none.show(fleet([contradicting('DOWNONE', 'staffed', true)]))
  assert.match(await none.openMenu(), /<dd>0 staffed<\/dd>/)
  assert.match(await none.openMenu(), /data-a="stopask" disabled/)
})

test('dismiss-all sends a dismissal to each console the flags call live, and to none the flags call stood down', async () => {
  const page = boot()
  await page.show(FLAGGED)
  await page.press('stopyes')
  assert.deepEqual(page.posts.map(p => p.text), ['dismiss LIVEONE'])
})

// A card's text is the console's state line and, beside it, how long ago that report came in (`reportAt`); with no report the first line of
// its newest plain reply (`said`, sent by the mod); the empty text only when the snapshot carries neither. The sheet adds the reply line.
const taskOf = html => /<span class="task">(.*?)<\/span>(?:<\/span>)?\s*<span class="meta">/s.exec(html)?.[1]
const textOf = html => taskOf(html)?.replace(/<[^>]*>/g, '')
const HOURS3 = new Date(Date.now() - 3 * 3600_000).toISOString()

test('a card shows the console\'s state with the report\'s age, and with no report its plain reply marked as a reply, with the reply\'s age', async () => {
  const replied = fleet([record('staffed', undefined, { live: 'running', report: {}, said: 'The merge order is settled and the suite is running.' })])
  // No time for the reply: marked as a reply, no age.
  assert.equal(textOf(await boot('consoles').show(replied)), 'Reply: The merge order is settled and the suite is running.')
  const aged = fleet([record('staffed', undefined, { live: 'running', report: {}, said: 'The merge order is settled.', saidAt: HOURS3 })])
  assert.equal(textOf(await boot('consoles').show(aged)), 'Reply: The merge order is settled. · 3 h')
  const both = fleet([record('staffed', 'lane 3 under way', { live: 'running', reportAt: HOURS3, said: 'a newer reply the card leaves to the sheet' })])
  const html = await boot('consoles').show(both)
  assert.equal(textOf(html), 'lane 3 under way · 3 h')
  assert.doesNotMatch(html, /a newer reply the card leaves to the sheet/)
  assert.doesNotMatch(html, /Reply:/)
})

test('a card with a report but no time for it shows the state alone', async () => {
  const html = await boot('consoles').show(fleet([record('staffed', 'lane 3 under way', { live: 'running' }), record('staffed', 'other lane', { live: 'running', callSign: 'KILN', reportAt: 'not a time' })]))
  assert.match(html, /<span class="task">lane 3 under way<\/span>/)
  assert.match(html, /<span class="task">other lane<\/span>/)
})

test('a card says no status check yet only when the snapshot carries neither a report nor a reply', async () => {
  const none = fleet([record('staffed', undefined, { live: 'running', report: {} })])
  assert.equal(textOf(await boot('consoles').show(none)), 'No status check yet.')
  const older = fleet([{ ...record('staffed', undefined, { live: 'running' }), report: undefined }])
  assert.equal(textOf(await boot('consoles').show(older)), 'No status check yet.')
})

test('the console sheet still reads its four fields from the report and shows the newer reply line when there is one', async () => {
  const page = boot()
  await page.show(fleet([record('staffed', 'lane 3 under way', { live: 'running', report: { state: 'lane 3 under way', shipped: 'PR #4', blocked: 'nothing', next: 'wait' }, said: 'Merged into the epic.' })]))
  const sheet = await page.press('open', 'FIELDKIT')
  assert.match(sheet, /<dt>State<\/dt><dd>lane 3 under way<\/dd><dt>Shipped<\/dt><dd>PR #4<\/dd><dt>Blocked<\/dt><dd>nothing<\/dd><dt>Next<\/dt><dd>wait<\/dd>/)
  assert.match(sheet, /Latest reply: Merged into the epic\.</)
  const aged = boot()
  await aged.show(fleet([record('staffed', 'lane 3 under way', { live: 'running', said: 'Merged into the epic.', saidAt: HOURS3 })]))
  assert.match(await aged.press('open', 'FIELDKIT'), /Latest reply: Merged into the epic\. · 3 h</)
  const quiet = boot()
  await quiet.show(fleet([record('staffed', 'lane 3 under way', { live: 'running' })]))
  assert.doesNotMatch(await quiet.press('open', 'FIELDKIT'), /Latest reply/)
})

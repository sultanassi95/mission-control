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
      get: (_t, k) => (k in own ? own[k] : k === 'classList' ? { add() {}, remove() {}, toggle() {}, contains: () => false } : k === 'dataset' ? {} : k === 'style' ? {} : () => el),
      set: (_t, k, v) => ((own[k] = v), true),
      apply: () => el,
    })
    return el
  }
  const byId = id => (els.has(id) ? els.get(id) : (els.set(id, stub()), els.get(id)))
  const streams = []
  const clicks = []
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
    fetch: async () => ({ ok: true, json: async () => [{ name: 'work', self: true }] }),
    setInterval() {},
    setTimeout() {},
    console,
  }
  sandbox.globalThis = sandbox
  for (const f of ['transcript.js', 'badge.js', 'md.js']) runInNewContext(read(f), sandbox)
  runInNewContext(read('app.js'), sandbox)
  return {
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

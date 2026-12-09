// Tests for the Flight view's cards: each to-do and question card shows its id and how long it has
// waited, the notice for a question Flight has yet to ask says since when it has waited, and an item marked
// engineering (Flight's own, MC-175) is never drawn as a founder card. app.js runs here whole, against a stub page and a clock the test sets; a state is pushed the way the
// stream pushes it and the HTML the Flight view painted is read back.
// Run: node --test tools/tests/app-card-age.tests.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'

const read = name => readFileSync(new URL(`../app/public/${name}`, import.meta.url), 'utf8')
const NOW = Date.parse('2026-12-04T10:00:00.000Z')
const clock = { now: NOW }
const ago = ms => new Date(NOW - ms).toISOString()
const SEC = 1000
const MIN = 60 * SEC
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const clockTime = iso => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function boot() {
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
  const Clocked = class extends Date {
    constructor(...a) {
      super(...(a.length ? a : [clock.now]))
    }
    static now() {
      return clock.now
    }
  }
  const streams = []
  const window = { addEventListener() {} }
  const memory = () => ({ getItem: () => null, setItem() {}, removeItem() {} })
  const sandbox = {
    window,
    document: { getElementById: byId, querySelector: () => stub(), querySelectorAll: () => [], addEventListener() {}, activeElement: null, visibilityState: 'visible' },
    location: { search: '', pathname: '/' },
    history: { replaceState() {} },
    localStorage: memory(),
    sessionStorage: memory(),
    CSS: { escape: s => s },
    URLSearchParams,
    Date: Clocked,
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
    // Pushes one state and returns the Flight view the page painted from it.
    async show(fleet) {
      for (let i = 0; i < 20 && !streams.length; i++) await new Promise(r => setTimeout(r, 5))
      assert.ok(streams.length, 'the page opened its state stream')
      streams[streams.length - 1].onmessage({ data: JSON.stringify({ at: new Date(NOW).toISOString(), fleet }) })
      return byId('main').innerHTML
    },
  }
}

const fleet = extra => ({ flight: { messages: [] }, consoles: [], slots: {}, questions: [], todos: [], loops: [], ...extra })
const todo = (id, at) => ({ id, at, from: 'MISSION-CONTROL', title: `do ${id}`, detail: '' })
const question = (id, at) => ({ id, at, from: 'MISSION-CONTROL', kind: 'question', title: `which way for ${id}`, asks: [] })
// The meta line of one card, from its id to the end of its line.
const metaOf = (html, id) => new RegExp(`<span>· ${id}([^<]*)</span>`).exec(html)?.[1]

test('a to-do card shows its id, the time it was raised and its age', async () => {
  const at = ago(3 * HOUR)
  const html = await boot().show(fleet({ todos: [todo('TA1', at)] }))
  assert.equal(metaOf(html, 'TA1'), ` · ${clockTime(at)} · 3 h`)
})

test('the age reads just now, minutes, hours or days by how long the item has waited', async () => {
  const page = boot()
  const cases = [
    ['TA1', 20 * SEC, 'just now'],
    ['TA2', 59 * SEC + 999, 'just now'],
    ['TA3', MIN, '1 min'],
    ['TA4', 59 * MIN, '59 min'],
    ['TA5', HOUR, '1 h'],
    ['TA6', 23 * HOUR + 59 * MIN, '23 h'],
    ['TA7', DAY, '1 d'],
    ['TA8', 9 * DAY, '9 d'],
  ]
  const html = await page.show(fleet({ todos: cases.map(([id, ms]) => todo(id, ago(ms))) }))
  for (const [id, ms, age] of cases) assert.equal(metaOf(html, id), ` · ${clockTime(ago(ms))} · ${age}`, id)
})

test('a to-do with no time shows its id alone, and a time in the future reads just now', async () => {
  const html = await boot().show(fleet({ todos: [{ ...todo('TA1', undefined) }, todo('TA2', 'not a time'), todo('TA3', new Date(NOW + 5 * MIN).toISOString())] }))
  assert.equal(metaOf(html, 'TA1'), '')
  assert.equal(metaOf(html, 'TA2'), '')
  assert.match(metaOf(html, 'TA3'), / · just now$/)
})

test('the age moves on with the clock when the same state is pushed again', async () => {
  const page = boot()
  const state = fleet({ todos: [todo('TA1', ago(10 * MIN))] })
  assert.match(metaOf(await page.show(state), 'TA1'), / · 10 min$/)
  clock.now = NOW + 50 * MIN
  try {
    assert.match(metaOf(await page.show(state), 'TA1'), / · 1 h$/)
  } finally {
    clock.now = NOW
  }
})

test('the notice for a question Flight has yet to ask says since when the oldest has waited', async () => {
  const oldest = ago(2 * HOUR + 5 * MIN)
  const html = await boot().show(fleet({ questions: [question('TA3', ago(10 * MIN)), question('TA2', oldest), question('TA4', ago(30 * MIN))] }))
  assert.match(html, new RegExp(`Flight asks them here when its turn ends\\. Waiting since ${clockTime(oldest).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(2 h\\)\\.`))
})

test('the notice for one question names its wait too, and a question with no time adds nothing', async () => {
  const at = ago(5 * MIN)
  const one = await boot().show(fleet({ questions: [question('TA2', at)] }))
  assert.match(one, /Flight asks it here when its turn ends\. Waiting since [^(]+\(5 min\)\./)
  const none = await boot().show(fleet({ questions: [{ ...question('TA2', undefined) }] }))
  assert.match(none, /Flight asks it here when its turn ends\.<\/p>/)
  assert.doesNotMatch(none, /Waiting since/)
})

test('a Controller question on the ask card carries its id, time and age like a to-do does', async () => {
  const at = ago(40 * MIN)
  const ask = { id: 'a1', questions: [{ header: 'TA2', question: 'which way?', options: [{ label: 'left' }, { label: 'right' }] }] }
  const html = await boot().show(fleet({ flight: { messages: [], ask }, questions: [question('TA2', at)] }))
  assert.match(html, new RegExp(`<span>· TA2 · ${clockTime(at).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · 40 min</span>`))
})

test('a question marked engineering is never drawn as a founder card or in the notice for questions Flight has yet to ask; a founder one and one with no audience are', async () => {
  const at = ago(5 * MIN)
  const html = await boot().show(fleet({ questions: [{ ...question('TA1', at), audience: 'engineering', title: 'which merge order, engineering' }, { ...question('TA2', at), audience: 'founder', title: 'buy the paid tier, founder' }, { ...question('TA3', at), title: 'older snapshot, no audience' }] }))
  assert.doesNotMatch(html, /which merge order, engineering/)
  assert.doesNotMatch(html, /TA1/)
  assert.match(html, /buy the paid tier, founder/)
  assert.match(html, /older snapshot, no audience/)
  // Only two questions wait, so the notice says them, not three.
  assert.match(html, /Flight asks them here when its turn ends\./)
})

test('a question marked engineering is not drawn on the ask card either, and a to-do marked engineering is never drawn', async () => {
  const at = ago(5 * MIN)
  const ask = { id: 'a1', questions: [{ header: 'TA2', question: 'which way?', options: [{ label: 'left' }, { label: 'right' }] }] }
  const html = await boot().show(fleet({ flight: { messages: [], ask }, questions: [{ ...question('TA2', at), audience: 'engineering' }], todos: [{ ...todo('TA4', at), audience: 'engineering', title: 'rebuild the index, for Flight' }, { ...todo('TA5', at), title: 'close the PR, the founder' }] }))
  // The ask card names the Controller's question only when the fleet sent it as the founder's; an engineering one has no id or age line.
  assert.doesNotMatch(html, /· TA2 ·/)
  assert.doesNotMatch(html, /rebuild the index, for Flight/)
  assert.match(html, /close the PR, the founder/)
})

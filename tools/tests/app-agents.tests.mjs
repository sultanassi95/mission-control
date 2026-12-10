// Tests for the Agents tab: the sub-agents the session started itself, drawn from the snapshot's `agents` and
// `agentsListed`, apart from the Controllers. The six states of tools/app/DESIGN.md (empty, one live, many, finished,
// long name, no engine list) and the Consoles tab left as it was.
// app.js runs here whole, against a stub page and a clock the test sets; a state is pushed the way the stream pushes it
// and the HTML the page painted is read back.
// Run: node --test tools/tests/app-agents.tests.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'

const read = name => readFileSync(new URL(`../app/public/${name}`, import.meta.url), 'utf8')
const NOW = Date.parse('2026-12-09T10:00:00.000Z')
const MIN = 60_000
const ago = ms => new Date(NOW - ms).toISOString()
const clockTime = iso => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function boot(tab = 'agents') {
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
  const Clocked = class extends Date {
    constructor(...a) {
      super(...(a.length ? a : [NOW]))
    }
    static now() {
      return NOW
    }
  }
  const streams = []
  const sandbox = {
    window: { addEventListener() {} },
    document: { getElementById: byId, querySelector: () => stub(), querySelectorAll: () => [], addEventListener() {}, activeElement: null, visibilityState: 'visible' },
    location: { search: '', pathname: '/' },
    history: { replaceState() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: key => (key === 'mcapp-tab' ? tab : null), setItem() {}, removeItem() {} },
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
    clearTimeout() {},
    console,
  }
  sandbox.globalThis = sandbox
  for (const f of ['transcript.js', 'badge.js', 'md.js']) runInNewContext(read(f), sandbox)
  runInNewContext(read('app.js'), sandbox)
  return {
    // Before the first state: the page as it stands.
    main: () => byId('main').innerHTML,
    tabs: () => byId('tabs').innerHTML,
    title: () => byId('title').textContent,
    // Whether the page that scrolls the list can be reached with Tab (0) or only by script (-1).
    mainTabIndex: () => byId('main').tabIndex,
    async show(fleet) {
      for (let i = 0; i < 20 && !streams.length; i++) await new Promise(r => setTimeout(r, 5))
      assert.ok(streams.length, 'the page opened its state stream')
      streams[streams.length - 1].onmessage({ data: JSON.stringify({ at: new Date(NOW).toISOString(), fleet }) })
      return byId('main').innerHTML
    },
    tabsAfter: () => byId('tabs').innerHTML,
  }
}

const fleet = extra => ({ flight: { messages: [] }, consoles: [], slots: {}, questions: [], todos: [], loops: [], ...extra })
const row = (id, status, extra = {}) => ({ id, name: `agent ${id}`, status, startedAt: ago(3 * MIN), ...extra })
const listed = agents => fleet({ agents, agentsListed: true })

test('the tab bar has an Agents tab beside Flight, Consoles and Loops, and opening it titles the page Agents', async () => {
  const page = boot()
  await page.show(listed([]))
  const tabs = page.tabsAfter()
  for (const k of ['flight', 'consoles', 'loops', 'agents']) assert.match(tabs, new RegExp(`data-v="${k}"`), `a ${k} tab`)
  assert.match(tabs, /data-v="agents" aria-selected="true"/)
  assert.equal(page.title(), 'Agents')
})

test('empty: a listed engine with no sub-agents says so and what will appear', async () => {
  const html = await boot().show(listed([]))
  assert.match(html, /class="empty">No sub-agents yet\. Flight starts them for a prompt; they show here while they run and for an hour after they end\./)
  assert.doesNotMatch(html, /class="card/)
})

test('one live: the name, a Running pill, the model tag and when it started with how long ago', async () => {
  const html = await boot().show(listed([row('a1', 'running', { name: 'Read the transcript', model: 'sonnet' })]))
  assert.match(html, /class="section-label">Active</)
  assert.match(html, /class="card stripe-running"/)
  assert.match(html, /Read the transcript/)
  assert.match(html, /class="pill st-running">Running</)
  assert.match(html, /class="tag">sonnet</)
  assert.ok(html.includes(`started ${clockTime(ago(3 * MIN))} · 3 min`), html)
  // A row is not a control: nothing to press.
  assert.doesNotMatch(html, /<button/)
  assert.doesNotMatch(html, /Finished in the last hour/)
})

test('a model the engine never named is left out of the row', async () => {
  const html = await boot().show(listed([row('a1', 'running')]))
  assert.match(html, /class="card stripe-running"/)
  assert.doesNotMatch(html, /class="tag"/)
})

test('many: rows not ended first under Active, then the finished ones under Finished in the last hour, each in the pill its status earns', async () => {
  const html = await boot().show(listed([
    row('a1', 'running', { name: 'probe batch 3' }),
    row('a2', 'pending', { name: 'probe batch 4' }),
    row('a3', 'idle', { name: 'research agent' }),
    row('a4', 'waiting', { name: 'held agent' }),
    row('a5', 'completed', { name: 'probe batch 1', endedAt: ago(MIN) }),
    row('a6', 'failed', { name: 'reader', endedAt: ago(MIN) }),
    row('a7', 'killed', { name: 'scout', endedAt: ago(MIN) }),
    row('a8', 'ended', { name: 'lost one', endedAt: ago(MIN) }),
  ]))
  assert.ok(html.indexOf('>Active<') < html.indexOf('Finished in the last hour'), 'live group first')
  // The heading holds Starting, Waiting and Idle rows as well as Running ones, so it never says Running.
  assert.doesNotMatch(html, /class="section-label">Running</)
  assert.match(html, /aria-label="Active sub-agents"/)
  const at = name => html.indexOf(name)
  const finishedAt = html.indexOf('Finished in the last hour')
  for (const live of ['probe batch 3', 'probe batch 4', 'research agent', 'held agent']) assert.ok(at(live) < finishedAt, `${live} is live`)
  for (const done of ['probe batch 1', 'reader', 'scout', 'lost one']) assert.ok(at(done) > finishedAt, `${done} is finished`)
  const pillOf = name => new RegExp(`${name}[\\s\\S]*?<span class="pill st-(\\w+)">([^<]+)</span>`).exec(html).slice(1, 3)
  assert.deepEqual(pillOf('probe batch 3'), ['running', 'Running'])
  assert.deepEqual(pillOf('probe batch 4'), ['running', 'Starting'])
  assert.deepEqual(pillOf('research agent'), ['idle', 'Idle'])
  // Held on work it owns, never on the founder: it names what it waits on and keeps the idle colour, not the Consoles card's amber "Waiting on you".
  assert.deepEqual(pillOf('held agent'), ['idle', 'Waiting on its work'])
  assert.deepEqual(pillOf('probe batch 1'), ['done', 'Done'])
  assert.deepEqual(pillOf('reader'), ['failed', 'Stopped'])
  assert.deepEqual(pillOf('scout'), ['failed', 'Stopped'])
  assert.deepEqual(pillOf('lost one'), ['idle', 'Ended'])
})

test('failed and killed are one state in both tabs: a Consoles card and an Agents row say Stopped in the same colour', async () => {
  const consoleOf = (callSign, live) => ({ callSign, front: 'fieldkit', name: `console-${callSign}`, agentId: callSign, cwd: '/p', budget: 4, model: 'opus', staffedAt: '2026-12-08T09:00:00.000Z', status: 'staffed', live })
  for (const status of ['failed', 'killed']) {
    const agents = await boot('agents').show(listed([row('a1', status, { endedAt: ago(MIN) })]))
    const consoles = await boot('consoles').show(fleet({ consoles: [consoleOf('FIELDKIT', status)] }))
    assert.match(agents, /class="pill st-failed">Stopped</, `agent ${status}`)
    assert.match(consoles, /class="pill st-failed">Stopped</, `console ${status}`)
  }
  assert.doesNotMatch(await boot('agents').show(listed([row('a1', 'failed', { endedAt: ago(MIN) })])), /Failed</)
})

test('a span under a minute reads the same on a running row and a finished one', async () => {
  const live = await boot().show(listed([row('a1', 'running', { startedAt: ago(20_000) })]))
  const done = await boot().show(listed([row('a1', 'completed', { startedAt: ago(30_000), endedAt: ago(10_000) })]))
  assert.ok(live.includes('· under 1 min'), live)
  assert.ok(done.includes('ran under 1 min'), done)
  assert.doesNotMatch(live + done, /just now/)
})

test('finished: how long it ran and when it ended, with a stripe in the state\'s colour', async () => {
  const html = await boot().show(listed([row('a1', 'completed', { name: 'probe batch 1', model: 'haiku', startedAt: ago(14 * MIN), endedAt: ago(2 * MIN) })]))
  assert.match(html, /class="card stripe-done"/)
  assert.ok(html.includes(`ran 12 min · ended ${clockTime(ago(2 * MIN))}`), html)
  assert.doesNotMatch(html, /Running</)
})

test('long name: a name is escaped and sits in the clamped task text, which wraps any word', async () => {
  const long = `Compare every row of the quarterly export against the ledger <b>and</b> report each ${'x'.repeat(200)}`
  const html = await boot().show(listed([row('a1', 'running', { name: long })]))
  assert.match(html, /class="task">Compare every row/)
  assert.ok(html.includes('&lt;b&gt;and&lt;/b&gt;'), 'markup in a name is text')
  assert.doesNotMatch(html, /<b>and<\/b>/)
  const css = read('app.css')
  assert.match(css, /\.agents \.task \{[^}]*overflow-wrap: anywhere/)
})

test('no engine list: a notice and no rows, for a list the mod could not read and for a mod that sends none', async () => {
  const unread = await boot().show(fleet({ agents: [row('a1', 'running')], agentsListed: false }))
  const absent = await boot().show(fleet())
  for (const html of [unread, absent]) {
    // A passive outage is plain text, not the amber notice that means the founder must act, and it says what brings the list back.
    assert.match(html, /class="sys">The engine's agent list can't be read, so sub-agents are not shown\. They appear again by themselves once the engine answers\. Consoles and Loops are unaffected\./)
    assert.doesNotMatch(html, /class="notice"/)
    assert.doesNotMatch(html, /class="card/)
    assert.doesNotMatch(html, /No sub-agents yet/)
  }
})

test('the list is reached by keyboard: the page that scrolls it takes Tab while rows show, and no other state or tab does', async () => {
  const withRows = boot()
  await withRows.show(listed([row('a1', 'running')]))
  assert.equal(withRows.mainTabIndex(), 0)
  for (const [name, state] of [['empty', listed([])], ['no list', fleet()]]) {
    const page = boot()
    await page.show(state)
    assert.equal(page.mainTabIndex(), -1, name)
  }
  const consoles = boot('consoles')
  await consoles.show(listed([row('a1', 'running')]))
  assert.equal(consoles.mainTabIndex(), -1, 'Consoles holds buttons, so its page is not a stop of its own')
})

test('an inert row sits flat on the surface and a tappable card answers a hover and a press', () => {
  const css = read('app.css')
  assert.match(css, /\.agents \.card \{[^}]*background: var\(--surface\); border-color: transparent/)
  assert.match(css, /button\.card:hover, button\.card:active \{[^}]*border-color: var\(--accent\)/)
  assert.match(css, /\.main:focus-visible \{ outline-offset: calc\(var\(--s1\) \* -1\)/)
})

test('before the first state the tab reads Checking the fleet', () => {
  assert.match(boot().main(), /Checking the fleet…/)
})

test('the Consoles tab is the same with and without sub-agents in the state', async () => {
  const console = { callSign: 'FIELDKIT', front: 'fieldkit', name: 'console-fieldkit', agentId: 'f1', cwd: '/p', budget: 4, model: 'opus', staffedAt: '2026-12-08T09:00:00.000Z', status: 'staffed', live: 'running', report: { state: 'going' } }
  const without = await boot('consoles').show(fleet({ consoles: [console] }))
  const withAgents = await boot('consoles').show(fleet({ consoles: [console], agents: [row('a1', 'running')], agentsListed: true }))
  assert.match(without, /FIELDKIT/)
  assert.equal(withAgents, without)
})

test('a Controller the snapshot says is running is still drawn Running on its Consoles card while the engine list is unread', async () => {
  const console = { callSign: 'FIELDKIT', front: 'fieldkit', name: 'console-fieldkit', agentId: 'f1', cwd: '/p', budget: 4, model: 'opus', staffedAt: '2026-12-08T09:00:00.000Z', status: 'staffed', live: 'running', report: { state: 'going' } }
  const html = await boot('consoles').show(fleet({ consoles: [console], agents: [], agentsListed: false }))
  assert.match(html, /class="pill st-running">Running</)
  assert.doesNotMatch(html, /st-idle/)
})

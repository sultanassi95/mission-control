// Tests for one app server per named session: several servers under one profile, each registered
// under its own name, a taken name refused unless the same session comes back for it, and the
// front door routing /p/<name>/ to each. Every request goes through the front door, as the page's do.
// Run: node --test tools/tests/app-sessions.tests.mjs
// MCAPP_SERVER=<path to a server.mjs> runs the same requests against another copy of the server.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { createInterface } from 'node:readline'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SERVER = process.env.MCAPP_SERVER ?? fileURLToPath(new URL('../app/server.mjs', import.meta.url))
const TOKEN = 'sessionstokensessionstokensessions01'
const KEY = 'sessionskeysessionskeysessionskey0001'
const FRONT = 42000 + Math.floor(Math.random() * 9000)
const ORIGIN = `http://127.0.0.1:${FRONT}`
const scratch = mkdtempSync(join(tmpdir(), 'mc-sessions-'))
const HOME = join(scratch, 'home')
const servers = []

// Starts one server and resolves with the line it printed once every wanted type was seen (the
// ready line, or the refusal), plus its pid; extraEnv adds to the server's environment. A refusal nobody wanted rejects with its reason.
function start(profile, session, sessionId, wanted, extraEnv = {}) {
  const env = { ...process.env, MCAPP_PORT: String(FRONT), MCAPP_HOME: HOME, MCAPP_PROFILE: profile, MCAPP_STATE_FILE: join(scratch, 'state', 'app-state.json'), MCAPP_SESSION_ID: sessionId, ...extraEnv }
  delete env.MCAPP_SESSION
  if (session !== undefined) env.MCAPP_SESSION = session
  const child = spawn(process.execPath, [SERVER], { env, stdio: ['pipe', 'pipe', 'inherit'] })
  child.session = session ?? profile
  servers.push(child)
  child.stdin.end(JSON.stringify({ token: TOKEN, key: KEY }))
  const seen = new Map()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${child.session} server did not start: saw ${[...seen.keys()]}`)), 15_000)
    createInterface({ input: child.stdout }).on('line', l => {
      let msg
      try {
        msg = JSON.parse(l)
      } catch {
        return
      }
      seen.set(msg.type, msg)
      if (msg.type === 'refused' && !wanted.includes('refused')) {
        clearTimeout(timer)
        reject(new Error(`${child.session} refused: ${msg.reason}`))
      }
      if (wanted.every(w => seen.has(w))) {
        clearTimeout(timer)
        resolve({ ...seen.get(wanted[0]), pid: child.pid })
      }
    })
    child.on('close', code => reject(new Error(`${child.session} server exited ${code}`)))
  })
}

const waitExit = child => (child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise(resolve => child.once('exit', resolve)))
// A wait that fails the test instead of hanging it.
const within = (ms, what, promise) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`${what} within ${ms} ms`)), ms).unref())])
// A live process that is not an app server: its pid is real, and nothing answers on any port for it.
const bystander = () => {
  const child = spawn('sleep', ['300'], { stdio: 'ignore' })
  servers.push(child)
  return child
}
const isAlive = pid => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
// A loopback port nothing listens on.
const closedPort = () =>
  new Promise(resolve => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })
const get = path => fetch(`${ORIGIN}${path}`, { headers: { 'x-mcapp-token': TOKEN } })

after(() => {
  for (const s of servers) s.kill('SIGTERM')
  rmSync(scratch, { recursive: true, force: true })
})

test('two sessions of one profile both start, and the front door lists both by name', async () => {
  const a = await start('work', 'alpha', 'sid-1', ['ready', 'front'])
  const b = await start('work', 'beta', 'sid-2', ['ready'])
  assert.equal(a.name, 'alpha')
  assert.equal(b.name, 'beta')
  assert.ok(existsSync(join(HOME, 'flights', 'alpha.json')) && existsSync(join(HOME, 'flights', 'beta.json')))
  const rows = await (await get('/flights.json')).json()
  assert.deepEqual(rows.map(r => [r.name, r.profile, r.self]).sort(), [
    ['alpha', 'work', true],
    ['beta', 'work', false],
  ])
})

test('a third server under a taken name from another session is refused naming the holder', async () => {
  const c = await start('personal', 'alpha', 'sid-3', ['refused'])
  assert.match(c.reason, /^session alpha already has an app server \(pid \d+, profile work\); \/console app stop in that session first$/)
})

test('the same session coming back under its name replaces the holder', async () => {
  const first = servers.find(s => s.session === 'beta')
  const again = await start('work', 'beta', 'sid-2', ['ready'])
  assert.equal(again.name, 'beta')
  await within(6000, 'the old beta server to exit', waitExit(first))
  // Its SIGTERM handler exits 0, so the old server leaves with code 0, not as killed by the signal.
  assert.deepEqual([first.exitCode, first.signalCode], [0, null])
  assert.equal(JSON.parse(readFileSync(join(HOME, 'flights', 'beta.json'), 'utf8')).pid, again.pid)
})

test('/p/<name>/state.json reaches each session through the front door', async () => {
  for (const name of ['alpha', 'beta']) assert.equal((await get(`/p/${name}/state.json`)).status, 200, name)
  const none = await get('/p/nobody/state.json')
  assert.equal(none.status, 404)
  assert.equal(await none.text(), 'no nobody session is running')
})

test('an entry for the same session whose pid answers on no port is dropped, and that process is left alone', async () => {
  const other = bystander()
  writeFileSync(join(HOME, 'flights', 'delta.json'), JSON.stringify({ name: 'delta', profile: 'work', session: 'sid-5', port: await closedPort(), pid: other.pid, at: new Date().toISOString() }))
  const d = await start('work', 'delta', 'sid-5', ['ready'])
  assert.equal(d.name, 'delta')
  assert.ok(isAlive(other.pid), 'the process named in the stale entry was signalled')
  assert.equal(JSON.parse(readFileSync(join(HOME, 'flights', 'delta.json'), 'utf8')).pid, d.pid)
})

test('a live entry without a name, left by an older server, is not listed and stays until its pid dies', async () => {
  const old = bystander()
  const file = join(HOME, 'flights', 'legacy.json')
  writeFileSync(file, JSON.stringify({ profile: 'work', port: 4790, pid: old.pid, at: new Date().toISOString() }))
  const res = await get('/flights.json')
  assert.equal(res.status, 200)
  const rows = await res.json()
  assert.ok(rows.every(r => typeof r.name === 'string'), 'a row without a name was listed')
  assert.ok(existsSync(file))
  old.kill('SIGTERM')
  await within(6000, 'the old process to exit', waitExit(old))
  assert.equal((await get('/flights.json')).status, 200)
  assert.ok(!existsSync(file))
})

test('an entry whose name is not its file name is not listed', async () => {
  const live = bystander()
  writeFileSync(join(HOME, 'flights', 'echo.json'), JSON.stringify({ name: 'alpha', profile: 'work', port: 4791, pid: live.pid, at: new Date().toISOString() }))
  const rows = await (await get('/flights.json')).json()
  assert.deepEqual(rows.filter(r => r.name === 'alpha').length, 1)
})

test('a live entry without a name under the profile\'s name holds it: a new server of that profile is refused', async () => {
  const old = bystander()
  writeFileSync(join(HOME, 'flights', 'work.json'), JSON.stringify({ profile: 'work', port: 4792, pid: old.pid, at: new Date().toISOString() }))
  const w = await start('work', undefined, 'sid-6', ['refused'])
  assert.equal(w.reason, `session work already has an app server (pid ${old.pid}, profile work); /console app stop in that session first`)
  assert.equal(JSON.parse(readFileSync(join(HOME, 'flights', 'work.json'), 'utf8')).pid, old.pid)
})

test('no MCAPP_SESSION means the profile name, as before', async () => {
  const d = await start('castra', undefined, 'sid-4', ['ready'])
  assert.equal(d.name, 'castra')
  assert.equal(d.profile, 'castra')
})

// A Tailscale client that takes 2 s to answer and then fails, so every server spends that long in
// its startup wait (the server reads it from MCAPP_TAILSCALE; the real client is never asked).
const slowTailscale = () => {
  const file = join(scratch, 'slow-tailscale.sh')
  writeFileSync(file, '#!/bin/sh\nsleep 2\nexit 1\n')
  chmodSync(file, 0o755)
  return { MCAPP_TAILSCALE: file }
}
const fastTailscale = () => {
  const file = join(scratch, 'fast-tailscale.sh')
  writeFileSync(file, '#!/bin/sh\nexit 1\n')
  chmodSync(file, 0o755)
  return { MCAPP_TAILSCALE: file }
}
// Waits for a server's claim (its registry entry before it is up, with port 0) to be on disk.
const claimed = async name => {
  const file = join(HOME, 'flights', `${name}.json`)
  for (let waited = 0; waited < 5000; waited += 20) {
    if (existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).port === 0) return file
    await new Promise(r => setTimeout(r, 20))
  }
  throw new Error(`no claim for ${name}`)
}
const REFUSAL = /^session gamma already has an app server \(pid (\d+), profile (\w+)\); \/console app stop in that session first$/

test('two servers started together for one name: exactly one is ready, the other is refused naming it', async () => {
  const env = slowTailscale()
  const outcomes = await Promise.allSettled([start('work', 'gamma', 'sid-7', ['ready'], env), start('personal', 'gamma', 'sid-8', ['ready'], env)])
  const ready = outcomes.filter(o => o.status === 'fulfilled')
  const refused = outcomes.filter(o => o.status === 'rejected')
  assert.equal(ready.length, 1, `servers that came up: ${ready.length}`)
  assert.equal(refused.length, 1)
  const m = REFUSAL.exec(refused[0].reason.message.replace(/^gamma refused: /, ''))
  assert.ok(m, refused[0].reason.message)
  assert.equal(Number(m[1]), ready[0].value.pid)
  assert.equal(m[2], ready[0].value.profile)
  const entry = JSON.parse(readFileSync(join(HOME, 'flights', 'gamma.json'), 'utf8'))
  assert.equal(entry.pid, ready[0].value.pid)
  assert.ok(entry.port > 0)
})

test('a claim whose server has not come up is not listed, and a live one refuses a second server for the name', async () => {
  const claimant = bystander()
  const file = join(HOME, 'flights', 'zeta.json')
  writeFileSync(file, JSON.stringify({ name: 'zeta', profile: 'work', session: 'sid-9', port: 0, pid: claimant.pid, at: new Date().toISOString() }))
  const rows = await (await get('/flights.json')).json()
  assert.ok(!rows.some(r => r.name === 'zeta'), 'a claim was listed as a server')
  const z = await start('personal', 'zeta', 'sid-10', ['refused'])
  assert.equal(z.reason, `session zeta already has an app server (pid ${claimant.pid}, profile work); /console app stop in that session first`)
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).pid, claimant.pid)
})

test('a claim left by a dead server, or one that never came up within 30 s, is cleared and the name is taken', async () => {
  const dead = bystander()
  dead.kill('SIGKILL')
  await within(6000, 'the claimant to exit', waitExit(dead))
  writeFileSync(join(HOME, 'flights', 'eta.json'), JSON.stringify({ name: 'eta', profile: 'work', session: 'sid-11', port: 0, pid: dead.pid, at: new Date().toISOString() }))
  const eta = await start('work', 'eta', 'sid-12', ['ready'])
  assert.equal(JSON.parse(readFileSync(join(HOME, 'flights', 'eta.json'), 'utf8')).pid, eta.pid)

  const stuck = bystander()
  writeFileSync(join(HOME, 'flights', 'theta.json'), JSON.stringify({ name: 'theta', profile: 'work', session: 'sid-13', port: 0, pid: stuck.pid, at: new Date(Date.now() - 60_000).toISOString() }))
  const theta = await start('work', 'theta', 'sid-14', ['ready'])
  assert.equal(JSON.parse(readFileSync(join(HOME, 'flights', 'theta.json'), 'utf8')).pid, theta.pid)
  assert.ok(isAlive(stuck.pid), 'the stuck claimant was signalled')
})

test('a server stopped before it came up leaves no claim behind', async () => {
  const file = join(HOME, 'flights', 'iota.json')
  const child = spawn(process.execPath, [SERVER], { env: { ...process.env, MCAPP_PORT: String(FRONT), MCAPP_HOME: HOME, MCAPP_PROFILE: 'work', MCAPP_SESSION: 'iota', MCAPP_SESSION_ID: 'sid-15', ...slowTailscale() }, stdio: ['pipe', 'ignore', 'ignore'] })
  servers.push(child)
  child.stdin.end(JSON.stringify({ token: TOKEN, key: KEY }))
  for (let waited = 0; !existsSync(file); waited += 50) {
    assert.ok(waited < 5000, 'the server never claimed its name')
    await new Promise(r => setTimeout(r, 50))
  }
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).port, 0, 'the name was claimed with a real entry, before the wait')
  child.kill('SIGTERM')
  await within(6000, 'the server to exit', waitExit(child))
  assert.ok(!existsSync(file), 'the claim outlived its server')
})

test('a claim judged stale by age while its server still waits is displaced, and only the new server comes up', async () => {
  const slow = start('work', 'kappa', 'sid-16', ['ready'], slowTailscale())
  const file = await claimed('kappa')
  const claim = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...claim, at: new Date(Date.now() - 60_000).toISOString() }))
  const fast = start('personal', 'kappa', 'sid-17', ['ready'], fastTailscale())
  const outcomes = await Promise.allSettled([slow, fast])
  assert.deepEqual(outcomes.map(o => o.status), ['rejected', 'fulfilled'], 'both servers came up, or neither')
  const winner = outcomes[1].value.pid
  assert.match(outcomes[0].reason.message, new RegExp(`kappa refused: session kappa already has an app server \\(pid ${winner}, profile personal\\)`))
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).pid, winner)
})

test('a restart of the same session during its own claim phase takes the name over; the earlier start refuses itself', async () => {
  const first = start('work', 'lambda', 'sid-18', ['ready'], slowTailscale())
  await claimed('lambda')
  const again = start('work', 'lambda', 'sid-18', ['ready'], fastTailscale())
  const outcomes = await Promise.allSettled([first, again])
  assert.deepEqual(outcomes.map(o => o.status), ['rejected', 'fulfilled'])
  assert.match(outcomes[0].reason.message, /lambda refused: session lambda already has an app server \(pid \d+/)
  assert.equal(JSON.parse(readFileSync(join(HOME, 'flights', 'lambda.json'), 'utf8')).pid, outcomes[1].value.pid)
})

test('a claim whose time is unreadable is not taken over while its pid lives: the second server is refused', async () => {
  const claimant = bystander()
  const file = join(HOME, 'flights', 'mu.json')
  writeFileSync(file, JSON.stringify({ name: 'mu', profile: 'work', session: 'sid-19', port: 0, pid: claimant.pid, at: 'garbage' }))
  const mu = await start('personal', 'mu', 'sid-20', ['refused'])
  assert.equal(mu.reason, `session mu already has an app server (pid ${claimant.pid}, profile work); /console app stop in that session first`)
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).pid, claimant.pid)
})

test('a claim whose time is unreadable and whose pid is dead is cleared', async () => {
  const dead = bystander()
  dead.kill('SIGKILL')
  await within(6000, 'the claimant to exit', waitExit(dead))
  writeFileSync(join(HOME, 'flights', 'xi.json'), JSON.stringify({ name: 'xi', profile: 'work', session: 'sid-21', port: 0, pid: dead.pid, at: 'garbage' }))
  const xi = await start('work', 'xi', 'sid-22', ['ready'])
  assert.equal(JSON.parse(readFileSync(join(HOME, 'flights', 'xi.json'), 'utf8')).pid, xi.pid)
})

test('the same session id under another profile is not a restart: it is refused', async () => {
  const claimant = bystander()
  const file = join(HOME, 'flights', 'nu.json')
  writeFileSync(file, JSON.stringify({ name: 'nu', profile: 'work', session: 'sid-23', port: 0, pid: claimant.pid, at: new Date().toISOString() }))
  const nu = await start('personal', 'nu', 'sid-23', ['refused'])
  assert.equal(nu.reason, `session nu already has an app server (pid ${claimant.pid}, profile work); /console app stop in that session first`)
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).pid, claimant.pid)
})

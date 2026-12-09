// tools/token-ledger.mjs: tokens and USD per model, summed from a session log.
// Run: node --test tools/tests/token-ledger.test.mjs
// The fixture is a synthetic session (fixtures/token-ledger/): one response written on two lines,
// a response repeated in the subagent log, a turn whose cache read exceeds its input, a long-prompt
// haiku call, a placeholder model, two lines that are not JSON and one subagent log. partial.jsonl,
// odd-ids.jsonl and control-id.jsonl each hold the calls one guard must not let through. Expected numbers are written out by hand from the rates in
// fixtures/token-ledger/prices.json, so a change to the shipped table never moves them.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { DEFAULT_PRICES, loadPrices } from '../token-ledger.mjs'

const LEDGER = fileURLToPath(new URL('../token-ledger.mjs', import.meta.url))
const FIX = fileURLToPath(new URL('./fixtures/token-ledger/', import.meta.url))
const SID = '0a0a0a0a-1111-2222-3333-44444444beef'
const LOG = join(FIX, `${SID}.jsonl`)
const SUB = join(FIX, SID, 'subagents', 'agent-aa.jsonl')
const FIX_PRICES = join(FIX, 'prices.json')
const scratch = mkdtempSync(join(tmpdir(), 'mc-ledger-'))
after(() => rmSync(scratch, { recursive: true, force: true }))

// run <args>: the ledger as a process; the status is the process's own, read before anything else.
const run = (args, env = {}) => spawnSync(process.execPath, [LEDGER, ...args], { encoding: 'utf8', env: { ...process.env, ...env } })
const asJson = args => {
  const r = run([...args, '--json'])
  return { r, j: r.stdout ? JSON.parse(r.stdout) : null }
}
const row = (j, model) => j.models.find(m => m.model === model)
const close = (got, want) => assert.ok(Math.abs(got - want) < 1e-9, `${got} is not ${want}`)
const daysAgo = d => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10)
const withVerified = (date, file = join(scratch, `prices-${date}.json`)) => {
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(FIX_PRICES, 'utf8')), verifiedOn: date }))
  return file
}

test('the fixture session prices to the expected USD per model', () => {
  const { r, j } = asJson([LOG, '--prices', FIX_PRICES])
  assert.equal(r.status, 0, r.stderr)
  // opus: 8 in, 302 out, 5,004 write, 52,003 read at 10/100/20/1 per MTok
  assert.deepEqual([row(j, 'claude-opus-5-5').calls, row(j, 'claude-opus-5-5').input, row(j, 'claude-opus-5-5').output, row(j, 'claude-opus-5-5').cacheWrite, row(j, 'claude-opus-5-5').cacheRead], [3, 8, 302, 5004, 52003]) // MC-LEAK-EXEMPT: an API model id
  close(row(j, 'claude-opus-5-5').usd, 0.182363) // MC-LEAK-EXEMPT: an API model id
  // sonnet, with the subagent's call: 207 in, 459 out, 1,513 write, 24,011 read at 2/20/4/0.5
  assert.deepEqual([row(j, 'claude-sonnet-5-5').calls, row(j, 'claude-sonnet-5-5').input, row(j, 'claude-sonnet-5-5').cacheRead], [3, 207, 24011]) // MC-LEAK-EXEMPT: an API model id
  close(row(j, 'claude-sonnet-5-5').usd, 0.0276515) // MC-LEAK-EXEMPT: an API model id
  // haiku: m5's prompt is over 100,000 tokens, so it takes the longContext rates; m6 takes the base rates
  close(row(j, 'claude-haiku-5-5').usd, 0.06929) // MC-LEAK-EXEMPT: an API model id
  assert.equal(row(j, '<synthetic>').usd, 0)
  close(j.totals.usd, 0.2793045)
})

test('cache read is its own line and a turn whose cache read exceeds its input is not folded into input', () => {
  const { r, j } = asJson([LOG, '--prices', FIX_PRICES])
  assert.equal(r.status, 0, r.stderr)
  // m2 is 3 input and 52,000 cache read: the opus row keeps them apart
  assert.equal(row(j, 'claude-opus-5-5').input, 8) // MC-LEAK-EXEMPT: an API model id
  assert.equal(row(j, 'claude-opus-5-5').cacheRead, 52003) // MC-LEAK-EXEMPT: an API model id
  assert.equal(j.totals.input, 725)
  assert.equal(j.totals.cacheRead, 197014)
  const text = run([LOG, '--prices', FIX_PRICES]).stdout
  assert.match(text, /^cache read \(kept apart from input\): 197,014 tokens, \$0\.112108$/m)
  assert.match(text, /\| claude-opus-5-5 \| 3 \| 8 \| 302 \| 5,004 \| 52,003 \| \$0\.182363 \|/) // MC-LEAK-EXEMPT: an API model id
})

test('a message written on more than one line counts once, by its last copy', () => {
  const { j } = asJson([LOG, '--prices', FIX_PRICES])
  // m1 is on two lines (output 10, then 220): once, at 220. Summing both would give 312, the first copy 92.
  assert.equal(row(j, 'claude-opus-5-5').calls, 3) // MC-LEAK-EXEMPT: an API model id
  assert.equal(row(j, 'claude-opus-5-5').output, 220 + 80 + 2) // MC-LEAK-EXEMPT: an API model id
  assert.equal(row(j, 'claude-opus-5-5').cacheWrite, 5000 + 4) // MC-LEAK-EXEMPT: an API model id
})

test('an unpriced model prints an UNPRICED row and exits non-zero', () => {
  const bad = run([join(FIX, 'unpriced.jsonl'), '--prices', FIX_PRICES])
  assert.equal(bad.status, 1, bad.stdout + bad.stderr)
  assert.match(bad.stdout, /^\| claude-not-priced-9 \| 1 \| 5 \| 6 \| 8 \| 7 \| UNPRICED \|$/m)
  assert.match(bad.stdout, /^UNPRICED: claude-not-priced-9 has no price in /m)
  assert.doesNotMatch(bad.stdout, /claude-not-priced-9[^\n]*\$0\.00/)
  // the priced model on the same log is still priced
  assert.match(bad.stdout, /^\| claude-sonnet-5-5 \| 1 \| 1 \| 2 \| 3 \| 4 \| \$0\.0000/m) // MC-LEAK-EXEMPT: an API model id
  // control: the same log with the model priced is clean
  const t = JSON.parse(readFileSync(FIX_PRICES, 'utf8'))
  t.models['claude-not-priced-9'] = { input: 1, output: 1, cache_write: 1, cache_read: 1 }
  const fixed = join(scratch, 'priced-9.json')
  writeFileSync(fixed, JSON.stringify(t))
  const ok = run([join(FIX, 'unpriced.jsonl'), '--prices', fixed])
  assert.equal(ok.status, 0, ok.stdout + ok.stderr)
  assert.doesNotMatch(ok.stdout, /UNPRICED/)
})

test('a price table verified more than 90 days ago warns', () => {
  const stale = run([LOG, '--prices', withVerified(daysAgo(100))])
  assert.equal(stale.status, 0, stale.stderr)
  assert.match(stale.stderr, /^WARN: price table verified 100 days ago \(/m)
  assert.match(stale.stdout, /^Prices: verified \d{4}-\d{2}-\d{2} \(100 days ago, STALE: over 90 days\), /m)
  // control: a table verified 10 days ago is silent
  const fresh = run([LOG, '--prices', withVerified(daysAgo(10))])
  assert.equal(fresh.status, 0, fresh.stderr)
  assert.doesNotMatch(fresh.stderr, /WARN/)
  assert.match(fresh.stdout, /^Prices: verified \d{4}-\d{2}-\d{2} \(10 days ago\), /m)
  assert.doesNotMatch(fresh.stdout, /STALE/)
  assert.equal(JSON.parse(run([LOG, '--prices', withVerified(daysAgo(100)), '--json']).stdout).priceTable.stale, true)
})

test('a model id that names a property of Object.prototype is UNPRICED, never a NaN price', () => {
  const r = run([join(FIX, 'odd-ids.jsonl'), '--prices', FIX_PRICES])
  assert.equal(r.status, 1, r.stdout + r.stderr)
  for (const id of ['toString', '__proto__', 'constructor', 'hasOwnProperty']) assert.match(r.stdout, new RegExp(`^\\| ${id} \\| 1 \\| 1 \\| 2 \\| 3 \\| 4 \\| UNPRICED \\|$`, 'm'), id)
  assert.doesNotMatch(r.stdout, /NaN/)
})

test('a call whose usage lacks a field or holds a non-number is INCOMPLETE, not priced as zero, and exits 1', () => {
  const r = run([join(FIX, 'partial.jsonl'), '--prices', FIX_PRICES])
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.match(r.stdout, /^INCOMPLETE: 2 calls \(claude-sonnet-5-5, claude-opus-5-5\) had a usage block missing a field or holding a non-number; not in the table or the USD total$/m) // MC-LEAK-EXEMPT: an API model id
  // q2 lacks cache_read_input_tokens and q3 has input_tokens "12": neither is in the sonnet or opus rows
  const { j } = asJson([join(FIX, 'partial.jsonl'), '--prices', FIX_PRICES])
  assert.equal(j.incomplete.calls, 2)
  assert.equal(row(j, 'claude-sonnet-5-5').calls, 1) // MC-LEAK-EXEMPT: an API model id
  assert.equal(row(j, 'claude-opus-5-5'), undefined) // MC-LEAK-EXEMPT: an API model id
  assert.equal(j.partial, true)
  assert.match(r.stdout, /^\| \*\*total \(partial: see the lines below\)\*\* \|/m)
})

test('lines not read are counted on a SKIPPED line, and exit 1 only when they carried a usage block', () => {
  // partial.jsonl: one truncated line that names usage, one assistant line with usage and a null model
  const bad = run([join(FIX, 'partial.jsonl'), '--prices', FIX_PRICES])
  assert.equal(bad.status, 1)
  assert.match(bad.stdout, /^SKIPPED: 2 lines not read: 1 not JSON \(1 naming a usage block\), 1 assistant with a usage block and no model$/m)
  // each alone, with nothing else wrong in the log: a truncated line that names usage, and a null model with usage
  const cut = run([join(FIX, 'skip-truncated.jsonl'), '--prices', FIX_PRICES])
  assert.equal(cut.status, 1, cut.stdout + cut.stderr)
  assert.match(cut.stdout, /^SKIPPED: 1 line not read: 1 not JSON \(1 naming a usage block\), 0 assistant with a usage block and no model$/m)
  const nomodel = run([join(FIX, 'skip-nomodel.jsonl'), '--prices', FIX_PRICES])
  assert.equal(nomodel.status, 1, nomodel.stdout + nomodel.stderr)
  assert.match(nomodel.stdout, /^SKIPPED: 1 line not read: 0 not JSON \(0 naming a usage block\), 1 assistant with a usage block and no model$/m)
  // the main fixture holds two lines of plain noise: counted, and the run is still clean
  const noise = run([LOG, '--prices', FIX_PRICES])
  assert.equal(noise.status, 0, noise.stdout + noise.stderr)
  assert.match(noise.stdout, /^SKIPPED: 2 lines not read: 2 not JSON \(0 naming a usage block\), 0 assistant with a usage block and no model$/m)
  // a subagent log that cannot be read (a directory stands where the file should be) is a skipped file: exit 1
  const proj = join(scratch, 'unreadable')
  mkdirSync(join(proj, SID, 'subagents', 'agent-bad.jsonl'), { recursive: true })
  copyFileSync(LOG, join(proj, `${SID}.jsonl`))
  const dir = run([join(proj, `${SID}.jsonl`), '--prices', FIX_PRICES])
  assert.equal(dir.status, 1, dir.stdout + dir.stderr)
  assert.match(dir.stdout, /^SKIPPED: log file .*agent-bad\.jsonl could not be read$/m)
})

test('a response repeated in a subagent log counts once across the whole session', () => {
  // m6 is a haiku call in the main log and again in the subagent log: haiku stays at 2 calls, not 3
  const { j } = asJson([LOG, '--prices', FIX_PRICES])
  assert.equal(row(j, 'claude-haiku-5-5').calls, 2) // MC-LEAK-EXEMPT: an API model id
  assert.equal(row(j, 'claude-haiku-5-5').input, 510) // MC-LEAK-EXEMPT: an API model id
  assert.equal(j.totals.calls, 9)
})

test('a control character in a model id never starts a line of the table, and the raw id stays in the JSON', () => {
  const r = run([join(FIX, 'control-id.jsonl'), '--prices', FIX_PRICES])
  assert.equal(r.status, 1)
  assert.doesNotMatch(r.stdout, /^SKIPPED: forged/m)
  assert.match(r.stdout, /^\| claude-x\?SKIPPED: forged line \| 1 \| /m)
  const { j } = asJson([join(FIX, 'control-id.jsonl'), '--prices', FIX_PRICES])
  assert.equal(j.models[0].model, 'claude-x\nSKIPPED: forged line')
})

test('the shipped price table is valid, dated, sourced and prices the fixture', () => {
  const t = loadPrices(DEFAULT_PRICES)
  assert.match(t.verifiedOn, /^\d{4}-\d{2}-\d{2}$/)
  assert.match(t.source, /^https:\/\//)
  for (const id of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5', 'claude-sonnet-5', 'claude-haiku-4-5-20251001']) assert.ok(Object.hasOwn(t.models, id), `${id} has no price`) // MC-LEAK-EXEMPT: an API model id
  const r = run([LOG])
  assert.equal(r.status, 0, r.stdout + r.stderr)
})

test('a malformed table, an unknown session and an empty log each exit 2 and say why', () => {
  const noDate = join(scratch, 'nodate.json')
  writeFileSync(noDate, JSON.stringify({ source: 'https://x.example', models: {} }))
  const a = run([LOG, '--prices', noDate])
  assert.equal(a.status, 2)
  assert.match(a.stderr, /verifiedOn must be a YYYY-MM-DD date/)
  const b = run(['ffffffffffff'], { MCLEDGER_PROJECTS: join(scratch, 'none') })
  assert.equal(b.status, 2)
  assert.match(b.stderr, /no session log found for ffffffffffff/)
  const empty = join(scratch, 'empty.jsonl')
  writeFileSync(empty, '{"type":"user"}\n')
  const c = run([empty, '--prices', FIX_PRICES])
  assert.equal(c.status, 2)
  assert.match(c.stderr, /no model calls found/)
})

test('a session id is found in a projects folder, with its subagent log', () => {
  const proj = join(scratch, 'projects', '-work')
  mkdirSync(join(proj, SID, 'subagents'), { recursive: true })
  copyFileSync(LOG, join(proj, `${SID}.jsonl`))
  copyFileSync(SUB, join(proj, SID, 'subagents', 'agent-aa.jsonl'))
  const none = run([SID.slice(0, 8), '--prices', FIX_PRICES], { MCLEDGER_PROJECTS: join(scratch, 'nowhere') })
  assert.equal(none.status, 2)
  assert.match(none.stderr, /no session log found/)
  const found = run([SID.slice(0, 8), '--prices', FIX_PRICES, '--json'], { MCLEDGER_PROJECTS: join(scratch, 'projects') })
  assert.equal(found.status, 0, found.stderr)
  assert.equal(JSON.parse(found.stdout).files, 2)
})

// The terminal assertion: the same bytes summed by a different code path (jq), equal to the ledger.
test('the ledger equals an independent jq recomputation of the same files', () => {
  const jqProg = `
    ($p[0]) as $p
    | def rate($m; $prompt): ($p.models[$m]) as $r | if ($r.longContext != null and $prompt > $r.longContext.thresholdTokens) then $r.longContext else $r end;
    def cost: .message as $m | $m.usage as $u
      | if ($p.unbilled | index($m.model)) != null then 0 else
        ($u.input_tokens + $u.cache_creation_input_tokens + $u.cache_read_input_tokens) as $prompt
        | rate($m.model; $prompt) as $r
        | ($u.input_tokens * $r.input + $u.output_tokens * $r.output + $u.cache_creation_input_tokens * $r.cache_write + $u.cache_read_input_tokens * $r.cache_read) / 1000000 end;
    [inputs | fromjson? | select(.type == "assistant" and .message.usage != null)]
    | group_by(.message.id) | map(last)
    | group_by(.message.model)
    | map({ model: .[0].message.model, calls: length,
            input: (map(.message.usage.input_tokens) | add), output: (map(.message.usage.output_tokens) | add),
            cacheWrite: (map(.message.usage.cache_creation_input_tokens) | add), cacheRead: (map(.message.usage.cache_read_input_tokens) | add),
            usd: (map(cost) | add) })`
  const jq = spawnSync('jq', ['-R', '-n', '--slurpfile', 'p', DEFAULT_PRICES, jqProg, LOG, SUB], { encoding: 'utf8' })
  assert.equal(jq.status, 0, `jq is required for this suite: ${jq.stderr || jq.error}`)
  const want = JSON.parse(jq.stdout)
  const { r, j } = asJson([LOG])
  assert.equal(r.status, 0, r.stderr)
  const lines = ['model | field | ledger | jq']
  assert.equal(want.length, j.models.length)
  for (const w of want) {
    const got = row(j, w.model)
    assert.ok(got, `the ledger has no row for ${w.model}`)
    for (const f of ['calls', 'input', 'output', 'cacheWrite', 'cacheRead']) {
      lines.push(`${w.model} | ${f} | ${got[f]} | ${w[f]}`)
      assert.equal(got[f], w[f], `${w.model} ${f}`)
    }
    lines.push(`${w.model} | usd | ${got.usd.toFixed(9)} | ${w.usd.toFixed(9)}`)
    close(got.usd, w.usd)
  }
  console.log(lines.join('\n'))
})

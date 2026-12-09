#!/usr/bin/env node
// token-ledger: what a session's model calls cost, read from Claude Code's own session log.
// Sums input, output, cache creation and cache read tokens per model and prices them from
// tools/token-ledger.prices.json. Cache read is reported on its own line, never folded into input.
//
//   node tools/token-ledger.mjs <path.jsonl | session id> [--prices <file>] [--json]
//   node tools/token-ledger.mjs                 the session named by CLAUDE_CODE_SESSION_ID
//
// A session's subagent logs (<session>/subagents/*.jsonl) are read with it. A response written on
// several lines (one per content block, all with one message id) counts once, by its last copy.
// A model with no price prints an UNPRICED row and the run exits 1; it is never priced at $0.00.
// A price table verified more than 90 days ago prints a WARN line on stderr.
// Env: CLAUDE_CONFIG_DIR names the profile whose projects/ folder is searched (else every
// ~/.claude* profile); MCLEDGER_PROJECTS (colon list) names projects folders directly, for tests.
// Exit: 0 priced, 1 an UNPRICED model, 2 cannot run (no session, no calls, unreadable prices).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_PRICES = fileURLToPath(new URL('./token-ledger.prices.json', import.meta.url))
export const MAX_AGE_DAYS = 90
const DAY = 86400000
const RATES = ['input', 'output', 'cache_write', 'cache_read']
const num = v => (Number.isFinite(v) ? v : 0)
const n = v => v.toLocaleString('en-US')
const usd = v => `$${v.toFixed(6)}`

/** The model calls in one log, once each: the last copy of a message id is the whole response. */
export function readCalls(file) {
  const byId = new Map()
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return []
  }
  text.split('\n').forEach((line, i) => {
    if (!line.includes('"usage"')) return
    let e
    try {
      e = JSON.parse(line)
    } catch {
      return
    }
    const m = e.message
    if (e.type !== 'assistant' || !m?.usage || !m.model) return
    byId.set(m.id ?? e.uuid ?? `line-${i}`, { model: m.model, at: e.timestamp ?? '', usage: m.usage })
  })
  return [...byId.values()]
}

/** The session's log files: the main log, then each subagent log in name order. */
export function sessionFiles(mainFile) {
  const files = [mainFile]
  const subs = join(mainFile.replace(/\.jsonl$/, ''), 'subagents')
  if (existsSync(subs)) for (const f of readdirSync(subs).filter(f => f.endsWith('.jsonl')).sort()) files.push(join(subs, f))
  return files
}

/** The price table, checked: a date, an https source, four finite rates per model. */
export function loadPrices(file) {
  const t = JSON.parse(readFileSync(file, 'utf8'))
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.verifiedOn ?? '') || Number.isNaN(Date.parse(t.verifiedOn))) throw new Error('verifiedOn must be a YYYY-MM-DD date')
  if (!/^https:\/\//.test(t.source ?? '')) throw new Error('source must be the https URL the rates were read from')
  if (!t.models || typeof t.models !== 'object') throw new Error('models must be an object keyed by model id')
  const rates = (r, where) => {
    for (const k of RATES) if (!Number.isFinite(r?.[k]) || r[k] < 0) throw new Error(`${where}: ${k} must be a number of USD per million tokens`)
  }
  for (const [id, r] of Object.entries(t.models)) {
    rates(r, id)
    if (r.longContext) {
      if (!Number.isFinite(r.longContext.thresholdTokens)) throw new Error(`${id}: longContext.thresholdTokens must be a number`)
      rates(r.longContext, `${id}.longContext`)
    }
  }
  return { unbilled: [], ...t }
}

/** Days since the table was verified, and whether that is past the limit. */
export function age(prices, now = Date.now()) {
  const days = Math.floor((now - Date.parse(prices.verifiedOn)) / DAY)
  return { days, stale: days > MAX_AGE_DAYS }
}

/** One call's USD by rate, or null when the model has no price. A model with a longContext tier
 *  uses it for a call whose prompt (input plus cache write plus cache read) is over its threshold. */
export function priceCall(prices, model, u) {
  if (prices.unbilled.includes(model)) return { total: 0, cacheRead: 0 }
  const base = prices.models[model]
  if (!base) return null
  const prompt = num(u.input_tokens) + num(u.cache_creation_input_tokens) + num(u.cache_read_input_tokens)
  const r = base.longContext && prompt > base.longContext.thresholdTokens ? base.longContext : base
  const cacheRead = (num(u.cache_read_input_tokens) * r.cache_read) / 1e6
  return { cacheRead, total: (num(u.input_tokens) * r.input + num(u.output_tokens) * r.output + num(u.cache_creation_input_tokens) * r.cache_write) / 1e6 + cacheRead }
}

/** Per-model totals over a list of log files. */
export function ledger(files, prices) {
  const rows = new Map()
  let first = ''
  let last = ''
  for (const f of files) {
    for (const c of readCalls(f)) {
      const r = rows.get(c.model) ?? { model: c.model, calls: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0, usd: 0, usdCacheRead: 0, priced: true }
      r.calls += 1
      r.input += num(c.usage.input_tokens)
      r.output += num(c.usage.output_tokens)
      r.cacheWrite += num(c.usage.cache_creation_input_tokens)
      r.cacheRead += num(c.usage.cache_read_input_tokens)
      const p = priceCall(prices, c.model, c.usage)
      if (p) {
        r.usd += p.total
        r.usdCacheRead += p.cacheRead
      } else r.priced = false
      rows.set(c.model, r)
      if (c.at && (!first || c.at < first)) first = c.at
      if (c.at && c.at > last) last = c.at
    }
  }
  const models = [...rows.values()].sort((a, b) => b.input + b.output + b.cacheWrite + b.cacheRead - (a.input + a.output + a.cacheWrite + a.cacheRead))
  const sum = k => models.reduce((a, r) => a + r[k], 0)
  const totals = { calls: sum('calls'), input: sum('input'), output: sum('output'), cacheWrite: sum('cacheWrite'), cacheRead: sum('cacheRead'), usd: sum('usd'), usdCacheRead: sum('usdCacheRead') }
  return { files: files.length, first, last, models, totals, unpriced: models.filter(r => !r.priced).map(r => r.model) }
}

export function report(id, l, prices, priceFile) {
  const unbilled = new Set(prices.unbilled)
  const cell = r => (r.priced ? `${usd(r.usd)}${unbilled.has(r.model) ? ' (not billed)' : ''}` : 'UNPRICED')
  const out = [
    `Token ledger, session ${id.slice(0, 8)} (${l.first.slice(0, 16)} to ${l.last.slice(0, 16)} UTC), ${l.files} log file${l.files === 1 ? '' : 's'}`,
    `Prices: verified ${prices.verifiedOn}, ${prices.source}`,
    '',
    '| model | calls | input | output | cache write | cache read | USD |',
    '|---|---|---|---|---|---|---|',
    ...l.models.map(r => `| ${r.model.replace(/\|/g, '/')} | ${r.calls} | ${n(r.input)} | ${n(r.output)} | ${n(r.cacheWrite)} | ${n(r.cacheRead)} | ${cell(r)} |`),
    `| **total${l.unpriced.length ? ' (priced rows only)' : ''}** | ${l.totals.calls} | ${n(l.totals.input)} | ${n(l.totals.output)} | ${n(l.totals.cacheWrite)} | ${n(l.totals.cacheRead)} | ${usd(l.totals.usd)} |`,
    '',
    `cache read (kept apart from input): ${n(l.totals.cacheRead)} tokens, ${usd(l.totals.usdCacheRead)}`,
  ]
  for (const m of l.unpriced) out.push(`UNPRICED: ${m} has no price in ${priceFile}; its tokens are counted above and not in the USD total`)
  return out.join('\n')
}

function projectDirs() {
  if (process.env.MCLEDGER_PROJECTS) return process.env.MCLEDGER_PROJECTS.split(':').filter(p => p && existsSync(p))
  const configs = process.env.CLAUDE_CONFIG_DIR ? [process.env.CLAUDE_CONFIG_DIR] : readdirSync(homedir()).filter(f => /^\.claude/.test(f)).map(f => join(homedir(), f))
  return configs.map(c => join(c, 'projects')).filter(existsSync)
}

/** A log by path, or by session id (a prefix of 8 or more characters is enough) in the projects folders. */
export function findSession(want) {
  if (existsSync(want) && statSync(want).isFile()) return { file: want }
  const hits = []
  for (const p of projectDirs()) {
    for (const d of readdirSync(p)) {
      try {
        for (const f of readdirSync(join(p, d))) if (f.endsWith('.jsonl') && (basename(f, '.jsonl') === want || (want.length >= 8 && f.startsWith(want)))) hits.push(join(p, d, f))
      } catch {
        /* not a folder */
      }
    }
  }
  if (hits.length > 1) return { error: `${want} matches ${hits.length} logs; give more of the id or the path` }
  return hits.length ? { file: hits[0] } : { error: `no session log found for ${want}` }
}

function main(argv) {
  let want = process.env.CLAUDE_CODE_SESSION_ID
  let priceFile = DEFAULT_PRICES
  let json = false
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json') json = true
    else if (a === '--prices') priceFile = argv[++i] ?? ''
    else if (a === '--session') want = argv[++i]
    else if (!a.startsWith('--')) want = a
    else return fail(`unknown option ${a}`)
  }
  if (!want) return fail('name a session: pass a log path or session id, or run inside a session (CLAUDE_CODE_SESSION_ID)')
  let prices
  try {
    prices = loadPrices(priceFile)
  } catch (e) {
    return fail(`cannot read the price table ${priceFile}: ${e.message}`)
  }
  const found = findSession(want)
  if (found.error) return fail(found.error)
  const l = ledger(sessionFiles(found.file), prices)
  if (!l.totals.calls) return fail(`no model calls found in ${found.file}`)
  const a = age(prices)
  if (a.stale) process.stderr.write(`WARN: price table verified ${a.days} days ago (${prices.verifiedOn}, limit ${MAX_AGE_DAYS} days); re-read ${prices.source} and update ${priceFile}\n`)
  const id = basename(found.file, '.jsonl')
  if (json) console.log(JSON.stringify({ session: id, files: l.files, first: l.first, last: l.last, models: l.models.map(r => ({ ...r, usd: r.priced ? r.usd : null, usdCacheRead: r.priced ? r.usdCacheRead : null })), totals: l.totals, unpriced: l.unpriced, priceTable: { verifiedOn: prices.verifiedOn, source: prices.source, ageDays: a.days, stale: a.stale } }, null, 2))
  else console.log(report(id, l, prices, priceFile))
  return l.unpriced.length ? 1 : 0
}
function fail(msg) {
  process.stderr.write(`token-ledger: ${msg}\n`)
  return 2
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2))

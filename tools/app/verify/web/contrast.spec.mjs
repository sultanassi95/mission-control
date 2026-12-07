// Gate: contrast. Computes each pair's WCAG contrast ratio from the token file's
// actual values, per theme, and fails a pair below its class: 4.5:1 for `text`,
// 3:1 for `large` (large text) and `ui` (parts of the interface). No browser, so
// it runs anywhere Node does and is the first thing run.sh runs.
//
// Reads from verify.config.json (through playwright.config.mjs): `tokens`,
// `pairs`, `themes`. The token file is DTCG: a colour's `$value` is the light
// value and `$extensions["mode.dark"]` (or the nested `$extensions.mode.dark`)
// is the dark one. A token with no dark value is the same in both themes.
//
// Each test's title carries the pair's name, the theme and the class, so a red
// names the pair. The ratio is compared unrounded: 4.49:1 fails 4.5:1, as WCAG
// reads it, and the failure message prints four decimals for that reason.
import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { loadConfig } from './playwright.config.mjs'

const MIN = { text: 4.5, large: 3, ui: 3 }
const cfg = loadConfig()
const tokens = JSON.parse(readFileSync(cfg.tokens, 'utf8'))

const darkOf = t => t?.$extensions?.['mode.dark'] ?? t?.$extensions?.mode?.dark

function value(name, theme) {
  const t = tokens[name]
  if (!t || typeof t !== 'object' || !('$value' in t)) throw new Error(`token "${name}" is not in ${cfg.tokens}`)
  return (theme === 'dark' ? darkOf(t) : undefined) ?? t.$value
}

function rgb(hex) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim())
  if (!m) throw new Error(`"${hex}" is not an opaque hex colour; a contrast pair needs two solid colours`)
  const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
}

const lin = c => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const luminance = hex => {
  const [r, g, b] = rgb(hex).map(lin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

if (cfg.themes.includes('dark')) {
  test('the token file carries dark values (a dark ratio is never the light one by accident)', () => {
    expect(Object.values(tokens).some(t => darkOf(t) !== undefined), 'no token has $extensions["mode.dark"]').toBe(true)
  })
}

for (const pair of cfg.pairs) {
  for (const theme of cfg.themes) {
    const min = MIN[pair.class]
    test(`${pair.name} [${theme}] ${pair.class} >= ${min}:1`, () => {
      const fg = value(pair.fg, theme)
      const bg = value(pair.bg, theme)
      const r = ratio(fg, bg)
      console.log(`contrast ${pair.name} [${theme}] ${fg} on ${bg} = ${r.toFixed(2)}:1 (needs ${min}:1)`)
      expect(r, `${pair.name} [${theme}]: ${pair.fg} ${fg} on ${pair.bg} ${bg} is ${r.toFixed(4)}:1, below ${min}:1`).toBeGreaterThanOrEqual(min)
    })
  }
}

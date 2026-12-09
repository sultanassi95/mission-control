// The browser harness's Playwright config (framework/kit/verify/web/).
//
// Gate: none of its own. It loads verify.config.json, the one file a front fills,
// and hands the three gates (axe.spec.mjs, snapshot.spec.mjs, contrast.spec.mjs)
// the same view of it through `loadConfig`.
//
// verify.config.json keys read here:
//   baseURL  the origin the axe and snapshot specs open (contrast never opens a page)
//   views    [{ "name": "home", "path": "/", "ready": "<optional selector to wait for>" }];
//            name is [A-Za-z0-9_-]+ (it names the baseline file), path starts with one "/"
//   sizes    viewport widths in px, e.g. [320, 390, 1280]
//   themes   "light" and/or "dark", applied by emulating prefers-color-scheme
//   tokens   path to the DTCG token file, relative to verify.config.json
//   pairs    [{ "name", "fg", "bg", "class": "text" | "large" | "ui" }], token names
//   axeTags  optional ["axe tag", ...] the axe spec runs; default the four WCAG tags
//            (wcag2a, wcag2aa, wcag21a, wcag21aa); add "best-practice" for rules such as region
//   axeKnown optional { "<view name>": ["axe rule id", ...] }: violations already
//            recorded for a view, tolerated until fixed; anything else fails
//
// Environment (each overrides the file, so a check can aim the harness elsewhere):
//   VERIFY_WEB_CONFIG     path to a verify.config.json other than the one beside this file
//   VERIFY_WEB_BASE_URL   baseURL
//   VERIFY_WEB_TOKENS     token file path (relative to the working directory)
//   VERIFY_WEB_SIZES      comma list of widths, e.g. 390
//   VERIFY_WEB_THEMES     comma list, e.g. light,dark
//   VERIFY_WEB_SNAPSHOTS  where baselines live; keep it outside the repository
//   VERIFY_WEB_OUT        where Playwright writes traces and diffs; outside the repository
// Relative paths in these variables resolve against the directory the command is
// run from (run.sh makes them absolute before it changes directory). The two
// output defaults live under the system temp folder so a bare run records
// somewhere harmless; CI should set VERIFY_WEB_SNAPSHOTS and VERIFY_WEB_OUT
// explicitly, because a temp folder is not where a baseline should persist.
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { defineConfig } from '@playwright/test'

const here = dirname(fileURLToPath(import.meta.url))
const CLASSES = ['text', 'large', 'ui']
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

function list(env, fallback, parse = x => x) {
  const raw = process.env[env]
  return raw ? raw.split(',').map(s => parse(s.trim())).filter(Boolean) : fallback
}

export function loadConfig() {
  const file = resolve(process.env.VERIFY_WEB_CONFIG || join(here, 'verify.config.json'))
  if (!existsSync(file)) throw new Error(`verify-web: no config at ${file} (copy verify.config.json from the front's DESIGN.md pairs)`)
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  const cfg = {
    file,
    baseURL: process.env.VERIFY_WEB_BASE_URL || raw.baseURL,
    views: raw.views ?? [],
    sizes: list('VERIFY_WEB_SIZES', raw.sizes ?? [], Number),
    themes: list('VERIFY_WEB_THEMES', raw.themes ?? []),
    tokens: process.env.VERIFY_WEB_TOKENS ? resolve(process.env.VERIFY_WEB_TOKENS) : resolve(dirname(file), raw.tokens ?? ''),
    pairs: raw.pairs ?? [],
    axeTags: raw.axeTags ?? WCAG_TAGS,
    axeKnown: raw.axeKnown ?? {},
  }
  for (const t of cfg.themes) if (t !== 'light' && t !== 'dark') throw new Error(`verify-web: theme "${t}" is neither light nor dark`)
  for (const v of cfg.views) {
    if (!/^[A-Za-z0-9_-]+$/.test(v.name ?? '')) throw new Error(`verify-web: a view's name must match [A-Za-z0-9_-]+ (it names its baseline file): ${JSON.stringify(v)}`)
    if (typeof v.path !== 'string' || !v.path.startsWith('/') || v.path.startsWith('//')) throw new Error(`verify-web: view "${v.name}" path must start with a single "/": ${JSON.stringify(v.path)}`)
  }
  if (!Array.isArray(cfg.axeTags) || !cfg.axeTags.length || cfg.axeTags.some(t => typeof t !== 'string' || !t)) throw new Error(`verify-web: axeTags must be a non-empty list of axe tag names: ${JSON.stringify(cfg.axeTags)}`)
  for (const p of cfg.pairs) {
    if (!p.name || !p.fg || !p.bg) throw new Error(`verify-web: a pair needs name, fg and bg: ${JSON.stringify(p)}`)
    if (!CLASSES.includes(p.class)) throw new Error(`verify-web: pair "${p.name}" class must be one of ${CLASSES.join(', ')}`)
  }
  return cfg
}

// Every view at every size and theme, with the viewport the axe and snapshot specs share.
export function cells(cfg) {
  return cfg.views.flatMap(view =>
    cfg.sizes.flatMap(size => cfg.themes.map(theme => ({ view, size, theme, viewport: { width: size, height: size < 600 ? 844 : 900 } }))),
  )
}

const cfg = loadConfig()
const snapshots = resolve(process.env.VERIFY_WEB_SNAPSHOTS || join(tmpdir(), 'verify-web-snapshots'))

export default defineConfig({
  testDir: here,
  testMatch: '*.spec.mjs',
  outputDir: resolve(process.env.VERIFY_WEB_OUT || join(tmpdir(), 'verify-web-results')),
  snapshotDir: snapshots,
  snapshotPathTemplate: '{snapshotDir}/{arg}{-snapshotSuffix}{ext}',
  reporter: 'list',
  retries: 0,
  fullyParallel: true,
  use: { baseURL: cfg.baseURL },
})

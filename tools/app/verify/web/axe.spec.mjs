// Gate: accessibility. Runs axe-core over every view at every size and theme and
// fails on any violation not already recorded for that view. Needs a browser and
// the app running at baseURL; run.sh prints the DEGRADED line instead when no
// browser can launch.
//
// Reads from verify.config.json (through playwright.config.mjs): `baseURL`,
// `views` (name, path, optional `ready` selector), `sizes`, `themes`, `axeTags`, `axeKnown`.
// `axeKnown` is per view (every size and theme of it) and tolerates every node of
// a listed rule; an entry whose violation has since been fixed is not reported.
// The theme is set by emulating prefers-color-scheme, which is what a front that
// follows the system setting honours; a front whose own menu overrides the
// system stores that choice in the page, and this harness never sets it.
//
// Rules run: the axe tags in `axeTags` (default WCAG 2.0 and 2.1, levels A and AA). A front adds
// 'best-practice' there to run the rules that live under it, such as region (content outside every
// landmark). A violation names its rule id and the selectors of the nodes it hit, in the failing
// test's message.
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { loadConfig, cells } from './playwright.config.mjs'

const cfg = loadConfig()

for (const { view, size, theme, viewport } of cells(cfg)) {
  test.describe(`${view.name} ${size}px ${theme}`, () => {
    test.use({ viewport, colorScheme: theme })
    test(`axe: ${view.name} at ${size}px, ${theme}`, async ({ page }) => {
      await page.goto(view.path)
      if (view.ready) await page.waitForSelector(view.ready)
      const known = new Set(cfg.axeKnown[view.name] ?? [])
      const { violations } = await new AxeBuilder({ page }).withTags(cfg.axeTags).analyze()
      const fresh = violations.filter(v => !known.has(v.id))
      const report = fresh.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
      expect(report, `axe found ${fresh.length} violation(s) on ${view.name} at ${size}px, ${theme}`).toEqual([])
    })
  })
}

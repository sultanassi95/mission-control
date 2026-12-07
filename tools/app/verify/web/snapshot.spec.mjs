// Gate: visual baselines. Screenshots every view at every size and theme and
// compares it with the recorded baseline. Needs a browser and the app running at
// baseURL; run.sh prints the DEGRADED line instead when no browser can launch.
//
// Reads from verify.config.json (through playwright.config.mjs): `baseURL`,
// `views`, `sizes`, `themes`. The shot is the viewport, animations frozen.
//
// THE BASELINE-UPDATE RULE. A changed snapshot is either predicted by the
// change's comp or it is a regression. Refresh a baseline (`run.sh
// --update-snapshots`) only when the comp's evidence is named: the comp, the
// view and the pixels it says move. A diff nobody can explain is fixed in the
// code, never absorbed into the baseline.
//
// BASELINES LIVE OUTSIDE THE REPOSITORY. They are kept with the change's
// evidence, not committed. `snapshotDir` comes from the environment variable
// VERIFY_WEB_SNAPSHOTS (see playwright.config.mjs); without it a scratch
// directory under the system temp folder is used, so a first run records and a
// second run compares. Baselines are per platform, never shared across them.
import { test, expect } from '@playwright/test'
import { loadConfig, cells } from './playwright.config.mjs'

const cfg = loadConfig()

for (const { view, size, theme, viewport } of cells(cfg)) {
  test.describe(`${view.name} ${size}px ${theme}`, () => {
    test.use({ viewport, colorScheme: theme })
    test(`snapshot: ${view.name} at ${size}px, ${theme}`, async ({ page }) => {
      await page.goto(view.path)
      if (view.ready) await page.waitForSelector(view.ready)
      await expect(page).toHaveScreenshot(`${view.name}-${size}-${theme}.png`, { animations: 'disabled', caret: 'hide' })
    })
  })
}

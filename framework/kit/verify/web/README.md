# verify/web - the browser harness a UI front installs

```mermaid
flowchart LR
  C["verify.config.json<br/>views · sizes · themes · tokens · pairs"] --> R["run.sh"]
  R --> K["contrast.spec.mjs<br/>token pairs vs 4.5:1 / 3:1<br/>no browser"]
  R --> P{"a browser<br/>launches?"}
  P -- yes --> A["axe.spec.mjs<br/>no new violation per view"]
  P -- yes --> S["snapshot.spec.mjs<br/>each view, size, theme"]
  P -- no --> D["DEGRADED: playwright unavailable<br/>- axe and snapshots skipped<br/>exit 0"]
```

Without a browser the contrast gate still runs, and axe and the snapshots are
skipped with one named line, so a runner with no cached chromium is told what it
lost instead of going red or silent. Install one with
`npx playwright install chromium` and re-run.

The three gates are the ones `framework/design-standard.md` ("The gates")
promises; this folder is how a front gets them.

| File | Gate | Reads |
|---|---|---|
| `contrast.spec.mjs` | Contrast: each pair in `pairs`, per theme, from the token file's `$value` (light) and `$extensions["mode.dark"]` (dark), WCAG relative luminance, compared unrounded against 4.5:1 for `text` and 3:1 for `large` and `ui`. A red names the pair, the theme and the ratio. | `tokens`, `pairs`, `themes` |
| `axe.spec.mjs` | Accessibility: axe-core (the tags in `axeTags`, default WCAG 2.0 and 2.1, A and AA; add `best-practice` for rules such as region) over every view at every size and theme; a violation not recorded in `axeKnown` fails and names its rule and nodes. `axeKnown` is per view (all its sizes and themes), tolerates every node of a listed rule, and a stale entry for a fixed violation is not reported. | `baseURL`, `views`, `sizes`, `themes`, `axeTags`, `axeKnown` |
| `snapshot.spec.mjs` | Visual baselines: one screenshot per view, size and theme against the recorded baseline. The baseline-update rule is in the file's header. | `baseURL`, `views`, `sizes`, `themes` |
| `playwright.config.mjs` | Loads `verify.config.json` and the `VERIFY_WEB_*` overrides for the three specs; sends Playwright's output and the baselines outside the repository. | all keys |
| `run.sh` | Runs contrast, then probes for a launchable browser and runs axe and the snapshots, or prints the `DEGRADED:` line. Last line: `verify-web: contrast=<ok\|FAIL> axe=<ok\|FAIL\|skipped> snapshots=<ok\|FAIL\|skipped>`. Exit 0 all that ran passed, 1 a gate failed, 2 the harness cannot run (`NOT RUN:`, no `@playwright/test` or no `@axe-core/playwright`). A browser that is present but fails to launch is exit 1 with the launch error, never the DEGRADED line. `--update-snapshots` records baselines. | the above |

## Installing it in a front

1. Copy this folder into the front's browser test path, and add the two pinned
   dev dependencies to the front's `package.json`: `@playwright/test` and
   `@axe-core/playwright`. They are the harness's own, so a front without them
   gets `NOT RUN`, never a pass.
2. Write `verify.config.json` beside the specs from the front's `DESIGN.md`:

```json
{ "baseURL": "http://127.0.0.1:3000",
  "views": [{ "name": "home", "path": "/", "ready": "#main" }],
  "sizes": [320, 390, 1280],
  "themes": ["light", "dark"],
  "tokens": "../../tokens.json",
  "pairs": [{ "name": "ink on bg", "fg": "ink", "bg": "bg", "class": "text" }] }
```

   `fg` and `bg` are token names in the token file. List every text and fill
   pair the DESIGN.md measures, with its role names. Decorative parts (a rule,
   a border) are not pairs; say so in the DESIGN.md instead of listing them.
   `ready` is an optional selector the page shows once it has rendered.
3. Start the front's app, then `bash <folder>/run.sh --update-snapshots` once
   to record the first baselines, with `VERIFY_WEB_SNAPSHOTS` pointing at a
   folder outside the repository.

Baselines are kept with the change's evidence, never committed, and per
platform. Refresh one only by the rule in `snapshot.spec.mjs`.

`VERIFY_WEB_CONFIG`, `VERIFY_WEB_BASE_URL`, `VERIFY_WEB_TOKENS`,
`VERIFY_WEB_SIZES`, `VERIFY_WEB_THEMES`, `VERIFY_WEB_SNAPSHOTS` and
`VERIFY_WEB_OUT` override the file and the defaults; each is described in
`playwright.config.mjs`. The proof this works, with the browser absent and
present and a planted red for each gate, is `tools/tests/verify-web.tests.sh`.

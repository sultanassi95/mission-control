---
repo: mission-control
derived: 2026-12-07
sources_checked: 2026-12-09
status: draft
---

# Review standard: mission-control

What this repository does today, read from its own code. Every entry names a
file:line; an absent tool names the manifest checked.

## Commands

| Check | Command (check form) | Source |
|---|---|---|
| Toolchain | absent - no `package.json`, `.nvmrc` or `.tool-versions` is tracked: the root allowlist ignores everything but `framework/`, `tools/`, `docs/`, `.github/`, `.claude/skills/` and eight named root files, so a root manifest would be ignored, and a search of the whole tree found none; each suite names its own runtime (bash, python3, bun, node, claude, jq) | .gitignore:4-26 |
| Typecheck | `bash tools/check-mod-types.sh [MOD] --types <a copy's .claude-plugin/types>`; MOD defaults to `tools/mods/mission-fleet`; exit 2 means it could not run | tools/check-mod-types.sh:4, tools/check-mod-types.sh:6 |
| Typecheck pin | TypeScript 5.6.3, fetched through `npx` | tools/check-mod-types.sh:19 |
| Lint | absent - no lint config or script: the tree has no root manifest, and the mod's only config extends the engine's (`tsconfig.json`) | tools/mods/mission-fleet/tsconfig.json:2 |
| Format | absent - same manifests checked as Lint; no formatter config ships | tools/mods/mission-fleet/tsconfig.json:2 |
| References | `bash tools/check-refs.sh` | tools/check-refs.sh:3 |
| Skill counts | `bash tools/check-counts.sh` | tools/check-counts.sh:3 |
| Ignore rules | `bash tools/check-ignores.sh` | tools/check-ignores.py:4 |
| Publish sweep | `LEAK_SWEEP_PRIVATE_LIST=<the operator's private list> bash tools/leak-sweep.sh promote`; without a list it exits 2 | tools/leak-sweep.sh:5, tools/leak-sweep.sh:17-18 |
| Publish sweep, CI form | `LEAK_SWEEP_PRIVATE_LIST=/dev/null bash tools/leak-sweep.sh promote` | .github/workflows/leak-sweep.yml:28 |
| Token ratchet | `bash tools/token-lint.sh tools/app` | tools/README.md:924-925 |
| Witness registry | `bash tools/witness.sh verify` | tools/witness.sh:4 |
| Tests, every suite | `bash tools/suites.sh`; the mod suites separately, on node 22: `bash tools/suites.sh --mods` | tools/suites.sh:2-7 |
| Tests, shell | `bash tools/tests/<name>.tests.sh`, one file per tool | tools/tests/leak-guard.tests.sh:4 |
| Tests, docs viewer | `MC_MMDC=<path to mmdc> bash tools/tests/docs-viewer-degraded.tests.sh`; exits 2 without it | tools/tests/docs-viewer-degraded.tests.sh:13 |
| Tests, skills | `bun test ./tools/tests/skill-coverage.test.ts`, run as a ./ file path from a checkout root (a bare path is a name filter) | tools/tests/skill-coverage.test.ts:1 |
| Tests, app | `node --test tools/tests/app-*.tests.mjs`; one file: node --test tools/tests/app-badge.tests.mjs | tools/tests/app-badge.tests.mjs:3 |
| Tests, a tool's own node test | `node --test tools/tests/token-ledger.test.mjs`; every `tools/tests/*.test.mjs` runs under `bash tools/suites.sh` | tools/suites.sh:96, tools/suites.sh:120 |
| Tests, mod mission-fleet | `DISABLE_TELEMETRY=1 claude plugin test tools/mods/mission-fleet` | tools/README.md:805-811 |
| Tests, mod spend-recorder | `DISABLE_TELEMETRY=1 claude plugin test tools/mods/spend-recorder` | tools/README.md:849-853 |

## Idioms

- **Naming:** a tool is `tools/<tool>.sh`. The python-backed tools
  (`check-refs`, `check-counts`, `check-ignores`, `check-fronts`, `record-check`, `dod-check`,
  `token-lint`, `epic-coverage`) are a thin entry that execs `tools/<tool>.py`; the others
  (`leak-sweep`, `leak-guard`, `check-mod-types`, `status-after-pipe-guard`,
  `front-context`, `suites`) are full bash. A `.ps1` twin exists for some. A tool's suite
  is `tools/tests/<tool>.tests.sh`; app suites are `app-<name>.tests.mjs`; a
  mod's tests sit beside the code as `hooks/<name>.test.ts`; a skill is
  `.claude/skills/<name>/SKILL.md` - tools/check-refs.sh:5,
  tools/check-ignores.sh:4, tools/check-fronts.sh:4, tools/token-lint.sh:5,
  tools/epic-coverage.sh:5, tools/record-check.sh:6, tools/dod-check.sh:7,
  tools/leak-sweep.sh:19, tools/leak-guard.sh:6,
  tools/check-mod-types.sh:18, tools/status-after-pipe-guard.sh:14,
  tools/front-context.sh:6, tools/tests/token-lint.tests.sh:5,
  tools/tests/app-badge.tests.mjs:3,
  tools/mods/mission-fleet/hooks/controller.test.ts:1, tools/leak-sweep.sh:2-4,
  .claude/skills/standards-adopt/SKILL.md:2.
- **Shell safety:** `set -uo pipefail` in the hooks, `check-mod-types` and most
  suites (the leak-guard suite is the exception, at `set -u`); `set -eu` or `set -euo pipefail` in `leak-sweep`, `token-lint` and
  `epic-coverage`. The python entry wrappers of the six check tools (`check-refs`,
  `check-counts`, `check-ignores`, `check-fronts`, `record-check`, `dod-check`) run
  `python3 -I` (`check-refs`, `check-counts`, `record-check` and `dod-check` add `-B`, since they load a sibling module); `token-lint` and `epic-coverage` run plain `python3` -
  tools/leak-guard.sh:6, tools/check-mod-types.sh:18,
  tools/tests/leak-guard.tests.sh:5, tools/leak-sweep.sh:19, tools/token-lint.sh:4, tools/check-refs.sh:5, tools/check-counts.sh:5, tools/token-lint.sh:5,
  tools/epic-coverage.sh:5, tools/record-check.sh:6, tools/dod-check.sh:7.
- **Error handling:** exit 0 clean, 1 findings, 2 cannot run; a check that
  cannot run is reported and never counted as a pass -
  tools/check-mod-types.sh:14-17, tools/check-refs.py:53-54,
  tools/leak-sweep.sh:35-36.
- **Logging and metrics:** one fixed-prefix result line per run
  (`CHECK-REFS CLEAN:`, `CHECK-REFS FAILED:`, `CHECK-MOD-TYPES CLEAN:`) and
  `file:line` per finding, diagnostics on stderr; an absent optional tool
  prints one `DEGRADED: <tool> unavailable - <what was skipped>` line.
  Metrics: none observed in `tools/*.sh` and `tools/*.py` -
  tools/check-refs.py:145, tools/check-refs.py:147, tools/check-mod-types.sh:66,
  framework/engineering-standard.md:125-126,
  .claude/skills/docs-viewer/SKILL.md:72.
- **Test layout:** a `t <name> <want exit> <command>` runner that counts
  passes and failures, a `mktemp -d` work folder removed by a `trap`, a
  negative control beside the passing cases in `token-lint`, `kit-ci` and
  `epic-coverage`, and a final non-zero exit on any failure -
  tools/tests/token-lint.tests.sh:6-9, tools/tests/token-lint.tests.sh:21,
  tools/tests/kit-ci.tests.sh:17, tools/tests/kit-ci.tests.sh:19-20,
  tools/tests/epic-coverage.tests.sh:28.
- **Comments:** a header block per script giving usage, exit codes and why it
  exists, and short inline comments for a constraint the code cannot show; the
  written rule is one tight line or none, with the reasoning left to the
  commit message - tools/leak-sweep.sh:2-4, tools/leak-sweep.sh:20-22,
  framework/learning-seed/11-delivery-hygiene.md:21.
- **Dashes:** no em or en dashes in shipped text, as house style and as a
  rewrite pass; no automated check was found in `tools/leak-sweep.sh`,
  `tools/leak-guard.sh` or `tools/check-refs.py` - LIFTOFF.md:49,
  .claude/skills/doc-voice/SKILL.md:33.

## Review questions

### The operator at 2am

- A check that cannot run (no types folder, no private list, no `mmdc`): does
  it exit 2 and say what is missing, or print clean?
  tools/check-mod-types.sh:14-17, tools/leak-sweep.sh:17-18,
  tools/tests/docs-viewer-degraded.tests.sh:10-11.
- A hook that cannot decide (no `jq`): only a call that matches the
  pre-filter reaches the exit that says `jq` is required; every other call
  passes unexamined. The no-jq path has no test, because the suite itself
  exits 1 when `jq` is absent: does a change here keep both facts true?
  tools/leak-guard.sh:13-14, tools/leak-guard.sh:20-22,
  tools/tests/leak-guard.tests.sh:25.
- A refused or half-applied write: does the file stay exactly as it was? The
  baseline update that would raise a count is refused and the config is
  compared before and after. tools/tests/token-lint.tests.sh:42-44.

### The attacker

- What reaches a public branch? The sweep reads every file that ships, because
  a folder list once left `tools/` unread and real names shipped in fixtures
  and comments; does the change add a path that `skip_in_promote` skips?
  tools/leak-sweep.sh:39-41, tools/leak-sweep.sh:45.
- CI loads no private terms, so the operator's private names are checked only
  on the operator's machine: does the change carry a name CI cannot see, and
  was the promote sweep run with the private list? .github/workflows/leak-sweep.yml:3-6,
  .github/workflows/leak-sweep.yml:28.
- Does a commit or pull request body carry process vocabulary that attributes
  a decision to a person or a role? The hook blocks the phrase bound to its
  verb. tools/leak-guard.sh:2-4, tools/tests/leak-guard.tests.sh:31.

### The next maintainer

- A rule or exit code changed in a `.sh` tool: was the `.ps1` twin changed
  too, given the PowerShell suites run only on the Windows CI job?
  tools/leak-sweep.sh:2-4, .github/workflows/leak-sweep.yml:32-34.
- A source in this file moved: `check-refs` resolves the path but not the line
  after it, so a drifted `file:line` is invisible to it; was each cited line
  re-read and `sources_checked` updated? tools/check-refs.py:28.
- A new python entry wrapper: does it copy `python3 -I` (check-refs) or plain
  `python3` (token-lint)? tools/check-refs.sh:5, tools/token-lint.sh:5.

### The skeptic

- Which green proves nothing? A test that reads only the exit status passes
  when the harness died before reporting; the sweep suite reads the output
  text too. The token-lint suite pairs each pass case with a negative control
  so it can fail both ways; does a new suite do the same?
  tools/tests/leak-sweep.tests.sh:3-4, tools/tests/token-lint.tests.sh:2-3,
  framework/kit/templates/_task.template.md:76-83.
- Was an exit status read after a pipe? It then measures the pager; the guard
  blocks that form and the suite holds a blocked and a passed form of it.
  tools/status-after-pipe-guard.sh:2-5,
  tools/tests/status-after-pipe-guard.tests.sh:9-10.
- What was not run? The docs viewer's present-tool run needs a real `mmdc` and
  exits 2 with `CANNOT VERIFY` without one, so an absent run alone proves
  nothing; `check-refs` proves that a path exists, not that it says what the
  sentence claims. tools/tests/docs-viewer-degraded.tests.sh:10-11,
  tools/tests/docs-viewer-degraded.tests.sh:24, tools/check-refs.py:4-5.

## Sources

- .gitignore:4-26 - the root allowlist: only framework, tools, docs, CI, skills and the eight named root files are tracked
- tools/mods/mission-fleet/tsconfig.json:2 - the mod's only config extends the engine's
- tools/check-mod-types.sh:4 - typecheck usage
- tools/check-mod-types.sh:14-17 - exit 0, 1, 2 and "cannot run is never a pass"
- tools/check-mod-types.sh:19 - TypeScript 5.6.3 pin
- tools/check-mod-types.sh:66 - the `CHECK-MOD-TYPES CLEAN:` line
- tools/check-refs.sh:3 - check-refs usage
- tools/check-counts.sh:3 - check-counts usage
- tools/check-refs.sh:5 - `exec python3 -I` wrapper
- tools/check-counts.sh:5 - `exec python3 -I -B` wrapper
- tools/check-refs.py:4-5 - what check-refs checks and its exit codes
- tools/check-refs.py:28 - the path pattern, which stops at the extension
- tools/check-refs.py:53-54 - exit 2 for a path that does not exist
- tools/check-refs.py:145 - the `CHECK-REFS FAILED:` line
- tools/check-refs.py:147 - the `CHECK-REFS CLEAN:` line
- tools/check-ignores.py:4 - check-ignores usage and exit codes
- tools/leak-sweep.sh:2-4 - the `.ps1` twin must be kept in step
- tools/leak-sweep.sh:5 - sweep usage
- tools/leak-sweep.sh:17-18 - no private list exits 2
- tools/leak-sweep.sh:19 - `set -eu`
- tools/leak-sweep.sh:20-22 - an inline comment stating a constraint
- tools/leak-sweep.sh:35-36 - a usage error exits 2
- tools/leak-sweep.sh:39-41 - why promote reads every shipped file
- tools/leak-sweep.sh:45 - `skip_in_promote`
- tools/leak-guard.sh:2-4 - what the hook blocks and its exit codes
- tools/leak-guard.sh:13-14 - the pre-filter before requiring `jq`
- tools/leak-guard.sh:20-22 - no `jq` exits 2
- tools/tests/leak-guard.tests.sh:5 - `set -u`, the suite that differs
- tools/tests/leak-guard.tests.sh:25 - the suite exits 1 when `jq` is absent
- tools/check-ignores.sh:4 - `exec python3 -I` wrapper
- tools/check-fronts.sh:4 - `exec python3 -I` wrapper
- tools/status-after-pipe-guard.sh:14 - full bash, `set -uo pipefail`
- tools/front-context.sh:6 - full bash, `set -uo pipefail`
- tools/token-lint.sh:4 - `set -euo pipefail`
- tools/token-lint.sh:5 - plain `exec python3`
- tools/epic-coverage.sh:5 - plain `exec python3`
- tools/status-after-pipe-guard.sh:2-5 - the status-after-pipe incident
- tools/README.md:805-811 - the mission-fleet mod test command and the telemetry and `--debug` note
- tools/README.md:849-853 - the spend-recorder mod test command and the same note
- tools/README.md:924-925 - the token ratchet command
- tools/witness.sh:4 - the registry check: each shipped fix's marker must still be present
- tools/record-check.sh:6 - `exec python3 -I -B` wrapper (it imports a sibling module)
- tools/dod-check.sh:7 - `exec python3 -I -B` wrapper (it imports a sibling module)
- tools/tests/leak-guard.tests.sh:4 - how to run a shell suite
- tools/tests/leak-guard.tests.sh:31 - a process-vocabulary case that must block
- tools/tests/leak-sweep.tests.sh:3-4 - read the output, not only the exit status
- tools/tests/token-lint.tests.sh:2-3 - each pass case has a negative control
- tools/tests/token-lint.tests.sh:5 - suite naming and the tool it targets
- tools/tests/token-lint.tests.sh:6-9 - work folder with a trap, and the `t` runner
- tools/tests/token-lint.tests.sh:21 - a negative control
- tools/tests/token-lint.tests.sh:42-44 - a refused baseline raise leaves the config untouched
- tools/tests/kit-ci.tests.sh:17 - a negative control for a byte comparison
- tools/tests/kit-ci.tests.sh:19-20 - the suite exits non-zero on any failure
- tools/tests/epic-coverage.tests.sh:28 - a negative control
- tools/mods/mission-fleet/hooks/controller.test.ts:1 - mod tests sit beside the code
- tools/leak-guard.sh:6 - `set -uo pipefail` in a hook
- tools/check-mod-types.sh:6 - the default MOD
- tools/check-mod-types.sh:18 - `set -uo pipefail`
- LIFTOFF.md:49 - no em or en dashes
- .claude/skills/doc-voice/SKILL.md:33 - dashes are a machine-authorship tell
- .claude/skills/standards-adopt/SKILL.md:2 - a skill's name field
- tools/tests/status-after-pipe-guard.tests.sh:9-10 - blocked forms
- tools/tests/docs-viewer-degraded.tests.sh:10-11 - CANNOT VERIFY without the tool
- tools/tests/docs-viewer-degraded.tests.sh:13 - how to run it
- tools/tests/docs-viewer-degraded.tests.sh:24 - the CANNOT VERIFY line
- tools/tests/skill-coverage.test.ts:1 - how to run the skills suite
- tools/tests/app-badge.tests.mjs:3 - how to run an app suite
- tools/suites.sh:96 - the glob that finds a tool's own node test
- tools/suites.sh:120 - the suite name is the file name without `.test.mjs`
- .github/workflows/leak-sweep.yml:3-6 - CI loads no private terms
- .github/workflows/leak-sweep.yml:28 - the CI sweep command
- .github/workflows/leak-sweep.yml:32-34 - the PowerShell job runs on Windows
- framework/engineering-standard.md:125-126 - the `DEGRADED:` line shape
- .claude/skills/docs-viewer/SKILL.md:72 - the line printed without `mmdc`
- framework/learning-seed/11-delivery-hygiene.md:21 - the comment rule
- framework/kit/templates/_task.template.md:76-83 - the vacuous-assertion patterns

### Gaps

- Toolchain: no runtime versions are pinned anywhere in the tree; bun and node
  versions are unsourced. Candidate for `/triage`.
- Lint and format: absent; the tree has no manifest to carry them. Candidate
  for `/triage`.
- Narrowest test form: the shell suites take no single-case selector (checked
  `tools/tests/token-lint.tests.sh` and `tools/tests/leak-sweep.tests.sh`).
- The PowerShell twins' suites (`tools/tests/leak-sweep.tests.ps1`,
  `tools/tests/leak-guard.tests.ps1`) run only on Windows and were not run
  here.
- The no-`jq` path of the leak-guard hook has no test; the suite exits 1 before
  reaching it (`tools/tests/leak-guard.tests.sh:25`).
- Dashes: no automated check for em or en dashes was found; the rule is held
  by reading the diff.

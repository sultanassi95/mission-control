---
repo: <repository name>
derived: <YYYY-MM-DD>
sources_checked: <YYYY-MM-DD>
status: draft
---

<!--
This file instantiates as REVIEW.md at the root of the repository it describes.
The repository owns it, and whoever implements, reviews or verifies a change in
that repository reads it first.

Every entry carries its source: a file:line in this repository. An entry
without a source is not written. A tool the repository lacks is an absent row
that cites the manifest it was checked in ("absent - package.json:12 has no
lint script"), never invented to fill a row; an idiom the code does not show
reads "none observed" with the files searched.

Commands are the check form only, per mission-flow Phase 4: a command that
reports and exits non-zero, never one that fixes or writes (`eslint .`, not
`eslint --fix .`).

tools/gauntlet.sh runs the Commands table (rules: tools/README.md#gauntlet). A
cell runs only when it opens with a backtick span, and only that first span
runs, so one command per row; a row that opens with prose (a version pin, the
Toolchain line) is listed, not run, and a backticked `nvm use` there would run
and fail. A `<x>` or `[MOD]` in a span is a placeholder, filled from
`GAUNTLET_<NAME>` or the row is not run.

derived: the date the file was first written from the code.
sources_checked: the date every cited file:line was last confirmed to say what
the entry says.
status: draft | adopted. The flows read a draft; adopted means the
repository's owners confirmed it.
-->

## Commands

| Check | Command (check form) | Source |
|---|---|---|
| Toolchain | <the version manager line or the engines field the repository pins> | <file:line> |
| Typecheck | <command, or "absent - <what the repository uses instead>"> | <manifest file:line> |
| Lint | <command, or "absent"> | <manifest file:line> |
| Format | <check-mode command, or "absent"> | <manifest file:line> |
| Tests | <command; the narrowest form for one file or one test goes after it as prose, not a second span> | <file:line> |

## Idioms

- **Naming:** <the convention for files and symbols> - <file:line>
- **Error handling:** <how errors are raised, wrapped and surfaced> - <file:line>
- **Logging and metrics:** <the logger, its levels, and where a metric is emitted> - <file:line>
- **Test layout:** <where tests live, how they are named, what fixtures they share> - <file:line>
- **Comments:** <when this repository comments and when it does not> - <file:line>

## Review questions

Two or three of this repository's own questions under each stance. Each question
is specific to this code, not a generic checklist item.

### The operator at 2am

- <what pages, and where does the alert point?>
- <what is logged when this fails, and is it enough to act on?>
- <what does a half-applied change look like, and how is it finished or undone?>

### The attacker

- <what input reaches this code unvalidated?>
- <what trust boundary moved?>
- <what does this code now trust that it did not before?>

### The next maintainer

- <what will be misread?>
- <what is implicit that should be written down?>

### The skeptic

- <which green check proves nothing here?>
- <what was not run, and why?>

## Sources

Every file:line cited above, one per line.

- <file:line> - <what it supports>

### Gaps

- <each value that could not be sourced, one per line, handed to /triage>

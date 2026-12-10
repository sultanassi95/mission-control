---
name: design-artifact
description: >-
  Makes a page, a deck, a report or a one-pager for the founder or for a team,
  designed under the portfolio's design standard and drawn from the product's
  own page system (.claude/skills/DESIGN.md) or a front's DESIGN.md when the
  artifact speaks for that front. The audience is set first - the founder
  alone, a team, or a client - and decides tone, density and what may leave
  the machine. Use whenever the founder types /design-artifact, or asks for a
  report, a deck, a status page, a one-pager or any visual deliverable.
  Never triggered by a delivery flow.
---

# Design artifact

An artifact is read by someone who did not watch the work. It earns the same
design care as a product view: a deciding sentence, tokens, hierarchy, every
state it can be in. The rules are `framework/design-standard.md`'s; the
values are the product's own (`.claude/skills/DESIGN.md`) unless the artifact
speaks for one front, in which case that front's DESIGN.md. The Mission
Control App has its own system, `tools/app/DESIGN.md`, derived from the
product's and extending its palette with state pairs.

```mermaid
flowchart LR
  A[audience: founder · team · client] --> S[system: product DESIGN.md or the front's]
  S --> K[kind: page · deck · report · one-pager]
  K --> D[draft from real content] --> R[/design-review, once/] --> P[publish or write locally]
```

## Invocation

```
/design-artifact <what and for whom> [--front <f>] [--kind page|deck|report|one-pager]
                 [--local]
```

## Optional tools

Each tool below is an optional augmentation (`framework/engineering-standard.md`,
"Optional augmentation"): the skill completes without it. When a run would use
a tool below and the tool is not available, print its `DEGRADED:` line once, at
the step the row names, then do that step without the tool, as the row's third
cell says. `/design-review` and the doc-voice skill (both at step 6) ship with
the product and are required, not optional.

| Tool | What it adds | Lost without it | Line printed when absent |
|---|---|---|---|
| `artifact-design` | its guidance for a page or report (step 3) | the page or report is designed from the DESIGN.md alone | `DEGRADED: artifact-design unavailable - its design guidance skipped` |
| `slides and document types` | the published slides and document types for a deck or doc (step 3) | a deck is one self-contained file, as a page is | `DEGRADED: slides and document types unavailable - published types skipped` |
| `dataviz` | its chart rules, when the artifact has a chart (step 4) | charts are drawn from the DESIGN.md tokens alone | `DEGRADED: dataviz unavailable - chart rules skipped` |
| `artifact publishing` | the private published link (step 7), not under `--local` | the file is written locally and its path given | `DEGRADED: artifact publishing unavailable - publishing skipped, written to a local file` |

## Steps

1. **Audience first.** Name who reads it and what they do next because of
   it. That one sentence is the artifact's deciding sentence.
   - **The founder:** dense, candid, working vocabulary allowed.
   - **A team:** outcome first, terms defined, no instance paths, no
     internal process vocabulary (the leak-guard terms apply).
   - **A client:** the team rules plus nothing from another front, no
     private context, and the client's own brand only when they supplied it.
2. **Confidentiality gate.** A front marked confidential, or anything from
   the private instance files, goes `--local` by default: a self-contained
   file in the scratchpad, opened locally, no upload. Publishing it needs the
   founder's word in the moment.
3. **System.** Tokens from the chosen DESIGN.md, both themes unless the
   system commits to one. A deck uses the published slides type where one is
   available; a page or report is a single self-contained file. Executors
   where installed: the artifact-design skill's guidance for a page or
   report, the published slides and document types for a deck or doc.
4. **Real content only.** Every number traced to its source, every claim to
   evidence; nothing is invented to fill a layout. A figure that could not be
   verified is labelled as such in the artifact. Executor where installed:
   the dataviz skill for any chart.
5. **States.** An artifact has them too: empty sections, very long lists,
   narrow screens, print-free sharing. Each is handled, not hoped for.
6. **Review once.** A team or client artifact first gets the doc-voice
   skill's register pass. Then `/design-review --mode proposal` on the draft;
   fix what it finds, then deliver. No loop.
7. **Deliver.** Publish as a private artifact where publishing is available;
   under `--local`, or where it is not, write the local file.

## Outputs

A private published link, or the local file path under `--local`, plus one
sentence on who it is for. Sharing beyond the founder is the founder's act.

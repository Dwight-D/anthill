---
title: 'Harness: skip the background frame when the plan carries acceptance criteria'
value: Saves a frame per run when the input is already aligned
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: full
test: [unit]
source: anthill-harness/DECISIONS.md
hint: cli
created-at: "2026-12-21T08:48:50Z"
claimed-at: "2026-12-21T09:40:43Z"
claimed-by: task-loop:ANT-93
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T09:49:20Z"
closed-at: "2026-12-21T09:51:32Z"
---

## Description
Decision D8 in anthill-harness/DECISIONS.md (user approved 2026-12-21). Today every run starts with a background frame that surveys and distils a charter (about $0.05 and 28 s on the 2026-12-21 demo). Change: when the input is a plan file with explicit acceptance criteria, pin the plan as the charter directly and skip the background frame; a free-text goal keeps the survey. Config switch to force the survey. Update HARNESS_SPEC.md and DECISIONS.md D8.

## Acceptance
- With config `charter.mode` = `auto` (default), a run whose input is a plan file that carries explicit acceptance criteria (at least one `Acceptance:` list or `## Acceptance` section) gets its charter from the plan by deterministic code, with no background frame: intent from the plan title and opening paragraph, success criteria from the acceptance items (each item kept verbatim, tagged with its section), scope from the section headings. `charter.md` is written and pinned in the root head as today; `background.md` states that the root surveys the project itself; events record `charter {source: 'plan'}`.
- A free-text goal, or a plan file without acceptance criteria, keeps the background frame; `charter.mode` = `survey` forces the background frame for every input.
- Under lazy descent the root head tells the root to survey the project before working when the charter came from the plan.
- HARNESS_SPEC.md documents the rule and the switch; anthill-harness/DECISIONS.md D8 is marked in force with the switch name.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`, with tests for the plan parser (sections, `Acceptance:` lists, `## Acceptance`, none), both modes, the free-text fallback, and the demo's PLAN.md producing a charter with every acceptance item.
- [controller] The demo plan passes with no background frame; its metrics are recorded.

## Triage

## Plan

## Evidence
**2026-12-21T09:49:20Z** — task-loop:ANT-93
.anthill/backlog/work/ANT-93/evidence.md: tests pass, acceptance 5 passed, 1 pending (controller: 1)
# Evidence — ANT-93

Path: tested

## Build gate (implementer, api.md)
`cd anthill-harness && npm run typecheck` exit 0
> tsc --noEmit

## Compile gate (test-writer, tests.md)
`cd anthill-harness && npm run typecheck` -> exit 0 (`tsc --noEmit`, no output)

## Tests (test-writer, tests.md)
## Cases
1. parsePlan sections, title, opening, tagging -> acceptance 5 (parser: sections)
2. `Acceptance:` lists: bold marker, `*`/numbered bullets, wrapped lines -> acceptance 5
3. `## Acceptance` section; `### Acceptance` subsection -> acceptance 5
4. No acceptance; empty marker list -> undefined charter -> acceptance 2, 5 (none)
5. List termination, fenced code ignored, CRLF/BOM, items before a section, no title/opening -> spec edge cases
6. planCharter intent/criteria/values/scope; level-2 Acceptance excluded from scope; default intent; no size cap -> acceptance 1
7. planBackground exact text -> acceptance 1
8. demo/PLAN.md: 15 criteria, each acceptance line verbatim in one, tags 1..5 -> acceptance 5
9. config: default `{mode:'auto'}`, survey from flags, bad mode/unknown key rejected, withDefaults completes -> acceptance 1, 2
10. renderRootHead with/without `survey` (# Survey between Background and Harness) -> acceptance 3
11. engine: auto + plan -> no background frame, F-0001 root, charter.md items, background.md, event source plan, charterSource plan, # Survey in root head (lazy) -> acceptance 1, 3
12. engine: charter.mode survey + plan -> background frame, event source survey -> acceptance 2
13. engine: text goal under auto -> background frame -> acceptance 2
14. engine: plan without acceptance under auto -> background frame -> acceptance 2

## Files
- anthill-harness/test/plan-charter.test.ts (new)
- anthill-harness/test/config.test.ts
- anthill-harness/test/render.test.ts
- anthill-harness/test/stack-engine.test.ts

## Recipe
unit: `npm test` in `anthill-harness/` (runs in full, no arguments).


## Test results (test-runner)
Result: pass

## Runs

- recipe unit: `npm test` in anthill-harness/ — exit 0, passed 694, failed 0, skipped 1

## Acceptance checks (test-runner, test-report.md)
1. passed — `npm test` — exit 0 — cases 6, 7, 11 — all covering cases passed
2. passed — `npm test` — exit 0 — cases 4, 9, 12, 13, 14 — all covering cases passed
3. passed — `npm test` — exit 0 — cases 10, 11 — all covering cases passed
4. passed — `grep -n "charter.mode" anthill-harness/HARNESS_SPEC.md anthill-harness/DECISIONS.md` — exit 0 — HARNESS_SPEC.md §5.2a documents the rule and switch; DECISIONS.md D8 reads "In force: (b), switch `charter.mode`"
5. passed — `npm test` (plus `npm run typecheck`, exit 0) — exit 0 — cases 1, 2, 3, 8 — all covering cases passed
6. pending — owner: controller — reason: [controller] line; the demo plan run is the controller's


## Commits (from api.md and tests.md)
api.md:
f519869

tests.md:
7d47b57

## Log
- 2026-12-21T08:48:50Z new by worker:01dcc8f6
- 2026-12-21T09:40:43Z plan research=none spec=full test=unit acceptance by worker:01dcc8f6
- 2026-12-21T09:40:43Z attach context anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-21T09:40:43Z claim (from new) by task-loop:ANT-93 (session 01dcc8f6…)
- 2026-12-21T09:40:55Z stage spec by task-loop:ANT-93
- 2026-12-21T09:44:34Z stage implement by task-loop:ANT-93
- 2026-12-21T09:46:28Z stage write-tests by task-loop:ANT-93
- 2026-12-21T09:47:34Z stage run-tests by task-loop:ANT-93
- 2026-12-21T09:49:20Z stage deliver by task-loop:ANT-93
- 2026-12-21T09:49:20Z deliver by task-loop:ANT-93
- 2026-12-21T09:51:32Z close --done by worker:01dcc8f6: Delivered; controller live: demo plan 9/9 with no background frame, $0.45 / 1.9 min / 10 requests (logs-demo93)

---
title: 'Harness: acceptance demo (ledger fixture + plan)'
summary: Implement HARNESS_SPEC.md waves W15
value: Delivers waves W15 of the context-stack harness (ANT-74)
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md
spec: anthill-harness/HARNESS_SPEC.md
test: [build]
source: ANT-74 split
hint: cli
created-at: "2026-12-20T22:55:54Z"
claimed-at: "2026-12-21T00:43:24Z"
claimed-by: task-loop:ANT-82
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T07:26:51Z"
closed-at: "2026-12-21T07:26:51Z"
---

## Description
Part of ANT-74 (context-stack agent harness, TypeScript, `anthill-harness/`). The build contract is `anthill-harness/HARNESS_SPEC.md`; this item implements build waves W15 from its §14 table: the implementation files listed for those waves, to the interfaces, formats and behaviour the spec defines (§3 module layout and import rules, §4 interfaces, and the sections each wave touches), and the tests listed for those waves. Fixture project, PLAN.md and run-demo.ts; the full demo run (§13) is the first-goal acceptance of ANT-74.
Gates: `npm run typecheck` and `npm test` in `anthill-harness/` (see .anthill/task-loop/bindings.md).

## Acceptance
- [controller] Every implementation file HARNESS_SPEC.md §14 lists for waves W15 exists and follows the spec's interfaces and module import rules (§3, §4).
- [controller] Every test §14 lists for waves W15 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
- [controller] The unmodified fixture's own tests pass.
- [controller] `npm run demo` passes every check of §13 (cap 300k), and the frame table is attached to ANT-74's evidence.

## Triage

## Plan

## Evidence
**2026-12-21T07:26:51Z** — supervisor
All acceptance lines are [controller]; checked by the controller on branch task-loop-ANT-82 (commits 47ef62d, 954acb6, 31f2aa9, e806429, 5778c0c, 25c8837).
1. passed. W15 files exist: anthill-harness/demo/fixture/ (ledger CLI + tests), demo/fixture/PLAN.md, demo/run-demo.ts, README usage.
2. passed. `npm run typecheck` exit 0; `npm test` 408 tests, 407 pass, 0 fail, 1 skipped (live).
3. passed. Unmodified fixture `node --test` 9/9.
4. passed. `npm run demo -- --cap 300000` (log E:\Dev\harness-runs\demo4-2026-12-21.log): demo PASS, 9 of 9 checks. Frame table attached to ANT-74 evidence.
Fixes found by the demo runs: demo spawns tsx from the harness (954acb6); commitAll unstages exclusions (31f2aa9); push_step tier, steps on medium (5778c0c); a step cannot set its task done, one task per step (25c8837).
acceptance 4 passed, 0 pending

## Log
- 2026-12-20T22:55:54Z new by worker:01dcc8f6
- 2026-12-20T22:55:55Z reporter: worker → supervisor
- 2026-12-20T22:56:08Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z plan test=build acceptance by worker:01dcc8f6
- 2026-12-21T00:40:20Z claim (from new) by task-loop:ANT-82 (session 01dcc8f6…)
- 2026-12-21T00:40:29Z stage explore by task-loop:ANT-82
- 2026-12-21T00:40:56Z stage implement by task-loop:ANT-82
- 2026-12-21T00:43:14Z block by worker:01dcc8f6: implement: acceptance check is a test on the trivial path (lines 2, 3)
- 2026-12-21T00:43:24Z claim (from blocked) by task-loop:ANT-82 (session 01dcc8f6…)
- 2026-12-21T07:26:51Z deliver by supervisor
- 2026-12-21T07:26:51Z close --done by worker:01dcc8f6: demo PASS 9/9 at cap 300k; steps on sonnet, root on opus; max frame context 30 950

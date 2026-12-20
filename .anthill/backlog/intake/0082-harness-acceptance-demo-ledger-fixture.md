---
title: 'Harness: acceptance demo (ledger fixture + plan)'
summary: Implement HARNESS_SPEC.md waves W15
value: Delivers waves W15 of the context-stack harness (ANT-74)
status: new
dispatch: proposed
priority: normal
reporter: supervisor
research: .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md
spec: anthill-harness/HARNESS_SPEC.md
test: [build]
source: ANT-74 split
hint: cli
created-at: "2026-12-20T22:55:54Z"
---

## Description
Part of ANT-74 (context-stack agent harness, TypeScript, `anthill-harness/`). The build contract is `anthill-harness/HARNESS_SPEC.md`; this item implements build waves W15 from its §14 table: the implementation files listed for those waves, to the interfaces, formats and behaviour the spec defines (§3 module layout and import rules, §4 interfaces, and the sections each wave touches), and the tests listed for those waves. Fixture project, PLAN.md and run-demo.ts; the full demo run (§13) is the first-goal acceptance of ANT-74.
Gates: `npm run typecheck` and `npm test` in `anthill-harness/` (see .anthill/task-loop/bindings.md).

## Acceptance
- [controller] Every implementation file HARNESS_SPEC.md §14 lists for waves W15 exists and follows the spec's interfaces and module import rules (§3, §4).
- Every test §14 lists for waves W15 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
- The unmodified fixture's own tests pass.
- [controller] `npm run demo` passes every check of §13 (cap 300k), and the frame table is attached to ANT-74's evidence.

## Triage

## Plan

## Evidence

## Log
- 2026-12-20T22:55:54Z new by worker:01dcc8f6
- 2026-12-20T22:55:55Z reporter: worker → supervisor
- 2026-12-20T22:56:08Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z plan test=build acceptance by worker:01dcc8f6

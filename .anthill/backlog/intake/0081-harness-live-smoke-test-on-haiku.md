---
title: 'Harness: live smoke test on haiku'
summary: Implement HARNESS_SPEC.md waves W14
value: Delivers waves W14 of the context-stack harness (ANT-74)
status: new
dispatch: proposed
priority: normal
reporter: supervisor
research: .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md
spec: anthill-harness/HARNESS_SPEC.md
test: [unit]
source: ANT-74 split
hint: cli
created-at: "2026-12-20T22:55:53Z"
---

## Description
Part of ANT-74 (context-stack agent harness, TypeScript, `anthill-harness/`). The build contract is `anthill-harness/HARNESS_SPEC.md`; this item implements build waves W14 from its §14 table: the implementation files listed for those waves, to the interfaces, formats and behaviour the spec defines (§3 module layout and import rules, §4 interfaces, and the sections each wave touches), and the tests listed for those waves. Live test on the user's subscription login (HARNESS_LIVE=1, all tiers haiku); fix adapter/engine defects it exposes.
Gates: `npm run typecheck` and `npm test` in `anthill-harness/` (see .anthill/task-loop/bindings.md).

## Acceptance
- [controller] Every implementation file HARNESS_SPEC.md §14 lists for waves W14 exists and follows the spec's interfaces and module import rules (§3, §4).
- Every test §14 lists for waves W14 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
- [controller] `HARNESS_LIVE=1 npm run test:live` passes on the subscription login (no API key in the environment).

## Triage

## Plan

## Evidence

## Log
- 2026-12-20T22:55:53Z new by worker:01dcc8f6
- 2026-12-20T22:55:55Z reporter: worker → supervisor
- 2026-12-20T22:56:08Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z plan test=unit acceptance by worker:01dcc8f6

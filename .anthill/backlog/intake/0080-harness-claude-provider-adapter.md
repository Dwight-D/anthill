---
title: 'Harness: Claude provider adapter'
summary: Implement HARNESS_SPEC.md waves W12, W13
value: Delivers waves W12, W13 of the context-stack harness (ANT-74)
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
Part of ANT-74 (context-stack agent harness, TypeScript, `anthill-harness/`). The build contract is `anthill-harness/HARNESS_SPEC.md`; this item implements build waves W12, W13 from its §14 table: the implementation files listed for those waves, to the interfaces, formats and behaviour the spec defines (§3 module layout and import rules, §4 interfaces, and the sections each wave touches), and the tests listed for those waves. The only module importing @anthropic-ai/claude-agent-sdk (§9); includes the alwaysLoad check named in W13. Unit tests use recorded SDK message fixtures, no model calls.
Gates: `npm run typecheck` and `npm test` in `anthill-harness/` (see .anthill/task-loop/bindings.md).

## Acceptance
- [controller] Every implementation file HARNESS_SPEC.md §14 lists for waves W12, W13 exists and follows the spec's interfaces and module import rules (§3, §4).
- Every test §14 lists for waves W12, W13 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
- The alwaysLoad / tool-deferral check named in W13 is answered in the evidence.

## Triage

## Plan

## Evidence

## Log
- 2026-12-20T22:55:53Z new by worker:01dcc8f6
- 2026-12-20T22:55:55Z reporter: worker → supervisor
- 2026-12-20T22:56:08Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z plan test=unit acceptance by worker:01dcc8f6

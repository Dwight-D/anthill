---
title: 'Harness: scaffold, core contracts, config'
summary: Implement HARNESS_SPEC.md waves W0, W1, W4
value: Delivers waves W0, W1, W4 of the context-stack harness (ANT-74)
status: in-progress
dispatch: proposed
priority: normal
reporter: supervisor
research: .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md
spec: anthill-harness/HARNESS_SPEC.md
test: [unit]
source: ANT-74 split
hint: cli
created-at: "2026-12-20T22:55:53Z"
claimed-at: "2026-12-20T22:56:25Z"
claimed-by: task-loop:ANT-75
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
---

## Description
Part of ANT-74 (context-stack agent harness, TypeScript, `anthill-harness/`). The build contract is `anthill-harness/HARNESS_SPEC.md`; this item implements build waves W0, W1, W4 from its §14 table: the implementation files listed for those waves, to the interfaces, formats and behaviour the spec defines (§3 module layout and import rules, §4 interfaces, and the sections each wave touches), and the tests listed for those waves. W0 is the package scaffold; W1 the provider-neutral core contracts plus the import-isolation test; W4 configuration.
Gates: `npm run typecheck` and `npm test` in `anthill-harness/` (see .anthill/task-loop/bindings.md).

## Acceptance
- Every implementation file HARNESS_SPEC.md §14 lists for waves W0, W1, W4 exists and follows the spec's interfaces and module import rules (§3, §4).
- Every test §14 lists for waves W0, W1, W4 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
- The isolation test fails when a file outside src/providers/claude/ imports @anthropic-ai/claude-agent-sdk.

## Triage

## Plan

## Evidence

## Log
- 2026-12-20T22:55:53Z new by worker:01dcc8f6
- 2026-12-20T22:55:54Z reporter: worker → supervisor
- 2026-12-20T22:56:07Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:07Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:07Z plan test=unit acceptance by worker:01dcc8f6
- 2026-12-20T22:56:25Z claim (from new) by task-loop:ANT-75 (session 01dcc8f6…)

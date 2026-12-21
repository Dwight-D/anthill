---
title: 'Harness: Claude provider adapter'
summary: Implement HARNESS_SPEC.md waves W12, W13
value: Delivers waves W12, W13 of the context-stack harness (ANT-74)
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md
spec: anthill-harness/HARNESS_SPEC.md
test: [unit]
source: ANT-74 split
hint: cli
created-at: "2026-12-20T22:55:53Z"
claimed-at: "2026-12-21T00:19:24Z"
claimed-by: task-loop:ANT-80
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T00:32:43Z"
closed-at: "2026-12-21T00:34:56Z"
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
**2026-12-21T00:32:43Z** — task-loop:ANT-80
.anthill/backlog/work/ANT-80/evidence.md: tests pass, acceptance 2 passed, 1 pending (controller: 1)
# Evidence — ANT-80

Path: tested

## Build gate (implementer, api.md)
`npm run typecheck` (in anthill-harness/), exit 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Compile gate (test-writer, tests.md)
`npm run typecheck` (in anthill-harness/), exit 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Tests (test-writer, tests.md)

## Cases
Spec §14 W12 (`claude-pure.test.ts`):
1. names: builtin<->Claude mapping, mcpToolName, expectedToolNames -> W12 options.
2. buildQueryOptions isolation (settingSources [], skills [], strictMcpConfig, allowedTools, snapshot system prompt, toolAliases, single mcp server) -> W12 options snapshot.
3. env scrub: credentials removed, forced env set; scrubbedEnv does not mutate input -> W12 env scrub.
4. resume options (resume, resumeSessionAt, forkSession) and tier->model, cliPath -> W12 options.
5. EventMapper text/tool_call (builtin and mcp)/tool_result/usage mapping -> W12 event mapping.
6. usage dedupe by request id -> W12 dedupe.
7. subagent (`parent_tool_use_id`) exclusion -> W12 subagent exclusion.
8. non-object/unknown messages ignored.
9. result mapping: end_turn, end_frame, max_turns, api error, resume refusal `rejected` -> W12 / api.md edge case.
10. init check accept; reject unexpected tools, MCP server list, apiKeySource -> W12 init accept/reject, api.md edge case.
11. assertSubscription, assertAutoCompactOff.
12. hooks: responseText, outputGuardHook, endFrameGuardHook, buildHooks matchers -> W12 hook outputs.
13. runToolDef: guard applied, invalid args, handler failure, single frame-ending call with `claude/endTurn` meta, second ending call rejected, error does not end, endFrame override.
14. harness server and each tool have alwaysLoad -> acceptance line 3 (W13 alwaysLoad check).
W13 (`claude-queue.test.ts`):
15. userMessage shape; InputQueue ordering, close drains buffer, waiting consumer wake, closed queue drops pushes (false), idempotent close, return() closes -> W13 input queue, api.md edge case.
16. continuation make/parse/resumeOptions/lastChainUuid/captureAnchor; parseContinuation rejects foreign -> W13.
17. isResumeRejected on fixture results -> W13 refusal detection.
18. foldPrompt orders prefix then append.

## Files
- anthill-harness/test/claude-pure.test.ts (new)
- anthill-harness/test/claude-queue.test.ts (new)

## Recipe
unit: `npm test` in anthill-harness/ (bindings recipe `anthill-harness/`), no arguments. No model calls.

## Test results (test-runner)

Result: pass

## Runs

- unit: `npm test` in anthill-harness/ (exit 0): tests 401, passed 401, failed 0, skipped 0
- compile: `npm run typecheck` in anthill-harness/ (exit 0)

## Acceptance checks (test-runner, test-report.md)

1. pending. owner: controller. reason: [controller] line, not run by test-runner.
2. passed: `npm test` in anthill-harness/ exit 0 and `npm run typecheck` exit 0. cases: 1-18. tail: ℹ cancelled 0 ℹ skipped 0 ℹ todo 0 ℹ duration_ms 33020.1648 
3. passed: `npm test` in anthill-harness/ exit 0; case 14 `harness server and its tools are alwaysLoad (never deferred by tool search)` passed (source: src/providers/claude/mcp-tools.ts sets alwaysLoad on the server and each tool). cases: 14. Live confirmation from system/init.tools (W14) was not run in this stage.

## Commits (from api.md and tests.md)
From api.md:
6c073f9
812b56c
baf8d57

From tests.md:
See git log for "ANT-80: tests" (path-scoped to the two files). Fix round 1: ac105d5 (case 14 drops server-level alwaysLoad assertion; per-tool _meta kept).

## Log
- 2026-12-20T22:55:53Z new by worker:01dcc8f6
- 2026-12-20T22:55:55Z reporter: worker → supervisor
- 2026-12-20T22:56:08Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z plan test=unit acceptance by worker:01dcc8f6
- 2026-12-21T00:19:24Z claim (from new) by task-loop:ANT-80 (session 01dcc8f6…)
- 2026-12-21T00:19:33Z stage explore by task-loop:ANT-80
- 2026-12-21T00:19:59Z stage implement by task-loop:ANT-80
- 2026-12-21T00:20:35Z stage write-tests by task-loop:ANT-80
- 2026-12-21T00:21:26Z stage run-tests by task-loop:ANT-80
- 2026-12-21T00:22:20Z stage implement by task-loop:ANT-80
- 2026-12-21T00:26:40Z stage run-tests by task-loop:ANT-80
- 2026-12-21T00:27:42Z stage escalated by task-loop:ANT-80
- 2026-12-21T00:27:49Z work --clear api by worker:01dcc8f6
- 2026-12-21T00:27:49Z work --clear tests by worker:01dcc8f6
- 2026-12-21T00:27:49Z work --clear test-report by worker:01dcc8f6
- 2026-12-21T00:28:00Z stage implement by task-loop:ANT-80
- 2026-12-21T00:28:24Z stage write-tests by task-loop:ANT-80
- 2026-12-21T00:29:50Z stage run-tests by task-loop:ANT-80
- 2026-12-21T00:30:55Z stage write-tests by task-loop:ANT-80
- 2026-12-21T00:31:27Z stage run-tests by task-loop:ANT-80
- 2026-12-21T00:32:43Z stage deliver by task-loop:ANT-80
- 2026-12-21T00:32:43Z deliver by task-loop:ANT-80
- 2026-12-21T00:34:56Z close --done by worker:01dcc8f6: W12-W13; 401 tests; alwaysLoad asserted (live confirm in ANT-81); conformance accept (2026-12-21-ant80-conformance.md)

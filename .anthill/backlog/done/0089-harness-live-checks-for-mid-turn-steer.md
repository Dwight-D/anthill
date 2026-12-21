---
title: 'Harness: live checks for mid-turn steer and context probe at init'
value: Confirms two adapter behaviours the soft-threshold steering and budget readings depend on, before longer runs rely on them
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: brief
test: [unit]
hint: cli
created-at: "2026-12-21T00:40:15Z"
claimed-at: "2026-12-21T12:49:09Z"
claimed-by: task-loop:ANT-89
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T12:54:02Z"
closed-at: "2026-12-21T13:05:08Z"
---

## Description
From the ANT-80 conformance review (.anthill/supervisor/scratchpad/2026-12-21-ant80-conformance.md, finding 5). The ANT-81 live smoke (anthill-harness/test/live/smoke.live.test.ts, haiku, cap 60k) passes and covers head turn, two steps, delegate, cache read after rewind and step isolation; the init integrity check (exact tool set) passing shows the harness MCP tools are loaded, not deferred. Not covered live: (1) a soft-threshold steer sent while a turn runs lands inside that turn rather than being dropped when the input queue closes at the first result (claude-provider.ts, §9.3); (2) getContextUsage called at system/init (claude-provider.ts:107) works before the first request. Add a live test that drives a frame past softRatio with a long tool-using turn and asserts the steer event and the agent's reaction, and asserts the init context probe value.

(3) Added 2026-12-21 after ANT-92 and ANT-94: test/live/smoke.live.test.ts still describes and asserts the old flow (a step head turn, push_step, the delegate tool). Step frames no longer have a head turn (DECISIONS D5) and push_step/delegate were merged into `handoff` with context inherit|fresh (D7). Update its goal text and assertions to the handoff tool and the no-head-turn steps.

## Acceptance
- `test/live/smoke.live.test.ts` describes and asserts the current flow: the root's head turn, steps with no head turn (DECISIONS D5), the `handoff` tool with context inherit (a tasked step) and fresh (an untasked subagent) (D7), cache read after rewind, step isolation; no reference to `push_step` or `delegate` remains.
- A live test (in `test/live/`, run only by the live script, haiku, small cap) drives a frame past a low steer threshold during a long tool-using turn and asserts that a steer event is logged and lands inside that turn (the agent's following messages in the same turn react to it), and that the context probe at system/init returns a positive token count before the first request.
- The live tests are excluded from `npm test` as today, and `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`.
- [controller] The live suite (`npm run test:live` or the existing live script) passes once on the subscription login.

## Triage

## Plan

## Evidence
**2026-12-21T12:54:02Z** — task-loop:ANT-89
.anthill/backlog/work/ANT-89/evidence.md: tests pass, acceptance 1 passed, 3 pending (controller: 3), untagged pending lines: 1, 2
# Evidence — ANT-89

Path: tested

## Build gate (implementer, api.md)

`cd anthill-harness && npm run typecheck` — exit 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```
## Compile gate (test-writer, tests.md)

`cd anthill-harness && npm run typecheck` — exit 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```
## Tests (test-writer, tests.md)

## Cases
1. smoke: the root runs a head turn -> Acceptance 1 (root's head turn).
2. smoke: no step frame has a head_turn event; at least 2 steps -> Acceptance 1 (steps with no head turn, D5).
3. smoke: tasked handoff with context inherit (push events >= 2, `handoff` harness_tool used) -> Acceptance 1 (D7).
4. smoke: untasked fresh handoff (a frame that is not root/background/step, no task) -> Acceptance 1 (D7).
5. smoke: first parent usage after the first pop has cacheRead > 0 -> Acceptance 1 (cache read after rewind).
6. smoke: step B's summary and b.txt lack the secret word -> Acceptance 1 (step isolation).
7. smoke: no `push_step` or `delegate` text remains in the file -> Acceptance 1.
8. steer: a `push_threshold` (or `budget_soft`) event is logged, at or above its threshold -> Acceptance 2.
9. steer: the same frame has a later `usage` and a later tool_call/harness_tool/push event before its cycle_end (the steer lands inside the turn) -> Acceptance 2.
10. steer: `provider.claude.initProbe(rootFrame).totalTokens > 0` -> Acceptance 2 (init probe, api.md).

## Files
- anthill-harness/test/live/smoke.live.test.ts (modified)
- anthill-harness/test/live/steer.live.test.ts (new)

## Recipe
Live tests, not run by the test runner (Acceptance 4 is the controller's): `HARNESS_LIVE=1 npm run test:live` in anthill-harness/. Unit recipe (bindings `unit`, anthill-harness): `npm test`, no arguments; live files are skipped there.

## Test results (test-runner)

Result: pass

## Runs

- unit (anthill-harness): `npm test` — exit 0 — passed 756, failed 0, skipped 2 (tests 758).

## Acceptance checks (test-runner, test-report.md)


1. [pending] `test/live/smoke.live.test.ts` describes and asserts the current flow ... no reference to `push_step` or `delegate` remains.
   - owner: controller
   - reason: the assertions execute only in the live run (`npm run test:live`, excluded from the unit recipe). Static check run: `grep -n "push_step\|delegate" test/live/*.ts` exit 1 (no match); `handoff`, `inherit`, `fresh`, `cacheRead` present in smoke.live.test.ts. Cases 1-7 name this line.
2. [pending] A live test in `test/live/` drives a frame past a low steer threshold ... context probe at system/init returns a positive token count.
   - owner: controller
   - reason: live-only (haiku, subscription login, quota); excluded from the unit recipe. Cases 8-10 name this line. steer.live.test.ts exists in test/live/.
3. [passed] The live tests are excluded from `npm test` as today, and `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`.
   - command: `npm run typecheck` (exit 0); `npm test` (exit 0, see Runs)
   - exitCode: 0
   - cases: none
   - tail: `> tsc --noEmit` (no output, exit 0); npm test: `ℹ pass 756`, `ℹ fail 0`, `ℹ skipped 2`
4. [pending] [controller] The live suite (`npm run test:live` or the existing live script) passes once on the subscription login.
   - owner: controller
   - reason: tagged [controller]; not run by test-runner.

## Commits (from api.md and tests.md)

api.md:
1c8a375

tests.md:
73a9df1

## Log
- 2026-12-21T00:40:15Z new by worker:01dcc8f6
- 2026-12-21T00:40:16Z reporter: worker → supervisor
- 2026-12-21T12:49:09Z plan research=none spec=brief test=unit acceptance by worker:01dcc8f6
- 2026-12-21T12:49:09Z claim (from new) by task-loop:ANT-89 (session 01dcc8f6…)
- 2026-12-21T12:49:18Z stage explore by task-loop:ANT-89
- 2026-12-21T12:49:51Z stage spec by task-loop:ANT-89
- 2026-12-21T12:50:06Z stage implement by task-loop:ANT-89
- 2026-12-21T12:50:40Z stage write-tests by task-loop:ANT-89
- 2026-12-21T12:52:28Z stage run-tests by task-loop:ANT-89
- 2026-12-21T12:54:02Z stage deliver by task-loop:ANT-89
- 2026-12-21T12:54:02Z deliver by task-loop:ANT-89
- 2026-12-21T13:05:08Z close --done by worker:01dcc8f6: Live suite passes (smoke on handoff flow, mid-turn steer, init probe); background frame refused work handoffs

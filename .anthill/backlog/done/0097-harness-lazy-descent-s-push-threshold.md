---
title: 'Harness: lazy descent''s push threshold is advisory; the root ran to 80% of the cap before handing off'
value: The root's large context dominated the Spark run's cost ($5.20 of $5.75); enforcing the threshold should cut cost on large goals.
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: brief
test: [unit]
created-at: "2026-12-21T11:48:07Z"
claimed-at: "2026-12-21T11:58:21Z"
claimed-by: task-loop:ANT-97
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T12:04:38Z"
closed-at: "2026-12-21T12:06:00Z"
---

## Description
Observed on ladder rung 5 (Spark GUI mission, run 20261221-111533-goal-md, logs E:/Dev/harness-runs/rung5/logs/): with descent.mode lazy and descent.pushAtFraction 0.45 (135k of the 300k cap), the root frame (opus) kept working itself up to 241k tokens of live context. Its only handoff (one medium step, T-0004, $0.10) came right after the watchdog context alert at 240k (watchdog event at 11:39:43, push at 11:39:44). The root's own requests cost $5.20 of the run's $5.75, mostly cache reads of the growing context (6.1M cache-read tokens over 53 requests).

The threshold exists only as prompt text ("Hand off only when the remaining work would take your context past about 45% of the cap") plus the context line in each cycle message; nothing in the harness acts when a frame crosses it.

Expected: once a frame's context passes pushAtFraction, the harness steers it (mid-turn steer or the next cycle message) to record state and hand off the remaining separable work, or to end the cycle so the frame rewinds to its anchor; measured by rerunning a rung-5-sized goal and comparing the root's share of cost and its peak context. DECISIONS.md D4 records the observation.

## Acceptance
- Under `descent.mode` lazy, when a frame's live context first crosses `descent.pushAtFraction` of the cap within a cycle, the harness steers it once in that cycle: mid-turn through the existing steer path (as the soft budget threshold does) when the provider supports steering, otherwise appended to the next harness-tool result (as the soft wrap-up footer does). The text states the context use and tells the frame to record its state (tasks, notes, plan) and then hand off the remaining separable work (handoff with context inherit and a task, on the cheapest fitting tier) or end the cycle; the frame may continue only for work that must stay with it.
- The steer is logged as a `push_threshold` event (frame, contextTokens, threshold) and counted in `harness metrics` (per frame and in `--json` / metrics.json).
- No steer under `descent.mode` eager, or when pushAtFraction × cap is at or above the soft budget threshold (the soft wrap-up then covers it); a new config switch `descent.steer` (default true) turns it off.
- HARNESS_SPEC.md and DECISIONS.md D4 describe the steer and the switch.
- Tests with the fake provider cover: steer fires once at the crossing (steer path and footer path), not in eager mode, not with `descent.steer` false, and the event and metrics count.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`.

## Triage

## Plan

## Evidence
**2026-12-21T12:04:38Z** — task-loop:ANT-97
.anthill/backlog/work/ANT-97/evidence.md: tests pass, acceptance 6 passed
# Evidence — ANT-97

Path: tested

## Build gate (implementer, api.md)
`npm run typecheck` in anthill-harness/: exit 2, errors only in existing tests that build `FrameRunnerDeps` without `descent` or `descent` configs without `steer` (test/frame-runner.test.ts, test/render.test.ts, test/stack-engine.test.ts).
## Compile gate (test-writer, tests.md)
`npm run typecheck` in anthill-harness/: exit 0 (no output after tsc --noEmit).
## Tests (test-writer, tests.md)

### Cases
1. frame-runner: steer path, fires once at the crossing, push_threshold {frame, contextTokens, threshold} -> acceptance 1, 2, 5
2. frame-runner: pushSteer text states context use, handoff, inherit -> acceptance 1
3. frame-runner: footer path (provider without steer), footer on next harness-tool result, once -> acceptance 1, 5
4. frame-runner: eager mode, no steer/event -> acceptance 3
5. frame-runner: descent.steer false, no steer/event -> acceptance 3
6. frame-runner: pushAt >= soft, soft wrap-up only -> acceptance 3
7. frame-runner: same usage crossing soft, wrap-up only -> spec edge case
8. frame-runner: below threshold, nothing fires -> acceptance 1
9. frame-runner: once per run, fires again next run (cycle) -> acceptance 1
10. metrics: push_threshold counted per frame own, rolled into total, zero when absent -> acceptance 2
11. metrics: text report "push steers N", summaryLine pushSteers, JSON round trip -> acceptance 2
12. config: descent.steer default true, flag merge, non-boolean rejected -> acceptance 3
13. config: withDefaults gives old snapshot steer true -> spec config
14. config: existing descent default/merge/withDefaults assertions include steer: true (expected value follows the new schema)

### Files
- anthill-harness/test/frame-runner.test.ts (new cases; deps get `descent`)
- anthill-harness/test/metrics.test.ts (new cases)
- anthill-harness/test/config.test.ts (new cases; descent expectations include steer)
- Compile repair only: anthill-harness/test/render.test.ts, anthill-harness/test/stack-engine.test.ts (`steer: true` added to descent configs)

### Recipe
unit: bindings `anthill-harness/` recipe `npm test`, no arguments.

## Test results (test-runner, test-report.md)

Result: pass


- recipe unit: `npm test` in anthill-harness/ (no arguments), exit 0, passed 750, failed 0, skipped 1

## Acceptance checks (test-runner, test-report.md)

1. passed. Command: `npm test` (unit recipe run). Exit code 0. Cases 1, 2, 3, 8, 9. Tail: `ℹ pass 750`, `ℹ fail 0`. Push-threshold steer-path, footer-path and cycle cases all passed in the run.
2. passed. Command: `npm test` (unit recipe run). Exit code 0. Cases 1, 10, 11. Tail: `ℹ pass 750`, `ℹ fail 0`. Event and metrics cases (per frame, total, text report, summaryLine, JSON) passed.
3. passed. Command: `npm test` (unit recipe run). Exit code 0. Cases 4, 5, 6, 12. Tail: `ℹ pass 750`, `ℹ fail 0`. Eager, descent.steer false, pushAt >= soft and config default cases passed.
4. passed. Command: `grep -n -i "steer" anthill-harness/HARNESS_SPEC.md anthill-harness/DECISIONS.md`. Exit code 0. Tail: DECISIONS.md line 61 `## D4. When to descend (push a step)` through line 97 describe the steer and `descent.steer`; HARNESS_SPEC.md §8 (lines 1563-1571) and the config table (lines 1954, 1978-1981) describe the steer and the switch.
5. passed. Command: `npm test` (unit recipe run). Exit code 0. Cases 1, 3. Tail: `ℹ pass 750`, `ℹ fail 0`. Steer path fires once at the crossing; footer path fires once on the next harness-tool result; eager and descent.steer false cases passed.
6. passed. Command: `npm run typecheck` then `npm test` in anthill-harness/. Exit code 0 for both. Tail of typecheck: `tsc --noEmit` with no errors; tail of test: `ℹ pass 750`, `ℹ fail 0`.

## Commits (from api.md and tests.md)

From api.md:
3e6aaa4

From tests.md:
See git log, `ANT-97: tests` commit on task-loop-ANT-97.

## Log
- 2026-12-21T11:48:07Z new by worker:01dcc8f6
- 2026-12-21T11:48:08Z reporter: worker → supervisor
- 2026-12-21T11:58:21Z plan research=none spec=brief test=unit acceptance by worker:01dcc8f6
- 2026-12-21T11:58:21Z claim (from new) by task-loop:ANT-97 (session 01dcc8f6…)
- 2026-12-21T11:58:37Z stage explore by task-loop:ANT-97
- 2026-12-21T11:59:08Z stage spec by task-loop:ANT-97
- 2026-12-21T11:59:27Z stage implement by task-loop:ANT-97
- 2026-12-21T12:01:13Z stage write-tests by task-loop:ANT-97
- 2026-12-21T12:02:45Z stage run-tests by task-loop:ANT-97
- 2026-12-21T12:04:38Z stage deliver by task-loop:ANT-97
- 2026-12-21T12:04:38Z deliver by task-loop:ANT-97
- 2026-12-21T12:06:00Z close --done by worker:01dcc8f6: Delivered: push-threshold steer under lazy descent, push_threshold event and metrics, descent.steer switch; controller fix: fresh subagents not steered; 750 tests pass

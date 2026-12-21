---
title: 'Harness: telemetry and metrics to a log directory'
value: Cost and context of every step can be analysed after and during a run, to judge whether the stack keeps context small at reasonable token cost
status: done
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: full
test: [unit]
hint: cli
created-at: "2026-12-21T00:15:24Z"
claimed-at: "2026-12-21T07:42:50Z"
claimed-by: task-loop:ANT-86
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T08:01:26Z"
closed-at: "2026-12-21T08:05:52Z"
---

## Description
Needed by anthill-harness/scenarios/spark-gui.md. (1) A --log-dir option (config key too) so the run dir / event log / metrics can live off the workdir, e.g. /mnt/e/Dev/harness-runs/<run-id>/ — never C:. (2) Per frame and per cycle record: input, cache-read, cache-write and output tokens, live-context peak, wall time, turns, tool calls by name, delegate calls with tier, tokens and time; cost rolled up from each checkpoint (frame) to its descendants. (3) A 'harness metrics <run>' command printing the frame tree with these numbers and totals, plus a JSON form for analysis. The event log (§7.7) is the source; add event fields where missing. (4) Defect to fix here: the `usage` event's `output` undercounts. It records the output tokens of the first streamed assistant message, not the final count: the 2026-12-21 demo run logged 557 output tokens in total where the SDK session transcripts show 45 596 (dedupe assistant messages by message id and take the largest `output_tokens`; script E:/Dev/harness-runs/cost2.mjs). Record the final per-request usage (and the SDK result message's `total_cost_usd` and per-model usage when the adapter has them). (5) Cost in USD per tier from a configurable price table (per-MTok input, output, cache read, cache write), shown by `harness metrics` and in report.md.

## Acceptance
- `--log-dir <dir>` (and config key `logDir`) puts the run directory under that directory instead of `<workdir>/.harness/runs`; status, resume, metrics and report find runs there.
- The `usage` event records each request's final input, cache-read, cache-write and output tokens; a test feeds the Claude adapter a streamed message whose usage grows across partial messages and checks the final output count is recorded.
- `harness metrics <run>` prints the frame tree (frame, kind, tier, task, wall time, requests, tool calls by name, delegates with tier, tokens by kind, peak context, USD) with each frame's totals rolled up from its descendants, and run totals by tier; `--json` prints the same data as JSON.
- Prices per tier come from config (per-MTok input, output, cache read, cache write) with defaults for haiku, sonnet and opus; report.md shows cost by tier.
- Every finished run writes `metrics.json` (totals by tier and by frame, tokens by kind, USD, wall time, peak context, outcome) into its run directory and appends one summary line to `runs.jsonl` in the runs/log directory, for comparing runs.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`, with tests for the rollup, the JSON form, the log-dir placement and the price table.
- [controller] `harness metrics` on the 2026-12-21 demo run (E:\Dev\harness-runs\tmp\harness-demo-4xGOzO) prints the frame tree, or, if old runs lack the new fields, a fresh `npm run demo` run with `--log-dir` under E:\Dev\harness-runs shows output tokens within 10% of the SDK transcripts.

## Triage

## Plan

## Evidence
**2026-12-21T08:01:26Z** — task-loop:ANT-86
.anthill/backlog/work/ANT-86/evidence.md: tests pass, acceptance 5 passed, 1 pending (controller: 1)
# Evidence — ANT-86

Path: tested

## Build gate
`npm run typecheck` (in anthill-harness/), exit 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Compile gate
`npm run typecheck` in anthill-harness/ -> exit 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Tests (test-writer, tests.md)

## Cases
Claude adapter (`test/claude-pure.test.ts`):
1. Existing "maps text, tool_call ... and usage" updated: usage appears with the following user message -> D1 deferred emission.
2. "emits usage once per request id, when the request ends": no usage at assistant messages, one at the user message, none for a late same-id message or drain -> acceptance 2 (once per request).
3. Partial growth: `req_1` output 3 then 40, one usage `outputTokens: 40` -> acceptance 2 (growing usage).
4. Stream events: message_start/assistant/message_delta/message_stop -> one usage at message_stop, output 458, context 565 -> acceptance 2.
5. New id flushes previous; `result` returns pending usage; `drain()` empties.
6. Subagent stream events (parent_tool_use_id set) produce nothing.
7. Result report maps usage, total_cost_usd, modelUsage; absent fields omitted -> provider_report acceptance.
8. `buildQueryOptions(...).includePartialMessages === true`.

Frame runner (`test/frame-runner.test.ts`):
9. done with report -> exactly one `provider_report` event with totals, costUsd, `resumed: false`.
10. done without report -> none.

Config (`test/config.test.ts`) -> prices/logDir acceptance:
11. defaults: `logDir` null, default prices haiku/sonnet/opus.
12. price field override keeps the rest; a new model key accepted.
13. negative price and unknown price field are ConfigError; empty logDir rejected.
14. `runsDirFor`: default, runsDir, relative and absolute logDir, logDir wins.
15. `withDefaults` parses a snapshot lacking logDir/prices; invalid throws ConfigError.

Metrics (`test/metrics.test.ts`, new) -> metrics acceptance, rollup/JSON/price-table tests:
16. `priceFor` exact / longest contained / case-insensitive / undefined; `usdOf` per kind and no price.
17. frame tree nesting and ordering.
18. own totals (requests, tokens, peak, tool calls, delegates, frames, USD).
19. total rollup (sums, max peak, merged maps, frame count, USD).
20. byTier and run total.
21. segments head / cycle 1 / cycle 2 with tool calls, reason, wall.
22. wall time from createdAt/endedAt; running frame from last subtree event; run wall.
23. default price table in `prices`; `claude-haiku-x` priced as haiku; unpriced model USD 0 and listed; old snapshot without new keys.
24. `formatMetrics` header, prices line, indentation, tools/delegates lines, by tier, total, unpriced line.
25. JSON round trip equals the report.

CLI (`test/cli.test.ts`) -> log-dir and metrics acceptance:
26. `--log-dir` accepted by run/status/resume/metrics; usage names metrics and --log-dir.
27. `run --log-dir <abs>`: run under it, default dir holds no run; status needs `--log-dir`.
28. relative `--log-dir` resolved against cwd.
29. config key `logDir` via `--config`.
30. `resume --log-dir` finds an escalated run and accepts `--answer`.
31. `metrics` text (tree, `by tier:`, `total:`), by run id.
32. `metrics --json` parses with frames, byTier, total.
33. `metrics --log-dir` finds the run; unknown run exits 2.
34. A finished run writes `metrics.json` and appends one `runs.jsonl` line.
35. Fixture `runDirs()` counts directories only (runs.jsonl sits next to run dirs) -> fixes the known-failing "run drives a goal to done" test.

Report (`test/status.test.ts`):
36. report.md has the `usd` column, a `total` row and the Prices line.

## Files
- anthill-harness/test/claude-pure.test.ts (modified)
- anthill-harness/test/frame-runner.test.ts (modified)
- anthill-harness/test/config.test.ts (modified)
- anthill-harness/test/cli.test.ts (modified)
- anthill-harness/test/status.test.ts (modified)
- anthill-harness/test/metrics.test.ts (new)

## Recipe
Mode `unit`: bindings recipe `anthill-harness/` -> `npm test` in `anthill-harness/` (runs in full, no arguments).


## Test results (test-runner)

Result: pass

## Runs
- recipe `unit` (anthill-harness/): `npm test` in `E:/Dev/frameworks/anthill/anthill-harness`. Exit 0. Passed 447, failed 0, skipped 1 (`live smoke: head turn, two steps, delegate, rewind cache, EXP-3 replay`, skipped because HARNESS_LIVE is unset; the item's acceptance does not name live tests). Total 448, duration 19064 ms.
- typecheck (acceptance line 5): `npm run typecheck` in `E:/Dev/frameworks/anthill/anthill-harness`. Exit 0.

## Acceptance checks (test-runner, test-report.md)

1. passed — `--log-dir <dir>` (and config key `logDir`) puts the run directory under that directory instead of `<workdir>/.harness/runs`; status, resume, metrics and report find runs there.
   command: `npm test`; exit code 0; cases: 14, 26, 27, 28, 29, 30, 33.
   tail: tests `run --log-dir <abs> places the run under it; the default runs directory holds no run`, `--log-dir is resolved against the CLI cwd`, `config key logDir (via --config) places and finds runs`, `resume --log-dir finds an escalated run and accepts --answer`, `metrics --log-dir finds a run placed by run --log-dir; unknown run exits 2`, `runsDirFor: default, relative and absolute logDir; logDir wins over runsDir` all passed.
2. passed — The `usage` event records each request's final input, cache-read, cache-write and output tokens; a test feeds the Claude adapter a streamed message whose usage grows across partial messages and checks the final output count is recorded.
   command: `npm test`; exit code 0; cases: 1, 2, 3, 4.
   tail: tests `EventMapper emits usage once per request id, when the request ends`, `EventMapper records the final output count when usage grows across partial messages`, `EventMapper takes the final count from stream events and emits at message_stop` all passed.
3. passed — `harness metrics <run>` prints the frame tree (frame, kind, tier, task, wall time, requests, tool calls by name, delegates with tier, tokens by kind, peak context, USD) with each frame's totals rolled up from its descendants, and run totals by tier; `--json` prints the same data as JSON.
   command: `npm test`; exit code 0; cases: 16, 17, 18, 19, 20, 21, 22, 23, 24, 31, 32.
   tail: tests `frame tree: top-level frames by id, children nested by parent`, `total rolls up descendants: sums, max peak, merged maps, frame count`, `byTier sums own totals by frame tier; total is the sum over tiers`, `formatMetrics: header, indented tree, tools/delegates lines, by tier and total`, `metrics --json parses with frames, byTier and total` all passed.
4. passed — Prices per tier come from config (per-MTok input, output, cache read, cache write) with defaults for haiku, sonnet and opus; report.md shows cost by tier.
   command: `npm test`; exit code 0; cases: 11, 12, 13, 16, 20, 23, 36.
   tail: tests `logDir defaults to null and the default price table covers haiku, sonnet, opus`, `prices: overriding one field keeps the rest of the row; a new model key is accepted`, `renderReport: cost by tier has a usd column, a total row and the prices line` all passed.
5. passed — `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`, with tests for the rollup, the JSON form, the log-dir placement and the price table.
   command: `npm run typecheck` (exit 0); `npm test` (exit 0); cases: 17, 18, 19, 20, 23, 26, 27, 28, 29, 30, 32.
   tail: typecheck `tsc --noEmit` clean; npm test `ℹ fail 0`, `ℹ skipped 1`.
6. pending — `harness metrics` on the 2026-12-21 demo run (E:\Dev\harness-runs\tmp\harness-demo-4xGOzO) prints the frame tree, or, if old runs lack the new fields, a fresh `npm run demo` run with `--log-dir` under E:\Dev\harness-runs shows output tokens within 10% of the SDK transcripts.
   owner: controller; reason: tag `[controller]`; requires the controller to run `harness metrics` on the external demo run directory, which is outside this run's repo.


## Commits (from api.md and tests.md)

api.md:
a807876

tests.md:
d311fd8
e2b3a71 (fix round 1: priceFor case probe, tools ordering)

## Log
- 2026-12-21T00:15:24Z new by worker:01dcc8f6
- 2026-12-21T07:42:38Z plan research=none spec=full test=unit acceptance by worker:01dcc8f6
- 2026-12-21T07:42:38Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-21T07:42:49Z plan spec=full by worker:01dcc8f6
- 2026-12-21T07:42:49Z attach context anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-21T07:42:50Z claim (from new) by task-loop:ANT-86 (session 01dcc8f6…)
- 2026-12-21T07:43:05Z stage spec by task-loop:ANT-86
- 2026-12-21T07:49:08Z stage implement by task-loop:ANT-86
- 2026-12-21T07:54:18Z stage write-tests by task-loop:ANT-86
- 2026-12-21T07:57:23Z stage run-tests by task-loop:ANT-86
- 2026-12-21T07:59:16Z stage write-tests by task-loop:ANT-86
- 2026-12-21T07:59:56Z stage run-tests by task-loop:ANT-86
- 2026-12-21T08:01:26Z stage deliver by task-loop:ANT-86
- 2026-12-21T08:01:26Z deliver by task-loop:ANT-86
- 2026-12-21T08:05:52Z close --done by worker:01dcc8f6: Delivered; controller check: metrics prints the frame tree on the 2026-12-21 demo run; a live run under E:\Dev\harness-runs\logs matched SDK transcripts exactly for output tokens and USD after fixing mid-stream tool-result flush

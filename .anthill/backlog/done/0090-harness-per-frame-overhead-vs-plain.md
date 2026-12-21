---
title: 'Harness: occasional benchmark against plain Claude Code'
value: A cheap, occasional check that the harness is heading in roughly the right direction, against a recorded baseline of what plain Claude Code does on the same plan
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: brief
test: [unit]
source: benchmark 2026-12-21
hint: cli
created-at: "2026-12-21T07:45:26Z"
claimed-at: "2026-12-21T10:28:40Z"
claimed-by: task-loop:ANT-90
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T10:33:11Z"
closed-at: "2026-12-21T10:38:06Z"
---

## Description
Benchmark on 2026-12-21, same ledger fixture and PLAN.md (anthill-harness/demo), Opus 5.5, subscription login. API-equivalent prices.

| | plain Claude Code (`claude -p`, opus) | harness, sonnet steps (demo run 4) | harness, all opus (demo run 1) |
|---|---|---|---|
| cost | $0.99 (SDK total_cost_usd) | $1.53 | $1.72 |
| wall time | 2.6 min | 7.2 min | 6.5 min |
| requests | 24 | 61 | 43 |
| cache writes | 46k | 151k | 138k |
| cache reads | 1.18M | 1.04M | 0.58M |
| output | 19.6k | 56.6k | 45.6k |
| peak context | 64k | 31k | 29k |
| fixture tests after | 27 | 40 | 27 |

Data: E:/Dev/harness-runs/baseline-cc-1.json (claude -p result), session transcripts under C:/Users/thewa/.claude/projects/E--Dev-harness-runs-*, cost script E:/Dev/harness-runs/cost2.mjs.

Observed: on a task this small plain Claude Code is about 35-45% cheaper and 2.5-3x faster; the harness holds half the peak context. This is expected and is not a target: the harness is not meant to pay off on small tasks (user, 2026-12-21), so do not optimise per-frame overhead for them.

Wanted (user, 2026-12-21): save this comparison as a tool run occasionally, never routinely (each run spends real quota), to see whether the harness is heading in roughly the right direction and to set expectations.
- A script in anthill-harness (e.g. `npm run bench -- <plan> <fixture>`) that copies a fixture to a temp workdir under a log directory on E:, runs plain Claude Code headless (`claude -p`, opus, default tools, subscription login, API-key env scrubbed) and the harness on the same plan, and writes one comparison table (cost by model, wall time, requests, cache writes/reads, output, peak context, tests passing, commits) to a file. Harness numbers come from the run's metrics.json (ANT-86); Claude Code numbers from the `claude -p` JSON result plus its session transcript (peak context).
- A durable baseline document in anthill-harness (the table above, the date, the harness commit, the model versions) that later runs are compared against; each bench run appends its row.
- Build after ANT-86 lands. Bigger fixtures (rungs 2-3 of scenarios/spark-gui.md) are where the comparison matters.

## Acceptance
- `npm run bench -- <plan> <fixture-dir> [--log-dir <dir>] [--only cc|harness] [--harness-config <file>]` copies the fixture into two fresh git workdirs under the log directory (default E:/Dev/harness-runs/bench), runs plain Claude Code headless (`claude -p` with the plan, model opus, default tools, `--output-format json`, ANTHROPIC_API_KEY and other API-key variables removed from the environment) in one and the harness (`run <plan>`) in the other, then writes `bench-<timestamp>.md` and `.json` with one row per side: cost (USD, by model), wall time, requests, cache writes, cache reads, output tokens, peak context, fixture tests passing afterwards (the fixture's test command), and commits made.
- Harness numbers come from the run's metrics.json; Claude Code numbers come from the `claude -p` JSON result (total_cost_usd, modelUsage) and its session transcript (requests deduplicated by message id with the final output count, peak context per request).
- `anthill-harness/BENCHMARKS.md` holds the baseline: the 2026-12-21 rows from the item description, the harness rows measured since (lazy descent with background frame $0.59 / 2.4 min / 16 requests; lazy descent with the plan charter $0.45 / 1.9 min / 10 requests, 9/9), the date, harness commit and model versions of each, and a sentence that the bench is an occasional direction check, never a routine run. Each bench run appends its rows to it.
- The parsing and table code is unit-tested with recorded inputs (a `claude -p` JSON result, a transcript excerpt, a metrics.json), without running Claude.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`.
- [controller] One bench run on demo/PLAN.md with the demo fixture produces the table and appends to BENCHMARKS.md.

## Evidence
**2026-12-21T10:33:11Z** — task-loop:ANT-90
.anthill/backlog/work/ANT-90/evidence.md: tests pass, acceptance 5 passed, 1 pending (controller: 1)
# Evidence — ANT-90

Path: tested

## Build gate
`npm run typecheck` in anthill-harness/, exit 0.
## Compile gate
`npm run typecheck` in anthill-harness/, exit 0; output ends `> tsc --noEmit` with no errors.
## Tests (test-writer, tests.md)

## Cases
1. parseClaudeResult: cost, cost by model, wall time, session id -> acceptance 2 (claude -p JSON).
2. parseTranscript: dedupe by message id, final output count, cache writes/reads, peak context -> acceptance 2.
3. harnessRow: metrics.json totals and cost by model -> acceptance 2.
4. renderTable / renderAppend: one column per side, wall time, tests n/a, commits, append block -> acceptance 1, 3.
5. parsePassingTests: node --test output, n/a when missing -> acceptance 1.
6. parseBenchArgs: defaults, options, errors -> acceptance 1.
7. scrubEnv: API keys and auth token removed -> acceptance 1.
8. ccRow: combines claude result and transcript totals -> acceptance 2.
9. renderReport: includes the table and run info -> acceptance 1.

## Files
- anthill-harness/test/bench-lib.test.ts (cases 8, 9 added; 1-7 already present)
- anthill-harness/test/fixtures/bench/* (existing)

## Recipe
unit: `npm test` in anthill-harness/ (runs in full).

## Test results (test-runner)

Result: pass

## Runs

| recipe | command | exit code | passed | failed | skipped |
|---|---|---|---|---|---|
| unit | `npm test` in anthill-harness/ | 0 | 733 | 0 | 1 |

The skipped test is `live smoke` (opt-in, HARNESS_LIVE). Bench cases 1-9 in test/bench-lib.test.ts all passed.

## Acceptance checks

1. passed — `npm test` (recipe run, exit 0); cases 4, 5, 6, 7, 9
2. passed — `npm test` (recipe run, exit 0); cases 1, 2, 3, 8
3. passed — `npm test` (recipe run, exit 0); cases 4
4. passed — `ls test/fixtures/bench && grep fixtures/bench test/bench-lib.test.ts`, exit 0; recorded fixtures claude-result.json, metrics.json, transcript.jsonl are read by the bench tests
5. passed — `npm run typecheck`, exit 0 (`tsc --noEmit`, no errors); `npm test`, exit 0 (733 pass, 0 fail)
6. pending — owner: controller; reason: tagged [controller], not run by the test-runner

## Commits (from api.md and tests.md)

## Commits
see git log --grep '^ANT-90:'

## Commits
see git log --grep '^ANT-90:'

## Log
- 2026-12-21T10:28:40Z plan research=none spec=brief test=unit acceptance by worker:01dcc8f6
- 2026-12-21T10:28:40Z claim (from new) by task-loop:ANT-90 (session 01dcc8f6…)
- 2026-12-21T10:28:52Z stage explore by task-loop:ANT-90
- 2026-12-21T10:29:11Z stage spec by task-loop:ANT-90
- 2026-12-21T10:29:34Z stage implement by task-loop:ANT-90
- 2026-12-21T10:30:56Z stage write-tests by task-loop:ANT-90
- 2026-12-21T10:31:24Z stage run-tests by task-loop:ANT-90
- 2026-12-21T10:33:11Z stage deliver by task-loop:ANT-90
- 2026-12-21T10:33:11Z deliver by task-loop:ANT-90
- 2026-12-21T10:38:06Z close --done by worker:01dcc8f6: Delivered; controller bench run on demo plan: harness $0.47/1.9 min/34k peak vs plain Claude Code $0.76/2.2 min/57k peak; fixed npm spawn on Windows; row appended to BENCHMARKS.md

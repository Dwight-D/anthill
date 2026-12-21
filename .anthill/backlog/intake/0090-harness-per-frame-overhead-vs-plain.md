---
title: 'Harness: occasional benchmark against plain Claude Code'
value: A cheap, occasional check that the harness is heading in roughly the right direction, against a recorded baseline of what plain Claude Code does on the same plan
status: new
dispatch: proposed
priority: normal
reporter: supervisor
source: benchmark 2026-12-21
hint: cli
created-at: "2026-12-21T07:45:26Z"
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

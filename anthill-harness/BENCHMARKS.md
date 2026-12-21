# Benchmarks

Baseline for the occasional comparison of plain Claude Code (`claude -p`, opus) with the harness on the same plan and fixture (`demo/PLAN.md`, the ledger fixture). The bench (`npm run bench -- <plan> <fixture-dir> [--log-dir <dir>] [--only cc|harness] [--harness-config <file>]`) is an occasional direction check, never a routine run: each run spends subscription quota. Each run appends its rows below. On small tasks the harness is not expected to be cheaper or faster; it holds a lower peak context.

## Baseline 2026-12-21

Opus 5.5 for plain Claude Code and all-opus; sonnet steps for the harness run 4; subscription login, API-equivalent prices. Harness commit: before ANT-86 metrics (demo runs 1 and 4).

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

## Harness rows measured since (2026-12-21)

Same plan and fixture; harness commit: see `git log` on 2026-12-21 (the lazy-descent commits); models: opus for the root, sonnet steps.

| harness variant | cost | wall time | requests | fixture tests after |
|---|---|---|---|---|
| lazy descent with background frame | $0.59 | 2.4 min | 16 | n/a |
| lazy descent with the plan charter | $0.45 | 1.9 min | 10 | 9/9 |

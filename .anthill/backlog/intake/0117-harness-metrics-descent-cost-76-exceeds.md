---
title: 'Harness metrics: descent cost (.76) exceeds the run total (.74) on a deep run'
value: Cost figures of a run can be trusted when judging whether the harness pays
status: new
dispatch: proposed
priority: normal
reporter: supervisor
hint: bugs
created-at: "2026-12-23T18:26:33Z"
---

## Description
Observed in `~/code/harness-runs/team1/metrics.txt` (2026-12-23, harness d34e503), lines 36-37:
`total: req 195 ... $4.74` and `descents: from line 0 $0.00 (0 read-only), from context 9 $7.76 (1 read-only); restatements 7`. The cost reported for descents is larger than the run's total. The run was four levels deep (F-0001 > F-0003 > F-0004 > F-0005), so a nested child's cost is probably counted once for each ancestor descent; that cause is a guess, not checked.

Expected: the per-kind descent costs add up to no more than the total, or the line says the figures include nested descents.

Where: `anthill-harness/src/core/engine/metrics.ts` (the `descents:` line of `formatMetrics`). To trigger: `npm run harness -- metrics --workdir ~/code/spark-team1 --log-dir ~/code/harness-runs/team1/logs` from `anthill-harness/`.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-23T18:26:33Z new by worker:46e4689d
- 2026-12-23T18:26:33Z reporter: worker → supervisor

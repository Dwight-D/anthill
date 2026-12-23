---
title: 'Harness metrics: readings count is 0 for a frame that stated readings in its first state'
value: The behaviour line can be trusted when judging whether frames weigh readings
status: new
dispatch: proposed
priority: normal
reporter: worker
hint: bugs
created-at: "2026-12-23T23:13:30Z"
---

## Description
Observed in `~/code/harness-runs/bh-polish2/metrics.txt` (2026-12-24, harness 645cbad), the `behaviour:` line: `readings stated in 0 frames`. The run's `logs/20261223-211114-goal-md/line.md` shows the root's first state (line 3, "F-0001 states (v1)") with a `Readings:` section of four readings; later states of the root carry none. The run was resumed twice (after a terminal restart and after an escalation).

Expected: a frame that stated readings in any of its states is counted, so the line reads 1 frame here. The count probably looks only at each frame's latest state; that cause is a guess, not checked.

Where: `anthill-harness/src/core/engine/metrics.ts` (the readings count added in ANT-118). To trigger: `npm run harness -- metrics --workdir ~/gamedev/battlehounds --log-dir ~/code/harness-runs/bh-polish2/logs` from `anthill-harness/`.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-23T23:13:30Z new by worker:46e4689d

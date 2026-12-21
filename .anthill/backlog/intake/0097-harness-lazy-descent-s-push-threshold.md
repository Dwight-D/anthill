---
title: 'Harness: lazy descent''s push threshold is advisory; the root ran to 80% of the cap before handing off'
value: The root's large context dominated the Spark run's cost ($5.20 of $5.75); enforcing the threshold should cut cost on large goals.
status: new
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-21T11:48:07Z"
---

## Description
Observed on ladder rung 5 (Spark GUI mission, run 20261221-111533-goal-md, logs E:/Dev/harness-runs/rung5/logs/): with descent.mode lazy and descent.pushAtFraction 0.45 (135k of the 300k cap), the root frame (opus) kept working itself up to 241k tokens of live context. Its only handoff (one medium step, T-0004, $0.10) came right after the watchdog context alert at 240k (watchdog event at 11:39:43, push at 11:39:44). The root's own requests cost $5.20 of the run's $5.75, mostly cache reads of the growing context (6.1M cache-read tokens over 53 requests).

The threshold exists only as prompt text ("Hand off only when the remaining work would take your context past about 45% of the cap") plus the context line in each cycle message; nothing in the harness acts when a frame crosses it.

Expected: once a frame's context passes pushAtFraction, the harness steers it (mid-turn steer or the next cycle message) to record state and hand off the remaining separable work, or to end the cycle so the frame rewinds to its anchor; measured by rerunning a rung-5-sized goal and comparing the root's share of cost and its peak context. DECISIONS.md D4 records the observation.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T11:48:07Z new by worker:01dcc8f6
- 2026-12-21T11:48:08Z reporter: worker → supervisor

---
title: Tune descent.pushAtFraction after the delegation strategy
value: Small expected saving (context cache reads $0.96 of $7.21); parked until delegation changes handoff cost
status: new
dispatch: proposed
priority: normal
reporter: worker
source: supervisor session 2026-12-21
hint: framework
created-at: "2026-12-21T14:57:51Z"
---

## Description
`descent.pushAtFraction` (default 0.45 of the cap) sets when the harness steers a lazy frame to hand off (ANT-97). Rung 5b (Spark GUI) cost data shows cache reads of the root's context were only $0.96 of $7.21, so moving the threshold mainly shifts cache-read cost and context size; the expected saving is small. Tune only once the delegation strategy (opus plans/judges, cheaper tiers implement) exists, since that changes what a handoff costs. Needs several Spark-size runs (~$5-7 each) to separate the effect from run-to-run variance.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T14:57:51Z new by worker:01dcc8f6

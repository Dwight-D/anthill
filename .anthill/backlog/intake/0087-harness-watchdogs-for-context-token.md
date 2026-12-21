---
title: 'Harness: watchdogs for context, token churn and stalls'
value: The supervisor can pull the plug on a run that spins or burns tokens before it wastes the budget
status: new
dispatch: proposed
priority: normal
reporter: worker
hint: cli
created-at: "2026-12-21T00:15:24Z"
---

## Description
Needed by anthill-harness/scenarios/spark-gui.md. A watchdog reads the run's event log/metrics and emits alerts (to the supervisor channel and a status file) on: live context above a fraction of the cap; token rate above a threshold per N minutes; wall time since the last step result (push/complete/judge) above a threshold; repeated nudges or overflows in one frame; total tokens above a run budget. Thresholds in config. Either in-process (the harness emits watchdog events) or a separate 'harness watch <run>' process suitable for a Claude Code Monitor; pick one in the spec. Optional hard stop on a budget breach.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T00:15:24Z new by worker:01dcc8f6

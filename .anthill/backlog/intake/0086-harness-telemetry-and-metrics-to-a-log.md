---
title: 'Harness: telemetry and metrics to a log directory'
value: Cost and context of every step can be analysed after and during a run, to judge whether the stack keeps context small at reasonable token cost
status: new
dispatch: proposed
priority: normal
reporter: worker
hint: cli
created-at: "2026-12-21T00:15:24Z"
---

## Description
Needed by anthill-harness/scenarios/spark-gui.md. (1) A --log-dir option (config key too) so the run dir / event log / metrics can live off the workdir, e.g. /mnt/e/Dev/harness-runs/<run-id>/ — never C:. (2) Per frame and per cycle record: input, cache-read, cache-write and output tokens, live-context peak, wall time, turns, tool calls by name, delegate calls with tier, tokens and time; cost rolled up from each checkpoint (frame) to its descendants. (3) A 'harness metrics <run>' command printing the frame tree with these numbers and totals, plus a JSON form for analysis. The event log (§7.7) is the source; add event fields where missing.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T00:15:24Z new by worker:01dcc8f6

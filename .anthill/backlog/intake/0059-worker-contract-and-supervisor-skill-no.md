---
title: 'Worker contract and supervisor skill: no turn-ending on background jobs; supervisor watchdog for idle workers'
value: Prevents silent multi-hour worker stalls until the harness wakes idle subagents on background-job completion
status: new
dispatch: proposed
priority: normal
reporter: worker
created-at: "2026-12-13T16:07:13Z"
---

## Description
Framework instruction change (template worker contract / anthill-claude coder and loop-coder agent contracts, supervisor skill). (1) Workers run long jobs in the foreground with a timeout, in batches under ~10 min, and never end their turn while waiting on a run_in_background job. Projects whose CLAUDE.md says 'launch long runs in the background, never poll' currently push workers into exactly this stall; the framework should state the background pattern is for the top-level session only. (2) Supervisor skill: while workers run, keep a recurring watchdog (CronCreate ~20 min) over each worker's artifacts (commits, output folders, logs) and wake workers whose artifacts have not moved without a report; idle workers emit no notification. Applied locally in battlehounds .anthill/supervisor/worker-contract.md and bindings.md on 2026-12-13. Related: the bug item filed the same day about background notices not waking idle subagents.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-13T16:07:13Z new by worker:73418600

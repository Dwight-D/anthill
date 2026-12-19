---
title: 'Supervisor skill: teardown is a step of handling every worker result, not a standalone binding'
value: 'Supervisors leave finished workers idle for hours (16 idle agents in one battlehounds visual-pass session) although the project binding says to TaskStop them: nothing in the supervisor loop or wake-up protocol triggers teardown when a result arrives or a successor is spawned, and the rule does not survive compaction summaries. Stray messages then wake stale agents.'
status: new
dispatch: proposed
priority: normal
reporter: worker
created-at: "2026-12-13T22:47:14Z"
---

## Description
Observed 2026-12-13 in battlehounds (/supervisor, environment-art loop). bindings.md 'Agent teardown' exists; supervisor SKILL.md line ~125 only mentions teardown-and-respawn as lifecycle. The supervisor spawned critics and fresh builders per step and never stopped the previous ones; 16 idle agents accumulated over 9 h until the user noticed. Proposal: (a) in the supervisor skill's result-handling / wake-up protocol, make 'stop the reporting agent unless it has a next task' an explicit step right after its verdict/handoff is processed, and 'stop the predecessor' part of spawning a recycled worker's successor; (b) the watchdog/silence-check runs a ListAgents teardown sweep as a backstop.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-13T22:47:14Z new by worker:73418600

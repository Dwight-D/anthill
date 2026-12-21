---
title: 'Harness: supervisor channel for escalations and messages'
value: The observing supervisor session learns at once when a run halts for a missing feature or needs a decision, instead of polling
status: new
dispatch: proposed
priority: normal
reporter: worker
hint: cli
created-at: "2026-12-21T00:15:24Z"
---

## Description
Needed by anthill-harness/scenarios/spark-gui.md (escape hatch). Today the escalate tool records an escalation and pauses the run with exit 3 (HARNESS_SPEC.md §5, §6), but nothing outside the run is told. Wanted: (1) a notify hook: on escalate (and on run end/fail), the harness runs a configured command or writes a line to a configured outbox file that a supervisor session can watch with a Monitor; (2) the system prompt of every frame states the escape hatch: when the agent is blocked — the harness lacks a capability it needs, a harness bug, or a technical restriction (environment, tooling) — it stops all work and escalates rather than working around it; missing features in the target project are not blockers (the agent may change the target within its mission); (3) a 'harness answer <run> <text>' path (resume with an answer exists, §11) documented for the supervisor side. Keep it provider-neutral (core, not the Claude adapter).

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T00:15:24Z new by worker:01dcc8f6

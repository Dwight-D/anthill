---
title: 'harness steer: message a running run'
value: 'Interactive use: correct or redirect a long run without killing it'
status: new
dispatch: proposed
priority: normal
reporter: worker
source: supervisor session 2026-12-21
hint: framework
created-at: "2026-12-21T14:57:50Z"
---

## Description
The harness (anthill-harness/) runs a goal to completion autonomously; a person can watch it (`harness watch`), answer escalations (`harness answer`) and interrupt/resume it, but cannot give it new instructions while it runs. The engine already has a mid-turn steer path (frame-runner.ts: `run.steer(...)`, used by the soft-budget and push-threshold steers, ANT-97) and a footer fallback for providers without steering. Wanted: `harness steer <run-id> "<text>"` delivers a user message to the active frame of a running run — mid-turn through the steer path, or at the next cycle start when no turn is running — logged as a `user_steer` event and visible in `status`. Cross-process delivery needs a channel (e.g. an inbox file in the run directory the engine polls on every event, as the watchdog does). Asked for by the user 2026-12-21 when asking whether the harness can be used interactively.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T14:57:50Z new by worker:01dcc8f6

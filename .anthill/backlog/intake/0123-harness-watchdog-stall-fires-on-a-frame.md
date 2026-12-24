---
title: 'Harness watchdog: stall fires on a frame that is working, it measures time since the last descent or answer'
value: A stall alert means a frame has gone silent, so a watcher can trust it
status: new
dispatch: proposed
priority: normal
reporter: worker
hint: bugs
created-at: "2026-12-24T10:58:51Z"
---

## Description
Observed in runs bh-polish2 and bh-solo1 (2026-12-24): `watchdog stall value=606s threshold=600s` fired on frames F-0006, F-0008 and F-0009 of bh-solo1 while each was working (`~/code/harness-runs/bh-solo1/logs/20261224-085739-goal-md/events.jsonl`). Per `anthill-harness/INSPECTOR_SPEC.md` (section B.10 and its closing notes), the rule measures time since the last push or pop, not time since the frame's last tool call or message. A frame that works for more than 10 minutes without descending is reported as stalled.

Expected: a stall means silence: no event of any kind from the working frame for the threshold. Where: `anthill-harness/src/core/engine/watchdog.ts`.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-24T10:58:51Z new by worker:46e4689d

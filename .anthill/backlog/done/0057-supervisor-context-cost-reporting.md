---
title: 'Supervisor context cost: reporting contract, turn budget, auto-compact, file lock, session profiler'
value: A supervisor session's cost is turns times context; the framework gives no guidance or tooling to keep either small
status: done
dispatch: proposed
priority: normal
reporter: worker
created-at: "2026-12-07T15:31:36Z"
claimed-at: "2026-12-07T15:35:33Z"
claimed-by: battlehounds-session
session: 35ae6aca-9c74-4193-bec5-785f3fe42585
delivered-at: "2026-12-07T15:35:33Z"
closed-at: "2026-12-07T15:35:34Z"
---

## Description
Observed in the battlehounds project on 2026-12-07: a ten-hour supervisor session (transcript 4e48b884) took 507 API turns and grew from 60k to 534k tokens with no compaction; 158M input tokens, 89% above 200k context. 103 turns were woken by worker idle notifications restating a report the worker had just sent with SendMessage; 262 turns were the supervisor's own tool loops (hand-driving build/launch/wait/grep per match, relaying watcher findings to workers, arbitrating edits to three shared source files). Expected: the autonomous and supervisor skills state a reporting contract and a turn budget, the launcher compacts the supervisor at 200k with hooks that restore state, workers lock shared files themselves, and the plugin ships a transcript profiler. Lands in anthill-fw (skills, brief template, tools), anthill-cli (sync allowlist, template ref) and anthill-claude (compact hooks, session-profile skill).

## Acceptance

## Triage

## Plan

## Evidence
**2026-12-07T15:35:33Z** — battlehounds-session
anthill-fw c15b186 (skills, templates, tools/filelock.sh, launchers); anthill-cli v0.8.0 (template ref c15b186, go build/test pass, sync reconciles tools/filelock.sh); anthill-claude v0.15.0 (360/360 node tests, plugin validate + plugin test pass; profiler reproduces the measured session: 507 turns, peak 533775, 200 inbound messages); battlehounds synced with 0 conflicts (c20fd7b5a). Not exercised live: a real auto-compaction with the hooks.

## Log
- 2026-12-07T15:31:36Z new by worker:35ae6aca
- 2026-12-07T15:35:33Z claim (from new) by battlehounds-session (session 35ae6aca…)
- 2026-12-07T15:35:33Z deliver by battlehounds-session
- 2026-12-07T15:35:34Z close --done by worker:35ae6aca: Released in CLI 0.8.0 / plugin 0.15.0; battlehounds synced

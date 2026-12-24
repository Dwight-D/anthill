---
title: 'Harness inspector: stale ''running'' status, chosen rival not marked, coarse durations, 390 px unchecked'
value: The inspector's status and trial display can be trusted at a glance
status: new
dispatch: proposed
priority: normal
reporter: supervisor
hint: framework
created-at: "2026-12-24T11:43:53Z"
---

## Description
Follow-ups from ANT-124 (run inspector, harness side), seen by the controller on 2026-12-24 with `harness serve --runs ~/code/harness-runs`:
1. `list_runs` reports `bh-missions1/20261223-173131-goal-md` as `running`; that run was killed on 2026-12-23 and no process holds it. Expected: a run whose process is gone is shown as stopped (the run lock or a stale last event tells).
2. In a trial's card the chosen rival is not marked: for bh-solo1 the rivals show "next state: dead / left / untried" although the root's next state says Holdfast was chosen (`line.md` line 120). A field for a trial's choice is a concept question (INSPECTOR_SPEC.md E.2); until then the view could mark the rival whose bet the next changing descent builds on.
3. Activity durations are 0 s for most tool calls because events carry second-granular timestamps (reported by the run's implementer).
5. The terminal view (`anthill harness watch`, ANT-126) labels the time strip in local time (09:57 to 11:58 for bh-solo1) while the web view shows UTC (08:57 to 10:58). Expected: the same, with the zone shown.
4. The web view was checked at 1400 px and 520 px wide; headless Chrome would not go narrower, so 390 px is unchecked.
Where: `anthill-harness/src/core/inspect/`, `anthill-harness/web/inspector/`.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-24T11:43:53Z new by worker:46e4689d
- 2026-12-24T11:43:54Z reporter: worker → supervisor

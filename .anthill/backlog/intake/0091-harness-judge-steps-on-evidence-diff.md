---
title: 'Harness: judge steps on evidence (diff stat, executable criteria), optional auto-accept'
value: Stops rubber-stamped steps; saves a judge request when checks pass
status: new
dispatch: proposed
priority: high
reporter: supervisor
source: anthill-harness/DECISIONS.md
hint: cli
created-at: "2026-12-21T08:48:50Z"
---

## Description
Decision D3 in anthill-harness/DECISIONS.md (user approved 2026-12-21). Today `judge_step` (HARNESS_SPEC.md, judging) shows the parent only the child's own summary and assessment, which invites rubber-stamping (demo run 3 committed bundled tasks before any judgment). Change: push_step criteria may carry a check command each; when a step pops, the harness runs the commands in the workdir and shows the judge the diff stat since the step began, each command's exit code and output tail, and the child's summary. Optional auto-accept (config switch, default off): when every criterion has a command written by the parent, all pass, and the child did not edit files the command depends on (at least: no change to test files or the command's script paths named in the criterion), the harness accepts without a judge model call and records that in the event log. Record the evidence shown to the judge in the run directory. Update DECISIONS.md D3 to "in force" with the switch name.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T08:48:50Z new by worker:01dcc8f6

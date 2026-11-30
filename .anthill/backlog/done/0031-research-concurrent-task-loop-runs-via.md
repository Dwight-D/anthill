---
title: 'Research: concurrent task-loop runs via per-run git worktrees'
summary: research per-run git worktrees for concurrent task-loop runs
value: Small items stop queuing behind long builds on one checkout
workstream: framework
status: done
dispatch: approved
disposition: interactive
priority: low
reporter: supervisor
change-type: design
risk: reversible
verify: none
source: battlehounds task-loop trial 2026-11-30
created-at: "2026-11-30T08:15:02Z"
triaged-at: "2026-11-30T08:34:42Z"
claimed-at: "2026-11-30T08:45:11Z"
claimed-by: task-loop:ANT-31
session: 89d60455-58ae-4093-901f-a3c3210f5c06
closed-at: "2026-11-30T09:05:13Z"
---

## Description
The task loop owns the single checkout (branch and editor lease), so small items queue behind long builds (BH-175/176/177 waited ~25 min). Investigate running each build run in its own git worktree (Workflow agent isolation or a loop-managed worktree): merge-back, exclusive resources such as a Unity Editor bound to one project path, build caches, and how the controller merges.

## Acceptance
- research.md in the item's work directory answers: (1) Workflow agent `isolation: worktree` vs a loop-managed worktree — which the task-loop script can use, and how stages share one worktree across a run; (2) merge-back and who merges; (3) exclusive resources bound to one path (Unity Editor, ports) and build caches; (4) failure cleanup. Each finding carries evidence (doc URL, file:line, command output); options with trade-offs and a recommendation.
- The findings feed ANT-35 (controller-chosen placement: current / branch / worktree as a launch argument): research.md recommends how the `worktree` mode works inside the task-loop workflow script and its role contracts.
- No tracked file changes.

## Triage
User mission 2026-11-30. research preset.

## Evidence

## Log
- 2026-11-30T08:15:02Z new by worker:676b3663
- 2026-11-30T08:34:30Z approve by worker:89d60455
- 2026-11-30T08:34:42Z triage → framework by worker:89d60455
- 2026-11-30T08:45:11Z claim by task-loop:ANT-31 (session 89d60455…)
- 2026-11-30T08:45:11Z stage plan by task-loop:ANT-31
- 2026-11-30T08:45:17Z stage research by task-loop:ANT-31
- 2026-11-30T08:57:20Z stage research-review by task-loop:ANT-31
- 2026-11-30T09:05:13Z close --done (from in-progress) by worker:89d60455: research.md answers Q1-Q6 with evidence; recommendation accepted by the user and written into ANT-38 Acceptance; CLI follow-up filed

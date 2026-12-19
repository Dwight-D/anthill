---
title: Release preflight 'clean tree' trips on the in-flight backlog item in the monorepo
summary: release.ps1 preflight ignores pending .anthill/ harness changes and still refuses dirty code
value: Every release run from an item (task loop or worker) fails preflight until someone commits harness state by hand.
workstream: dev
status: done
dispatch: proposed
disposition: auto
priority: normal
reporter: supervisor
change-type: tooling
risk: reversible
verify: release.ps1 -DryRun passes with only .anthill/ files dirty and fails with a dirty code file
research: none
spec: brief
test: [manual]
created-at: "2026-12-19T01:40:19Z"
triaged-at: "2026-12-19T12:52:33Z"
claimed-at: "2026-12-19T12:57:07Z"
claimed-by: task-loop:ANT-73
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
delivered-at: "2026-12-19T13:00:13Z"
closed-at: "2026-12-19T13:02:43Z"
---

## Description
Monorepo mission 2026-12-19, ANT-67 (wave 6): the task loop's test-runner ran 'tools/release.ps1 -Version 0.16.0 -DryRun' at E:\Dev\frameworks\anthill. It exited 1 with 'release: FAILED - working tree not clean'; the only dirty file was .anthill/backlog/intake/0067-...md, which the loop's own stage/claim writes modify. Since the monorepo tracks the harness's .anthill/ state in the same repo as the code, any release driven from a backlog item hits this. After the controller committed .anthill/backlog and pushed, the dry run passed. Expected: the release skill/script commits (or explicitly tolerates) pending .anthill/backlog changes before preflight, or preflight ignores .anthill/ runtime paths while still refusing dirty code.

## Acceptance
- `tools/release.ps1` preflight treats changes under `.anthill/` (modified or untracked) as harness state: it does not refuse them and does not include them in the release commit.
- Preflight still refuses with 'working tree not clean' when any path outside `.anthill/` is modified or untracked, and names that path.
- [controller] `tools/release.ps1 -Version 9.9.9 -DryRun` on `main` passes with only a modified `.anthill/` file dirty and fails with a dirty code file.

## Triage
Touches tools/release.ps1 like ANT-72: run after it.

## Plan

## Evidence
**2026-12-19T13:00:13Z** — task-loop:ANT-73
.anthill/backlog/work/ANT-73/evidence.md: build exit 0, acceptance 2 passed, 1 pending (controller: 1)
# Evidence — ANT-73

Path: trivial

## Build gate (implementer, api.md)
No build gate applies (PowerShell script); command: none, exit code 0.

## Commits
a013a06

## Acceptance checks
1. passed — `tools/release.ps1` preflight treats changes under `.anthill/` as harness state.
   Command: with untracked `.anthill/zz-probe.txt` in the worktree, `powershell -NoProfile -File tools\release.ps1 -Version 9.9.9 -DryRun`; exit 1; output: `release: FAILED - on branch 'task-loop-ANT-73', not main` (clean-tree check passed; failure is the later branch check). Release commit stages only plugin.json and CHANGELOG.md (unchanged).
2. passed — refuses outside `.anthill/` naming the path.
   Command: with untracked `zz-probe.txt`, same command; exit 1; output: `release: FAILED - working tree not clean: zz-probe.txt`.
3. pending — owner: controller. Needs `main`.

## Log
- 2026-12-19T01:40:19Z new by worker:f1f8d80a
- 2026-12-19T01:40:23Z reporter: worker → supervisor
- 2026-12-19T12:52:33Z triage → dev by worker:f1f8d80a
- 2026-12-19T12:57:03Z plan research=none spec=brief test=manual acceptance by worker:f1f8d80a
- 2026-12-19T12:57:07Z claim by task-loop:ANT-73 (session f1f8d80a…)
- 2026-12-19T12:57:17Z stage explore by task-loop:ANT-73
- 2026-12-19T12:57:42Z stage spec by task-loop:ANT-73
- 2026-12-19T12:57:52Z stage implement by task-loop:ANT-73
- 2026-12-19T13:00:13Z stage deliver by task-loop:ANT-73
- 2026-12-19T13:00:13Z deliver by task-loop:ANT-73
- 2026-12-19T13:02:43Z close --done by worker:f1f8d80a: preflight tolerates .anthill/ changes, refuses and names dirty code paths; both checked on main

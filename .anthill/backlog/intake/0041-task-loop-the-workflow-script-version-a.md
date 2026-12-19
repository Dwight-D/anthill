---
title: 'Task loop: the workflow script version a session runs is not the installed plugin''s; it picks up the anthill-claude working tree at an unpredictable point'
value: Controllers know which loop code runs a launch; dogfooding the loop on its own source stops mixing versions mid-mission
status: new
dispatch: proposed
priority: normal
reporter: supervisor
hint: dev
created-at: "2026-11-30T09:25:34Z"
---

## Description
Observed 2026-11-30 (supervisor session 89d60455). Installed plugin: 0.10.0 (git e90e2ee). The Workflow run snapshots under the session's `workflows/scripts/` hash as: ANT-35 run = blob d10a8c9 (0.10.0); ANT-37 run and the later ANT-29 run = blob 330c8ec (anthill-claude commit 806d658, ANT-35 merged into the working tree), although ANT-37 had landed on main before ANT-29 launched. So `anthill-claude:task-loop` loaded the repo's working-tree script once mid-session and then cached it. Find the resolution rule (plugin dir vs local plugin at cwd vs a cache keyed on something) and either pin the loop to the installed version while developing it, or document how to pick the version deliberately.

## Acceptance

## Triage

## Evidence

## Log
- 2026-11-30T09:25:34Z new by worker:89d60455

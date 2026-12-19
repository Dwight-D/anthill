---
title: Release preflight 'clean tree' trips on the in-flight backlog item in the monorepo
value: Every release run from an item (task loop or worker) fails preflight until someone commits harness state by hand.
status: new
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-19T01:40:19Z"
---

## Description
Monorepo mission 2026-12-19, ANT-67 (wave 6): the task loop's test-runner ran 'tools/release.ps1 -Version 0.16.0 -DryRun' at E:\Dev\frameworks\anthill. It exited 1 with 'release: FAILED - working tree not clean'; the only dirty file was .anthill/backlog/intake/0067-...md, which the loop's own stage/claim writes modify. Since the monorepo tracks the harness's .anthill/ state in the same repo as the code, any release driven from a backlog item hits this. After the controller committed .anthill/backlog and pushed, the dry run passed. Expected: the release skill/script commits (or explicitly tolerates) pending .anthill/backlog changes before preflight, or preflight ignores .anthill/ runtime paths while still refusing dirty code.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-19T01:40:19Z new by worker:f1f8d80a
- 2026-12-19T01:40:23Z reporter: worker → supervisor

---
title: 'Harness: run inspector — data model, UX and MCP access for watching the frame tree'
value: The user and a remote session can see what every level of a run wants and is doing without reading logs
status: in-progress
dispatch: proposed
priority: high
reporter: supervisor
hint: framework
created-at: "2026-12-24T10:50:34Z"
claimed-at: "2026-12-24T10:50:52Z"
claimed-by: inspector-model
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
---

## Description
The user (2026-12-24) wants to watch a harness run without reading individual logs: inspect the frames (goals) at each level of the tree and look in at what each is doing. Asked for, in this order: (1) a data model; (2) a few UX sketches, of which the user picks one; (3) the same data available over MCP, so a remote session can query a run and produce a text representation or summary.

Today a run is followed by reading `logs/<run>/line.md`, `events.jsonl`, the `frames/` records, `status.txt` and `metrics.txt` by hand, or with `~/code/harness-runs/watch.py` (`src/core/engine/watch-follow.ts`, `status.ts`). Example of a live run with a trial: `~/code/harness-runs/bh-solo1/logs/`.

This item is the specification only (data model, then the chosen UX, then the MCP surface). The build is a later item once the user has picked a design. Where: `anthill-harness/`.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-24T10:50:34Z new by worker:46e4689d
- 2026-12-24T10:50:35Z reporter: worker → supervisor
- 2026-12-24T10:50:52Z claim (from new) by inspector-model (session 46e4689d…)

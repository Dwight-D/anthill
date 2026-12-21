---
title: 'Harness: choose the child fork point (anchor or parent tail) from measured data'
value: Fewer re-reads in children when the parent's cycle is small; decided from data
status: done
dispatch: proposed
priority: low
reporter: supervisor
source: anthill-harness/DECISIONS.md
hint: cli
created-at: "2026-12-21T08:48:51Z"
closed-at: "2026-12-21T12:42:30Z"
---

## Description
Decision D6 in anthill-harness/DECISIONS.md is open (user 2026-12-21: "use the numbers to guide us"). A child step forks from the parent's anchor today. Alternative: fork from the parent's tail when the parent's cycle since its anchor is small (warm cache, no re-reading), from the anchor when its exploration is large relative to what it distilled. Needed first: `harness metrics` reports per push the parent's cycle size (tokens since anchor) and per step its re-reads (read/search tool calls on files the parent already read). Decide after a ladder rung 2-3 run; then implement behind a config switch. Do not start before that data exists.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T08:48:51Z new by worker:01dcc8f6
- 2026-12-21T12:42:30Z close --done (from new) by worker:01dcc8f6: Decided (a) anchor fork from data: Spark mission pushes at 133k-228k past anchor, children re-read 0/1/1 files; DECISIONS.md D6

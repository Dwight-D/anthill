---
title: 'Harness: the background lead still inquires to read its goal'
value: Every lead run spends an inquiry and a turn re-reading the goal that ANT-105 meant to put in the head
status: new
dispatch: proposed
priority: normal
reporter: worker
created-at: "2026-12-21T18:47:36Z"
---

## Description
Seen in the planning probe after ANT-105 (run 20261221-183704-goal-md, analysis in anthill-harness/analysis/2026-12-21-planning-probe.md): the background frame F-0001 is a lead (large tier) and its first action was still an `inquire` (survey, small, report <run>/inquiries/F-0002.md) asking "What does the plan in the input file ask for? Report in full detail…". ANT-105 put the goal text into the root head only (renderRootHead). Expected: every lead frame that is told to work from the run's input file, the background frame included, has the goal text in its head.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T18:47:36Z new by worker:0fac7fbb

---
title: 'Harness: a fact found wrong in the line is rediscovered by every later frame'
value: A correction found once is carried to later frames instead of being paid for again by each child
status: new
dispatch: proposed
priority: normal
reporter: supervisor
hint: framework
created-at: "2026-12-26T01:32:43Z"
---

## Description
In run bh-coop1 (~/code/harness-runs/bh-coop1/logs/20261225-141343-goal-md/line.md) nine answers from different frames carry the same surprise: the two Unity editor ports (7800 main, 7801 clone) are "the other way round from what the line says" (F-0013, F-0015, F-0017, F-0018, F-0020, F-0023, F-0026 and others; grep "port" in line.md). Each child started from the line, met the wrong fact, worked it out again and reported it; the next child met it again. Only the root, in its own picture at v10, wrote "the MPPM port flips between 7800 and 7801".

What was expected: a fact a frame finds to be wrong or unstable in what it was handed reaches the frames that come after it, without each paying to rediscover it.

The idea, for the concepts first (CONCEPTS.md): what a child may leave for its siblings and successors. Options seen: the parent folds a returned surprise into what later descents are given (it has it in its picture, but the descent text is written fresh each time and the line is fixed); or a small shared notes file per run that frames may append to and every child head points at. Needs a decision with the user before a build: it touches what "the line" is.

Where: src/core/engine/render.ts (renderDescentHead, the Line section), CONCEPTS.md §2.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-26T01:32:43Z new by worker:46e4689d
- 2026-12-26T01:32:45Z reporter: worker → supervisor

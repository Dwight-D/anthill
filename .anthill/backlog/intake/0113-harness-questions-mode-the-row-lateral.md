---
title: 'Harness questions mode: the row (lateral movement: alternatives and parts)'
value: Gives a frame a way to weigh approaches before designing and to cut large work into pieces it can judge one at a time
status: new
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: full
test: [unit]
created-at: "2026-12-22T16:19:52Z"
---

## Description
Build the row, the concept for lateral movement added to anthill-harness/CONCEPTS.md §2 and §3 on 2026-12-22 (decision 12 in DESCENT_SPEC.md §7; user direction of the same day). Observed in three live runs (anthill-harness/analysis/2026-12-22-perf2-revised-mode.md, 2026-12-22-factory-accept1.md): once a questions-mode frame knows what to build it hands the whole of it to one child (factory-accept1: one opus child, 62 minutes, $3.37, 176k tokens), descents after the first answer are work orders worded as questions, and the root fixes one reading of the goal and one design in its first frame without laying alternatives side by side. Wanted: a questions-mode frame may hold a row, a fourth optional part of its stated frame: kind alternatives or parts, a short list of named items each with a status, at most one row per frame. A descent can name the row item it is for; such a child is given the item as its work (it need not be worded as a question). The answer of an item's child says how far it moved the parent's want and points to something the parent can look at. After each return the frame restates as today and its restatement carries the row forward, changed or dropped. line.md and metrics show the row and what happened to it. The prompt (src/core/engine/prompts.ts, questionsSystem) teaches the row and the shape-of-the-problem instruction of CONCEPTS.md §3 in the words of CONCEPTS.md. The engine stays serial; several items at once are out of scope (ANT-109).

## Acceptance
- A questions-mode frame can state a row of kind alternatives or parts with named items and statuses; a second row at once is refused; a later state without the row records it as dropped. Covered by unit tests.
- `descend` with `item` opens a child whose head shows that item as its work, the parent's want and the names of the other items; an unknown item or a frame without a row is refused.
- The answer of an item's child requires `toward`; the parent's next cycle shows it; the parent must restate before descending again, as today.
- line.md shows the row in each state and marks a changed or dropped row; metrics report rows by kind, items done and dropped, rows dropped before completion.
- The questions prompt explains the row, how it differs from a plan, and the shape-of-the-problem instruction, using the terms of CONCEPTS.md; with `lead.row: false` the row is absent from tools and prompt.
- `lead.mode: "plan"` behaviour is unchanged; `npm test` and `npm run typecheck` pass on Node 24; DECISIONS.md and HARNESS_SPEC.md §6.1b describe the row.
- [controller] In a live run a frame lays out a row and restates after an item returns.

## Triage

## Plan

## Evidence

## Log
- 2026-12-22T16:19:52Z new by worker:0fac7fbb
- 2026-12-22T16:19:52Z plan research=none spec=full test=unit acceptance by worker:0fac7fbb

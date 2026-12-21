---
title: 'Harness: descent as a line of questions (lead mode questions)'
value: 'The harness''s core concept: leads move a loose goal forward by questions and answers instead of a waterfall plan'
status: new
dispatch: proposed
priority: normal
reporter: worker
created-at: "2026-12-21T18:53:01Z"
---

## Description
Build the lead's question-driven way of working per anthill-harness/DESCENT_SPEC.md (agreed with the user 2026-12-21). The planning probe (anthill-harness/analysis/2026-12-21-planning-probe.md) showed today's lead (LEAD_SPEC.md §1-7) designing the whole solution, creating six ordered tasks and a 57-concept map before any work. Wanted: with `lead.mode: "questions"` (the new default) a lead frame holds a want, facts and open questions; descends with one question, the use of its answer and an expected way of answering (look, try, make); a child gets the breadcrumb line and its question only; a return carries an answer as facts plus pointers; the harness requires the parent to restate its frame before the next descent; leads in this mode are not offered task_*, plan_write or the map tools; the map is behind `lead.map` (default false); `lead.openQuestions` and `lead.maxFacts` as in the spec; `lead.mode: "plan"` keeps today's behaviour. The fork is recorded in DECISIONS.md and LEAD_SPEC.md §13 points to DESCENT_SPEC.md. Where: anthill-harness/src (lead prompt and tools, stack engine, render, config, metrics), HARNESS_SPEC.md §12 config.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T18:53:01Z new by worker:0fac7fbb

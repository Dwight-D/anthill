---
title: 'Harness questions mode: one descend move (from line or context, readOnly), answer cap, frames at every tier'
value: Removes the look/try/make labels the user found to be ceremony and lets a building child descend in turn
status: new
dispatch: proposed
priority: normal
reporter: worker
created-at: "2026-12-21T20:42:23Z"
---

## Description
Revise the question-driven mode (ANT-107) to anthill-harness/DESCENT_SPEC.md §3-4 as revised 2026-12-21 (user decisions 5 and 6 in §7). Observed in the perf1 run (20261221-195035-goal-md, ~/code/harness-runs/perf1, line.md): the root asked omnibus questions, the first answer came back as seven dense facts with a list of suspected causes, and one medium child built a whole benchmark suite for 30+ minutes in a single context of 123k tokens without stating its frame again or descending; the ways look/try/make differ only in what the child leaves behind. Wanted, single children only (parallel is a separate item): `descend` takes a question, what the answer is used for, `from: "line" | "context"` (context = fork of the parent's anchor, the existing inherit mechanism) and `readOnly`; the way labels look/try/make are removed from tools, prompts, line.md and metrics (metrics by from and readOnly instead); an answer says what was left in the world and is capped by `lead.maxAnswerFacts` (default 5) with the rest in a report file behind a pointer; every frame in questions mode, whatever its tier, has the frame tools (state, descend, answer) and is held to the restate rule, so a child opened to build can descend in turn. Facts on the current code: .anthill/supervisor/scratchpad/2026-12-21-fork-parallel-facts.md (may be absent in a later session; the same facts are in HARNESS_SPEC.md §2 and §6.1b). Where: anthill-harness/src/core/tools/question-tools.ts, src/core/engine/stack-engine.ts, prompts, config, metrics, HARNESS_SPEC.md §6.1b.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T20:42:23Z new by worker:0fac7fbb

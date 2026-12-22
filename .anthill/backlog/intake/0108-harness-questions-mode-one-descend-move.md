---
title: 'Harness questions mode: one descend move (from line or context, readOnly), answer cap, frames at every tier'
value: Removes the look/try/make labels the user found to be ceremony and lets a building child descend in turn
status: new
dispatch: proposed
priority: normal
reporter: worker
test: [unit]
created-at: "2026-12-21T20:42:23Z"
---

## Description
Revise the question-driven mode (ANT-107) to anthill-harness/DESCENT_SPEC.md §3-4 as revised 2026-12-21 (user decisions 5 and 6 in §7). Observed in the perf1 run (20261221-195035-goal-md, ~/code/harness-runs/perf1, line.md): the root asked omnibus questions, the first answer came back as seven dense facts with a list of suspected causes, and one medium child built a whole benchmark suite for 30+ minutes in a single context of 123k tokens without stating its frame again or descending; the ways look/try/make differ only in what the child leaves behind. Wanted, single children only (parallel is a separate item): `descend` takes a question, what the answer is used for, `from: "line" | "context"` (context = fork of the parent's anchor, the existing inherit mechanism) and `readOnly`; the way labels look/try/make are removed from tools, prompts, line.md and metrics (metrics by from and readOnly instead); an answer says what was left in the world and is capped by `lead.maxAnswerFacts` (default 5) with the rest in a report file behind a pointer; every frame in questions mode, whatever its tier, has the frame tools (state, descend, answer) and is held to the restate rule, so a child opened to build can descend in turn. Facts on the current code: .anthill/supervisor/scratchpad/2026-12-21-fork-parallel-facts.md (may be absent in a later session; the same facts are in HARNESS_SPEC.md §2 and §6.1b). Where: anthill-harness/src/core/tools/question-tools.ts, src/core/engine/stack-engine.ts, prompts, config, metrics, HARNESS_SPEC.md §6.1b.

## Acceptance
- In questions mode a frame of every tier (small, medium, large), root included, is offered read, edit, write and shell tools together with state, descend and answer; a frame opened read-only is offered the reading tools and the frame tools only. Covered by unit tests.
- A frame on the last allowed level is not offered descend, still has its material tools, and its prompt states its depth and remaining levels. A unit test reproduces the perf1 chain (large frames descending with change rights to the depth limit) and shows the last frame can work.
- `descend` takes question, used-for, `from: "line" | "context"` and `readOnly`; `from: "context"` forks the parent's anchor. The labels look, try and make no longer appear in questions-mode tools, prompts, line.md or metrics.
- An answer with more than `lead.maxAnswerFacts` (default 5) facts is refused with a message that points to a report file; the answer states what was left in the world.
- `lead.mode: "plan"` behaviour is unchanged (existing plan-mode tests pass unmodified apart from pinning).
- `npm test` and `npm run typecheck` pass on Node 24; HARNESS_SPEC.md §6.1b describes the revised mode.
- [controller] Live rerun of perf1 does not end in a chain of frames without tools.

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T20:42:23Z new by worker:0fac7fbb
- 2026-12-22T11:48:52Z plan test=unit acceptance by worker:0fac7fbb

---
title: 'Harness: the trial — descend with rivals, answers compared side by side, and a one-time question on a first build'
value: Frames compare small versions of different ways before committing, in any domain, which no run has shown so far
status: blocked
stage: run-tests
dispatch: proposed
priority: high
reporter: supervisor
research: none
spec: full
test: [unit]
hint: framework
created-at: "2026-12-24T08:41:47Z"
claimed-at: "2026-12-24T08:41:55Z"
claimed-by: task-loop:ANT-121
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
---

## Description
Situation: in every live run so far a frame designed each part in a sentence and built it; none compared different ways before committing (`anthill-harness/analysis/2026-12-24-bh-polish2.md`, `2026-12-23-team1.md`). The user wants one general principle, not a workflow per domain: try quick small versions of different concepts and compare them before committing. It is agreed as "the trial" in `anthill-harness/CONCEPTS.md` §2 (and §6 item 0); the agreed prompt words and tool changes are in `anthill-harness/FRAME_PROMPT.md` part A ("Compare before you commit") and part B (the two bullets on `rivals` and `compared`).

What to build, in `anthill-harness/`:
1. `descend` accepts `rivals`: 2 or 3 entries, each a bet on the caller's row with its own `expect`; `for`, `changes` and `worth` are given once for the trial. With `rivals`, no single `bet` is given. The harness opens one child per rival, one after another, each from the parent's context as it stood at the descend (the same fork point for all, so no rival sees another's work or answer), each read-only in the sense of ANT-115 (may build and run, leaves the project's tracked files as found, makes its version in its scratch directory). The child's first message says it is one of N rivals in a trial, names its own way only, and asks for a small version quickly with something the parent can look at.
2. When the last rival has answered, the parent resumes once, with all answers in one message, side by side under each rival's name, and must restate before its next descent, as after any answer. A rival that fails or escalates does not lose the others' answers.
3. `compared` on `descend`: a frame's first descent that may change the project, when the frame has held no trial, is refused once unless `compared` is given (free text: what it was compared against, or "nothing, because ..."). The refusal asks the question in one or two sentences. Later changing descents of that frame are not asked.
4. Records: `line.md`, events and frame records show a trial (its rivals, each expectation and answer) and each `compared` text; metrics' `behaviour:` line counts trials, rivals, and `compared` answers split into those that name a comparison and those that start with "nothing".
5. `questionsSystem` carries the "Compare before you commit" paragraph of `FRAME_PROMPT.md` part A, placed before "Do it yourself or descend", and the tool description of `descend` explains `rivals` and `compared`.
6. `DESCENT_SPEC.md` (its split-and-join section) and `HARNESS_SPEC.md` describe the trial as built; `CONCEPTS.md` §2 loses "not built yet" and §6 item 0 is reworded to what remains to watch.

Where: `src/core/tools/question-tools.ts`, `src/core/store/frame-store.ts`, `src/core/engine/stack-engine.ts`, `render.ts`, `line-log.ts`, `metrics.ts`, `prompts.ts`; tests in `test/descent.test.ts` and `test/descent-engine.test.ts`. A resumed run must still work when it stopped between two rivals.

## Acceptance
- `descend` with `rivals` of 2 or 3 bets from the row opens one child per rival, each forked from the same point of the parent's context and each read-only; fewer than 2, more than 3, or a rival not on the row is refused.
- Each rival's first message names its own way, says it is one of N in a trial, and does not contain another rival's bet or answer.
- The parent resumes once after the last rival, with every rival's answer in one message under its name, and a descend before it restates is refused.
- A run stopped after the first rival answered resumes with the second rival and ends with both answers delivered.
- A frame's first changing descent with no trial held and no `compared` is refused once with a question; with `compared` it is accepted; a second changing descent of the same frame is not asked; a read-only descent is never asked.
- `line.md` and the frame records show the trial, its rivals and answers, and each `compared` text; the `behaviour:` line counts trials, rivals and `compared` answers by kind.
- `questionsSystem` contains the "Compare before you commit" paragraph of `anthill-harness/FRAME_PROMPT.md` before "Do it yourself or descend".
- The harness test suite passes.
- [controller] `DESCENT_SPEC.md`, `HARNESS_SPEC.md` and `CONCEPTS.md` describe the trial as built.

## Triage

## Plan

## Evidence

## Log
- 2026-12-24T08:41:47Z new by worker:46e4689d
- 2026-12-24T08:41:47Z reporter: worker → supervisor
- 2026-12-24T08:41:55Z plan research=none spec=full test=unit acceptance by worker:46e4689d
- 2026-12-24T08:41:55Z attach context anthill-harness/CONCEPTS.md by worker:46e4689d
- 2026-12-24T08:41:55Z claim (from new) by task-loop:ANT-121 (session 46e4689d…)
- 2026-12-24T08:42:06Z stage spec by task-loop:ANT-121
- 2026-12-24T08:49:25Z stage implement by task-loop:ANT-121
- 2026-12-24T08:51:17Z stage write-tests by task-loop:ANT-121
- 2026-12-24T08:54:32Z stage run-tests by task-loop:ANT-121
- 2026-12-24T08:55:45Z block by worker:46e4689d: run-tests environment: only failure is the diffTrees test in test/git.test.ts (ANT-119), unrelated to the change

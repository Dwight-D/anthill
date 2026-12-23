---
title: 'Harness: bets, expectations and restatement in the frame prompt and tools (concepts of 2026-12-23)'
summary: Rewrite the questions-mode prompt and the state, descend and answer tools to the 2026-12-23 concepts, and record the behaviours a run is judged by
value: The harness gives its agents the way of thinking the user wants (value-driven bets, expectation at descent, surprise in the answer, restate and choose again), so the next experiment run can show whether it changes course on evidence
status: in-progress
stage: spec-review
dispatch: proposed
priority: high
reporter: supervisor
research: none
spec: full
test: [unit]
hint: framework
created-at: "2026-12-23T11:23:58Z"
claimed-at: "2026-12-23T11:24:14Z"
claimed-by: task-loop:ANT-114
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
---

## Description
Situation: the harness concepts were rewritten on 2026-12-23 (`anthill-harness/CONCEPTS.md`, decision D16 in `anthill-harness/DECISIONS.md`, `anthill-harness/VISION.md`). The prompt and tools of a questions run still carry the 2026-12-22 model (a line of questions; want, facts, open questions; a row of alternatives or parts; child starts from the line). The last run, portal-see1, gave no better result than a plain session (`anthill-harness/analysis/2026-12-23-portal-see1-vs-naive.md`); the user's reading is that the way of thinking did not appear from the structure alone, so the agents need explicit instructions.

What to build, all in `anthill-harness/`:
1. Replace the text of `questionsSystem` in `src/core/engine/prompts.ts` with the agreed prompt in `FRAME_PROMPT.md` part A (way of working first, tools second), keeping the existing mechanical lines reworded to the new terms. Update the head-turn suffix and the wrap-up steer to the same terms.
2. Change the frame tools as `FRAME_PROMPT.md` part B lists: `state` holds want, picture (with the bar), row of bets (each with why and standing) and assumptions (each with how it would be checked); `descend` takes bet, for, expect, changes, worth, and `from` defaults to context (line stays a choice); `answer` takes happened, surprise, left, above, pointers, and the ground for returning (want met, worth spent, want no longer holds, nothing left worth its cost). Open questions, the two row kinds and `item` go away.
3. The child's first message shows the parent's expectation and worth with the bet. The line shows each level's want and newest picture.
4. A restated row replaces the stored one; descend stays refused until the frame has restated.
5. Run records (`line.md`, metrics) keep per descent the expectation and per answer the surprise and the ground for returning, so a run can be read for the behaviours in `CONCEPTS.md` §6.1: descents with an expectation, answers reporting a surprise, restatements that changed the row, early returns.
6. Bring `DESCENT_SPEC.md` and `HARNESS_SPEC.md` §6.1b in line with `CONCEPTS.md`; the earlier behaviour may stay behind its existing config switches where that is cheap, but the new model is the default.

Where: `src/core/engine/prompts.ts` (`questionsSystem`, line 173), the tool definitions and frame state of the questions mode under `src/core/`, tests under `test/`. Node 24 at `~/.local/node/current/bin`.

## Acceptance
- `questionsSystem` carries the way of working of `anthill-harness/FRAME_PROMPT.md` part A before the tool mechanics, and no longer mentions open questions, a line of questions, or rows of alternatives and parts.
- `state` accepts and stores want, picture, row (bets with why and standing) and assumptions (with how each would be checked); a state call replaces the stored row.
- `descend` requires bet, for, expect, changes and worth; with no `from` given the child starts from the parent's context; `from: line` still works.
- The child's first message contains the parent's expectation and worth.
- `answer` accepts happened, surprise, left, above, pointers and a ground for returning, and the parent's resume message shows them.
- A descend before the frame has restated after an answer is refused.
- A run's records hold, per descent, the expectation and, per answer, the surprise and the ground for returning.
- `DESCENT_SPEC.md` and `HARNESS_SPEC.md` §6.1b describe the same model as `CONCEPTS.md`.
- The harness test suite passes.
- [controller] One live probe run starts and its root frame records a row of bets and descends with an expectation.

## Triage

## Plan

## Evidence

## Log
- 2026-12-23T11:23:58Z new by worker:46e4689d
- 2026-12-23T11:23:58Z reporter: worker → supervisor
- 2026-12-23T11:24:14Z plan research=none spec=full test=unit acceptance by worker:46e4689d
- 2026-12-23T11:24:14Z attach context anthill-harness/CONCEPTS.md by worker:46e4689d
- 2026-12-23T11:24:14Z claim (from new) by task-loop:ANT-114 (session 46e4689d…)
- 2026-12-23T11:24:34Z stage spec by task-loop:ANT-114
- 2026-12-23T11:30:27Z stage spec-review by task-loop:ANT-114

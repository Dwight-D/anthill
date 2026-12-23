---
title: 'Harness: readings of the want in the frame, and an optional surprise'
value: Frames weigh what the goal could mean before choosing a way, the weakness both runs of 2026-12-23 showed, and surprises mean something when given
status: new
dispatch: proposed
priority: high
reporter: supervisor
research: none
spec: brief
test: [unit]
hint: framework
created-at: "2026-12-23T18:48:20Z"
---

## Description
Situation: two live runs on the concepts of 2026-12-23 (`anthill-harness/analysis/2026-12-23-team1.md`, `2026-12-23-bh-missions1.md`) showed frames looking first and holding bets, but every first bet sat inside one reading of the goal, and an assumption about what the goal means was named and then built past. Also, because `answer` requires a surprise, about half the surprises were routine notes ("simpler than expected"). The user decided (2026-12-23): add a nudge to lay out readings before choosing a way, and make the surprise optional with a reminder in prose.

What to change, in `anthill-harness/` (the agreed words are already in `FRAME_PROMPT.md` parts A and B and `CONCEPTS.md`, changed today):
1. `questionsSystem` in `src/core/engine/prompts.ts`: replace the "Ask what the want could mean" paragraph with the "Lay out what the want could mean" text of `FRAME_PROMPT.md` part A (three paragraphs), and the last sentences of "When you are the level below" with the new text about surprises.
2. `state` (`src/core/tools/question-tools.ts`, `src/core/store/frame-store.ts`): a new field `readings`, a list of non-empty statements, stored on the frame state, rendered in the frame section, the line and `line.md`. The first state of the root frame is refused with fewer than two readings; the refusal says what a reading is. Everywhere else readings are optional, and a later state without readings keeps none (the state replaces the stored one, as now).
3. `answer`: `surprise` becomes optional. An answer without one is accepted; renders and records omit the line; metrics count an answer as surprised only when a surprise is given and is not one of the "none" words.
4. Metrics: the `behaviour:` line also reports how many frames stated readings.
5. `DESCENT_SPEC.md` and `HARNESS_SPEC.md` say the same.

Where: the files above, `src/core/engine/render.ts`, `src/core/store/line-log.ts`, `src/core/engine/metrics.ts`, tests in `test/descent.test.ts` and `test/descent-engine.test.ts`.

## Acceptance
- `questionsSystem` contains the "Lay out what the want could mean" text of `anthill-harness/FRAME_PROMPT.md` part A and the new text about surprises in "When you are the level below".
- `state` accepts and stores `readings`; they appear in the frame section a frame sees, in the line and in `line.md`.
- The first state of the root frame with fewer than two readings is refused with a message that says what a reading is; with two it is accepted; a child frame's state without readings is accepted.
- `answer` without a surprise is accepted, and the resume message and `line.md` show no surprise line for it.
- Metrics count an answer as surprised only when a surprise is given, and the `behaviour:` line reports how many frames stated readings.
- `DESCENT_SPEC.md` and `HARNESS_SPEC.md` describe readings and the optional surprise.
- The harness test suite passes.

## Triage

## Plan

## Evidence

## Log
- 2026-12-23T18:48:20Z new by worker:46e4689d
- 2026-12-23T18:48:20Z reporter: worker → supervisor
- 2026-12-23T18:48:28Z plan research=none spec=brief test=unit acceptance by worker:46e4689d

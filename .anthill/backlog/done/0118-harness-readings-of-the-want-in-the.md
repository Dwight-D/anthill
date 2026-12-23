---
title: 'Harness: readings of the want in the frame, and an optional surprise'
value: Frames weigh what the goal could mean before choosing a way, the weakness both runs of 2026-12-23 showed, and surprises mean something when given
status: done
dispatch: proposed
priority: high
reporter: supervisor
research: none
spec: brief
test: [unit]
hint: framework
created-at: "2026-12-23T18:48:20Z"
claimed-at: "2026-12-23T18:48:28Z"
claimed-by: task-loop:ANT-118
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
delivered-at: "2026-12-23T18:53:40Z"
closed-at: "2026-12-23T18:53:44Z"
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
**2026-12-23T18:53:40Z** — task-loop:ANT-118
.anthill/backlog/work/ANT-118/evidence.md: tests pass, acceptance 6 passed, 1 pending (controller: 1), untagged pending lines: 6
# Evidence — ANT-118

Path: tested

## Build gate (implementer, api.md)

`npm run typecheck` (anthill-harness): exit 0 (tsc --noEmit, no output)

## Compile gate (test-writer, tests.md)

`npm run typecheck` in anthill-harness: exit 0 (tsc --noEmit, no output).

## Tests (test-writer, tests.md)

## Cases
1. state stores readings (trimmed), replaces them each call, omitted keeps none -> Acceptance 2.
2. Root frame first state with none / [] / one / one plus blank is refused, message mentions "reading", state unchanged -> Acceptance 3.
3. Root frame first state with two readings accepted -> Acceptance 3.
4. Child frame state without readings accepted; with one stored -> Acceptance 3.
5. state schema offers `readings` -> Acceptance 2.
6. renderState shows readings -> Acceptance 2 (frame section).
7. line.md shows readings (line-log unit, and engine run) -> Acceptance 2.
8. answer without surprise accepted and recorded without one; missing-surprise no longer in the refusal test -> Acceptance 4.
9. renderAnswer, line.md and the parent's resume message show no Surprise line without a surprise -> Acceptance 4.
10. questionsSystem has "Lay out what the want could mean" text, not the old heading, and the new surprise text -> Acceptance 1.
11. Metrics: given surprise counts, "none" and absent do not; withReadings and `behaviour:` line "readings stated in 1 frame" -> Acceptance 5.
12. Existing tests repaired: root states carry two readings (descent.test.ts stateArgs, descent-engine.test.ts stateCall and direct state calls, cli.test.ts questions run) -> spec Tests.
Acceptance 6 (specs) is prose, not unit-tested; Acceptance 7 is the suite run.

## Files
- anthill-harness/test/descent.test.ts
- anthill-harness/test/descent-engine.test.ts
- anthill-harness/test/cli.test.ts

## Recipe
unit: `anthill-harness/`: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (full suite, no arguments).

## Test results (test-runner)

Result: pass

## Runs

- unit: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (in anthill-harness/), exit code 0, passed 919, failed 0, skipped 2 (921 tests, node 24.24.0).

## Acceptance checks (test-runner, test-report.md)

1. passed — `questionsSystem` contains the "Lay out what the want could mean" text and the new surprise text. command: the unit recipe run (in anthill-harness/); exit code 0; cases: 10. tail: `ℹ pass 919`, `ℹ fail 0`, `ℹ skipped 2` (the recipe run, which includes case 10).
2. passed — `state` accepts and stores `readings`; they appear in the frame section, the line and `line.md`. command: the unit recipe run; exit code 0; cases: 1, 5, 6, 7. tail: `ℹ pass 919`, `ℹ fail 0`, `ℹ skipped 2`.
3. passed — root frame first state refused with fewer than two readings (message says what a reading is), accepted with two, child without readings accepted. command: the unit recipe run; exit code 0; cases: 2, 3, 4. tail: `ℹ pass 919`, `ℹ fail 0`, `ℹ skipped 2`.
4. passed — `answer` without a surprise accepted; resume message and `line.md` show no Surprise line. command: the unit recipe run; exit code 0; cases: 8, 9. tail: `ℹ pass 919`, `ℹ fail 0`, `ℹ skipped 2`.
5. passed — metrics count surprise only when given; `behaviour:` line reports readings frames. command: the unit recipe run; exit code 0; cases: 11. tail: `ℹ pass 919`, `ℹ fail 0`, `ℹ skipped 2`.
6. pending — `DESCENT_SPEC.md` and `HARNESS_SPEC.md` describe readings and the optional surprise. owner: controller. reason: prose content of the two specs; no command shows that the descriptions are correct. Not run.
7. passed — the harness test suite passes. command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` in anthill-harness/ (the unit recipe run); exit code 0. tail: `ℹ tests 921`, `ℹ pass 919`, `ℹ fail 0`, `ℹ skipped 2`.

## Commits

From api.md: a39257d

From tests.md: See git log (ANT-118: tests).

## Log
- 2026-12-23T18:48:20Z new by worker:46e4689d
- 2026-12-23T18:48:20Z reporter: worker → supervisor
- 2026-12-23T18:48:28Z plan research=none spec=brief test=unit acceptance by worker:46e4689d
- 2026-12-23T18:48:28Z claim (from new) by task-loop:ANT-118 (session 46e4689d…)
- 2026-12-23T18:48:37Z stage explore by task-loop:ANT-118
- 2026-12-23T18:48:59Z stage spec by task-loop:ANT-118
- 2026-12-23T18:49:15Z stage implement by task-loop:ANT-118
- 2026-12-23T18:50:20Z stage write-tests by task-loop:ANT-118
- 2026-12-23T18:51:20Z stage run-tests by task-loop:ANT-118
- 2026-12-23T18:52:20Z stage write-tests by task-loop:ANT-118
- 2026-12-23T18:52:46Z stage run-tests by task-loop:ANT-118
- 2026-12-23T18:53:40Z stage deliver by task-loop:ANT-118
- 2026-12-23T18:53:40Z deliver by task-loop:ANT-118
- 2026-12-23T18:53:44Z close --done by worker:46e4689d: Delivered by the task loop (919 tests pass); controller checked both specs describe readings and the optional surprise

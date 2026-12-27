---
title: 'Harness: drop the how field on descend (no effect in bh-foes1)'
value: The frame prompt and tools carry only instructions that change behaviour
status: done
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: brief
test: [unit]
hint: framework
created-at: "2026-12-27T18:59:36Z"
claimed-at: "2026-12-27T18:59:42Z"
claimed-by: task-loop:ANT-137
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
delivered-at: "2026-12-27T19:03:15Z"
closed-at: "2026-12-27T19:03:21Z"
---

## Description
Decision by the user (2026-12-27) after run bh-foes1: drop the "whose the how is" step added by ANT-135, because it had no effect. In that run all 44 descents said `how: child`, none `settled`; the two settled-how questions both ended in `how: child`; there were still zero trials (record: `anthill-harness/analysis/2026-12-27-bh-foes1.md`). The user's rule: keep only instructions that have an effect or outcome.

Remove, in `anthill-harness/`:
- the `how` parameter of `descend` (`src/core/tools/question-tools.ts`), its validation and its description text;
- the child-head sections "The how is yours: look, try and compare before you build" / "The how is settled: build it, and come back if it does not hold" (`src/core/engine/render.ts`);
- the settled-how refusal/question (`throttle.ts` / `stack-engine.ts`, wherever ANT-135 put it);
- the `how:` and settled-how counts in metrics;
- the `how` bullet in FRAME_PROMPT.md part B and the matching text in `src/core/engine/prompts.ts`;
- in CONCEPTS.md §2: the "fifth thing a descent says (whose the how is)" and the settled-how question. Add one short finding to §5 (or a "tried and dropped" note in §6) saying the step was tried in bh-foes1 and dropped, with the counts above.
- tests added or changed for ANT-135, so the suite passes without the field.

Keep: the three layers of a want (what / how it should work / how it is built), "a descent hands down the problem, not the solution", "expects stated loosely as what the result will do", and the child-head wording that the parent's expectation is a guess and the bar a level. Those showed an effect.

The ANT-135 commits on main (bdb68f7, dc1ec71 and earlier ones with "ANT-135" in the subject) show exactly what was added. Do not touch `src/core/inspect/*`, `web/inspector/*`, `INSPECTOR_SPEC.md`, `test/inspect.test.ts` (someone else's uncommitted work in the main checkout).

## Acceptance
- `descend` has no `how` parameter; a call that passes one is rejected or ignored by the schema, and no frame head mentions whose the how is.
- No settled-how question or refusal remains in the engine; metrics print no `how:` or settled-how counts.
- CONCEPTS.md, FRAME_PROMPT.md and the built prompt agree: none describes the `how` field; CONCEPTS records that it was tried and dropped. The three-layer paragraph is still present in all three.
- `npm test` and the typecheck pass in `anthill-harness/`.

## Triage

## Plan

## Evidence
**2026-12-27T19:03:15Z** — task-loop:ANT-137
.anthill/backlog/work/ANT-137/evidence.md: tests pass, acceptance 4 passed
# Evidence — ANT-137

Path: tested

## Build gate (implementer, api.md)
`cd anthill-harness && npm run typecheck`: exit 2. Only errors in test/descent.test.ts (12) and test/descent-engine.test.ts (5): removed `how`/`settledHowAsked` properties; the test-writer repairs them.
## Compile gate (test-writer, tests.md)
`cd anthill-harness && npm run typecheck` — exit 0; last lines: `> tsc --noEmit` (no errors).
## Tests (test-writer, tests.md)
### Cases
1. no-how T1 (descent.test.ts): descend schema has no `how` key; a descend without how succeeds; a passed `how` is ignored and not stored in the intent -> Acceptance 1.
2. no-how T2 (descent.test.ts): renderDescentHead has no "The how is" / "whose the how" section -> Acceptance 1.
3. no-how T3 (descent.test.ts): questions prompt names no `how: child|settled` and keeps "hand down the problem, not the solution" -> Acceptance 3 (three-layer/prompt part).
4. no-how E1 (descent-engine.test.ts): engine run with a how-less descent; child head has no how section; descent record has no `how` -> Acceptance 1, 2.
5. no-how E2 (descent-engine.test.ts): a passed `how` is ignored; metrics output has no `how:` / settled-how counts -> Acceptance 2.
Repair: removed the ANT-135 how sections (T1-T6, E1-E5) and `how: 'child'` defaults in descendArgs and the openai-engine/cli fixtures; no remaining assertion changed.
Not covered by tests (docs): CONCEPTS/FRAME_PROMPT agreement and the dropped note (Acceptance 3 docs part) are checked by grep, per spec.

### Files
- anthill-harness/test/descent.test.ts
- anthill-harness/test/descent-engine.test.ts
- anthill-harness/test/openai-engine.test.ts
- anthill-harness/test/cli.test.ts

### Recipe
unit: bindings recipe `anthill-harness/`: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (no arguments, full run).

## Test results (test-runner: your own Result line and Runs section)
Result: pass


- unit: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (cwd anthill-harness, worktree task-loop-ANT-137) — exit code 0 — passed 1115, failed 0, skipped 2 (1117 tests)

## Acceptance checks (test-runner, test-report.md)

1. passed — `descend` has no `how` parameter; no frame head mentions whose the how is.
   command: npm test (unit recipe run); cases 1, 2, 4; exit code 0; grep of src for "whose the how" / "the how is" found no match
2. passed — No settled-how question or refusal remains; metrics print no `how:` or settled-how counts.
   command: npm test (unit recipe run); cases 4, 5; exit code 0; grep of anthill-harness/src for "how:" metrics and "settled-how" found no match
3. passed — CONCEPTS.md, FRAME_PROMPT.md and the built prompt agree; CONCEPTS records the drop; three-layer paragraph present in all three.
   command: grep -n "tried and dropped" anthill-harness/CONCEPTS.md; grep -n "A want has three layers" anthill-harness/CONCEPTS.md anthill-harness/FRAME_PROMPT.md anthill-harness/src/core/engine/prompts.ts; exit code 0; cases 3 (prompt part, recipe run)
   tail: CONCEPTS.md:327-330 "A `how` field on `descend` ... was tried and dropped. In bh-foes1 it had no effect"; CONCEPTS.md:175, FRAME_PROMPT.md:120, prompts.ts:204 carry the three-layer paragraph
4. passed — `npm test` and the typecheck pass in `anthill-harness/`.
   command: npm test (recipe run, exit 0, 1115 passed, 0 failed); npm run typecheck (exit 0)
   tail: > anthill-harness@0.0.0 typecheck > tsc --noEmit  

## Commits (from api.md and tests.md)
### api.md
708810a

### tests.md
61059fa

## Log
- 2026-12-27T18:59:36Z new by worker:46e4689d
- 2026-12-27T18:59:36Z plan research=none spec=brief test=unit acceptance by worker:46e4689d
- 2026-12-27T18:59:42Z claim (from new) by task-loop:ANT-137 (session 46e4689d…)
- 2026-12-27T18:59:53Z stage explore by task-loop:ANT-137
- 2026-12-27T19:00:19Z stage spec by task-loop:ANT-137
- 2026-12-27T19:00:33Z stage implement by task-loop:ANT-137
- 2026-12-27T19:01:23Z stage write-tests by task-loop:ANT-137
- 2026-12-27T19:02:09Z stage run-tests by task-loop:ANT-137
- 2026-12-27T19:03:15Z stage deliver by task-loop:ANT-137
- 2026-12-27T19:03:15Z deliver by task-loop:ANT-137
- 2026-12-27T19:03:21Z close --done by worker:46e4689d: how field dropped from descend; 1115 pass; on branch task-loop-ANT-137, merge to main after run bh-melee1 ends

---
title: 'Harness: descend says whose the how is; a settled how with nothing looked at is questioned once'
value: 'Designs stop travelling down as if settled: the child is told when the how is its own to find, and a frame is asked once how it settled one'
status: done
dispatch: proposed
priority: normal
reporter: user
research: none
spec: brief
test: [unit]
hint: framework
created-at: "2026-12-26T10:41:41Z"
claimed-at: "2026-12-26T10:41:41Z"
claimed-by: task-loop:ANT-135
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
delivered-at: "2026-12-26T11:05:22Z"
closed-at: "2026-12-26T11:05:56Z"
---

## Description
Agreed with the user 2026-12-26. Concept: anthill-harness/CONCEPTS.md §2 "Descend" (the fifth thing a descent says: whose the how is) and the paragraph on the three layers of a want; tool text: anthill-harness/FRAME_PROMPT.md part B, last bullet. Evidence that prompt wording alone did not work: analysis/2026-12-25-bh-ui1-ui2.md and analysis/2026-12-26-bh-coop1.md (zero trials; designs written into bets and copied by the children).

Build, in questions mode (src/core/tools/question-tools.ts descendTool, src/core/engine/render.ts renderDescentHead, src/core/store/frame-store.ts, src/core/engine/prompts.ts tool list, src/core/engine/metrics.ts, line log, DESCENT_SPEC.md, HARNESS_SPEC.md):

1. `descend` gains `how`: 'child' | 'settled'. Required for a descent that may change things and is not a trial (rivals). Not asked of read-only descents (from/readOnly as the code has it) or trials. Missing -> refused with: "Say whose the how is: how: child (the child finds how it should work) or how: settled (you have settled it)." This refusal repeats until given (it is a required field, not a once-question).
2. The child's head (renderDescentHead) carries a section after "What it is for": for child: "## The how is yours\nHow this should work is yours to find: look, try and compare before you build. What <parent> expects is its guess." For settled: "## The how is settled\n<parent> has settled how this should work: build it, and come back if it does not hold."
3. Once per frame (flag on the frame record, like compareAsked / rowOneAsked): a `how: settled` descent from a frame that has held no trial and has had no read-only child answer is refused with exactly: "You hand down a how as settled. A how is settled when it was seen, tried or compared, or is plain. Nothing in this frame was looked at for it. Hold a trial, hand the how to the child (how: child), or descend again saying in compared why it is plain." The repeat (same or changed descent) goes through. Order with the existing questions: row-of-one first, then this, then compared; one refusal per call.
4. The descent record and line.md carry `How: child|settled`. Metrics `behaviour:` line gains "how: child <n>, settled <m>; settled-how questions <a> (<t> then a trial, <c> then how: child, <k> kept)". Classify what followed by the frame's next successful descend/trial.
5. Prompt tool list (questionsSystem "Your tools") and the descend tool description mention `how` in the words of FRAME_PROMPT part B. Inspector types may carry the field through if descents are typed there; do not touch web/inspector (someone else has uncommitted work there in the main checkout).
6. Existing tests and fixtures that descend without `how` are updated (add how: 'child' unless the test is about the question).

Tests: missing how refused; child head text for both; the once-question fires only without a trial or read-only answer, and not twice; ordering with row-of-one and compared; trials and read-only descents unaffected; metrics counts; line.md line.

## Acceptance
- A descent that may change things, is not a trial and omits `how` is refused with the "Say whose the how is" text, every time until given.
- The child head carries "## The how is yours" for how: child and "## The how is settled" for how: settled, after "What it is for".
- A `how: settled` descent from a frame with no trial and no read-only answer is refused once with the exact settled-how text; the repeat goes through; order is row-of-one, settled-how, compared.
- Trials and read-only descents are not asked for `how` nor questioned; the descent record and line.md carry `How:`.
- The metrics `behaviour:` line reports how counts and settled-how question outcomes (trial, child, kept).
- Typecheck and the harness unit suite pass.

## Triage

## Plan
**2026-12-26T10:42:27Z** — task-loop:ANT-135
Approach: add `how` to descendTool (required unless read-only/trial), a once-per-frame flag (like rowOneAsked) for the settled-how question, a head section in renderDescentHead, How on the descent record/line.md, metrics counters classified by the frame's next descend/trial.
Look at: anthill-harness/src/core/tools/question-tools.ts, engine/render.ts, store/frame-store.ts, engine/stack-engine.ts, engine/prompts.ts, engine/metrics.ts, engine/line-log.ts, DESCENT_SPEC.md, HARNESS_SPEC.md; tests descent, descent-engine, metrics, render, cli.
Validation: unit (npm test, typecheck) per bindings; tests for missing how, both head texts, once-question conditions and ordering, trial/read-only unaffected, metrics, line.md. Existing fixtures get how: 'child'. No web/inspector edits.
Open questions: none

## Evidence
**2026-12-26T11:05:22Z** — task-loop:ANT-135
.anthill/backlog/work/ANT-135/evidence.md: tests pass, acceptance 6 passed
# Evidence — ANT-135

Path: tested

## Build gate (implementer, api.md)
`npm run typecheck` in anthill-harness, exit 0 (tsc --noEmit, no output).
## Compile gate (test-writer, tests.md)
`npm run typecheck` in anthill-harness: exit 0 (tsc --noEmit, no output).

## Tests (test-writer, tests.md)
### Cases
1. how T1 (descent.test.ts): changing descent without how refused with "Say whose the how is" text, three times, then accepted -> Acceptance 1.
2. how T2: how child/settled recorded in intent; invalid value rejected by the descend tool schema -> Acceptance 1, spec Design.
3. how T3: descend schema names `how` -> spec (tool description/schema).
4. how T4: trial not asked, trial given how refused, read-only not asked and stores none -> Acceptance 4.
5. settled-how T1: settled from a frame with nothing looked at refused once with exact text, flag set, repeat passes -> Acceptance 3.
6. settled-how T2: how child never questioned -> Acceptance 3.
7. settled-how T3: not asked with a trial held or a read-only child answer; a changing child does not count -> Acceptance 3, 4.
8. settled-how T4: read-only descent never questioned -> Acceptance 4.
9. settled-how T5: order row-of-one, settled-how, compared; one refusal per call -> Acceptance 3.
10. settled-how T6: missing how refused before once-questions, sets no flag -> Acceptance 1, 3.
11. how T5: renderDescentHead "## The how is yours" / "## The how is settled" after "What it is for", none when absent -> Acceptance 2.
12. how T6: questions prompt tool list names how/child/settled -> spec (prompt).
13. how E1 (descent-engine.test.ts): descent record, event and line.md carry How; read-only carries none -> Acceptance 4.
14. how E2: child heads through the engine say yours / settled -> Acceptance 2.
15. how E3: behaviour line how counts -> Acceptance 5.
16. how E4: question then trial counted -> Acceptance 5.
17. how E5: question then how: child, question then kept counted; flag on frame record -> Acceptance 5, 3.
18. Fixtures updated with how: 'child' (descendArgs helpers in descent.test.ts and descent-engine.test.ts, cli.test.ts, inspect-fixture.ts, openai-engine.test.ts); read-only helper calls carry none.

### Files
- anthill-harness/test/descent.test.ts
- anthill-harness/test/descent-engine.test.ts
- anthill-harness/test/cli.test.ts
- anthill-harness/test/inspect-fixture.ts
- anthill-harness/test/openai-engine.test.ts

### Recipe
unit: anthill-harness `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (no arguments, full suite).

## Test results (test-runner)
Result: pass

### Runs
- unit: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` in anthill-harness (CHECKOUT /Users/max/code/anthill/.anthill/worktrees/task-loop-ANT-135), exit code 0. Counts: passed 1127, failed 0, skipped 2 (tests 1129).
- typecheck (compile gate, acceptance line 6): `npm run typecheck` in anthill-harness, exit code 0, no output beyond the tsc invocation.

## Acceptance checks (test-runner, test-report.md)
1. passed — A descent that may change things, is not a trial and omits `how` is refused with the "Say whose the how is" text, every time until given.
   command: `npm test` (unit recipe run); exit code 0; cases 1, 2, 10. Last lines: "ℹ pass 1127", "ℹ fail 0".
2. passed — The child head carries "## The how is yours" for how: child and "## The how is settled" for how: settled, after "What it is for".
   command: `npm test` (unit recipe run); exit code 0; cases 11, 14.
3. passed — A `how: settled` descent from a frame with no trial and no read-only answer is refused once with the exact settled-how text; the repeat goes through; order is row-of-one, settled-how, compared.
   command: `npm test` (unit recipe run); exit code 0; cases 5, 6, 7, 9, 10, 17.
4. passed — Trials and read-only descents are not asked for `how` nor questioned; the descent record and line.md carry `How:`.
   command: `npm test` (unit recipe run); exit code 0; cases 4, 7, 8, 13.
5. passed — The metrics `behaviour:` line reports how counts and settled-how question outcomes (trial, child, kept).
   command: `npm test` (unit recipe run); exit code 0; cases 15, 16, 17.
6. passed — Typecheck and the harness unit suite pass.
   command: `npm run typecheck` (exit 0); the unit suite is the recipe run above (exit 0).

## Commits (from api.md and tests.md)
### api.md
37bad25

### tests.md
See git log on task-loop-ANT-135 (commit message "ANT-135: tests for how and the settled-how question ...").

## Log
- 2026-12-26T10:41:41Z new by worker:46e4689d
- 2026-12-26T10:41:41Z plan research=none spec=brief test=unit by worker:46e4689d
- 2026-12-26T10:41:41Z claim (from new) by task-loop:ANT-135 (session 46e4689d…)
- 2026-12-26T10:41:48Z stage explore by task-loop:ANT-135
- 2026-12-26T10:42:16Z stage plan by task-loop:ANT-135
- 2026-12-26T10:42:27Z plan note acceptance by task-loop:ANT-135
- 2026-12-26T10:42:27Z stage spec by task-loop:ANT-135
- 2026-12-26T10:42:31Z stage implement by task-loop:ANT-135
- 2026-12-26T10:43:40Z stage write-tests by task-loop:ANT-135
- 2026-12-26T10:45:41Z stage run-tests by task-loop:ANT-135
- 2026-12-26T10:46:48Z stage write-tests by task-loop:ANT-135
- 2026-12-26T10:47:07Z stage run-tests by task-loop:ANT-135
- 2026-12-26T10:48:12Z stage write-tests by task-loop:ANT-135
- 2026-12-26T10:48:27Z stage run-tests by task-loop:ANT-135
- 2026-12-26T11:05:22Z stage deliver by task-loop:ANT-135
- 2026-12-26T11:05:22Z deliver by task-loop:ANT-135
- 2026-12-26T11:05:56Z close --done by worker:46e4689d: descend carries how: child|settled; settled-how question; merged, suite 1127 pass on main

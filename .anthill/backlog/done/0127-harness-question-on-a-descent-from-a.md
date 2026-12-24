---
title: 'Harness: question on a descent from a row of one; compared question counts what already exists'
summary: Two small forcing steps in descend plus the prompt text for them, following FRAME_PROMPT.md
value: Stops levels that only pass their job down (cost with no judgement) and makes a frame look for what exists before building beside it
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: brief
test: [unit]
hint: framework
created-at: "2026-12-24T14:29:26Z"
claimed-at: "2026-12-24T14:29:34Z"
claimed-by: task-loop:ANT-127
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
delivered-at: "2026-12-24T14:42:50Z"
closed-at: "2026-12-24T14:42:50Z"
---

## Description
Run bh-solo2 (record `anthill-harness/analysis/2026-12-24-bh-solo2.md`; line at `~/code/harness-runs/bh-solo2/logs/*/line.md`, lines 29-56 and 144-213) showed two things the user asked to have addressed on 2026-12-24.

1. Pass-through levels. Three times a frame whose row held one bet descended on it within seconds, with no tool calls of its own (F-0002 to F-0003; F-0004 to F-0005 to F-0006). The prompt line "If you would hand your whole want down unchanged, do the work yourself" did not stop it.
2. Reinvention. A level built companion orders beside a command system the game already had; the scout had searched under its own name for the idea.

The ideas and words are agreed and already written by hand in `anthill-harness/CONCEPTS.md` (§2 "The bet", "Descend"; §5; §6 item 0) and `anthill-harness/FRAME_PROMPT.md` (part A: the paragraph "Before you make something new, look for what is already there" after "Look first", and the reworded end of "Do it yourself or descend"; part B: the two new bullets before "The child's first message shows"). Those two files are the source and are not to be reworded.

What to change in `anthill-harness/`:
- `src/core/engine/prompts.ts` (`questionsSystem`): carry the two changed passages of FRAME_PROMPT.md part A, same words, same positions.
- `src/core/tools/question-tools.ts`: (a) the refusal question on the first changing descent becomes "… what did you compare this way against, counting what is already there that does something like it? …" and the `compared` description says the same; (b) a `descend` without `rivals`, by a frame whose stated row holds exactly one bet whose standing is not dead, is refused once per frame with the question from FRAME_PROMPT.md part B (it sends the whole want down; do the work yourself, or lay out what else you could do; descend again if you still mean it). The next descend by that frame goes through, also when the row still holds one bet. The flag lives where `compareAsked` lives. When both questions would apply to one call, ask the row-of-one question first and the compared question on the next call.
- Records and metrics: the refusal is recorded like the compared refusal is; the `behaviour:` line of `harness metrics` gains a count of how often the row-of-one question was asked and how often that frame descended afterwards.
- `DESCENT_SPEC.md` and `HARNESS_SPEC.md`: brought in line.
- Existing tests that descend from a row of one are adjusted (a second bet on the row, or the second attempt), not deleted.

## Acceptance
- `questionsSystem` contains the paragraph starting "**Before you make something new, look for what is already there.**" word for word as in FRAME_PROMPT.md part A, placed after "Look first" and before "Lay out what the want could mean", and the "Do it yourself or descend" paragraph ends with the row-of-one sentences of FRAME_PROMPT.md.
- A frame that stated a row of one live bet and calls descend without rivals gets a refusal whose text says the whole want is being sent down; the same call repeated succeeds.
- A frame whose row holds two live bets, and a descend with rivals, get no such refusal.
- A row of one live bet plus dead bets counts as a row of one.
- The first changing descent without `compared` is refused with a question containing "what is already there".
- `harness metrics` prints, on the `behaviour:` line, the number of row-of-one questions asked and the number followed by a descent.
- `npm run typecheck` and `npm test` pass in `anthill-harness/`.
- DESCENT_SPEC.md and HARNESS_SPEC.md each describe the row-of-one question.

## Triage

## Plan

## Evidence
**2026-12-24T14:42:50Z** — task-loop:ANT-127
.anthill/backlog/work/ANT-127/evidence.md: tests pass, acceptance 8 passed
# Evidence — ANT-127

Path: tested

## Build gate (implementer, api.md)
`npm run typecheck` in anthill-harness: exit 0 (tsc --noEmit).
## Compile gate (test-writer, tests.md)
`npm run typecheck` in anthill-harness: exit 0 (tsc --noEmit, no output after the script banner).
## Tests (test-writer, tests.md)
### Cases
1. row-of-one T1: one live bet, descend without rivals refused once with the whole-want text, repeat succeeds -> acceptance line 2.
2. row-of-one T2: two live bets, and a descend with rivals, get no refusal -> acceptance line 3.
3. row-of-one T3: one live bet plus dead bets is a row of one -> acceptance line 4.
4. row-of-one T4: read-only descent from a row of one asked once (api edge case).
5. row-of-one T5: row-of-one question comes before the compared question; compared follows with "what is already there" -> spec Design order, acceptance line 5.
6. compared T3b: first changing descent without compared refused with "what is already there" -> acceptance line 5.
7. questionsSystem T9: new paragraph verbatim after "Look first" and before "Lay out what the want could mean"; row-of-one ending verbatim -> acceptance line 1.
8. metrics (descent-engine): behaviour line shows row-of-one questions asked and followed-by-descent counts, both followed and not followed -> acceptance line 6.

### Files
- anthill-harness/test/descent.test.ts
- anthill-harness/test/descent-engine.test.ts

### Recipe
unit: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` in anthill-harness, no arguments (runs in full).

## Test results (test-runner)
Result: pass

### Runs
- unit | `PATH="$HOME/.local/node/current/bin:$PATH" npm test` in anthill-harness (no arguments) | exit 0 | passed 1020 | failed 0 | skipped 2 (1022 tests, 0 todo)

## Acceptance checks (test-runner, test-report.md)
1. passed — questionsSystem paragraph and row-of-one ending. command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run) | exit 0 | cases 7 | tail:
ℹ skipped 2
ℹ todo 0
ℹ duration_ms 16873.362541
2. passed — row-of-one refusal, repeat succeeds. command: recipe run | exit 0 | cases 1 | tail: as above
3. passed — two live bets, descend with rivals, no refusal. command: recipe run | exit 0 | cases 2 | tail: as above
4. passed — row of one plus dead bets counts as a row of one. command: recipe run | exit 0 | cases 3 | tail: as above
5. passed — first changing descent without compared refused with "what is already there". command: recipe run | exit 0 | cases 5, 6 | tail: as above
6. passed — harness metrics behaviour line counts row-of-one questions. command: recipe run | exit 0 | cases 8 | tail: as above
7. passed — npm run typecheck (exit 0) and npm test (recipe run, exit 0). command: `npm run typecheck` in anthill-harness | exit 0 | cases none | tail:
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
8. passed — DESCENT_SPEC.md and HARNESS_SPEC.md describe the row-of-one question. command: `grep -n "row of one\|row-of-one" DESCENT_SPEC.md HARNESS_SPEC.md` | exit 0 | cases none | tail:
DESCENT_SPEC.md:81:not count) is refused once (`rowOneAsked`), and only when it is the frame's first descent (`descended` unset: no descent or trial sent yet), with the row-of-one question: this sends the
DESCENT_SPEC.md:85:something like it. The `behaviour:` line counts row-of-one questions asked and those followed by a
HARNESS_SPEC.md:1218:  <nothing> nothing; row-of-one questions <a> (<d> followed by a descent)`.

## Commits (from api.md and tests.md)
### api.md
8428211

### tests.md
See git log for "ANT-127: tests".

## Log
- 2026-12-24T14:29:26Z new by worker:46e4689d
- 2026-12-24T14:29:26Z reporter: worker → supervisor
- 2026-12-24T14:29:34Z plan research=none spec=brief test=unit acceptance by worker:46e4689d
- 2026-12-24T14:29:34Z claim (from new) by task-loop:ANT-127 (session 46e4689d…)
- 2026-12-24T14:29:44Z stage explore by task-loop:ANT-127
- 2026-12-24T14:30:05Z stage spec by task-loop:ANT-127
- 2026-12-24T14:30:20Z stage implement by task-loop:ANT-127
- 2026-12-24T14:31:43Z stage write-tests by task-loop:ANT-127
- 2026-12-24T14:34:36Z stage run-tests by task-loop:ANT-127
- 2026-12-24T14:35:52Z stage implement by task-loop:ANT-127
- 2026-12-24T14:41:42Z work --clear test-report by worker:46e4689d
- 2026-12-24T14:41:54Z stage run-tests by task-loop:ANT-127
- 2026-12-24T14:42:50Z stage deliver by task-loop:ANT-127
- 2026-12-24T14:42:50Z deliver by task-loop:ANT-127
- 2026-12-24T14:42:50Z close --done by worker:46e4689d: Row-of-one question on a first descent, compared question counts what exists, prompt paragraph; 1020 tests pass

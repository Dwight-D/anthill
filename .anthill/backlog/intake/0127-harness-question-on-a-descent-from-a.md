---
title: 'Harness: question on a descent from a row of one; compared question counts what already exists'
summary: Two small forcing steps in descend plus the prompt text for them, following FRAME_PROMPT.md
value: Stops levels that only pass their job down (cost with no judgement) and makes a frame look for what exists before building beside it
status: in-progress
stage: implement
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

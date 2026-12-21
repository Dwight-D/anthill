---
title: 'Harness: lazy descent and no head turn for step frames'
value: Small goals run as one frame at near plain-Claude-Code cost; one request less per step
status: done
dispatch: proposed
priority: high
reporter: supervisor
research: none
spec: full
test: [unit]
source: anthill-harness/DECISIONS.md
hint: cli
created-at: "2026-12-21T08:48:50Z"
claimed-at: "2026-12-21T09:13:21Z"
claimed-by: task-loop:ANT-92
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T09:31:00Z"
closed-at: "2026-12-21T09:40:20Z"
---

## Description
Decisions D4 and D5 in anthill-harness/DECISIONS.md (user approved 2026-12-21). D4 lazy descent: the first frame surveys and then does the work itself; it pushes a step only when the remaining work would exceed a context threshold (config, around 40-50% of the cap), is separable enough to hand off, or suits a cheaper tier. A small goal becomes one frame with no pushes. The engine shows each frame its current context use (tokens and % of cap) so it can decide. The user's objective: cost efficiency with output quality and preserved context; delegation has no value in itself; a strong model doing work itself is right when the work needs that reasoning and its context is small. Keep eager descent available behind a config switch so runs can compare. D5: drop the no-tools head turn for step frames (the parent's brief, criteria and then are the contract); keep it for the root. The step's anchor becomes its first assistant message; verify with the SDK that resumeSessionAt + forkSession accept that point (provider seam test). Update prompts (FRAME_SYSTEM, HEAD_TURN_SUFFIX), demo checks that assume pushes, and DECISIONS.md D4/D5 to "in force".

## Acceptance
- With config `descent` = `lazy` (the new default), the first frame below the charter surveys and then works the goal itself; FRAME_SYSTEM tells it to push a step only when the remaining work would exceed a context threshold (config `descent.pushAtFraction`, default 0.45 of the cap), is separable enough to hand off, or suits a cheaper tier without meaningful quality loss, and states the objective: cost efficiency with output quality and preserved context, delegation has no value in itself. `descent` = `eager` keeps today's plan-and-push prompt text.
- Every frame sees its current context use (tokens and percent of its cap) in each cycle's opening message, so the push decision has the number.
- Step frames (kind `step`) have no head turn: the parent's brief, criteria and then form the step's contract, and the step's anchor is its first assistant message of the first cycle; later cycles fork from that anchor as today. The root keeps its head turn. A config switch (`stepHeadTurn`, default false) restores the head turn for steps.
- The Claude adapter forks from an anchor that is the step's first assistant message (resumeSessionAt + forkSession); a provider test with a scripted SDK stream covers it, and the rendered-prefix fallback still works.
- The demo checks (demo/run-demo.ts) accept a run with no pushes when the goal fits one frame, and still check task, commit and judge invariants when pushes happen.
- HARNESS_SPEC.md documents lazy descent, the context display, the step anchor and both switches; anthill-harness/DECISIONS.md D4 and D5 are marked in force with the switch names.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`, with tests for both descent modes' prompt text, the context display, a step with no head turn and its anchor, and the stepHeadTurn switch.
- [controller] A small live goal finishes in one frame with no pushes, and the demo plan passes with lazy descent; both runs' metrics are recorded.

## Triage

## Plan

## Evidence
**2026-12-21T09:31:00Z** — task-loop:ANT-92
.anthill/backlog/work/ANT-92/evidence.md: tests pass, acceptance 7 passed, 1 pending (controller: 1)
# Evidence — ANT-92

Path: tested

## Build gate (implementer, api.md)

Command: `npm run typecheck` (in `anthill-harness/`)
Exit code: 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Compile gate (test-writer, tests.md)

Command: `npm run typecheck` (in anthill-harness/)
Exit code: 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Tests (test-writer, tests.md)

### Cases

Config (test/config.test.ts)
1. descent and stepHeadTurn defaults -> acceptance 1, 3.
2. flags merge descent.mode / stepHeadTurn -> acceptance 1, 3 (switches).
3. bad mode, fraction outside (0,1), unknown keys, non-boolean stepHeadTurn rejected -> strict config.
4. withDefaults completes an old snapshot -> api Interfaces (Config).

Prompts and render (test/render.test.ts)
5. Budget first line `Context use: n of cap tokens (p%)` -> acceptance 2.
6. Step with no anchor shows the parent's anchor context -> acceptance 2, api renderCycle.
7. Push threshold line under lazy (floor(cap*fraction)), absent under eager; follows pushAtFraction -> acceptance 1, 2.
8. Root first-cycle instruction: lazy "Create the tasks ... then work them.", eager keeps planning text -> acceptance 1.
9. frameSystemLazy: objective sentences, "about <pct>% of the cap", push_step/judge_step/escalate; FRAME_SYSTEM = lazy(0.45) -> acceptance 1.
10. FRAME_SYSTEM_EAGER keeps plan-and-push, lacks the lazy objective -> acceptance 1 (eager).
11. frameSystem / headTurnSuffix select by mode -> api prompts.

Frame runner / providers
12. RunResult.firstText and firstTextContextTokens (test/frame-runner.test.ts) -> api frame-runner.
13. firstText absent with no text -> api.
14. Fake anchorAt first_assistant addresses the conversation after the first text (test/fake-provider.test.ts) -> acceptance 4.
15. anchorAt end/default addresses the end -> api.
16. first_assistant with no text: no continuation -> api edge case.
17. A fork from the first_assistant anchor sees only the first text -> acceptance 3.
18. EventMapper.firstAssistantUuid skips tool-only, text+tool, empty-text and subagent messages (test/claude-pure.test.ts) -> acceptance 4.
19. Scripted SDK stream -> firstAssistantUuid -> captureAnchorAt -> resumeOptions (resume, resumeSessionAt, forkSession) -> acceptance 4.
20. captureAnchorAt undefined when the chain lacks the uuid (prefix fallback) -> acceptance 4.

Engine (test/stack-engine.test.ts; BASE now pins eager + stepHeadTurn true so existing tests keep their behavior)
21. Lazy root works the goal with no push; task_update done is committed at cycle end with evidence -> instructions (task commits), acceptance 1, 5.
22. Requests carry the lazy system + lazy head suffix (root, steps with head turn); eager carries FRAME_SYSTEM_EAGER and HEAD_TURN_SUFFIX -> acceptance 1, 7.
23. pushAtFraction reaches every frame's system prompt -> acceptance 1.
24. Cycle messages show Context use and Push threshold -> acceptance 2.
25. Lazy root first cycle instruction in the engine -> acceptance 1.
26. Headless step: single request, parent's continuation, anchorAt first_assistant, brief + cycle in one message, no suffix, anchor at the first text, approach.md, anchor event -> acceptance 3, 4.
27. Headless step on a non-native provider: prefix, cycle message as append -> api engine, acceptance 3.
28. Step whose first message is a tool call: anchor without continuation -> api edge case.
29. Rejected parent continuation on the first cycle reruns from the prefix -> api edge case.
30. stepHeadTurn true: step has head turn (maxTurns 1, suffix) and a separate cycle -> acceptance 3, 7.
31. Root keeps its head turn when stepHeadTurn is false -> acceptance 3.

### Files
- anthill-harness/test/config.test.ts
- anthill-harness/test/render.test.ts (withDeps gained an optional config parameter)
- anthill-harness/test/frame-runner.test.ts
- anthill-harness/test/fake-provider.test.ts
- anthill-harness/test/claude-pure.test.ts
- anthill-harness/test/stack-engine.test.ts (BASE pins `descent` eager and `stepHeadTurn` true; new tests use LAZY / LAZY_HEAD)

### Recipe
Mode `unit`: bindings recipe `anthill-harness/`: `npm test` (runs in full, no arguments).

## Test results (test-runner)

Result: pass

## Runs

- Recipe `unit` / `anthill-harness/`: `npm test` (cwd `anthill-harness/`), exit code 0. Passed 667, failed 0, skipped 1 (of 668 tests). The skipped test is `live smoke` (gated on `HARNESS_LIVE`, not covering any acceptance line).

## Acceptance checks (test-runner, test-report.md)

1. passed. Cases 7, 8, 9, 10, 21, 22, 23, 25 all passed in the `npm test` run. Command: `npm test` (recipe run). Exit code 0. Cases: 7, 8, 9, 10, 21, 22, 23, 25.
2. passed. Cases 5, 6, 7, 24 all passed in the `npm test` run. Command: `npm test` (recipe run). Exit code 0. Cases: 5, 6, 7, 24.
3. passed. Cases 17, 26, 27, 30, 31 all passed in the `npm test` run. Command: `npm test` (recipe run). Exit code 0. Cases: 17, 26, 27, 30, 31.
4. passed. Cases 14, 18, 19, 20, 26 all passed in the `npm test` run. Command: `npm test` (recipe run). Exit code 0. Cases: 14, 18, 19, 20, 26.
5. passed. Case 21 passed in the `npm test` run. Command: `npm test` (recipe run). Exit code 0. Cases: 21.
6. passed. Documentation present in HARNESS_SPEC.md (lazy descent, step anchor, stepHeadTurn switch, descent.mode; 76 matching lines) and DECISIONS.md (D4 and D5 marked "In force" with `descent.mode`, `descent.pushAtFraction`, `stepHeadTurn`). Command: `grep -n -E 'descent|lazy|stepHeadTurn|anchor' anthill-harness/HARNESS_SPEC.md; grep -n -E 'D4|D5|in force|stepHeadTurn|pushAtFraction' anthill-harness/DECISIONS.md`. Exit code 0.
7. passed. `npm run typecheck` exit 0 (`tsc --noEmit`) and `npm test` exit 0 (667 passed, 0 failed). Command: `npm run typecheck` and `npm test`. Exit code 0 (typecheck), 0 (npm test). Cases: 22, 30.
8. pending. Owner: controller. Reason: `[controller]` line (live goal run and demo plan run; not run by the test-runner).

## Commits

6c8222a
11ab9fc
4479025 (fix round 1: case 26 asserts no assistant tool-call message instead of searching the whole conversation)

## Log
- 2026-12-21T08:48:50Z new by worker:01dcc8f6
- 2026-12-21T09:13:20Z plan research=none spec=full test=unit acceptance by worker:01dcc8f6
- 2026-12-21T09:13:20Z attach context anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-21T09:13:21Z claim (from new) by task-loop:ANT-92 (session 01dcc8f6…)
- 2026-12-21T09:13:37Z stage spec by task-loop:ANT-92
- 2026-12-21T09:13:50Z stage implement by task-loop:ANT-92
- 2026-12-21T09:23:02Z stage write-tests by task-loop:ANT-92
- 2026-12-21T09:26:00Z stage run-tests by task-loop:ANT-92
- 2026-12-21T09:27:52Z stage write-tests by task-loop:ANT-92
- 2026-12-21T09:29:05Z stage run-tests by task-loop:ANT-92
- 2026-12-21T09:31:00Z stage deliver by task-loop:ANT-92
- 2026-12-21T09:31:00Z deliver by task-loop:ANT-92
- 2026-12-21T09:40:20Z close --done by worker:01dcc8f6: Delivered + controller fix (commit on task done). Live: small goal one frame no pushes $0.14/6 req; demo plan 9/9 lazy $0.59/2.4 min/16 req, 5 commits; metrics in E:\Dev\harness-runs\logs92 and logs-demo92

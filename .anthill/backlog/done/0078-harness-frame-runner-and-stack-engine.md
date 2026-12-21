---
title: 'Harness: frame runner and stack engine'
summary: Implement HARNESS_SPEC.md waves W8, W9
value: Delivers waves W8, W9 of the context-stack harness (ANT-74)
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md
spec: anthill-harness/HARNESS_SPEC.md
test: [unit]
source: ANT-74 split
hint: cli
created-at: "2026-12-20T22:55:53Z"
claimed-at: "2026-12-20T23:43:19Z"
claimed-by: task-loop:ANT-78
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T00:00:47Z"
closed-at: "2026-12-21T00:03:15Z"
---

## Description
Part of ANT-74 (context-stack agent harness, TypeScript, `anthill-harness/`). The build contract is `anthill-harness/HARNESS_SPEC.md`; this item implements build waves W8, W9 from its §14 table: the implementation files listed for those waves, to the interfaces, formats and behaviour the spec defines (§3 module layout and import rules, §4 interfaces, and the sections each wave touches), and the tests listed for those waves. The heart of the harness: frame execution, push/pop/rewind, budget handling, per-task commits (§5, §5.9), resume.
Gates: `npm run typecheck` and `npm test` in `anthill-harness/` (see .anthill/task-loop/bindings.md).

## Acceptance
- [controller] Every implementation file HARNESS_SPEC.md §14 lists for waves W8, W9 exists and follows the spec's interfaces and module import rules (§3, §4).
- Every test §14 lists for waves W8, W9 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
- The stack-engine test shows a parent retains exactly its anchor plus one cycle message after a pop (§5.5).

## Triage

## Plan

## Evidence
**2026-12-21T00:00:47Z** — task-loop:ANT-78
.anthill/backlog/work/ANT-78/evidence.md: tests pass, acceptance 2 passed, 1 pending (controller: 1)
# Evidence — ANT-78

Path: tested

## Build gate (implementer, api.md)
Command: `npm run typecheck` in `anthill-harness/`
Exit code: 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Compile gate (test-writer, tests.md)
Command: `npm run typecheck` in `anthill-harness/`
Exit code: 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Tests (test-writer, tests.md)
## Cases
Frame runner (`test/frame-runner.test.ts`; §14 W8, acceptance line 2):
1. usage events logged with frame id; result requests / maxContextTokens / lastText -> W8 "usage -> log".
2. tool_call and tool_result events logged -> api.md FrameRunner events.
3. soft threshold steers the wrap-up text, budget_soft logged once -> W8 "soft steer".
4. soft threshold without steer: harness-tool results end with the wrap-up text -> W8 "soft fallback footer".
5. below soft: no footer, no steer -> W8 (negative case).
6. hard threshold: reason interrupted, budget hard, budget_hard event -> W8 "hard interrupt".
7. usage above cap logs cap_exceeded -> api.md events.
8. outputGuard applied to built-in output, spill event and file -> W8 "outputGuard applied".
9. filesTouched from write/edit (file_path|path), deduplicated, reads excluded -> W8 "filesTouched".
10. provider error turn -> reason error with message -> api.md RunResult.
11. ContinuationRejected rethrown -> api.md.
12. ProviderIntegrityError rethrown, other exception -> reason error -> api.md.
13. interrupt() ends the run in progress; no-op when idle -> api.md FrameRunner.interrupt.
14. budgetLimits agrees with the test's limits (sanity).

Stack engine (`test/stack-engine.test.ts`; §14 W9, acceptance lines 2 and 3):
15. full lifecycle background -> plan -> 3 steps -> done (frames, tasks, plan.md, background.md, report.md, lock released, push/pop/run_start/run_end events with capViolations, one commit per task) -> W9 "full lifecycle".
16. intake: run dir, goal.md verbatim, id slug -> spec 5.1.
17. intake: plan file copied to input.md, goal.md points at it, slug from heading -> spec 5.1 / api edge cases.
18. same-second runs get distinct run dirs -> api edge cases.
19. not a git repo: NotAGitRepo before anything is created -> W9 "not-a-repo startup error".
20. resume refuses a finished run -> api resume.
21. head turn requests (no continuation: prefix + suffix only; with continuation: head + suffix; maxTurns) -> spec 5.4 A.
22. charter.md and root head; rootNext -> root breadcrumb -> W9 "background charter ...".
23. child gets `next`, parent gets `then`; parent retains exactly anchor + one cycle message after a pop -> W9 "rewind retains exactly anchor + cycle message", acceptance line 3 (spec 5.5).
24. overflow auto-summary shown in retry cycle -> W9 "overflow auto-summary + retry".
25. overflow beyond maxConsecutiveOverflows -> overflow outcome, run failed -> spec 5.4 B.
26. nudge cycle -> W9 "nudge".
27. nudges beyond maxNudges -> failed -> spec 5.4 B.
28. max_turns -> exhausted -> spec 5.4 B.
29. provider error retried once; success continues -> spec 5.4 B.
30. two consecutive errors fail the frame/run -> spec 5.4 B.
31. ProviderIntegrityError marks run failed and rethrows -> api throws.
32. escalate + resume --answer (answer required, escalation answered, answer cycle) -> W9 "escalate + resume --answer".
33. interrupt + resume: frame pending, pop kept, verdict gate survives resume -> W9 "kill + resume", "verdict gate survives ... resume".
34. interrupt without pending pop resumes with the "resumed" notice -> api resume.
35. verdict gate survives an overflow retry -> W9.
36. verdict gate refuses complete_step before judge_step -> spec 5.4 B.
37. maxDepth -> W9 "maxDepth".
38. anchor at/above soft: push_step refused -> W9 "anchor-too-large push refusal".
39. maxFrames -> run failed "frame limit" -> api.md.
40. head-turn continuation rejected -> rerun without continuation from the prefix -> W9 "continuation rejected -> re-anchor".
41. cycle continuation rejected -> re-anchor, version + 1, continuation_fallback event -> spec 5.6.
42. commit step, real repo: accept commits once, excludes .harness -> W9 commit step.
43. commit step, real repo: task_update done commits at cycle end with evidence in body -> W9.
44. commit step, real repo: rework -> no commit, later accept -> one commit -> W9.
45. commit step, real repo: nothing changed -> commit none, commit_skipped -> W9.
46. commit failure logged, run continues, retried at the next cycle end -> W9.
47. commit exclusions and body (fake Git) -> spec 5.9.

## Files
- `anthill-harness/test/frame-runner.test.ts` (new)
- `anthill-harness/test/stack-engine.test.ts` (new)

## Recipe
Mode `unit`: bindings recipe `anthill-harness/`: `npm test` (no arguments; runs in full, fake provider, a temp git repo for the commit cases).

## Test results (test-runner)

Result: pass

## Runs

### unit: `npm test` (anthill-harness/)
- Exit code: 0
- Passed: 305
- Failed: 0
- Skipped: 0

### compile: `npm run typecheck` (anthill-harness/)
- Exit code: 0

## Acceptance checks (test-runner, test-report.md)

1. [controller] Every implementation file HARNESS_SPEC.md §14 lists for waves W8, W9 exists and follows the spec's interfaces and module import rules (§3, §4).
   - status: pending
   - owner: controller
   - reason: tagged [controller]; not run by the test runner.

2. Every test §14 lists for waves W8, W9 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
   - status: passed
   - command: `npm test`; `npm run typecheck` (anthill-harness/)
   - exit code: 0 (npm test), 0 (typecheck)
   - cases: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47
   - tail:
```
ℹ tests 305
ℹ suites 0
ℹ pass 305
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 14627.909
```
```

> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

3. The stack-engine test shows a parent retains exactly its anchor plus one cycle message after a pop (§5.5).
   - status: passed
   - command: `npm test` (anthill-harness/)
   - exit code: 0
   - cases: 23
   - tail:
```
✔ child gets `next`; parent gets `then` after the pop; rewind keeps exactly anchor + one cycle message (730.0771ms)
```


## Commits

58bb9d7

edb7a0b ANT-78: tests for frame runner and stack engine
fcbba7c ANT-78: fix test cases 24 and 41 (write in earlier turn, anchorVersion)
ab89f75 ANT-78: fix test cases 21 and 24 (head append trimStart, overflow on tool-call turn)

## Log
- 2026-12-20T22:55:53Z new by worker:01dcc8f6
- 2026-12-20T22:55:55Z reporter: worker → supervisor
- 2026-12-20T22:56:07Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:07Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:07Z plan test=unit acceptance by worker:01dcc8f6
- 2026-12-20T23:43:19Z claim (from new) by task-loop:ANT-78 (session 01dcc8f6…)
- 2026-12-20T23:43:29Z stage explore by task-loop:ANT-78
- 2026-12-20T23:44:04Z stage implement by task-loop:ANT-78
- 2026-12-20T23:49:01Z stage write-tests by task-loop:ANT-78
- 2026-12-20T23:54:35Z stage run-tests by task-loop:ANT-78
- 2026-12-20T23:55:54Z stage write-tests by task-loop:ANT-78
- 2026-12-20T23:56:21Z stage run-tests by task-loop:ANT-78
- 2026-12-20T23:57:30Z stage write-tests by task-loop:ANT-78
- 2026-12-20T23:57:49Z stage run-tests by task-loop:ANT-78
- 2026-12-20T23:58:28Z stage escalated by task-loop:ANT-78
- 2026-12-20T23:59:40Z work --clear test-report by worker:01dcc8f6
- 2026-12-20T23:59:54Z stage run-tests by task-loop:ANT-78
- 2026-12-21T00:00:47Z stage deliver by task-loop:ANT-78
- 2026-12-21T00:00:47Z deliver by task-loop:ANT-78
- 2026-12-21T00:03:15Z close --done by worker:01dcc8f6: W8-W9; 305 tests; conformance accept (2026-12-21-ant78-conformance.md)

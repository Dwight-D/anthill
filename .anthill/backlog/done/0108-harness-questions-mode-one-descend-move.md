---
title: 'Harness questions mode: one descend move (from line or context, readOnly), answer cap, frames at every tier'
value: Removes the look/try/make labels the user found to be ceremony and lets a building child descend in turn
status: done
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: full
test: [unit]
created-at: "2026-12-21T20:42:23Z"
claimed-at: "2026-12-22T11:48:58Z"
claimed-by: task-loop:ANT-108
session: 0fac7fbb-89ec-4546-99ce-720fd3dfc345
delivered-at: "2026-12-22T12:05:47Z"
closed-at: "2026-12-22T13:18:30Z"
---

## Description
Revise the question-driven mode (ANT-107) to anthill-harness/DESCENT_SPEC.md §3-4 as revised 2026-12-21 (user decisions 5 and 6 in §7). Observed in the perf1 run (20261221-195035-goal-md, ~/code/harness-runs/perf1, line.md): the root asked omnibus questions, the first answer came back as seven dense facts with a list of suspected causes, and one medium child built a whole benchmark suite for 30+ minutes in a single context of 123k tokens without stating its frame again or descending; the ways look/try/make differ only in what the child leaves behind. Wanted, single children only (parallel is a separate item): `descend` takes a question, what the answer is used for, `from: "line" | "context"` (context = fork of the parent's anchor, the existing inherit mechanism) and `readOnly`; the way labels look/try/make are removed from tools, prompts, line.md and metrics (metrics by from and readOnly instead); an answer says what was left in the world and is capped by `lead.maxAnswerFacts` (default 5) with the rest in a report file behind a pointer; every frame in questions mode, whatever its tier, has the frame tools (state, descend, answer) and is held to the restate rule, so a child opened to build can descend in turn. Facts on the current code: .anthill/supervisor/scratchpad/2026-12-21-fork-parallel-facts.md (may be absent in a later session; the same facts are in HARNESS_SPEC.md §2 and §6.1b). Where: anthill-harness/src/core/tools/question-tools.ts, src/core/engine/stack-engine.ts, prompts, config, metrics, HARNESS_SPEC.md §6.1b.

## Acceptance
- In questions mode a frame of every tier (small, medium, large), root included, is offered read, edit, write and shell tools together with state, descend and answer; a frame opened read-only is offered the reading tools and the frame tools only. Covered by unit tests.
- A frame on the last allowed level is not offered descend, still has its material tools, and its prompt states its depth and remaining levels. A unit test reproduces the perf1 chain (large frames descending with change rights to the depth limit) and shows the last frame can work.
- `descend` takes question, used-for, `from: "line" | "context"` and `readOnly`; `from: "context"` forks the parent's anchor. The labels look, try and make no longer appear in questions-mode tools, prompts, line.md or metrics.
- An answer with more than `lead.maxAnswerFacts` (default 5) facts is refused with a message that points to a report file; the answer states what was left in the world.
- `lead.mode: "plan"` behaviour is unchanged (existing plan-mode tests pass unmodified apart from pinning).
- `npm test` and `npm run typecheck` pass on Node 24; HARNESS_SPEC.md §6.1b describes the revised mode.
- [controller] Live rerun of perf1 does not end in a chain of frames without tools.

## Triage

## Plan
**2026-12-22T11:50:09Z** — task-loop:ANT-108
Approach: Design is fixed by DESCENT_SPEC §3-4, §7 (5-8) and the controller steer. Tier picks the model only; every questions-mode frame gets material tools (read; edit/write/shell unless readOnly) plus state, descend, answer. Frames get depth and remaining levels in the prompt; the last level gets no descend. One descend move (question, use, from line|context, readOnly) replaces look/try/make; answer capped by lead.maxAnswerFacts (default 5) with overflow refused toward a report file.
Look at: anthill-harness/src/core/tools/{question-tools,toolsets,fresh-runner,inquire-tool}.ts, src/core/engine/{stack-engine,prompts,metrics,render}.ts, src/core/store/{frame-store,line-log}.ts, src/config.ts, HARNESS_SPEC.md §6.1b, DESCENT_SPEC.md; tests descent-engine, descent, lead, metrics, cli.
Validation: unit (npm test, typecheck on Node 24). Tests: tools per tier and readOnly; last-level frame keeps material tools without descend (perf1 chain of large frames); from context forks anchor; answer cap; no look/try/make in tools, prompts, line.md, metrics; plan-mode tests pinned and unchanged. The [controller] perf1 rerun line is outside the loop.
Open questions: none

## Evidence
**2026-12-22T12:05:47Z** — task-loop:ANT-108
.anthill/backlog/work/ANT-108/evidence.md: tests pass, acceptance 6 passed, 1 pending (controller: 1)
# Evidence — ANT-108

Path: tested

## Build gate (implementer, api.md)

`cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck` exit 2: 22 errors, all in test/descent.test.ts and test/descent-engine.test.ts (listed as brokenTests); no error in src.

## Compile gate (test-writer, tests.md)

`cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck` exit 0; output `> tsc --noEmit`, no errors.

## Tests (test-writer, tests.md)

### Cases

1. Root of tier small, medium, large: one frame (no background), no role, six built-ins, state/descend/answer, no task/plan/map tools, no way labels in system -> Acceptance 1, spec Tools and built-ins (engine).
2. Children of tier small, medium, large (changing) get six built-ins; a read-only child gets read, glob, grep; all get frame tools -> Acceptance 1 (engine).
3. perf1 chain: large frames descend with change rights to depth 4; F-0005 lacks descend, has six built-ins, append states `Depth 4 of 4` and `last level`; F-0004 append says `1 level` -> Acceptance 2 (engine).
4. With maxDepth 1 the last-level child's request lacks descend, lists six built-ins plus state and answer, append says last level; it answers itself and the run is done (engine). The refusal text `maximum depth 1 reached` is covered at unit level in case 11 -> Acceptance 2.
5. Line child (from omitted): no continuation, no parent open questions, from line, readOnly false -> Acceptance 3 (engine).
6. from context: child's first request continuation equals the parent anchor continuation; append starts with child head -> Acceptance 3 (engine).
7. Answer reaches parent with `Left in the world`; second descent without restating refused -> Acceptance 4 (`left`) (engine).
8. Changing child answer commits and gets a commit pointer; read-only child does not; root answer commits -> spec Engine for answer (engine).
9. line.md `descends to F-0002 (from line, may change`, `Left`, metrics descents by line/context and readOnly, no look/try/make in line.md or the descents text; a read-only context descent counts under context.readOnly -> Acceptance 3 (engine).
10. questionToolset with and without descend -> Acceptance 1, 2 (unit).
11. descend: intent has from/readOnly with defaults line/false; from context + readOnly recorded; refused beyond maxDepth for every descent; read-only caller cannot open changing child, omitted readOnly becomes true; description and schema have no look/try/make/way and say narrower -> Acceptance 3 (unit).
12. answer: intent with left; 5 facts accepted, 6 refused with `max 5` and `scratch/F-n/report.md`; cap is lead.maxAnswerFacts independent of maxFacts; missing/empty left refused; delegate (kind 'delegate' frame) refused with `line of questions`; renderAnswer shows `Left in the world` -> Acceptance 4 (unit).
13. renderDescentHead Start, Rights, Depth for line/context, read-only/changing; renderQuestionsCycle Depth section, last-level text, read-only line, Next text; questionsSystem has no role, "narrower question", "last level", no labels; line log from/readOnly/Left -> Acceptance 2, 3 (unit).
14. config: maxAnswerFacts default 5, 0 rejected; legacy snapshot gets default -> Acceptance 4 (unit).
15. Pinning: stack-engine.test.ts BASE `mode: 'plan'`, cli.test.ts answers gain `left` and descend drops `way` -> Acceptance 5.
Repair of broken files: descent.test.ts and descent-engine.test.ts rewritten for the new signatures (way, lookToolset, role, intent child removed; left, from, readOnly, maxAnswerFacts added).

### Files

- anthill-harness/test/descent.test.ts
- anthill-harness/test/descent-engine.test.ts
- anthill-harness/test/stack-engine.test.ts (pinning only)
- anthill-harness/test/cli.test.ts (left added, way dropped)

### Recipe

Mode unit, bindings recipe `anthill-harness/`: `PATH="$HOME/.local/node/current/bin:$PATH" npm test`, no arguments.

## Test results (test-runner)

Result: pass

Runs:

- recipe `unit` (anthill-harness/), command `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (Node v24.24.0), exit code 0, passed 874, failed 0, skipped 2 (tests 876)
- typecheck (tests.md Compile gate, also acceptance line 6), command `npm run typecheck` in anthill-harness/ (Node v24.24.0), exit code 0, `> tsc --noEmit`, no errors

## Acceptance checks (test-runner, test-report.md)

1. passed — In questions mode a frame of every tier (small, medium, large), root included, is offered read, edit, write and shell tools together with state, descend and answer; a frame opened read-only is offered the reading tools and the frame tools only. Covered by unit tests.
   command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe unit), exit code 0, cases 1, 2, 10. Every covering case passed (run: 874 passed, 0 failed).
2. passed — A frame on the last allowed level is not offered descend, still has its material tools, and its prompt states its depth and remaining levels. A unit test reproduces the perf1 chain (large frames descending with change rights to the depth limit) and shows the last frame can work.
   command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe unit), exit code 0, cases 3, 4, 10, 13. Every covering case passed.
3. passed — `descend` takes question, used-for, `from: "line" | "context"` and `readOnly`; `from: "context"` forks the parent's anchor. The labels look, try and make no longer appear in questions-mode tools, prompts, line.md or metrics.
   command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe unit), exit code 0, cases 5, 6, 9, 11, 13. Every covering case passed.
4. passed — An answer with more than `lead.maxAnswerFacts` (default 5) facts is refused with a message that points to a report file; the answer states what was left in the world.
   command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe unit), exit code 0, cases 7, 12, 14. Every covering case passed.
5. passed — `lead.mode: "plan"` behaviour is unchanged (existing plan-mode tests pass unmodified apart from pinning).
   command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe unit), exit code 0, cases 15. Every covering case passed.
6. passed — `npm test` and `npm run typecheck` pass on Node 24; HARNESS_SPEC.md §6.1b describes the revised mode.
   command: `npm run typecheck` (anthill-harness/, Node v24.24.0), exit code 0, tail `> tsc --noEmit` (no errors). `npm test` is the recipe run recorded in ## Test results (exit code 0, 0 failed). HARNESS_SPEC.md lines 1122-1171 (§6.1b "Questions mode") read: the tool lists, descend(question, use, from, readOnly), the answer cap `lead.maxAnswerFacts` (default 5) and the last-level rule are described.
7. pending — [controller] Live rerun of perf1 does not end in a chain of frames without tools.
   owner: controller. reason: live rerun of perf1 is controller-owned; not run by the test-runner.

## Commits (from api.md and tests.md)

From api.md:

8a99512

From tests.md:

See git log: `ANT-108: tests` on task-loop-ANT-108.

## Log
- 2026-12-21T20:42:23Z new by worker:0fac7fbb
- 2026-12-22T11:48:52Z plan test=unit acceptance by worker:0fac7fbb
- 2026-12-22T11:48:58Z claim (from new) by task-loop:ANT-108 (session 0fac7fbb…)
- 2026-12-22T11:49:09Z stage explore by task-loop:ANT-108
- 2026-12-22T11:50:00Z stage plan by task-loop:ANT-108
- 2026-12-22T11:50:09Z plan research=none spec=full note by task-loop:ANT-108
- 2026-12-22T11:50:14Z stage spec by task-loop:ANT-108
- 2026-12-22T11:56:57Z stage implement by task-loop:ANT-108
- 2026-12-22T12:00:17Z stage write-tests by task-loop:ANT-108
- 2026-12-22T12:02:45Z stage run-tests by task-loop:ANT-108
- 2026-12-22T12:04:02Z stage write-tests by task-loop:ANT-108
- 2026-12-22T12:04:31Z stage run-tests by task-loop:ANT-108
- 2026-12-22T12:05:47Z stage deliver by task-loop:ANT-108
- 2026-12-22T12:05:47Z deliver by task-loop:ANT-108
- 2026-12-22T13:18:30Z close --done by worker:0fac7fbb: perf2 live run: no frame without tools, no relay chain (anthill-harness/analysis/2026-12-22-perf2-revised-mode.md)

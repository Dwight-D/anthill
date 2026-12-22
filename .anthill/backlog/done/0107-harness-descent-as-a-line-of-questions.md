---
title: 'Harness: descent as a line of questions (lead mode questions)'
value: 'The harness''s core concept: leads move a loose goal forward by questions and answers instead of a waterfall plan'
status: done
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: full
test: [unit]
created-at: "2026-12-21T18:53:01Z"
claimed-at: "2026-12-21T18:53:15Z"
claimed-by: task-loop:ANT-107
session: 0fac7fbb-89ec-4546-99ce-720fd3dfc345
delivered-at: "2026-12-21T19:50:10Z"
closed-at: "2026-12-22T11:48:52Z"
---

## Description
Build the lead's question-driven way of working per anthill-harness/DESCENT_SPEC.md (agreed with the user 2026-12-21). The planning probe (anthill-harness/analysis/2026-12-21-planning-probe.md) showed today's lead (LEAD_SPEC.md §1-7) designing the whole solution, creating six ordered tasks and a 57-concept map before any work. Wanted: with `lead.mode: "questions"` (the new default) a lead frame holds a want, facts and open questions; descends with one question, the use of its answer and an expected way of answering (look, try, make); a child gets the breadcrumb line and its question only; a return carries an answer as facts plus pointers; the harness requires the parent to restate its frame before the next descent; leads in this mode are not offered task_*, plan_write or the map tools; the map is behind `lead.map` (default false); `lead.openQuestions` and `lead.maxFacts` as in the spec; `lead.mode: "plan"` keeps today's behaviour. The fork is recorded in DECISIONS.md and LEAD_SPEC.md §13 points to DESCENT_SPEC.md. Where: anthill-harness/src (lead prompt and tools, stack engine, render, config, metrics), HARNESS_SPEC.md §12 config.

## Acceptance
- With `lead.mode: "questions"` a lead frame's tool list has no `task_*`, `plan_write` or `map_*` tools and has the tools to state its frame (want, facts, open questions), descend with a question and return an answer.
- A child's first prompt contains the breadcrumb line (each level's want and newest facts) and its question with what the answer is used for, and none of the parent's other open questions.
- A return delivers facts and pointers to the parent; the parent cannot descend again until it has restated its frame; a second descent without a restatement is refused with a message saying so.
- A frame over `lead.maxFacts` is told to merge facts before it continues; `lead.openQuestions: false` removes open questions from the frame and its rendering.
- `lead.mode: "plan"` behaves as before this change (existing lead tests pass with that mode set); `lead.map` defaults to false and `true` restores the map tools in plan mode.
- The run directory holds a readable record of the line: each frame's want, facts, open questions, and each descent's question, way and answer.
- `DECISIONS.md` records the fork (options, decision, implications, evidence) and `LEAD_SPEC.md` §13 points to `DESCENT_SPEC.md`; `HARNESS_SPEC.md` config section lists the new keys.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`.
- [controller] Live probe per DESCENT_SPEC.md §8 on the Spark GUI goal, compared with the planning probe.

## Triage

## Plan

## Evidence
**2026-12-21T19:50:10Z** — task-loop:ANT-107
.anthill/backlog/work/ANT-107/evidence.md: tests pass, acceptance 8 passed, 1 pending (controller: 1)
# Evidence — ANT-107

Path: tested

## Build gate (implementer, api.md)
Command: `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck`
Exit code: 0
Last lines:
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```
## Compile gate (test-writer, tests.md)
Command: `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck` (tsconfig includes test/)
Exit code: 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```
## Tests (test-writer, tests.md)
### Cases
Unit mode (fake provider). `test/descent.test.ts` (tool and render level):
1. config defaults (mode questions, map false, openQuestions true, maxFacts 7) -> acceptance 5, 4.
2. config rejects unknown mode, bad maxFacts, non-boolean flags -> spec Tests (config).
3. legacy snapshot without `lead.mode` resumes as plan with map true -> acceptance 5.
4. questionToolset has state/descend/answer/fail_step/escalate, no task_*/plan_write/map_* -> acceptance 1.
5. questionToolset with `lead.map` true adds map tools; leadToolset gates map_* on `lead.map` -> acceptance 5.
6. lookToolset is answer only; state schema offers `open` only with `openQuestions` -> acceptance 4.
7. newestFacts selection -> acceptance 2 (breadcrumb).
8. state stores want/facts/open/newest, bumps version, clears restateDue -> acceptance 3.
9. state over maxFacts refused with a merge message -> acceptance 4.
10. state drops open questions when `openQuestions` is false -> acceptance 4.
11. fresh delegate child keeps no frame -> spec state errors.
12. descend refused without state, while restateDue (message mentions restate), empty question/use, missing ref, beyond maxDepth -> acceptance 3.
13. descend try/make records intent with the line; look runs a read-only child and ends the cycle -> acceptance 1, 2.
14. answer records intent, defaults, caps (no facts, too many, over reportMaxTokens), refuses delegate without descent -> acceptance 3.
15. renderAnswer, renderLine, renderDescentHead (no open questions of parent), renderQuestionsCycle (restate, no plan sections, openQuestions false drops "Open questions", answer reaches parent) -> acceptance 2, 3, 4.
16. leadSystem(true) === LEAD_SYSTEM, leadSystem(false) has no map_; questionsSystem text switches -> spec Tests.
17. line log writes states, descents, returns to line.md; omits open questions when off -> acceptance 6.

`test/descent-engine.test.ts` (engine end to end):
18. questions run has no background frame; root offers state/descend/answer, no task/plan/map, builtins [] -> acceptance 1.
19. plan mode with map true offers map tools -> acceptance 5.
20. try child first prompt: line, question, use, not parent's open questions, no continuation fork -> acceptance 2.
21. answer reaches parent's next cycle; second descent without restating refused; works after state -> acceptance 3.
22. look descent ends the cycle, answer opens the next -> acceptance 1.
23. make answer commits with sha pointer; try does not commit -> spec Tests.
24. line.md contents; metrics by way and restatements -> acceptance 6.

Updated existing tests (plan mode + map true in base config) -> acceptance 5: lead, lead-engine, handoff, notify-engine, status, watchdog-engine.

Fix round 2 (CLI tests under the new default):
25. cli.test.ts and watch.test.ts: plan-tool tests select lead.mode plan (workdir harness.config.json in withCli, direct configs, the hard-stop --config file) -> acceptance 5.
26. cli.test.ts: run under default questions mode (state, descend, answer) reaches done, exit 0 -> acceptance 1, 3.

### Files
- anthill-harness/test/descent.test.ts (new)
- anthill-harness/test/descent-engine.test.ts (new)
- anthill-harness/test/cli.test.ts, watch.test.ts (modified, fix round 2)
- anthill-harness/test/lead.test.ts, lead-engine.test.ts, handoff.test.ts, notify-engine.test.ts, status.test.ts, watchdog-engine.test.ts (modified)

### Recipe
Mode unit: bindings recipe `anthill-harness/`: `PATH="$HOME/.local/node/current/bin:$PATH" npm test`, no arguments, in full.

## Test results (test-runner)

Result: pass

## Runs

- unit (recipe `anthill-harness/`: `PATH="$HOME/.local/node/current/bin:$PATH" npm test`, full run, no arguments): exit 0. Counts: 862 tests, 860 passed, 0 failed, 2 skipped.
- typecheck (`npm run typecheck` in `anthill-harness/`): exit 0. Not a test run; used by acceptance line 8.
## Acceptance checks (test-runner, test-report.md)

1. passed. Cases 4, 13, 18, 22, 26. Command: the unit recipe run above (`npm test`), exit code 0. Every covering case passed.
2. passed. Cases 7, 13, 20. Command: the unit recipe run above (`npm test`), exit code 0. Every covering case passed.
3. passed. Cases 8, 12, 14, 21, 26. Command: the unit recipe run above (`npm test`), exit code 0. Every covering case passed.
4. passed. Cases 6, 9, 10, 15. Command: the unit recipe run above (`npm test`), exit code 0. Every covering case passed.
5. passed. Cases 1, 3, 5, 19, 25, and the updated existing lead tests (lead, lead-engine, handoff, notify-engine, status, watchdog-engine). Command: the unit recipe run above (`npm test`), exit code 0. Every covering case passed.
6. passed. Cases 17, 24. Command: the unit recipe run above (`npm test`), exit code 0. Every covering case passed.
7. passed. Command: `grep -n 'ANT-107\|D12' DECISIONS.md; grep -n -A3 '^## 13' LEAD_SPEC.md; grep -n 'maxFacts\|openQuestions' HARNESS_SPEC.md` in `anthill-harness/`, exit code 0. Tail: `DECISIONS.md:212 ## D12. How a lead moves a goal forward` with the Options, Implications and Evidence bullets present; `LEAD_SPEC.md:203 ## 13. Descent as a line of questions` points to `DESCENT_SPEC.md`; `HARNESS_SPEC.md:2032` and `:2076` list `openQuestions` and `maxFacts`.
8. passed. Command: `npm run typecheck` (exit 0) and `npm test` (the unit recipe run above, exit 0) in `anthill-harness/`. Tail: `> tsc --noEmit`; `ℹ pass 860`, `ℹ fail 0`, `ℹ skipped 2`.
9. pending. Owner: controller. Reason: `[controller]` line; the live probe per DESCENT_SPEC.md §8 on the Spark GUI goal, compared with the planning probe, is not run by the test runner.
## Commits
### api.md
0838b33
101bd92
4761e35
2649a5a
5a5ab41
4297ec4
af36b6a
c99efe6

### tests.md
- 0fc72cd ANT-107: tests for the line of questions (later fixes af36b6a, c99efe6 touched the implementation)

## Log
- 2026-12-21T18:53:01Z new by worker:0fac7fbb
- 2026-12-21T18:53:15Z plan research=none spec=full test=unit acceptance by worker:0fac7fbb
- 2026-12-21T18:53:15Z claim (from new) by task-loop:ANT-107 (session 0fac7fbb…)
- 2026-12-21T18:53:26Z stage explore by task-loop:ANT-107
- 2026-12-21T18:54:06Z stage spec by task-loop:ANT-107
- 2026-12-21T19:03:19Z stage implement by task-loop:ANT-107
- 2026-12-21T19:07:38Z stage write-tests by task-loop:ANT-107
- 2026-12-21T19:14:40Z stage run-tests by task-loop:ANT-107
- 2026-12-21T19:39:53Z stage implement by task-loop:ANT-107
- 2026-12-21T19:41:01Z stage run-tests by task-loop:ANT-107
- 2026-12-21T19:42:25Z stage implement by task-loop:ANT-107
- 2026-12-21T19:43:53Z stage run-tests by task-loop:ANT-107
- 2026-12-21T19:45:36Z stage escalated by task-loop:ANT-107
- 2026-12-21T19:45:36Z work --clear tests by worker:0fac7fbb
- 2026-12-21T19:45:36Z work --clear test-report by worker:0fac7fbb
- 2026-12-21T19:45:51Z stage write-tests by task-loop:ANT-107
- 2026-12-21T19:46:17Z stage run-tests by task-loop:ANT-107
- 2026-12-21T19:47:29Z stage implement by task-loop:ANT-107
- 2026-12-21T19:47:33Z stage write-tests by task-loop:ANT-107
- 2026-12-21T19:49:06Z stage run-tests by task-loop:ANT-107
- 2026-12-21T19:50:10Z stage deliver by task-loop:ANT-107
- 2026-12-21T19:50:10Z deliver by task-loop:ANT-107
- 2026-12-22T11:48:52Z close --done by worker:0fac7fbb: Live probe perf1 run and reviewed (anthill-harness/analysis/2026-12-21-perf1-questions-mode.md): mode works as specified; defects go to ANT-108/ANT-109

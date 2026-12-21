---
title: 'Harness: merge delegate and push_step into one primitive with fresh or inherit context'
value: One handoff primitive the model actually uses, keeping the cheap read-only path
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: full
test: [unit]
source: anthill-harness/DECISIONS.md
hint: cli
created-at: "2026-12-21T08:48:50Z"
claimed-at: "2026-12-21T09:51:49Z"
claimed-by: task-loop:ANT-94
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T10:18:26Z"
closed-at: "2026-12-21T10:21:39Z"
---

## Description
Decision D7 in anthill-harness/DECISIONS.md (user approved 2026-12-21). `delegate` (off-stack subagent) went unused in all four demo runs once push_step had a tier. Merge delegate and push_step into one primitive with a context option `fresh | inherit` and an optional task: with a task the child is on-stack, judged (judge_step) and committed; without a task it returns a summary only, no judging or commit. Keep the cheap untasked path (bulk reading and searching on tier small): under lazy descent (D4) it is how a strong frame keeps its own context lean. Do this after the lazy-descent item. Update HARNESS_SPEC.md, prompts, tests, and DECISIONS.md D7.

## Acceptance
- One handoff tool replaces `push_step` and `delegate`. Its arguments: brief, tier, context `inherit` (on-stack child step that forks from the caller's anchor, as push_step today) or `fresh` (off-stack subagent with only the brief, as delegate today), and an optional task. With a task the child is judged (judge_step, with the harness evidence of D3) and committed as that task; without a task it returns a summary only, with no verdict gate and no commit. `criteria`, `next`, `then` and `refs` keep their meaning where they apply.
- The cheap untasked path stays: a `fresh` handoff with no task on tier small runs a bulk read/search/summarise job and returns its summary; the prompts (both descent modes) name it as the way to keep a strong frame's own context lean.
- Events, metrics (`harness metrics` frame tree and tool counts), the demo checks and the watchdog keep working with the merged tool; old event logs that contain push_step or delegate still render in status and metrics.
- HARNESS_SPEC.md documents the tool and its modes; anthill-harness/DECISIONS.md D7 is marked in force.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`, with tests for each mode (inherit with and without task, fresh with and without task), the verdict gate only with a task, the commit only on accept, and rendering of old logs.
- [controller] The demo plan passes with the merged tool, and a small live goal shows a fresh untasked handoff on small when the goal calls for bulk reading.

## Triage

## Plan

## Evidence
**2026-12-21T10:18:26Z** — task-loop:ANT-94
.anthill/backlog/work/ANT-94/evidence.md: tests pass, acceptance 5 passed, 1 pending (controller: 1)
# Evidence — ANT-94

Path: tested

## Build gate
Command: `cd anthill-harness && npm run typecheck`
Exit code: 2 (only test files fail; src compiles)
```
test/delegate.test.ts(14,30): error TS2307: Cannot find module '../src/core/tools/delegate-tool.ts'
test/delegate.test.ts(66,7): error TS2353: ... 'delegateTool' does not exist in type 'StackEngineDeps'.
test/render.test.ts(11,3): error TS2305: no exported member 'renderDelegateHead'.
test/render.test.ts(12,3): error TS2305: no exported member 'renderDelegateResult'.
test/status.test.ts(12,30): error TS2307: Cannot find module '../src/core/tools/delegate-tool.ts'
test/status.test.ts(104,45): error TS7006: Parameter 'deps' implicitly has an 'any' type.
test/tools.test.ts(134,39): error TS2554: Expected 1 arguments, but got 2.
```

## Compile gate
Command: `cd anthill-harness && npm run typecheck`
Exit code: 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Tests (test-writer, tests.md)

## Cases
1. inherit + task: gate set, `judge_step` accept sets task done and commits at once (same cycle), rework/reject no commit; real repo: evidence event -> spec Tests 1, Acceptance line 1/5 (handoff.test.ts).
2. inherit, no task: no gate, no evidence event, untasked pop line, `judge_step` errors `no step is awaiting judgement`, no commit -> spec Tests 2 (handoff.test.ts; tools.test.ts for the intent and validation).
3. fresh, no task, tier small: off-stack `delegate` frame, `DELEGATE_SYSTEM`, result is renderFreshResult text only, caller cycle continues, no gate/evidence/commit/task -> spec Tests 3, Acceptance line 2 (handoff.test.ts; tools.test.ts with a stub runner).
4. fresh + task: task in-progress with `frame` = child, criteria and judge line in result, gate set, tasked/inherit handoff refused while a fresh untasked one is allowed, accept commits at once, reject -> task blocked no commit, failed child -> task blocked, auto-accept with passing checks (real repo) -> harness verdict + commit + no gate, failing check -> gate -> spec Tests 4.
5. validation: inherit missing next/then/criteria; tasked without criteria; unknown/done task; brief/next caps; refs not found; frame limit; fresh without `runFresh`; fresh allowed at max depth / large anchor; delegate frame cannot hand off; `frameToolset` order, handoff first, `endsFrame` true, no second parameter; `judge_step` commit via `onTaskDone` only on accept -> spec Tests 5 (tools.test.ts).
6. fresh child behaviours: own cap (`budget.delegateCap`) overflow, report nudge, nudge then fail, provider error -> failed, no nested handoff in child tools -> spec Tests 6 (handoff.test.ts).
7. old logs: `buildStatus`/`formatStatus` on a run with `push_step`/`delegate` tool calls and `push`/`delegate` events (status.test.ts); metrics keeps its existing old-name fixtures (metrics.test.ts) -> spec Tests 7, Acceptance line 3.
8. prompts: both descent texts name handoff, fresh, small, lean; none names push_step or the delegate tool; head-turn suffixes, wrapUp; cycle texts use handoff (render.test.ts) -> spec Tests 8, Acceptance line 2.
9. Claude `runToolDef` refuses a second frame-ending call without running the handler; alias `Agent -> mcp__harness__handoff` (claude-pure.test.ts) -> spec Tests 9.
Migration (BROKEN TESTS repair plus behaviour): stack-engine, status, cli, render tests moved from `push_step`/`delegate` to `handoff`; judged untasked pushes became tasked pushes; the lifecycle plan step is no longer judged.


## Files
- anthill-harness/test/handoff.test.ts (written; replaces delegate.test.ts)
- anthill-harness/test/tools.test.ts (modified; new handoff cases)
- anthill-harness/test/render.test.ts (modified; fresh renderers, texts, prompt cases)
- anthill-harness/test/status.test.ts (modified; fresh runner wiring, old-log case)
- anthill-harness/test/stack-engine.test.ts, cli.test.ts, claude-pure.test.ts (modified; migration, case 9)


## Recipe
Mode `unit`: `anthill-harness/`: `npm test` (runs in full; no arguments).


## Test results (test-runner: your own Result line and Runs section)

Result: pass

## Runs

- recipe `unit` (anthill-harness/): `npm test`, exit code 0, passed 724, failed 0, skipped 1 (cancelled 0, todo 0; 725 tests)
- typecheck (anthill-harness/): `npm run typecheck`, exit code 0 (not a recipe run; executed for acceptance line 5)


## Acceptance checks (test-runner, test-report.md)

1. passed — `npm test` (recipe run), exit code 0, cases 1, 4, 5 (handoff.test.ts, tools.test.ts)
2. passed — `npm test` (recipe run), exit code 0, cases 3, 8 (handoff.test.ts, render.test.ts)
3. passed — `npm test` (recipe run), exit code 0, case 7 (status.test.ts, metrics.test.ts)
4. passed — `grep -n -i "handoff" anthill-harness/HARNESS_SPEC.md` (36 matching lines, exit 0); `grep -n "D7" anthill-harness/DECISIONS.md` (line 109 heading) and its in-force line "In force: (b) (ANT-94): tool `handoff`..." (exit 0)
5. passed — `npm test` exit code 0 (724 pass, 0 fail, 1 skipped), `npm run typecheck` exit code 0; cases 1, 2, 3, 4, 5, 6, 7, 8, 9
6. pending — owner `controller`; tagged `[controller]`, not run.


## Commits (from api.md and tests.md)

979370a
2ad3358

1c236dd

## Log
- 2026-12-21T08:48:50Z new by worker:01dcc8f6
- 2026-12-21T09:51:48Z plan research=none spec=full test=unit acceptance by worker:01dcc8f6
- 2026-12-21T09:51:48Z attach context anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-21T09:51:49Z claim (from new) by task-loop:ANT-94 (session 01dcc8f6…)
- 2026-12-21T09:52:00Z stage spec by task-loop:ANT-94
- 2026-12-21T09:58:14Z stage implement by task-loop:ANT-94
- 2026-12-21T10:03:50Z stage write-tests by task-loop:ANT-94
- 2026-12-21T10:09:18Z stage run-tests by task-loop:ANT-94
- 2026-12-21T10:11:35Z stage write-tests by task-loop:ANT-94
- 2026-12-21T10:16:50Z stage run-tests by task-loop:ANT-94
- 2026-12-21T10:18:25Z stage deliver by task-loop:ANT-94
- 2026-12-21T10:18:26Z deliver by task-loop:ANT-94
- 2026-12-21T10:21:39Z close --done by worker:01dcc8f6: Delivered; controller live: demo 9/9 with handoff; explicit fresh untasked handoff on small worked ($0.02 child); unprompted bulk-read goal chose no handoff under the push threshold (recorded in DECISIONS D7)

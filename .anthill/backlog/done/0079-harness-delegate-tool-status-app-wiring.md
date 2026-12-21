---
title: 'Harness: delegate tool, status, app wiring, CLI'
summary: Implement HARNESS_SPEC.md waves W10, W11
value: Delivers waves W10, W11 of the context-stack harness (ANT-74)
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
claimed-at: "2026-12-21T00:03:15Z"
claimed-by: task-loop:ANT-79
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T00:17:38Z"
closed-at: "2026-12-21T00:19:23Z"
---

## Description
Part of ANT-74 (context-stack agent harness, TypeScript, `anthill-harness/`). The build contract is `anthill-harness/HARNESS_SPEC.md`; this item implements build waves W10, W11 from its §14 table: the implementation files listed for those waves, to the interfaces, formats and behaviour the spec defines (§3 module layout and import rules, §4 interfaces, and the sections each wave touches), and the tests listed for those waves. End-to-end run through buildHarness with the fake provider.
Gates: `npm run typecheck` and `npm test` in `anthill-harness/` (see .anthill/task-loop/bindings.md).

## Acceptance
- [controller] Every implementation file HARNESS_SPEC.md §14 lists for waves W10, W11 exists and follows the spec's interfaces and module import rules (§3, §4).
- Every test §14 lists for waves W10, W11 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
- `run` end-to-end with the fake provider completes and `status` reports done.

## Triage

## Plan

## Evidence
**2026-12-21T00:17:38Z** — task-loop:ANT-79
.anthill/backlog/work/ANT-79/evidence.md: tests pass, acceptance 2 passed, 1 pending (controller: 1)
# Evidence — ANT-79

Path: tested

## Build gate (implementer, api.md)

`cd anthill-harness && npm run typecheck` — exit 0

```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Compile gate (test-writer, tests.md)

`cd anthill-harness && npm run typecheck` — exit 0

```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```


## Tests (test-writer, tests.md)

### Cases

delegate.test.ts (W10: distilled result only, own cap/overflow, nudge then fail, no nested delegate)
1. Delegate returns only the rendered result (header, summary, files, transcript line), no transcript text; frame is kind delegate, parent/depth/tier, not in the stack; event `delegate`; request is isolated (no prefix/continuation, DELEGATE_SYSTEM, no `delegate`/`push_step`/`complete_step` tools) -> spec 5.7, 6.3, acceptance 2.
2. Delegate over its own hard limit (maxContextTokens 2000) -> outcome overflow + auto-summary, budget_hard event -> 5.7, 8.
3. Requested maxContextTokens above `budget.delegateCap` is clamped -> 8.
4. Delegate under its limit reports normally -> 8.
5. No report: one nudge ("Call report now with what you have."), then report accepted -> 5.7.
6. No report after the nudge -> outcome failed, caller unaffected -> 5.7.
7. Provider error -> outcome failed -> 5.7.
8. `maxFrames` reached -> tool isError, no frame created -> api.md edge case.
9. Handler called for a delegate frame -> isError, no frame created -> 5.7 ("cannot delegate").

status.test.ts (W11)
10. buildStatus on a finished run: run, tasks (counts, items, commit), frames, verdict, context, usage, verdicts -> 11, acceptance 3.
11. `events` option bounds recentEvents (default 5) -> 11.
12. formatStatus line layout -> 11.
13. Escalated run: stack and open escalation -> 11.
14. Delegate frames counted separately -> 11.
15. Done task with failed commit listed under `uncommitted` -> 5.9, 11.
16. buildStatus is read-only (no lock, no file changes) -> 11.
17. renderReport: outcome, goal definition, root assessment, task table, frame table with verdict column, tier totals, cap -> 7.8.
18. Engine writes report.md at run end -> 7.8.
19. latestRunDir picks the latest id, ignores other entries, undefined when none -> 11.
20. fmt thousands grouping -> 11.

cli.test.ts (W11)
21. parseArgs positionals, value/bool flags, `--k=v`, unknown option, missing value -> 11.
22. EXIT codes, USAGE commands -> 10.
23. progressLine for push/pop/delegate, undefined otherwise -> 11.
24. No command / unknown command, run without goal, bad --cap, bad --frame-tier, unknown flag -> exit 2 -> 10.
25. Not a git repository -> exit 2, message, no run -> 10.
26. Invalid config file -> exit 2 -> 10.
27. status/resume with no or unknown run -> exit 2 -> 10, 11.
28. `run` end to end with the fake provider via injected provider: run id first, final status done, report.md, exit 0 -> acceptance 3.
29. Progress lines for push, pop, delegate during `run` -> 11.
30. Plan-file argument: input.md copied, slug from the first heading -> 5.1, 11.
31. `--cap` recorded in the run; `--workdir` overrides cwd -> 11.
32. Escalation -> exit 3 with escalation and resume command; failure -> exit 1 with report.md; integrity error -> exit 5, run failed -> 10.
33. `status` text, `--json`, run id argument, `--events` -> 11, acceptance 3.
34. Status of an escalated run shows the open escalation -> 11.
35. `resume` escalated without --answer -> 2, with --answer -> done/0; resume of a done run -> 2 -> 10.
36. buildHarness with injected provider runs to done; wires the delegate tool; createProvider('fake') throws ProviderUnavailable -> api.md.

stack-engine.test.ts additions (ANT-78 conformance fixes, 14 W9)
37. Kill + resume: run/frame left `running` mid-cycle resumes with the "resumed" notice, no extra frame -> 10, instructions.
38. Push in flight (parent waiting at stack bottom, child already created, intent stored) resumes with the existing child, no second child -> 10, api.md edge case.
39. Re-anchor re-renders the cycle message's Budget line with the new anchor context -> 5.6, 7.9.
40. task_update commit body uses the evidence given in the closing call, not earlier evidence -> 5.9.
41. Closing task_update without evidence: body is the task summary -> 5.9, api.md edge case.

frame-runner.test.ts addition
42. Soft observed after hard: no steer, no budget_soft event -> 8, api.md edge case.

### Files

- anthill-harness/test/delegate.test.ts (new)
- anthill-harness/test/status.test.ts (new)
- anthill-harness/test/cli.test.ts (new)
- anthill-harness/test/stack-engine.test.ts (appended: 37-41)
- anthill-harness/test/frame-runner.test.ts (appended: 42)

### Recipe

Mode `unit`, bindings recipe `anthill-harness/`: `npm test` in `anthill-harness/` (no arguments; full suite, fake provider).


## Test results (test-runner, test-report.md)

Result: pass


- recipe unit (anthill-harness/): `npm test` — exit 0 — passed 357, failed 0, skipped 0

## Acceptance checks (test-runner, test-report.md)

1. pending — [controller] Every implementation file HARNESS_SPEC.md §14 lists for waves W10, W11 exists and follows the spec's interfaces and module import rules (§3, §4). Owner: controller. Reason: judgement of file contents against spec §3/§4 is not a command check.
2. passed — Every test §14 lists for waves W10, W11 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0. Command: `npm test` (recipe run, 357 pass / 0 fail) then `npm run typecheck` (`tsc --noEmit`). Exit code: 0. Cases: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42. Tail:
```
ℹ tests 357
ℹ pass 357
ℹ fail 0
ℹ skipped 0

> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```
3. passed — `run` end-to-end with the fake provider completes and `status` reports done. Command: `npm test` (recipe run). Exit code: 0. Cases: 28, 33. Tail:
```
✔ run drives a goal to done with the fake provider: run id first, progress, final status, exit 0 (881.4663ms)
✔ status prints the text report for the latest run; --json prints the report object (413.0045ms)
```

## Commits

### api.md

1dace73

### tests.md

31f69aa

## Log
- 2026-12-20T22:55:53Z new by worker:01dcc8f6
- 2026-12-20T22:55:55Z reporter: worker → supervisor
- 2026-12-20T22:56:07Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z plan test=unit acceptance by worker:01dcc8f6
- 2026-12-21T00:03:15Z claim (from new) by task-loop:ANT-79 (session 01dcc8f6…)
- 2026-12-21T00:03:25Z stage explore by task-loop:ANT-79
- 2026-12-21T00:04:05Z stage implement by task-loop:ANT-79
- 2026-12-21T00:08:52Z stage write-tests by task-loop:ANT-79
- 2026-12-21T00:12:53Z stage run-tests by task-loop:ANT-79
- 2026-12-21T00:14:28Z stage write-tests by task-loop:ANT-79
- 2026-12-21T00:14:43Z stage run-tests by task-loop:ANT-79
- 2026-12-21T00:15:54Z stage write-tests by task-loop:ANT-79
- 2026-12-21T00:16:26Z stage run-tests by task-loop:ANT-79
- 2026-12-21T00:17:38Z stage deliver by task-loop:ANT-79
- 2026-12-21T00:17:38Z deliver by task-loop:ANT-79
- 2026-12-21T00:19:23Z close --done by worker:01dcc8f6: W10-W11; 357 tests; conformance accept (2026-12-21-ant79-conformance.md)

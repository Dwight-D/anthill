---
title: 'Harness: watchdogs for context, token churn and stalls'
value: The supervisor can pull the plug on a run that spins or burns tokens before it wastes the budget
status: done
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: full
test: [unit]
hint: cli
created-at: "2026-12-21T00:15:24Z"
claimed-at: "2026-12-21T08:06:16Z"
claimed-by: task-loop:ANT-87
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T08:29:16Z"
closed-at: "2026-12-21T08:30:15Z"
---

## Description
Needed by anthill-harness/scenarios/spark-gui.md. A watchdog reads the run's event log/metrics and emits alerts (to the supervisor channel and a status file) on: live context above a fraction of the cap; token rate above a threshold per N minutes; wall time since the last step result (push/complete/judge) above a threshold; repeated nudges or overflows in one frame; total tokens above a run budget. Thresholds in config. Either in-process (the harness emits watchdog events) or a separate 'harness watch <run>' process suitable for a Claude Code Monitor; pick one in the spec. Optional hard stop on a budget breach.

## Acceptance
- The engine runs a watchdog in-process: on each usage, tool result and cycle event it checks the thresholds from config key `watchdog` (live context fraction of the cap, tokens per rolling window, wall time since the last step result (push, complete or judge), nudges plus overflows in one frame, run USD and run token budget) and appends a `watchdog` event (rule, frame, value, threshold) to the run's event log, at most once per rule and frame until the value drops back below the threshold.
- Each run directory holds `watch.json`, rewritten on every check: run id, status, live context, tokens and USD so far, time since the last step result, and the active alerts.
- `harness watch [<run>] [--log-dir <dir>] [--workdir <dir>]` follows a run and prints one line per watchdog alert and one line per frame push, pop and judge, then exits with the run's exit code when the run ends; it suits a Claude Code Monitor.
- With `watchdog.hardStop` true, a run that breaches its USD or token budget stops like an interruption (status interrupted, exit 4, resumable) with the breach recorded in the event log and report.md.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`, with tests that drive each rule from a scripted provider, the once-per-rule latch, watch.json, the watch command's output and exit code, and the hard stop.
- [controller] A live run with a deliberately low token budget and `hardStop` stops at the breach and `harness watch` shows the alert.

## Triage

## Plan

## Evidence
**2026-12-21T08:29:16Z** — task-loop:ANT-87
.anthill/backlog/work/ANT-87/evidence.md: tests pass, acceptance 5 passed, 1 pending (controller: 1)
# Evidence — ANT-87

Path: tested

## Build gate (implementer, api.md)
Command: `npm run typecheck` (in anthill-harness/)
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

## Cases
Acceptance lines: A1 watchdog rules and latch, A2 watch.json, A3 `watch` command, A4 hard stop, A5 typecheck and tests.

`anthill-harness/test/watchdog.test.ts` (module, synthetic events, manual clock, stub emit):
1. churnOf, BUDGET_RULES, CHECK_TYPES, formatWatchValue -> spec Design (churn, checks, values).
2. context fires at floor(fraction x cap), not below; cap from frame_start; fallback cap for delegate/step -> A1.
3. token_rate over the rolling window, cache reads excluded, entries leave the window and clear -> A1.
4. stall fires at stallSeconds; push, pop, judge reset it; usage and tool_result do not -> A1.
5. retries counts nudge cycles plus budget_hard per frame -> A1.
6. budget_usd equals usdOf/priceFor by frame tier (single and mixed tiers) -> A1.
7. budget_tokens counts churn only -> A1.
8. null threshold disables each rule -> A1.
9. latch: one alert while high, clear below, fires again -> A1.
10. frame keys and run keys latch separately; snapshot alerts sorted -> A1.
11. pop and delegate clear that frame's alerts with reason ended -> A1.
12. onBudgetBreach only for budget rules with hardStop, once -> A4.
13. replay restores totals and latches without emitting or writing; replayed clear unlatches -> A1/A4 (resume).
14. resumed clears the stop and restarts the stall clock; observe of watchdog_stop sets the stop -> A4.
15. watch.json fields, rewrite on every check, finish status, stop, lenient numeric reads -> A2.
16. throwing emit does not throw from observe/check/finish -> spec Checks.

`anthill-harness/test/watchdog-engine.test.ts` (createStackEngine + FakeProvider):
17. each of the six rules from a scripted provider -> A1.
18. frame_start carries cap -> spec Design (state).
19. several high usages raise one alert per rule and frame -> A1.
20. watch.json after a done run matches buildMetrics total tokens and usd; alerts clear when the frame pops -> A2.
21. hardStop on budget_tokens and budget_usd: interrupted, watchdog and watchdog_stop events, report.md Watchdog stop line, watch.json status interrupted with stop, lock released -> A4.
22. no stop for non-budget alerts or hardStop false (run done) -> A4.
23. resume after a stop runs to done with no second stop -> A4.

`anthill-harness/test/watch.test.ts`:
24. watchLine formats (push, pop, judge, alert, clear, stop, run end, undefined for the rest); progressLine returns watchdog lines -> A3.
25. followRun: finished run, unparseable lines, missing events file, live run with injected sleep, dead-pid lock, no lock, dead lock with final status, partial last line held back -> A3.
26. CLI watch: exits 0/1/3/4 with expected lines; run id, --workdir, --log-dir; exit 2 for unknown run, no runs, two ids; live run; process gone exits 4 -> A3.
27. CLI run with hardStop exits 4, prints alert and STOP lines, watch.json interrupted -> A4/A3.
28. parseArgs('watch'), USAGE names watch -> A3.

`anthill-harness/test/config.test.ts`:
29. watchdog defaults, bad contextFraction/window/budgetUsd/unknown key rejected, null accepted, withDefaults fills watchdog, partial config file merge -> A1.

`anthill-harness/test/status.test.ts`:
30. renderReport `## Watchdog` with `No alerts.`; with alerts and the stop line -> A4 (report.md).


## Files
- anthill-harness/test/watchdog.test.ts (new)
- anthill-harness/test/watchdog-engine.test.ts (new)
- anthill-harness/test/watch.test.ts (new)
- anthill-harness/test/config.test.ts (modified)
- anthill-harness/test/status.test.ts (modified)


## Recipe
Mode `unit`, bindings recipe `anthill-harness/`: `npm test` (runs in full, no arguments).


## Test results (test-runner, test-report.md)

Result: pass

## Runs

| Recipe | Command | Exit code | Passed | Failed | Skipped |
|---|---|---|---|---|---|
| unit (anthill-harness/) | `npm test` (in anthill-harness/) | 0 | 522 | 0 | 1 |

Totals from the run: tests 523, pass 522, fail 0, cancelled 0, skipped 1, todo 0.

Compile gate run alongside (acceptance line 5): `npm run typecheck` (in anthill-harness/), exit 0, output `> tsc --noEmit`.


## Acceptance checks (test-runner, test-report.md)

1. passed. Command: `npm test` (recipe run). Exit code 0. Cases: 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 17, 19, 29.
2. passed. Command: `npm test` (recipe run). Exit code 0. Cases: 15, 20.
3. passed. Command: `npm test` (recipe run). Exit code 0. Cases: 24, 25, 26, 27, 28.
4. passed. Command: `npm test` (recipe run). Exit code 0. Cases: 12, 14, 21, 22, 23, 27, 30.
5. passed. Command: `npm run typecheck` (exit 0) and `npm test` (recipe run, exit 0) in anthill-harness/. Cases: none specific (suite-level).
6. pending. Owner: controller. Reason: [controller] live run with a low token budget and hardStop; not run by the test runner.


## Commits
- ab97ee8
- 355072b

- 947513c ANT-87: tests for the watchdog, watch.json, watch command and hard stop
- 0463511 ANT-87: fix tests (alert order, regexes, path separator, clear reason)
- 1ba1628 ANT-87: status test case 30 uses fmt for budget_tokens alert line

## Log
- 2026-12-21T00:15:24Z new by worker:01dcc8f6
- 2026-12-21T08:06:16Z plan research=none spec=full test=unit acceptance by worker:01dcc8f6
- 2026-12-21T08:06:16Z attach context anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-21T08:06:16Z claim (from new) by task-loop:ANT-87 (session 01dcc8f6…)
- 2026-12-21T08:06:29Z stage spec by task-loop:ANT-87
- 2026-12-21T08:13:14Z stage implement by task-loop:ANT-87
- 2026-12-21T08:17:59Z stage write-tests by task-loop:ANT-87
- 2026-12-21T08:24:02Z stage run-tests by task-loop:ANT-87
- 2026-12-21T08:25:58Z stage write-tests by task-loop:ANT-87
- 2026-12-21T08:26:50Z stage run-tests by task-loop:ANT-87
- 2026-12-21T08:28:00Z stage write-tests by task-loop:ANT-87
- 2026-12-21T08:28:15Z stage run-tests by task-loop:ANT-87
- 2026-12-21T08:29:16Z stage deliver by task-loop:ANT-87
- 2026-12-21T08:29:16Z deliver by task-loop:ANT-87
- 2026-12-21T08:30:15Z close --done by worker:01dcc8f6: Delivered; controller live check: budgetTokens 15000 + hardStop stopped the run at 15506 (exit 4, resumable), harness watch printed the alert and STOP and exited 4, report.md has the Watchdog section

---
title: 'Harness: supervisor channel for escalations and messages'
value: The observing supervisor session learns at once when a run halts for a missing feature or needs a decision, instead of polling
status: done
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: full
test: [unit]
hint: cli
created-at: "2026-12-21T00:15:24Z"
claimed-at: "2026-12-21T08:30:31Z"
claimed-by: task-loop:ANT-85
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T08:46:03Z"
closed-at: "2026-12-21T08:48:01Z"
---

## Description
Needed by anthill-harness/scenarios/spark-gui.md (escape hatch). Today the escalate tool records an escalation and pauses the run with exit 3 (HARNESS_SPEC.md §5, §6), but nothing outside the run is told. Wanted: (1) a notify hook: on escalate (and on run end/fail), the harness runs a configured command or writes a line to a configured outbox file that a supervisor session can watch with a Monitor; (2) the system prompt of every frame states the escape hatch: when the agent is blocked — the harness lacks a capability it needs, a harness bug, or a technical restriction (environment, tooling) — it stops all work and escalates rather than working around it; missing features in the target project are not blockers (the agent may change the target within its mission); (3) a 'harness answer <run> <text>' path (resume with an answer exists, §11) documented for the supervisor side. Keep it provider-neutral (core, not the Claude adapter).

## Acceptance
- Config key `notify` takes an outbox file path and/or a command. On escalate, run end (done, failed, interrupted) and each watchdog alert and stop, the harness appends one JSON line to the outbox (ts, run id, run dir, kind, frame, a one-line summary, and for an escalation its question, options and the resume command) and runs the command with the same JSON on stdin; a failing or slow command (timeout from config) is logged as an error event and never stops the run.
- Every frame's system prompt states the escape hatch: when the agent is blocked because the harness lacks a capability it needs, a harness bug, or a technical restriction (environment, tooling), it stops work and escalates instead of working around it; a feature missing from the target project is not a blocker, and the agent may change the target within its mission.
- `harness answer <run> <text>` resumes an escalated run with the answer (the same path as `resume --answer`), and HARNESS_SPEC.md documents the supervisor side: watch the outbox with a Monitor, read the escalation, answer or resume.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`, with tests for the outbox lines per kind, the command hook with its stdin and its failure and timeout handling, the prompt text, and `harness answer`.
- [controller] A live run whose goal needs a harness capability that does not exist escalates, the outbox line appears, and `harness answer` resumes it.

## Triage

## Plan

## Evidence
**2026-12-21T08:46:03Z** — task-loop:ANT-85
.anthill/backlog/work/ANT-85/evidence.md: tests pass, acceptance 4 passed, 1 pending (controller: 1)
# Evidence — ANT-85

Path: tested

## Build gate (implementer, api.md)

`cd anthill-harness && npm run typecheck` exit 0
```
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

Acceptance lines: A1 notify channel (outbox line + command + failure/timeout), A2 escape-hatch prompt, A3 `answer`, A4 tests exist.

test/notify.test.ts
1. disabled notifier no-op, no event -> A1
2. outbox line fields (ts, runId, runDir, workdir, kind, frame, summary, status) -> A1
3. lines appended in order, never overwritten -> A1
4. relative outbox resolves against workdir -> spec Design
5. escalation notice keeps question, options, escalation, path, resume -> A1
6. multi-line summary forced to one line -> A1 ("one-line summary")
7. successful delivery appends one `notify` event -> spec Notifier
8. watchNotice watchdog / watchdog_stop summaries and fields; budget_usd and stall formats -> A1
9. resumeCommand resume and answer forms -> A1 (resume command)
10. command receives same JSON on stdin; command-only; once per notice in order -> A1
11. non-zero exit, ENOENT, timeout (0.3 s) each give one `error` event where notify; flush resolves -> A1
12. send returns at once -> spec Notifier
13. unwritable outbox: error event, command still runs -> spec Edge cases
14. flush never rejects when emit throws -> spec Notifier
15. runHook ok / exit / error / timeout / large stdin to a non-reading child / stdin+cwd -> A1

test/config.test.ts
16. notify defaults; accepts valid; rejects unknown key, empty command, empty outbox, string command, timeout <= 0; withDefaults fills; partial merge -> A1

test/render.test.ts
17. FRAME_SYSTEM and DELEGATE_SYSTEM escape-hatch text -> A2

test/watchdog.test.ts
18. notify dep once per raised alert (latched not repeated); hardStop gives one watchdog_stop for two rules; none without hardStop or for non-budget rule; throwing notify swallowed; replay does not notify -> A1

test/notify-engine.test.ts
19. done / failed run_end; interrupted run_end with resume -> A1
20. escalation notice (question, options, frame, path, answer resume) and no run_end; run_end after answer -> A1
21. lock released before terminal notices -> spec Routing
22. watchdog alert notice; hardStop notices then run_end interrupted -> A1
23. failing and slow command leave run done with one error event; channels off write nothing -> A1
24. every frame request system contains the escape hatch -> A2

test/cli.test.ts
25. answer resumes escalated run to done and records the answer; parseArgs accepts options, rejects --json; USAGE names answer -> A3
26. answer on done run, wrong arg count, unknown run -> exit 2; --log-dir finds run -> A3

### Files
- anthill-harness/test/notify.test.ts (new)
- anthill-harness/test/notify-engine.test.ts (new)
- anthill-harness/test/config.test.ts
- anthill-harness/test/render.test.ts
- anthill-harness/test/watchdog.test.ts
- anthill-harness/test/cli.test.ts

### Recipe
Mode `unit`: bindings recipe `anthill-harness/` — `npm test` (no arguments; runs in full).

## Test results (test-runner)

Result: pass

### Runs

- Recipe `unit` (anthill-harness/): `npm test` (no arguments), exit 0, passed 578, failed 0, skipped 1, total 579.

## Acceptance checks (test-runner, test-report.md)

1. passed — Config key `notify` takes an outbox file path and/or a command. On escalate, run end (done, failed, interrupted) and each watchdog alert and stop, the harness appends one JSON line to the outbox (ts, run id, run dir, kind, frame, a one-line summary, and for an escalation its question, options and the resume command) and runs the command with the same JSON on stdin; a failing or slow command (timeout from config) is logged as an error event and never stops the run.
   - command: `npm test` (unit recipe run), exit 0
   - cases: 1, 2, 3, 5, 6, 8, 9, 10, 11, 15, 16, 18, 19, 20, 22, 23
   - tail: `✔ notify: a throwing notify never reaches the caller`; `ℹ pass 578`; `ℹ fail 0`
2. passed — Every frame's system prompt states the escape hatch: when the agent is blocked because the harness lacks a capability it needs, a harness bug, or a technical restriction (environment, tooling), it stops work and escalates instead of working around it; a feature missing from the target project is not a blocker, and the agent may change the target within its mission.
   - command: `npm test` (unit recipe run), exit 0
   - cases: 17, 24
   - tail: `✔ FRAME_SYSTEM and DELEGATE_SYSTEM escape-hatch text`; `✔ every frame request system contains the escape hatch`
3. passed — `harness answer <run> <text>` resumes an escalated run with the answer (the same path as `resume --answer`), and HARNESS_SPEC.md documents the supervisor side: watch the outbox with a Monitor, read the escalation, answer or resume.
   - command: `npm test` (unit recipe run), exit 0
   - cases: 25, 26
   - tail: `✔ answer resumes escalated run to done and records the answer`; `✔ answer on done run, wrong arg count, unknown run -> exit 2`
4. passed — `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`, with tests for the outbox lines per kind, the command hook with its stdin and its failure and timeout handling, the prompt text, and `harness answer`.
   - command: `npm run typecheck` (exit 0, output `> tsc --noEmit`); `npm test` (unit recipe run, exit 0)
   - cases: 1-26
   - tail: typecheck `> tsc --noEmit`; npm test `ℹ pass 578`, `ℹ fail 0`
5. pending — owner: controller. reason: `[controller]` line: requires a live run; not run by the test-runner.

## Commits (from api.md and tests.md)

From api.md:
```
dc2b546
d7992ae
```

From tests.md:
```
5d44eaf
```

## Log
- 2026-12-21T00:15:24Z new by worker:01dcc8f6
- 2026-12-21T08:30:31Z plan research=none spec=full test=unit acceptance by worker:01dcc8f6
- 2026-12-21T08:30:31Z attach context anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-21T08:30:31Z claim (from new) by task-loop:ANT-85 (session 01dcc8f6…)
- 2026-12-21T08:30:42Z stage spec by task-loop:ANT-85
- 2026-12-21T08:35:20Z stage implement by task-loop:ANT-85
- 2026-12-21T08:38:26Z stage write-tests by task-loop:ANT-85
- 2026-12-21T08:40:40Z stage run-tests by task-loop:ANT-85
- 2026-12-21T08:42:03Z stage write-tests by task-loop:ANT-85
- 2026-12-21T08:42:24Z stage run-tests by task-loop:ANT-85
- 2026-12-21T08:43:55Z stage write-tests by task-loop:ANT-85
- 2026-12-21T08:44:41Z stage run-tests by task-loop:ANT-85
- 2026-12-21T08:46:03Z stage deliver by task-loop:ANT-85
- 2026-12-21T08:46:03Z deliver by task-loop:ANT-85
- 2026-12-21T08:48:01Z close --done by worker:01dcc8f6: Delivered; controller live check: Slack goal escalated at F-0001 with options (no workaround), outbox got the escalation line with resume command, harness answer resumed it to done (exit 0) with a run_end outbox line

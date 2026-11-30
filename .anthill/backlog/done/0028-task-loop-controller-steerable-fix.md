---
title: 'Task loop: controller-steerable fix routing (instructions.md for all roles, misrouted, Arrange rule)'
summary: 'task-loop: every role reads instructions.md; CLASSIFY honours routing and the Arrange rule; misrouted reroute counts as a fix round; runner environment errors block without classify'
value: Removes the re-run spiral that cost BH-182 ~0.5M tokens of no-op relaunches; environment fixes retry one stage instead of the whole loop
workstream: framework
status: done
dispatch: approved
disposition: interactive
priority: high
reporter: supervisor
change-type: contract-edit
risk: reversible
verify: cd anthill-claude && node --test tests/
source: battlehounds task-loop trial 2026-11-30
created-at: "2026-11-30T08:15:02Z"
triaged-at: "2026-11-30T08:34:30Z"
claimed-at: "2026-11-30T08:37:34Z"
claimed-by: task-loop:ANT-28
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T09:01:38Z"
closed-at: "2026-11-30T09:03:11Z"
---

## Description
BH-182 spent ~1.2M subagent tokens on its test stage across five runs for what became a one-line test edit. Causes in anthill-claude/workflows/task-loop.js:
1. The lead's CLASSIFY contract does not read instructions.md, so a controller-written routing ("test writer fixes") had no effect; the same test defect went to the implementer twice.
2. The classifier lacks the rule: a test whose own setup (Arrange) prevents the behaviour under test is a test-bug.
3. An implementer that correctly refuses to edit a test can only escalate; the loop should accept a `misrouted` return and send that fix round to the test-writer once.
4. No re-entry point: every environment fix needs a full relaunch (plan + run-tests + classify, ~70k tokens). Add a launch argument `startAt: write-tests | run-tests | implement` — plan still claims, then the loop jumps to that stage.

Also update docs/specs/spec-task-loop.md and tests/task-loop.spec.mjs.

## Acceptance
- Every role contract reads `instructions.md` when it is filled (one line in the shared frame); the spec's slot-consumer table lists all roles for `instructions.md`.
- The lead's CLASSIFY contract reads `instructions.md`; a controller routing written there (e.g. "the test-writer fixes") decides the fixing role, except that an unlisted test or a failing acceptance check never goes to the test-writer. Precedence stated in one sentence: evidence rules, then controller routing, then the cause definitions.
- The CLASSIFY contract states: a failing test whose own setup (Arrange) prevents the behaviour under test is a test-bug.
- The implementer return schema accepts a `misrouted` status (with a reason) in a fix round; the loop sends the fix to the test-writer and the reroute counts as a fix round (`MAX_FIX_ROUNDS` is the only bound; no separate counter or escalation). `misrouted` outside a fix round blocks.
- A test-runner `Result: error` whose cause is the environment returns blocked (environment) directly, without a classify call.
- No `startAt` launch argument: re-entry is `anthill backlog work <KEY> --clear <slot>` plus relaunch, steered through `instructions.md`.
- docs/specs/spec-task-loop.md states all of the above, self-contained.
- tests/task-loop.spec.mjs covers: every contract reads instructions.md; CLASSIFY routing and the Arrange rule text; `misrouted` reroute counted as a fix round and blocked outside one; runner environment error blocks without classify.
- `node --test tests/` and `claude plugin test .` pass in anthill-claude/; `claude plugin validate .` exit 0; CHANGELOG.md has an Unreleased entry.

## Triage
User mission 2026-11-30.

## Evidence
**2026-11-30T08:47:20Z** — task-loop:ANT-28
.anthill/backlog/work/ANT-28/evidence.md: build exit 0; tests pass (node 257 passed/0 failed, plugin 29 passed/0 failed); acceptance checks 5/5 passed
# Evidence — ANT-28

Path: tested
**2026-11-30T09:01:38Z** — task-loop:ANT-28
.anthill/backlog/work/ANT-28/evidence.md: build exit 0; tests pass (node 248 passed/0 failed, plugin 29 passed/0 failed); acceptance checks 5/5 passed
# Evidence — ANT-28

Path: tested

## Build gate (implementer, api.md)
## Build gate
`cd anthill-claude && claude plugin validate .` exit 0 (last line: `✔ Validation passed with warnings`)

## Compile gate (test-writer, tests.md)
## Compile gate
- `cd anthill-claude && claude plugin validate .` exit 0; last line: `✔ Validation passed with warnings`; `node --check tests/task-loop.spec.mjs` ok

## Test results (test-runner)
Result: pass

## Runs
- unit (node): `node --test tests/` in anthill-claude (branch task-loop-ANT-28, clean tree); exit 0; passed 248, failed 0, skipped 0 (tests 248).
- unit (plugin): `claude plugin test .` in anthill-claude; exit 0; passed 29, failed 0, skipped 0.

## Acceptance checks (test-runner, test-report.md)
- check: node --test tests/ and claude plugin test . pass | command: recorded from recipe runs above | exit code: 0 (node), 0 (plugin test) | passed: true
- check: claude plugin validate . exit 0 | command: `claude plugin validate .` | exit code: 0 | passed: true | tail: "✔ Validation passed with warnings"
- check: CHANGELOG.md has an Unreleased entry | command: `grep -n -m3 "Unreleased" CHANGELOG.md` | exit code: 0 | passed: true | tail: "3:## Unreleased"
- check: docs/specs/spec-task-loop.md states startAt-free re-entry, misrouted and instructions.md behaviour | command: `grep -c -E "startAt|misrouted|instructions.md|Arrange" docs/specs/spec-task-loop.md` | exit code: 0 | passed: true | tail: "26"
- check: tests/task-loop.spec.mjs covers every contract reads instructions.md; CLASSIFY routing and the Arrange rule text; misrouted reroute counted as a fix round and blocked outside one; runner environment error blocks without classify | command: recorded from recipe run (node --test tests/) above | exit code: 0 | passed: true

## Commits (from api.md and tests.md)
api.md:
## Commits
86e0f21

tests.md:
## Commits
- see git log on task-loop-ANT-28 (message prefix "ANT-28: rework tests")

## Build gate (implementer, api.md)
## Build gate
`cd anthill-claude && claude plugin validate .` exit 0 (Validation passed with warnings)

## Compile gate (test-writer, tests.md)
## Compile gate
`cd anthill-claude && claude plugin validate .` exit 0 ("Validation passed with warnings"); `node --check tests/task-loop.spec.mjs` exit 0.

## Test results (test-runner)
Result: pass

## Runs
- unit (node): `node --test tests/` in anthill-claude (branch task-loop-ANT-28, clean tree); exit 0; passed 257, failed 0, skipped 0 (tests 257).
- unit (plugin): `claude plugin test .` in anthill-claude; exit 0; passed 29, failed 0, skipped 0.


## Acceptance checks (test-runner, test-report.md)
## Acceptance checks
- check: node --test tests/ and claude plugin test . pass | command: recorded from recipe runs above | exit code: 0 (node), 0 (plugin test) | passed: true
- check: claude plugin validate . exit 0 | command: `claude plugin validate .` | exit code: 0 | passed: true | tail: "✔ Validation passed with warnings"
- check: CHANGELOG.md has an Unreleased entry | command: `grep -n -m3 "Unreleased" CHANGELOG.md` | exit code: 0 | passed: true | tail: "3:## Unreleased"
- check: docs/specs/spec-task-loop.md states startAt and misrouted behaviour | command: `grep -c -E "startAt|misrouted|instructions.md|Arrange" docs/specs/spec-task-loop.md` | exit code: 0 | passed: true | tail: "37"
- check: tests/task-loop.spec.mjs covers CLASSIFY routing, Arrange rule, misrouted once then escalate, startAt values and bad-args cases | command: recorded from recipe run (node --test tests/) above | exit code: 0 | passed: true


## Commits (from api.md and tests.md)
api.md:
## Commits
eb4fbd2
e20c2c9

tests.md:
## Commits
6688fdc, 8f56083 (anthill-claude, branch task-loop-ANT-28)

## Log
- 2026-11-30T08:15:02Z new by worker:676b3663
- 2026-11-30T08:34:30Z triage → framework by worker:89d60455
- 2026-11-30T08:34:30Z approve by worker:89d60455
- 2026-11-30T08:37:34Z claim by task-loop:ANT-28 (session 89d60455…)
- 2026-11-30T08:37:35Z stage plan by task-loop:ANT-28
- 2026-11-30T08:37:41Z stage spec by task-loop:ANT-28
- 2026-11-30T08:37:44Z stage explore by task-loop:ANT-28
- 2026-11-30T08:39:18Z stage spec by task-loop:ANT-28
- 2026-11-30T08:40:44Z stage implement by task-loop:ANT-28
- 2026-11-30T08:42:19Z stage write-tests by task-loop:ANT-28
- 2026-11-30T08:44:07Z stage run-tests by task-loop:ANT-28
- 2026-11-30T08:45:13Z stage implement by task-loop:ANT-28
- 2026-11-30T08:45:34Z stage run-tests by task-loop:ANT-28
- 2026-11-30T08:46:32Z stage write-tests by task-loop:ANT-28
- 2026-11-30T08:46:46Z stage run-tests by task-loop:ANT-28
- 2026-11-30T08:47:14Z stage deliver by task-loop:ANT-28
- 2026-11-30T08:47:20Z deliver by task-loop:ANT-28
- 2026-11-30T08:57:20Z close --reject by worker:89d60455: Design review (scratchpad 2026-11-30-task-loop-redesign.md, user decision): drop startAt; misrouted counts as a fix round; every role reads instructions.md; runner environment errors block without classify
- 2026-11-30T08:57:20Z work --clear spec by worker:89d60455
- 2026-11-30T08:57:20Z work --clear api by worker:89d60455
- 2026-11-30T08:57:20Z work --clear tests by worker:89d60455
- 2026-11-30T08:57:20Z work --clear test-report by worker:89d60455
- 2026-11-30T08:57:50Z stage spec by task-loop:ANT-28
- 2026-11-30T08:57:59Z stage implement by task-loop:ANT-28
- 2026-11-30T08:58:52Z stage write-tests by task-loop:ANT-28
- 2026-11-30T08:59:34Z stage run-tests by task-loop:ANT-28
- 2026-11-30T09:00:22Z stage write-tests by task-loop:ANT-28
- 2026-11-30T09:00:58Z stage run-tests by task-loop:ANT-28
- 2026-11-30T09:01:36Z stage deliver by task-loop:ANT-28
- 2026-11-30T09:01:38Z deliver by task-loop:ANT-28
- 2026-11-30T09:03:11Z close --done by worker:89d60455: Every role reads instructions.md; CLASSIFY routing precedence + Arrange rule; misrouted reroute counts as a fix round; Result: error blocks without classify; no startAt. Verified: node 248/0, plugin 29/0 on merged branch. Returned acceptance list was stale (ANT-36).

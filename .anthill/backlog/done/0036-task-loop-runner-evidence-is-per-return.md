---
title: 'Task loop: runner evidence is per-return; no stale acceptance checks survive a later round'
summary: task-loop runner evidence is overwritten per return; no stale acceptance checks
value: 'A delivered item''s evidence never shows a failing check from an earlier round beside Result: pass'
workstream: bugs
status: done
dispatch: approved
disposition: auto
priority: high
reporter: supervisor
change-type: bugfix
risk: reversible
verify: cd anthill-claude && node --test tests/
created-at: "2026-11-30T08:58:03Z"
triaged-at: "2026-11-30T08:59:06Z"
claimed-at: "2026-11-30T09:03:18Z"
claimed-by: task-loop:ANT-36
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T09:05:21Z"
closed-at: "2026-11-30T09:05:35Z"
---

## Description
ANT-28's first run returned tests `Result: pass` while its evidence held an acceptance check with `passed: false` from an earlier fix round. Cause: `recordChecks` (anthill-claude/workflows/task-loop.js ~155) replaces `out.evidence.acceptance` only when the runner's return carries `acceptanceChecks`, which is optional in the `RUN_TESTS` schema (~77). Design review: .anthill/supervisor/scratchpad/2026-11-30-task-loop-redesign.md §P16 (F6).

## Acceptance
- `acceptanceChecks` is required in the `RUN_TESTS` return schema (an empty array when the item names none).
- Every runner return overwrites `out.evidence.tests` and `out.evidence.acceptance` unconditionally; nothing from an earlier round survives.
- A test in tests/task-loop.spec.mjs: a fix loop whose first runner fails an acceptance check and whose last runner passes returns evidence with only the last runner's checks; it fails before the fix and passes after.
- docs/specs/spec-task-loop.md states the per-return rule.
- `node --test tests/` and `claude plugin test .` pass in anthill-claude/; `claude plugin validate .` exit 0; CHANGELOG.md has an Unreleased entry.

## Triage
Design review P16a; user decision 2026-11-30.

## Evidence
**2026-11-30T09:05:21Z** — task-loop:ANT-36
.anthill/backlog/work/ANT-36/evidence.md: build exit 0, tests pass (node 252/0, plugin test 29/0), acceptance checks 8/8 passed
# Evidence — ANT-36

Path: tested

## Build gate

`claude plugin validate .` (anthill-claude/), exit 0: Validation passed with warnings
## Compile gate

- `claude plugin validate .` (anthill-claude/), exit 0: Validation passed with warnings
## Test results

Result: pass


### unit (recipe), anthill-claude/
- Command: `node --test tests/`
  - Exit code: 0
  - Counts: passed 252, failed 0, skipped 0 (todo 0)
- Command: `claude plugin test .`
  - Exit code: 0
  - Counts: passed 29, failed 0, skipped not reported (2 files)

## Acceptance checks


- Check: `acceptanceChecks` is required in the `RUN_TESTS` return schema (an empty array when the item names none). Note: test "ANT-36: RUN_TESTS schema requires acceptanceChecks".
  - Command: `node --test tests/task-loop.spec.mjs`
  - Exit code: 0
  - Passed: true
  - Tail:
    ```
    ✔ ANT-36: RUN_TESTS schema requires acceptanceChecks (0.1609ms)
    ✔ ANT-36: an empty acceptanceChecks on the last runner return drops an earlier failing check (0.9506ms)
    ✔ ANT-36: a missing acceptanceChecks array on the last runner return yields empty checks, not stale ones (0.1812ms)
    ✔ ANT-36: evidence holds only the last runner return checks and tests across fix rounds (0.2062ms)
    ℹ tests 102
    ℹ pass 102
    ℹ fail 0
    ```
- Check: Every runner return overwrites `out.evidence.tests` and `out.evidence.acceptance` unconditionally; nothing from an earlier round survives.
  - Command: `node --test tests/task-loop.spec.mjs`
  - Exit code: 0
  - Passed: true
  - Tail: same output as the check above.
- Check: A fix-loop test in tests/task-loop.spec.mjs returns evidence with only the last runner's checks.
  - Command: `node --test tests/task-loop.spec.mjs`
  - Exit code: 0
  - Passed: true
  - Tail: same output as the check above.
- Check: docs/specs/spec-task-loop.md states the per-return rule.
  - Command: `grep -n -i "acceptanceChecks\|replaces" docs/specs/spec-task-loop.md`
  - Exit code: 0
  - Passed: true
  - Tail:
    ```
    1011:  trivial path it is absent when the return carries no `acceptanceChecks`. On
    1012:  the tested path `acceptanceChecks` is required on every test-runner return
    1013:  (an empty array when the item names none), and each runner return replaces
    ```
- Check: `node --test tests/` passes in anthill-claude/.
  - Command: `node --test tests/` (recipe run, recorded from Runs above)
  - Exit code: 0
  - Passed: true
- Check: `claude plugin test .` passes in anthill-claude/.
  - Command: `claude plugin test .` (recipe run, recorded from Runs above)
  - Exit code: 0
  - Passed: true
- Check: `claude plugin validate .` exit 0.
  - Command: `claude plugin validate .`
  - Exit code: 0
  - Passed: true
  - Tail:
    ```
    ⚠ Found 1 plugin directory warning:
    ❯ .claude-plugin/plugin.json icon: No icon (ICON_MISSING).
    The directory also runs a safety scan and a policy review that this command does not.
    ✔ Validation passed with warnings
    ```
- Check: CHANGELOG.md has an Unreleased entry.
  - Command: `grep -n -i -A3 "unreleased" CHANGELOG.md`
  - Exit code: 0
  - Passed: true
  - Tail:
    ```
    3:## Unreleased
    4-
    5-- task-loop (ANT-36): runner evidence is per-return. `acceptanceChecks` is required on the test-runner return, and every runner return replaces `out.evidence.acceptance` (and `tests`), so no check from an earlier fix round survives.
    ```

## Commits

a85bb07

See git log on task-loop-ANT-36 ("ANT-36: regression tests for per-return runner evidence").

## Log
- 2026-11-30T08:58:03Z new by worker:89d60455
- 2026-11-30T08:59:06Z triage → bugs by worker:89d60455
- 2026-11-30T08:59:07Z approve by worker:89d60455
- 2026-11-30T09:03:18Z claim by task-loop:ANT-36 (session 89d60455…)
- 2026-11-30T09:03:18Z stage plan by task-loop:ANT-36
- 2026-11-30T09:03:21Z stage spec by task-loop:ANT-36
- 2026-11-30T09:03:32Z stage explore by task-loop:ANT-36
- 2026-11-30T09:03:54Z stage implement by task-loop:ANT-36
- 2026-11-30T09:04:15Z stage write-tests by task-loop:ANT-36
- 2026-11-30T09:04:39Z stage run-tests by task-loop:ANT-36
- 2026-11-30T09:05:21Z stage deliver by task-loop:ANT-36
- 2026-11-30T09:05:21Z deliver by task-loop:ANT-36
- 2026-11-30T09:05:35Z close --done by worker:89d60455: acceptanceChecks required in RUN_TESTS; runner evidence overwritten per return; regression test; node 252/0, plugin 29/0; merged to anthill-claude main

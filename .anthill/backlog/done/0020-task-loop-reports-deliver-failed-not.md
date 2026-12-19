---
title: 'Task loop reports ''deliver failed: not run'' when the delivering agent delivered but omitted the optional delivery field'
summary: delivery is a required field of the implementer and test-runner returns, so a delivering agent always reports whether deliver ran and its exit code
value: ANT-18's runner delivered the item (evidence written, status validation) but left the optional delivery object out of its structured return; the script ended the run blocked and its controller command then overwrote validation with blocked. A false block on a successful run costs a manual diagnosis every time.
workstream: bugs
status: done
dispatch: approved
disposition: auto
priority: high
reporter: supervisor
change-type: bugfix
risk: reversible
verify: cd anthill-claude && node --test tests/
created-at: "2026-11-29T11:55:12Z"
triaged-at: "2026-11-29T11:55:12Z"
claimed-at: "2026-11-29T11:55:18Z"
claimed-by: task-loop:ANT-20
session: ebd88f27-6489-449c-8eb2-b2da4baad47a
delivered-at: "2026-11-29T11:57:15Z"
closed-at: "2026-11-29T11:57:40Z"
---

## Description

## Acceptance
- In `workflows/task-loop.js` the `delivery` object is a required property of the `IMPLEMENT` and `RUN_TESTS` structured returns, with required members `ran` (boolean) and `exitCode` (integer); an agent that does not deliver returns `{ ran: false, exitCode: 0 }`.
- The implementer and test-runner role contracts state that `delivery` is always returned and what to put in it in each case (delivered, not delivering, deliver command failed).
- A run whose delivering agent returns `delivery.ran: true, exitCode: 0` ends `delivered`; `ran: false` on a delivering call still ends `blocked` with the existing reason.
- `tests/task-loop.spec.mjs` covers the schema requirement (both schemas list `delivery` in `required`) and both outcomes; existing stubs are updated to return `delivery`. `node --test tests/` and `claude plugin test .` pass.
- `docs/specs/spec-task-loop.md` §3.10 shows `delivery` as required in both schemas.

## Triage
Lands in anthill-claude workflows/task-loop.js (IMPLEMENT and RUN_TESTS schemas, role contracts), spec §3.10, tests.

## Evidence
**2026-11-29T11:57:15Z** — task-loop:ANT-20
anthill-claude/: claude plugin validate exit 0; node --test 205 pass 0 fail; claude plugin test 29 pass 0 fail
# Evidence — ANT-20

Path: tested

## Build gate (implementer, api.md)
Command: `claude plugin validate .` (in anthill-claude/)
Exit code: 0
Tail: Validation passed with warnings

## Compile gate (test-writer, tests.md)
Command: `claude plugin validate .` (in anthill-claude/)
Exit code: 0
Tail: Validation passed with warnings

## Test results (test-runner)
Result: pass

## Runs

### Run 1: node --test tests/
- Directory: anthill-claude/
- Command: `node --test tests/`
- Exit code: 0
- Counts: passed 205, failed 0, skipped 0

### Run 2: claude plugin test .
- Directory: anthill-claude/
- Command: `claude plugin test .`
- Exit code: 0
- Counts: passed 29, failed 0, skipped 0 (Ran 29 tests across 2 files)

## Commits
4f9d4dd

f525e6f (branch main of anthill-claude; task-loop-ANT-20 branch not advanced)

## Log
- 2026-11-29T11:55:12Z new by worker:ebd88f27
- 2026-11-29T11:55:12Z triage → bugs by worker:ebd88f27
- 2026-11-29T11:55:12Z approve by worker:ebd88f27
- 2026-11-29T11:55:18Z claim by task-loop:ANT-20 (session ebd88f27…)
- 2026-11-29T11:55:18Z stage plan by task-loop:ANT-20
- 2026-11-29T11:55:28Z stage spec by task-loop:ANT-20
- 2026-11-29T11:55:33Z stage explore by task-loop:ANT-20
- 2026-11-29T11:55:48Z stage implement by task-loop:ANT-20
- 2026-11-29T11:56:22Z stage write-tests by task-loop:ANT-20
- 2026-11-29T11:56:51Z stage run-tests by task-loop:ANT-20
- 2026-11-29T11:57:15Z stage deliver by task-loop:ANT-20
- 2026-11-29T11:57:15Z deliver by task-loop:ANT-20
- 2026-11-29T11:57:40Z close --done by worker:ebd88f27: delivery required in IMPLEMENT and RUN_TESTS returns; runner evidence 205/205 + 29/29, supervisor re-run identical; anthill-claude main f525e6f

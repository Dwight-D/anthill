---
title: 'Task loop: the delivering agent produces the evidence the item''s Acceptance names, not only the bindings gate'
summary: Implementer (trivial path) and test-runner (tested path) run and record every evidence command the item's Acceptance names, in addition to the bindings gates
value: ANT-15's acceptance asked for a PowerShell parse check; the implementer delivered only go build/vet, which says nothing about a .ps1 file, and the supervisor had to run the check by hand. Evidence that ignores the item's own acceptance defeats closing on evidence.
workstream: dev
status: done
dispatch: approved
disposition: interactive
priority: high
reporter: supervisor
change-type: contract-edit
risk: behavior-change
verify: cd anthill-claude && node --test tests/
created-at: "2026-11-29T11:30:39Z"
triaged-at: "2026-11-29T11:30:39Z"
claimed-at: "2026-11-29T11:30:55Z"
claimed-by: task-loop:ANT-18
session: ebd88f27-6489-449c-8eb2-b2da4baad47a
delivered-at: "2026-11-29T11:54:27Z"
closed-at: "2026-11-29T11:55:12Z"
---

## Description

## Acceptance
- The implementer's role contract (trivial path) and the test-runner's (tested path) tell the delivering agent to run every evidence command or check that the item's `## Acceptance` names and to record each (command, exit code, last lines) in `evidence.md` under its own heading, alongside the bindings gates.
- An acceptance evidence check that fails is a failed stage, not a delivery: trivial path returns blocked with the reason; tested path enters the fix loop like a failing test.
- The implementer still writes and runs no tests on the tested path.
- `tests/task-loop.spec.mjs` covers both behaviours; `node --test tests/` and `claude plugin test .` pass.
- `docs/specs/spec-task-loop.md` states the rule in the role contracts and the evidence file structure.

## Triage
Wave 6 dogfood (c): spec preset then build. Lands in anthill-claude (workflows/task-loop.js role contracts, spec, tests).

## Evidence
**2026-11-29T11:54:27Z** — task-loop:ANT-18
/e/Dev/frameworks/anthill/.anthill/backlog/work/ANT-18/evidence.md: build exit 0, tests pass (node --test 201/0, plugin test 29/0)
# Evidence — ANT-18

Path: tested

## Build gate (implementer, api.md)

- Command: `claude plugin validate .` (in `anthill-claude/`)
- Exit code: 0
- Tail: `✔ Validation passed with warnings`

## Compile gate (test-writer, tests.md)

- Command: `claude plugin validate .` (in `anthill-claude/`); also `node --check tests/task-loop.spec.mjs`
- Exit code: 0
- Tail: `✔ Validation passed with warnings`

## Test results (test-runner)

Result: pass

## Runs

### Run 1 — unit (node)
- Command: `node --test tests/` (cwd anthill-claude/)
- Exit code: 0
- Passed: 201, Failed: 0, Skipped: 0 (todo 0, cancelled 0)

### Run 2 — unit (plugin)
- Command: `claude plugin test .` (cwd anthill-claude/)
- Exit code: 0
- Passed: 29, Failed: 0, Skipped: 0 (reported: 29 pass, 0 fail; 29 tests across 2 files)

## Commits

From api.md:

3894510

From tests.md:

bab11cb

## Log
- 2026-11-29T11:30:39Z new by worker:ebd88f27
- 2026-11-29T11:30:39Z triage → dev by worker:ebd88f27
- 2026-11-29T11:30:39Z approve by worker:ebd88f27
- 2026-11-29T11:30:55Z claim by task-loop:ANT-18 (session ebd88f27…)
- 2026-11-29T11:30:55Z stage plan by task-loop:ANT-18
- 2026-11-29T11:31:00Z stage explore by task-loop:ANT-18
- 2026-11-29T11:31:28Z stage spec by task-loop:ANT-18
- 2026-11-29T11:35:41Z stage spec-review by task-loop:ANT-18
- 2026-11-29T11:51:28Z stage implement by task-loop:ANT-18
- 2026-11-29T11:53:38Z stage write-tests by task-loop:ANT-18
- 2026-11-29T11:54:09Z stage run-tests by task-loop:ANT-18
- 2026-11-29T11:54:27Z stage deliver by task-loop:ANT-18
- 2026-11-29T11:54:27Z deliver by task-loop:ANT-18
- 2026-11-29T11:54:35Z block (from validation) by worker:ebd88f27: deliver by test-runner failed: not run
- 2026-11-29T11:55:12Z close --done (from blocked) by worker:ebd88f27: Acceptance checks run and recorded by the delivering agent, script-side guards, 11 new tests; runner evidence 201/201 + 29/29, supervisor re-run identical; merged anthill-claude main. Run reported a false 'blocked' (see ANT-20).

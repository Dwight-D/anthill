---
title: 'Task loop: role contracts follow the bindings branch policy'
summary: task-loop role contracts follow the bindings branch policy; a work-branch run returns the checkout to the base branch
value: Runs commit where the project says, consistently; no checkout switching under concurrent workers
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
triaged-at: "2026-11-30T08:33:13Z"
claimed-at: "2026-11-30T08:33:22Z"
claimed-by: task-loop:ANT-27
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T08:37:10Z"
closed-at: "2026-11-30T08:37:26Z"
---

## Description
The implementer, test-writer and test-runner contracts in anthill-claude/workflows/task-loop.js (lines ~489, ~497, ~502) hard-code "work branch task-loop-<KEY>, never commit on main". A project whose .anthill/task-loop/bindings.md says "commit to main" got inconsistent behaviour across runs (BH-173, BH-147, BH-175 on a work branch; BH-176/177/183/184 on main). The work-branch checkout also switched under a concurrent hand-written worker, which then committed onto the loop's branch.

Change: the role contracts follow the bindings branch policy verbatim and name no branch of their own. When the policy is a work branch, the loop returns the checkout to the base branch at the end and reports the branch in the result for the controller to merge.

Source report: battlehounds .anthill/supervisor/scratchpad/2026-11-30-workflow-friction.md

## Acceptance
- The implementer, test-writer and test-runner contracts in `roleContract` (workflows/task-loop.js) name no branch of their own (no `task-loop-<KEY>`, no "never commit on main"): each reads the branch and commit policy in `.anthill/task-loop/bindings.md` and follows it verbatim — commit on the base branch when the policy says so, create/check out the named work branch when it names one.
- When the policy names a work branch, the run leaves the checkout on the base branch it started from when it ends (delivered, blocked or escalated after the work branch was created), and the run's return value reports the work branch in `branch` for the controller to merge. When the policy commits on the base branch, `branch` reports that branch and no checkout switch happens.
- docs/specs/spec-task-loop.md states the same rules, self-contained.
- tests/task-loop.spec.mjs covers: no hard-coded branch name in any role contract; the contracts point at the bindings policy; the return-to-base-branch rule.
- `node --test tests/` and `claude plugin test .` pass in anthill-claude/; `claude plugin validate .` exit 0; CHANGELOG.md has an Unreleased entry.

## Triage
User mission 2026-11-30: implement ANT-27 onwards. Contract-text + return-value change in task-loop.js plus tests.

## Evidence
**2026-11-30T08:37:10Z** — task-loop:ANT-27
.anthill/backlog/work/ANT-27/evidence.md: build exit 0, tests pass (node 239/0 failed, plugin 29/0 failed), acceptance checks 6/6 passed
# Evidence — ANT-27

Path: tested

## Build gate (implementer, api.md)

`claude plugin validate .` (anthill-claude/), exit 0: Validation passed with warnings

## Compile gate (test-writer, tests.md)

`claude plugin validate .` (anthill-claude/), exit 0: Validation passed with warnings


## Test results (test-runner)

Result: pass


| Recipe | Command | Exit | Passed | Failed | Skipped |
|---|---|---|---|---|---|
| unit (node) | `node --test tests/` (cwd anthill-claude/, branch task-loop-ANT-27) | 0 | 239 | 0 | 0 |
| unit (plugin) | `claude plugin test .` (cwd anthill-claude/) | 0 | 29 | 0 | not reported |


## Acceptance checks (test-runner, test-report.md)


- Check: No hard-coded branch name in role contracts (expected: no match). Command: `grep -nE "task-loop-<KEY>|task-loop-ANT|never commit on main" workflows/task-loop.js`. Exit 1 (no match). Passed.
- Check: Contracts point at the bindings policy. Command: `grep -n "Branch and commit policy" workflows/task-loop.js`. Exit 0 (3 role contracts, lines 489, 497, 502). Passed.
- Check: spec states the return-to-base rule. Command: `grep -niE "base branch" docs/specs/spec-task-loop.md`. Exit 0. Passed.
- Check: CHANGELOG Unreleased entry. Command: `grep -n -A4 -i unreleased CHANGELOG.md`. Exit 0 (entry at line 5). Passed.
- Check: plugin validate exit 0. Command: `claude plugin validate .`. Exit 0 ("Validation passed with warnings"). Passed.
- Check: node --test and claude plugin test pass. Covered by the Runs recipes above (exit 0 each). Passed.


## Commits

### From api.md

27f8cd9 (anthill-claude, branch task-loop-ANT-27)


### From tests.md

daa6d48 (anthill-claude, branch task-loop-ANT-27)

## Log
- 2026-11-30T08:15:02Z new by worker:676b3663
- 2026-11-30T08:33:13Z triage → framework by worker:89d60455
- 2026-11-30T08:33:13Z approve by worker:89d60455
- 2026-11-30T08:33:22Z claim by task-loop:ANT-27 (session 89d60455…)
- 2026-11-30T08:33:22Z stage plan by task-loop:ANT-27
- 2026-11-30T08:33:30Z stage spec by task-loop:ANT-27
- 2026-11-30T08:33:35Z stage explore by task-loop:ANT-27
- 2026-11-30T08:34:00Z stage implement by task-loop:ANT-27
- 2026-11-30T08:34:36Z stage write-tests by task-loop:ANT-27
- 2026-11-30T08:35:05Z stage run-tests by task-loop:ANT-27
- 2026-11-30T08:36:19Z stage write-tests by task-loop:ANT-27
- 2026-11-30T08:36:37Z stage run-tests by task-loop:ANT-27
- 2026-11-30T08:37:10Z stage deliver by task-loop:ANT-27
- 2026-11-30T08:37:10Z deliver by task-loop:ANT-27
- 2026-11-30T08:37:26Z close --done by worker:89d60455: Role contracts name no branch, follow bindings policy verbatim, return to base branch; node 239 + plugin 29 pass; merged to anthill-claude main

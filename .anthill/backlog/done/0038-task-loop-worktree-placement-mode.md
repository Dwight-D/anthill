---
title: 'Task loop: worktree placement mode'
summary: task-loop worktree placement mode, from the ANT-31 research
value: Build runs proceed in parallel without touching the main checkout
workstream: framework
status: done
dispatch: approved
disposition: interactive
priority: low
reporter: supervisor
change-type: contract-edit
risk: reversible
verify: cd anthill-claude && node --test tests/
research: .anthill/backlog/work/ANT-31/research.md
created-at: "2026-11-30T08:58:03Z"
triaged-at: "2026-11-30T08:59:06Z"
claimed-at: "2026-11-30T09:33:57Z"
claimed-by: task-loop:ANT-38
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T09:43:38Z"
closed-at: "2026-11-30T09:43:52Z"
---

## Description
The `worktree` placement for task-loop runs, split from ANT-35 (which ships `current` and `branch`). The controller creates the worktree before launch and passes it in the placement argument; roles work inside it and verify it. Mechanics come from the ANT-31 research (.anthill/backlog/work/ANT-31/research.md): `anthill --root` resolution inside a worktree, per-agent working directory, exclusive resources bound to a path (Unity Editor), build caches, cleanup, merge-back.

## Acceptance
From the ANT-31 research recommendation (.anthill/backlog/work/ANT-31/research.md §Recommendation), accepted by the user 2026-11-30, with the ANT-35 rule that the controller prepares every placement.
- Placement `{ mode: 'worktree', name, path }`: the controller creates the worktree before launch (`git worktree add -b <name> <path> <base>`) and passes the absolute `path`; a missing `name` or `path`, or a `path` that is not a worktree on branch `name`, blocks with `bad args` / "placement mismatch". The Workflow tool's built-in agent `isolation` is not used. Default location convention: `<ROOT>/.anthill/worktrees/<name>`, with a scaffold ignore rule for it.
- Every stage prompt carries `PLACEMENT`, `REPO`, `CHECKOUT`, `BRANCH` and `ROOT`. In worktree mode checkout roles confirm the branch in `<CHECKOUT>`, run every command via `cd '<CHECKOUT>' && …` or `git -C '<CHECKOUT>'`, and never touch `<REPO>`'s checkout; every `anthill` call carries `--root '<ROOT>'`; the work directory, bindings and resources files are named by absolute path under `<ROOT>`.
- In every placement mode (current, branch, worktree) the prompt names the item's repo checkout and placement verification runs there (`git -C '<CHECKOUT>' branch --show-current`), never in the session's working directory: a launch from an installation root whose own repo is on another branch must not report a mismatch (ANT-38 first run blocked on exactly that: parent repo on `main`, anthill-claude on the work branch). A test covers it.
- Bindings can mark a build gate or recipe as path-bound (e.g. a Unity Editor bound to one project path); the plan stage blocks worktree mode for an item whose gate or recipes are path-bound. `resources.md` leases apply in every placement.
- The loop never removes a worktree, on any outcome; a relaunch with the same placement continues in it. The run's return value reports `{ mode, branch, path }`.
- Research and spec presets ignore placement (they stop before implement); the spec says worktree mode is for runs that reach implement.
- The delegate skill (anthill-fw) states the per-placement wrap-up: `current` — nothing to merge; `branch` — merge, switch the main checkout back; `worktree` — merge in the main checkout (re-run the build gate and recipe on the merged result when the branch is not based on the current main), then `git worktree remove` without `--force` unless inspected; branch deletion only when the user's instruction covers it.
- docs/specs/spec-task-loop.md states all of the above, self-contained.
- tests/task-loop.spec.mjs covers worktree argument validation, the prompt fields, the path-bound block, and the return value.
- `node --test tests/` and `claude plugin test .` pass in anthill-claude/; `claude plugin validate .` exit 0; CHANGELOG entries in each touched repo.
- After it ships: re-derive the caps in this installation's `.anthill/resources.md` (one live writer per worktree; serial only under a path-bound or port lease) — controller task, not the loop's.

## Triage
Split from ANT-35; acceptance from the ANT-31 research. The research's fallback where the lead creates a missing worktree at plan is dropped (controller prepares every placement).

## Evidence
**2026-11-30T09:43:38Z** — task-loop:ANT-38
.anthill/backlog/work/ANT-38/evidence.md: build exit 0, tests pass (node 309/0, plugin 29/0), acceptance checks 3/3 passed
# Evidence — ANT-38

Path: tested

## Build gate (implementer, api.md)

`claude plugin validate .` (anthill-claude), exit 0
Last line: ✔ Validation passed with warnings


## Compile gate (test-writer, tests.md)
`claude plugin validate .` (anthill-claude), exit 0. Last line: ✔ Validation passed with warnings. `node --check tests/task-loop.spec.mjs` ok.

## Test results (test-runner)

Result: pass

### Runs


### unit: anthill-claude node --test
- command: `cd anthill-claude && node --test tests/`
- exit code: 0
- passed 309, failed 0, skipped 0

### unit: anthill-claude claude plugin test
- command: `cd anthill-claude && claude plugin test .`
- exit code: 0
- passed 29, failed 0, skipped not reported

## Acceptance checks (test-runner, test-report.md)

### 1. `node --test tests/` and `claude plugin test .` pass in anthill-claude/
- command: recipe runs above (recorded, not rerun)
- exit code: 0 / 0
- tail (node): ℹ duration_ms 1063.9884
- tail (plugin): Ran 29 tests across 2 files. [3.17s]

### 2. `claude plugin validate .` exit 0
- command: `cd anthill-claude && claude plugin validate .`
- exit code: 0
- tail: ✔ Validation passed with warnings

### 3. CHANGELOG entries in each touched repo
- command: `grep -n "ANT-38\|worktree" anthill-claude/CHANGELOG.md anthill-fw/CHANGELOG.md`
- exit code: 0 (both files match)
- tail: anthill-claude/CHANGELOG.md:5 "task-loop (ANT-38): worktree placement ..."; anthill-fw/CHANGELOG.md:10 "Task-loop worktree placement ..."

## Commits

From api.md:

anthill-claude (task-loop-ANT-38):
d624969

anthill-fw (main):
d625238

From tests.md:
- anthill-claude (task-loop-ANT-38): see `git log` ("ANT-38: tests for worktree placement ...")

## Log
- 2026-11-30T08:58:03Z new by worker:89d60455
- 2026-11-30T08:59:06Z triage → framework by worker:89d60455
- 2026-11-30T09:05:13Z approve by worker:89d60455
- 2026-11-30T09:25:52Z attach research .anthill/backlog/work/ANT-31/research.md by worker:89d60455
- 2026-11-30T09:25:56Z claim by task-loop:ANT-38 (session 89d60455…)
- 2026-11-30T09:25:57Z stage plan by task-loop:ANT-38
- 2026-11-30T09:26:06Z stage explore by task-loop:ANT-38
- 2026-11-30T09:26:43Z stage spec by task-loop:ANT-38
- 2026-11-30T09:33:32Z stage implement by task-loop:ANT-38
- 2026-11-30T09:33:39Z block by worker:89d60455: implement: placement mismatch: expected task-loop-ANT-38, found main
- 2026-11-30T09:33:57Z claim (from blocked) by task-loop:ANT-38 (session 89d60455…)
- 2026-11-30T09:37:22Z stage write-tests by task-loop:ANT-38
- 2026-11-30T09:38:57Z stage run-tests by task-loop:ANT-38
- 2026-11-30T09:39:59Z stage implement by task-loop:ANT-38
- 2026-11-30T09:40:50Z stage run-tests by task-loop:ANT-38
- 2026-11-30T09:42:02Z stage write-tests by task-loop:ANT-38
- 2026-11-30T09:42:59Z stage run-tests by task-loop:ANT-38
- 2026-11-30T09:43:38Z stage deliver by task-loop:ANT-38
- 2026-11-30T09:43:38Z deliver by task-loop:ANT-38
- 2026-11-30T09:43:52Z close --done by worker:89d60455: worktree placement (controller-created, path-bound block, prompt carries PLACEMENT/REPO/CHECKOUT/BRANCH/ROOT, --root on anthill calls); verification runs git -C <CHECKOUT> in all modes; delegate skill + template in anthill-fw; node 309/0 plugin 29/0; merged
- 2026-11-30T15:38:51Z migrate schema 4 → 5 by anthill

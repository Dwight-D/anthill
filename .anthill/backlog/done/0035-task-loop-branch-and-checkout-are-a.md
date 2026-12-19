---
title: 'Task loop: branch and checkout are a launch argument the controller decides'
summary: task-loop placement (current/branch) is a controller-prepared launch argument; roles verify, never switch
value: The checkout's branch never changes unless the controller asked; worktree runs let items proceed in parallel
workstream: framework
status: done
dispatch: approved
disposition: interactive
priority: high
reporter: supervisor
change-type: contract-edit
risk: reversible
verify: cd anthill-claude && node --test tests/
created-at: "2026-11-30T08:44:45Z"
triaged-at: "2026-11-30T08:45:02Z"
claimed-at: "2026-11-30T09:05:43Z"
claimed-by: task-loop:ANT-35
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T09:11:05Z"
closed-at: "2026-11-30T09:11:26Z"
---

## Description
User direction 2026-11-30: where a run commits is part of the invocation contract, decided by the controller (supervisor) per launch, so the project's checkout never changes branch unexpectedly. The roles read the target from their prompt, not from bindings. Three placements:
- **current** — commit on whatever branch the main checkout has checked out; no branch is created or switched.
- **branch** — a named work branch in the main checkout; the checkout stays on it after the run (the controller merges and switches back).
- **worktree** — a named branch in a separate git worktree (follow-up item ANT-38).

User decision 2026-11-30: the controller prepares the placement before launch (`git switch -c <name>` for `branch`); roles only verify it and never run checkout/switch, so a run makes zero branch switches and a concurrent switch is detected rather than followed. Design review: .anthill/supervisor/scratchpad/2026-11-30-task-loop-redesign.md §P1.

## Acceptance
- Launch argument `placement` (name final in spec): `{ mode: 'current' }` or `{ mode: 'branch', name }`; an unknown mode, a missing name, or `worktree` (not yet available) blocks with `bad args`. Omitted → `current`.
- The plan stage records the expected branch (for `current`: the branch checked out at launch; for `branch`: `name`, and the checkout must already be on it, else blocked "placement mismatch").
- Every role contract names no branch and runs no `git checkout`/`git switch`; before committing (or, for the runner, before running) it confirms `git branch --show-current` equals the expected branch from its prompt, else returns blocked "placement mismatch: expected <x>, found <y>". The ANT-27 base-branch record/switch-back sentences are removed.
- The run's return value reports the placement (mode, branch) for the controller to merge.
- The project bindings "Branch and commit policy" section holds commit conventions only (message prefix, path-scoped commits, line endings) and may name a default placement; this installation's `.anthill/task-loop/bindings.md` is updated to match.
- docs/specs/spec-task-loop.md states all of the above, self-contained.
- tests/task-loop.spec.mjs covers each mode's argument validation, the mismatch block, the contracts' wording (no checkout/switch, no branch name) and the return value.
- `node --test tests/` and `claude plugin test .` pass in anthill-claude/; `claude plugin validate .` exit 0; CHANGELOG.md has an Unreleased entry.

## Triage
User direction 2026-11-30. Supersedes the ANT-27 branch rule; ANT-27 and ANT-35 ship in the same plugin release. Delegate-skill and bindings-template documentation of placement lands in ANT-30.

## Evidence
**2026-11-30T09:11:05Z** — task-loop:ANT-35
.anthill/backlog/work/ANT-35/evidence.md: build exit 0; tests pass (node 265/0 fail, plugin 29/0 fail); acceptance checks 3/3 passed
# Evidence — ANT-35

Path: tested

## Build gate (implementer, api.md)
`cd anthill-claude && claude plugin validate .` exit 0 (Validation passed with warnings).

## Compile gate (test-writer, tests.md)
- `claude plugin validate .` (in anthill-claude/), exit 0: "Validation passed with warnings".

## Test results (test-runner)
Result: pass

## Runs

### Recipe unit, run 1 (anthill-claude/)
- Command: `node --test tests/`
- Exit code: 0
- Counts: 265 passed / 0 failed / 0 skipped (265 total)

### Recipe unit, run 2 (anthill-claude/)
- Command: `claude plugin test .`
- Exit code: 0
- Counts: 29 passed / 0 failed / 0 skipped


## Acceptance checks (test-runner, test-report.md)

| check | command | exit code | passed |
|---|---|---|---|
| `node --test tests/` and `claude plugin test .` pass in anthill-claude/ | recipe run 1 and run 2 (recorded above) | 0 and 0 | yes |
| `claude plugin validate .` exit 0 | `claude plugin validate .` (in anthill-claude/) | 0 | yes |
| CHANGELOG.md has an Unreleased entry | `grep -n Unreleased CHANGELOG.md` (in anthill-claude/) | 0 | yes |

Check details:

### Check: `claude plugin validate .` exit 0
- Command: `claude plugin validate .` (in anthill-claude/)
- Exit code: 0
- Last lines:
```
✔ Validation passed with warnings
```

### Check: CHANGELOG.md has an Unreleased entry
- Command: `grep -n Unreleased CHANGELOG.md` (in anthill-claude/)
- Exit code: 0
- Last lines:
```
3:## Unreleased
```


## Commits
From api.md:
3ae8aa8 (anthill-claude, branch task-loop-ANT-35)
51fe19b (parent repo, branch task-loop-ANT-35: bindings.md)
From tests.md:
- 8353cfd (anthill-claude, branch task-loop-ANT-35)
- d45df34 (anthill-claude, branch task-loop-ANT-35): fix round 1, run-tests no longer asserted to carry "Branch and commit policy"; ANT-27 test renamed to implementer and test-writer

## Log
- 2026-11-30T08:44:45Z new by worker:89d60455
- 2026-11-30T08:45:02Z triage → framework by worker:89d60455
- 2026-11-30T08:45:02Z approve by worker:89d60455
- 2026-11-30T09:05:43Z claim by task-loop:ANT-35 (session 89d60455…)
- 2026-11-30T09:05:43Z stage plan by task-loop:ANT-35
- 2026-11-30T09:05:51Z stage spec by task-loop:ANT-35
- 2026-11-30T09:06:42Z stage implement by task-loop:ANT-35
- 2026-11-30T09:08:05Z stage write-tests by task-loop:ANT-35
- 2026-11-30T09:09:14Z stage run-tests by task-loop:ANT-35
- 2026-11-30T09:10:07Z stage write-tests by task-loop:ANT-35
- 2026-11-30T09:10:31Z stage run-tests by task-loop:ANT-35
- 2026-11-30T09:11:05Z stage deliver by task-loop:ANT-35
- 2026-11-30T09:11:05Z deliver by task-loop:ANT-35
- 2026-11-30T09:11:26Z close --done by worker:89d60455: placement launch arg (current/branch; worktree rejected), roles verify and block on mismatch, ANT-27 switch-back removed, return reports placement; node 265/0 plugin 29/0; installation bindings updated by controller; merged

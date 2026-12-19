---
title: 'Task loop: a launch without a placement argument runs preflight with no placement flag, so the expected branch is empty and implement blocks'
summary: preflightPrompt passes --placement current when the launch gives no placement and the run reaches implement
value: Key-only launches, the case the item plan exists for, cannot get past implement
workstream: bugs
status: done
dispatch: proposed
disposition: auto
priority: high
reporter: worker
change-type: bugfix
risk: reversible
verify: claude plugin validate . && node --test tests/ && claude plugin test .
source: controller review of ANT-44
created-at: "2026-11-30T15:30:59Z"
triaged-at: "2026-11-30T15:30:59Z"
claimed-at: "2026-11-30T15:31:40Z"
claimed-by: task-loop:ANT-49
session: 6ef2616c-0033-4ee6-b824-441fdce3a6f7
delivered-at: "2026-11-30T15:34:01Z"
closed-at: "2026-11-30T15:34:02Z"
---

## Description
Found by the controller reviewing ANT-44 (task-loop item plan) on 2026-11-30, in anthill-claude/workflows/task-loop.js on main (merge 9e552e5).

`preflightPrompt()` builds the placement flags of `anthill backlog work <key> --start … --json` as `(ignored || !a.placementGiven) ? '' : …`. A launch with no `placement` argument (the key-only launch `{ key }`, spec-item-plan.md F-IP-L03) therefore runs `--start` with no placement flag. The CLI then reports `start.placement` as `{ mode: "", ok: true, branch: "" }` (F-IP-C33), the script sets `expectedBranch = ''`, and every committing role gets `EXPECTED BRANCH: ` (empty). The implementer, test-writer and test-runner contracts compare `git branch --show-current` with the expected branch and return blocked `placement mismatch: expected , found main` on any checkout that is on a branch. So a key-only run blocks at implement.

Expected: an omitted (or null) `placement` argument means `{ mode: 'current' }` (resolvePlacement already returns that), and a run that reaches implement passes `--placement current` (plus `--checkout` when given), so `start.placement.branch` is the checked-out branch. Runs whose `until` is research or spec still pass no placement flag (F-IP-P03). The mismatch rule of F-IP-P04 (start state mode differs from the launch's) keeps applying only when a placement argument was given, so a controller that ran `--start` with flags and launched without a `placement` argument is not blocked by it.

Where: `preflightPrompt` in workflows/task-loop.js; tests in tests/task-loop.spec.mjs (cases around 2.2-2.5 and 13.x assert the preflight command line); docs/specs/spec-item-plan.md F-IP-P03 gains the sentence that an omitted placement is `current`.

## Acceptance
All commands run in the item's checkout of `anthill-claude`.
- `claude plugin validate .` exits 0; `node --test tests/` exits 0; `claude plugin test .` exits 0.
- `tests/task-loop.spec.mjs` has passing cases asserting the preflight command line: `{ key }` alone → contains `--start --placement current --json`; `placement: { mode: 'current', checkout }` → `--placement current --checkout '<dir>'`; `until: 'spec'` or `'research'` → no `--placement`; a launch without a `placement` argument and a start state whose `start.placement.mode` is `branch` is not blocked by the mode-mismatch rule.
- `docs/specs/spec-item-plan.md` F-IP-P03 states that an omitted placement is `current`: `grep -n "omitted" docs/specs/spec-item-plan.md` shows it.
- `CHANGELOG.md` Unreleased names the fix.

## Triage

## Evidence
**2026-11-30T15:34:01Z** — task-loop:ANT-49
.anthill/backlog/work/ANT-49/evidence.md: tests pass, acceptance checks 6/6 passed
# Evidence — ANT-49

Path: tested

## Build gate
`claude plugin validate .` (in anthill-claude), exit 0.
Last line: `Validation passed with warnings`

## Compile gate
`claude plugin validate .` in anthill-claude, exit 0. Last line: `Validation passed with warnings`

## Test results
Result: pass

## Runs
- unit (recipe, anthill-claude): `node --test tests/`, exit 0, passed 325, failed 0, skipped 0
- unit (recipe, anthill-claude): `claude plugin test .`, exit 0, passed 29, failed 0, skipped 0


## Acceptance checks
- check: `claude plugin validate .` exits 0
  command: `claude plugin validate .`
  exit code: 0
  last lines: `Validation passed with warnings`
- check: `node --test tests/` exits 0 (recipe run above; not rerun)
  command: `node --test tests/`
  exit code: 0
  last lines: see Runs
- check: `claude plugin test .` exits 0 (recipe run above; not rerun)
  command: `claude plugin test .`
  exit code: 0
  last lines: see Runs
- check: tests/task-loop.spec.mjs has passing cases asserting the preflight command line (`--start --placement current --json`, `--placement current --checkout`, no placement flag for research/spec, branch-mode start not blocked)
  command: `grep -n -- "--start --placement current --json\|--placement current --checkout\|mode: 'branch'" tests/task-loop.spec.mjs`
  exit code: 0
  last lines: matches at lines 216, 243, 271, 275-277, 289 (cases 2.2, 2.21, 2.22, 2.23, 2.24 run in the node --test pass above)
- check: `docs/specs/spec-item-plan.md` F-IP-P03 states an omitted placement is `current`
  command: `grep -n "omitted" docs/specs/spec-item-plan.md`
  exit code: 0
  last lines: line 331: "`until` is `research` or `spec` passes no placement flag. An omitted"
- check: `CHANGELOG.md` Unreleased names the fix
  command: `awk '/^## \[?Unreleased/{f=1;print;next} /^## /{if(f)exit} f' CHANGELOG.md`
  exit code: 0
  last lines: "- task-loop (ANT-49): a launch without a `placement` argument runs preflight with `--placement current` ..."


## Commits
cb0b2ed

See git log --grep ANT-49 on task-loop-ANT-49 (test commit: tests for preflight placement flags).

## Log
- 2026-11-30T15:30:59Z new by worker:6ef2616c
- 2026-11-30T15:30:59Z triage → bugs by worker:6ef2616c
- 2026-11-30T15:31:40Z claim by task-loop:ANT-49 (session 6ef2616c…)
- 2026-11-30T15:31:40Z stage plan by task-loop:ANT-49
- 2026-11-30T15:31:43Z stage spec by task-loop:ANT-49
- 2026-11-30T15:31:56Z stage explore by task-loop:ANT-49
- 2026-11-30T15:32:28Z stage implement by task-loop:ANT-49
- 2026-11-30T15:32:49Z stage write-tests by task-loop:ANT-49
- 2026-11-30T15:33:16Z stage run-tests by task-loop:ANT-49
- 2026-11-30T15:34:01Z stage deliver by task-loop:ANT-49
- 2026-11-30T15:34:01Z deliver by task-loop:ANT-49
- 2026-11-30T15:34:02Z close --done by worker:6ef2616c

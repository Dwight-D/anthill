---
title: 'Harness: multi-line goal text via npx on Windows loses the goal and all flags'
value: A run silently started in the wrong workdir (the harness repo) with a truncated goal; only the agent's escalation caught it.
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: brief
test: [unit]
created-at: "2026-12-21T11:07:43Z"
claimed-at: "2026-12-21T12:43:00Z"
claimed-by: task-loop:ANT-96
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T12:48:49Z"
closed-at: "2026-12-21T12:48:53Z"
---

## Description
What happened: ladder rung 4 (2026-12-21) was launched from Git Bash as
`npx tsx src/cli.ts run "$(cat GOAL.md)" --workdir E:/Dev/harness-runs/rung4/repo --log-dir E:/Dev/harness-runs/rung4/logs --config E:/Dev/harness-runs/rung4/config.json`
with a multi-line goal text. On Windows `npx` runs through `npx.cmd`, and cmd.exe cuts the command line at the first newline: the harness received only the goal's first line and none of the flags. It ran in the current directory (the anthill-harness checkout itself), wrote its run under `anthill-harness/.harness/runs/`, and the root escalated ("There is no tasks.json here, and this directory is the anthill-harness repo itself"). Escalation file kept at E:/Dev/harness-runs/rung4/stray/.

Expected: either the full goal and flags arrive, or the launch fails loudly.

Ideas: `run --goal-file <path>` (free-text goal from a file, without the plan-file charter treatment), and/or a warning or refusal when `run` would use the harness's own checkout as the workdir without an explicit --workdir. Document in the README that multi-line goals go in a file on Windows.

## Acceptance
- `harness run --goal-file <path>` reads a free-text goal from a file: the run treats it exactly like the same text given as the goal argument (charter by survey under `charter.mode` auto, not the plan-file treatment); giving both a goal argument and `--goal-file` is a usage error (exit 2).
- `run` refuses with a usage error (exit 2) naming the directory when the workdir resolves to the harness's own package directory (the checkout that holds this CLI), so a launch whose flags were lost cannot work on the harness itself; the message suggests `--workdir`.
- README documents `--goal-file`, and that on Windows a multi-line goal passed through `npx` loses everything after the first line and all later flags, so multi-line goals go in a file. `scripts/wsl.sh` passes `--goal-file` through.
- Tests cover `--goal-file` (same goal text and charter path as the argument form), the both-given usage error, and the refusal for the harness's own directory.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`.

## Triage

## Plan

## Evidence
**2026-12-21T12:48:49Z** — task-loop:ANT-96
.anthill/backlog/work/ANT-96/evidence.md: tests pass, acceptance 5 passed
# Evidence — ANT-96

Path: tested

## Build gate (implementer, api.md)

## Build gate
`npm run typecheck` (anthill-harness/): exit 0

## Compile gate (test-writer, tests.md)

`npm run typecheck` in anthill-harness/: exit 0 (tsc --noEmit, no errors).

## Tests (test-writer, tests.md)

## Cases
1. `run --goal-file <file>` yields the same goal.md and charter.md as the same text as argument; no input.md (acceptance 1, 4).
2. Relative `--goal-file` resolves against cwd (spec Design).
3. Goal argument plus `--goal-file` exits 2, no run created (acceptance 1, 4).
4. Missing `--goal-file` file exits 2, no run (spec Tests).
5. workdir equal to injected harnessDir exits 2, stderr names the dir and `--workdir`, no run; also via explicit `--workdir` (acceptance 2, 4).
6. A differing harnessDir does not block the run (exit 0).

## Files
- anthill-harness/test/cli.test.ts (helper `go` gained optional `harnessDir`; 6 new tests at the end)

## Recipe
unit: `npm test` in anthill-harness/ (no arguments).


## Test results (test-runner: your own Result line and Runs section)

Result: pass

## Runs

- recipe unit: `npm test` in anthill-harness/ — exit 0; passed 756, failed 0, skipped 1 (tests 757)
- compile gate: `npm run typecheck` in anthill-harness/ — exit 0

## Acceptance checks (test-runner, test-report.md)

## Acceptance checks

1. passed — command: `npm test` (recipe unit, run above); exit 0; cases 1, 3; tail: `✔ run --goal-file gives the same goal.md and charter as the same text as an argument`, `✔ run with both a goal argument and --goal-file exits 2 and creates no run`
2. passed — command: `npm test` (recipe unit, run above); exit 0; cases 5; tail: `✔ run refuses the harness own directory as workdir: exit 2 naming it and --workdir, no run`
3. passed — command: `grep -n -- --goal-file anthill-harness/README.md anthill-harness/scripts/wsl.sh` (README line 22 documents --goal-file and the Windows npx multi-line loss; wsl.sh lines 69-71 pass --goal-file through); exit 0
4. passed — command: `npm test` (recipe unit, run above); exit 0; cases 1, 3, 5; tail: `✔ run in another directory is allowed when the harness own directory differs`
5. passed — command: `npm run typecheck` in anthill-harness/ (exit 0) and `npm test` (recipe unit, exit 0)


## Commits (from api.md and tests.md)

From api.md:
6948fe0

From tests.md:
(see git log, prefix `ANT-96:`)

## Log
- 2026-12-21T11:07:43Z new by worker:01dcc8f6
- 2026-12-21T11:07:44Z reporter: worker → supervisor
- 2026-12-21T12:43:00Z plan research=none spec=brief test=unit acceptance by worker:01dcc8f6
- 2026-12-21T12:43:00Z claim (from new) by task-loop:ANT-96 (session 01dcc8f6…)
- 2026-12-21T12:43:09Z stage explore by task-loop:ANT-96
- 2026-12-21T12:43:34Z stage spec by task-loop:ANT-96
- 2026-12-21T12:43:46Z stage implement by task-loop:ANT-96
- 2026-12-21T12:44:26Z stage write-tests by task-loop:ANT-96
- 2026-12-21T12:45:24Z stage run-tests by task-loop:ANT-96
- 2026-12-21T12:48:48Z stage deliver by task-loop:ANT-96
- 2026-12-21T12:48:49Z deliver by task-loop:ANT-96
- 2026-12-21T12:48:53Z close --done by worker:01dcc8f6: Delivered: run --goal-file, refusal of the harness's own directory as workdir, README + wsl.sh; 756 tests pass

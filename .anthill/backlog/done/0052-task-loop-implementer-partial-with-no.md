---
title: 'Task loop: implementer ''partial'' with no remaining waves and only brokenTests blocks the run instead of routing to write-tests'
summary: 'Task loop: implementer partial with no remaining waves and brokenTests continues to write-tests; prompt states the done rule'
value: BH-221 left battlehounds main with a test compile error; the controller repaired by hand
workstream: framework
status: done
dispatch: approved
disposition: interactive
priority: normal
reporter: supervisor
change-type: bugfix
risk: behavior-change
verify: claude plugin validate . && node --test tests/ && claude plugin test .
research: none
spec: brief
test: [unit]
created-at: "2026-12-02T14:20:18Z"
triaged-at: "2026-12-03T13:27:01Z"
claimed-at: "2026-12-03T13:27:17Z"
claimed-by: task-loop:ANT-52
session: 2c3fdec9-08dd-4a44-8dcf-3db37e98d994
delivered-at: "2026-12-03T13:34:24Z"
closed-at: "2026-12-03T13:34:34Z"
---

## Description
Battlehounds BH-226 (run wf_43c9fdd8-562, BH-221, preset build, placement current on main, plugin 0.13.0, 2026-12-01). The implementer finished every wave (commit ae97ebc28); the build gate failed only on an existing test file using a renamed field, listed in brokenTests (KickRulesTests.cs). It returned status 'partial' with empty 'remaining'. run() (workflows/task-loop.js:255-260) accepted the brokenTests, then implementStage (task-loop.js:270-273) stopped 'blocked: incomplete: no remaining waves named' before the write-tests stage that repairs brokenTests (task-loop.js:462). Main was left uncompilable. The implementer prompt (task-loop.js:711) never states that all waves done + only brokenTests means status done. Expected: the run proceeds to write-tests with the brokenTests. Analysis: .anthill/supervisor/scratchpad/2026-12-02-battlehounds-loop-feedback.md.

## Acceptance
All commands run in `anthill-claude/`.
- `claude plugin validate .` exits 0.
- `node --test tests/` exits 0 and `claude plugin test .` exits 0.
- `tests/task-loop.spec.mjs` has passing cases: an implementer return `partial` with empty `remaining` and non-empty `brokenTests` leads to one continuation implementer call (prompt line `WAVES: none`, asked to write api.md and return done) and then a write-tests call whose prompt lists exactly those broken files; `partial` with empty `remaining` and empty `brokenTests` still ends `blocked` with reason `incomplete: no remaining waves named`; the continuation counts against MAX_CONTINUATIONS.
- The implementer contract in `workflows/task-loop.js` states: every wave implemented and the gate failing only on files listed in brokenTests → status `done` with api.md written (Build gate section shows the failing gate); `partial` only for unfinished waves, always naming them in `remaining`.
- `docs/specs/spec-task-loop.md` states the done/partial rule and the continuation fallback; `CHANGELOG.md` has an Unreleased entry.

## Triage
Plugin (anthill-claude) item; design in .anthill/supervisor/scratchpad/2026-12-02-ant40-ant52-proposal.md (ANT-52 section). User approved 2026-12-03.

## Plan
**2026-12-03T13:27:11Z** — supervisor
Approach: prompt rule in the implementer contract plus a script fallback in implementStage (partial + no remaining + brokenTests -> one WAVES: none continuation that writes api.md and returns done), then write-tests repairs the broken files as today.
Look at: workflows/task-loop.js run() 245-265, implementStage 267-277, implementPrompt continuation line ~587, implementer contract ~711, write-tests stage ~462; tests/task-loop.spec.mjs; docs/specs/spec-task-loop.md.
Validation: unit (node --test) routing cases; plugin validate/test.
Open questions: none

## Evidence
**2026-12-03T13:34:24Z** — task-loop:ANT-52
.anthill/backlog/work/ANT-52/evidence.md: tests pass, acceptance checks 7/7 passed
# Evidence — ANT-52

Path: tested

## Build gate (implementer, api.md)
`cd anthill-claude && claude plugin validate .` exit 0; last line: `✔ Validation passed with warnings`
## Compile gate (test-writer, tests.md)
`cd anthill-claude && claude plugin validate .` exit 0; last line: `✔ Validation passed with warnings`
## Tests (test-writer, tests.md)
## Cases
1. 14.15: PARTIAL([]) with brokenTests -> two implementer calls, second prompt has `CONTINUATION 1 of 2` and `WAVES: none`, then write-tests prompt lists exactly those files (spec Tests (a)).
2. 14.16: PARTIAL([]) with empty brokenTests -> blocked `incomplete: no remaining waves named`, one implementer call (spec Tests (b)).
3. 14.17: the `WAVES: none` continuation counts against MAX_CONTINUATIONS: after one real continuation it is `CONTINUATION 2 of 2`; repeated partial([]) with brokenTests stops at 3 implementer calls and blocks (spec Tests (c)).

## Files
- anthill-claude/tests/task-loop.spec.mjs

## Recipe
unit: `node --test tests/` then `claude plugin test .` (bindings anthill-claude, no arguments).

## Test results (test-runner)

Result: pass

## Runs

1. `node --test tests/` (cwd `E:/Dev/frameworks/anthill/anthill-claude`): exit 0. tests 332, passed 332, failed 0, skipped 0.
2. `claude plugin test .` (cwd `E:/Dev/frameworks/anthill/anthill-claude`): exit 0. 34 passed, 0 failed (34 tests across 2 files).

## Acceptance checks (test-runner, test-report.md)

1. check: `claude plugin validate .` exits 0
   command: `claude plugin validate .`
   exitCode: 0, passed
   tail: `✔ Validation passed with warnings`
2. check: `node --test tests/` exits 0
   command: `node --test tests/` (Run 1)
   exitCode: 0, passed
   tail: `ℹ tests 332` / `ℹ pass 332` / `ℹ fail 0`
3. check: `claude plugin test .` exits 0
   command: `claude plugin test .` (Run 2)
   exitCode: 0, passed
   tail: ` 34 pass` / ` 0 fail` / `Ran 34 tests across 2 files.`
4. check: `tests/task-loop.spec.mjs` has passing cases 14.15, 14.16, 14.17 (partial/empty-remaining continuation, blocked on empty brokenTests, continuation counts against MAX_CONTINUATIONS)
   command: `node --test tests/` (recorded from Run 1)
   exitCode: 0, passed
   tail:
```
✔ 14.15 partial with empty remaining and non-empty brokenTests: one WAVES: none continuation, then write-tests lists exactly those files (0.5489ms)
✔ 14.16 partial with empty remaining and empty brokenTests blocks "incomplete: no remaining waves named" after one implementer call (0.3358ms)
✔ 14.17 the empty-remaining continuation counts against MAX_CONTINUATIONS (0.5756ms)
```
5. check: `workflows/task-loop.js` implementer contract states the done/partial rule for brokenTests
   command: `grep -n "every wave\|brokenTests" workflows/task-loop.js`
   exitCode: 0, passed
   tail: line 713 contains "With every wave implemented and the gate failing only on files in brokenTests, return status `done` and write api.md" and "partial` only for unfinished waves, always naming them in remaining"
6. check: `docs/specs/spec-task-loop.md` states the done/partial rule and the continuation fallback
   command: `grep -n -i "brokenTests\|continuation\|status.*done" docs/specs/spec-task-loop.md`
   exitCode: 0, passed
   tail: lines 695-719 (brokenTests, `CONTINUATION <n> of 2`, `WAVES: <remaining ids>`, continuation fallback at 715-719)
7. check: `CHANGELOG.md` has an Unreleased entry
   command: `grep -n -i "unreleased" CHANGELOG.md`
   exitCode: 0, passed
   tail: `3:## Unreleased`

## Commits
1c72c5a
2320346

9f040aa

## Log
- 2026-12-02T14:20:18Z new by worker:2c3fdec9
- 2026-12-02T14:20:19Z reporter: worker → supervisor
- 2026-12-03T13:27:01Z triage → framework by worker:2c3fdec9
- 2026-12-03T13:27:01Z approve by worker:2c3fdec9
- 2026-12-03T13:27:11Z plan research=none spec=brief test=unit note acceptance by supervisor
- 2026-12-03T13:27:17Z claim by task-loop:ANT-52 (session 2c3fdec9…)
- 2026-12-03T13:27:28Z stage explore by task-loop:ANT-52
- 2026-12-03T13:27:57Z stage spec by task-loop:ANT-52
- 2026-12-03T13:28:08Z stage implement by task-loop:ANT-52
- 2026-12-03T13:28:55Z stage write-tests by task-loop:ANT-52
- 2026-12-03T13:29:22Z stage run-tests by task-loop:ANT-52
- 2026-12-03T13:30:46Z stage implement by task-loop:ANT-52
- 2026-12-03T13:31:40Z stage run-tests by task-loop:ANT-52
- 2026-12-03T13:32:41Z stage write-tests by task-loop:ANT-52
- 2026-12-03T13:33:27Z stage run-tests by task-loop:ANT-52
- 2026-12-03T13:34:24Z stage deliver by task-loop:ANT-52
- 2026-12-03T13:34:24Z deliver by task-loop:ANT-52
- 2026-12-03T13:34:34Z close --done by worker:2c3fdec9: partial + empty remaining + brokenTests continues (WAVES: none) to write-tests; implementer contract states the done rule; 332/332 node tests, plugin test 34/34; merged to anthill-claude main 9436aff

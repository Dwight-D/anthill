---
title: 'Task loop coder contract: write file content only with Edit/Write (PowerShell cmdlets re-encoded a UTF-8 file as Windows-1252), and create the work branch before the first commit (an implementer committed to local main)'
summary: the coder role contract requires file content to be written with Edit/Write only and the work branch to be created and checked out before the first commit
value: Two dogfood runs produced a wrong-encoding file and a commit on main; both were caught only by the supervisor's manual check.
workstream: bugs
status: done
dispatch: approved
disposition: auto
priority: high
reporter: supervisor
change-type: bugfix
risk: reversible
verify: cd anthill-claude && node --test tests/
created-at: "2026-11-29T12:02:57Z"
triaged-at: "2026-11-29T13:24:40Z"
claimed-at: "2026-11-29T13:24:54Z"
claimed-by: task-loop:ANT-22
session: ebd88f27-6489-449c-8eb2-b2da4baad47a
delivered-at: "2026-11-29T13:29:28Z"
closed-at: "2026-11-29T13:29:56Z"
---

## Description

## Acceptance
- `roleContract` for the implementer and test-writer roles (workflows/task-loop.js) states: file content is created and changed only with the Edit and Write tools; shell commands (Bash, PowerShell) never write or rewrite tracked file content (no Set-Content, Out-File, redirection, sed -i); every file keeps its existing encoding and line endings.
- `roleContract` for the implementer states: before the first change, create and check out the work branch named by the branch policy in bindings; confirm with `git branch --show-current`; never commit on `main`. The test-writer and test-runner contracts state: work on that same branch, verify it is checked out before committing.
- The implementer return schema carries a required `branch` field (the branch its commits are on) and the run's return value reports it, so the controller sees where the work landed. The script does not judge the name (the branch policy lives in bindings).
- tests/task-loop.spec.mjs covers the contract text for each role and the `branch` field in the run's return value.
- docs/specs/spec-task-loop.md states the same rules, self-contained.
- `node --test tests/` and `claude plugin test .` pass; `claude plugin validate .` exit 0.

## Triage
Two of six dogfood runs hit these; fix is a contract-text change in roleContract plus tests.

## Evidence
**2026-11-29T13:29:28Z** — task-loop:ANT-22
E:/Dev/frameworks/anthill/.anthill/backlog/work/ANT-22/evidence.md: build exit 0 (claude plugin validate), tests pass (node 223/223; plugin 29/29), acceptance checks 3/3 passed
# Evidence — ANT-22

Path: tested

## Build gate (implementer, api.md)
`claude plugin validate .` (in anthill-claude/), exit 0: "Validation passed with warnings".

## Compile gate (test-writer, tests.md)
`claude plugin validate .` (anthill-claude/), exit 0: "Validation passed with warnings"

## Test results (test-runner)
Result: pass

## Runs
- unit (1/2): `node --test tests/` (anthill-claude/), exit 0; pass 223, fail 0, skipped 0
- unit (2/2): `claude plugin test .` (anthill-claude/), exit 0; passed 29, failed 0, skipped 0

## Acceptance checks (test-runner, test-report.md)
## Acceptance checks
- check: node --test tests/ passes (recipe run 1/2) | command: `node --test tests/` | exitCode: 0 | passed: true
- check: claude plugin test . passes (recipe run 2/2) | command: `claude plugin test .` | exitCode: 0 | passed: true
- check: claude plugin validate . exit 0 | command: `claude plugin validate .` | exitCode: 0 | passed: true
- Contract-text and branch-field lines (ANT-22 block in tests/task-loop.spec.mjs) are covered by run 1/2 and recorded from it; they are not separately checked.
- Acceptance line "docs/specs/spec-task-loop.md states the same rules, self-contained": none named as a command; not checked by any run.

## Commits
See git log on branch task-loop-ANT-22 (anthill-claude), commit prefixed "ANT-22:".

ddf6a91 (branch task-loop-ANT-22, anthill-claude)

## Log
- 2026-11-29T12:02:57Z new by worker:ebd88f27
- 2026-11-29T13:24:40Z triage → bugs by worker:ebd88f27
- 2026-11-29T13:24:40Z approve by worker:ebd88f27
- 2026-11-29T13:24:54Z claim by task-loop:ANT-22 (session ebd88f27…)
- 2026-11-29T13:24:54Z stage plan by task-loop:ANT-22
- 2026-11-29T13:25:05Z stage explore by task-loop:ANT-22
- 2026-11-29T13:25:41Z stage implement by task-loop:ANT-22
- 2026-11-29T13:26:33Z stage write-tests by task-loop:ANT-22
- 2026-11-29T13:27:03Z stage run-tests by task-loop:ANT-22
- 2026-11-29T13:27:51Z stage implement by task-loop:ANT-22
- 2026-11-29T13:28:45Z stage run-tests by task-loop:ANT-22
- 2026-11-29T13:29:21Z stage deliver by task-loop:ANT-22
- 2026-11-29T13:29:28Z deliver by task-loop:ANT-22
- 2026-11-29T13:29:56Z close --done by worker:ebd88f27: Role contracts ban shell writes and require the work branch; return carries branch; 223 node + 29 plugin tests pass; merged to anthill-claude main

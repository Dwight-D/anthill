---
title: 'task-loop: tested item delivered with no new tests written'
value: A tested-path delivery must prove the wave's tests exist; otherwise untested code is closed as tested
status: done
dispatch: proposed
priority: normal
reporter: worker
hint: framework
created-at: "2026-12-20T23:18:36Z"
claimed-at: "2026-12-20T23:28:08Z"
claimed-by: supervisor
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-20T23:28:08Z"
closed-at: "2026-12-20T23:28:08Z"
---

## Description
ANT-77 (anthill-harness waves W5-W7, test: [unit]) went through the task loop (run wf_2c80b86e-88e, 2026-12-21). The implementer added ~1350 lines (render.ts, budget.ts, spill.ts, fake-provider.ts, tools/*) and broke one existing test's types; the test-writer only fixed that type error and wrote no new test file; the test-runner (haiku) ran npm test (119 tests, the same count as before the item) and marked the acceptance line 'Every test §14 lists for waves W5, W6, W7 exists and passes' as passed. The run returned outcome delivered on the tested path. Expected: the test-writer writes tests for the new behaviour, and the run blocks (or the runner fails the acceptance line) when the tests.md slot names no new test files or the suite count does not grow. Where: anthill-claude/workflows task-loop write-tests and run-tests stages; work dir .anthill/backlog/work/ANT-77/ (tests.md, test-report.md).

## Acceptance

## Triage

## Plan

## Evidence
**2026-12-20T23:28:08Z** — supervisor
task-loop.js: first write-tests blocks when files are only brokenTests or empty; prompt makes compile repair additive. Tests 14.7a-c added; anthill-claude node --test: 394/394 pass. Commit on main.

## Log
- 2026-12-20T23:18:36Z new by worker:01dcc8f6
- 2026-12-20T23:28:08Z claim (from new) by supervisor (session 01dcc8f6…)
- 2026-12-20T23:28:08Z deliver by supervisor
- 2026-12-20T23:28:08Z close --done by worker:01dcc8f6: Tested runs now block when the test-writer writes no test for the item

---
title: 'TestIdParallelAllocation flakes on Windows: parallel ''backlog new'' fails with ''rename temp file ... workstreams.md: Access is denied'', and can leave key gaps'
summary: Concurrent 'backlog new' on Windows never fails on the atomic-write rename and allocates distinct keys
value: Concurrent item creation (several agents filing at once) can fail outright on Windows; reproduced on anthill-cli main with go test ./test -run TestIdParallelAllocation -count=15. A wave-2 fix round tried to weaken the test instead (reverted).
workstream: bugs
status: done
dispatch: approved
disposition: auto
priority: high
reporter: supervisor
change-type: bugfix
risk: reversible
verify: cd anthill-cli && go test ./test -run TestIdParallelAllocation -count=30
created-at: "2026-11-29T10:34:51Z"
triaged-at: "2026-11-29T11:23:02Z"
claimed-at: "2026-11-29T11:23:07Z"
claimed-by: task-loop:ANT-14
session: ebd88f27-6489-449c-8eb2-b2da4baad47a
delivered-at: "2026-11-29T11:29:01Z"
closed-at: "2026-11-29T11:30:27Z"
---

## Description

## Acceptance
- Several `anthill backlog new` processes started at the same moment on Windows all exit 0, each creating one item with a distinct key; none fails with "rename temp file ... Access is denied".
- The fix is in the shared write path (`internal/mdfile` atomic write and/or the callers in `internal/backlog` that rewrite `workstreams.md` and `sequence` during `new`), not in the test.
- `TestIdParallelAllocation` is unchanged in what it asserts (8 parallel creations, exit 0, the contiguous keys 1..8) and passes 30 consecutive runs: `go test ./test -run TestIdParallelAllocation -count=30`.
- A unit-level test covers the write path under contention (e.g. many goroutines writing the same target through the atomic-write helper all succeed).
- The whole suite stays green: `go test -count=1 ./...`.

## Triage
Wave 6 dogfood (b): tested path, unit mode. Lands in anthill-cli.

## Evidence
**2026-11-29T11:29:01Z** — task-loop:ANT-14
anthill-cli: build exit 0, vet exit 0, tests pass (TestIdParallelAllocation x30 exit 0; go test ./... exit 0)
# Evidence — ANT-14

Path: tested

## Build gate (implementer, api.md)
Command: `cd anthill-cli && go build ./... && go vet ./...`
Exit code: 0
Output: (no output)

## Compile gate (test-writer, tests.md)
Command: `cd anthill-cli && go vet ./... && gofmt -l .`
Exit code: 0
Output: (no output)

## Test results (test-runner)
Result: pass

## Runs
- Run 1: `cd anthill-cli && go test ./test -run TestIdParallelAllocation -count=30` — exit 0, passed 30, failed 0, skipped 0
- Run 2: `cd anthill-cli && go test -count=1 ./...` — exit 0, passed 8 packages ok, failed 0, skipped 0 (no test files: cmd/anthill, internal/session)

## Commits
From api.md:
9fc8da0 (branch task-loop/ANT-14, anthill-cli)
6742fbe (branch task-loop/ANT-14, anthill-cli)

From tests.md:
aedefc8 (branch task-loop/ANT-14, anthill-cli)

## Log
- 2026-11-29T10:34:51Z new by worker:ebd88f27
- 2026-11-29T11:23:02Z triage → bugs by worker:ebd88f27
- 2026-11-29T11:23:02Z approve by worker:ebd88f27
- 2026-11-29T11:23:07Z claim by task-loop:ANT-14 (session ebd88f27…)
- 2026-11-29T11:23:07Z stage plan by task-loop:ANT-14
- 2026-11-29T11:23:13Z stage spec by task-loop:ANT-14
- 2026-11-29T11:23:16Z stage implement by task-loop:ANT-14
- 2026-11-29T11:23:37Z stage write-tests by task-loop:ANT-14
- 2026-11-29T11:23:53Z stage run-tests by task-loop:ANT-14
- 2026-11-29T11:26:00Z stage implement by task-loop:ANT-14
- 2026-11-29T11:27:35Z stage run-tests by task-loop:ANT-14
- 2026-11-29T11:29:01Z deliver by task-loop:ANT-14
- 2026-11-29T11:29:03Z stage deliver by task-loop:ANT-14
- 2026-11-29T11:30:27Z close --done by worker:ebd88f27: Atomic-write rename retries with bounded backoff; TestIdParallelAllocation 30/30 and full suite green (runner evidence + supervisor re-run); merged anthill-cli main, unreleased

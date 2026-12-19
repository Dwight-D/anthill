---
title: backlog set cannot write the Acceptance section
summary: backlog set writes the Acceptance section via --acceptance / --acceptance-file
value: Controllers fill Acceptance before a delegate without hand-editing the item file
workstream: cli
status: done
dispatch: approved
disposition: interactive
priority: normal
reporter: supervisor
change-type: new-flag
risk: reversible
verify: cd anthill-cli && go test -count=1 ./...
source: battlehounds task-loop trial 2026-11-30
created-at: "2026-11-30T08:15:02Z"
triaged-at: "2026-11-30T08:33:52Z"
claimed-at: "2026-11-30T08:34:00Z"
claimed-by: task-loop:ANT-32
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T08:42:18Z"
closed-at: "2026-11-30T08:42:30Z"
---

## Description
A controller preparing an item for the task loop must fill `## Acceptance`; `anthill backlog set` only writes frontmatter keys, so the section is hand-edited today.

## Acceptance
- `anthill backlog set <id> --acceptance "<text>"` and `anthill backlog set <id> --acceptance-file <path>` (`-` reads stdin) replace the body of the item's `## Acceptance` section with the given text; every other section and the frontmatter stay byte-identical; key=value arguments may be combined with the flag in one call; a `## Log` line records the change.
- Giving both flags, or an empty text, exits 3 with a message naming the problem; the item file is untouched.
- `--help` documents the flags; the CLI docs/spec that describe `backlog set` state them.
- Tests in anthill-cli/test cover replace, combine with key=value, stdin, and both error cases.
- `go build ./...`, `go vet ./...` and `go test -count=1 ./...` exit 0 in anthill-cli/; CHANGELOG.md has an Unreleased entry.

## Triage
User mission 2026-11-30.

## Evidence
**2026-11-30T08:42:18Z** — task-loop:ANT-32
.anthill/backlog/work/ANT-32/evidence.md: build exit 0, tests pass (453 passed, 0 failed), acceptance checks 7/7 passed
# Evidence — ANT-32

Path: tested

## Build gate

`go build ./... && go vet ./...` (anthill-cli/): exit 0, no output.

## Compile gate

`go vet ./...` and `gofmt -l .` in anthill-cli/: exit 0, no output.

## Test results

Result: pass

### Runs


- recipe unit — command: `cd anthill-cli && go test -count=1 -v ./...` — exit code: 0 — passed: 453, failed: 0, skipped: 0 (packages: 8 ok, 1 no test files: cmd/anthill; 1 ok: test)
  - Note: a prior non-verbose run of `cd anthill-cli && go test -count=1 ./...` in this stage also exited 0 (9 packages ok).

## Acceptance checks


1. `cd anthill-cli && go build ./...` — exit 0 (passed), no output.
2. `cd anthill-cli && go vet ./...` — exit 0 (passed), no output.
3. `cd anthill-cli && go test -count=1 ./...` — exit 0 (passed). Recorded from recipe run unit (the verbose run of the same suite).
4. CHANGELOG.md has an Unreleased entry: `grep -c '^## Unreleased' anthill-cli/CHANGELOG.md` — exit 0, count 1 (passed).
5. Tests cover replace, combine with key=value, stdin, both error cases: TestSetAcceptanceReplaces, TestSetAcceptanceCombinesWithPairs, TestSetAcceptanceStdin, TestSetAcceptanceErrorsLeaveFileUntouched — all PASS. Recorded from recipe run unit (passed).
6. `--help` documents the flags: TestSetHelpDocumentsAcceptanceFlags — PASS. Recorded from recipe run unit (passed).
7. CLI docs/spec describe the flags: `grep -n -i 'acceptance-file' anthill-cli/docs/CLI_INTERFACE_SPEC.md anthill-cli/docs/BACKLOG_V2_SPEC.md` — exit 0, matches at CLI_INTERFACE_SPEC.md:147 and BACKLOG_V2_SPEC.md:401 (passed).

## Commits

From api.md:

be130d0
6c4ec37

From tests.md:

See git log on task-loop-ANT-32 ("ANT-32: tests for backlog set --acceptance / --acceptance-file").

## Log
- 2026-11-30T08:15:02Z new by worker:676b3663
- 2026-11-30T08:33:52Z triage → cli by worker:89d60455
- 2026-11-30T08:33:53Z approve by worker:89d60455
- 2026-11-30T08:34:00Z claim by task-loop:ANT-32 (session 89d60455…)
- 2026-11-30T08:34:00Z stage plan by task-loop:ANT-32
- 2026-11-30T08:34:08Z stage spec by task-loop:ANT-32
- 2026-11-30T08:34:14Z stage explore by task-loop:ANT-32
- 2026-11-30T08:34:46Z stage implement by task-loop:ANT-32
- 2026-11-30T08:36:06Z stage write-tests by task-loop:ANT-32
- 2026-11-30T08:37:09Z stage run-tests by task-loop:ANT-32
- 2026-11-30T08:38:57Z stage implement by task-loop:ANT-32
- 2026-11-30T08:39:50Z stage run-tests by task-loop:ANT-32
- 2026-11-30T08:42:18Z stage deliver by task-loop:ANT-32
- 2026-11-30T08:42:18Z deliver by task-loop:ANT-32
- 2026-11-30T08:42:30Z close --done by worker:89d60455: backlog set --acceptance/--acceptance-file replace the Acceptance body; 453 go tests pass; merged to anthill-cli main

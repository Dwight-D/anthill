---
title: backlog plan --acceptance-file drops the first line when the file has a UTF-8 BOM
summary: CLI strips a leading UTF-8 BOM from every file it reads as input (--acceptance-file, --plan-file, --description-file)
value: Windows PowerShell 5.1 writes a BOM with Set-Content -Encoding utf8; the first acceptance criterion silently vanishes from the parsed list.
workstream: bugs
status: done
dispatch: proposed
disposition: auto
priority: normal
reporter: supervisor
change-type: bugfix
risk: reversible
verify: 'go test: a BOM-prefixed acceptance file yields all lines in ## Acceptance'
research: none
spec: brief
test: [unit]
created-at: "2026-12-19T00:15:44Z"
triaged-at: "2026-12-19T12:52:33Z"
claimed-at: "2026-12-19T12:52:59Z"
claimed-by: task-loop:ANT-71
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
delivered-at: "2026-12-19T12:58:02Z"
closed-at: "2026-12-19T13:00:13Z"
---

## Description
Supervisor session 2026-12-19, planning ANT-62: wrote an acceptance list with PowerShell 5.1 'Set-Content -Encoding utf8' (adds BOM), ran 'anthill backlog plan ANT-62 --acceptance-file <file>'. The item's ## Acceptance got the BOM before the first '- ' and 'anthill backlog work ANT-62 --start --json' listed 5 acceptanceLines instead of 6 (the first, G-go, missing) with no problem reported. Expected: the CLI strips a leading BOM from any file it reads (acceptance, plan, description files), or at least reports the unparsed line. Workaround: stripped U+FEFF from the item file by hand.

## Acceptance
- `anthill backlog plan <KEY> --acceptance-file <f>` with a UTF-8 BOM before the first line writes every line to `## Acceptance` and none carries U+FEFF; a unit test covers it.
- Every other file the CLI reads as user input (plan file, description file and similar flags) strips a leading BOM through the same helper.
- G-go passes: `go build/vet . ./anthill-cli/...`, `gofmt -l assets.go anthill-cli` empty, `go test -count=1 . ./anthill-cli/...`.

## Triage
Clear repro; bounded to the CLI's input-file read path.

## Plan

## Evidence
**2026-12-19T12:58:02Z** — task-loop:ANT-71
.anthill/backlog/work/ANT-71/evidence.md: tests pass, acceptance 3 passed
# Evidence — ANT-71

Path: tested

## Build gate (implementer, api.md)

`go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"` exit 0

## Compile gate (test-writer, tests.md)

`go vet . ./anthill-cli/... && gofmt -l assets.go anthill-cli` -> exit 0, no output.

## Tests (test-writer, tests.md)

## Cases
1. TestStripBOM: leading BOM removed; no BOM, empty, nil unchanged; only first BOM removed; inner BOM kept -> spec Design / api edge cases.
2. TestPlanAcceptanceFileBOM: BOM-prefixed `plan --acceptance-file` writes every line, no U+FEFF in item or `work --json` -> acceptance line 1.
3. TestPlanFileBOM: BOM-prefixed `--plan-file` entry has no U+FEFF -> acceptance line 2.
4. TestSetAcceptanceBOM: BOM stripped for `set --acceptance-file` file and stdin `-` -> acceptance line 2.
5. G-go compile gate -> acceptance line 3.

## Files
- anthill-cli/internal/backlog/bom_test.go (new)
- anthill-cli/test/backlog_plan_test.go
- anthill-cli/test/backlog_set_test.go

## Recipe
unit: `go test -count=1 . ./anthill-cli/...` (tests written: TestStripBOM, TestPlanAcceptanceFileBOM, TestPlanFileBOM, TestSetAcceptanceBOM).

## Test results (test-runner: your own Result line and Runs section)

Result: pass

## Runs

- recipe `unit`: `go test -count=1 . ./anthill-cli/...`, exit 0. Packages: 13 ok, 0 failed, 0 skipped (package-level; `[no test files]` for 2 packages). The `anthill-cli/test` package ran 97.2s and passed.
- gate (build/vet/gofmt, acceptance line 3): `go build . ./anthill-cli/...` exit 0; `go vet . ./anthill-cli/...` exit 0; `gofmt -l assets.go anthill-cli` empty.
- named cases re-run verbosely: `go test -count=1 -v -run 'TestStripBOM|TestPlanAcceptanceFileBOM|TestPlanFileBOM|TestSetAcceptanceBOM' . ./anthill-cli/internal/backlog/ ./anthill-cli/test/`, exit 0; all four PASS.

## Acceptance checks (test-runner, test-report.md)

1. PASSED — `anthill backlog plan <KEY> --acceptance-file <f>` with a UTF-8 BOM writes every line, no U+FEFF; unit test covers it.
   - command: `go test -count=1 . ./anthill-cli/...` (recipe run)
   - exit code: 0
   - cases: 1, 2
   - tail: `ok  	github.com/Dwight-D/anthill/anthill-cli/test	97.159s`; `--- PASS: TestPlanAcceptanceFileBOM (0.35s)`; `--- PASS: TestStripBOM (0.00s)`
2. PASSED — every other file the CLI reads as user input (plan file, description file and similar flags) strips a leading BOM through the same helper.
   - command: `go test -count=1 . ./anthill-cli/...` (recipe run)
   - exit code: 0
   - cases: 3, 4
   - tail: `--- PASS: TestPlanFileBOM (0.12s)`; `--- PASS: TestSetAcceptanceBOM (0.24s)`
3. PASSED — G-go: `go build/vet . ./anthill-cli/...`, `gofmt -l assets.go anthill-cli` empty, `go test -count=1 . ./anthill-cli/...`.
   - command: `go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)" && go test -count=1 . ./anthill-cli/...` (test part is the recipe run)
   - exit code: 0
   - cases: 5
   - tail: build exit 0, vet exit 0, gofmt output empty; `ok  	github.com/Dwight-D/anthill/anthill-cli/internal/cli	1.619s`; `ok  	github.com/Dwight-D/anthill/anthill-cli/test	97.159s`

## Commits (from api.md and tests.md)

From api.md:
ed57f06

From tests.md:
See git log on task-loop-ANT-71: "ANT-71: tests for BOM stripping of CLI input files".

## Log
- 2026-12-19T00:15:44Z new by worker:f1f8d80a
- 2026-12-19T00:15:44Z reporter: worker → supervisor
- 2026-12-19T12:52:33Z triage → bugs by worker:f1f8d80a
- 2026-12-19T12:52:54Z plan research=none spec=brief test=unit acceptance by worker:f1f8d80a
- 2026-12-19T12:52:59Z claim by task-loop:ANT-71 (session f1f8d80a…)
- 2026-12-19T12:53:27Z stage explore by task-loop:ANT-71
- 2026-12-19T12:53:52Z stage spec by task-loop:ANT-71
- 2026-12-19T12:54:03Z stage implement by task-loop:ANT-71
- 2026-12-19T12:54:38Z stage write-tests by task-loop:ANT-71
- 2026-12-19T12:55:33Z stage run-tests by task-loop:ANT-71
- 2026-12-19T12:58:02Z stage deliver by task-loop:ANT-71
- 2026-12-19T12:58:02Z deliver by task-loop:ANT-71
- 2026-12-19T13:00:13Z close --done by worker:f1f8d80a: StripBOM on all CLI input files; tests pass on merged main

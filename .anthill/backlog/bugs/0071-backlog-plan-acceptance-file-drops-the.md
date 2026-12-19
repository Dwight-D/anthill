---
title: backlog plan --acceptance-file drops the first line when the file has a UTF-8 BOM
summary: CLI strips a leading UTF-8 BOM from every file it reads as input (--acceptance-file, --plan-file, --description-file)
value: Windows PowerShell 5.1 writes a BOM with Set-Content -Encoding utf8; the first acceptance criterion silently vanishes from the parsed list.
workstream: bugs
status: in-progress
stage: run-tests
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

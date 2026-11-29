---
title: vendor.ps1 fails under Git Bash tar on Windows; needs System32 tar first on PATH
summary: vendor.ps1 calls the Windows tar by full path so it works from any shell
value: Re-vendoring the template (every framework release) breaks unless the worker knows the PATH workaround; make the script call the Windows tar explicitly
workstream: dev
status: done
dispatch: approved
disposition: auto
priority: normal
reporter: supervisor
change-type: tooling
risk: additive
verify: build
created-at: "2026-11-29T10:48:31Z"
triaged-at: "2026-11-29T11:21:42Z"
claimed-at: "2026-11-29T11:21:52Z"
claimed-by: task-loop:ANT-15
session: ebd88f27-6489-449c-8eb2-b2da4baad47a
delivered-at: "2026-11-29T11:22:35Z"
closed-at: "2026-11-29T11:22:52Z"
---

## Description

## Acceptance
- `anthill-cli/tools/vendor.ps1` extracts the archive with the Windows tar addressed by full path (`$env:SystemRoot\System32	ar.exe`), never a bare `tar` resolved through PATH.
- The script fails with a clear message when that tar is absent.
- Nothing else in the script's behaviour changes; no re-vendor is run (the template directory and `embed.go` stay untouched).
- Evidence: the changed lines, and a PowerShell parse check of the script exiting 0. CHANGELOG entry not required (dev tooling).

## Triage
Wave 6 dogfood (a): trivial path. Lands in anthill-cli/tools/vendor.ps1.

## Evidence
**2026-11-29T11:22:35Z** — task-loop:ANT-15
anthill-cli: go build && go vet exit 0
# Evidence — ANT-15
Path: trivial

## Build gate
Command: `go build ./... && go vet ./...` (anthill-cli)
Exit code: 0
Last lines: (no output)

## Commits
30b8ed9

## Log
- 2026-11-29T10:48:31Z new by worker:ebd88f27
- 2026-11-29T11:21:42Z triage → dev by worker:ebd88f27
- 2026-11-29T11:21:42Z approve by worker:ebd88f27
- 2026-11-29T11:21:48Z work --clear context by worker:ebd88f27
- 2026-11-29T11:21:52Z claim by task-loop:ANT-15 (session ebd88f27…)
- 2026-11-29T11:21:52Z stage plan by task-loop:ANT-15
- 2026-11-29T11:21:55Z stage spec by task-loop:ANT-15
- 2026-11-29T11:22:06Z stage explore by task-loop:ANT-15
- 2026-11-29T11:22:18Z stage implement by task-loop:ANT-15
- 2026-11-29T11:22:35Z stage deliver by task-loop:ANT-15
- 2026-11-29T11:22:35Z deliver by task-loop:ANT-15
- 2026-11-29T11:22:52Z close --done by worker:ebd88f27: vendor.ps1 uses System32 tar by full path; merged anthill-cli main (30b8ed9); parse check 0 errors (supervisor)

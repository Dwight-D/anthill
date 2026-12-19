---
title: release.ps1 aborts at git add on a CRLF warning under PowerShell 5.1
summary: 'With ErrorActionPreference Stop, git''s stderr ''CRLF will be replaced by LF'' warning on CHANGELOG.md becomes a terminating NativeCommandError at tools/release.ps1:79. Fix: don''t treat native stderr as fatal (check LASTEXITCODE), and write the dated changelog with LF.'
value: Releases complete unattended instead of stopping half-way with the bump staged and no commit/tag
status: new
dispatch: proposed
priority: normal
reporter: worker
source: CLI 0.3.4 release
hint: bugs
created-at: "2026-11-30T00:42:46Z"
---

## Description

## Acceptance

## Triage

## Evidence

## Log
- 2026-11-30T00:42:46Z new by worker:6883e01b

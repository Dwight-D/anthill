---
title: Release script cannot run on macOS (PowerShell only); installed binary is a copy outside GOBIN
value: A release from the Mac follows the script instead of being redone by hand
status: new
dispatch: proposed
priority: normal
reporter: supervisor
hint: dev
created-at: "2026-12-24T14:52:07Z"
---

## Description
Releasing v0.17.0 on 2026-12-24 from the Mac: 'pwsh' is not installed, so tools/release.ps1 could not run; the supervisor performed its steps by hand in bash (preflight, gates, bump, changelog, commit, tag, push, go install, public install check). Two plugin tests in anthill-claude/tests/session-link.spec.mjs failed on macOS only (temp dir symlink /var -> /private/var; spawn ENOENT wording) and were fixed in 16db8cb. 'go install' writes ~/go/bin/anthill, which is not on PATH; the anthill on PATH is a plain copy at /opt/homebrew/bin/anthill and stayed at 0.16.1 until copied over by hand. Expected: one release command that runs on both machines and leaves the PATH binary at the new version.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-24T14:52:07Z new by worker:46e4689d
- 2026-12-24T14:52:07Z reporter: worker → supervisor

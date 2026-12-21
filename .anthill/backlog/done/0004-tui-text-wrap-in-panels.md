---
title: TUI text wrap in panels
summary: Wrap long text to pane width in the TUI content/detail rendering so nothing clips off screen.
value: Long text currently clips off screen with no way to read it; wrap text to pane width in the content/detail rendering so everything is readable
workstream: cli
status: done
dispatch: approved
disposition: auto
priority: normal
reporter: user
change-type: tooling
risk: reversible
verify: long body text wraps to pane width in the detail pane (no off-screen clipping) in a user test-drive; go test ./... green
created-at: "2026-11-17T11:10:30Z"
closed-at: "2026-12-21T13:34:41Z"
former-id: tui-text-wrap-in-panels
---

## Description
Long text currently clips off screen with no way to read it; wrap text to pane width in the content/detail rendering so everything is readable

## Acceptance

## Triage

## Evidence

## Log
- 2026-11-17T12:53:03Z migrate schema 1 → 2 by anthill
- 2026-11-17T12:54:08Z release by worker:efcb0f1d: was claimed by -
- 2026-11-17T14:45:08Z migrate schema 2 → 3 by anthill: tui-text-wrap-in-panels → ANT-4
- 2026-12-21T13:34:41Z close --done (from triaged) by worker:01dcc8f6: Merged from harness rung 3: hard-wrap past hyphens

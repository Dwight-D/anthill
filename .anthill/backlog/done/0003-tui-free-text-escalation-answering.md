---
title: TUI free-text escalation answering
summary: Answer an open escalation from the TUI Escalations mode through a text-input overlay, using the same domain verb as 'escalation answer'.
value: Answer an open escalation from the Escalations mode via a text-input overlay, using the same domain verb as 'escalation answer'
workstream: cli
status: done
dispatch: approved
disposition: auto
priority: normal
reporter: user
change-type: tooling
risk: additive
verify: an open escalation can be answered from the TUI via a text overlay and the record shows the decision; go test ./... green
created-at: "2026-11-17T11:10:30Z"
closed-at: "2026-12-21T13:34:41Z"
former-id: tui-free-text-escalation-answering
---

## Description
Answer an open escalation from the Escalations mode via a text-input overlay, using the same domain verb as 'escalation answer'

## Acceptance

## Triage

## Evidence

## Log
- 2026-11-17T12:53:03Z migrate schema 1 → 2 by anthill
- 2026-11-17T12:54:08Z release by worker:efcb0f1d: was claimed by -
- 2026-11-17T14:45:08Z migrate schema 2 → 3 by anthill: tui-free-text-escalation-answering → ANT-3
- 2026-12-21T13:34:41Z close --done (from triaged) by worker:01dcc8f6: Merged from harness rung 3: enter submits, answer only open records

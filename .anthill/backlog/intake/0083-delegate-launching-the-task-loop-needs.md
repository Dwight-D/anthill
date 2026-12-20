---
title: 'delegate: launching the task loop needs the full --start JSON pasted into Workflow args'
value: Cuts controller context and turns per launch; removes a copy step that can go stale
status: new
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-20T22:57:36Z"
---

## Description
While delegating ANT-75 (supervisor session, 2026-12-20), the delegate skill required running 'anthill backlog work ANT-75 --start ... --json', reading the ~2 KB JSON back into the session, and pasting it verbatim as args.state of the anthill:task-loop Workflow call. The controller had to print the file once to copy it (a second --start was needed after fixing acceptance text, and the state must match). Expected: the workflow reads the state itself (e.g. args {key, placement} and the loop's preflight runs 'anthill backlog work <key> --json'), or Workflow args accept a state file path. Where: anthill-claude/skills/delegate/SKILL.md section 3-4, anthill-claude/workflows task-loop preflight.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-20T22:57:36Z new by worker:01dcc8f6
- 2026-12-20T22:57:37Z reporter: worker → supervisor

---
title: Plugin build gate does not syntax-check hook scripts; a SyntaxError survived two fix rounds
summary: Plugin build gate (task-loop bindings and release.ps1) runs node --check over anthill-claude/hooks/scripts/*.mjs
value: A one-character hook bug cost two task-loop fix rounds and an escalation; a node --check in the implementer's gate catches it in seconds.
workstream: dev
status: triaged
dispatch: proposed
disposition: auto
priority: normal
reporter: supervisor
change-type: tooling
risk: reversible
verify: release.ps1 -DryRun lists the node --check gate; a hook with a SyntaxError fails it
research: none
spec: brief
test: [manual]
created-at: "2026-12-19T00:34:32Z"
triaged-at: "2026-12-19T12:52:33Z"
---

## Description
Task loop run on ANT-63 (2026-12-19, wave 2 plugin rename): the implementer rewrote HEADER in anthill-claude/hooks/scripts/supervisor-compact.mjs with unescaped backticks inside a template literal (line 25). Its build gate 'claude plugin validate .' passed, so the error surfaced only as 7 failures in tests/supervisor-compact.spec.mjs ('1 !== 0'); two fix rounds did not repair it and the run escalated ('tests still failing after 2 fix rounds'). 'node --check hooks/scripts/supervisor-compact.mjs' reports the SyntaxError directly. Expected: the plugin build gate in .anthill/task-loop/bindings.md (and the release gate) runs 'node --check' over hooks/scripts/*.mjs (not workflows/*.js: task-loop.js uses a top-level return by design and fails node --check; a workflow needs a wrapped parse check), so the implementer sees the error before handing to tests.

## Acceptance
- `tools/release.ps1` runs `node --check` on every `anthill-claude/hooks/scripts/*.mjs` as a gate (also in `-DryRun`), and fails with the file name when one has a SyntaxError (checked with a temporary broken copy, then removed).
- `.anthill/task-loop/bindings.md` plugin build gate includes the same `node --check` over hooks/scripts/*.mjs; workflows/*.js are not checked.
- `tools/release.ps1 -Version 9.9.9 -DryRun` passes on a clean tree.

## Triage
Workflows excluded (task-loop.js uses top-level return).

## Plan

## Evidence

## Log
- 2026-12-19T00:34:32Z new by worker:f1f8d80a
- 2026-12-19T00:34:32Z reporter: worker → supervisor
- 2026-12-19T12:52:33Z triage → dev by worker:f1f8d80a
- 2026-12-19T12:52:54Z plan research=none spec=brief test=manual acceptance by worker:f1f8d80a

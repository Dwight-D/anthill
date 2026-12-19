---
title: 'Task loop: workflow harness that carries one backlog item through research, explore, spec, implement, test (GitHub #8)'
summary: 'Task loop: saved workflow harness + role agents (plugin), stage/work verbs (CLI), delegate skill + ROLE gate (framework); spec anthill-claude/docs/specs/spec-task-loop.md'
value: 'Supervisor launches one saved workflow per item instead of nudging workers between steps; stages are separate subagents with file contracts in a per-item work directory, so work is token-efficient, role-split by construction, visible on the backlog, and resumable after a crash. Design: .anthill/supervisor/scratchpad/2026-11-29-task-loop-design.md'
workstream: dev
status: done
dispatch: approved
disposition: interactive
priority: high
reporter: supervisor
change-type: design
risk: behavior-change
verify: 'spec §8 wave 6 dogfood: four delegate runs reach their expected outcomes'
note: 'spec written: anthill-claude/docs/specs/spec-task-loop.md (branch task-loop)'
created-at: "2026-11-29T09:52:58Z"
triaged-at: "2026-11-29T10:09:28Z"
claimed-at: "2026-11-29T10:09:51Z"
claimed-by: supervisor
session: ebd88f27-6489-449c-8eb2-b2da4baad47a
delivered-at: "2026-11-29T12:02:56Z"
closed-at: "2026-11-29T12:02:57Z"
---

## Description

## Acceptance

## Triage
Spans all three repos; built in the six waves of the spec under supervisor coordination. User approved 2026-11-29.

## Evidence
**2026-11-29T12:02:56Z** — supervisor
All six waves landed. Plugin 0.7.0 + 0.8.0 (workflow, agent types), CLI 0.3.0-0.3.2 (stage/attach/work, schema 4), framework delegate skill + ROLE gate. Wave 6 dogfood through /delegate: (a) ANT-15 trivial path delivered, 3 agents, 57.6k tokens; (b) ANT-14 tested path delivered by test-runner after 1 fix round, 7 agents, 156k; (c) ANT-18 spec preset -> review -> build relaunch continued from implement; (d) ANT-21 killed mid-implement, relaunch ran plan+implement only, then reject -> relaunch -> delivered. Spec: anthill-claude/docs/specs/spec-task-loop.md.

## Log
- 2026-11-29T09:52:58Z new by worker:ebd88f27
- 2026-11-29T10:09:28Z triage → dev by worker:ebd88f27
- 2026-11-29T10:09:28Z approve by worker:ebd88f27
- 2026-11-29T10:09:51Z claim (forced) by supervisor (session ebd88f27…)
- 2026-11-29T12:02:56Z deliver by supervisor
- 2026-11-29T12:02:57Z close --done by worker:ebd88f27: Task loop built, released and dogfooded on five items; follow-ups filed separately

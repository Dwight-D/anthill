---
title: 'Harness questions mode: from-context descent forks the parent''s current context'
value: Makes the fork choice carry what it is for
status: new
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-22T12:06:17Z"
---

## Description
Follow-up of ANT-108 (controller steer "Addition 2" in .anthill/backlog/work/ANT-108/instructions.md reached the run after its spec was written and was not built). In questions mode `descend` with `from: "context"` forks the parent's stored anchor (anthill-harness/src/core/tools/question-tools.ts:154 reads `caller.anchor`; DECISIONS.md D6 fixes the anchor at the frame's head turn). The child therefore inherits none of what the parent read with its own tools since that turn, while the tool description says "the child gets a fork of your context" and DESCENT_SPEC.md §3 says this choice exists to carry understanding that cannot be cheaply written down. Expected: a from-context child forks the parent at the point of the descend call (its current tail); D6 stays in force for plan mode; metrics and line.md show the context size such a child inherits; the change is recorded in DECISIONS.md. The user dropped the distillation switch first filed with this item (2026-12-22): the distillation is the answer a child returns and the restatement it shapes; no side-by-side.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-22T12:06:17Z new by worker:0fac7fbb
- 2026-12-22T12:06:19Z reporter: worker → supervisor

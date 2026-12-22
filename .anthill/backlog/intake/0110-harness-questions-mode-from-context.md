---
title: 'Harness questions mode: from-context descent forks the parent''s current context; distillation switch'
value: Makes the fork choice carry what it is for, and lets runs be compared with and without distilling a frame after it restates
status: new
dispatch: proposed
priority: normal
reporter: worker
created-at: "2026-12-22T12:06:17Z"
---

## Description
Follow-up of ANT-108 (controller steer "Addition 2" in .anthill/backlog/work/ANT-108/instructions.md reached the run after its spec was written and was not built). In questions mode `descend` with `from: "context"` forks the parent's stored anchor (anthill-harness/src/core/tools/question-tools.ts:154 reads `caller.anchor`; DECISIONS.md D6 fixes the anchor at the frame's head turn). The child therefore inherits none of what the parent read with its own tools since that turn, while the tool description says "the child gets a fork of your context" and DESCENT_SPEC.md §3 says this choice exists to carry understanding that cannot be cheaply written down. Expected: a from-context child forks the parent at the point of the descend call (its current tail); D6 stays in force for plan mode; metrics and line.md show the context size such a child inherits; the change is recorded in DECISIONS.md. Related, to evaluate together (user, 2026-12-22): a config switch that, after a restatement, rebuilds a frame's context from its stated frame alone (distillation), default off, so runs can be compared with and without it. The user's concern is baggage that compounds when forks are chained in deep trees.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-22T12:06:17Z new by worker:0fac7fbb

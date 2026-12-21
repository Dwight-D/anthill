---
title: 'Harness: merge delegate and push_step into one primitive with fresh or inherit context'
value: One handoff primitive the model actually uses, keeping the cheap read-only path
status: new
dispatch: proposed
priority: normal
reporter: supervisor
source: anthill-harness/DECISIONS.md
hint: cli
created-at: "2026-12-21T08:48:50Z"
---

## Description
Decision D7 in anthill-harness/DECISIONS.md (user approved 2026-12-21). `delegate` (off-stack subagent) went unused in all four demo runs once push_step had a tier. Merge delegate and push_step into one primitive with a context option `fresh | inherit` and an optional task: with a task the child is on-stack, judged (judge_step) and committed; without a task it returns a summary only, no judging or commit. Keep the cheap untasked path (bulk reading and searching on tier small): under lazy descent (D4) it is how a strong frame keeps its own context lean. Do this after the lazy-descent item. Update HARNESS_SPEC.md, prompts, tests, and DECISIONS.md D7.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T08:48:50Z new by worker:01dcc8f6

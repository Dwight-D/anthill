---
title: 'Harness questions mode: split and join (several concurrent children, worktrees)'
value: A frame that understands a large separable job fans it out across forks of its own context instead of grinding serially; cuts wall time and per-piece context
status: new
dispatch: proposed
priority: normal
reporter: worker
created-at: "2026-12-21T20:42:23Z"
---

## Description
Build split and join for the question-driven mode per anthill-harness/DESCENT_SPEC.md §3 ("Several at once"): a frame opens several children in one descend move, they run concurrently, and the frame restates once when all have returned. Motivation (user, 2026-12-21, from the perf1 run): a frame that has read the codebase (123k tokens) should cut a large separable build into pieces, fork its own context for each and integrate the results, rather than grind through it serially in one growing context; forks read the shared prefix from cache. Facts on the current engine (.anthill/supervisor/scratchpad/2026-12-21-fork-parallel-facts.md): forking from a parent's anchor is a pure read and not single-use (src/providers/claude/continuation.ts:23), but the engine is strictly serial (drive loop on run.stack.at(-1), src/core/engine/stack-engine.ts ~1078; RunRecord.stack, the run lock and the unlocked events.jsonl append assume one active frame), all frames share one workdir with no worktrees, and commitStep commits the whole tree. Wanted: concurrent children of one frame; children that may change things each in their own git worktree with a join step that merges them and reports conflicts to the frame as facts; read-only children share the workdir; per-child metrics and line.md entries; the watchdog and budget cover all live children. Depends on ANT-108 (descend with from and readOnly).

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T20:42:23Z new by worker:0fac7fbb

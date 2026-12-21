---
title: 'Harness: skip the background frame when the plan carries acceptance criteria'
value: Saves a frame per run when the input is already aligned
status: new
dispatch: proposed
priority: normal
reporter: supervisor
source: anthill-harness/DECISIONS.md
hint: cli
created-at: "2026-12-21T08:48:50Z"
---

## Description
Decision D8 in anthill-harness/DECISIONS.md (user approved 2026-12-21). Today every run starts with a background frame that surveys and distils a charter (about $0.05 and 28 s on the 2026-12-21 demo). Change: when the input is a plan file with explicit acceptance criteria, pin the plan as the charter directly and skip the background frame; a free-text goal keeps the survey. Config switch to force the survey. Update HARNESS_SPEC.md and DECISIONS.md D8.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T08:48:50Z new by worker:01dcc8f6

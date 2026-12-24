---
title: Harness test diffTrees fails when the anthill checkout has uncommitted changes
value: The test suite can be trusted while work is in progress
status: done
dispatch: proposed
priority: normal
reporter: worker
hint: bugs
created-at: "2026-12-23T21:10:53Z"
closed-at: "2026-12-24T08:57:33Z"
---

## Description
Observed 2026-12-23 in `anthill-harness/`: `npm test` reported 918 pass, 1 fail, the failing test `diffTrees: a workdir below the repo root reports workdir-relative paths`, while the anthill repository had three uncommitted edits (`src/core/engine/prompts.ts`, `FRAME_PROMPT.md`, `CONCEPTS.md`). After committing them, the same command gave 919 pass, 0 fail with no other change. The test (added with ANT-115) appears to read the state of the real repository it runs in; that cause is inferred from the before and after, not from reading the test.

Expected: the suite gives the same result whether or not the developer's checkout has uncommitted changes; the test builds its own throwaway repository.

Where: `anthill-harness/test/` (search for the test name). To trigger: edit any tracked file under `anthill-harness/` without committing, then `PATH="$HOME/.local/node/current/bin:$PATH" npm test`.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-23T21:10:53Z new by worker:46e4689d
- 2026-12-24T08:57:33Z close --done (from new) by worker:46e4689d: Test rewrote a file with same-size content (racy git); now writes a different length

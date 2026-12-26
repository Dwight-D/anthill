---
title: Harness test diffTrees 'modified and new untracked file' is flaky under the full suite
value: A full npm test run can fail on an unrelated change; the agent must rerun to tell a flake from a regression
status: new
dispatch: proposed
priority: normal
reporter: worker
source: inspector tree work, 2026-12-25
hint: dev
created-at: "2026-12-25T22:43:42Z"
---

## Description
While changing the run inspector (web/inspector/, src/core/inspect/), I ran the full harness suite:

    cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm test

One run failed (1103 pass, 1 fail):

    ✖ diffTrees: lists stat and files for a modified and a new untracked file
      AssertionError: Expected values to be strictly deep-equal:
      + actual - expected
        [
      -   'a.txt',
          'new.txt'
        ]
      at test/git.test.ts:184:12 (withRepo, test/git.test.ts:29)

The modified tracked file a.txt was missing from the diff; only the untracked new.txt was listed.
`node --import tsx --test test/git.test.ts` alone passed (17/17), and a second full `npm test` passed (1104/1104), with no code changes between runs. The change under test did not touch git.ts or the test.

Expected: deterministic. A likely cause (a guess) is git's racy-clean index: the test writes a.txt within the same mtime granularity as the index/snapshot, so under load `git` treats it as unchanged. It is not ANT-119 (closed; that was the test reading this repository's own state).

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-25T22:43:42Z new by worker:682da248

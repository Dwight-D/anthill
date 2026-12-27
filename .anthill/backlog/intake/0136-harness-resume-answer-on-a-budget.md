---
title: 'Harness: resume --answer on a budget-stopped run drops the message silently'
value: A person steering a stopped run can trust that their message reached it, or is told it did not
status: new
dispatch: proposed
priority: normal
reporter: worker
hint: bugs
created-at: "2026-12-27T05:09:22Z"
---

## Description
Run bh-foes1 (`~/code/harness-runs/bh-foes1`, run 20261226-122042-goal-md) stopped on its budget limit (`watchdog STOP budget_usd value=$75.03 threshold=$75.00: run interrupted, resumable`). I raised `watchdog.budgetUsd` in config.json and resumed with a message from the owner:

`npm run harness -- resume <id> --workdir <w> --log-dir <l> --config <c> --answer "Word from the owner: players catching fire can go into multiplayer too, ..."`

The resume started without an error or warning and the run finished, but no frame ever saw the message: the root's final answer still lists the warband-only fire gate as an open decision for the owner (line.md around line 2891), and `grep -i owner line.md` shows no trace of the answer text.

Expected: either the answer is shown to the frame that resumes (as it is for an escalated run), or the resume refuses / warns that `--answer` is only used for an escalated run. Silently dropping it means a person believes they have steered the run when they have not.

Wider point for triage: there is no way to pass a note to a run that is not escalated (live, or interrupted on budget or a provider error). A "note from the owner" delivered to the root at its next restatement would cover it.

Where: `anthill-harness/src/cli.ts` resume, `src/core/engine/stack-engine.ts`.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-27T05:09:22Z new by worker:46e4689d

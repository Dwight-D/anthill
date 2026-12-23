---
title: 'Harness: a read-only frame can change the machine outside the project''s tracked files unnoticed'
value: Changes a look-only child makes around the project (symlinks, large copies, caches) are bounded or reported, so a run leaves no surprises on the user's machine
status: new
dispatch: proposed
priority: normal
reporter: supervisor
hint: framework
created-at: "2026-12-23T18:26:33Z"
---

## Description
Observed in run `~/code/harness-runs/bh-missions1/` (2026-12-23, harness d34e503, `logs/20261223-173131-goal-md/line.md`, the answer of F-0002, "Left:" and "Surprise:" lines). A read-only child, asked to find a way to compile the clone, created a symlink `/Users/max/code/ant-renderer -> /Users/max/gamedev/ant-renderer`, copied 11 GB of LFS objects into the clone's `.git/lfs/` and ran `git lfs checkout`, and left a Unity `Library/` in the clone. Its answer was accepted: the work tree check added in ANT-115 compares tracked content only, and none of this is tracked.

Expected: the supervisor and the user learn of changes a read-only frame makes outside the project's tracked files, or such changes are kept to a place the run owns. The child did report them in its answer, which is the only reason they were noticed. The first message of a read-only frame says to write "outside the project (a temporary directory)"; a symlink beside the clone and gigabytes inside `.git` go beyond that.

Where: the read-only head text in `anthill-harness/src/core/engine/render.ts` and `prompts.ts`, the answer check in `src/core/engine/stack-engine.ts` / `src/core/tools/question-tools.ts`. To trigger: a goal on a project whose build needs sibling directories or LFS content, run through `~/code/harness-runs/run-goal.sh` with `GIT_LFS_SKIP_SMUDGE=1`.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-23T18:26:33Z new by worker:46e4689d
- 2026-12-23T18:26:33Z reporter: worker → supervisor

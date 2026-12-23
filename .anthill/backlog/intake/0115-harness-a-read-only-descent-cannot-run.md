---
title: 'Harness: a read-only descent cannot run anything, so a hands-on look comes back as a static read'
value: A frame can send a child to try the real thing without letting it change the project, which the look-first method depends on
status: new
dispatch: proposed
priority: normal
reporter: worker
hint: framework
created-at: "2026-12-23T12:11:44Z"
---

## Description
Observed in the live probe `~/code/harness-runs/bets-probe1/` (2026-12-23, harness 9cc29a1, `logs/20261223-120246-goal-md/line.md` lines 22-40). The root descended on the bet `first-run-audit` asking for "about an hour of hands-on walkthrough. Build the binary to a temp dir and use a temp SPARK_DB. Do not change the repo", and opened the child read-only. The child answered: "Static audit only: this frame had no shell, so I couldn't build or run anything", marked half of its findings "(unverified)" and returned on ground worth-spent.

Expected: a frame that wants a look at the real thing (build it, run it, without changing the project) can get one. The new prompt's first instruction is "Look first: run it, open it, read it" (`anthill-harness/FRAME_PROMPT.md` part A), and a parent has no way to say "may run, may not change the project": `readOnly` on `descend` removes the shell as well as edit and write.

Where: `anthill-harness/src/core/tools/question-tools.ts` (`descend`, `readOnly`), the toolset of a read-only frame in `src/core/tools/toolsets.ts`, and the descend text in `src/core/engine/prompts.ts`. To trigger again: run-goal.sh with a goal that needs trying a program before changing it.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-23T12:11:44Z new by worker:46e4689d

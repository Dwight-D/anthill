---
title: 'Harness: lazy descent and no head turn for step frames'
value: Small goals run as one frame at near plain-Claude-Code cost; one request less per step
status: new
dispatch: proposed
priority: high
reporter: supervisor
source: anthill-harness/DECISIONS.md
hint: cli
created-at: "2026-12-21T08:48:50Z"
---

## Description
Decisions D4 and D5 in anthill-harness/DECISIONS.md (user approved 2026-12-21). D4 lazy descent: the first frame surveys and then does the work itself; it pushes a step only when the remaining work would exceed a context threshold (config, around 40-50% of the cap), is separable enough to hand off, or suits a cheaper tier. A small goal becomes one frame with no pushes. The engine shows each frame its current context use (tokens and % of cap) so it can decide. The user's objective: cost efficiency with output quality and preserved context; delegation has no value in itself; a strong model doing work itself is right when the work needs that reasoning and its context is small. Keep eager descent available behind a config switch so runs can compare. D5: drop the no-tools head turn for step frames (the parent's brief, criteria and then are the contract); keep it for the root. The step's anchor becomes its first assistant message; verify with the SDK that resumeSessionAt + forkSession accept that point (provider seam test). Update prompts (FRAME_SYSTEM, HEAD_TURN_SUFFIX), demo checks that assume pushes, and DECISIONS.md D4/D5 to "in force".

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T08:48:50Z new by worker:01dcc8f6

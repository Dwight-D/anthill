---
title: 'Harness delegation strategy: opus judges, cheaper tiers implement'
value: 'Largest measured cost lever: opus output and ingestion were $5.63 of $7.21 on the Spark mission, without lowering judgement quality'
status: new
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: brief
test: [unit]
source: supervisor session 2026-12-21
hint: framework
created-at: "2026-12-21T14:57:51Z"
---

## Description
Measured on the Spark GUI mission with the push-threshold steer (run 20261221-120628, E:\Dev\harness-runs\rung5b\logs, metrics.json byTier): total $7.21, of which the large tier (opus: background, root and one large step) $6.59 — output 150k tokens $3.01, cache writes 523k tokens $2.62, cache reads 4.8M tokens $0.96. The root on opus made 85 read and 86 shell calls and wrote much of the code itself; only one medium step ($0.62) ran on sonnet. So the opus cost is mostly opus *producing* code and *ingesting* file content, not judging or re-reading its context. User decision 2026-12-21: the frame and judge stay on opus (judgement and strategy are the harness's purpose; a sonnet root was rejected); savings must come from delegation. Wanted: a delegation strategy in which the opus frame plans, specs, judges and decides, and hands (a) implementation with a settled design to medium steps with a spec-grade brief and executable criteria, (b) bulk reading/surveying to fresh small handoffs returning summaries (DECISIONS D7 open question), keeping on opus only work that needs its reasoning. Likely parts: prompt/charter guidance on what the frame keeps vs hands off, metrics that show opus output and cache-write tokens spent on implementation vs judgement (tool mix per frame), and a measured comparison on the Spark mission (same base commit 2e8388e of ~/code/spark, GOAL in E:\Dev\harness-runs\rung5b\GOAL.md) against $7.21 with equal output quality. Target: opus share well under half of the total.

## Acceptance
- A new config block `delegation` (`implementChars`, default 12000; `ingestChars`, default 80000; each a positive integer or null = off; `steer`, default true) and the harness tracks, per frame and per cycle, the code a frame produces (input chars of file-writing tools — write, edit and their variants — plus shell call inputs longer than 300 chars) and the tool-result chars it ingests.
- When a frame running on the large tier first exceeds `implementChars` in a cycle, the harness steers it once in that cycle (mid-turn through the steer path, or the harness-tool result footer for providers without steer, as the push-threshold steer does): the text states the amount and tells it to keep design decisions, specs, judging and small integration fixes, and hand the remaining implementation with its build/test loop to a medium step (handoff, context inherit, with a task, a spec-grade brief and check commands). Likewise once for `ingestChars`: hand build/test loops to a medium step and bulk reading to a fresh untasked small handoff. Each is logged as a `delegation_steer` event (frame, kind implement|ingest, chars, threshold). No steer for frames on small or medium, for fresh (delegate) children, or with `delegation.steer` false.
- The lazy-descent frame prompt states the lead role of a large-tier frame: plan, decide, write specs and judge; small work and integration fixes itself; implementation of a settled design and its build/test loop to medium steps; bulk reading to fresh small handoffs. Goals small enough to stay under the thresholds still finish in one frame with no handoffs.
- `harness metrics` (text, `--json`, metrics.json) reports per frame and per tier the produced-code chars, ingested chars and delegation-steer count.
- HARNESS_SPEC.md describes the `delegation` config and the steer; DECISIONS.md D11 is updated from planned to in force with the defaults.
- Tests with the fake provider cover: implement steer and ingest steer each fire once at the crossing (steer path and footer path), not on medium/small frames, not for delegate children, not with `delegation.steer` false or a null threshold, the event and the metrics counts.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`.
- [controller] The Spark GUI mission rerun (same base commit, same goal as run 20261221-120628) completes with gates passing; cost and opus share are compared with $7.21 in DECISIONS.md D11.

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T14:57:51Z new by worker:01dcc8f6
- 2026-12-21T15:04:52Z plan research=none spec=brief test=unit acceptance by worker:01dcc8f6

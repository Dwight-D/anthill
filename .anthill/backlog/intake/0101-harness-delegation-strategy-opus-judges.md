---
title: 'Harness delegation strategy: opus judges, cheaper tiers implement'
value: 'Largest measured cost lever: opus output and ingestion were $5.63 of $7.21 on the Spark mission, without lowering judgement quality'
status: new
dispatch: proposed
priority: normal
reporter: worker
source: supervisor session 2026-12-21
hint: framework
created-at: "2026-12-21T14:57:51Z"
---

## Description
Measured on the Spark GUI mission with the push-threshold steer (run 20261221-120628, E:\Dev\harness-runs\rung5b\logs, metrics.json byTier): total $7.21, of which the large tier (opus: background, root and one large step) $6.59 — output 150k tokens $3.01, cache writes 523k tokens $2.62, cache reads 4.8M tokens $0.96. The root on opus made 85 read and 86 shell calls and wrote much of the code itself; only one medium step ($0.62) ran on sonnet. So the opus cost is mostly opus *producing* code and *ingesting* file content, not judging or re-reading its context. User decision 2026-12-21: the frame and judge stay on opus (judgement and strategy are the harness's purpose; a sonnet root was rejected); savings must come from delegation. Wanted: a delegation strategy in which the opus frame plans, specs, judges and decides, and hands (a) implementation with a settled design to medium steps with a spec-grade brief and executable criteria, (b) bulk reading/surveying to fresh small handoffs returning summaries (DECISIONS D7 open question), keeping on opus only work that needs its reasoning. Likely parts: prompt/charter guidance on what the frame keeps vs hands off, metrics that show opus output and cache-write tokens spent on implementation vs judgement (tool mix per frame), and a measured comparison on the Spark mission (same base commit 2e8388e of ~/code/spark, GOAL in E:\Dev\harness-runs\rung5b\GOAL.md) against $7.21 with equal output quality. Target: opus share well under half of the total.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T14:57:51Z new by worker:01dcc8f6

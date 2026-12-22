---
title: 'Harness questions mode: default model of a descent child is opus; make it a deliberate choice'
value: Roughly halves the cost of building children when the question is not hard, without removing opus for hard ones
status: new
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: brief
test: [unit]
created-at: "2026-12-22T13:18:30Z"
---

## Description
Observed in the perf2 run (20261222-120622-goal-md, ~/code/harness-runs/perf2, metrics.txt; analysis in anthill-harness/analysis/2026-12-22-perf2-revised-mode.md): all three descent children ran on the large tier (opus) and the run spent $5.09 in 68 minutes, hitting its budget in the third child. The root never passed a tier, so each child got the default, `config.models.frame` (large; see stack-engine attachChild, `intent.tier ?? config.models.frame`). In perf1 the comparable benchmark and first fix were built by medium (sonnet) children for $1.03 and $0.99; here they cost $1.96 and $1.26. Since ANT-108 the tier only picks the model, so the default is purely a cost choice. Expected: a deliberate default for a descent child's model (for example medium, with the descend tool description telling the frame to pick large for a hard question), or the choice made explicit on every descent; recorded in DECISIONS.md with the alternative behind a config key. The user's stated view (2026-12-22): picking opus for a hard problem is a good instinct, so the stronger model must stay available by choice.

## Acceptance
- In questions mode a descent child that may change things and names no tier runs on `models.child` (default medium); with `models.child: "large"` it runs on large; a tier passed on descend wins. Covered by unit tests.
- The root still runs on `models.frame`; plan-mode behaviour is unchanged.
- The descend tool description states the default model and when to choose large.
- `npm test` and `npm run typecheck` pass on Node 24; DECISIONS.md and HARNESS_SPEC.md describe the key.

## Triage

## Plan

## Evidence

## Log
- 2026-12-22T13:18:30Z new by worker:0fac7fbb
- 2026-12-22T13:18:35Z reporter: worker → supervisor
- 2026-12-22T13:41:18Z plan research=none spec=brief test=unit acceptance by worker:0fac7fbb

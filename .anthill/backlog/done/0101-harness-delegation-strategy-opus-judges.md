---
title: 'Harness delegation strategy: opus judges, cheaper tiers implement'
value: 'Largest measured cost lever: opus output and ingestion were $5.63 of $7.21 on the Spark mission, without lowering judgement quality'
status: done
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: brief
test: [unit]
source: supervisor session 2026-12-21
hint: framework
created-at: "2026-12-21T14:57:51Z"
claimed-at: "2026-12-21T15:04:52Z"
claimed-by: task-loop:ANT-101
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T15:13:13Z"
closed-at: "2026-12-21T15:39:55Z"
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
**2026-12-21T15:13:13Z** — task-loop:ANT-101
.anthill/backlog/work/ANT-101/evidence.md: tests pass, acceptance 6 passed, 2 pending (controller: 2), untagged pending lines: 3
# Evidence — ANT-101

Path: tested

## Build gate
`npm run typecheck` (anthill-harness/), exit 0.
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Compile gate
`npm run typecheck` (anthill-harness/), exit 0:
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Tests (test-writer, tests.md)

## Cases
1. Implement steer fires once at the crossing on the steer path, logs delegation_steer {frame, kind, chars, threshold} -> acceptance 2, 6.
2. Ingest steer fires once on the steer path -> acceptance 2, 6.
3. Steer texts state the amount and the handoff guidance per kind (delegationSteer) -> acceptance 2.
4. Footer path (no provider steer): implement and ingest footer on harness-tool results, once logged -> acceptance 2, 6.
5. Both kinds fire in one cycle, each once -> spec edge case.
6. Chars accumulate across calls; fires on the first call exceeding the threshold -> acceptance 1.
7. Shell input counts only above 300 chars; reads are not produced code -> acceptance 1.
8. Below thresholds nothing fires -> acceptance 2.
9. No steer on medium or small frames -> acceptance 2.
10. No steer for a runner without delegation config (delegate children) -> acceptance 2.
11. No steer with delegation.steer false -> acceptance 2.
12. Null threshold turns off that kind only -> acceptance 1, 2.
13. Fires once per run, again in the next run (cycle) -> acceptance 1, 2.
14. Metrics: zero without events; produced/ingested/steers per frame own, total, byTier -> acceptance 4, 6.
15. Metrics: text report, summaryLine, JSON carry the counts -> acceptance 4.
16. Config defaults (12000, 80000, true) -> acceptance 1.
17. Config validation: positive int or null, boolean steer, strict -> acceptance 1.
18. Config without the block / partial block gets defaults -> acceptance 1.

## Files
- anthill-harness/test/frame-runner.test.ts
- anthill-harness/test/metrics.test.ts
- anthill-harness/test/config.test.ts

## Recipe
unit: `npm test` in anthill-harness/ (runs in full, no arguments).


## Test results (test-runner: Result line and Runs section)

Result: pass

## Runs

- unit: `npm test` in anthill-harness/ (`node --import tsx --test "test/**/*.test.ts"`), exit 0, passed 776, failed 0, skipped 2 (778 tests).

## Acceptance checks

1. passed — command: `npm test` (unit recipe run); cases 6, 7, 12, 13, 16, 17, 18; exit 0; no covering case failed.
2. passed — command: `npm test` (unit recipe run); cases 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13; exit 0; no covering case failed.
3. pending — owner: controller; reason: no tests.md case names this line, and its wording (lead role in the lazy-descent prompt text) is not shown by a command.
4. passed — command: `npm test` (unit recipe run); cases 14, 15; exit 0; no covering case failed.
5. passed — command: `grep -c 'delegation' anthill-harness/HARNESS_SPEC.md; grep -n 'D11' anthill-harness/DECISIONS.md`; exit 0; HARNESS_SPEC.md has 11 matches for "delegation"; DECISIONS.md line 181 is D11 and line 189 reads "In force: (b) (ANT-101). Config `delegation`: implementChars 12000, ingestChars 80000".
6. passed — command: `npm test` (unit recipe run); cases 1, 2, 4, 14; exit 0; no covering case failed.
7. passed — command: `npm run typecheck` (exit 0, `tsc --noEmit`) and `npm test` (unit recipe run, exit 0); both pass.
8. pending — owner: controller; reason: tagged [controller]; the Spark GUI mission rerun is controller-run.

## Commits (from api.md and tests.md)

## Commits
6f41c0f

## Commits
0f60867
a69f0d4 (fix round 1)
87692a0 (fix round 1, grouped-number regex)

## Log
- 2026-12-21T14:57:51Z new by worker:01dcc8f6
- 2026-12-21T15:04:52Z plan research=none spec=brief test=unit acceptance by worker:01dcc8f6
- 2026-12-21T15:04:52Z claim (from new) by task-loop:ANT-101 (session 01dcc8f6…)
- 2026-12-21T15:05:11Z stage explore by task-loop:ANT-101
- 2026-12-21T15:05:30Z stage spec by task-loop:ANT-101
- 2026-12-21T15:05:44Z stage implement by task-loop:ANT-101
- 2026-12-21T15:07:30Z stage write-tests by task-loop:ANT-101
- 2026-12-21T15:08:56Z stage run-tests by task-loop:ANT-101
- 2026-12-21T15:11:02Z stage write-tests by task-loop:ANT-101
- 2026-12-21T15:11:37Z stage run-tests by task-loop:ANT-101
- 2026-12-21T15:13:13Z stage deliver by task-loop:ANT-101
- 2026-12-21T15:13:13Z deliver by task-loop:ANT-101
- 2026-12-21T15:39:55Z close --done by worker:01dcc8f6: Delegation steer built and merged (off by default via ANT-104); Spark rerun dropped on the user's call: reactive steer rejected in favour of lead frames (ANT-104)

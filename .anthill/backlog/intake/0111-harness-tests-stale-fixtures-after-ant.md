---
title: 'Harness tests: stale fixtures after ANT-108 (stack-engine BASE mode, cli.test descend/answer shape)'
value: Keeps the plan-mode and CLI tests testing what they claim
status: new
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-22T12:06:17Z"
---

## Description
Follow-up reported by the ANT-108 task-loop run (test-writer stage, result field `followups`): "test/stack-engine.test.ts BASE needs lead.mode 'plan' (it compiles but would run questions mode); test/cli.test.ts lines ~823-842 need left on the answers and no way on the descend (runtime only, not compile errors)." The suite passed at delivery (874 pass, 0 fail, 2 skipped, typecheck 0), so these are stale test fixtures that pass for the wrong reason, in anthill-harness/test/. The run's files do not say more than the quoted line. Added from the ANT-112 run (test-writer follow-up): "test/config.test.ts line 35 default models deep-equal needs child: 'medium'". Added from the ANT-113 run (follow-up): "The prompt label assertions in test/descent.test.ts (about l.606) and test/descent-engine.test.ts (about l.109) forbid `way`, but the new row prompt text uses it. The spec says to drop `way` from those assertions."

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-22T12:06:17Z new by worker:0fac7fbb
- 2026-12-22T12:06:19Z reporter: worker → supervisor

---
title: 'Harness questions mode: default model of a descent child is opus; make it a deliberate choice'
value: Roughly halves the cost of building children when the question is not hard, without removing opus for hard ones
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: brief
test: [unit]
created-at: "2026-12-22T13:18:30Z"
claimed-at: "2026-12-22T13:41:20Z"
claimed-by: task-loop:ANT-112
session: 0fac7fbb-89ec-4546-99ce-720fd3dfc345
delivered-at: "2026-12-22T13:44:22Z"
closed-at: "2026-12-22T13:44:22Z"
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
**2026-12-22T13:44:22Z** — task-loop:ANT-112
.anthill/backlog/work/ANT-112/evidence.md: tests pass, acceptance 4 passed
# Evidence — ANT-112

Path: tested

## Build gate (implementer, api.md)

`cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck` — exit 0 (tsc --noEmit, no output).

## Compile gate (test-writer, tests.md)

`cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck` -> exit 0 (tsc --noEmit, no output).

## Tests (test-writer, tests.md)

### Cases
1. descent-engine: changing child, no tier, runs on medium; root on large (models.frame) -> acceptance 1, 2.
2. descent-engine: readOnly omitted counts as changing, runs on models.child -> acceptance 1.
3. descent-engine: models.child 'large' (frame 'medium') -> child large, root medium -> acceptance 1, 2.
4. descent-engine: explicit tier small/large wins over models.child -> acceptance 1.
5. descent-engine: read-only child stays on lead.inquiryTiers.survey regardless of models.child -> spec Tests.
6. config: default models deep-equal now includes child 'medium' -> spec Tests.
7. config: workdir file `models.child: large` overrides, other keys merged -> spec Tests.
Acceptance 3 (tool description) and docs have no test case here; existing push/handoff tier tests stay as they are.

### Files
- anthill-harness/test/descent-engine.test.ts
- anthill-harness/test/config.test.ts

### Recipe
unit: anthill-harness `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (full run, no arguments).

## Test results (test-runner: own Result and Runs)

Result: pass

### Runs

- unit (anthill-harness): `PATH="$HOME/.local/node/current/bin:$PATH" npm test` in `anthill-harness/`; exit code 0; Node v24.24.0; passed 880, failed 0, skipped 2 (tests 882, todo 0).

## Acceptance checks (test-runner, test-report.md)


1. passed — In questions mode a descent child that may change things and names no tier runs on `models.child` (default medium); with `models.child: "large"` it runs on large; a tier passed on descend wins. Covered by unit tests.
   command: `npm test` (unit recipe run above); exit code 0; cases 1, 2, 3, 4; tail: `✔ ANT-112: a changing child naming no tier runs on models.child (default medium), the root on models.frame`, `✔ ANT-112: a descend with readOnly omitted counts as changing and runs on models.child`, `✔ ANT-112: models.child large puts the changing child on large; the root stays on models.frame`, `✔ ANT-112: an explicit tier on descend wins over models.child`
2. passed — The root still runs on `models.frame`; plan-mode behaviour is unchanged.
   command: `npm test` (unit recipe run above); exit code 0; cases 1, 3; tail: `✔ ANT-112: a changing child naming no tier runs on models.child (default medium), the root on models.frame`, `✔ ANT-112: models.child large puts the changing child on large; the root stays on models.frame`
3. passed — The descend tool description states the default model and when to choose large.
   command: `grep -n "choose large when" src/core/tools/question-tools.ts` (in `anthill-harness/`); exit code 0; tail: `111:      'tier: small, medium or large; it picks the model only, by how hard the question is and by cost. The child runs on the medium model unless you pass a tier: choose large when the question is hard to reason about, small for simple lookups. ...'`
4. passed — `npm test` and `npm run typecheck` pass on Node 24; DECISIONS.md and HARNESS_SPEC.md describe the key.
   command: `npm test` (unit recipe run above, exit 0); `npm run typecheck` (exit 0, `tsc --noEmit`, no output); `grep -n "models.child" DECISIONS.md HARNESS_SPEC.md` (exit 0; DECISIONS.md:245-251, HARNESS_SPEC.md:969, 1151); tail of typecheck: `> tsc --noEmit` with no errors.

## Commits (from api.md and tests.md)

### From api.md
See `git log --grep '^ANT-112:'` (implementation commit "ANT-112: descent child defaults to models.child (medium)").

### From tests.md
See `git log --grep '^ANT-112:'` (commit "ANT-112: tests for models.child").

## Log
- 2026-12-22T13:18:30Z new by worker:0fac7fbb
- 2026-12-22T13:18:35Z reporter: worker → supervisor
- 2026-12-22T13:41:18Z plan research=none spec=brief test=unit acceptance by worker:0fac7fbb
- 2026-12-22T13:41:20Z claim (from new) by task-loop:ANT-112 (session 0fac7fbb…)
- 2026-12-22T13:41:31Z stage explore by task-loop:ANT-112
- 2026-12-22T13:42:08Z stage spec by task-loop:ANT-112
- 2026-12-22T13:42:22Z stage implement by task-loop:ANT-112
- 2026-12-22T13:42:48Z stage write-tests by task-loop:ANT-112
- 2026-12-22T13:43:18Z stage run-tests by task-loop:ANT-112
- 2026-12-22T13:44:22Z stage deliver by task-loop:ANT-112
- 2026-12-22T13:44:22Z deliver by task-loop:ANT-112
- 2026-12-22T13:44:22Z close --done by worker:0fac7fbb: 880 pass, typecheck 0, 4/4 acceptance; child default medium via models.child

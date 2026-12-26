---
title: 'Harness: a raised budget is ignored on resume, and a resumed run past its old limit is uncapped'
value: The dollar hard stop holds after a resume; raising the budget in the config file works as the run scripts assume
status: done
dispatch: proposed
priority: high
reporter: worker
research: none
spec: brief
test: [unit]
hint: bugs
created-at: "2026-12-26T01:18:41Z"
claimed-at: "2026-12-26T01:18:41Z"
claimed-by: task-loop:ANT-133
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
delivered-at: "2026-12-26T01:26:17Z"
closed-at: "2026-12-26T01:26:28Z"
---

## Description
Run bh-coop1 stopped on its hard budget ($50.03 of $50) on 2026-12-25. As the run scripts and anthill-harness/CLAUDE.md describe, the budget in the run's config file was raised (`{"watchdog":{"budgetUsd":75,"hardStop":true}}`) and the run was resumed with

    npm run harness -- resume <id> --workdir <w> --log-dir <l> --config <file>

The run then spent $79.78 without any budget stop and ended only on an escalation. `watch.json` after the resume shows `thresholds.budgetUsd: 50`: the old limit.

Cause, from src/cli.ts `resumeRun`: the config file given to `resume` is used only to find the runs directory; the run's config is taken from the snapshot in run.json (`withDefaults(record.config)`). So a raised budget never takes effect. And once resumed with spend already at or over the old limit, the watchdog did not stop the run again (it ran $29.75 past it), so a resumed run is effectively uncapped. The same happened unnoticed on bh-ui1 (limit 10, raised to 35 in the file, ran to $31.21 with thresholds still 10).

Expected:
1. `resume --config <file>`: the `watchdog` section of the file (budgetUsd, budgetTokens, hardStop and the other thresholds) replaces the snapshot's, the snapshot in run.json is rewritten, and an event records the change (old and new budget). Other sections stay as in the snapshot (changing provider or prices mid-run is not wanted).
2. A resume whose spend is already at or over the effective budget with hardStop is refused before any provider call, with a message naming the spend and the limit ("raise watchdog.budgetUsd").
3. After a resume, the budget rule stops the run when the effective limit is crossed, also when an alert for that rule existed before the resume.
4. The inspector's `budgetUsd` (model.ts reads r.config.watchdog.budgetUsd) then shows the current limit: this is the "$18.18 of $10" display fault seen on bh-ui1.

Where: src/cli.ts resumeRun; src/core/engine/watchdog.ts (alert state across a resume); src/core/store run store (config snapshot); HARNESS_SPEC.md resume section; tests in test/cli.test.ts and the watchdog tests.

## Acceptance
- `resume --config <file>` with a `watchdog` section replaces the snapshot's watchdog section, rewrites run.json, and appends an event recording the old and new budget; other config sections stay as in the snapshot.
- A resume whose spend is at or over the effective budget with hardStop is refused before any provider call, with a message naming the spend, the limit and "raise watchdog.budgetUsd".
- After a resume, a run crossing the effective limit is stopped by the budget rule even when a budget alert was latched before the resume.
- watch.json thresholds and the inspector budgetUsd show the raised limit after a resume.
- Unit tests cover the config replacement, the refusal and the post-resume stop; the typecheck and unit suite pass.

## Triage

## Plan
**2026-12-26T01:19:28Z** — task-loop:ANT-133
Approach: In resumeRun, load the --config file's watchdog section (when given) and replace record.config.watchdog, rewrite run.json via the run store and append an event with old/new budget. Refuse before building the provider when recorded spend >= effective budgetUsd with hardStop. In the watchdog, drop the budget_usd latch on replay/resumed so the rule fires again on a resumed run past its limit.
Look at: anthill-harness/src/cli.ts resumeRun; src/config.ts; src/core/store/run-store.ts; src/core/engine/watchdog.ts (replay, resumed); stack-engine.ts ~1483; HARNESS_SPEC.md 8.1 resume paragraph (currently says no second stop) and anthill-harness/CLAUDE.md.
Validation: unit (cli.test.ts resume with changed config, refusal; watchdog tests for post-resume stop); typecheck as gate. No acceptance line needs a manual check.
Open questions: none

## Evidence
**2026-12-26T01:26:17Z** — task-loop:ANT-133
.anthill/backlog/work/ANT-133/evidence.md: tests pass, acceptance 5 passed
# Evidence — ANT-133

Path: tested

## Build gate (implementer, api.md)
`npm run typecheck` (anthill-harness), exit 0; last line: `tsc --noEmit`

## Compile gate (test-writer, tests.md)
`npm run typecheck` (anthill-harness), exit 0; last line `tsc --noEmit`.

## Tests (test-writer, tests.md)

## Cases
1. cli: `resume --config` with a watchdog section replaces snapshot watchdog, run.json rewritten, config_change event from/to budgetUsd, lead section unchanged, watch.json thresholds.budgetUsd raised -> Acceptance 1, 4.
2. cli: `resume --config` without a watchdog section leaves the snapshot, no event -> Acceptance 1 (other sections stay), API edge case.
3. cli: resume at/over hardStop budget exits 2, message names spend, limit and "raise watchdog.budgetUsd", appends nothing, run stays escalated; after raising, resume exits 0 -> Acceptance 2.
4. watchdog unit: replayed latched budget_usd alert + stop, hardStop, resumed(); crossing the raised limit raises alert and calls onBudgetBreach -> Acceptance 3.
5. watchdog unit: raised budget without hardStop drops the old-limit latch; new limit alerts -> Acceptance 3 (API).
6. watchdog-engine: hardStop stop, resume with raised budget config, second stop at new threshold, watch.json thresholds.budgetUsd -> Acceptance 3, 4.

7. watchdog-engine: existing hard-stop resume test reconciled; resumes with a raised budgetTokens so the run reaches done with no second stop -> Acceptance 3 (fix round 2).

## Files
- anthill-harness/test/cli.test.ts
- anthill-harness/test/watchdog.test.ts
- anthill-harness/test/watchdog-engine.test.ts (resume helper takes an optional config)

## Recipe
unit: anthill-harness `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (runs in full).


## Test results (test-runner)

Result: pass

## Runs

- unit — `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (anthill-harness, run in full): exit 0; passed 1110, failed 0, skipped 2.

## Acceptance checks (test-runner, test-report.md)
## Acceptance checks

1. `resume --config <file>` with a `watchdog` section replaces the snapshot's watchdog section, rewrites run.json, and appends an event recording the old and new budget; other config sections stay as in the snapshot. — passed
   - command: unit recipe run (`npm test`, exit 0); covering tests passed: `resume --config replaces the snapshot watchdog section, keeps other sections and records the change`; `resume --config without a watchdog section leaves the snapshot unchanged and records no event`
   - exit code: 0
   - cases: 1, 2
   - tail: ✔ resume --config replaces the snapshot watchdog section, keeps other sections and records the change (110.200083ms); ✔ resume --config without a watchdog section leaves the snapshot unchanged and records no event (111.464583ms)
2. A resume whose spend is at or over the effective budget with hardStop is refused before any provider call, with a message naming the spend, the limit and "raise watchdog.budgetUsd". — passed
   - command: unit recipe run (`npm test`, exit 0); covering test `resume at or over the hardStop budget is refused before any provider call, and succeeds once the budget is raised` passed
   - exit code: 0
   - cases: 3
   - tail: ✔ resume at or over the hardStop budget is refused before any provider call, and succeeds once the budget is raised (118.729ms)
3. After a resume, a run crossing the effective limit is stopped by the budget rule even when a budget alert was latched before the resume. — passed
   - command: unit recipe run (`npm test`, exit 0); covering tests passed: `resume after a hard stop with a raised budget runs to done with no second stop`; `resume with a raised budget: a budget alert latched before the resume does not prevent the stop at the new limit`; `resume with hardStop: a latched budget_usd alert does not survive, so the budget stops the run again past the limit`; `resume with a raised budget and no hardStop: the alert for the old limit is dropped and the new limit alerts`
   - exit code: 0
   - cases: 4, 5, 6, 7
   - tail: ✔ resume after a hard stop with a raised budget runs to done with no second stop (52.604541ms); ✔ resume with a raised budget: a budget alert latched before the resume does not prevent the stop at the new limit (41.453416ms); ✔ resume with hardStop: a latched budget_usd alert does not survive, so the budget stops the run again past the limit (1.663875ms)
4. watch.json thresholds and the inspector budgetUsd show the raised limit after a resume. — passed
   - command: unit recipe run (`npm test`, exit 0); covering tests passed (see lines 1 and 3)
   - exit code: 0
   - cases: 1, 6
   - tail: ✔ resume --config replaces the snapshot watchdog section, keeps other sections and records the change (110.200083ms)
5. Unit tests cover the config replacement, the refusal and the post-resume stop; the typecheck and unit suite pass. — passed
   - command: `npm run typecheck` (anthill-harness; exit 0, `tsc --noEmit`) and the unit recipe run `npm test` (exit 0; 1110 passed, 0 failed)
   - exit code: 0
   - cases: none named
   - tail: ℹ tests 1112; ℹ pass 1110; ℹ fail 0; ℹ skipped 2

## Commits (from api.md and tests.md)

api.md:
89a4700

tests.md:
See commit on main with prefix `ANT-133:`.

## Log
- 2026-12-26T01:18:41Z new by worker:46e4689d
- 2026-12-26T01:18:41Z plan research=none spec=brief test=unit by worker:46e4689d
- 2026-12-26T01:18:41Z claim (from new) by task-loop:ANT-133 (session 46e4689d…)
- 2026-12-26T01:18:53Z stage explore by task-loop:ANT-133
- 2026-12-26T01:19:17Z stage plan by task-loop:ANT-133
- 2026-12-26T01:19:23Z stage spec by task-loop:ANT-133
- 2026-12-26T01:19:28Z plan note acceptance by task-loop:ANT-133
- 2026-12-26T01:19:32Z stage implement by task-loop:ANT-133
- 2026-12-26T01:22:35Z stage write-tests by task-loop:ANT-133
- 2026-12-26T01:23:49Z stage run-tests by task-loop:ANT-133
- 2026-12-26T01:24:58Z stage implement by task-loop:ANT-133
- 2026-12-26T01:25:02Z stage write-tests by task-loop:ANT-133
- 2026-12-26T01:25:19Z stage run-tests by task-loop:ANT-133
- 2026-12-26T01:26:17Z stage deliver by task-loop:ANT-133
- 2026-12-26T01:26:17Z deliver by task-loop:ANT-133
- 2026-12-26T01:26:28Z close --done by worker:46e4689d: resume applies the config file's watchdog section; over-budget resume refused (checked on run bh-coop1: refused at $79.78 of $75)

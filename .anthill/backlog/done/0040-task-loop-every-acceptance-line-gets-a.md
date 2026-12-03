---
title: 'Task loop: every Acceptance line gets a check entry; a line outside the run''s repo is reported, not silently skipped'
summary: 'Task loop (anthill-claude): one acceptance entry per Acceptance line with status passed/failed/pending; pending never enters the fix loop and delivers with counts; coverage enforced from start-state acceptanceLines'
value: ANT-35's bindings bullet (parent repo) was missed and its evidence listed 3 checks for 8 lines; the controller caught it by hand
workstream: framework
status: done
dispatch: approved
disposition: interactive
priority: normal
reporter: supervisor
change-type: contract-edit
risk: behavior-change
verify: claude plugin validate . && node --test tests/ && claude plugin test .
research: none
spec: full
test: [unit]
created-at: "2026-11-30T09:11:32Z"
triaged-at: "2026-12-03T13:28:09Z"
claimed-at: "2026-12-03T13:28:25Z"
claimed-by: task-loop:ANT-40
session: 2c3fdec9-08dd-4a44-8dcf-3db37e98d994
delivered-at: "2026-12-03T15:15:43Z"
closed-at: "2026-12-03T15:15:55Z"
---

## Description
The delivering role (test-runner on the tested path, implementer on the trivial path) is told to "identify every evidence command or check the item's ## Acceptance names" and run it. In practice it only turns bullets that contain a literal command into checks; behavioural bullets ("roles never switch branches", "the bindings section holds commit conventions only") get no entry at all. The evidence then looks complete while covering a fraction of the acceptance, and the controller has to diff bullets against checks by hand.

Observed 2026-11-30:
- ANT-35: 8 Acceptance bullets, 3 checks (tests pass, validate, CHANGELOG). The bullet "this installation's `.anthill/task-loop/bindings.md` is updated" was never done — it sits in the parent repo, outside the run's repo — and nothing in the evidence showed the gap. Caught by the supervisor's manual review.
- ANT-29: 6 bullets, 4 checks. ANT-30 (trivial path, docs): 5 bullets, 0 checks (`checks: []`), delivered anyway.
- Several runs recorded one aggregate check "covered by the test run" for bullets naming specific test cases, without saying which test covers which bullet.

Problem at face value: acceptance coverage is invisible and unenforced. Solution to be reasoned out (not prescribed here); candidates: a 1:1 map of Acceptance bullets to check entries with status passed / failed / not-checkable(reason) / outside-run(repo); the script blocking delivery when the map is shorter than the bullet list; tests.md mapping cases to bullets so the runner can cite them; the lead flagging bullets outside the item's repo at plan.

Same root, opposite failure (battlehounds BH-190, BH-202, 2026-11-30): an Acceptance line no loop role can run — a manual playtest (verify `unit + manual`), or a line marked `(Controller, black-box)` — is reported `passed: false`. The check record is binary (`CHECK`, workflows/task-loop.js:18); `failedCheck` (task-loop.js:227) turns the runner's pass into a fail; the fix loop then spends its rounds and ends `tests still failing after 2 fix rounds` (BH-201) or `test failure cause unclear` (BH-189) with every test green. Seen on BH-189, BH-197, BH-201. Expected: such lines are reported pending for the controller or user, and the item delivers listing them. Analysis: .anthill/supervisor/scratchpad/2026-12-02-battlehounds-loop-feedback.md.

## Acceptance
All commands run in `anthill-claude/`.
- `claude plugin validate .` exits 0; `node --test tests/` exits 0; `claude plugin test .` exits 0.
- `tests/task-loop.spec.mjs` has passing cases: a run whose only non-passed entries are `pending` delivers, with the evidence line giving passed and pending counts (by owner) and untagged pending line numbers; a `failed` entry enters the fix loop (tested path) or blocks (trivial path); `pending` never triggers classify; fewer entries than `acceptanceLines` blocks naming the missing line numbers; a start state without `acceptanceLines` skips the coverage check.
- The test-runner and implementer contracts in `workflows/task-loop.js` state: one entry per Acceptance line in order; `[controller]` / `[user]` lines recorded pending with that owner and not run; an untagged line that cannot be checked recorded pending, owner controller, with a reason; lines covered by the test run cite tests.md case numbers.
- `docs/specs/spec-task-loop.md` F-TL-D06 and the evidence.md / test-report.md formats state the per-line record and statuses; `CHANGELOG.md` has an Unreleased entry.

## Triage
User approved 2026-12-03 with D1 ([controller]/[user] tags) and D2 (untagged un-checkable -> pending, delivers). Split: ANT-53 (cli, acceptanceLines; dependency), ANT-54 (anthill-fw guidance + delegate). Absorbs battlehounds BH-190/202. Design: .anthill/supervisor/scratchpad/2026-12-02-ant40-ant52-proposal.md.

## Evidence
**2026-12-03T15:15:43Z** — task-loop:ANT-40
.anthill/backlog/work/ANT-40/evidence.md: tests pass, acceptance checks 6/6 passed
# Evidence — ANT-40

Path: tested

## Build gate (implementer, api.md)
Command: `claude plugin validate .` (in anthill-claude/)
Exit code: 0
Last lines: Validation passed with warnings

## Compile gate (test-writer, tests.md)
Command: `claude plugin validate .` (in anthill-claude/); also `node --check tests/task-loop.spec.mjs`
Exit code: 0
Last lines: Validation passed with warnings

## Tests (test-writer, tests.md)
## Cases
Fixtures `CHECK_OK` / `CHECK_BAD` and the `st()` builder (optional `acceptanceLines`) moved to the per-line shape; existing 11.x cases keep their meaning.
1. 11.17 tested pass with passed + pending(user) + pending(controller, untagged): delivered, no classify, evidence line `tests pass, acceptance 1 passed, 2 pending (controller: 1, user: 1), untagged pending lines: 3` -> Acceptance 2 (pending delivers, counts, untagged lines), spec Tests 1.
2. 11.18 trivial done with passed + pending: delivered, `build exit 0, acceptance ...`; no pending part when none -> Acceptance 2, spec Tests 2.
3. 11.19 tested `failed` entry: run-tests, classify, implement, run-tests -> Acceptance 2 (fix loop), spec Tests 3.
4. 11.20 trivial `failed` entry: blocked `acceptance check failed: ...`, no deliver command -> Acceptance 2, spec Tests 4.
5. 11.21 pending never triggers classify (on-pass and from-report) -> Acceptance 2, spec Tests 5.
6. 11.22 tagged line returned failed counts pending, delivered, no classify -> spec Tests 6.
7. 11.23 coverage: entries 1,2,4 of 4 lines block `acceptance lines without an entry: 3` on trivial, tested, from-report; no deliver command -> Acceptance 2, spec Tests 7.
8. 11.24 no `acceptanceLines`: fewer entries still deliver -> Acceptance 2, spec Tests 8.
9. 11.25 lead wrote Acceptance this run: coverage skipped -> spec Tests 9.
10. 11.26 `acceptanceLines` `'x'` / `[1]`: `preflight: start state has bad acceptanceLines`, no claim -> spec Tests 10.
11. 11.27 prompts: `ACCEPTANCE LINES (3;` with numbered lines, `not given` without lines, absent on EVIDENCE: no -> spec Tests 11.
12. 11.28 contracts: one entry per Acceptance line, tags pending and not run, untagged un-checkable pending owner controller with reason, runner cites cases, classify says pending is never a cause -> Acceptance 3, spec Tests 12.
13. 11.29 CHECK schema: required line/check/status, status enum, no `passed` property -> spec Tests 13.
14. 11.30 docs: F-TL-D06 names pending, `[controller]`, `[user]`, `acceptanceLines`; CHANGELOG Unreleased has `(ANT-40)` -> Acceptance 4, spec Tests 14.

## Files
- anthill-claude/tests/task-loop.spec.mjs

## Recipe
Mode `unit`, bindings recipe `unit` for `anthill-claude/`: `node --test tests/` then `claude plugin test .` (arguments: none, both in full).

## Test results (test-runner, test-report.md)

Result: pass

## Runs

### unit: `node --test tests/` (anthill-claude/)
- Exit code: 0
- Counts: 346 passed / 0 failed / 0 skipped (346 tests)

### unit: `claude plugin test .` (anthill-claude/)
- Exit code: 0
- Counts: 34 passed / 0 failed / 0 skipped (2 files)

## Acceptance checks (test-runner, test-report.md)

1. `claude plugin validate .` exits 0; `node --test tests/` exits 0; `claude plugin test .` exits 0.
   - command: `claude plugin validate .`; `node --test tests/`; `claude plugin test .` (in anthill-claude/)
   - exit code: 0 / 0 / 0
   - passed
   - tail (validate): ✔ Validation passed with warnings
   - tail (node --test): `ℹ pass 346`, `ℹ fail 0`, `ℹ skipped 0`
   - tail (plugin test): `34 pass`, `0 fail`, `Ran 34 tests across 2 files.`

2. `tests/task-loop.spec.mjs` has passing cases for pending delivery, failed entry fix loop / block, pending never classifies, coverage block on missing lines, and skip of coverage without `acceptanceLines`.
   - command: `node --test tests/` (recipe run above, not re-run)
   - exit code: 0
   - cases 11.17-11.24: passed (covered by the recipe run)
   - passed

3. The test-runner and implementer contracts in `workflows/task-loop.js` state the per-line record, `[controller]`/`[user]` pending, untagged un-checkable pending with reason, and case citations.
   - command: `node --test tests/` (recipe run above, not re-run)
   - exit code: 0
   - cases 11.28: passed (covered by the recipe run)
   - passed

4. `docs/specs/spec-task-loop.md` F-TL-D06 and the evidence/test-report formats state the per-line record and statuses; `CHANGELOG.md` has an Unreleased entry.
   - command: `node --test tests/` (recipe run above, not re-run)
   - exit code: 0
   - cases 11.30: passed (covered by the recipe run)
   - passed


## Commits (api.md, tests.md)

api.md:
88c93d1


tests.md:
- cad5e36
- 8c40e9e, 1d0bb85 (fix round 1: 11.27 EVIDENCE: no checks fact-block markers `ACCEPTANCE LINES (d+;` and `ACCEPTANCE LINES: not given`)

## Log
- 2026-11-30T09:11:32Z new by worker:89d60455
- 2026-12-03T13:28:09Z triage → framework by worker:2c3fdec9
- 2026-12-03T13:28:09Z approve by worker:2c3fdec9
- 2026-12-03T13:28:25Z plan research=none spec=full test=unit by supervisor
- 2026-12-03T13:28:25Z plan acceptance by supervisor
- 2026-12-03T13:28:25Z claim by task-loop:ANT-40 (session 2c3fdec9…)
- 2026-12-03T13:28:34Z stage explore by task-loop:ANT-40
- 2026-12-03T13:29:29Z stage spec by task-loop:ANT-40
- 2026-12-03T13:33:52Z stage spec-review by task-loop:ANT-40
- 2026-12-03T15:09:55Z stage implement by task-loop:ANT-40
- 2026-12-03T15:11:44Z stage write-tests by task-loop:ANT-40
- 2026-12-03T15:13:09Z stage run-tests by task-loop:ANT-40
- 2026-12-03T15:14:09Z stage write-tests by task-loop:ANT-40
- 2026-12-03T15:14:55Z stage run-tests by task-loop:ANT-40
- 2026-12-03T15:15:43Z stage deliver by task-loop:ANT-40
- 2026-12-03T15:15:43Z deliver by task-loop:ANT-40
- 2026-12-03T15:15:55Z close --done by worker:2c3fdec9: per-line CHECK (passed/failed/pending, owner, reason, cases), tags force pending, coverage vs acceptanceLines, evidence line counts; contracts, spec F-TL-D06, CHANGELOG; 346/346 node tests on merged main; absorbs BH-190/202

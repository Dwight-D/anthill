---
title: 'Task loop: every Acceptance line gets a check entry; a line outside the run''s repo is reported, not silently skipped'
value: ANT-35's bindings bullet (parent repo) was missed and its evidence listed 3 checks for 8 lines; the controller caught it by hand
status: new
dispatch: proposed
priority: normal
reporter: supervisor
hint: framework
created-at: "2026-11-30T09:11:32Z"
---

## Description
The delivering role (test-runner on the tested path, implementer on the trivial path) is told to "identify every evidence command or check the item's ## Acceptance names" and run it. In practice it only turns bullets that contain a literal command into checks; behavioural bullets ("roles never switch branches", "the bindings section holds commit conventions only") get no entry at all. The evidence then looks complete while covering a fraction of the acceptance, and the controller has to diff bullets against checks by hand.

Observed 2026-11-30:
- ANT-35: 8 Acceptance bullets, 3 checks (tests pass, validate, CHANGELOG). The bullet "this installation's `.anthill/task-loop/bindings.md` is updated" was never done — it sits in the parent repo, outside the run's repo — and nothing in the evidence showed the gap. Caught by the supervisor's manual review.
- ANT-29: 6 bullets, 4 checks. ANT-30 (trivial path, docs): 5 bullets, 0 checks (`checks: []`), delivered anyway.
- Several runs recorded one aggregate check "covered by the test run" for bullets naming specific test cases, without saying which test covers which bullet.

Problem at face value: acceptance coverage is invisible and unenforced. Solution to be reasoned out (not prescribed here); candidates: a 1:1 map of Acceptance bullets to check entries with status passed / failed / not-checkable(reason) / outside-run(repo); the script blocking delivery when the map is shorter than the bullet list; tests.md mapping cases to bullets so the runner can cite them; the lead flagging bullets outside the item's repo at plan.

## Acceptance

## Triage

## Evidence

## Log
- 2026-11-30T09:11:32Z new by worker:89d60455

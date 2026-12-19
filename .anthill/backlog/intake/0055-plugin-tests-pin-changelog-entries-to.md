---
title: Plugin tests pin CHANGELOG entries to the Unreleased section, so every plugin release fails its own test run
value: Each release-plugin run fails node --test until a test is rewritten; hit on 0.13.0 (15.4, fixed in 0908aa0) and 0.14.0 (11.30, fixed in 42d9204)
status: new
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-03T15:19:49Z"
---

## Description
During release-plugin 0.14.0 (2026-12-03) in anthill-claude/, after renaming '## Unreleased' to '## 0.14.0', 'node --test tests/' reported 345 pass / 1 fail: tests/task-loop.spec.mjs 11.30 asserted the (ANT-40) entry sits under '## Unreleased'. The same failure hit 0.13.0 (test 15.4, ANT-44, fixed in 0908aa0). The task loop's test-writer writes these checks from Acceptance lines such as 'CHANGELOG.md has an Unreleased entry'. Expected: changelog checks find the item's entry in any section, so releasing does not break the suite; e.g. test-writer guidance or a shared helper. Also observed: the supervisor's chained 'node --test | grep && git commit' did not stop on the failure, so 0.14.0 was tagged with this one test failing (plugin runtime unaffected; fix pushed as 42d9204).

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-03T15:19:49Z new by worker:2c3fdec9
- 2026-12-03T15:19:50Z reporter: worker → supervisor

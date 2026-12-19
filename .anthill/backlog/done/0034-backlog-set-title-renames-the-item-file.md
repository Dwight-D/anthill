---
title: backlog set title= renames the item file without staging the rename
summary: item files keep their creation slug when the title changes; no rename
value: git status stops showing the item as deleted in the index after a retitle
workstream: bugs
status: done
dispatch: approved
disposition: auto
priority: normal
reporter: supervisor
change-type: bugfix
risk: reversible
verify: cd anthill-cli && go test -count=1 ./...
source: battlehounds task-loop trial 2026-11-30
created-at: "2026-11-30T08:15:02Z"
triaged-at: "2026-11-30T08:33:52Z"
claimed-at: "2026-11-30T08:58:01Z"
claimed-by: task-loop:ANT-34
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T09:01:36Z"
closed-at: "2026-11-30T09:03:11Z"
---

## Description
`anthill backlog set <id> title=…` renames the item file (slug follows title) with a plain filesystem rename. In an installation that tracks backlog items in git, `git status` then shows the old path deleted and the new path untracked.

## Acceptance
- Decision (user, 2026-11-30): item files are not renamed when the title changes. The filename keeps the slug it was created with; the key identifies the item. `backlog set <id> title=…` (and any other verb that changes the title) rewrites the title in place; the file path is unchanged.
- Every lookup by key or number keeps resolving an item whose slug no longer matches its title (show, set, claim, work, list, doctor); doctor/validate does not flag a slug/title mismatch.
- The CLI docs/spec that describe the filename say the slug is fixed at creation.
- A regression test in anthill-cli/test: retitle an item, assert the path is unchanged, the new title is in the frontmatter, and `show` by key works; it fails before the fix and passes after.
- `go build ./...`, `go vet ./...` and `go test -count=1 ./...` exit 0 in anthill-cli/; CHANGELOG.md has an Unreleased entry.

## Triage
User mission 2026-11-30.

## Evidence
**2026-11-30T09:01:36Z** — task-loop:ANT-34
.anthill/backlog/work/ANT-34/test-report.md: build exit 0, tests pass (8 packages ok, 0 failed), acceptance checks 8/8 passed
# Evidence — ANT-34

Path: tested

## Build gate (implementer, api.md)

`go build ./... && go vet ./...` (in anthill-cli/), exit 0, no output.

## Compile gate (test-writer, tests.md)

`go vet ./...` and `gofmt -l .` (anthill-cli/): exit 0, no output.

## Test results (test-runner)

Result: pass

## Runs
- unit: `cd anthill-cli && go test -count=1 ./...` — exit 0 — passed: 8 packages (internal/backlog, bootstrap, cli, escalation, mdfile, tui, version, test), failed: 0, skipped: 0 (2 packages without test files: cmd/anthill, internal/session)

## Acceptance checks (test-runner, test-report.md)

1. Path unchanged on retitle, new title in frontmatter, show by key works | `go test -count=1 -run TestSetTitleKeepsFilename -v ./test/` | exit 0 | passed
2. Lookups resolve on mismatched slug; doctor/validate silent on mismatch | `go test -count=1 -run TestSetTitleMismatchedSlugValidates -v ./test/` | exit 0 | passed
3. Retitle keeps id (TestSetTitleEditKeepsId) | `go test -count=1 -run TestSetTitleEditKeepsId -v ./test/` | exit 0 | passed
4. CLI docs/spec say slug fixed at creation | `grep -n 'fixed' docs/BACKLOG_V2_SPEC.md` | exit 0 | passed
5. go build ./... exits 0 | `cd anthill-cli && go build ./...` | exit 0 | passed
6. go vet ./... exits 0 | `cd anthill-cli && go vet ./...` | exit 0 | passed
7. go test -count=1 ./... exits 0 | recipe run (unit) above | exit 0 | passed
8. CHANGELOG.md has Unreleased entry | `grep -n 'Unreleased' CHANGELOG.md` | exit 0 | passed

## Commits

9f1babd

See git log on task-loop-ANT-34 ("ANT-34: regression tests for set title= keeping the filename").
## Compile gate
`go vet ./...` and `gofmt -l .` (anthill-cli/): exit 0, no output.

## Log
- 2026-11-30T08:15:02Z new by worker:676b3663
- 2026-11-30T08:33:52Z triage → bugs by worker:89d60455
- 2026-11-30T08:33:53Z approve by worker:89d60455
- 2026-11-30T08:58:01Z claim by task-loop:ANT-34 (session 89d60455…)
- 2026-11-30T08:58:01Z stage plan by task-loop:ANT-34
- 2026-11-30T08:58:19Z stage spec by task-loop:ANT-34
- 2026-11-30T08:58:24Z stage explore by task-loop:ANT-34
- 2026-11-30T08:58:44Z stage implement by task-loop:ANT-34
- 2026-11-30T08:59:20Z stage write-tests by task-loop:ANT-34
- 2026-11-30T08:59:50Z stage run-tests by task-loop:ANT-34
- 2026-11-30T09:01:36Z stage deliver by task-loop:ANT-34
- 2026-11-30T09:01:36Z deliver by task-loop:ANT-34
- 2026-11-30T09:03:11Z close --done by worker:89d60455: Retitle no longer renames the item file; slug fixed at creation (spec updated); go tests pass; merged to anthill-cli main

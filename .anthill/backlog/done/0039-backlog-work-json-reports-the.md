---
title: backlog work --json reports the installation root and absolute slot paths
summary: backlog work --json reports root and absolute slot paths
value: Task-loop roles running in a git worktree locate the work directory and run anthill --root without guessing
workstream: cli
status: done
dispatch: approved
disposition: interactive
priority: low
reporter: supervisor
change-type: new-flag
risk: reversible
verify: cd anthill-cli && go test -count=1 ./...
created-at: "2026-11-30T09:05:13Z"
triaged-at: "2026-11-30T09:05:25Z"
claimed-at: "2026-11-30T09:05:29Z"
claimed-by: task-loop:ANT-39
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T09:08:48Z"
closed-at: "2026-11-30T09:08:57Z"
---

## Description
From the ANT-31 research (Q2): task-loop roles in a git worktree must call `anthill --root <ROOT>` and reach the work directory by absolute path. `anthill backlog work <KEY> --json` does not report the installation root or absolute slot paths. Feeds ANT-38.

## Acceptance
- `anthill backlog work <KEY> --json` adds `root` (absolute path of the directory containing `.anthill/`) and, per slot, an absolute `path` alongside the existing fields; existing fields are unchanged.
- The CLI docs/spec describing `backlog work --json` list the new fields.
- A test in anthill-cli/test asserts `root` and absolute slot paths, including when the command runs with `--root` from another directory.
- `go build ./...`, `go vet ./...` and `go test -count=1 ./...` exit 0 in anthill-cli/; CHANGELOG.md has an Unreleased entry.

## Triage
ANT-31 research Q2; user accepted 2026-11-30.

## Evidence
**2026-11-30T09:08:48Z** — task-loop:ANT-39
.anthill/backlog/work/ANT-39/test-report.md: build exit 0, go test pass (8 ok, 0 failed), acceptance checks 5/5 passed
# Evidence — ANT-39

Path: tested

## Build gate
`go build ./... && go vet ./...` in anthill-cli/, exit 0, no output.

## Compile gate
`go vet ./...` and `gofmt -l .` in anthill-cli/: exit 0, no output.

## Test results

Result: pass


### unit (recipe `unit`, anthill-cli/)
- Command: `go test -count=1 ./...` (cwd `anthill-cli/`, branch `task-loop-ANT-39`)
- Exit code: 0
- Counts (package level): passed 8 packages (`ok`), failed 0, skipped 0 (`cmd/anthill`, `internal/session` report no test files)


## Acceptance checks

| # | check | command | exit code | passed |
|---|-------|---------|-----------|--------|
| 1 | `anthill backlog work <KEY> --json` adds `root` and per-slot absolute `path`-style `abs-path`; existing fields unchanged | `cd anthill-cli && go test -count=1 -v -run TestWorkJSONAbsolutePaths ./test/` | 0 | yes |
| 2 | The CLI docs/spec describing `backlog work --json` list the new fields | `grep -n "abs-path\|\"root\"" anthill-cli/docs/BACKLOG_V2_SPEC.md` | 0 | yes |
| 3 | A test in anthill-cli/test asserts `root` and absolute slot paths, including `--root` from another directory | `cd anthill-cli && go test -count=1 -v -run TestWorkJSONAbsolutePaths ./test/` | 0 | yes |
| 4 | `go build ./...`, `go vet ./...` and `go test -count=1 ./...` exit 0 in anthill-cli/ | `cd anthill-cli && go build ./... && go vet ./...` (test leg: recipe run `unit` above, exit 0) | 0 | yes |
| 5 | CHANGELOG.md has an Unreleased entry | `grep -n "Unreleased" anthill-cli/CHANGELOG.md` | 0 | yes |

Check 3 is a test; its command is the named run above, executed once. Check 4's test leg is recorded from the `unit` run.

### Check tails

Check 1 / 3 (`go test -count=1 -v -run TestWorkJSONAbsolutePaths ./test/`):
```
=== RUN   TestWorkJSONAbsolutePaths
--- PASS: TestWorkJSONAbsolutePaths (0.29s)
PASS
ok  	github.com/Dwight-D/anthill-cli/test	1.874s
```

Check 2 (`grep -n "abs-path\|\"root\"" anthill-cli/docs/BACKLOG_V2_SPEC.md`), 8 matching lines, last 3:
```
429:  "dir": ".anthill/backlog/work/ANT-11", "root": "/abs/installation/root", "exists": true,
431:    "instructions": { "filled": true,  "kind": "file",     "path": ".anthill/backlog/work/ANT-11/instructions.md", "abs-path": "/abs/installation/root/.anthill/backlog/work/ANT-11/instructions.md" },
447:absolute installation root and `abs-path` the absolute path of a filled
```

Check 4 (`go build ./... && go vet ./...`): build exit 0, vet exit 0, no output. Test leg: see `unit` tail below.

Check 5 (`grep -n "Unreleased" anthill-cli/CHANGELOG.md`), last 2 lines:
```
5:## Unreleased
9:`backlog work <id> --json` adds `root` (absolute installation root) and, per
```


## Commits
From api.md:
84f521d


From tests.md:
See `git log` on task-loop-ANT-39: "ANT-39: tests for work --json root and abs-path".

## Log
- 2026-11-30T09:05:13Z new by worker:89d60455
- 2026-11-30T09:05:25Z triage → cli by worker:89d60455
- 2026-11-30T09:05:25Z approve by worker:89d60455
- 2026-11-30T09:05:29Z claim by task-loop:ANT-39 (session 89d60455…)
- 2026-11-30T09:05:29Z stage plan by task-loop:ANT-39
- 2026-11-30T09:05:45Z stage explore by task-loop:ANT-39
- 2026-11-30T09:06:12Z stage implement by task-loop:ANT-39
- 2026-11-30T09:06:37Z stage write-tests by task-loop:ANT-39
- 2026-11-30T09:07:06Z stage run-tests by task-loop:ANT-39
- 2026-11-30T09:08:48Z stage deliver by task-loop:ANT-39
- 2026-11-30T09:08:48Z deliver by task-loop:ANT-39
- 2026-11-30T09:08:57Z close --done by worker:89d60455: work --json adds root and per-slot abs-path (existing relative path kept); spec + test; go tests pass; merged to anthill-cli main

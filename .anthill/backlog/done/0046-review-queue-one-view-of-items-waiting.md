---
title: 'Review queue: one view of items waiting for a human'
summary: 'CLI and TUI part: a NeedsReview predicate, ''anthill backlog list --review'' with a review reason and review file per row, and a ''Needs review'' block with rows in the TUI Now board'
value: Items waiting for a human (validation, research-review/spec-review gates, escalated, blocked) are spread over two list queries and three TUI areas; blocked items show only as a count and no view names the research.md/spec.md to read, so stopped runs sit unnoticed
workstream: cli
status: done
dispatch: proposed
disposition: interactive
priority: normal
reporter: worker
change-type: new-flag
risk: additive
verify: go build ./... && go vet ./... && go test -count=1 ./...
source: review-visibility investigation 2026-11-30
created-at: "2026-11-30T14:50:39Z"
triaged-at: "2026-11-30T14:54:38Z"
claimed-at: "2026-11-30T15:08:20Z"
claimed-by: task-loop:ANT-46
session: 6ef2616c-0033-4ee6-b824-441fdce3a6f7
delivered-at: "2026-11-30T15:23:07Z"
closed-at: "2026-11-30T15:23:22Z"
---

## Description
## What was looked for

One command or one TUI view that lists every backlog item waiting for a human, with the file the human must read. "Waiting for a human" is any of:

- (a) status `validation` (delivered, awaiting close);
- (b) status `in-progress` with `stage` `research-review` or `spec-review` (a task-loop run stopped at a gate; the human reads `.anthill/backlog/work/<KEY>/research.md` or `spec.md`);
- (c) `stage: escalated` (a run returned a question);
- (d) status `blocked`.

Investigated with `anthill` 0.5.0 (template ref 75f5ca3) in the installation at `E:\Dev\frameworks\anthill`, plus the source in `anthill-cli` and the Claude Code plugin in `anthill-claude`.

## What exists

`anthill backlog list` filters are "OR within a key, AND across keys" (`anthill backlog list --help`; `internal/cli/backlog_list.go:38-54`, help text at `:108`). Values are repeatable and comma-separable (`splitValues`, `:89`). So the queue needs two commands, and their results must be merged by hand:

```
anthill backlog list --status validation,blocked --fields id,status,stage,claimed-by,title
anthill backlog list --stage research-review,spec-review,escalated --fields id,status,stage,claimed-by,title
```

Both ran with exit 0 and printed `no items match` (the installation had no item in those states at the time, so only the flag syntax is confirmed, not a populated result). Combining them in one call, `anthill backlog list --status validation --status blocked --stage escalated`, is an AND: it returns only validation/blocked items that also carry `stage: escalated`. An item that is both `blocked` and `stage: escalated` appears in both lists.

Other commands:

- `anthill backlog list --active` covers in-progress and validation only (`Item.Active`, `internal/backlog/item.go:64`); blocked items are excluded.
- `anthill backlog next` prints the highest-ranked ready item; it does not concern review.
- `anthill session list --active` lists ledger records, with no stage column.
- `anthill backlog show <id>` prints one item's frontmatter and body; it does not print the work directory or name `research.md` / `spec.md`.
- The field vocabulary of `--fields` (id, title, summary, value, workstream, status, stage, dispatch, disposition, priority, reporter, change-type, risk, verify, source, hint, note, created-at, triaged-at, claimed-at, claimed-by, session, delivered-at, closed-at, former-id, path, ready, active) has no field for the review artifact. `path` is the item file. No Go source under `internal/cli`, `internal/tui` or `internal/backlog` mentions `research.md`, `spec.md` or the `work/` directory.

TUI (`anthill tui`, source read, not started):

- Now mode (`internal/tui/nowmode.go`) lists active items only (`:63`). For an in-progress row the STATUS cell shows the stage instead of the status (`:150-153`), so `research-review`, `spec-review` and `escalated` are visible there, mixed in with running items and not marked as waiting.
- Validation items get a block "Awaiting a controller (validation): N" (`:173-180`).
- Blocked items appear only as a count in the footer `ready N · proposed N · blocked N` (`:72`, `:181`); no rows, so a blocked item (including a blocked item with `stage: escalated`) cannot be selected or read there.
- Backlog mode (`internal/tui/backlogmode.go:58-73`) lists every item with a status column and no stage column and no filter.

Claude Code plugin Now pane (`anthill-claude/hooks/features/now-pane.tsx`, `now-pane/model.ts`): ACTIVE rows (in-progress, pill shows `status · stage`, `now-pane.tsx:293`), VALIDATION rows, and `BLOCKED (N)` as a bare count (`now-pane.tsx:339-343`, `model.ts:141-145`). Same gap: blocked items have no rows, review-gate rows are not separated from running rows, and no review file is named. Its data comes from `anthill backlog list --active --json`, `list --json` and `session list --json` (`model.ts:148-160`).

## What is missing

1. A single query for the union (a)-(d). The list filter cannot express OR across `status` and `stage`.
2. Rows for blocked items in the TUI Now board and in the plugin Now pane (only a count exists).
3. A marker separating "stopped at a review gate / escalated" from "running" among in-progress rows.
4. The artifact to review per row: `.anthill/backlog/work/<KEY>/research.md` for `research-review`, `.anthill/backlog/work/<KEY>/spec.md` for `spec-review`, the question (the block reason / `note`, or the escalation record) for `escalated` and `blocked`, the delivery evidence for `validation`.

## Where a review view would hook in

- A predicate next to `Ready()` / `Active()` in `internal/backlog/item.go` (for example `NeedsReview()`: status validation or blocked, or stage in research-review / spec-review / escalated), plus a derived field for the review artifact path.
- A `--review` preset in `internal/cli/backlog_list.go` beside `--ready` / `--active` / `--untriaged` (`listQuery.match`, `:55-63`; flags at `:191-193`), and the derived fields added to `backlog.FieldNames` so `--fields` and `--json` carry them.
- In `internal/tui/nowmode.go`: `Reload` (`:62-78`) collects the review set; `BoardLines` (`:169-183`) renders it as a "Needs review" block listing each item with its reason and file, replacing the bare blocked count with rows.
- The plugin Now pane can then read the same preset through `--json` (`anthill-claude/hooks/features/now-pane/model.ts`, `buildNow`), which is a separate change in that repo.

## Acceptance
All commands run in `anthill-cli/`.
- `go build ./... && go vet ./...` exits 0; `go test -count=1 ./...` exits 0; `gofmt -l .` prints nothing.
- `Item.NeedsReview()` is true exactly when status is `validation` or `blocked`, or `stage` is `research-review`, `spec-review` or `escalated`; a unit test covers each case and a running in-progress item (false).
- `anthill backlog list --review` lists exactly those items in one call; `go run ./cmd/anthill backlog list --help` exits 0 and shows `--review` beside `--ready` / `--active`. An e2e test builds a tree with one item of each kind plus a running and a triaged item and asserts the listed keys.
- Each row carries two derived fields, available to `--fields` and `--json`: `review-reason` (`validation`, `research-review`, `spec-review`, `escalated`, `blocked`; an item that is blocked and escalated reports `escalated`) and `review-file` (root-relative): the resolved `research` slot path for `research-review`, the resolved `spec` slot path for `spec-review` (an attached document's own path when the slot is attached), and the item file for the other reasons. The e2e test asserts both fields per kind, including an attached spec.
- `--review` default columns include the key, `review-reason`, `review-file` and the title.
- TUI Now board: a "Needs review" block lists one row per `NeedsReview()` item with key, reason, review file and title; gate-stopped and escalated items are not listed among the running rows; blocked items have rows. `internal/tui/nowmode_test.go` asserts the block for each kind.
- `docs/BACKLOG_V2_SPEC.md` describes `--review`, the two derived fields and the Now board block; `CHANGELOG.md` has an Unreleased entry.

## Triage

## Evidence
**2026-11-30T15:23:07Z** — task-loop:ANT-46
.anthill/backlog/work/ANT-46/evidence.md: tests pass, acceptance checks 11/11 passed
# Evidence — ANT-46

Path: tested

## Build gate (implementer, api.md)
## Build gate
`go build ./... && go vet ./...` exit 0, no output.

## Compile gate (test-writer, tests.md)
## Compile gate
`go vet ./...` and `gofmt -l .` in anthill-cli/: exit 0, no output.

## Test results (test-runner)
Result: pass

## Runs

### unit (recipe, anthill-cli/)
- Command: `go test -count=1 ./...` (cwd `E:/Dev/frameworks/anthill/anthill-cli`, branch `task-loop-ANT-46`)
- Exit code: 0
- Counts (package level; go test without -v gives no per-test totals):
  - passed: 8 packages (internal/backlog, internal/bootstrap, internal/cli, internal/escalation, internal/mdfile, internal/tui, internal/version, test)
  - failed: 0
  - skipped: 0; no test files: cmd/anthill, internal/session

## Acceptance checks (test-runner, test-report.md)
## Acceptance checks

1. Check: `go build ./... && go vet ./...` exits 0
   - Command: `go build ./... && go vet ./...`
   - Exit code: 0
   - Tail: no output.
2. Check: `go test -count=1 ./...` exits 0 (acceptance verify line)
   - Command: `go test -count=1 ./...` (recorded from the unit recipe run above)
   - Exit code: 0
   - Tail: `ok  github.com/Dwight-D/anthill-cli/test 82.035s`
3. Check: `gofmt -l .` prints nothing
   - Command: `gofmt -l .`
   - Exit code: 0
   - Tail: no output.
4. Check: `Item.NeedsReview()` unit test covers each case and running (false)
   - Command: `go test -count=1 -v -run TestNeedsReviewAndReason ./internal/backlog/`
   - Exit code: 0
   - Tail: `--- PASS: TestNeedsReviewAndReason (0.00s)` / `ok  github.com/Dwight-D/anthill-cli/internal/backlog`
5. Check: `go run ./cmd/anthill backlog list --help` exits 0 and shows `--review` beside `--ready` / `--active`
   - Command: `go run ./cmd/anthill backlog list --help`
   - Exit code: 0
   - Tail: `--active  only in-progress and validation items` / `--ready  only ready items (agent-implementable unattended)` / `--review  only items waiting for a human (validation, blocked, research-review, spec-review, escalated)`
6. Check: e2e `list --review` returns exactly the review items, with reasons and files
   - Command: `go test -count=1 -v -run TestListReviewPreset ./test/`
   - Exit code: 0
   - Tail: `--- PASS: TestListReviewPreset (0.34s)` / `ok  github.com/Dwight-D/anthill-cli/test 2.583s`
7. Check: `review-reason` / `review-file` per kind, including attached spec, available to `--fields` and `--json`
   - Command: `go test -count=1 -v -run 'TestReviewFieldsRegistered|TestFillReviewGateFiles|TestFillReviewUnfilledGateFallsBackToItemFile|TestListReviewFields' ./internal/backlog/ ./test/`
   - Exit code: 0
   - Tail: `--- PASS: TestReviewFieldsRegistered`, `--- PASS: TestFillReviewGateFiles`, `--- PASS: TestFillReviewUnfilledGateFallsBackToItemFile`, `--- PASS: TestListReviewFields`
8. Check: `--review` default columns include key, `review-reason`, `review-file`, title
   - Command: `go test -count=1 -v -run TestListReviewDefaultColumns ./test/`
   - Exit code: 0
   - Tail: `--- PASS: TestListReviewDefaultColumns (0.23s)`
9. Check: TUI Now board "Needs review" block lists rows per kind; gate/escalated not in running rows
   - Command: `go test -count=1 -v -run TestNowModeNeedsReviewBlock ./internal/tui/`
   - Exit code: 0
   - Tail: `--- PASS: TestNowModeNeedsReviewBlock (0.06s)` / `ok  github.com/Dwight-D/anthill-cli/internal/tui`
10. Check: `docs/BACKLOG_V2_SPEC.md` describes `--review`, the two derived fields and the Now board block
    - Command: `grep -n -i 'review' docs/BACKLOG_V2_SPEC.md`
    - Exit code: 0
    - Tail: line 65 `needs-review`, line 66 `review-reason`, line 67 `review-file`.
11. Check: `CHANGELOG.md` has an Unreleased entry
    - Command: `sed -n '1,25p' CHANGELOG.md | grep -n -i 'unreleased\|review'`
    - Exit code: 0
    - Tail: line 5 `## Unreleased`, line 7 `### Added - review queue`, line 9 `backlog list --review` entry, line 10 TUI Now board entry.


## Commits (from api.md and tests.md)
### api.md
f4270a6
1a73e94

### tests.md
Single commit "ANT-46: tests for review queue ..." on task-loop-ANT-46.

## Log
- 2026-11-30T14:50:39Z new by worker:6ef2616c
- 2026-11-30T14:54:38Z triage → cli by worker:6ef2616c
- 2026-11-30T15:08:20Z claim by task-loop:ANT-46 (session 6ef2616c…)
- 2026-11-30T15:08:20Z stage plan by task-loop:ANT-46
- 2026-11-30T15:08:27Z stage spec by task-loop:ANT-46
- 2026-11-30T15:08:33Z stage explore by task-loop:ANT-46
- 2026-11-30T15:09:08Z stage implement by task-loop:ANT-46
- 2026-11-30T15:10:44Z stage write-tests by task-loop:ANT-46
- 2026-11-30T15:14:14Z stage run-tests by task-loop:ANT-46
- 2026-11-30T15:16:28Z stage write-tests by task-loop:ANT-46
- 2026-11-30T15:18:21Z stage run-tests by task-loop:ANT-46
- 2026-11-30T15:20:31Z stage implement by task-loop:ANT-46
- 2026-11-30T15:20:49Z stage run-tests by task-loop:ANT-46
- 2026-11-30T15:23:06Z stage deliver by task-loop:ANT-46
- 2026-11-30T15:23:07Z deliver by task-loop:ANT-46
- 2026-11-30T15:23:22Z close --done by worker:6ef2616c

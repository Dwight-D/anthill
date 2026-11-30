---
title: 'Item plan (CLI): research/spec/test plan fields, plan verb, work --start preflight, schema 5'
summary: 'Item plan, CLI part: research/spec/test frontmatter fields, the plan verb, attach storage on the item, work --json plan keys, work --start preflight, validate rule, schema 5 and v4->v5 migration (spec-item-plan.md sections 2, 3, 6.1)'
value: 'Route decisions and start-of-run mechanics move from a sonnet agent into the item and the CLI: a relaunch costs no plan agent, placement checks are deterministic, the plan survives loss of the work directory'
workstream: cli
status: done
dispatch: proposed
disposition: interactive
priority: normal
reporter: user
change-type: new-command
risk: behavior-change
verify: go build ./... && go vet ./... && go test -count=1 ./...
spec: anthill-claude/docs/specs/spec-item-plan.md
source: design session 2026-11-30; anthill-claude/docs/specs/spec-item-plan.md
created-at: "2026-11-30T13:05:36Z"
triaged-at: "2026-11-30T14:49:53Z"
claimed-at: "2026-11-30T14:50:26Z"
claimed-by: task-loop:ANT-43
session: 6ef2616c-0033-4ee6-b824-441fdce3a6f7
delivered-at: "2026-11-30T15:07:09Z"
closed-at: "2026-11-30T15:07:48Z"
---

## Description
Design session 2026-11-30 (user + main session) reviewed the task-loop plan stage. Finding: the plan call (task-loop.js lead contract, steps 1-6) is one sonnet agent doing four kinds of work: data propagation (init, claim, slot booleans, placement checks), routing (missing recipe / path-bound / placement blocks), classification (verify -> test modes) and judgement (research? spec depth? brief spec). The judgement runs before explore and its outputs are mostly overridden by presets, so the supervisor is the real planner. Decision (user-approved, including the frontmatter schema change): the plan lives on the item as frontmatter fields research / spec / test plus a ## Plan section; a decided field is obeyed, an undecided one is decided once by the lead after explore and written back. Full spec: anthill-claude/docs/specs/spec-item-plan.md (requirement ids F-IP-*; waves in section 6.4).

This item is the CLI part: spec sections 2, 3 and 6.1 (waves 1 and 2). Adds item fields research, spec, test; the `anthill backlog plan` verb (fill-only, --force, --clear, --plan-file, --acceptance-file); attach/detach of spec and research stored in the item field; `work --json` plan + acceptance keys; `work --start` preflight (claim as task-loop:<KEY>, read-only git placement verification, bindings recipes and Path-bound lines); validate rule plan-value; schema 5 and the v4 -> v5 migration (spec.attach / research.attach pointer files move into the field). Where: anthill-cli/internal/backlog/{item,enums,work,validate,migrate,schema}.go, internal/cli/backlog_work.go, docs/BACKLOG_V2_SPEC.md, test/. Acceptance candidates: the tests listed in spec 6.1; go build, go vet, go test pass; CHANGELOG entry.

## Acceptance
All commands run in `anthill-cli/`.
- `go build ./... && go vet ./...` exits 0.
- `go test -count=1 ./...` exits 0.
- `gofmt -l .` prints nothing.
- The e2e tests of spec-item-plan.md section 6.1 exist and pass: `go test -count=1 ./test/ -run 'Plan|Attach|Work|Migrate|Validate'` exits 0, covering: plan verb fill-only / --force / --clear / atomicity / Log line / `set` refusal / --plan-file append / --acceptance-file only-when-empty (F-IP-C10..C18); attach and detach of spec and research stored in the item field, pointer files for instructions, requirements, context (F-IP-C20..C23); `work --json` carries `plan` and `acceptance` (F-IP-C30); `work --start` claim, takeover, relaunch no-op claim, each placement mode against temp git repos including a linked worktree, bindings recipes and Path-bound parsing (F-IP-C31..C34); `plan-value` validation (F-IP-C42); v4 -> v5 migration moving spec.attach / research.attach into the field and stamping schema 5 (F-IP-C43, 6.1).
- `go run ./cmd/anthill backlog plan --help` exits 0 and lists --research, --spec, --test, --plan-file, --acceptance-file, --clear, --force.
- `go run ./cmd/anthill backlog work --help` exits 0 and lists --start, --placement, --branch, --checkout, --worktree.
- `grep -n "research\|plan-value\|work <id> --start\|v4 → v5\|v4 -> v5" docs/BACKLOG_V2_SPEC.md` shows the three field rows in §1.1, `## Plan` in §1.2, the `plan` verb and `work --start` in §6.5, the `plan-value` rule in §6.6 and the migration in §9.
- `CHANGELOG.md` has an Unreleased entry naming schema 5, the `plan` verb, `work --start` and the consumer step `anthill backlog migrate`.

## Triage

## Evidence
**2026-11-30T15:07:09Z** — task-loop:ANT-43
.anthill/backlog/work/ANT-43/evidence.md: tests pass, acceptance checks 8/8 passed
# Evidence — ANT-43

Path: tested

## Build gate (implementer, api.md)
`go build ./... && go vet ./...` exit 0 (no output)

## Compile gate (test-writer, tests.md)
`go vet ./...` and `gofmt -l .` in anthill-cli: exit 0, gofmt printed nothing.

## Test results (test-runner: your own Result line and Runs section)
Result: pass

## Runs

### unit (anthill-cli, recipe `unit`)
- Command: `go test -count=1 ./...` in `anthill-cli/` on branch `task-loop-ANT-43`
- Exit code: 0
- Counts (package level; per-test counts need `-v`, not captured): passed 9 packages, failed 0, skipped 0 (`cmd/anthill`, `internal/session` have no test files)

## Acceptance checks (test-runner, test-report.md)

| # | Check | Command | Exit | Passed |
|---|---|---|---|---|
| 1 | `go build ./... && go vet ./...` exits 0 | `go build ./... && go vet ./...` | 0 | yes |
| 2 | `go test -count=1 ./...` exits 0 | recorded from the unit run above | 0 | yes |
| 3 | `gofmt -l .` prints nothing | `gofmt -l .` | 0 | yes (no output) |
| 4 | e2e plan/attach/work/migrate/validate tests exit 0 | `go test -count=1 ./test/ -run 'Plan\|Attach\|Work\|Migrate\|Validate' -v` | 0 | yes |
| 5 | `backlog plan --help` exits 0 and lists --research --spec --test --plan-file --acceptance-file --clear --force | `go run ./cmd/anthill backlog plan --help` | 0 | yes |
| 6 | `backlog work --help` exits 0 and lists --start --placement --branch --checkout --worktree | `go run ./cmd/anthill backlog work --help` | 0 | yes |
| 7 | spec grep shows §1.1 rows, §1.2 `## Plan`, §6.5 plan and work --start, §6.6 plan-value, §9 migration | `grep -n "research\|plan-value\|work <id> --start\|v4 → v5\|v4 -> v5" docs/BACKLOG_V2_SPEC.md` | 0 | yes |
| 8 | CHANGELOG Unreleased entry names schema 5, plan verb, work --start, `anthill backlog migrate` | `grep -n "Unreleased" CHANGELOG.md; grep -n "schema 5\|plan\|work --start\|anthill backlog migrate" CHANGELOG.md` | 0 | yes |

## Commits (from api.md and tests.md)

From api.md:
5f31e57
cdc2056

From tests.md:
See git log on task-loop-ANT-43: "ANT-43: tests for plan fields, ..." (path-scoped).

## Log
- 2026-11-30T13:05:36Z new by worker:6ef2616c
- 2026-11-30T13:05:36Z reporter: worker → user
- 2026-11-30T14:49:53Z triage → cli by worker:6ef2616c
- 2026-11-30T14:50:19Z attach spec anthill-claude/docs/specs/spec-item-plan.md by worker:6ef2616c
- 2026-11-30T14:50:26Z claim by task-loop:ANT-43 (session 6ef2616c…)
- 2026-11-30T14:50:26Z stage plan by task-loop:ANT-43
- 2026-11-30T14:50:34Z stage explore by task-loop:ANT-43
- 2026-11-30T14:50:57Z stage implement by task-loop:ANT-43
- 2026-11-30T14:57:11Z stage write-tests by task-loop:ANT-43
- 2026-11-30T15:01:31Z stage run-tests by task-loop:ANT-43
- 2026-11-30T15:04:21Z stage write-tests by task-loop:ANT-43
- 2026-11-30T15:04:39Z stage run-tests by task-loop:ANT-43
- 2026-11-30T15:07:08Z stage deliver by task-loop:ANT-43
- 2026-11-30T15:07:09Z deliver by task-loop:ANT-43
- 2026-11-30T15:07:48Z close --done by worker:6ef2616c
- 2026-11-30T15:38:51Z migrate schema 4 → 5 by anthill

---
title: work --start --json carries the item's acceptance lines (acceptanceLines)
summary: work --start --json adds acceptanceLines (one string per top-level Acceptance list item)
value: The task loop needs the Acceptance line list to require one check entry per line (ANT-40); the start state is its only source of item state
workstream: cli
status: done
dispatch: approved
disposition: interactive
priority: normal
reporter: worker
change-type: contract-edit
risk: behavior-change
verify: go build ./... && go test ./...
research: none
spec: brief
test: [unit]
created-at: "2026-12-03T13:27:41Z"
triaged-at: "2026-12-03T13:27:49Z"
claimed-at: "2026-12-03T13:27:50Z"
claimed-by: task-loop:ANT-53
session: 2c3fdec9-08dd-4a44-8dcf-3db37e98d994
delivered-at: "2026-12-03T13:35:27Z"
closed-at: "2026-12-03T13:37:14Z"
---

## Description
Split from ANT-40 (per-line acceptance status in the task loop). The task-loop script reads item state only from 'anthill backlog work <KEY> --start --json'; today that carries 'acceptance: bool' (anthill-cli/internal/backlog/work.go:150), so the script cannot count Acceptance lines and cannot detect a line with no check entry (ANT-35: 8 lines, 3 checks). Needed: the state JSON (with and without --start) adds 'acceptanceLines': an array of strings, one per top-level list item of the item's ## Acceptance section (lines starting '- ', '* ' or 'N. ' at column 0; indented continuation lines fold into their item, joined by a space), in order, leading marker stripped, text otherwise verbatim (tags such as '[controller]' kept). Prose outside list items (a preamble line) is not a line. A section with content but no list items yields one entry: the whole section text. Empty section: []. 'acceptance' keeps its meaning. Output-shape addition only; no item frontmatter change. Design: .anthill/supervisor/scratchpad/2026-12-02-ant40-ant52-proposal.md (ANT-40 design point 5).

## Acceptance
All commands run in `anthill-cli/`.
- `go build ./...` exits 0 and `go test ./...` exits 0.
- `anthill backlog work <KEY> --json` and `--start --json` include `acceptanceLines`: one string per top-level list item of `## Acceptance` (`- `, `* `, `N. ` at column 0), marker stripped, indented continuation lines joined into their item with a space, order kept, tags like `[controller]` kept.
- A preamble line outside list items is not an entry; a section with text but no list items yields one entry holding the whole text; an empty section yields `[]`.
- Tests under `test/` cover each rule above, including a CRLF item file.
- `CHANGELOG.md` has an Unreleased entry; the JSON field is documented where the start-state shape is documented.

## Triage
Split from ANT-40; user approved 2026-12-03. Plugin part (ANT-40) consumes it.

## Plan
**2026-12-03T13:27:50Z** — supervisor
Approach: parse ## Acceptance into list items next to the existing Acceptance bool in internal/backlog/work.go; add the field to the JSON state.
Look at: internal/backlog/work.go (~150), internal/backlog/item.go section parsing, test/backlog_work_test.go.
Validation: unit (go test).
Open questions: none

## Evidence
**2026-12-03T13:35:27Z** — task-loop:ANT-53
.anthill/backlog/work/ANT-53/evidence.md: tests pass, acceptance checks 6/6 passed
# Evidence — ANT-53

Path: tested

## Build gate (implementer, api.md)

## Compile gate (test-writer, tests.md)
`go vet ./...` and `gofmt -l .`: exit 0, no output.

## Tests (test-writer, tests.md)
## Cases
1. TestAcceptanceLinesRules/dash bullets, star bullets, numbered -> spec rule: item start markers `- `, `* `, `N. `, marker stripped, order kept.
2. .../tag kept verbatim -> `[controller]` tag kept in text.
3. .../continuation joined -> indented continuation folded with one space.
4. .../blank lines neither end nor add -> blank-line rule.
5. .../preamble dropped -> preamble rule.
6. .../trailing whitespace trimmed -> trimmed text.
7. .../no list items gives whole text -> single whole-text entry.
8. .../empty section -> `[]`.
9. TestAcceptanceLinesEmptyIsArrayNotNull -> JSON prints `[]`, not null.
10. TestAcceptanceLinesCRLF -> CRLF item file normalised.
11. TestAcceptanceLinesStartVariant -> `work --start --json` carries acceptanceLines; `acceptance` stays true.

## Files
- anthill-cli/test/backlog_acceptance_lines_test.go (new)

## Recipe
- unit: `anthill-cli/` `go test -count=1 ./...` (new tests: `-run 'TestAcceptanceLines'`)


## Test results (test-runner: your own Result line and Runs section)

Result: pass

## Runs
- unit: `go test -count=1 ./...` (cwd `E:\Dev\frameworks\anthill\anthill-cli`), exit code 0. Packages: passed 8 (internal/backlog, internal/bootstrap, internal/cli, internal/escalation, internal/mdfile, internal/tui, internal/version, test), failed 0, skipped 0 (2 packages with no test files: cmd/anthill, internal/session). Includes `TestAcceptanceLines*` in `test/`.
- build: `go build ./...`, exit code 0, no output.


## Acceptance checks (test-runner, test-report.md)
- check: `go build ./...` exits 0 and `go test ./...` exits 0
  command: `go build ./... && go test -count=1 ./...` (recipe run "unit" above, recorded)
  exitCode: 0
  tail:
    ok  	github.com/Dwight-D/anthill-cli/internal/backlog	1.489s
    ok  	github.com/Dwight-D/anthill-cli/test	102.715s
- check: `anthill backlog work <KEY> --json` carries `acceptanceLines` (one string per top-level Acceptance item, marker stripped, order kept, `[controller]` kept)
  command: `go run ./cmd/anthill --root 'E:\Dev\frameworks\anthill' backlog work ANT-53 --json`
  exitCode: 0
  tail: `"acceptanceLines": [` followed by the 7 ANT-53 Acceptance entries, first entry "`go build ./...` exits 0 and `go test ./...` exits 0.", last entry "`CHANGELOG.md` has an Unreleased entry; the JSON field is documented where the start-state shape is documented."
- check: `--start --json` carries `acceptanceLines` (`acceptance` stays true)
  command: covered by `TestAcceptanceLinesStartVariant` in the unit run above (recorded, not re-run: a state-changing `--start` on a claimed item is not run for evidence)
  exitCode: 0
  tail: `ok  	github.com/Dwight-D/anthill-cli/test	102.715s`
- check: parser rules and tests under `test/` cover each rule, including CRLF item file
  command: covered by the unit run above (recorded)
  exitCode: 0
  tail: `ok  	github.com/Dwight-D/anthill-cli/test	102.715s`
- check: `CHANGELOG.md` has an Unreleased entry
  command: `grep -n -m3 -i 'unreleased' CHANGELOG.md`
  exitCode: 0
  tail: `5:## Unreleased` / `7:- work --json and work --start --json report acceptanceLines: ...`
- check: the JSON field is documented where the start-state shape is documented
  command: `grep -rn 'acceptanceLines' --include=*.md .`
  exitCode: 0
  tail: `./docs/BACKLOG_V2_SPEC.md:522:holds non-whitespace text, and "acceptanceLines": [...]: one string per`

## Commits (from api.md and tests.md)

api.md:
6895684

tests.md:
26f1db9 (branch task-loop-ANT-53)

## Log
- 2026-12-03T13:27:41Z new by worker:2c3fdec9
- 2026-12-03T13:27:49Z triage → cli by worker:2c3fdec9
- 2026-12-03T13:27:49Z approve by worker:2c3fdec9
- 2026-12-03T13:27:50Z plan research=none spec=brief test=unit note acceptance by supervisor
- 2026-12-03T13:27:50Z claim by task-loop:ANT-53 (session 2c3fdec9…)
- 2026-12-03T13:27:59Z stage explore by task-loop:ANT-53
- 2026-12-03T13:28:27Z stage spec by task-loop:ANT-53
- 2026-12-03T13:28:38Z stage implement by task-loop:ANT-53
- 2026-12-03T13:29:35Z stage write-tests by task-loop:ANT-53
- 2026-12-03T13:30:08Z stage run-tests by task-loop:ANT-53
- 2026-12-03T13:32:36Z stage escalated by task-loop:ANT-53
- 2026-12-03T13:32:43Z acceptance-set by worker:2c3fdec9: Acceptance section replaced
- 2026-12-03T13:32:43Z work --clear test-report by worker:2c3fdec9
- 2026-12-03T13:32:55Z stage run-tests by task-loop:ANT-53
- 2026-12-03T13:35:27Z stage deliver by task-loop:ANT-53
- 2026-12-03T13:35:27Z deliver by task-loop:ANT-53
- 2026-12-03T13:37:14Z close --done by worker:2c3fdec9: work --json / --start --json carry acceptanceLines (list items, continuation fold, CRLF, empty []); go build/test exit 0 on merged main 2791363

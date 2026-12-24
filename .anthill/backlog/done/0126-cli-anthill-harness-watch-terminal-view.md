---
title: 'CLI: anthill harness watch — terminal view of the harness run inspector'
value: The user watches a harness run's stack, metrics and timeline from the terminal
status: done
dispatch: proposed
priority: high
reporter: supervisor
research: none
spec: full
test: [unit]
hint: cli
created-at: "2026-12-24T11:43:53Z"
claimed-at: "2026-12-24T11:44:00Z"
claimed-by: task-loop:ANT-126
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
delivered-at: "2026-12-24T12:07:06Z"
closed-at: "2026-12-24T12:07:06Z"
---

## Description
The user wants a terminal version of the harness run inspector beside the web one (2026-12-24). The harness serves the data (`harness serve`, ANT-124); the terminal view is a command of the `anthill` CLI and a client of that server's JSON over HTTP. Contract: `.anthill/backlog/work/ANT-124/api.md` (endpoints `/api/list_runs`, `/api/view`, `/api/frame_detail`, `/api/activity`, `/api/stream`). Design: `anthill-harness/INSPECTOR_SPEC.md` section F: the terminal view shows the same things in the same order as the web view. A server to develop against may be running at http://127.0.0.1:4711 (started from the ANT-124 worktree); the web view's code is `anthill-harness/web/inspector/` on branch `task-loop-ANT-124`.

Build in `anthill-cli/` with bubbletea and lipgloss, in the manner of the CLI's existing interactive views:
- `anthill harness watch [run] [--url http://127.0.0.1:4711]`: full-screen view. Run strip on top; the stack as the main area (one block per level of the active path, top first, indented one step; bet, want, bar, row as coloured chips by standing with the current bet marked, a metrics line; the frame at work marked with what it is doing; a trial's rivals side by side when the width allows, stacked otherwise); the time strip under it drawn with block characters (one lane per level, marks for trial, surprise, alert, restatement) and a cumulative cost sparkline; "came back", "needs a person" and alerts in a side column when the terminal is wide, below when narrow. It updates live (the event stream, or polling every 2 s when the stream fails).
- Keys: up/down select a level or a returned frame, enter opens its detail (state versions with changes, each descent as expected beside came back), esc closes, r switches run (a picker, newest first), q quits, ? shows the keys.
- `anthill harness summary [run] [--url …]`: prints the server's plain-text summary; works without a terminal.
- When the server is not reachable, both say so in one line and how to start it (`npm run harness -- serve --runs <root>` in `anthill-harness/`).
- `anthill-fw/CLI_SPEC.md` and the CLI's own docs gain the two commands.
Rendering functions are pure (model in, string out) so they are testable at fixed widths (80 and 140 columns) against recorded JSON from `api.md`.

## Acceptance
- `anthill harness summary` prints the server's text summary for the default and a named run, and exits non-zero with a one-line message and the start hint when the server is unreachable.
- The watch view's render at 140 columns, from recorded `/api/view` JSON of a run with a trial, contains the run strip, each level of the active path in order with its row, the rivals side by side, the time strip and the three side sections; at 80 columns the same content is present with the side sections below and nothing wider than 80 columns.
- Selecting a frame and opening it renders its state versions and its descents as expected beside came back.
- A new event on the stream (or a poll) updates the view; a failed stream falls back to polling.
- `go build . ./anthill-cli/...` and the CLI's tests pass.
- [controller] `anthill harness watch` run against the live server in a real terminal shows the bh-solo1 run correctly, checked by looking.

## Triage

## Plan

## Evidence
**2026-12-24T12:07:06Z** — task-loop:ANT-126
.anthill/backlog/work/ANT-126/evidence.md: tests pass, acceptance 5 passed, 1 pending (controller: 1)
# Evidence — ANT-126

Path: tested

## Build gate (implementer, api.md)

Command: `go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"`
Exit code: 0

```
(no output)
```
## Compile gate (test-writer, tests.md)
Command: `go vet ./anthill-cli/internal/inspector/ ./anthill-cli/internal/tui/ ./anthill-cli/internal/cli/ ./anthill-cli/test/ && go test -count=1 -run XXX_NONE ./anthill-cli/internal/inspector/ ./anthill-cli/internal/tui/ ./anthill-cli/internal/cli/ ./anthill-cli/test/` (compiles, runs no test)
Exit code: 0
```
ok  	github.com/Dwight-D/anthill/anthill-cli/internal/inspector	[no tests to run]
ok  	github.com/Dwight-D/anthill/anthill-cli/internal/tui	[no tests to run]
ok  	github.com/Dwight-D/anthill/anthill-cli/internal/cli	[no tests to run]
ok  	github.com/Dwight-D/anthill/anthill-cli/test	[no tests to run]
```
## Tests (test-writer, tests.md)

### Cases
Fixtures in `anthill-cli/internal/inspector/testdata/` were recorded unedited from the inspector server at http://127.0.0.1:4711 (bh-solo1 at 09:30Z, bh-solo1, live bh-solo2, frames F-0001 and F-0002, list_runs, text summary).

1. TestViewDecodes -> spec W1; acceptance 2 (view decodes: 3 levels, 3 rivals, lanes, marks, returns).
2. TestRunParamOmittedAndNamed -> spec W1 (run param omitted or named); acceptance 1.
3. TestFrameDetailAndListRuns -> spec W1 (history=true, frame/run params).
4. TestAPIErrorEnvelope, TestAPIErrorNonJSON, TestBadResponseBody -> spec W1 errors; acceptance 1 (unknown run).
5. TestUnreachable, TestNewValidatesURL -> acceptance 1 (one-line message and start hint).
6. TestSummaryTextAndJSON -> acceptance 1 (text verbatim, json).
7. TestStreamParses, TestStreamNon200, TestStreamUnreachable, TestStreamCancelClosesChannel -> acceptance 4 (stream events).
8. TestWatchRender140 -> acceptance 2 (140 columns: strip, levels in order with rows, rivals side by side, time strip, side sections beside the stack).
9. TestWatchRender80 -> acceptance 2 (80 columns: same content, side sections after the time strip, nothing wider, rivals stacked).
10. TestWatchRenderNoLineWider -> acceptance 2 (60, 80, 100, 140, 200 columns, views and details).
11. TestWatchRenderLive, TestWatchRenderEdgeCases, TestWatchFormatHelpers -> spec W2 level block and edge cases.
12. TestWatchTimeStrip, TestWatchTimeStripEdges -> spec W2 time strip (fills, mark precedence, sparkline, last row, edges).
13. TestWatchDetailVersionsAndDescents, TestWatchDetailLeafExpectedBesideCameBack, TestWatchDetailEdges -> acceptance 3.
14. TestWatchStreamEventRefreshes, TestWatchStreamEndFetchesOnceAndStops -> acceptance 4 (event updates the view).
15. TestWatchStreamFailFallsBackToPolling, TestWatchPollReschedules, TestWatchServerLostKeepsPolling -> acceptance 4 (fallback to polling, every 2 s, server lost).
16. TestWatchStaleGenDropped -> spec W3 gen rule.
17. TestWatchSelectOpenClose, TestWatchSelectReturn -> acceptance 3 (select and open a frame).
18. TestWatchRunPickerSwitches, TestWatchHelpAndQuit, TestWatchTooSmallAndEmpty -> spec W3 keys, small terminal, empty path.
19. TestHarnessSummaryDefaultAndNamed, TestHarnessSummaryJSON, TestHarnessSummaryUnreachable, TestHarnessSummaryUnknownRun, TestHarnessBadURL -> acceptance 1.
20. TestHarnessWatchUnreachable, TestHarnessWatchUnknownRun, TestHarnessWatchNeedsTerminal -> spec W4 watch start order; acceptance 1.

Assumptions beyond the spec text: the picker does not wrap at its ends; the root-level `watchLoc` is set to UTC in the tui tests; heading text `Time · cost`, `d<N> `, `$   ` gutters as in spec W2.

### Files
- anthill-cli/internal/inspector/client_test.go (new)
- anthill-cli/internal/inspector/stream_test.go (new)
- anthill-cli/internal/inspector/testdata/ (new: view-bh-solo1-at.json, view-bh-solo1.json, view-live.json, frame-F-0001.json, frame-F-0002.json, runs.json, summary-bh-solo1.txt)
- anthill-cli/internal/tui/watch_render_test.go (new)
- anthill-cli/internal/tui/watch_test.go (new)
- anthill-cli/test/harnesscmd_test.go (new)

### Recipe
Mode unit, bindings recipe `unit`, Go (root): `go test -count=1 . ./anthill-cli/...` (whole suite). New tests: TestView*, TestRunParam*, TestAPIError*, TestUnreachable, TestSummary*, TestStream*, TestWatch*, TestHarness*.

## Test results (test-runner)

Result: pass

### Runs

- recipe unit (bindings `unit`, Go root): `go test -count=1 -v . ./anthill-cli/...` (the recipe with `-v` for per-test counts; a plain run of the same recipe before it also exited 0), exit 0, passed 648, failed 0, skipped 0.
- build check (acceptance line 5): `go build . ./anthill-cli/...`, exit 0, no output.

## Acceptance checks (test-runner, test-report.md)

1. passed — `anthill harness summary` prints the server's text summary for the default and a named run, and exits non-zero with a one-line message and the start hint when the server is unreachable. Command: recipe run above. Exit code: 0. Cases: 2, 4, 5, 6, 19, 20. Tail: the covering tests pass (see Output).
2. passed — The watch view's render at 140 columns, from recorded `/api/view` JSON of a run with a trial, contains the run strip, each level of the active path in order with its row, the rivals side by side, the time strip and the three side sections; at 80 columns the same content is present with the side sections below and nothing wider than 80 columns. Command: recipe run above. Exit code: 0. Cases: 1, 8, 9, 10. Tail: the covering tests pass (see Output).
3. passed — Selecting a frame and opening it renders its state versions and its descents as expected beside came back. Command: recipe run above. Exit code: 0. Cases: 13, 17. Tail: the covering tests pass (see Output).
4. passed — A new event on the stream (or a poll) updates the view; a failed stream falls back to polling. Command: recipe run above. Exit code: 0. Cases: 7, 14, 15. Tail: the covering tests pass (see Output).
5. passed — `go build . ./anthill-cli/...` and the CLI's tests pass. Command: `go build . ./anthill-cli/...` (exit 0) and the recipe run above (exit 0, the CLI packages all `ok`). Exit code: 0. Cases: none named. Tail: build no output; the suite's package lines are all `ok`.
6. pending — [controller] `anthill harness watch` run against the live server in a real terminal shows the bh-solo1 run correctly, checked by looking. Owner: controller. Reason: a manual check in a real terminal against the live server; not run by the test runner.

## Commits

From api.md:

d0ed2ab
c06961c
4cc828f

From tests.md:
See below (task-loop-ANT-126), message prefixed `ANT-126:`.

## Log
- 2026-12-24T11:43:53Z new by worker:46e4689d
- 2026-12-24T11:43:54Z reporter: worker → supervisor
- 2026-12-24T11:44:00Z plan research=none spec=full test=unit acceptance by worker:46e4689d
- 2026-12-24T11:44:00Z attach context .anthill/backlog/work/ANT-124/api.md by worker:46e4689d
- 2026-12-24T11:44:00Z claim (from new) by task-loop:ANT-126 (session 46e4689d…)
- 2026-12-24T11:44:11Z stage spec by task-loop:ANT-126
- 2026-12-24T11:50:13Z stage implement by task-loop:ANT-126
- 2026-12-24T11:54:25Z stage write-tests by task-loop:ANT-126
- 2026-12-24T11:58:51Z stage run-tests by task-loop:ANT-126
- 2026-12-24T12:00:13Z stage implement by task-loop:ANT-126
- 2026-12-24T12:01:12Z stage run-tests by task-loop:ANT-126
- 2026-12-24T12:02:25Z stage implement by task-loop:ANT-126
- 2026-12-24T12:02:57Z stage run-tests by task-loop:ANT-126
- 2026-12-24T12:03:52Z stage escalated by task-loop:ANT-126
- 2026-12-24T12:05:32Z work --clear test-report by worker:46e4689d
- 2026-12-24T12:05:44Z stage run-tests by task-loop:ANT-126
- 2026-12-24T12:07:06Z stage deliver by task-loop:ANT-126
- 2026-12-24T12:07:06Z deliver by task-loop:ANT-126
- 2026-12-24T12:07:06Z close --done by worker:46e4689d: 648 Go tests pass; controller ran harness watch in a 150-column pseudo-terminal against bh-solo1 and read the frame: strip, stack with rivals, time strip, side column

---
title: 'CLI: anthill harness watch — terminal view of the harness run inspector'
value: The user watches a harness run's stack, metrics and timeline from the terminal
status: new
dispatch: proposed
priority: high
reporter: supervisor
research: none
spec: full
test: [unit]
hint: cli
created-at: "2026-12-24T11:43:53Z"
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

## Log
- 2026-12-24T11:43:53Z new by worker:46e4689d
- 2026-12-24T11:43:54Z reporter: worker → supervisor
- 2026-12-24T11:44:00Z plan research=none spec=full test=unit acceptance by worker:46e4689d
- 2026-12-24T11:44:00Z attach context .anthill/backlog/work/ANT-124/api.md by worker:46e4689d

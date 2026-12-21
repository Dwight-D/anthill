---
title: 'Harness: lead frames get the goal text inline, not a file path'
value: A lead spends an inquiry just to read its own goal; the goal is the one thing a lead must hold directly
status: done
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: brief
test: [unit]
source: ANT-104 planning probe 2026-12-21
hint: bugs
created-at: "2026-12-21T18:06:52Z"
claimed-at: "2026-12-21T18:35:38Z"
claimed-by: task-loop:ANT-105
session: 0fac7fbb-89ec-4546-99ce-720fd3dfc345
delivered-at: "2026-12-21T18:36:37Z"
closed-at: "2026-12-21T18:36:37Z"
---

## Description
Seen in the ANT-104 planning probe (run 20261221-172435-goal-md, Spark GUI goal given as a plan file): the harness passes a file goal as "Drive the plan in <run>/input.md". A lead frame has no read tool (LEAD_SPEC.md §2), so the background lead's first action was an `inquire` (glance, small) asking a worker to quote the plan file back verbatim (report <run>/inquiries/F-0002.md). Wanted: for lead frames the goal text itself (input.md content, capped) is part of the head, so a lead never inquires to learn its own goal.

## Acceptance
- A lead frame's head contains the goal text itself (the content of the run's input file, capped) when the goal was given as a file or plan path; it is not told only to "drive the plan in <path>".
- A goal longer than the cap is truncated in the head with a visible marker and the path to the full text.
- Non-lead frames and inline goal text behave as before.
- `npm run typecheck` and `npm test` pass in `anthill-harness/`.

## Triage

## Plan

## Evidence
**2026-12-21T18:36:37Z** — task-loop:ANT-105
.anthill/backlog/work/ANT-105/evidence.md: tests pass, acceptance 4 passed
# Evidence — ANT-105

Path: tested

## Build gate (implementer, api.md)

`cd anthill-harness && npm run typecheck` exit 0 (tsc --noEmit, no output)

## Compile gate (test-writer, tests.md)

`cd anthill-harness && npm run typecheck` — exit 0 (tsc --noEmit, no output)

## Tests (test-writer, tests.md)

## Cases
1. render: lead + goalText puts full text under `# Goal`, goal line kept -> acceptance 1, spec Tests (render).
2. render: text over GOAL_TEXT_CAP_CHARS truncated with `[goal truncated: N chars; full text at <runDir>/input.md]`; exactly-cap text not truncated -> acceptance 2.
3. render: goalText ignored for non-lead, absent, or empty; output equals plain head -> acceptance 3.
4. lead-engine: lead root started from a plan file has the file content in its head -> acceptance 1.
5. lead-engine: lead root from a text goal has no goal-text block -> acceptance 3.

## Files
- anthill-harness/test/render.test.ts
- anthill-harness/test/lead-engine.test.ts

## Recipe
unit: `npm test` in `anthill-harness/` (Node 24 PATH prefix), runs in full.

## Test results (test-runner)

Result: pass

## Runs

- unit: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (in `anthill-harness/`, Node v24.24.0), exit 0, passed 817, failed 0, skipped 2 (819 total, todo 0)

## Acceptance checks (test-runner, test-report.md)

1. passed — A lead frame's head contains the goal text itself (the content of the run's input file, capped) when the goal was given as a file or plan path; it is not told only to "drive the plan in <path>". Command: `npm test` recipe run (above), exit 0, cases 1, 4. Tail: `✔ goal text: a lead root started from a plan file carries the file content in its head (48.379833ms)`; `✔ renderRootHead: lead + goalText puts the full text under # Goal, keeping the goal line (0.165083ms)`.
2. passed — A goal longer than the cap is truncated in the head with a visible marker and the path to the full text. Command: `npm test` recipe run (above), exit 0, case 2. Tail: `✔ renderRootHead: a goalText over the cap is truncated with a marker naming the length and the full path (0.122ms)`.
3. passed — Non-lead frames and inline goal text behave as before. Command: `npm test` recipe run (above), exit 0, cases 3, 5. Tail: `✔ renderRootHead: goalText is ignored for a non-lead root and when absent or empty (0.042208ms)`; `✔ goal text: a lead root started from a text goal does not get a goal text block (60.673375ms)`.
4. passed — `npm run typecheck` and `npm test` pass in `anthill-harness/`. Command: `cd anthill-harness && npm run typecheck` (exit 0) and `npm test` (recipe run above, exit 0). Tail (typecheck): `> anthill-harness@0.0.0 typecheck` / `> tsc --noEmit`. Tail (npm test): `ℹ pass 817` / `ℹ fail 0` / `ℹ skipped 2`.

## Commits

From api.md:
48dc035

From tests.md:
12d6912

## Log
- 2026-12-21T18:06:52Z new by worker:01dcc8f6
- 2026-12-21T18:32:23Z plan research=none spec=brief test=unit acceptance by worker:0fac7fbb
- 2026-12-21T18:32:23Z claim (from new) by task-loop:ANT-105 (session 0fac7fbb…)
- 2026-12-21T18:32:37Z stage explore by task-loop:ANT-105
- 2026-12-21T18:33:11Z stage spec by task-loop:ANT-105
- 2026-12-21T18:33:24Z stage implement by task-loop:ANT-105
- 2026-12-21T18:33:44Z stage write-tests by task-loop:ANT-105
- 2026-12-21T18:34:18Z stage run-tests by task-loop:ANT-105
- 2026-12-21T18:35:23Z block by worker:0fac7fbb: run-tests environment: test-runner ran npm test under Node 21.7.1 (11 file load errors, node:path matchesGlob); the harness needs Node 24
- 2026-12-21T18:35:38Z work --clear test-report by worker:0fac7fbb
- 2026-12-21T18:35:38Z claim (from blocked) by task-loop:ANT-105 (session 0fac7fbb…)
- 2026-12-21T18:36:37Z stage deliver by task-loop:ANT-105
- 2026-12-21T18:36:37Z deliver by task-loop:ANT-105
- 2026-12-21T18:36:37Z close --done by worker:0fac7fbb: Lead root head carries the goal text of a file goal (capped); 817 tests pass on Node 24

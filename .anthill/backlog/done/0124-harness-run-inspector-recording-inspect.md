---
title: 'Harness: run inspector — recording, inspect module, serve (HTTP, live stream, web view, MCP)'
value: The user watches a run's stack, metrics and timeline in a browser, and a remote session queries it over MCP, without reading logs
status: done
dispatch: proposed
priority: high
reporter: worker
research: none
spec: full
test: [unit]
hint: framework
created-at: "2026-12-24T11:02:40Z"
claimed-at: "2026-12-24T11:02:50Z"
claimed-by: task-loop:ANT-124
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
delivered-at: "2026-12-24T11:36:29Z"
closed-at: "2026-12-24T11:43:53Z"
---

## Description
Build the run inspector's harness side as specified in `anthill-harness/INSPECTOR_SPEC.md`: sections B-D (model and queries), E (the five recommendations, adopted) and F (the user's chosen design and the architecture). In `anthill-harness/`:

1. Recording (E.1, E.2): `tool_call` events carry a `summary` of the input cut to about 200 characters; each assistant text is logged as an event cut to about 300 characters; every `state` call writes `frames/<id>/states/vN.json` (with what it was restated after). Runs made before this are still readable: the inspector falls back to `line.md` and marks what is missing.
2. `src/core/inspect/`: the read-only model and the section D queries over a runs root (a directory of runs as under `~/code/harness-runs/<name>/logs/<run>/`, and such a root's parent). It never writes into a run directory.
3. `harness inspect <run> [--runs <root>]`: the plain-text summary on stdout.
4. `harness serve --runs <root> [--port N]` (default port 4711, bound to 127.0.0.1): the queries as JSON over HTTP under `/api/`, a live event stream per run (server-sent events, following `events.jsonl` by byte offset), the web view as static files with no build step and no framework dependency, and the queries as MCP tools at `/mcp`. `harness mcp --runs <root>` serves the same tools over stdio. Adding `@modelcontextprotocol/sdk` as a dependency is allowed. `read_file` over MCP and HTTP returns text or images under the run directory only (E.4).
5. The web view as section F describes: run strip, the stack as the main area with per-level metrics and the trial's rivals side by side, the time strip with marks and cumulative cost, the side column, detail in place. It updates live. A run picker lists the runs under the root, newest first. It must be usable at phone width.
6. `api.md` in the item's work directory states the HTTP JSON contract exactly (paths, arguments, result shapes), because the terminal view in the `anthill` CLI is built against it in a separate item.
7. `HARNESS_SPEC.md` and `anthill-harness/CLAUDE.md`'s Running section are NOT edited by the run (CLAUDE.md is user-edited); `HARNESS_SPEC.md` gains a short section on the inspector; `README.md` gains how to start it.

A live harness run uses this checkout's source, so this is built in a git worktree. Real runs to develop against, read only: `~/code/harness-runs/bh-solo1/logs/` (finished, with a trial) and `~/code/harness-runs/bh-polish2/logs/` (finished, resumed three times, made before the new recording).

## Acceptance
- `harness inspect` on the finished run `bh-solo1` prints a summary naming the goal, the status, the cost, the trial with its three rivals, and each answered descent with its ground.
- With the new recording, a test run's `tool_call` events carry a `summary`, assistant texts are logged cut to length, and each `state` call leaves a `states/vN.json`; a run without these is still inspected, with the missing parts marked.
- Each section D query returns its documented shape for a run with a trial and for a run without one, and for a run that is still live (active path and current activity present).
- `harness serve` answers every `/api/` path in `api.md` with the documented shape, streams new events of a live run, serves the web view at `/`, and refuses a file path outside the run directory.
- The MCP tools list and answer over stdio and at `/mcp`, including the plain-text summary tool.
- The inspector writes nothing under a run directory.
- The harness test suite passes.
- [controller] The web view opened against `bh-solo1` shows the run strip, the stack with the trial's rivals side by side, the time strip with marks and cost, the side column, and a frame's detail; checked by looking at it at desktop and phone width.
- [controller] The MCP summary tool returns a usable summary of a live run.

## Triage

## Plan

## Evidence
**2026-12-24T11:36:29Z** — task-loop:ANT-124
.anthill/backlog/work/ANT-124/evidence.md: tests pass, acceptance 7 passed, 2 pending (controller: 2)
# Evidence — ANT-124

Path: tested

## Build gate (implementer, api.md)

Command: `cd <CHECKOUT>/anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck`
Exit code: 0

```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Compile gate (test-writer, tests.md)

Command: `cd <CHECKOUT>/anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck`
Exit code: 0

```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Tests (test-writer, tests.md)
## Cases

Recording (acceptance 2; spec Wave R)
1. tool-summary: `cut` collapses whitespace, cuts to n with an ellipsis -> spec Wave R.
2. tool-summary: shell, read/write/edit (no written content), grep, glob, harness tools (state, descend, answer, other JSON), non-object input -> "", 200-char cut -> spec Wave R rules.
3. frame-runner: `tool_call` has `id` and `summary`, `tool_result` has `id` -> acceptance 2.
4. frame-runner: a write call logs the path, never the content -> spec Wave R.
5. frame-runner: `assistant_text` cut at 300 with `chars` -> acceptance 2.
6. descent-engine: each `state` call leaves `states/vN.json` with `restatedAfter` (one child) -> acceptance 2.
7. descent-engine: a trial of 3 gives three ids in `restatedAfter` -> acceptance 2.
8. inspect: a new-recording run has call ids, summaries, assistant texts, `states/v1..v3.json` -> acceptance 2.

Queries (acceptance 3, 1, 6; api.md)
9. list_runs: both root layouts, key/name/id/status/live/goal/spend, newest first, name rule for `logs/` parents.
10. Run refs: key, name (latest), bare id, unknown -> unknown_run, path only when allowed, default = newest live else newest.
11. run_summary for trial, plain, live and dead (no live process) runs; trial with three rivals, nextStanding, chosen.
12. `inspect` CLI text: goal, status, cost, trial F-0001/T1 with rivals, each answered descent with ground and surprise, open assumption -> acceptance 1; unknown run exits 2; older run prints "(not recorded in this run)" -> acceptance 2.
13. frame_tree: full, depth, under, unknown_frame, plain run.
14. active_path: root, stack, at; want from the descent for a frame without state; activity on the frame at work (in-flight call, seconds) -> acceptance 3 (live).
15. frame_detail: rival detail, history with restatedAfter and diffs, children, plain, live, unknown_frame.
16. timeline: kinds, order, next, limit, after, since, kinds/frame/tools filters.
17. activity: recent tools with summary, said, context, harness moves, last; live in-flight and stall.
18. cost: depth-first rows, share, under; escalations: empty shape.
19. read_file: text, dir, image, truncated, refusals (.., absolute, symlink: outside_run; binary; not_found).
20. view: trial (strip lanes, marks, cost line, returns, needsPerson guessed), plain, live (active alert), at.
21. Older run: recording false, missing[], versions from line.md then frame.json, activity without summaries, order pairing -> acceptance 2.
22. Read-only: no write API in `src/core/inspect/*.ts`; run directories unchanged after all queries -> acceptance 6.

Server, stream, MCP (acceptance 4, 5)
23. Every `/api/` path gives its shape, headers (JSON, no-store, text/plain for format=text), the default run.
24. Errors: 400, 404 (unknown_run, unknown_frame, not_found), 415 binary; outside_run 403 for `read_file` and `raw`; forbidden_host.
25. Static `/`, `/app.js`, `/style.css`; everything else 404, including traversal attempts.
26. Stream: finished run replay with ids as byte offsets, `end` and close; Last-Event-ID resume; live run delivers an appended line, not a partial one; `readEventsFrom` semantics.
27. MCP at `/mcp` and over stdio: tool list, plain-text `run_summary`, JSON tools, image block, isError; GET/DELETE 405; foreign Origin 403.
28. Run directories unchanged after the server, stream and MCP requests -> acceptance 6.

CLI (cli.test.ts)
29. USAGE lists the three commands; `--runs`/`--port` flags; `serve` without `--runs`, bad `--port`, unknown run for `inspect` exit 2.

Acceptance "harness test suite passes": the runner runs the whole suite. The [controller] visual and live-MCP lines are not unit-testable.

## Files

All under `anthill-harness/test/`:
- `tool-summary.test.ts` (new)
- `inspect-fixture.ts` (new helper)
- `inspect.test.ts` (new)
- `inspect-server.test.ts` (new)
- `frame-runner.test.ts` (extended)
- `descent-engine.test.ts` (extended)
- `cli.test.ts` (extended)

## Recipe

Mode `unit`: bindings recipe `anthill-harness/`: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (runs in full, no arguments).


## Test results (test-runner, test-report.md)

Result: pass

## Runs

- recipe unit (anthill-harness/): `cd <CHECKOUT>/anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm test`, exit code 0, passed 1012, failed 0, skipped 2 (tests 1014)

## Acceptance checks (test-runner, test-report.md)

1. passed — `harness inspect` on the finished run `bh-solo1` prints a summary naming the goal, the status, the cost, the trial with its three rivals, and each answered descent with its ground. Command: the unit recipe run above; exit code 0; cases: 12; tail:
```
ℹ tests 1014
ℹ pass 1012
ℹ fail 0
ℹ skipped 2
```
2. passed — With the new recording, a test run's `tool_call` events carry a `summary`, assistant texts are logged cut to length, and each `state` call leaves a `states/vN.json`; a run without these is still inspected, with the missing parts marked. Command: the unit recipe run above; exit code 0; cases: 1, 2, 3, 4, 5, 6, 7, 8, 12, 21; tail: as line 1.
3. passed — Each section D query returns its documented shape for a run with a trial and for a run without one, and for a run that is still live (active path and current activity present). Command: the unit recipe run above; exit code 0; cases: 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20; tail: as line 1.
4. passed — `harness serve` answers every `/api/` path in `api.md` with the documented shape, streams new events of a live run, serves the web view at `/`, and refuses a file path outside the run directory. Command: the unit recipe run above; exit code 0; cases: 23, 24, 25, 26; tail: as line 1.
5. passed — The MCP tools list and answer over stdio and at `/mcp`, including the plain-text summary tool. Command: the unit recipe run above; exit code 0; cases: 27; tail: as line 1.
6. passed — The inspector writes nothing under a run directory. Command: the unit recipe run above; exit code 0; cases: 22, 28; tail: as line 1.
7. passed — The harness test suite passes. Command: the unit recipe run above; exit code 0; tail: as line 1.
8. pending — [controller] The web view opened against `bh-solo1` shows the run strip, the stack with the trial's rivals side by side, the time strip with marks and cost, the side column, and a frame's detail; checked by looking at it at desktop and phone width. Owner: controller. Reason: controller visual check; not run by the test-runner.
9. pending — [controller] The MCP summary tool returns a usable summary of a live run. Owner: controller. Reason: controller check against a live run; not run by the test-runner.

## Commits

e853c75
1138eba
f991002
6561393
49fe5f2


eb358ba ANT-124: tests for the inspector recording, queries, server, MCP and commands

## Log
- 2026-12-24T11:02:40Z new by worker:46e4689d
- 2026-12-24T11:02:50Z plan research=none spec=full test=unit acceptance by worker:46e4689d
- 2026-12-24T11:02:50Z attach context anthill-harness/INSPECTOR_SPEC.md by worker:46e4689d
- 2026-12-24T11:02:50Z claim (from new) by task-loop:ANT-124 (session 46e4689d…)
- 2026-12-24T11:03:03Z stage spec by task-loop:ANT-124
- 2026-12-24T11:10:48Z stage implement by task-loop:ANT-124
- 2026-12-24T11:25:27Z stage write-tests by task-loop:ANT-124
- 2026-12-24T11:32:13Z stage run-tests by task-loop:ANT-124
- 2026-12-24T11:33:20Z stage implement by task-loop:ANT-124
- 2026-12-24T11:35:22Z stage run-tests by task-loop:ANT-124
- 2026-12-24T11:36:29Z stage deliver by task-loop:ANT-124
- 2026-12-24T11:36:29Z deliver by task-loop:ANT-124
- 2026-12-24T11:43:53Z close --done by worker:46e4689d: Controller checks done: web view seen at 1400 and 520 px against bh-solo1 (strip, stack with rivals, time strip, side column, detail); MCP run_summary answered for live bh-solo2. Merge held until bh-solo2 ends

---
title: 'Harness: run inspector — recording, inspect module, serve (HTTP, live stream, web view, MCP)'
value: The user watches a run's stack, metrics and timeline in a browser, and a remote session queries it over MCP, without reading logs
status: new
dispatch: proposed
priority: high
reporter: worker
research: none
spec: full
test: [unit]
hint: framework
created-at: "2026-12-24T11:02:40Z"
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

## Log
- 2026-12-24T11:02:40Z new by worker:46e4689d
- 2026-12-24T11:02:50Z plan research=none spec=full test=unit acceptance by worker:46e4689d
- 2026-12-24T11:02:50Z attach context anthill-harness/INSPECTOR_SPEC.md by worker:46e4689d

---
title: 'CLI: anthill harness serve starts the run inspector server'
value: One command to serve harness run data (web, API, MCP) on this machine, without remembering the npm line and the Node path
status: done
dispatch: proposed
priority: normal
reporter: user
research: none
spec: brief
test: [unit]
hint: cli
created-at: "2026-12-25T22:27:18Z"
claimed-at: "2026-12-25T22:27:18Z"
claimed-by: task-loop:ANT-131
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
delivered-at: "2026-12-25T22:31:22Z"
closed-at: "2026-12-25T22:33:05Z"
---

## Description
The user asked (2026-12-25) for a convenient way to serve the harness run data. Today the inspector server is started by hand from anthill-harness/:

    PATH="$HOME/.local/node/current/bin:$PATH" npm run harness -- serve --runs ~/code/harness-runs --port 4711

and `anthill harness summary|watch` (anthill-cli) are clients of it; `anthill harness --help` tells the user to start the server with that npm line. There is no `anthill harness serve`.

Wanted: `anthill harness serve [--runs <dir>] [--port <n>]` in the Go CLI, a thin wrapper that starts the harness's own server (`tsx src/cli.ts serve ...` in the harness directory) in the foreground and passes its output through, same machine only (the server already binds localhost; no new flag to bind wider).

It has to find two things without the user's help:
- the harness directory: `anthill-harness/` under the anthill root the CLI already resolves (--root / search upward), or a flag/env override (e.g. --harness-dir, ANTHILL_HARNESS_DIR) since the user runs it from other projects such as ~/gamedev/battlehounds; look at how summary/watch find the server URL and pick a consistent convention.
- a Node >= 24: the machine's default node is older; Node 24 is at ~/.local/node/current/bin. Check the node on PATH, fall back to that location, and fail with a clear message naming what was looked for.

Defaults: --port 4711 (what summary/watch default to; verify), --runs ~/code/harness-runs if that is what the clients assume, otherwise required. If the port already answers as an inspector, say so and exit 0 without starting a second one. Update the `anthill harness` help text that currently prints the npm line, anthill-fw/CLI_SPEC.md if harness commands are listed there, and CHANGELOG.md under Unreleased.

Where: anthill-cli (the harness command group, next to summary and watch); the server is anthill-harness/src/core/inspect/server.ts, entry src/cli.ts `serve`.

## Acceptance
- `anthill harness serve --help` documents --runs, --port and how the harness directory and Node are found.
- With no usable Node 24 or no harness directory, the command exits non-zero with a message naming what it looked for (unit test).
- The command line it would run (node/tsx, cwd, arguments) is built by a function covered by unit tests for the default and the overridden cases.
- Go build, vet and tests pass for `. ./anthill-cli/...`.
- [controller] On this machine, `anthill harness serve` on a free port serves /api/list_runs.

## Triage

## Plan

## Evidence
**2026-12-25T22:31:22Z** — task-loop:ANT-131
.anthill/backlog/work/ANT-131/evidence.md: tests pass, acceptance 4 passed, 1 pending (controller: 1)
# Evidence — ANT-131

Path: tested

## Build gate

go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"
exit 0 (no output)
## Compile gate

`go vet . ./anthill-cli/...` and `gofmt -l assets.go anthill-cli`: exit 0, no output.
## Tests (test-writer, tests.md)

## Cases
1. TestBuildServeCommandDefault: PATH node v24, harness dir beside root, port 4711, default runs -> spec default case / acceptance 3.
2. TestBuildServeCommandRootDirCandidate: <root>/anthill-harness candidate -> spec harness-dir order.
3. TestBuildServeCommandOverrides: old PATH node, fallback node 24, --harness-dir beats env, --runs, --port -> acceptance 3 (overridden case).
4. TestBuildServeCommandEnvDir: ANTHILL_HARNESS_DIR used -> spec.
5. TestBuildServeCommandNoNode / NoNodeAnywhere: error names PATH node, version, fallback path -> acceptance 2.
6. TestBuildServeCommandNoHarnessDir / HarnessDirFlagHasNoFallback / NoRoot: error names candidates; flag has no fallback -> acceptance 2.
7. TestBuildServeCommandRunsRequired: no --runs and no default dir -> usage error (api.md).
8. TestHarnessServeHelp: help documents --runs, --port, --harness-dir, ANTHILL_HARNESS_DIR, Node -> acceptance 1.
9. TestHarnessServeNoHarnessDir, TestHarnessServeNoNode (binary): non-zero exit, message names what was looked for -> acceptance 2.
10. TestHarnessServeAlreadyRunning: inspector answers on port -> exit 0 -> api.md.
11. Updated two existing assertions (test/harnesscmd_test.go wantUnreachable, internal/inspector/client_test.go StartHint) to the new hint "anthill harness serve" -> api.md StartHint.

## Files
- anthill-cli/internal/cli/harness_serve_test.go (new)
- anthill-cli/test/harness_serve_test.go (new)
- anthill-cli/test/harnesscmd_test.go, anthill-cli/internal/inspector/client_test.go (hint text only)

## Recipe
unit: `go test -count=1 . ./anthill-cli/...` (tests: TestBuildServeCommand*, TestHarnessServe*, plus the two updated hint tests).

## Test results (test-runner)

Result: pass

## Runs

- unit: `go test -count=1 . ./anthill-cli/...` (run with -v in worktree task-loop-ANT-131) — exit 0, passed 662, failed 0, skipped 0. All packages ok.

## Acceptance checks (test-runner, test-report.md)

1. `anthill harness serve --help` documents --runs, --port and how the harness directory and Node are found. — passed
   command: `go run ./anthill-cli/cmd/anthill harness serve --help`; exit 0; tail:
```
      --port int             port to listen on (default 4711)
      --runs string          harness runs root (default ~/code/harness-runs)

Global Flags:
      --json          emit machine-readable JSON on stdout
      --no-color      disable ANSI styling
  -q, --quiet         suppress non-essential human output
      --root string   directory containing .anthill/ (default: search upward from CWD)
```
2. With no usable Node 24 or no harness directory, the command exits non-zero with a message naming what it looked for (unit test). — passed
   command: `go test -count=1 . ./anthill-cli/...`; exit 0; cases: 5, 6, 9
   tail:
```
    --- PASS: TestBuildServeCommandNoNode (0.00s)
    --- PASS: TestBuildServeCommandNoNodeAnywhere (0.00s)
    --- PASS: TestBuildServeCommandNoHarnessDir (0.00s)
    --- PASS: TestBuildServeCommandHarnessDirFlagHasNoFallback (0.00s)
    --- PASS: TestBuildServeCommandNoRoot (0.00s)
    --- PASS: TestHarnessServeNoHarnessDir (0.01s)
    --- PASS: TestHarnessServeNoNode (0.01s)
```
3. The command line it would run (node/tsx, cwd, arguments) is built by a function covered by unit tests for the default and the overridden cases. — passed
   command: `go test -count=1 . ./anthill-cli/...`; exit 0; cases: 1, 2, 3, 4
   tail:
```
    --- PASS: TestBuildServeCommandDefault (0.00s)
    --- PASS: TestBuildServeCommandRootDirCandidate (0.00s)
    --- PASS: TestBuildServeCommandOverrides (0.00s)
    --- PASS: TestBuildServeCommandEnvDir (0.00s)
```
4. Go build, vet and tests pass for `. ./anthill-cli/...`. — passed
   command: `go build . ./anthill-cli/... && go vet . ./anthill-cli/...`; exit 0 (build and vet); tests: the unit recipe above, exit 0; tail of build/vet: no output
5. [controller] On this machine, `anthill harness serve` on a free port serves /api/list_runs. — pending
   owner: controller; reason: [controller] line; not run by test-runner

## Commits

0097855

(see git log, ANT-131: tests)

## Log
- 2026-12-25T22:27:18Z new by worker:46e4689d
- 2026-12-25T22:27:18Z plan research=none spec=brief test=unit acceptance by worker:46e4689d
- 2026-12-25T22:27:18Z claim (from new) by task-loop:ANT-131 (session 46e4689d…)
- 2026-12-25T22:27:28Z stage explore by task-loop:ANT-131
- 2026-12-25T22:27:57Z stage spec by task-loop:ANT-131
- 2026-12-25T22:28:09Z stage implement by task-loop:ANT-131
- 2026-12-25T22:28:57Z stage write-tests by task-loop:ANT-131
- 2026-12-25T22:30:00Z stage run-tests by task-loop:ANT-131
- 2026-12-25T22:31:22Z stage deliver by task-loop:ANT-131
- 2026-12-25T22:31:22Z deliver by task-loop:ANT-131
- 2026-12-25T22:33:05Z close --done by worker:46e4689d: anthill harness serve merged; controller check: serves /api/list_runs from the repo and from elsewhere with ANTHILL_HARNESS_DIR

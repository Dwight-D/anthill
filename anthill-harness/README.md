# anthill-harness

Context-stack agent harness. Build contract: `HARNESS_SPEC.md`.

## Setup

Node 24 or later; Claude subscription login (no API key).

    npm install
    npm run typecheck
    npm test

## Usage

    npm run harness -- run <goal-text | plan-file> [--workdir <dir>] [--config <file>] [--cap <tokens>] [--frame-tier small|medium|large] [--log-dir <dir>]
    npm run harness -- status [<run-id>] [--workdir <dir>] [--log-dir <dir>] [--json] [--events <n>]
    npm run harness -- metrics [<run-id>] [--workdir <dir>] [--log-dir <dir>] [--json]
    npm run harness -- resume [<run-id>] [--workdir <dir>] [--log-dir <dir>] [--answer <text>]
    npm run harness -- answer <run-id> <text> [--workdir <dir>] [--log-dir <dir>]
    npm run harness -- watch [<run-id>] [--workdir <dir>] [--log-dir <dir>]

`run` needs a git repository as workdir. Run state lives in `<workdir>/.harness/runs/<run-id>/`, or in `<dir>/<run-id>/` with `--log-dir <dir>` (config key `logDir`). `metrics` prints the frame tree with tokens, tool calls and USD; every finished run writes `metrics.json` and appends a line to `runs.jsonl` in the runs directory. An in-process watchdog (config key `watchdog`) rewrites `<run>/watch.json` on every check and logs `watchdog` events; `watch` follows a run (suits a Claude Code Monitor) and exits with the run's exit code; with `watchdog.hardStop` a budget breach interrupts the run (exit 4, resumable). The config key `notify` (`outbox` file path and/or `command` argv, `timeoutSeconds`) tells a supervisor about each escalation, run end and watchdog alert or stop: one JSON line appended to the outbox and the same JSON on the command's stdin; `answer <run-id> <text>` resumes an escalated run. The config key `judge` (`checkTimeoutSeconds`, `outputTailChars`, `diffStatMaxLines`, `maxChecks`, `autoAccept`) governs step evidence: when a step pops, the harness runs the criterion check commands and writes the diff stat and check results to `<run>/evidence/<frame>/`; with `autoAccept` a step whose checks all pass is accepted without a judge call.
Exit codes: 0 done, 1 failed, 2 usage/config error, 3 escalated, 4 interrupted, 5 provider
integrity error. Configuration: `HARNESS_SPEC.md` §12.

## Demo

    npm run demo                    # default cap 300 000
    npm run demo -- --cap 120000    # lower cap, exercises soft/hard handling
    npm run demo -- --log-dir <dir> # run directories under <dir>

`demo/run-demo.ts` copies `demo/fixture/` (the `ledger` CLI) to a temp directory, commits it,
runs the harness on `demo/PLAN.md` with the real Claude provider, checks the nine acceptance
checks of `HARNESS_SPEC.md` §13 and prints the frame table. It makes model calls.

## Claude adapter

`src/providers/claude/` implements the provider seam on the Claude Agent SDK, using the
subscription login (no API key). `ClaudeProvider` takes `ClaudeProviderOptions`
(`tiers`, `cliPath`, `serverName`, `runDir`, `debug`); `bindRunDir(get)` supplies the run
directory handed to tool handlers. `interrupt()` and `close()` abort the run, including a
running fresh `handoff`. See `HARNESS_SPEC.md` §4.2 and §9.

Live tests: `HARNESS_LIVE=1 npm run test:live` (script `scripts/test-live.ts`).

# anthill-harness

Context-stack agent harness. Build contract: `HARNESS_SPEC.md`.

The ideas the harness gives its agents are in `CONCEPTS.md`; read that first.

## Setup

Node 24 or later; Claude subscription login (no API key).

    npm install
    npm run typecheck
    npm test

## Usage

    npm run harness -- run <goal-text | plan-file> | --goal-file <file> [--workdir <dir>] [--config <file>] [--cap <tokens>] [--frame-tier small|medium|large] [--log-dir <dir>]
    npm run harness -- status [<run-id>] [--workdir <dir>] [--log-dir <dir>] [--json] [--events <n>]
    npm run harness -- metrics [<run-id>] [--workdir <dir>] [--log-dir <dir>] [--json]
    npm run harness -- resume [<run-id>] [--workdir <dir>] [--log-dir <dir>] [--answer <text>]
    npm run harness -- answer <run-id> <text> [--workdir <dir>] [--log-dir <dir>]
    npm run harness -- watch [<run-id>] [--workdir <dir>] [--log-dir <dir>]

`--goal-file <file>` reads a free-text goal from a file and treats it exactly like the same text given as the goal argument; giving both is a usage error (exit 2). On Windows, a multi-line goal passed through `npx` loses everything after the first line and all later flags, so put multi-line goals in a file and use `--goal-file`. `run` refuses (exit 2) a workdir that is the harness's own package directory; pass `--workdir <repo>`. `scripts/wsl.sh` passes `--goal-file` through (a relative path resolves against the caller's directory).

`run` needs a git repository as workdir. Run state lives in `<workdir>/.harness/runs/<run-id>/`, or in `<dir>/<run-id>/` with `--log-dir <dir>` (config key `logDir`). `metrics` prints the frame tree with tokens, tool calls and USD; every finished run writes `metrics.json` and appends a line to `runs.jsonl` in the runs directory. An in-process watchdog (config key `watchdog`) rewrites `<run>/watch.json` on every check and logs `watchdog` events; `watch` follows a run (suits a Claude Code Monitor) and exits with the run's exit code; with `watchdog.hardStop` a budget breach interrupts the run (exit 4, resumable). The config key `notify` (`outbox` file path and/or `command` argv, `timeoutSeconds`) tells a supervisor about each escalation, run end and watchdog alert or stop: one JSON line appended to the outbox and the same JSON on the command's stdin; `answer <run-id> <text>` resumes an escalated run. The config key `judge` (`checkTimeoutSeconds`, `outputTailChars`, `diffStatMaxLines`, `maxChecks`, `autoAccept`) governs step evidence: when a step pops, the harness runs the criterion check commands and writes the diff stat and check results to `<run>/evidence/<frame>/`; with `autoAccept` a step whose checks all pass is accepted without a judge call.
Exit codes: 0 done, 1 failed, 2 usage/config error, 3 escalated, 4 interrupted, 5 provider
integrity error. Configuration: `HARNESS_SPEC.md` §12.

## Inspector

Read-only views of a run (live or finished) over a runs root: a directory of runs, or a parent of
`<name>/logs/<run id>` directories such as `~/code/harness-runs`. They never write into a run
directory.

    npm run harness -- inspect bh-solo1 --runs ~/code/harness-runs   # plain-text summary
    npm run harness -- serve --runs ~/code/harness-runs              # http://127.0.0.1:4711/ (--port to change)
    npm run harness -- mcp --runs ~/code/harness-runs                # MCP over stdio

`serve` shows the web view at `/`, the JSON API under `/api/` (contract: ANT-124 `api.md`), a live
event stream at `/api/stream`, and MCP over HTTP at `http://127.0.0.1:4711/mcp`. It listens on
127.0.0.1 only. To use the tools from Claude Code over stdio:

    {"command": "npx", "args": ["tsx", "<path>/src/cli.ts", "mcp", "--runs", "<root>"]}

Runs made before the inspector recording (tool-call summaries, what frames said, state versions as
files) are still shown; the missing parts are marked "(not recorded in this run)".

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

## Running in WSL

`scripts/wsl.sh` runs the harness inside WSL on the subscription login, against a WSL workdir, with run logs on the E: drive. It keeps its own copy of the harness at `~/code/anthill-harness-wsl` (override: `HARNESS_WSL_COPY`), because `node_modules` built on Windows carry win32 binaries. Everything runs through the interactive zsh PATH (`zsh -i -c`; node and claude are on that PATH only), and `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `CLAUDE_CODE_OAUTH_TOKEN` are unset first.

Setup (once, in WSL; Node and the `claude` login must exist there):

    git clone <repo> ~/code/<repo>          # the workdir the harness works on (a git repository)
    scripts/wsl.sh sync                     # rsync from /mnt/e/Dev/frameworks/anthill/anthill-harness, excluding node_modules and .git; `npm ci` when package-lock.json changed

From Windows, `scripts\wsl.ps1 <args>` launches the same script (`wsl -- bash <wslpath of wsl.sh> <args>`).

Commands: `sync`, `doctor`, or any harness command, passed through to `src/cli.ts` (`run`, `status`, `metrics`, `watch`, `answer`, `resume`). Every pass-through call syncs first, so edits made in the Windows checkout are picked up.

    scripts/wsl.sh doctor
    scripts/wsl.sh run "<goal>" --workdir ~/code/<repo>
    scripts/wsl.sh status --workdir ~/code/<repo>

Logs: `run` and `resume` add `--log-dir /mnt/e/Dev/harness-runs` unless you pass `--log-dir`; override the default with `HARNESS_WSL_LOG_DIR`. Pass the same `--log-dir` to `status`, `metrics`, `watch` and `answer` (or set the same directory in the config) to find those runs.

`doctor` prints the node and claude versions in WSL, whether the WSL copy matches the Windows checkout (rsync dry run) and its `node_modules` matches `package-lock.json`, and the SDK auth source. The auth probe (`scripts/wsl-auth-probe.ts`) starts an SDK query on a stream prompt that never yields a message and reads `accountInfo()`, so no model request is sent. The subscription login reports no `apiKeySource` there, which the probe prints as `none`; any other value fails `doctor` (exit 1). If the probe cannot get the init response, `doctor` falls back to `claude auth status` output and fails, so the auth method is read from that output instead.

Benchmark: `npm run bench -- <plan> <fixture-dir>` compares plain Claude Code with the harness on one plan (occasional, spends quota); see `BENCHMARKS.md`.

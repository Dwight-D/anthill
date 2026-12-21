---
title: 'Harness: multi-line goal text via npx on Windows loses the goal and all flags'
value: A run silently started in the wrong workdir (the harness repo) with a truncated goal; only the agent's escalation caught it.
status: new
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-21T11:07:43Z"
---

## Description
What happened: ladder rung 4 (2026-12-21) was launched from Git Bash as
`npx tsx src/cli.ts run "$(cat GOAL.md)" --workdir E:/Dev/harness-runs/rung4/repo --log-dir E:/Dev/harness-runs/rung4/logs --config E:/Dev/harness-runs/rung4/config.json`
with a multi-line goal text. On Windows `npx` runs through `npx.cmd`, and cmd.exe cuts the command line at the first newline: the harness received only the goal's first line and none of the flags. It ran in the current directory (the anthill-harness checkout itself), wrote its run under `anthill-harness/.harness/runs/`, and the root escalated ("There is no tasks.json here, and this directory is the anthill-harness repo itself"). Escalation file kept at E:/Dev/harness-runs/rung4/stray/.

Expected: either the full goal and flags arrive, or the launch fails loudly.

Ideas: `run --goal-file <path>` (free-text goal from a file, without the plan-file charter treatment), and/or a warning or refusal when `run` would use the harness's own checkout as the workdir without an explicit --workdir. Document in the README that multi-line goals go in a file on Windows.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T11:07:43Z new by worker:01dcc8f6
- 2026-12-21T11:07:44Z reporter: worker → supervisor

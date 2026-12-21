---
title: 'anthill harness: launch the harness from the Go CLI'
value: One entry point as the mission specified; no npm invocation from the package directory
status: new
dispatch: proposed
priority: normal
reporter: worker
source: supervisor session 2026-12-21
hint: cli
created-at: "2026-12-21T14:57:51Z"
---

## Description
The original mission (2026-12-20) named `anthill harness` as the launch command. The harness is built in TypeScript on the Claude Agent SDK in anthill-harness/ and is launched today only with `npm run harness -- <cmd>` from that directory (or anthill-harness/scripts/wsl.sh in WSL). The Go CLI has no `harness` command. Wanted: `anthill harness <run|status|metrics|resume|answer|watch|...> [args]` in anthill-cli that locates the harness package (installed with the plugin or a configured path), checks Node and the subscription login (no ANTHROPIC_API_KEY), and forwards args and exit codes (0 done, 1 failed, 2 usage, 3 escalated, 4 interrupted, 5 provider integrity) unchanged; goal files are passed by path (Windows npx loses multi-line arguments, ANT-96).

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T14:57:51Z new by worker:01dcc8f6

---
title: 'Harness: run inside WSL'
value: The harness can work on targets that live in WSL (Spark at ~/code/spark) with a Linux toolchain and shell
status: new
dispatch: proposed
priority: normal
reporter: worker
hint: cli
created-at: "2026-12-21T00:15:25Z"
---

## Description
Needed by anthill-harness/scenarios/spark-gui.md. The harness is developed on Windows (E:/Dev/frameworks/anthill/anthill-harness). In WSL, node and the claude CLI are on the interactive zsh PATH only (run as zsh -i -c '...'); node_modules built on Windows carry win32 native binaries (esbuild via tsx), so WSL needs its own install. Wanted: a documented, scripted way to run the harness in WSL against a WSL workdir with logs on /mnt/e/..., using the subscription login of the WSL claude install; verify the SDK finds the auth there (apiKeySource=none).

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T00:15:25Z new by worker:01dcc8f6

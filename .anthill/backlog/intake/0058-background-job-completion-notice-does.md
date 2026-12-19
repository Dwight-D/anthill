---
title: Background-job completion notice does not wake an idle subagent
value: Workers that launch a long job with run_in_background and end their turn sit idle indefinitely; repeated 1h+ stalls in a supervised mission, each noticed by the user, not the supervisor
status: new
dispatch: proposed
priority: normal
reporter: worker
created-at: "2026-12-13T16:07:13Z"
---

## Description
Observed 2026-12-13 in battlehounds (supervisor mission, wendholm visual pass). anthill-claude:coder subagents grass-w0b and grass-w7 started Unity generate/capture jobs via Bash run_in_background, ended their turn to wait for the completion notice, and were never re-invoked when the job finished (captures written 15:50-15:54, worker idle until messaged at 17:03). The same happened earlier to grass-w0b. The supervisor gets no signal from an idle worker, so nothing surfaces the stall. Top-level sessions do receive these notices reliably; subagents apparently do not. Repro: spawn a background coder subagent, have it run 'sleep 120' with run_in_background and end its turn; it is not resumed.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-13T16:07:13Z new by worker:73418600

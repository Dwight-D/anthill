---
title: Context-stack agent harness on the Claude Agent SDK (MVP)
summary: TypeScript harness on the Agent SDK with a hierarchical, rewindable context stack, a persistent task store and model-mixed subagents
value: An agent that keeps only steering context and prunes finished work, so long missions stay under a fixed context budget on the subscription login
status: new
dispatch: proposed
priority: normal
reporter: worker
source: user mission 2026-12-20
hint: cli
created-at: "2026-12-20T22:36:25Z"
---

## Description
The user's mission (2026-12-20): build an agent harness around the Claude Agent SDK, in TypeScript, as its own program (later wrapped by an `anthill harness` CLI command; no coupling to the Go CLI at first). It must run on the user's Claude subscription login, never an API key.

Design intent from the user:
- A hierarchical context stack: the goal, distilled background and priorities sit at the top (start of the session); deeper, narrower tasks sit below as steps toward it.
- On a goal: record it, gather background, distil it onto the top of the stack. Pick a next step (e.g. research the codebase to plan deliveries), create tasks in a persistent store, distil the plan (task 1 > task 2 > task 3, re-assess), rewind the context to just after the goal, place the next step's brief under it, execute, record/deliver, update plan status, rewind again, next step.
- Context holds only steering detail: goals, priorities, plan state, references. Task details and artefacts live in queryable files/stores with deterministic status.
- The top agent acts as a supervisor: big-picture approach, progress tracking, steering cheaper subagents (different models) with small contexts, recycling them and folding pertinent results back onto its stack.
- Bare-bones coding tools: read/write files, shell, scripts. Subagents launchable on different models.

First goal (acceptance): given a plan for a moderately complex feature, the harness drives it to done while controlling its own context, staying below a configurable context threshold (300k tokens to start).

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-20T22:36:25Z new by worker:01dcc8f6

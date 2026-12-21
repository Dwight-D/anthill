---
title: Context-stack agent harness on the Claude Agent SDK (MVP)
summary: TypeScript harness on the Agent SDK with a hierarchical, rewindable context stack, a persistent task store and model-mixed subagents
value: An agent that keeps only steering context and prunes finished work, so long missions stay under a fixed context budget on the subscription login
status: done
dispatch: proposed
priority: normal
reporter: worker
source: user mission 2026-12-20
hint: cli
created-at: "2026-12-20T22:36:25Z"
claimed-at: "2026-12-21T07:27:03Z"
claimed-by: supervisor
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T07:27:03Z"
closed-at: "2026-12-21T07:27:03Z"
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
**2026-12-21T07:27:03Z** — supervisor
First-goal acceptance: `npm run demo -- --cap 300000` in anthill-harness/ drove the ledger fixture's 5-section PLAN.md to done. Demo PASS, 9 of 9 §13 checks (log E:\Dev\harness-runs\demo4-2026-12-21.log, run 20261221-071921-plan-budgets-and-monthly-reports).
Subscription login, no API key. node --test in the fixture 9 -> 40 pass. One commit per task, each judged and accepted by the root.

Frame table
id | kind | tier | task | outcome | max context
F-0001 | background | large (opus) | - | done | 16 433
F-0002 | root | large (opus) | - | done | 29 636
F-0003 | step | medium (sonnet) | T-0001 | done | 23 080
F-0004 | step | medium (sonnet) | T-0002 | done | 23 453
F-0005 | step | medium (sonnet) | T-0003 | done | 26 172
F-0006 | step | medium (sonnet) | T-0004 | done | 30 950
F-0007 | step | medium (sonnet) | T-0005 | done | 23 426
cap 300 000; max frame context 30 950; cap violations 0; requests medium 35, large 26.

Built by ANT-77..82 (merged to main). Follow-ups: ANT-85 supervisor channel, ANT-86 metrics log, ANT-87 watchdogs, ANT-88 WSL, ANT-89 live checks. Explainer: https://claude.ai/artifact/LWgM3gyBK1hnCAKtbCyZeo; facts .anthill/supervisor/scratchpad/2026-12-21-harness-execution-flow.md.

## Log
- 2026-12-20T22:36:25Z new by worker:01dcc8f6
- 2026-12-21T07:27:03Z claim (from new) by supervisor (session 01dcc8f6…)
- 2026-12-21T07:27:03Z deliver by supervisor
- 2026-12-21T07:27:03Z close --done by worker:01dcc8f6: MVP: demo PASS at cap 300k, max frame context 30 950

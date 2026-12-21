---
title: 'Harness proof of delivery: human-facing milestone artifacts and a management view'
value: Lets the user follow a long autonomous run by glancing at meaningful artifacts per milestone instead of reading logs
status: new
dispatch: proposed
priority: normal
reporter: user
source: user, supervisor session 2026-12-21
hint: framework
created-at: "2026-12-21T15:03:24Z"
---

## Description
User intent, 2026-12-21 (phase 2 of the harness roadmap, after the one-shot PoC): observability of a harness run for a person who looks in "every now and then" through a management UI — what the agent is doing, whether it is making progress, what it costs, and what it is producing.

The core concept is **proof of delivery artifacts**: each partial delivery produces an artifact that is easy to consume (not hundreds of lines of text), means something to the user, and reflects a milestone fairly accurately. The kind fits the domain:
- web/UI work: screenshots, UI designs;
- backend: data models and schemas, flow and component diagrams explaining the solution;
- game development: screenshots, spreadsheet tables of balance numbers;
- generic: a checklist, a short text report.
Also PRs, screenshots and similar where they apply.

Constraint from the user: do not shoehorn it in. Proof must be tied to the partial deliveries of the descent steps and to what the parent frame judges — the artifact is the evidence the parent judges a step by, and the same thing the human looks at. The harness should reason about the same things the human user does. Today a step's evidence is a diff stat plus check-command output (DECISIONS D3, `<run>/evidence/<frame>/`); the charter has success criteria; neither produces a human-facing artifact.

Open design questions: how the parent decides which proof a step owes (in the handoff criteria, per charter item); where artifacts are stored and indexed per run (evidence directory, a manifest); how the management UI presents a run (timeline of milestones with their artifacts, cost, progress against the charter); whether the UI is an Artifact page, a local web page, or part of the anthill TUI.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T15:03:24Z new by worker:01dcc8f6

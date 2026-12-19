---
title: 'Task loop: follow-ups return title, value and description instead of one string'
value: A follow-up from a task-loop run becomes a backlog item a stranger can act on, without the controller reconstructing what the role saw
status: new
dispatch: proposed
priority: normal
reporter: user
source: backlog description-quality review, 2026-11-30
hint: framework
created-at: "2026-11-30T10:30:49Z"
---

## Description
Doing: reviewing why backlog items arrive as one-line stubs (20 of 41 items in this installation had an empty ## Description on 2026-11-30; ANT-40 and ANT-41 were task-loop follow-ups filed that way and enriched by hand afterwards).

Happened: the task-loop workflow returns follow-ups as bare strings. In anthill-claude/workflows/task-loop.js the role return schema declares `followups: { type: 'array', items: STR }` (line 65, IMPLEMENT schema), the run accumulates them with `out.followups.push(...r.followups)` (line 240), and the implementer contract only says "followups are for out-of-scope finds only" (line 617). The controller receives one sentence per follow-up and nothing about which stage produced it, what output showed it, or where.

Since CLI 0.5.0 `anthill backlog new` refuses an agent filing without a description, and the delegate skill (anthill-fw/.claude/skills/delegate/SKILL.md, "Follow-ups") tells the controller to write that description from the run's files. That is reconstruction after the fact: the role that saw the problem has already exited.

Expected: each follow-up carries what the role observed, so the controller files it verbatim.

Where: anthill-claude/workflows/task-loop.js (return schemas of every role that can return followups, the accumulation at line 240, the role contracts that mention followups), anthill-claude/docs/specs/spec-task-loop.md, anthill-fw/.claude/skills/delegate/SKILL.md ("Follow-ups"), anthill-claude/tests/task-loop.spec.mjs.

Candidate (not decided): followups become objects `{ title, value, description }`, the script tags each with the item key and the stage that returned it, role contracts state what a description holds (what the role was doing, exact output, where), and delegate files them as given with `--reporter worker`.

## Acceptance

## Triage

## Evidence

## Log
- 2026-11-30T10:30:49Z new by worker:dce35e89

---
title: 'Harness: lead frames get the goal text inline, not a file path'
value: A lead spends an inquiry just to read its own goal; the goal is the one thing a lead must hold directly
status: new
dispatch: proposed
priority: normal
reporter: worker
source: ANT-104 planning probe 2026-12-21
hint: bugs
created-at: "2026-12-21T18:06:52Z"
---

## Description
Seen in the ANT-104 planning probe (run 20261221-172435-goal-md, Spark GUI goal given as a plan file): the harness passes a file goal as "Drive the plan in <run>/input.md". A lead frame has no read tool (LEAD_SPEC.md §2), so the background lead's first action was an `inquire` (glance, small) asking a worker to quote the plan file back verbatim (report <run>/inquiries/F-0002.md). Wanted: for lead frames the goal text itself (input.md content, capped) is part of the head, so a lead never inquires to learn its own goal.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T18:06:52Z new by worker:01dcc8f6

---
title: 'Now pane: NEEDS REVIEW section from ''backlog list --review'''
summary: 'Plugin Now pane: a NEEDS REVIEW section fed by ''anthill backlog list --review --json'', rows with key, title, reason and review file; blocked items get rows'
value: A run stopped at a review gate, an escalation or a block is visible in the Claude Code pane with the file to read, instead of sitting unnoticed among running rows or behind a count
workstream: framework
status: done
dispatch: proposed
disposition: interactive
priority: normal
reporter: worker
change-type: contract-edit
risk: additive
verify: claude plugin validate . && node --test tests/ && claude plugin test .
source: ANT-46; user request 2026-11-30
created-at: "2026-11-30T14:54:38Z"
triaged-at: "2026-11-30T15:31:00Z"
claimed-at: "2026-11-30T15:31:42Z"
claimed-by: task-loop:ANT-47
session: 6ef2616c-0033-4ee6-b824-441fdce3a6f7
delivered-at: "2026-11-30T15:36:17Z"
closed-at: "2026-11-30T15:36:17Z"
---

## Description
Follow-up of ANT-46 (review queue). ANT-46 adds, in the CLI, `anthill backlog list --review --json`: every item waiting for a human (status validation or blocked, or stage research-review / spec-review / escalated) with the derived fields `review-reason` and `review-file`. The Claude Code plugin's Now pane (anthill-claude/hooks/features/now-pane.tsx and now-pane/model.ts) has the same gap the investigation of 2026-11-30 found in the TUI: ACTIVE rows mix running items with items stopped at a review gate (pill `status · stage`, now-pane.tsx:293), and blocked items show only as a bare `BLOCKED (N)` count (now-pane.tsx:339-343, model.ts:141-145), so a stopped task-loop run is easy to miss and no row names the research.md / spec.md to read. Its data comes from `anthill backlog list --active --json`, `list --json` and `session list --json` (model.ts:148-160).

Wanted: a NEEDS REVIEW section in the pane fed by `anthill backlog list --review --json`, one row per item with key, title, reason and the review file; gate-stopped and escalated items leave the ACTIVE section; blocked items get rows instead of a count. Depends on the CLI release that carries ANT-46; with an older CLI (the flag is rejected) the pane keeps its current sections.

## Acceptance
All commands run in the item's checkout of `anthill-claude`.
- `claude plugin validate .` exits 0; `node --test tests/` exits 0; `claude plugin test .` exits 0.
- The pane model reads `anthill backlog list --review --json` and builds a NEEDS REVIEW section: one row per returned item with its key, title, `review-reason` and `review-file`. A model test (`tests/now-pane-model.spec.mjs`) feeds one item per reason (validation, research-review, spec-review, escalated, blocked) and asserts the rows.
- An in-progress item whose stage is `research-review`, `spec-review` or `escalated` is listed under NEEDS REVIEW and not under ACTIVE; a blocked item has a row; the section shows its count in the heading. Model and render tests (`tests/now-pane.test.tsx`) assert each.
- With a CLI that rejects `--review` (non-zero exit or no JSON) the pane renders its ACTIVE, VALIDATION and BLOCKED (count) sections as it does without the review data, and shows no error. A model test asserts it.
- `README.md` or the pane's doc section describes the NEEDS REVIEW section; `CHANGELOG.md` Unreleased names it and the CLI release it needs.

## Triage

## Evidence
**2026-11-30T15:36:17Z** — task-loop:ANT-47
.anthill/backlog/work/ANT-47/evidence.md: tests pass, acceptance checks 8/8 passed
# Evidence — ANT-47

Path: tested

## Build gate
`claude plugin validate .` exit 0
Last line: ✔ Validation passed with warnings

## Compile gate
`claude plugin validate .` exit 0; last line: ✔ Validation passed with warnings

## Test results

Result: pass


| Recipe | Command | Exit code | Passed | Failed | Skipped |
|---|---|---|---|---|---|
| unit (anthill-claude) | `node --test tests/` | 0 | 325 | 0 | 0 |
| unit (anthill-claude) | `claude plugin test .` | 0 | 34 | 0 | 0 |

## Acceptance checks


| Check | Command | Exit code | Last lines | Passed |
|---|---|---|---|---|
| `claude plugin validate .` exits 0 | `claude plugin validate .` | 0 | Validation passed with warnings | yes |
| `node --test tests/` exits 0 | `node --test tests/` (recipe run above) | 0 | ℹ pass 325 / ℹ fail 0 | yes |
| `claude plugin test .` exits 0 | `claude plugin test .` (recipe run above) | 0 | 34 pass / 0 fail | yes |
| Pane model reads `list --review --json` and builds NEEDS REVIEW; model test feeds one item per reason and asserts rows | `node --test tests/` (recipe run above; tests "review items become rows, one per reason, with reason and file") | 0 | ok | yes |
| Gate-stopped and escalated in-progress items leave ACTIVE; blocked items get rows; heading count; model and render tests | `node --test tests/` (recipe run above, "review items leave ACTIVE and VALIDATION"); `claude plugin test .` (recipe run above, "NEEDS REVIEW: rows with reason and file, count in the heading ...") | 0 | ok | yes |
| Old CLI (`list --review` rejected) renders ACTIVE, VALIDATION, BLOCKED (count); model test asserts it | `claude plugin test .` (recipe run above, "NEEDS REVIEW: an old CLI ..."); `node --test tests/` (recipe run above, "without review data the sections are as before") | 0 | ok | yes |
| `README.md` describes the NEEDS REVIEW section | `grep -n "NEEDS REVIEW" README.md` | 0 | line 111 and 117 match | yes |
| `CHANGELOG.md` Unreleased names the section and the CLI release | `grep -n "NEEDS REVIEW" CHANGELOG.md` | 0 | line 5 match | yes |

## Commits

99f90cd
9d8f84f

See git log on task-loop-ANT-47: "ANT-47: tests for the NEEDS REVIEW section".

## Log
- 2026-11-30T14:54:38Z new by worker:6ef2616c
- 2026-11-30T15:31:00Z triage → framework by worker:6ef2616c
- 2026-11-30T15:31:42Z claim by task-loop:ANT-47 (session 6ef2616c…)
- 2026-11-30T15:31:42Z stage plan by task-loop:ANT-47
- 2026-11-30T15:31:49Z stage spec by task-loop:ANT-47
- 2026-11-30T15:31:54Z stage explore by task-loop:ANT-47
- 2026-11-30T15:32:22Z stage implement by task-loop:ANT-47
- 2026-11-30T15:33:24Z stage write-tests by task-loop:ANT-47
- 2026-11-30T15:34:29Z stage run-tests by task-loop:ANT-47
- 2026-11-30T15:35:22Z stage implement by task-loop:ANT-47
- 2026-11-30T15:35:36Z stage run-tests by task-loop:ANT-47
- 2026-11-30T15:36:17Z stage deliver by task-loop:ANT-47
- 2026-11-30T15:36:17Z deliver by task-loop:ANT-47
- 2026-11-30T15:36:17Z close --done by worker:6ef2616c

---
title: 'spec-task-loop.md: header, sections 7.1 and 8, and F-TL-F01/F04 still describe the pre-item-plan state'
summary: 'spec-task-loop.md: header, sections 7.1 and 8 and the F-TL-F01/F04 runner-error statements brought in line with the script'
value: The companion spec contradicts the script on runner errors and reads as an unfinished build plan
workstream: framework
status: done
dispatch: proposed
disposition: interactive
priority: normal
reporter: worker
change-type: doc
risk: additive
verify: none
source: ANT-44 run followup
created-at: "2026-11-30T15:27:50Z"
triaged-at: "2026-11-30T15:31:17Z"
claimed-at: "2026-11-30T15:31:43Z"
claimed-by: task-loop:ANT-48
session: 6ef2616c-0033-4ee6-b824-441fdce3a6f7
delivered-at: "2026-11-30T15:33:13Z"
closed-at: "2026-11-30T15:33:13Z"
---

## Description
Follow-up reported by the implementer of ANT-44 (task-loop run of 2026-11-30, stage implement, wave W3: rewriting anthill-claude/docs/specs/spec-task-loop.md to the item-plan flow of docs/specs/spec-item-plan.md). The run's return listed: "The Status line in docs/specs/spec-task-loop.md (header) and its sections 7.1 and 8 were not rewritten, and F-TL-F01 still says the lead classifies on `fail` or `error` while F-TL-F04 blocks a fresh `error`."

What is left in anthill-claude/docs/specs/spec-task-loop.md:
- The header (Plugin version, Status, Design record lines) describes the 2026-11-29 state ("waves 2-6 not implemented").
- Section 7.1 (plugin files) and section 8 (implementation waves) describe the original build-out, not the document's subject as it is.
- F-TL-F01 and F-TL-F04 contradict each other on a runner `error`: the script blocks a fresh `Result: error` without a classify call, and a stored `error` report is re-run on relaunch (spec-item-plan.md F-IP-R02).

Expected: the document states the loop as it is, self-contained; history lives only in its migration / waves section, clearly marked as such. Where: anthill-claude/docs/specs/spec-task-loop.md. Check against anthill-claude/workflows/task-loop.js for the error handling.

## Acceptance
All commands run in the item's checkout of `anthill-claude`.
- `claude plugin validate .` exits 0.
- The header of `docs/specs/spec-task-loop.md` states the document's current status with no "not implemented" / "verification pending" wording: `grep -n -i "not implemented\|verification pending" docs/specs/spec-task-loop.md` prints nothing outside the section that records the build-out history.
- Sections 7.1 and 8 either describe what exists (files, tests) or sit under a heading that marks them as build-out history; no other section refers to a wave as future work.
- The fix-loop requirements agree with `workflows/task-loop.js` on a runner `error`: a fresh `Result: error` blocks without a classify call; a stored `error` or unparseable report is re-run on the next launch; only `fail` is classified. `grep -n "error" docs/specs/spec-task-loop.md | grep -i "classif"` shows no statement that the lead classifies an `error` report.

## Triage

## Evidence
**2026-11-30T15:33:13Z** — task-loop:ANT-48
.anthill/backlog/work/ANT-48/evidence.md: build exit 0, acceptance checks 3/3 passed
# Evidence — ANT-48
Path: trivial

## Build gate (implementer, api.md)
`claude plugin validate .` — exit 0 — "Validation passed with warnings"

## Commits
4fbd90d

## Acceptance checks
- `claude plugin validate .` exits 0. Command: `claude plugin validate .`; exit 0; last line: "Validation passed with warnings".
- grep for "not implemented|verification pending". Command: `grep -n -i "not implemented\|verification pending" docs/specs/spec-task-loop.md`; exit 1 (no output).
- no statement that the lead classifies an error report. Command: `grep -n "error" docs/specs/spec-task-loop.md | grep -i "classif"`; exit 0; lines 605, 670, 721, 1109, none stating the lead classifies an `error` report.

## Log
- 2026-11-30T15:27:50Z new by worker:6ef2616c
- 2026-11-30T15:31:17Z triage → framework by worker:6ef2616c
- 2026-11-30T15:31:43Z claim by task-loop:ANT-48 (session 6ef2616c…)
- 2026-11-30T15:31:43Z stage plan by task-loop:ANT-48
- 2026-11-30T15:31:49Z stage spec by task-loop:ANT-48
- 2026-11-30T15:31:54Z stage explore by task-loop:ANT-48
- 2026-11-30T15:32:22Z stage implement by task-loop:ANT-48
- 2026-11-30T15:33:13Z stage deliver by task-loop:ANT-48
- 2026-11-30T15:33:13Z deliver by task-loop:ANT-48
- 2026-11-30T15:33:13Z close --done by worker:6ef2616c

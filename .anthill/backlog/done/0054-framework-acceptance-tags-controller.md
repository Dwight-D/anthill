---
title: 'Framework: acceptance tags [controller]/[user] and controller handling of pending acceptance lines'
summary: 'anthill-fw: [controller]/[user] acceptance tags in the acceptance guidance; delegate skill handles pending acceptance lines before close'
value: Controllers need a way to mark acceptance lines the task loop cannot check, and a rule for closing items delivered with pending lines (ANT-40)
workstream: framework
status: done
dispatch: approved
disposition: interactive
priority: normal
reporter: worker
change-type: contract-edit
risk: behavior-change
verify: manual
research: none
spec: brief
test: [none]
created-at: "2026-12-03T13:28:09Z"
triaged-at: "2026-12-03T13:28:09Z"
claimed-at: "2026-12-03T15:10:04Z"
claimed-by: task-loop:ANT-54
session: 2c3fdec9-08dd-4a44-8dcf-3db37e98d994
delivered-at: "2026-12-03T15:11:38Z"
closed-at: "2026-12-03T15:11:46Z"
---

## Description
Split from ANT-40 (task-loop per-line acceptance status: passed / failed / pending). Decided with the user 2026-12-03: an Acceptance line starting '[controller]' or '[user]' is not the loop's to check and is recorded pending with that owner; an untagged line the loop cannot check is recorded pending (owner controller, with a reason) and the item still delivers. Framework side in anthill-fw/: (1) the delegate skill (.claude/skills/delegate/SKILL.md, section 5 'delivered') tells the controller to read the per-line acceptance entries, perform [controller] lines, hand [user] lines to the user, scrutinise untagged pending lines like a missing check, and close --done only when every pending line is settled; (2) acceptance-writing guidance where items get ## Acceptance (backlog README/bindings template, triage skill, expedite, supervisor/delegate planning table) states the tags; (3) CHANGELOG entry. Ships with the plugin release carrying ANT-40. Design: .anthill/supervisor/scratchpad/2026-12-02-ant40-ant52-proposal.md (ANT-40 points 2 and 6).

## Acceptance
All paths are in `anthill-fw/`.
- `.claude/skills/delegate/SKILL.md` section 5 `delivered` states: the controller reads the per-line acceptance entries (status passed / failed / pending, owner, reason); performs `[controller]` lines, hands `[user]` lines to the user, treats an untagged pending line (listed in the deliver evidence line as `untagged pending lines: …`) like a missing check; and runs `close --done` only when every pending line is settled.
- The acceptance-writing guidance where items get `## Acceptance` (the backlog README / bindings template, the triage and expedite skills, and the delegate skill's planning section) states that a line starting `[controller]` or `[user]` is not the task loop's to check, one observable outcome per top-level list item.
- `grep -rn "\[controller\]" .claude/skills .anthill` lists each file named above.
- Each edited artifact reads self-contained (states what the tags are, no "previously"/"no longer" contrast); template placeholder character preserved.
- `CHANGELOG.md` has an Unreleased entry.

## Triage
Split from ANT-40; user approved 2026-12-03. Lands after ANT-40's script contract is settled so wording matches.

## Plan

## Evidence
**2026-12-03T15:11:38Z** — task-loop:ANT-54
.anthill/backlog/work/ANT-54/evidence.md: build exit 0, acceptance checks 3/3 passed
# Evidence — ANT-54

Path: trivial

## Build gate
Command: none (anthill-fw, structured prose)
Exit code: 0
Last lines: no build gate for anthill-fw.

## Commits
591262b

## Acceptance checks
- delegate section 5 states controller handling: `grep -n "untagged pending lines" .claude/skills/delegate/SKILL.md`, exit 0, line 208 matches.
- Tag guidance in README, bindings, triage, expedite, delegate: `grep -rln "\[controller\]" .claude/skills .anthill`, exit 0, lists delegate, expedite, triage SKILL.md, bindings.md, README.md.
- CHANGELOG Unreleased entry: `grep -c "ANT-54" CHANGELOG.md`, exit 0, output 1.

## Log
- 2026-12-03T13:28:09Z new by worker:2c3fdec9
- 2026-12-03T13:28:09Z triage → framework by worker:2c3fdec9
- 2026-12-03T13:28:09Z approve by worker:2c3fdec9
- 2026-12-03T15:10:03Z plan research=none spec=brief test=none acceptance by supervisor
- 2026-12-03T15:10:04Z claim by task-loop:ANT-54 (session 2c3fdec9…)
- 2026-12-03T15:10:13Z stage explore by task-loop:ANT-54
- 2026-12-03T15:10:37Z stage spec by task-loop:ANT-54
- 2026-12-03T15:11:01Z stage implement by task-loop:ANT-54
- 2026-12-03T15:11:38Z stage deliver by task-loop:ANT-54
- 2026-12-03T15:11:38Z deliver by task-loop:ANT-54
- 2026-12-03T15:11:46Z close --done by worker:2c3fdec9: tags and pending handling in delegate (planning + delivered), triage, expedite, backlog README/bindings, CHANGELOG; reviewed diff against all 5 acceptance lines; merged anthill-fw main

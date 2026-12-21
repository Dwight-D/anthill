---
title: 'Harness lead frames: leader toolset (concept map, inquiry, decisions)'
value: Opus leads by understanding and deciding instead of reading and writing code itself; the expected route to cutting opus spend without lowering judgement, in any problem space
status: new
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: anthill-harness/LEAD_SPEC.md
test: [unit]
source: user, supervisor session 2026-12-21
hint: framework
created-at: "2026-12-21T15:39:39Z"
---

## Description
Build the lead role per anthill-harness/LEAD_SPEC.md: frames on lead tiers (default large) get no built-in tools and a domain-neutral leader toolset — a prose concept map (map_note, map_relate, map_kind, map_view), inquire (read-only cheap worker reports at depth glance/survey/study, merged into the map), decide (decision record), concepts on handoff/task_create — and a prompt that teaches an architect's way of working. User direction 2026-12-21: the lead should reason with logical building blocks rather than files and shell, so it acts as a leader, and the toolset must transfer to non-code problem spaces (e.g. Blender, game balance); code-specific tooling comes later. Replaces the reactive delegation steer of ANT-101 (rejected by the user: it lets opus spend first and interrupts it halfway). Evidence for the problem: .anthill/supervisor/scratchpad/2026-12-21-opus-spend-spark.md; the stopped run 20261221-151348 (E:\Dev\harness-runs\rung5d) where opus read 98k chars in its first 30 s.

## Acceptance
- Lead/worker roles per LEAD_SPEC.md §2: a frame on a tier in `lead.tiers` (default large) is a lead whose provider request has no built-in tools and has the lead tools; fresh children are workers; with `lead.tiers: []` every frame is a worker with today's toolset.
- The concept map per §3: `map_note`, `map_relate`, `map_kind`, `map_view` with the stated validation, six seed kinds, `<run>/map.json` and the rendered `<run>/map.md` after every change, `map_view` focus/radius/kinds and the `lead.mapViewMaxTokens` cap.
- `inquire` per §4: a fresh worker on the tier for its depth (`lead.inquiryTiers`), read-only built-ins (read, glob, grep, shell), a `report` tool with answer/concepts/relations; proposed entries merged with `source` and the merge rules (lead entries never overwritten, conflicts kept as `question` concepts); the lead receives the answer plus the added concept names; the report is stored in `<run>/inquiries/<id>.md`.
- `decide` per §5 writes `<run>/decisions.md` and the `decided:` relations; `handoff` and `task_create` accept `concepts`, whose summaries and pointers enter the child's brief (§6).
- Prompts per §7 (the lead's way of working, the inquiry child's reporting stance); config `lead` per §8; `delegation.steer` defaults to false; metrics per §9 (role per frame, inquiries by depth with USD, map size, decisions) in text, `--json` and metrics.json.
- HARNESS_SPEC.md describes the lead role, and DECISIONS.md D11 records: (b) the reactive delegation steer was built (ANT-101) and rejected by the user (it lets the frame spend first and interrupts it halfway); in force (c'): the lead toolset of LEAD_SPEC.md (ANT-104).
- Fake-provider tests cover the role split, each map tool, the merge rules, inquiry (tier, tools, merge, storage), decide, concepts in briefs, and metrics.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`.
- [controller] Planning probe on the Spark GUI goal (LEAD_SPEC.md §11.1): the lead's map, inquiries, plan and first brief are reviewed and the understanding cost compared with run 20261221-151348.

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T15:39:39Z new by worker:01dcc8f6
- 2026-12-21T15:39:39Z reporter: worker → supervisor
- 2026-12-21T15:39:55Z attach spec anthill-harness/LEAD_SPEC.md by worker:01dcc8f6
- 2026-12-21T15:39:55Z plan research=none test=unit acceptance by worker:01dcc8f6

---
title: 'Harness lead frames: leader toolset (concept map, inquiry, decisions)'
value: Opus leads by understanding and deciding instead of reading and writing code itself; the expected route to cutting opus spend without lowering judgement, in any problem space
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: anthill-harness/LEAD_SPEC.md
test: [unit]
source: user, supervisor session 2026-12-21
hint: framework
created-at: "2026-12-21T15:39:39Z"
claimed-at: "2026-12-21T15:39:59Z"
claimed-by: task-loop:ANT-104
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T15:56:34Z"
closed-at: "2026-12-21T18:47:36Z"
---

## Description
Build the lead role per anthill-harness/LEAD_SPEC.md: frames on lead tiers (default large) get no built-in tools and a domain-neutral leader toolset — a prose concept map (map_note, map_relate, map_kind, map_view), inquire (read-only cheap worker reports at depth glance/survey/study, merged into the map), decide (decision record), concepts on handoff/task_create — and a prompt that teaches an architect's way of working. User direction 2026-12-21: the lead should reason with logical building blocks rather than files and shell, so it acts as a leader, and the toolset must transfer to non-code problem spaces (e.g. Blender, game balance); code-specific tooling comes later. Replaces the reactive delegation steer of ANT-101 (rejected by the user: it lets opus spend first and interrupts it halfway). Evidence for the problem: anthill-harness/analysis/2026-12-21-opus-spend-spark.md; the stopped run 20261221-151348 (E:\Dev\harness-runs\rung5d) where opus read 98k chars in its first 30 s.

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
**2026-12-21T15:56:34Z** — task-loop:ANT-104
.anthill/backlog/work/ANT-104/evidence.md: tests pass, acceptance 8 passed, 1 pending (controller: 1)
# Evidence — ANT-104

Path: tested

## Build gate
`npm run typecheck` (in anthill-harness), exit 0:
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Compile gate
`npm run typecheck` (in anthill-harness): exit 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Tests (test-writer, tests.md)

## Cases
1. config defaults (`lead` tiers/inquiryTiers/reportMaxTokens/mapViewMaxTokens, `delegation.steer` false); `lead.tiers: []` parses, unknown tier rejected -> acceptance 5 (config §8).
2. `leadToolset` = frame tools + six lead tools, stable list; `inquiryToolset` = `report` -> acceptance 1, 3.
3. Map store: six seed kinds; map.json and map.md after every change; new concept needs kind+summary; unknown kind and summary >400 are errors; case-insensitive names, update replaces given fields; relate needs both ends; addKind -> acceptance 2.
4. `map_view`: outline by kind, relation sentences, pointers only with focus, focus/radius/kinds, token cap with `[cut` note, `lead.mapViewMaxTokens` cap via tool -> acceptance 2.
5. Merge rules: added with inquiry source, lead entry never overwritten, conflict kept as `question` concept `<name> (<id> view)`, inquiry entries updatable by later inquiries -> acceptance 3.
6. `decide`: store (numbered, decisions.md, `decided` relations, unknown concept error) and tool (`decision D<n> recorded`) -> acceptance 4.
7. Map tools `map_note` (`recorded <name>`), `map_relate`, `map_kind`, `map_view` through the lead toolset -> acceptance 2.
8. `inquire` (stub fresh runner): tier per depth, default survey, inquiry mode, worker role, answer plus added concept names, merge with source, stored `inquiries/<id>.md`, concepts into child head, unknown concepts error, failed inquiry merges nothing, fresh child cannot inquire, frame limit; inquiry `report` tool answer cap and proposal intent -> acceptance 3.
9. `handoff`/`task_create` concepts: unknown names are errors, stored on task and push intent -> acceptance 4.
10. Metrics: roles per frame, inquiries by depth with USD, map size, decisions in report and text; no `lead:` line without leads/map -> acceptance 5.
11. Engine role split (fake provider): lead tier frames get `builtins: []` and the lead tools, identical lists; `lead.tiers: []` gives worker toolset and all built-ins; non-lead tier is a worker; frame_start carries role -> acceptance 1.
12. Inquiry end to end through the real fresh runner: child on `small`, builtins read/glob/grep/shell, tools `[report]`, merge, stored report, decisions.md, metrics -> acceptance 3, 4, 5.
13. Concepts in briefs end to end: fresh handoff head and inherit step head carry summaries and pointers -> acceptance 4 (spec §6).

## Files
- anthill-harness/test/lead.test.ts (new)
- anthill-harness/test/lead-engine.test.ts (new)
- anthill-harness/test/config.test.ts (modified: delegation defaults expect `steer: false`)
- anthill-harness/test/stack-engine.test.ts (modified: BASE config sets `lead.tiers: []` so frames stay workers)

## Recipe
Mode: unit. Bindings recipe `anthill-harness/`: `npm test` (runs in full, no arguments).


## Test results (test-runner, test-report.md)

Result: pass

## Runs

- recipe `anthill-harness/`: `npm test` (in anthill-harness), exit 0, passed 812, failed 0, skipped 2 (tests 814)
- typecheck (acceptance 8): `npm run typecheck` (in anthill-harness), exit 0


## Acceptance checks

1. passed (cases 2, 11): command `npm test`, exit 0, cases [2, 11]. Tail: `ℹ fail 0`
2. passed (cases 3, 4, 7): command `npm test`, exit 0, cases [3, 4, 7]. Tail: `ℹ fail 0`
3. passed (cases 5, 8, 12): command `npm test`, exit 0, cases [5, 8, 12]. Tail: `ℹ fail 0`
4. passed (cases 6, 9, 12, 13): command `npm test`, exit 0, cases [6, 9, 12, 13]. Tail: `ℹ fail 0`
5. passed (cases 1, 10, 12): command `npm test`, exit 0, cases [1, 10, 12]. Tail: `ℹ fail 0`
6. passed: command `grep -n "(c')" DECISIONS.md` exit 0 (lines 188, 194); `grep -n "Roles and the lead toolset" HARNESS_SPEC.md` exit 0 (line 1105)
7. passed (cases 2-13): command `npm test`, exit 0, cases [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]. Tail: `ℹ fail 0`
8. passed: command `npm run typecheck && npm test`, exit 0 for both (typecheck: `tsc --noEmit`, no errors; npm test: `ℹ fail 0`)
9. pending: owner controller, reason: [controller] planning probe on the Spark GUI goal, not run by the test-runner


## Commits

From api.md:
e226ab3

From tests.md:
8ab5e86

## Log
- 2026-12-21T15:39:39Z new by worker:01dcc8f6
- 2026-12-21T15:39:39Z reporter: worker → supervisor
- 2026-12-21T15:39:55Z attach spec anthill-harness/LEAD_SPEC.md by worker:01dcc8f6
- 2026-12-21T15:39:55Z plan research=none test=unit acceptance by worker:01dcc8f6
- 2026-12-21T15:39:59Z claim (from new) by task-loop:ANT-104 (session 01dcc8f6…)
- 2026-12-21T15:40:13Z stage explore by task-loop:ANT-104
- 2026-12-21T15:40:43Z stage implement by task-loop:ANT-104
- 2026-12-21T15:46:16Z stage write-tests by task-loop:ANT-104
- 2026-12-21T15:49:10Z stage run-tests by task-loop:ANT-104
- 2026-12-21T15:51:04Z stage implement by task-loop:ANT-104
- 2026-12-21T15:51:10Z stage write-tests by task-loop:ANT-104
- 2026-12-21T15:54:59Z stage run-tests by task-loop:ANT-104
- 2026-12-21T15:56:33Z stage deliver by task-loop:ANT-104
- 2026-12-21T15:56:34Z deliver by task-loop:ANT-104
- 2026-12-21T18:47:36Z close --done by worker:0fac7fbb: Planning probe run and reviewed (anthill-harness/analysis/2026-12-21-planning-probe.md): lead plans Spark GUI from inquiries, $1.74 to first handoff, opus $0.55

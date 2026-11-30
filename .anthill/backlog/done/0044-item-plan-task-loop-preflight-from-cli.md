---
title: 'Item plan (task loop): preflight from CLI state, plan stage after explore decides only undecided fields'
summary: 'Item plan, task-loop part (anthill-claude): preflight from the CLI start state, stage order preflight -> explore -> plan, plan stage decides only undecided fields, resume rules, evidence test map (spec-item-plan.md sections 4, 6.2)'
value: The loop runs key-only on a bare item and skips planning when the supervisor or triage already planned; the lead's judgement is informed by context.md
workstream: framework
status: done
dispatch: proposed
disposition: interactive
priority: normal
reporter: user
change-type: contract-edit
risk: behavior-change
verify: claude plugin validate . && node --test tests/ && claude plugin test .
spec: anthill-claude/docs/specs/spec-item-plan.md
source: design session 2026-11-30; anthill-claude/docs/specs/spec-item-plan.md
created-at: "2026-11-30T13:05:36Z"
triaged-at: "2026-11-30T15:08:19Z"
claimed-at: "2026-11-30T15:08:50Z"
claimed-by: task-loop:ANT-44
session: 6ef2616c-0033-4ee6-b824-441fdce3a6f7
delivered-at: "2026-11-30T15:30:13Z"
closed-at: "2026-11-30T15:30:44Z"
---

## Description
Design session 2026-11-30 (user + main session) reviewed the task-loop plan stage. Finding: the plan call (task-loop.js lead contract, steps 1-6) is one sonnet agent doing four kinds of work: data propagation (init, claim, slot booleans, placement checks), routing (missing recipe / path-bound / placement blocks), classification (verify -> test modes) and judgement (research? spec depth? brief spec). The judgement runs before explore and its outputs are mostly overridden by presets, so the supervisor is the real planner. Decision (user-approved, including the frontmatter schema change): the plan lives on the item as frontmatter fields research / spec / test plus a ## Plan section; a decided field is obeyed, an undecided one is decided once by the lead after explore and written back. Full spec: anthill-claude/docs/specs/spec-item-plan.md (requirement ids F-IP-*; waves in section 6.4).

This item is the plugin part: spec section 4 and 6.2 (wave 3). Depends on the CLI item (work --start JSON shape, plan verb). workflows/task-loop.js: launch args lose specDepth and the preset research rule (presets become until + gates); optional `state` arg carries the start state, else one haiku preflight agent relays `anthill backlog work <key> --start --json` as {exitCode, stdout}; start-state validation and block rules (F-IP-P04); stage order preflight -> explore -> plan (only when a route question is unresolved or Acceptance is empty) -> research -> spec -> implement...; new plan-stage contract for the lead (decide undecided fields, draft Acceptance when empty, persist with `anthill backlog plan`, brief spec in the same call); test-runner copies tests.md Cases/Files/Recipe into evidence.md as ## Tests (F-IP-E01); return value gains plan.decidedByRun. Also rewrite the affected sections of docs/specs/spec-task-loop.md and extend tests/task-loop.spec.mjs (cases listed in spec 6.2). Wave 0 probe first: haiku relay of a 1.5 kB JSON stdout parses 5 of 5 times.

## Acceptance
All commands run in `anthill-claude/`. Requirement ids are those of `docs/specs/spec-item-plan.md`.
- `claude plugin validate .` exits 0.
- `node --test tests/` exits 0 and `claude plugin test .` exits 0.
- `grep -c "specDepth\|depthFor\|planPrompt\|needsResearch\|missingRecipes" workflows/task-loop.js` prints 0 or only the `bad args` rejection of `specDepth` (F-IP-L02).
- `tests/task-loop.spec.mjs` has passing cases for: `state` given (no preflight agent) and absent (one preflight agent whose `stdout` is parsed) (F-IP-P01, P02); each row of F-IP-P04; the plan stage skipped when every question is resolved and run when one field is undecided, after explore (F-IP-S01, S02); the brief spec written inside the plan call (section 4.4); the missing-recipe and path-bound blocks (F-IP-S03); `until research` with research none (F-IP-S04); `bad args` for `specDepth`; each row of F-IP-R02; F-IP-L04 with and without an explicit `gates.research`; the return value's `plan.decidedByRun` (F-IP-S07).
- The lead contract in `workflows/task-loop.js` holds the plan stage of section 4.4 (no claim, no slot copying, no git, no placement step), the brief-spec call and classify; the implementer contract holds F-IP-R03; the test-runner contract holds F-IP-E01 (`## Tests` in evidence.md).
- `docs/specs/spec-task-loop.md` describes the flow of spec-item-plan.md in the sections that document 6.2 lists, with no statement left that the lead claims the item, copies slot state or verifies placement: `grep -n "work <KEY> --init --json\|specDepth\|needsResearch" docs/specs/spec-task-loop.md` prints nothing.
- `CHANGELOG.md` has an Unreleased entry naming the item plan, the `state` launch argument, the removed `specDepth` argument and the required CLI release (schema 5).

## Triage

## Evidence
**2026-11-30T15:30:13Z** — task-loop:ANT-44
.anthill/backlog/work/ANT-44/evidence.md: tests pass, acceptance checks 6/6 passed
# Evidence — ANT-44

Path: tested

## Build gate

`claude plugin validate .` (in `E:/Dev/frameworks/anthill/anthill-claude`), exit code 0, last line: `✔ Validation passed with warnings`

## Compile gate
- `claude plugin validate .` (in anthill-claude), exit code 0, last line: `✔ Validation passed with warnings`


## Test results

Result: pass

## Runs

### unit (1/2): node --test tests/
- Command: `node --test tests/` in `E:/Dev/frameworks/anthill/anthill-claude`
- Exit code: 0
- Counts: passed 321, failed 0, skipped 0

### unit (2/2): claude plugin test .
- Command: `claude plugin test .` in `E:/Dev/frameworks/anthill/anthill-claude`
- Exit code: 0
- Counts: passed 29, failed 0, skipped 0

## Acceptance checks

1. Check: `claude plugin validate .` exits 0
- Command: `claude plugin validate .`
- Exit code: 0
- Passed: yes
- Tail:
```
These plugin directory checks do not change the result below.

The directory also runs a safety scan and a policy review that this command does not.

✔ Validation passed with warnings
```

2. Check: `node --test tests/` exits 0 and `claude plugin test .` exits 0 (recorded from Runs above)
- Command: recipe runs above
- Exit code: 0 / 0
- Passed: yes

3. Check: `grep -c "specDepth\|depthFor\|planPrompt\|needsResearch\|missingRecipes" workflows/task-loop.js` prints 0 or only the `bad args` rejection of `specDepth`
- Command: `grep -c "specDepth\|depthFor\|planPrompt\|needsResearch\|missingRecipes" workflows/task-loop.js`
- Exit code: 0
- Passed: yes (count 1; the single match is line 110: `for (const k of ['specDepth', 'research'])`, the bad args rejection)
- Tail:
```
1
```

4. Check: `docs/specs/spec-task-loop.md` prints nothing for `grep -n "work <KEY> --init --json\|specDepth\|needsResearch"`
- Command: `grep -n "work <KEY> --init --json\|specDepth\|needsResearch" docs/specs/spec-task-loop.md`
- Exit code: 1 (no match)
- Passed: yes (no output)
- Tail: (empty)

5. Check: `CHANGELOG.md` has an Unreleased entry naming the item plan, the `state` argument, the removed `specDepth` argument and the CLI release (schema 5)
- Command: `grep -n -i "unreleased" -A 12 CHANGELOG.md`
- Exit code: 0
- Passed: yes (Unreleased entry on line 3 names ANT-44 item plan, `state` launch argument, removed `specDepth`, schema 5 CLI)
- Tail: last line of entry: `Needs a CLI with schema 5 (work --start, plan).`

6. Check: `tests/task-loop.spec.mjs` has passing cases for the listed F-IP requirements (spec-item-plan.md)
- Command: recipe run `node --test tests/` (Runs above)
- Exit code: 0
- Passed: yes (321 pass, 0 fail)


## Commits

82e75c6
5813bbf
b5ceaff
8e418ca
57128bd


## Commits
- see git log on task-loop-ANT-44 (message prefix `ANT-44:`)

## Log
- 2026-11-30T13:05:36Z new by worker:6ef2616c
- 2026-11-30T13:05:36Z reporter: worker → user
- 2026-11-30T15:08:19Z triage → framework by worker:6ef2616c
- 2026-11-30T15:08:41Z attach spec anthill-claude/docs/specs/spec-item-plan.md by worker:6ef2616c
- 2026-11-30T15:08:50Z claim by task-loop:ANT-44 (session 6ef2616c…)
- 2026-11-30T15:08:50Z stage plan by task-loop:ANT-44
- 2026-11-30T15:08:58Z stage explore by task-loop:ANT-44
- 2026-11-30T15:09:31Z stage implement by task-loop:ANT-44
- 2026-11-30T15:16:26Z stage write-tests by task-loop:ANT-44
- 2026-11-30T15:21:33Z stage run-tests by task-loop:ANT-44
- 2026-11-30T15:23:06Z stage implement by task-loop:ANT-44
- 2026-11-30T15:24:25Z stage run-tests by task-loop:ANT-44
- 2026-11-30T15:25:41Z stage write-tests by task-loop:ANT-44
- 2026-11-30T15:26:14Z stage run-tests by task-loop:ANT-44
- 2026-11-30T15:26:47Z stage escalated by task-loop:ANT-44
- 2026-11-30T15:28:03Z stage write-tests by task-loop:ANT-44
- 2026-11-30T15:29:25Z stage run-tests by task-loop:ANT-44
- 2026-11-30T15:30:13Z stage deliver by task-loop:ANT-44
- 2026-11-30T15:30:13Z deliver by task-loop:ANT-44
- 2026-11-30T15:30:44Z close --done by worker:6ef2616c
- 2026-11-30T15:38:51Z migrate schema 4 → 5 by anthill

---
title: 'Harness: file stores, event log, git helper'
summary: Implement HARNESS_SPEC.md waves W2, W3
value: Delivers waves W2, W3 of the context-stack harness (ANT-74)
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md
spec: anthill-harness/HARNESS_SPEC.md
test: [unit]
source: ANT-74 split
hint: cli
created-at: "2026-12-20T22:55:53Z"
claimed-at: "2026-12-20T23:02:38Z"
claimed-by: task-loop:ANT-76
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-20T23:11:43Z"
closed-at: "2026-12-20T23:11:43Z"
---

## Description
Part of ANT-74 (context-stack agent harness, TypeScript, `anthill-harness/`). The build contract is `anthill-harness/HARNESS_SPEC.md`; this item implements build waves W2, W3 from its §14 table: the implementation files listed for those waves, to the interfaces, formats and behaviour the spec defines (§3 module layout and import rules, §4 interfaces, and the sections each wave touches), and the tests listed for those waves. Includes core/git.ts (§4.3a) with its temp-repo tests.
Gates: `npm run typecheck` and `npm test` in `anthill-harness/` (see .anthill/task-loop/bindings.md).

## Acceptance
- Every implementation file HARNESS_SPEC.md §14 lists for waves W2, W3 exists and follows the spec's interfaces and module import rules (§3, §4).
- Every test §14 lists for waves W2, W3 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.

## Triage

## Plan

## Evidence
**2026-12-20T23:07:40Z** — task-loop:ANT-76
.anthill/backlog/work/ANT-76/evidence.md: tests pass, acceptance 1 passed, 1 pending (controller: 1), untagged pending lines: 1
# Evidence — ANT-76

Path: tested
**2026-12-20T23:11:43Z** — task-loop:ANT-76
.anthill/backlog/work/ANT-76/evidence.md: tests pass, acceptance 1 passed, 1 pending (controller: 1), untagged pending lines: 1
# Evidence — ANT-76

Path: tested

## Build gate (implementer, api.md)
`npm run typecheck` (in anthill-harness/), exit 0:
```
> tsc --noEmit
```

## Compile gate (test-writer, tests.md)
`npm run typecheck` (in anthill-harness/), exit 0:
```
> tsc --noEmit
```

## Tests (test-writer, tests.md)
## Cases
1. task-store: description/acceptance containing "## " lines round-trip through create/get/update -> instructions item 1 (§7.4).
2. escalation-store: question/context containing "## " lines round-trip -> instructions item 1 (§7.6).
3. fsutil splitSections: only known headings start a section; other "## " lines stay in content -> api.md splitSections.
4. fsutil splitSections: a line equal to a known heading starts a section -> api.md edge case.
5. event-log: truncated final line skipped, earlier events kept -> instructions item 2.
6. task-store path(id): returns existing task file path; unknown id throws `task not found: <id>` -> instructions item 3.
7. run-store create: writes `<workdir>/.harness/.gitignore` (`*`) when runDir has no `.harness` ancestor -> instructions item 4.
8. run-store create: writes `.gitignore` in nearest `.harness` ancestor of runDir -> api.md RunStore.create.
9. run-store create: existing `.gitignore` never overwritten -> api.md edge case.


## Files
- anthill-harness/test/task-store.test.ts
- anthill-harness/test/escalation-store.test.ts
- anthill-harness/test/event-log.test.ts
- anthill-harness/test/fsutil.test.ts
- anthill-harness/test/run-frame-store.test.ts


## Recipe
unit: `anthill-harness/`: `npm test` (runs in full, no arguments).


## Test results (test-runner: your own Result line and Runs section)

Result: pass

## Runs
- recipe unit (anthill-harness/): `npm test`, exit code 0, passed 119, failed 0, skipped 0
- typecheck (Compile/Build gate, acceptance line 2): `npm run typecheck`, exit code 0, no diagnostics


## Acceptance checks (test-runner, test-report.md)
- line 1: pending. owner: controller. reason: interface conformance to HARNESS_SPEC.md §3/§4 and the module import rules is a review judgment; no command shows it.
- line 2: passed. command: `npm test` (recipe run) and `npm run typecheck`, both in anthill-harness/; exit code 0 and 0. cases: 1, 2, 3, 4, 5, 6, 7, 8, 9. tail: `ℹ tests 119`, `ℹ pass 119`, `ℹ fail 0`; typecheck `tsc --noEmit` no diagnostics.


## Commits (from api.md and tests.md)
From api.md:
- 831e084
- 7213a0c

From tests.md:
33db046

## Build gate (implementer, api.md)
`npm run typecheck` (in anthill-harness/), exit code 0.

## Compile gate (test-writer, tests.md)
`npm run typecheck` (in anthill-harness/): exit 0, no diagnostics after `tsc --noEmit`.

## Tests (test-writer, tests.md)
## Cases
Spec §14 W2/W3 test lists; acceptance line 2 (every listed test exists and passes).
1. fsutil: atomicWrite (content, parent dirs, no tmp file), readTextIfExists, frontmatter round-trip (string/number/bool, empty values absent, file round-trip), serialized ordering and rejection recovery, nextSequence (increment, persistence in sequences.json, concurrency) -> W2 fsutil.
2. fsutil RunLock: acquire/release/read, live holder blocks, stale lock replaced and reported, other-host lock throws RunLockHeld -> spec §7.1.
3. git: not-a-repo -> NotAGitRepo; commit returns sha; body; nothing staged -> undefined; excluded path not committed; only-excluded -> undefined; pre-commit hook rejection throws, no commit -> spec §4.3a, §14 W2.
4. task-store: create (id, defaults, file name, Log line), get/not found, update status Log line format, closed-at on done/discarded, patch fields/appendEvidence/appendLog/frame, slug fixity, ordering (order, id), list filters, `commit` field, `uncommitted()` (incl. `none`, closed-at then id ordering) -> spec §4.3, §7.4.
5. note-store: path `notes/<slug>.md`, `# title` format, upsert by slug, index sorted by path, updatedAt from clock -> spec §4.3, §7.5.
6. run-store: create/load/update (updatedAt advance, createdAt kept), not found, writeText/readText -> spec §4.3, §7.2.
7. frame-store: create ids/head, get/update/not found, approach/summary, intent set/clear for all kinds, list, file layout -> spec §4.3, §7.3.
8. escalation-store: create ids/files, get round-trip, answer, open(), not found -> spec §4.3, §7.6.
9. event-log: append adds ts, read order, frame/types filters, concurrent appends -> spec §7.7.

## Files
- anthill-harness/test/fsutil.test.ts
- anthill-harness/test/git.test.ts
- anthill-harness/test/task-store.test.ts
- anthill-harness/test/note-store.test.ts
- anthill-harness/test/run-frame-store.test.ts
- anthill-harness/test/escalation-store.test.ts
- anthill-harness/test/event-log.test.ts

## Recipe
Mode unit: bindings recipe `anthill-harness/` unit: `npm test` in `anthill-harness/`, no arguments (full suite).


## Test results (test-runner)

Result: pass

## Runs
- recipe unit (anthill-harness/): `npm test`, exit code 0, passed 110, failed 0, skipped 0
- typecheck (acceptance line 2): `npm run typecheck`, exit code 0

## Acceptance checks (test-runner, test-report.md)
- line 1: pending (owner controller). Reason: interface conformance and the §3/§4 import rules are a review judgment; no command shows them. Partial check: all eight implementation files §14 lists for W2/W3 exist (src/core/fsutil.ts, src/core/git.ts, src/core/store/{task,note,run,frame,escalation}-store.ts, src/core/store/event-log.ts), and their imports resolve only to core modules, the `config.ts` type, and the `yaml` / node built-ins.
- line 2: passed. command: `npm test` and `npm run typecheck` (in anthill-harness/), exit code 0 and 0. cases: 1, 2, 3, 4, 5, 6, 7, 8, 9. tail: `ℹ tests 110`, `ℹ pass 110`, `ℹ fail 0`; typecheck ran `tsc --noEmit` with no diagnostics, exit 0.

## Commits
From api.md:
831e084
From tests.md:
See git log, `ANT-76: tests for W2, W3 stores` on task-loop-ANT-76.

## Log
- 2026-12-20T22:55:53Z new by worker:01dcc8f6
- 2026-12-20T22:55:54Z reporter: worker → supervisor
- 2026-12-20T22:56:07Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:07Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:07Z plan test=unit acceptance by worker:01dcc8f6
- 2026-12-20T23:02:38Z claim (from new) by task-loop:ANT-76 (session 01dcc8f6…)
- 2026-12-20T23:02:47Z stage explore by task-loop:ANT-76
- 2026-12-20T23:03:12Z stage implement by task-loop:ANT-76
- 2026-12-20T23:04:53Z stage write-tests by task-loop:ANT-76
- 2026-12-20T23:06:57Z stage run-tests by task-loop:ANT-76
- 2026-12-20T23:07:40Z stage deliver by task-loop:ANT-76
- 2026-12-20T23:07:40Z deliver by task-loop:ANT-76
- 2026-12-20T23:09:10Z close --reject by worker:01dcc8f6: Section parser splits on any '## ' line, truncating descriptions/acceptance (task-store.ts:83, escalation-store.ts:23); see scratchpad/2026-12-21-ant76-conformance.md
- 2026-12-20T23:09:10Z work --clear api by worker:01dcc8f6
- 2026-12-20T23:09:10Z work --clear tests by worker:01dcc8f6
- 2026-12-20T23:09:10Z work --clear test-report by worker:01dcc8f6
- 2026-12-20T23:09:22Z stage implement by task-loop:ANT-76
- 2026-12-20T23:10:20Z stage write-tests by task-loop:ANT-76
- 2026-12-20T23:10:59Z stage run-tests by task-loop:ANT-76
- 2026-12-20T23:11:43Z stage deliver by task-loop:ANT-76
- 2026-12-20T23:11:43Z deliver by task-loop:ANT-76
- 2026-12-20T23:11:43Z close --done by worker:01dcc8f6: W2/W3 built; 119 tests pass; review blocker (section parsing) and 3 minors fixed with regression tests

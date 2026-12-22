---
title: 'Harness questions mode: the row (lateral movement: alternatives and parts)'
value: Gives a frame a way to weigh approaches before designing and to cut large work into pieces it can judge one at a time
status: done
dispatch: proposed
priority: normal
reporter: worker
research: none
spec: full
test: [unit]
created-at: "2026-12-22T16:19:52Z"
claimed-at: "2026-12-22T16:19:54Z"
claimed-by: task-loop:ANT-113
session: 0fac7fbb-89ec-4546-99ce-720fd3dfc345
delivered-at: "2026-12-22T17:10:33Z"
closed-at: "2026-12-22T23:39:03Z"
---

## Description
Build the row, the concept for lateral movement added to anthill-harness/CONCEPTS.md §2 and §3 on 2026-12-22 (decision 12 in DESCENT_SPEC.md §7; user direction of the same day). Observed in three live runs (anthill-harness/analysis/2026-12-22-perf2-revised-mode.md, 2026-12-22-factory-accept1.md): once a questions-mode frame knows what to build it hands the whole of it to one child (factory-accept1: one opus child, 62 minutes, $3.37, 176k tokens), descents after the first answer are work orders worded as questions, and the root fixes one reading of the goal and one design in its first frame without laying alternatives side by side. Wanted: a questions-mode frame may hold a row, a fourth optional part of its stated frame: kind alternatives or parts, a short list of named items each with a status, at most one row per frame. A descent can name the row item it is for; such a child is given the item as its work (it need not be worded as a question). The answer of an item's child says how far it moved the parent's want and points to something the parent can look at. After each return the frame restates as today and its restatement carries the row forward, changed or dropped. line.md and metrics show the row and what happened to it. The prompt (src/core/engine/prompts.ts, questionsSystem) teaches the row and the shape-of-the-problem instruction of CONCEPTS.md §3 in the words of CONCEPTS.md. The engine stays serial; several items at once are out of scope (ANT-109).

## Acceptance
- A questions-mode frame can state a row of kind alternatives or parts with named items and statuses; a second row at once is refused; a later state without the row records it as dropped. Covered by unit tests.
- `descend` with `item` opens a child whose head shows that item as its work, the parent's want and the names of the other items; an unknown item or a frame without a row is refused.
- The answer of an item's child requires `toward`; the parent's next cycle shows it; the parent must restate before descending again, as today.
- line.md shows the row in each state and marks a changed or dropped row; metrics report rows by kind, items done and dropped, rows dropped before completion.
- The questions prompt explains the row, how it differs from a plan, and the shape-of-the-problem instruction, using the terms of CONCEPTS.md; with `lead.row: false` the row is absent from tools and prompt.
- `lead.mode: "plan"` behaviour is unchanged; `npm test` and `npm run typecheck` pass on Node 24; DECISIONS.md and HARNESS_SPEC.md §6.1b describe the row.
- [controller] In a live run a frame lays out a row and restates after an item returns.

## Triage

## Plan

## Evidence
**2026-12-22T17:10:33Z** — task-loop:ANT-113
.anthill/backlog/work/ANT-113/evidence.md: tests pass, acceptance 6 passed, 1 pending (controller: 1)
# Evidence — ANT-113

Path: tested

## Build gate (implementer, api.md)
`cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck`: exit 2, only because the existing test file test/descent.test.ts (lines 597, 601, 602) calls `questionsSystem` without the new required `row` option. All other files compile.

## Compile gate (test-writer, tests.md)
`cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck` -> exit 0 (tsc --noEmit, no output).

## Tests (test-writer, tests.md)
## Cases
Unit, test/descent.test.ts (tool, render, log level):
1. config: lead.row defaults true, 'yes' rejected, old snapshot gets true -> spec Tests 1, Acceptance (config).
2. validateRow constants; refusals 1-7 (non-object, kind, item count, names, statuses/chosen, second row naming open items, same-kind removal) and the kind switch allowed with no open item; normalisation -> Acceptance 1.
3. renderRow, rowCounts -> Acceptance 4 (row display, state event counts).
4. state: row stored, "laid out", "changed", second row refused with state unchanged, removal refused, later state without row drops it ("row dropped (no row given)"), lead.row false schema lacks row and ignores a passed row -> Acceptance 1, 5.
5. descend: item refused without a row / unknown / dropped; accepted intent has name, kind, want, others; no-item descent unchanged; restate gate still refuses; schema item only with lead.row; description says findings in its answer -> Acceptance 2, 3, read-only line.
6. answer: item child without (or blank) toward refused, with it recorded; non-item child unchanged; lead.row false no toward key; read-only frame over cap gets merge message without report.md; renderAnswer shows toward -> Acceptance 3.
7. renderDescentHead with item: Your work, want it serves, other names, toward instruction, alternatives-only "may take another", read-only "cannot write files" -> Acceptance 2, read-only line.
8. renderQuestionsCycle: row lines, Restate row hint only with a row, item child's answer "for item" and "Toward the want" -> Acceptance 3, 4.
9. line log: laid out, changed, dropped (open items / no open item), kind change counts as laid out, Item on descent, "for item" and Toward on return -> Acceptance 4.
10. questionsSystem row true/false text, no retired labels -> Acceptance 5.
Unit, test/descent-engine.test.ts (engine):
11. root lays out row, item child refused without toward then answers with it, parent's cycle shows Toward and the row hint, second descent refused before state, row changed then dropped; line.md marks; metrics rows.alternatives 1, droppedBeforeCompletion 1, itemDescents 1, formatMetrics rows: line -> Acceptance 1-4.
12. parts row finished: items done 2, none dropped before completion -> Acceptance 4.
13. run without rows prints no rows: line -> Metrics spec.
14. lead.row false: tools lack row/item/toward, prompt lacks row; default has them -> Acceptance 5.
Changed: engine test l.109 drops `way` from the forbidden system-prompt labels (spec Tests, Changed). Broken tests repaired: questionsSystem calls in descent.test.ts gain `row: false` (compilation only; no assertion changed).

## Files
- anthill-harness/test/descent.test.ts
- anthill-harness/test/descent-engine.test.ts

## Recipe
unit: `anthill-harness/` `PATH="$HOME/.local/node/current/bin:$PATH" npm test`, no arguments (runs in full).


## Test results (test-runner)

Result: pass

## Runs

| recipe | command | exit code | passed | failed | skipped |
|---|---|---|---|---|---|
| unit | `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm test` (Node v24.24.0) | 0 | 923 | 0 | 2 |

Totals: 925 tests, 923 pass, 0 fail, 2 skipped. Typecheck (`cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck`, Node v24.24.0): exit 0.

## Acceptance checks (test-runner, test-report.md)

1. Wording: A questions-mode frame can state a row of kind alternatives or parts with named items and statuses; a second row at once is refused; a later state without the row records it as dropped. Covered by unit tests.
   - status: passed
   - command: `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run)
   - exit code: 0
   - cases: 2, 4, 11
   - tail:
    ℹ pass 923
    ℹ fail 0
    ℹ cancelled 0
    ℹ skipped 2
    ℹ todo 0
    ℹ duration_ms 9442.987958
2. Wording: `descend` with `item` opens a child whose head shows that item as its work, the parent's want and the names of the other items; an unknown item or a frame without a row is refused.
   - status: passed
   - command: `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run)
   - exit code: 0
   - cases: 5, 7, 11
   - tail:
    ℹ pass 923
    ℹ fail 0
    ℹ cancelled 0
    ℹ skipped 2
    ℹ todo 0
    ℹ duration_ms 9442.987958
3. Wording: The answer of an item's child requires `toward`; the parent's next cycle shows it; the parent must restate before descending again, as today.
   - status: passed
   - command: `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run)
   - exit code: 0
   - cases: 5, 6, 8, 11
   - tail:
    ℹ pass 923
    ℹ fail 0
    ℹ cancelled 0
    ℹ skipped 2
    ℹ todo 0
    ℹ duration_ms 9442.987958
4. Wording: line.md shows the row in each state and marks a changed or dropped row; metrics report rows by kind, items done and dropped, rows dropped before completion.
   - status: passed
   - command: `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run)
   - exit code: 0
   - cases: 3, 8, 9, 11, 12
   - tail:
    ℹ pass 923
    ℹ fail 0
    ℹ cancelled 0
    ℹ skipped 2
    ℹ todo 0
    ℹ duration_ms 9442.987958
5. Wording: The questions prompt explains the row, how it differs from a plan, and the shape-of-the-problem instruction, using the terms of CONCEPTS.md; with `lead.row: false` the row is absent from tools and prompt.
   - status: passed
   - command: `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run)
   - exit code: 0
   - cases: 4, 10, 14
   - tail:
    ℹ pass 923
    ℹ fail 0
    ℹ cancelled 0
    ℹ skipped 2
    ℹ todo 0
    ℹ duration_ms 9442.987958
6. Wording: `lead.mode: "plan"` behaviour is unchanged; `npm test` and `npm run typecheck` pass on Node 24; DECISIONS.md and HARNESS_SPEC.md §6.1b describe the row.
   - status: passed
   - command: `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run, exit 0); `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck` (exit 0); doc check: DECISIONS.md D15 and HARNESS_SPEC.md §6.1b ("The row") present
   - exit code: 0
   - cases: none named in tests.md (covered by the recipe run exit 0 and the typecheck exit 0)
   - tail:
    ℹ pass 923
    ℹ fail 0
    ℹ cancelled 0
    ℹ skipped 2
    ℹ todo 0
    ℹ duration_ms 9442.987958
7. Wording: [controller] In a live run a frame lays out a row and restates after an item returns.
   - status: pending
   - owner: controller
   - reason: tagged [controller]; not run by the test-runner.

## Commits (from api.md and tests.md)

api.md:
9dad9b0

tests.md:
071fc74
6afce5b (fix round 2: cases 11 and 12 put consecutive state calls in one turns script)

## Log
- 2026-12-22T16:19:52Z new by worker:0fac7fbb
- 2026-12-22T16:19:52Z plan research=none spec=full test=unit acceptance by worker:0fac7fbb
- 2026-12-22T16:19:54Z claim (from new) by task-loop:ANT-113 (session 0fac7fbb…)
- 2026-12-22T16:20:11Z stage explore by task-loop:ANT-113
- 2026-12-22T16:20:47Z stage spec by task-loop:ANT-113
- 2026-12-22T16:25:29Z stage implement by task-loop:ANT-113
- 2026-12-22T16:28:18Z stage write-tests by task-loop:ANT-113
- 2026-12-22T16:30:29Z stage run-tests by task-loop:ANT-113
- 2026-12-22T16:32:22Z stage implement by task-loop:ANT-113
- 2026-12-22T16:36:55Z stage write-tests by task-loop:ANT-113
- 2026-12-22T16:37:28Z stage run-tests by task-loop:ANT-113
- 2026-12-22T17:10:33Z stage deliver by task-loop:ANT-113
- 2026-12-22T17:10:33Z deliver by task-loop:ANT-113
- 2026-12-22T23:39:03Z close --done by worker:3ff2cb20: Built and merged; controller line met by live run portal-see1: root laid out a row (parts, 4 items), restated after each return, added a fifth (line.md)

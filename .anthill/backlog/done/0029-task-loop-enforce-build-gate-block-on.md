---
title: 'Task loop: enforce build gate, block on unfinished waves, spec size budget'
summary: 'task-loop: enforce build gate, block on unfinished waves, spec line budget'
value: No silently partial implementations; later stages read smaller specs, cutting tokens per stage and per fix round
workstream: framework
status: done
dispatch: approved
disposition: interactive
priority: normal
reporter: supervisor
change-type: contract-edit
risk: reversible
verify: cd anthill-claude && node --test tests/
source: battlehounds task-loop trial 2026-11-30
created-at: "2026-11-30T08:15:02Z"
triaged-at: "2026-11-30T08:34:30Z"
claimed-at: "2026-11-30T09:18:14Z"
claimed-by: task-loop:ANT-29
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T09:24:50Z"
closed-at: "2026-11-30T09:25:34Z"
---

## Description
Three stage-completion gaps in anthill-claude/workflows/task-loop.js:
1. Implementer build gate not enforced: run() never checks buildGate.exitCode (BH-183 continued at exit 1 with 17 test-file errors). Non-zero exit blocks, except breakage confined to test files that the implementer lists in api.md; that goes to the test-writer.
2. Unfinished spec waves are returned as `followups` (BH-182: docs wave and test-support wave). A relaunch then sees the api slot filled and skips them forever. The implementer must return blocked "incomplete: <waves>" without writing api.md; followups are for out-of-scope discoveries only.
3. No spec size budget: specs of 680-750 lines are re-read by every later stage and each fix round, and one implementer context could not carry six waves. Give the spec-writer a line budget (e.g. 300); above it, split into per-wave spec files or escalate to split the item.

## Acceptance
Revised by design review (.anthill/supervisor/scratchpad/2026-11-30-task-loop-redesign.md §P5–P7, C3, C6): structured fields over prose, continuation over a block, layout over a line limit.
- Build gate: the implementer return carries `brokenTests: string[]` (test files its change broke at compile). `run()` checks `buildGate.exitCode`: non-zero with empty `brokenTests` → blocked naming the gate; non-zero with non-empty `brokenTests` → the test-writer runs next (first pass and fix rounds alike), and its contract permits repairing compile breakage in exactly those files without changing assertions.
- Waves: the implementer may return `partial` with `remaining: [wave ids]` after committing the completed waves and recording progress in api.md; the script then runs a fresh implementer for `remaining` (at most 2 continuations per run), after which unfinished waves return blocked `incomplete: <waves>` and the api slot stays empty. `followups` are for out-of-scope discoveries only.
- Spec layout: a full spec is a core (Goal, Design summary, Waves index with one line per wave, Acceptance, How to verify; ≤ ~150 lines) followed by one section per wave. Every spec reader (implementer, test-writer, classify, reviewer) reads the core, lists headings (`grep -n '^#'`), and reads only the sections it needs; each implementer call names its waves. The brief spec keeps its 10–30 line range.
- docs/specs/spec-task-loop.md states all of the above, self-contained.
- tests/task-loop.spec.mjs covers: exit 1 with empty brokenTests blocks; non-empty brokenTests routes to the test-writer (first pass and fix round); `partial` continuation runs a fresh implementer and blocks after the bound; spec layout and selective-reading contract text.
- `node --test tests/` and `claude plugin test .` pass in anthill-claude/; `claude plugin validate .` exit 0; CHANGELOG.md has an Unreleased entry.

## Triage
User mission 2026-11-30.

## Evidence
**2026-11-30T09:24:50Z** — task-loop:ANT-29
.anthill/backlog/work/ANT-29/test-report.md: build exit 0, tests pass (node 288/288, plugin 29/29), acceptance checks 4/4 passed
# Evidence — ANT-29

Path: tested

## Build gate (implementer, api.md)
`claude plugin validate .` (in anthill-claude/), exit 0: "Validation passed with warnings".

Fix round 1: the three files were re-saved with LF endings (git ls-files --eol shows w/lf); contents unchanged, no new commit. Re-run: `claude plugin validate .` exit 0 ("Validation passed with warnings").

## Compile gate (test-writer, tests.md)
- `node --check tests/task-loop.spec.mjs` exit 0; `claude plugin validate .` exit 0: "Validation passed with warnings"

## Test results (test-runner: your own Result line and Runs section)
Result: pass

### Runs
- unit: `node --test tests/` (anthill-claude/), exit 0, passed 288, failed 0, skipped 0 (tests 288)
- unit: `claude plugin test .` (anthill-claude/), exit 0, passed 29, failed 0, skipped 0

## Acceptance checks (test-runner, test-report.md)
- check: `node --test tests/` and `claude plugin test .` pass in anthill-claude/ (plus tests/task-loop.spec.mjs ANT-29 coverage); command: recorded from the recipe runs above; node exit 0 (pass), plugin test exit 0 (pass); the ANT-29 test cases appear as passing in the node run (last lines of ## Output)
- check: `claude plugin validate .` exit 0; command: `claude plugin validate .` (anthill-claude/); exitCode 0; passed; tail: "✔ Validation passed with warnings"
- check: CHANGELOG.md has an Unreleased entry; command: `grep -n "Unreleased" CHANGELOG.md`; exitCode 0; passed; tail: "3:## Unreleased" and "5:- task-loop (ANT-29): the implementer build gate is enforced. ..."
- check: docs/specs/spec-task-loop.md states the contract (build gate, partial continuation, spec layout, self-contained); command: `grep -n -e brokenTests -e "incomplete:" -e "## Wave" -e "How to verify" docs/specs/spec-task-loop.md`; exitCode 0; passed; tail: lines 261, 262, 275, 565, 567, 569, 582, 736

## Commits (from api.md and tests.md)
From api.md:
see git log on branch task-loop-ANT-29 (commit "ANT-29: enforce implementer build gate ...")

From tests.md:
- ANT-29: tests for implementer build gate, brokenTests routing, partial continuation, spec layout

## Log
- 2026-11-30T08:15:02Z new by worker:676b3663
- 2026-11-30T08:34:30Z triage → framework by worker:89d60455
- 2026-11-30T08:34:30Z approve by worker:89d60455
- 2026-11-30T09:18:14Z claim by task-loop:ANT-29 (session 89d60455…)
- 2026-11-30T09:18:14Z stage plan by task-loop:ANT-29
- 2026-11-30T09:18:24Z stage spec by task-loop:ANT-29
- 2026-11-30T09:18:29Z stage explore by task-loop:ANT-29
- 2026-11-30T09:18:55Z stage implement by task-loop:ANT-29
- 2026-11-30T09:20:27Z stage write-tests by task-loop:ANT-29
- 2026-11-30T09:21:52Z stage run-tests by task-loop:ANT-29
- 2026-11-30T09:23:23Z stage implement by task-loop:ANT-29
- 2026-11-30T09:23:45Z stage run-tests by task-loop:ANT-29
- 2026-11-30T09:24:49Z stage deliver by task-loop:ANT-29
- 2026-11-30T09:24:50Z deliver by task-loop:ANT-29
- 2026-11-30T09:25:34Z close --done by worker:89d60455: buildGate exit enforced with brokenTests -> test-writer; partial continuation (max 2) then blocked incomplete; spec core + per-wave layout with selective reading; node 288/0 plugin 29/0; merged

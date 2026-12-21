---
title: 'Harness: judge steps on evidence (diff stat, executable criteria), optional auto-accept'
value: Stops rubber-stamped steps; saves a judge request when checks pass
status: done
dispatch: proposed
priority: high
reporter: supervisor
research: none
spec: full
test: [unit]
source: anthill-harness/DECISIONS.md
hint: cli
created-at: "2026-12-21T08:48:50Z"
claimed-at: "2026-12-21T08:49:27Z"
claimed-by: task-loop:ANT-91
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T09:11:36Z"
closed-at: "2026-12-21T09:13:16Z"
---

## Description
Decision D3 in anthill-harness/DECISIONS.md (user approved 2026-12-21). Today `judge_step` (HARNESS_SPEC.md, judging) shows the parent only the child's own summary and assessment, which invites rubber-stamping (demo run 3 committed bundled tasks before any judgment). Change: push_step criteria may carry a check command each; when a step pops, the harness runs the commands in the workdir and shows the judge the diff stat since the step began, each command's exit code and output tail, and the child's summary. Optional auto-accept (config switch, default off): when every criterion has a command written by the parent, all pass, and the child did not edit files the command depends on (at least: no change to test files or the command's script paths named in the criterion), the harness accepts without a judge model call and records that in the event log. Record the evidence shown to the judge in the run directory. Update DECISIONS.md D3 to "in force" with the switch name.

## Acceptance
- `push_step` criteria may each carry a check command. When a step pops, the harness runs each command in the workdir (timeout from config) and gives the judge, in the pop message, the diff stat since the step began, each command's exit code and output tail, and the child's summary; the same evidence is written to a file in the run directory and referenced by an event.
- With config `judge.autoAccept` true (default false), a step whose criteria all carry parent-written commands that all pass, and whose diff touches none of the paths those commands name, is accepted by the harness without a judge model call; the event log records the auto-accept and the task is committed as on a model accept. Otherwise the judge is asked as before.
- HARNESS_SPEC.md describes the evidence, the auto-accept rule and the switch, and anthill-harness/DECISIONS.md D3 is marked in force with the switch name.
- `npm run typecheck` exits 0 and `npm test` passes in `anthill-harness/`, with tests for evidence collection (diff stat, command output, timeout), the pop message content, auto-accept on and off, and the refusal to auto-accept when the diff touches a path a command names.
- [controller] The demo plan or a small live run shows the evidence block in a pop message and its file in the run directory.

## Triage

## Plan

## Evidence
**2026-12-21T09:11:36Z** — task-loop:ANT-91
.anthill/backlog/work/ANT-91/evidence.md: tests pass, acceptance 4 passed, 1 pending (controller: 1)
# Evidence — ANT-91

Path: tested

## Build gate

Command: `cd anthill-harness && npm run typecheck`
Exit code: 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Compile gate

Command: `cd anthill-harness && npm run typecheck`
Exit code: 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Tests (test-writer, tests.md)

## Cases

Unit mode, `anthill-harness/test/`. Commands in tests are `node <file>.js` scripts in temp workdirs.

`evidence.test.ts` (new)
1. runCheck exit 0: stdout in tail and log -> Acceptance 1 (command output).
2. runCheck exit 1, stderr captured -> Acceptance 1.
3. runCheck cwd, `CI=1`, stdin closed -> spec Design (edge cases).
4. runCheck tail capped to `outputTailChars` with `…` prefix, log keeps more -> spec Tests, Acceptance 4 (command output).
5. runCheck short output has no ellipsis; log capped at `CHECK_LOG_MAX_BYTES` -> spec W1.
6. runCheck timeout kills a long node process, `timedOut` within seconds -> Acceptance 1 (timeout), Acceptance 4.
7. runCheck nonexistent command fails -> spec Tests.
8. commandPaths: existing paths kept; flags, missing tokens dropped; `./`, `\`, `-x=value`, de-dup; absolute inside workdir relativised, outside dropped; no paths -> spec W1.
9. isGuarded: exact file, directory prefix (not a sibling prefix), glob entry, command token, default patterns -> Acceptance 2 and 4 (refusal on touched path).
10. decideAutoAccept: off; accepted; refusals for outcome partial, plain criteria, item without check, diff unavailable, failing check, timeout, guarded path, test-pattern file, declared `paths` -> Acceptance 2, 4 (auto-accept on and off, refusal).
11. renderEvidence: diff cap with `+K more files`, exit codes, tails, criterion first line, auto-accept line, no changes, unavailable, no checks -> Acceptance 1, 4 (diff stat, pop message content).
12. collectEvidence: diff since baseline, check results, `check-1.log`, `onCheck`; no baseline / Git without `diffTrees` -> unavailable diff, checks still run -> Acceptance 1, 4.

`git.test.ts`
13. snapshot captures modified and untracked, skips gitignored and excluded paths -> spec W1 git.
14. snapshot leaves status, real index, HEAD unchanged -> spec W1 git.
15. snapshot in an empty repository -> spec edge cases.
16. diffTrees stat and files incl. new untracked file; commit between snapshots; equal trees empty; workdir below repo root relative paths; unknown tree throws -> Acceptance 1 (diff stat), spec edge cases.

`config.test.ts`
17. judge defaults; withDefaults fills judge; `shell: []`, unknown keys, non-positive numbers rejected; partial judge merges from file -> spec Config.

`tools.test.ts`
18. push_step array criteria record rendered `criteria` and `items`; `renderCriteria` format; plain string records no `items`; more checks than `judge.maxChecks` -> error `too many checks: 3, max 2` -> Acceptance 1, spec Tests.
19. applyVerdict with `by: 'harness'` (verdict by, gate cleared, task done, judge event by); model judge_step has no `by` -> Acceptance 2.

`render.test.ts`
20. pop case appends evidence file text after Files; missing file text; no evidence adds nothing; harness verdict adds the auto-accept line and no Judge-first line; model verdict adds none -> Acceptance 1, 4 (pop message content).

`metrics.test.ts`
21. judging counts from `check`, `evidence`, `auto_accept`, `auto_accept_refused`, `judge` events; zeros without them; `autoAccept` from config snapshot; `summaryLine` and text report carry `judging` -> spec W3.

`status.test.ts`
22. auto-accepted step shows `accept (harness)` in buildStatus and the report frame table -> spec W3.

`stack-engine.test.ts` (real git repo; fake Git for case 29)
23. Pop message to the parent holds the evidence block (diff stat naming `a.txt`, `exit 0`, command, output); `evidence.md`, `evidence.json`, `check-1.log` exist; `check` and `evidence` events name the path; push event has `baseline` -> Acceptance 1, 4.
24. Failing check shows `[fail] exit 1` and its tail -> Acceptance 1, 4.
25. `autoAccept` on: no judge_step in the parent script, `auto_accept` and `judge {by:'harness'}` events, task done and committed before the parent's next cycle, message says "Accepted by the harness" -> Acceptance 2, 4.
26. `autoAccept` off: awaitingVerdict set, push_step refused until judge_step, no `auto_accept*` events, model verdict has no `by` -> Acceptance 2, 4.
27. `autoAccept` on, failing check: `auto_accept_refused` naming the failed check, judge asked -> Acceptance 2.
28. `autoAccept` on, child edits the file the check names: `auto_accept_refused` naming `check.js` -> Acceptance 2, 4.
29. Plain-string criteria with the switch on: refused (`criteria without checks`), diff-only evidence still written; Git without snapshot: diff unavailable, check still runs, refused -> Acceptance 2, spec edge cases.

## Files

- anthill-harness/test/evidence.test.ts (new)
- anthill-harness/test/git.test.ts
- anthill-harness/test/config.test.ts
- anthill-harness/test/tools.test.ts
- anthill-harness/test/render.test.ts
- anthill-harness/test/metrics.test.ts
- anthill-harness/test/status.test.ts
- anthill-harness/test/stack-engine.test.ts

## Recipe

Mode: unit. Bindings recipe `unit` for `anthill-harness/`: `npm test` (runs in full, no arguments). No live tests.

## Test results (test-runner)

Result: pass

## Runs

| Recipe | Command | Exit code | Passed | Failed | Skipped |
|---|---|---|---|---|---|
| unit | `cd anthill-harness && npm test` | 0 | 634 | 0 | 1 |
| compile gate | `cd anthill-harness && npm run typecheck` | 0 | - | - | - |

## Acceptance checks

1. passed. Command: `cd anthill-harness && npm test` (recipe run). Exit code 0. Cases: 1, 2, 6, 11, 12, 16, 18, 20, 23, 24 all passed.
2. passed. Command: `cd anthill-harness && npm test` (recipe run). Exit code 0. Cases: 9, 10, 19, 25, 26, 27, 28, 29 all passed.
3. passed. Command: `grep -q "judge.autoAccept" anthill-harness/HARNESS_SPEC.md && grep -q "In force: (b), and (c) behind the switch \`judge.autoAccept\`" anthill-harness/DECISIONS.md`. Exit code 0. Tail: (no output).
4. passed. Command: `cd anthill-harness && npm run typecheck && npm test`. Exit code 0 (typecheck 0, npm test 0). Cases: 1-29 covering run, all passed.
5. pending. Owner: controller. Reason: [controller] line; live demo or small live run, not run by the test runner.

## Commits

- 44a1dde
- 77a9061
- cc61002

## Commits

- 0dde1b5
- 06c6189 (fix round 2: case 23 reads push event [0])

## Log
- 2026-12-21T08:48:50Z new by worker:01dcc8f6
- 2026-12-21T08:49:27Z plan research=none spec=full test=unit acceptance by worker:01dcc8f6
- 2026-12-21T08:49:27Z attach context anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-21T08:49:27Z claim (from new) by task-loop:ANT-91 (session 01dcc8f6…)
- 2026-12-21T08:49:39Z stage spec by task-loop:ANT-91
- 2026-12-21T08:55:15Z stage implement by task-loop:ANT-91
- 2026-12-21T09:00:41Z stage write-tests by task-loop:ANT-91
- 2026-12-21T09:04:59Z stage run-tests by task-loop:ANT-91
- 2026-12-21T09:06:36Z stage implement by task-loop:ANT-91
- 2026-12-21T09:07:47Z stage run-tests by task-loop:ANT-91
- 2026-12-21T09:09:31Z stage write-tests by task-loop:ANT-91
- 2026-12-21T09:09:54Z stage run-tests by task-loop:ANT-91
- 2026-12-21T09:11:36Z stage deliver by task-loop:ANT-91
- 2026-12-21T09:11:36Z deliver by task-loop:ANT-91
- 2026-12-21T09:13:16Z close --done by worker:01dcc8f6: Delivered; controller live check: parent attached commands to 3/4 criteria, harness ran them, evidence/F-0003/evidence.md (diff stat, outputs) shown to judge, accepted; evidence event logged

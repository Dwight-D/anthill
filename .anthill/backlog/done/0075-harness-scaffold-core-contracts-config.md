---
title: 'Harness: scaffold, core contracts, config'
summary: Implement HARNESS_SPEC.md waves W0, W1, W4
value: Delivers waves W0, W1, W4 of the context-stack harness (ANT-74)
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
claimed-at: "2026-12-20T22:56:25Z"
claimed-by: task-loop:ANT-75
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-20T23:01:32Z"
closed-at: "2026-12-20T23:02:29Z"
---

## Description
Part of ANT-74 (context-stack agent harness, TypeScript, `anthill-harness/`). The build contract is `anthill-harness/HARNESS_SPEC.md`; this item implements build waves W0, W1, W4 from its §14 table: the implementation files listed for those waves, to the interfaces, formats and behaviour the spec defines (§3 module layout and import rules, §4 interfaces, and the sections each wave touches), and the tests listed for those waves. W0 is the package scaffold; W1 the provider-neutral core contracts plus the import-isolation test; W4 configuration.
Gates: `npm run typecheck` and `npm test` in `anthill-harness/` (see .anthill/task-loop/bindings.md).

## Acceptance
- Every implementation file HARNESS_SPEC.md §14 lists for waves W0, W1, W4 exists and follows the spec's interfaces and module import rules (§3, §4).
- Every test §14 lists for waves W0, W1, W4 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
- The isolation test fails when a file outside src/providers/claude/ imports @anthropic-ai/claude-agent-sdk.

## Triage

## Plan

## Evidence
**2026-12-20T23:01:32Z** — task-loop:ANT-75
.anthill/backlog/work/ANT-75/evidence.md: tests pass, acceptance 2 passed, 1 pending (controller: 1), untagged pending lines: 1
# Evidence — ANT-75

Path: tested

## Build gate (implementer, api.md)

`npm run typecheck` in `anthill-harness/` — exit 0 (`tsc --noEmit`, no output).

## Compile gate (test-writer, tests.md)

- Command: `npm run typecheck` in anthill-harness/
- Exit code: 0
- Output: `> tsc --noEmit` (no errors)

## Tests (test-writer, tests.md)

## Cases
1. tokens: estimateTokens = ceil(len/4), empty = 0 -> spec §8; W1 tokens test
2. tokens: truncateToTokens returns first maxTokens*4 chars, unchanged when short, 0 -> '' -> spec §8; api.md
3. ids: formatId zero-pads (F-0001) -> spec §3.1 ids; W1 ids test
4. ids: Sequence starts at 0001, increments, `current`, start offset, instances independent -> W1
5. ids: slugify kebab, trims dashes, `untitled` fallback, max length -> W1
6. clock: fixedClock constant/step/Date start, systemClock, isoSeconds no ms -> W1
7. ids: runId = YYYYMMDD-HHMMSS-<first 5 words slug> UTC; empty goal -> untitled -> W1
8. isolation: real src tree has no violations of §3 import rules -> Acceptance 1
9. isolation: SDK import outside src/providers/claude/ (core, app, fake provider, config; static, dynamic, require, bare) is detected; inside claude/ allowed -> Acceptance 3
10. isolation: core importing @anthropic-ai/* or providers/* detected; providers may import only core/provider and core/tokens; app.ts may import all -> §3 rules
11. config: defaults equal spec §12 values; DEFAULT_CONFIG == loaded defaults -> W4 defaults
12. config: layering defaults < workdir file < configFile < flags, nested merge; mergeConfig semantics, no mutation -> W4 layering
13. config: unknown top-level/nested key, wrong types, bad provider enum (fake accepted) -> ConfigError -> W4 unknown key
14. config: unreadable file, invalid JSON -> ConfigError
15. config: softRatio >= hardRatio -> ConfigError
16. config: headroom rule cap - floor(cap*hardRatio) >= maxToolResultTokens + 8000 (boundary 280000 ok / 279990 fail), follows maxToolResultTokens, delegateCap not checked -> W4 headroom, §8

## Files
- anthill-harness/test/tokens.test.ts
- anthill-harness/test/ids.test.ts
- anthill-harness/test/isolation.test.ts
- anthill-harness/test/config.test.ts

## Recipe
- Mode: unit
- anthill-harness/: `npm test` (runs in full; no arguments)

## Test results (test-runner)

Result: pass

## Runs

- recipe unit, `npm test` (cwd anthill-harness/): exit 0, passed 44, failed 0, skipped 0
- compile gate, `npm run typecheck` (cwd anthill-harness/): exit 0, no errors

## Acceptance checks (test-runner, test-report.md)

1. pending (owner controller): Every implementation file HARNESS_SPEC.md §14 lists for waves W0, W1, W4 exists and follows the spec's interfaces and module import rules (§3, §4).
   reason: file existence checked (package.json, tsconfig.json, .gitignore, README.md, src/cli.ts, src/config.ts, src/core/{provider,tokens,ids,clock}.ts all present); §3 import rules covered by passing tests 8 and 10; conformance to §4 interfaces is not shown by any command.
2. passed: Every test §14 lists for waves W0, W1, W4 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
   command: `npm test` and `npm run typecheck` (anthill-harness/)
   exit code: 0 and 0
   cases: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16
   tail: `ℹ tests 44` / `ℹ pass 44` / `ℹ fail 0`; typecheck `> tsc --noEmit` with no errors
3. passed: The isolation test fails when a file outside src/providers/claude/ imports @anthropic-ai/claude-agent-sdk.
   command: `npm test` (recipe run, anthill-harness/)
   exit code: 0
   cases: 9
   tail: `✔ rule check: SDK import outside providers/claude is a violation (0.2448ms)`; `✔ rule check: dynamic import and require of the SDK are detected (0.1635ms)`; `ℹ fail 0`

## Commits

From api.md:
9791936

From tests.md:
62812c7

## Log
- 2026-12-20T22:55:53Z new by worker:01dcc8f6
- 2026-12-20T22:55:54Z reporter: worker → supervisor
- 2026-12-20T22:56:07Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:07Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:07Z plan test=unit acceptance by worker:01dcc8f6
- 2026-12-20T22:56:25Z claim (from new) by task-loop:ANT-75 (session 01dcc8f6…)
- 2026-12-20T22:57:32Z stage explore by task-loop:ANT-75
- 2026-12-20T22:57:54Z stage implement by task-loop:ANT-75
- 2026-12-20T22:59:11Z stage write-tests by task-loop:ANT-75
- 2026-12-20T23:00:27Z stage run-tests by task-loop:ANT-75
- 2026-12-20T23:01:32Z stage deliver by task-loop:ANT-75
- 2026-12-20T23:01:32Z deliver by task-loop:ANT-75
- 2026-12-20T23:02:29Z close --done by worker:01dcc8f6: W0/W1/W4 built; 44 tests pass; conformance review 0 blocking, 5 minor (scratchpad/2026-12-21-ant75-conformance.md)

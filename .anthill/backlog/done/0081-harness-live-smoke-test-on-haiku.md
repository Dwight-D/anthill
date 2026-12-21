---
title: 'Harness: live smoke test on haiku'
summary: Implement HARNESS_SPEC.md waves W14
value: Delivers waves W14 of the context-stack harness (ANT-74)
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
claimed-at: "2026-12-21T00:34:56Z"
claimed-by: task-loop:ANT-81
session: 01dcc8f6-790c-4203-aae5-773474a31c7a
delivered-at: "2026-12-21T00:38:40Z"
closed-at: "2026-12-21T00:40:15Z"
---

## Description
Part of ANT-74 (context-stack agent harness, TypeScript, `anthill-harness/`). The build contract is `anthill-harness/HARNESS_SPEC.md`; this item implements build waves W14 from its §14 table: the implementation files listed for those waves, to the interfaces, formats and behaviour the spec defines (§3 module layout and import rules, §4 interfaces, and the sections each wave touches), and the tests listed for those waves. Live test on the user's subscription login (HARNESS_LIVE=1, all tiers haiku); fix adapter/engine defects it exposes.
Gates: `npm run typecheck` and `npm test` in `anthill-harness/` (see .anthill/task-loop/bindings.md).

## Acceptance
- [controller] Every implementation file HARNESS_SPEC.md §14 lists for waves W14 exists and follows the spec's interfaces and module import rules (§3, §4).
- Every test §14 lists for waves W14 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
- [controller] `HARNESS_LIVE=1 npm run test:live` passes on the subscription login (no API key in the environment).

## Triage

## Plan

## Evidence
**2026-12-21T00:38:40Z** — task-loop:ANT-81
.anthill/backlog/work/ANT-81/evidence.md: tests pass, acceptance 1 passed, 2 pending (controller: 2)
# Evidence — ANT-81

Path: tested

## Build gate
`npm run typecheck` (in anthill-harness/) — exit 0
```
> tsc --noEmit
```

## Compile gate
`npm run typecheck` (anthill-harness/) — exit 0
```
> tsc --noEmit
```

## Tests (test-writer, tests.md)

## Cases
1. outputGuardHook passes core names (read/shell/grep) for Read/Bash/Grep -> api.md "outputGuardHook" interface; instructions "hooks.ts core tool name".
2. outputGuardHook leaves an unmapped name (mcp__harness__ping) unchanged -> api.md `fromClaudeName(tool_name) ?? tool_name`.
3. buildHooks' matcher hook reports the core name -> api.md outputGuardHook, spec §9.2.
4. Live smoke (skipped unless HARNESS_LIVE=1; all tiers haiku, cap 60000, temp git repo): exit 0, run_end done, capViolations 0, maxContextTokens <= cap, every pop <= cap, no continuation_fallback -> Acceptance 3, W14 integrity.
5. Live: head_turn present, >= 2 step frames, >= 1 delegate -> W14 "head turn + 2 steps + delegate".
6. Live: first usage of the parent after the first pop has cacheRead > 0 -> W14 rewind cache.
7. Live: secret word from step A's brief absent from step B's summary and b.txt -> W14 EXP-3 replay.
- Not covered by a unit test: abort on interrupt (ClaudeRun.interrupt firing ToolContext.signal) and the `debug` callback on captureAnchor failure. Both sit inside ClaudeRun, which calls the SDK `query` directly with no injection seam in api.md; testing them needs the live SDK or an implementation seam.

## Files
- anthill-harness/test/claude-hooks-core-name.test.ts (new)
- anthill-harness/test/live/smoke.live.test.ts (new)

## Recipe
- unit: `npm test` in anthill-harness/ (no arguments).
- live (controller, acceptance 3): `HARNESS_LIVE=1 npm run test:live` in anthill-harness/.

## Test results (test-runner)

Result: pass

## Runs
- recipe unit — `npm test` (anthill-harness/) — exit 0 — passed 404, failed 0, skipped 1 (live smoke, skipped without HARNESS_LIVE=1)

## Acceptance checks
- Line 1 — pending — owner: controller — [controller] Every implementation file HARNESS_SPEC.md §14 lists for waves W14 exists and follows the spec's interfaces and module import rules (§3, §4).
- Line 2 — passed — Every test §14 lists for waves W14 exists and passes under `npm test` in `anthill-harness/`; `npm run typecheck` exits 0.
  - command: `npm test` (exit 0; 404 pass, 0 fail, 1 skipped) and `npm run typecheck` (exit 0)
  - exitCode: 0
  - cases: 1, 2, 3
  - tail (npm test): `ℹ pass 404` / `ℹ fail 0` / `ℹ skipped 1`; typecheck: `> tsc --noEmit`
  - the W14 hook tests ran and passed: "outputGuardHook passes the core tool name", "outputGuardHook passes an unmapped tool name through unchanged", "buildHooks output guard hook reports the core name through its matcher hook".
- Line 3 — pending — owner: controller — [controller] `HARNESS_LIVE=1 npm run test:live` passes on the subscription login (no API key in the environment).

## Commits

From api.md:
4089f00

From tests.md:
See git log: "ANT-81: hook core-name unit tests, live smoke test".

## Log
- 2026-12-20T22:55:53Z new by worker:01dcc8f6
- 2026-12-20T22:55:55Z reporter: worker → supervisor
- 2026-12-20T22:56:08Z attach spec anthill-harness/HARNESS_SPEC.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z attach research .anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md by worker:01dcc8f6
- 2026-12-20T22:56:08Z plan test=unit acceptance by worker:01dcc8f6
- 2026-12-21T00:34:56Z claim (from new) by task-loop:ANT-81 (session 01dcc8f6…)
- 2026-12-21T00:35:09Z stage explore by task-loop:ANT-81
- 2026-12-21T00:35:34Z stage implement by task-loop:ANT-81
- 2026-12-21T00:36:45Z stage write-tests by task-loop:ANT-81
- 2026-12-21T00:37:41Z stage run-tests by task-loop:ANT-81
- 2026-12-21T00:38:39Z stage deliver by task-loop:ANT-81
- 2026-12-21T00:38:40Z deliver by task-loop:ANT-81
- 2026-12-21T00:40:15Z close --done by worker:01dcc8f6: W14 live smoke passes on subscription login (59s, haiku, cap 60k): head turn, 2 steps, delegate, cacheRead>0 after rewind, isolation; init tool check confirms alwaysLoad. Steer/context-probe live checks filed as follow-up.

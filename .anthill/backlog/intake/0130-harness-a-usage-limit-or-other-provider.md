---
title: 'Harness: a usage-limit or other provider error fails the whole run instead of interrupting it resumably'
value: 'A long run survives the account limit: it stops where it is and resumes after the reset, instead of losing its stack and in-flight work'
status: validation
stage: deliver
dispatch: proposed
priority: high
reporter: supervisor
research: none
spec: brief
test: [unit]
hint: bugs
created-at: "2026-12-25T07:52:32Z"
claimed-at: "2026-12-25T07:52:58Z"
claimed-by: task-loop:ANT-130
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
delivered-at: "2026-12-25T07:58:59Z"
---

## Description
Run bh-ui1 (harness ca92be6, provider claude) was live when the account's usage limit was reached at 2026-12-25T02:33Z. The harness treated the provider's refusal as a frame error and failed every frame on the stack in turn, 13 seconds apart, then ended the run as `failed`, phase `finished`:

    cycle_end F-0030 reason=error maxContextTokens=0 requests=1
    pop F-0030 outcome=failed
    cycle_end F-0028 reason=error ...   pop F-0028 outcome=failed
    cycle_end F-0001 reason=error ...   pop F-0001 outcome=failed
    run_end status=failed

(events.jsonl in ~/code/harness-runs/bh-ui1/logs/20261224-221523-goal-md; each failing cycle has one request with zero tokens.) The cause as a usage limit is inferred from timing (the supervising session hit the limit in the same minute); the error text itself is not in the events.

Effect: a run at $31 with a 173k-token frame in the middle of a step could not be resumed (`resume` only takes interrupted or escalated runs); its uncommitted work was left in the work tree and a new run had to be started with a written hand-over.

Expected: a provider error that is not the frame's doing (usage limit, rate limit, auth, network) stops the run as `interrupted, resumable`, like the budget stop does, with the error text recorded in the event, and leaves the stack as it is. Possibly wait and retry when the provider says when the limit resets.

Where: the cycle error path in src/core/engine (cycle_end reason=error -> pop failed), the claude provider's error mapping.

## Acceptance
- A non-throttle provider error (auth, network, unknown text) that is not the frame's doing ends the run as `interrupted` (resumable, exit 4), not `failed`, and no frame on the stack is popped as `failed` because of it.
- The cycle_end/interrupt event for such an error records the provider's error text.
- A usage-limit error text as the Claude provider emits it (is_error result) is classified as throttled (wait/retry, then interrupt past maxWaitSeconds), covered by a test on the Claude result mapping.
- Existing throttle tests and the rest of the harness unit suite still pass.
- [user] A resume of an interrupted-by-provider-error run continues from the preserved stack (checked on a real run).

## Triage

## Plan
**2026-12-25T07:53:45Z** — task-loop:ANT-130
Approach: Extend the engine's cycle error path in stack-engine.ts: after the single retry, a reason=error result that is not frame-caused (provider/auth/network/limit errors, not a rejected resume or frame logic) sets interruptRequested with an event recording the error text, leaving the stack, instead of pop failed. Widen or complement THROTTLE_PATTERN for auth/network text; keep wait-and-retry for limits.
Look at: anthill-harness/src/core/engine/throttle.ts, stack-engine.ts (throttleWait, headTurn, cycle loop, ~653 pop failed), providers/claude/events.ts result(), test/stack-engine.test.ts (~575-620), fake provider script.
Validation: unit (harness npm test with fake provider, deterministic). Add tests: provider error interrupts the run and leaves the stack; Claude result() with usage-limit text maps to a throttled error. No live run.
Open questions: none

## Evidence
**2026-12-25T07:58:59Z** — task-loop:ANT-130
.anthill/backlog/work/ANT-130/evidence.md: tests pass, acceptance 4 passed, 1 pending (user: 1)
# Evidence — ANT-130

Path: tested

## Build gate (implementer, api.md)

npm run typecheck (anthill-harness), exit 0

## Compile gate (test-writer, tests.md)

`npm run typecheck` (anthill-harness), exit 0

Fix round 2: stack-engine kill+resume test got an extra F-0003 approach entry (script exhaustion); full suite 1102 pass, 0 fail.

## Tests (test-writer, tests.md)

## Cases
1. Two consecutive non-throttle provider errors (auth text) on a cycle interrupt the run (status `interrupted`), frame outcome not `failed`, no failed pop, a `cycle_end` event carries `interrupt: true` and the error text -> Acceptance 1, 2.
2. Network error on the head turn (both attempts) interrupts the run, frame not failed -> spec "Same handling in headTurn", Acceptance 1.
3. Claude `result()` mapping: usage-limit `is_error` texts (three variants) give reason `error`, text preserved, `isThrottled` true -> Acceptance 3.
4. Claude `result()` auth error text is not throttled -> Acceptance 3 (negative).
5. Existing throttle tests unchanged -> Acceptance 4.

Note: the existing test "two consecutive provider errors fail the frame" asserted the old behavior (`failed`) that this item reverses; it is replaced by case 1.

## Files

- anthill-harness/test/stack-engine.test.ts
- anthill-harness/test/claude-pure.test.ts
- anthill-harness/test/notify-engine.test.ts (fix round 2: failed-run script now ends the frame with fail_step, not a complete_step the engine does not treat as a pop)

## Recipe

unit: `anthill-harness/` `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (full suite, no arguments).

## Test results (test-runner: your own Result line and Runs section)

Result: pass

## Runs

- unit: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (in `anthill-harness/`, worktree `task-loop-ANT-130`), exit code 0, passed 1102, failed 0, skipped 2

## Acceptance checks (test-runner, test-report.md)


1. passed — A non-throttle provider error (auth, network, unknown text) that is not the frame's doing ends the run as `interrupted` (resumable, exit 4), not `failed`, and no frame on the stack is popped as `failed` because of it.
   - command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run)
   - exit code: 0
   - cases: 1, 2
   - tail: `✔ two consecutive non-throttle provider errors interrupt the run, stack intact, text recorded (ANT-130)` / `✔ a network error on the head turn interrupts the run instead of failing the frame (ANT-130)`
2. passed — The cycle_end/interrupt event for such an error records the provider's error text.
   - command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run)
   - exit code: 0
   - cases: 1
   - tail: `✔ two consecutive non-throttle provider errors interrupt the run, stack intact, text recorded (ANT-130)`
3. passed — A usage-limit error text as the Claude provider emits it (is_error result) is classified as throttled (wait/retry, then interrupt past maxWaitSeconds), covered by a test on the Claude result mapping.
   - command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run)
   - exit code: 0
   - cases: 3, 4
   - tail: `✔ EventMapper: a usage-limit is_error result is classified as throttled (ANT-130)` / `✔ EventMapper: an auth error result is not classified as throttled (ANT-130)`
4. passed — Existing throttle tests and the rest of the harness unit suite still pass.
   - command: `PATH="$HOME/.local/node/current/bin:$PATH" npm test` (recipe run)
   - exit code: 0
   - cases: 5
   - tail: `ℹ tests 1104` / `ℹ pass 1102` / `ℹ fail 0` / `ℹ skipped 2`
5. pending — [user] A resume of an interrupted-by-provider-error run continues from the preserved stack (checked on a real run).
   - owner: user
   - reason: tagged [user]; not run by the test-runner


## Commits (from api.md and tests.md)

34f9457

See git log on task-loop-ANT-130 (path-scoped `ANT-130:` commit).

## Log
- 2026-12-25T07:52:32Z new by worker:46e4689d
- 2026-12-25T07:52:52Z reporter: worker → supervisor
- 2026-12-25T07:52:58Z plan research=none spec=brief test=unit by worker:46e4689d
- 2026-12-25T07:52:58Z claim (from new) by task-loop:ANT-130 (session 46e4689d…)
- 2026-12-25T07:53:09Z stage explore by task-loop:ANT-130
- 2026-12-25T07:53:35Z stage plan by task-loop:ANT-130
- 2026-12-25T07:53:45Z plan note acceptance by task-loop:ANT-130
- 2026-12-25T07:53:45Z stage spec by task-loop:ANT-130
- 2026-12-25T07:53:53Z stage implement by task-loop:ANT-130
- 2026-12-25T07:54:30Z stage write-tests by task-loop:ANT-130
- 2026-12-25T07:55:04Z stage run-tests by task-loop:ANT-130
- 2026-12-25T07:56:10Z stage implement by task-loop:ANT-130
- 2026-12-25T07:56:41Z stage write-tests by task-loop:ANT-130
- 2026-12-25T07:58:08Z stage run-tests by task-loop:ANT-130
- 2026-12-25T07:58:59Z stage deliver by task-loop:ANT-130
- 2026-12-25T07:58:59Z deliver by task-loop:ANT-130

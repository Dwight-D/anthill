---
title: 'Harness: an adapter that runs frames on OpenAI''s agent runtime'
summary: A second model adapter beside the Claude Agent SDK one, selected by config
value: The same harness can be tried with other models, so the method can be told apart from the model
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: needed
spec: full
test: [unit]
hint: framework
created-at: "2026-12-24T14:48:59Z"
claimed-at: "2026-12-24T14:49:07Z"
claimed-by: task-loop:ANT-128
session: 46e4689d-1418-4d4c-bbd8-5383b0d3717a
delivered-at: "2026-12-24T15:29:42Z"
closed-at: "2026-12-24T19:43:56Z"
---

## Description
The user wants to try the context-stack harness (`anthill-harness/`) with OpenAI models (2026-12-24: "write a new adapter for running whatever the chatGPT equivalent is, I want to try the same harness with other models").

Today the harness drives every frame through the Claude Agent SDK with the user's subscription login (never API keys); the files that import `@anthropic-ai/claude-agent-sdk` are the adapter boundary. Wanted: a second adapter behind the same boundary that runs frames on OpenAI's agent runtime, selected by config, with the Claude adapter unchanged and still the default.

To settle by research first (current docs, not memory):
- Which OpenAI runtime is the counterpart of the Claude Agent SDK for this use (the Codex SDK / Codex CLI, or the OpenAI Agents SDK), judged by: built-in file, shell and search tools in a work directory; custom tools supplied by the host (the harness tools `state`, `descend`, `answer`, `fail_step`, `escalate`), e.g. over MCP; resuming or forking a conversation (a child frame starts "from context", i.e. a fork of the parent's conversation, and a frame resumes after its child answers); token usage reporting; a way to stop a run.
- Sign-in: prefer the user's ChatGPT subscription login over an API key, matching the Claude side. If only an API key works, say so plainly; the adapter then reads it from the environment and never from a file in the repo.
- What the harness needs that the OpenAI runtime lacks, and what the adapter does instead (for example: no fork, so "from context" falls back to "from line" with a note in the record).

Constraints:
- A live harness run executes from the main checkout's source: all work happens in the item's worktree.
- Model tiers (`large`, `medium`, …) map to OpenAI model names in config; prices for the cost limit come from config too.
- Unit tests use a fake of the OpenAI runtime, as the existing tests fake the Claude one; no test calls the network.
- HARNESS_SPEC.md gains a section on the adapter boundary and the new adapter; README or CLAUDE.md are not edited (CLAUDE.md is the user's).

## Acceptance
- Config selects the adapter (default: the Claude one); with the default, behaviour and all existing tests are unchanged.
- With the OpenAI adapter selected and a faked runtime, a run reaches `done` through state, descend and answer, with usage and cost recorded from the fake's numbers.
- The harness tools (`state`, `descend`, `answer`, `fail_step`, `escalate`) reach the OpenAI runtime and their refusals come back to the model as tool errors.
- Each harness feature the OpenAI runtime cannot carry is listed in HARNESS_SPEC.md with what the adapter does instead.
- `npm run typecheck` and `npm test` pass in `anthill-harness/`.
- [controller] One short live run on a trivial goal with the OpenAI adapter reaches `done`, or the missing sign-in is reported to the user.

## Triage

## Plan
**2026-12-24T14:49:07Z** — worker:46e4689d
Approach: a second provider under `anthill-harness/src/providers/` behind `src/core/provider.ts`, selected by config.
Look at: `src/core/provider.ts`, `src/providers/claude/` (claude-provider.ts, mcp-tools.ts, continuation.ts, hooks.ts, options.ts), `src/config.ts`, the fake provider used by the tests.
Validation: unit tests with a faked OpenAI runtime; one live run by the controller.
Open questions: which OpenAI runtime (Codex SDK/CLI or Agents SDK); ChatGPT login or API key; how to fork and resume a conversation; how host tools are supplied; usage reporting.

## Evidence
**2026-12-24T15:29:42Z** — task-loop:ANT-128
.anthill/backlog/work/ANT-128/evidence.md: tests pass, acceptance 5 passed, 1 pending (controller: 1)
# Evidence — ANT-128

Path: tested

## Build gate (implementer, api.md)
Command: `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm install && npm run typecheck`
Exit code: 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Compile gate (test-writer, tests.md)
Command: `cd anthill-harness && PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck`
Exit code: 0
```
> anthill-harness@0.0.0 typecheck
> tsc --noEmit
```

## Tests (test-writer, tests.md)
## Cases
openai-pure.test.ts (W2 mapping, tools, integrity):
1. foldPrompt joins prefix and append with `\n\n---\n\n` -> spec Design mapping.ts (rule 4.1.2 copy).
2. mapUsage 100/40/60/10 -> 0/40/60/10, context 110, requestId `turn-1#1` -> spec Tests (mapUsage formula).
3. mapUsage uncached input kept, input clamped at 0 -> spec Design mapUsage `max(0, …)`.
4. mapUsage request ids unique per turn and request -> spec Tests (unique requestIds).
5. Continuation round trip (provider `openai`, opaque `{threadId, turnId, tools}`) -> spec Tests.
6. parseContinuation rejects a foreign provider -> spec Tests.
7. parseContinuation rejects malformed opaque values (non-object, missing or non-string ids, tools not a string array) -> spec Tests / api.md.
8. sandboxFor read-only vs workspace-write -> spec Tests (sandboxFor).
9. sandboxPolicyFor readOnly / workspaceWrite rooted at cwd -> api.md mapping.
10. isolationConfig exact object -> spec W2.3.
11. scrubbedEnv drops CODEX_API_KEY, CODEX_ACCESS_TOKEN, OPENAI_API_KEY; integrity re-export matches -> spec Tests.
12. turnError usage limit -> `usage limit: ` prefix and isThrottled true -> spec Tests.
13. turnError joins details, other prefixes, `other` unprefixed, null -> `turn failed` -> api.md turnError.
14. dynamicToolSpecs shape with z.toJSONSchema -> spec W2.4.
15. runDynamicTool success through the guard -> spec W2.4.
16. runDynamicTool invalid arguments (handler not run) -> spec Tests.
17. runDynamicTool handler throw -> spec Tests.
18. runDynamicTool domain isError passes through, no frame end -> spec Tests.
19. runDynamicTool frame-ending success sets flag; second ending call "frame already ending" without running -> spec Tests.
20. runDynamicTool endFrame override -> api.md tools.
21. assertChatGptAccount: chatgpt passes; apiKey/null/undefined throw naming `npx codex login` -> spec Tests.
22. assertNoMcpServers -> api.md integrity.
23. assertModel -> api.md integrity.

openai-run.test.ts (W2 openai-provider over the fake):
24. Session order initialize(experimentalApi)/initialized/account/read/thread/start/mcpServerStatus/list/turn/start; thread/start baseInstructions, model, cwd, approvalPolicy, sandbox, dynamicTools; turn/start folded text, model, sandboxPolicy; agentMessage -> text -> spec Design "One run = one Codex turn".
25. Session and MCP check once per provider -> spec Design.
26. id and capabilities -> spec Design.
27. Harness tool reaches the handler with frameId/runDir; tool_call, tool_result; reply `{contentItems:[inputText], success:true}` -> acceptance line 3; spec Tests.
28. bindRunDir supplies ToolContext.runDir -> spec Design seam.
29. Refusals (domain isError, invalid arguments, handler throw) come back success:false with the text -> acceptance line 3; spec Tests.
30. Unknown tool -> `unknown tool <x>` -> api.md Tools.
31. commandExecution -> tool_call builtin shell `{command}`, tool_result chars/isError -> spec Events.
32. fileChange -> write (all adds) / edit, file_path = first path, chars 0 -> spec Events.
33. end_frame -> reply, turn/interrupt sent, reason end_frame, no continuation -> spec Tests.
34. end_turn -> continuation; a run from it -> thread/fork {threadId, lastTurnId} and append as input -> spec Tests.
35. Fork JSON-RPC error -> ContinuationRejected before any event -> spec Tests.
36. Foreign/malformed continuation rejected before any event and before a fork -> spec Design.
37. Superset request tools -> ContinuationRejected without a fork -> spec Design / Tests.
38. Subset fork allowed; a non-offered source tool -> `tool ender is not available to this frame`; continuation keeps root tools -> spec Tests.
39. first_assistant -> no continuation -> spec Tests.
40. max_turns: tool start after the cap interrupts; call answered `max turns reached`; reason max_turns -> spec Tests.
41. interrupt() mid-turn -> turn/interrupt, signal aborted, reason interrupted -> spec Tests.
42. interrupt() before start -> done interrupted, no turn -> api.md edge cases.
43. steer -> turn/steer with expectedTurnId -> spec Tests.
44. steer with no active turn dropped -> spec Design Steer.
45-50. Integrity: apiKey account (names `npx codex login`), null account, MCP servers listed, contextCompaction (turn interrupted), model mismatch, mcpToolCall item / model/rerouted -> ProviderIntegrityError, no done -> spec Tests.
51. Failed turn -> done error, usage limit throttled -> spec Tests.
52. Transport close -> done error `codex app-server exited` -> spec Tests.
53. error notification with willRetry not terminal -> spec Edge cases.
54. Usage per notification mapped; report totals = summed usage, models[model], no costUsd; done exactly once and last (checked in every finished run via `finish`) -> spec Tests, rule 4.1.6.
55. Tier picks model on thread/start and turn/start -> spec Design.
56. Nested run from a tool handler on the same provider completes (no deadlock) -> spec Tests.
57. Server requests: item/tool/call with no run -> `no active run`; other method -> JsonRpcError -32601 -> spec Edge cases.

openai-engine.test.ts (W1+W2 end to end, acceptance lines 2 and 3):
58. Questions-mode createStackEngine with OpenAIProvider over the fake (config from applyProviderDefaults): state, descend, child answer, root answer -> run `done` -> acceptance line 2.
59. state, descend, answer, fail_step, escalate declared as dynamic tools -> acceptance line 3.
60. Child's first turn forks the root's head-turn anchor (thread/fork of the head turn) -> spec Tests.
61. (at least 5 usage emissions, one or more per frame F-0001 and F-0002) events.jsonl usage rows equal the fake's numbers after mapUsage; buildMetrics total USD equals the hand-computed cost at the openai prices; prices name the openai models -> acceptance line 2.
62. Refusals reach the model as success:false: descend before state, over-long fail_step reason (handler refusal), escalate without a question -> acceptance line 3.
63. escalate reaches its handler: run `escalated`, turn interrupted -> acceptance line 3.
64. fail_step reaches its handler: child outcome failed, run done -> acceptance line 3.

config.test.ts additions (W1):
65. `openai` accepted; default still claude; DEFAULT_CONFIG has no openai keys/rows and equals loaded defaults -> acceptance line 1.
66. OPENAI_DEFAULT_TIERS / OPTIONS / PRICES values -> spec W1.2.
67. loadConfig openai fills tiers.openai, options, prices, keeps claude ones -> spec Tests.
68. applyProviderDefaults: other providers returned as the same object, untouched -> spec Tests.
69. applyProviderDefaults keeps user overrides (tiers, options key by key, price rows) -> spec Tests.
70. openai options and tiers.openai strict -> spec W1.2.
71. tierModels -> spec Tests.
72. withDefaults on an openai snapshot lacking the keys -> spec Tests.

isolation.test.ts additions:
73. src tree passes the provider rules (and the existing rules) -> spec Tests.
74. `@openai/` import or string outside providers/openai is a violation -> spec Tests.
75. `@openai/` inside providers/openai allowed -> spec §3 rule.
76. providers/openai importing providers/claude (and the reverse) is a violation; siblings and providers/index.ts allowed -> spec Tests.

metrics.test.ts additions:
77. An openai-provider run is priced with the openai tiers and prices (per tier and by hand for large) -> spec Tests.
78. A claude run still priced with claude tiers -> acceptance line 1.

cli.test.ts addition:
79. Config provider `fake` without an injected provider is refused (exit 2), message naming "claude" and "openai", no run dir -> spec Tests.

## Files
- anthill-harness/test/openai-pure.test.ts (new)
- anthill-harness/test/openai-run.test.ts (new)
- anthill-harness/test/openai-engine.test.ts (new)
- anthill-harness/test/openai-fake-app-server.ts (modified: added `serverCall`, `notifyClient`, `requestsOf` helpers)
- anthill-harness/test/config.test.ts (additions; imports extended)
- anthill-harness/test/isolation.test.ts (additions: `checkProviderIsolation` and its tests)
- anthill-harness/test/metrics.test.ts (additions; imports extended)
- anthill-harness/test/cli.test.ts (addition)

## Recipe
Mode: unit. Bindings recipe `unit`, `anthill-harness/` row: from `anthill-harness/` in CHECKOUT,
`PATH="$HOME/.local/node/current/bin:$PATH" npm test`. Arguments: none (runs in full). No live tests.

## Test results (test-runner)
Result: pass

## Runs
- recipe unit (anthill-harness/, `PATH="$HOME/.local/node/current/bin:$PATH" npm test`): exit 0; passed 1099, failed 0, skipped 2; 1101 total

## Acceptance checks (test-runner, test-report.md)
## Acceptance checks
1. Config selects the adapter (default: the Claude one); with the default, behaviour and all existing tests are unchanged.
   status: passed; command: recipe unit (npm test); exit code 0; cases: 65, 78; tail: see Output (recipe unit)
2. With the OpenAI adapter selected and a faked runtime, a run reaches `done` through state, descend and answer, with usage and cost recorded from the fake's numbers.
   status: passed; command: recipe unit (npm test); exit code 0; cases: 58, 61; tail: see Output (recipe unit)
3. The harness tools (`state`, `descend`, `answer`, `fail_step`, `escalate`) reach the OpenAI runtime and their refusals come back to the model as tool errors.
   status: passed; command: recipe unit (npm test); exit code 0; cases: 27, 29, 59, 62, 63, 64; tail: see Output (recipe unit)
4. Each harness feature the OpenAI runtime cannot carry is listed in HARNESS_SPEC.md with what the adapter does instead.
   status: passed; command: `grep -n "### 9a.6" HARNESS_SPEC.md`; exit code 0; tail: 2069:### 9a.6 Gaps: what Codex cannot carry, and what the adapter does instead
5. `npm run typecheck` and `npm test` pass in `anthill-harness/`.
   status: passed; command: `npm run typecheck && npm test` (typecheck run and recipe unit run, each exit 0); exit code 0; tail: see Output
6. [controller] One short live run on a trivial goal with the OpenAI adapter reaches `done`, or the missing sign-in is reported to the user.
   status: pending; owner: controller; reason: tagged [controller], not run by the test runner

## Commits (from api.md and tests.md)
api.md:
9f2a488
9f4c42a
6636b78

tests.md:
- acbbb55 ANT-128: tests for the OpenAI provider (pure mappings, run loop over the fake app-server, engine end to end, config, isolation, metrics, CLI gate)
- c1a364d ANT-128: engine test config satisfies the budget headroom rule (default budget) — fix round 1: openai-engine.test.ts CONFIG no longer overrides budget.cap to 50000 (headroom 5000 < 28000, parseConfig threw at load); the default budget (cap 300000, hard 270000, headroom 30000 >= 20000 + 8000) is used. No assertion changed; cases 58-64 rely on no budget behaviour (fake usage is ~1-3k tokens per request).
- 90ff02e ANT-128: engine usage test bound matches the scripted run — fix round 2 (lead: test bug): case 61 in openai-engine.test.ts replaced the arbitrary `e.emitted.length >= 6` with `>= 5` (the HAPPY script yields 5: head turn, root state, root descend, root answer, child answer) plus a check that both F-0001 and F-0002 appear in `e.emitted`. Remaining case-61 assertions unchanged.

## Log
- 2026-12-24T14:48:59Z new by worker:46e4689d
- 2026-12-24T14:49:00Z reporter: worker → supervisor
- 2026-12-24T14:49:07Z plan research=needed spec=full test=unit note acceptance by worker:46e4689d
- 2026-12-24T14:49:07Z claim (from new) by task-loop:ANT-128 (session 46e4689d…)
- 2026-12-24T14:49:18Z stage explore by task-loop:ANT-128
- 2026-12-24T14:49:42Z stage research by task-loop:ANT-128
- 2026-12-24T14:59:18Z stage spec by task-loop:ANT-128
- 2026-12-24T15:06:05Z stage implement by task-loop:ANT-128
- 2026-12-24T15:14:21Z stage write-tests by task-loop:ANT-128
- 2026-12-24T15:23:29Z stage run-tests by task-loop:ANT-128
- 2026-12-24T15:24:33Z stage write-tests by task-loop:ANT-128
- 2026-12-24T15:25:14Z stage run-tests by task-loop:ANT-128
- 2026-12-24T15:26:22Z stage write-tests by task-loop:ANT-128
- 2026-12-24T15:26:47Z stage run-tests by task-loop:ANT-128
- 2026-12-24T15:27:47Z stage escalated by task-loop:ANT-128
- 2026-12-24T15:28:28Z work --clear test-report by worker:46e4689d
- 2026-12-24T15:28:41Z stage run-tests by task-loop:ANT-128
- 2026-12-24T15:29:42Z stage deliver by task-loop:ANT-128
- 2026-12-24T15:29:42Z deliver by task-loop:ANT-128
- 2026-12-24T19:43:56Z close --done by worker:46e4689d: OpenAI provider (Codex app-server) merged; 1099 tests pass; live run waits on the user's codex login, reported

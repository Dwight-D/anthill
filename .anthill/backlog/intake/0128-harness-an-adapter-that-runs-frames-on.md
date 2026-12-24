---
title: 'Harness: an adapter that runs frames on OpenAI''s agent runtime'
summary: A second model adapter beside the Claude Agent SDK one, selected by config
value: The same harness can be tried with other models, so the method can be told apart from the model
status: in-progress
stage: research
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

## Log
- 2026-12-24T14:48:59Z new by worker:46e4689d
- 2026-12-24T14:49:00Z reporter: worker → supervisor
- 2026-12-24T14:49:07Z plan research=needed spec=full test=unit note acceptance by worker:46e4689d
- 2026-12-24T14:49:07Z claim (from new) by task-loop:ANT-128 (session 46e4689d…)
- 2026-12-24T14:49:18Z stage explore by task-loop:ANT-128
- 2026-12-24T14:49:42Z stage research by task-loop:ANT-128

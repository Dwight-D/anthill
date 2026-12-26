# Anthill harness — context-stack agent harness (build spec)

Status: build spec for backlog item ANT-74. Date: 2026-12-20.

Research basis: `.anthill/supervisor/scratchpad/2026-12-20-agent-sdk-context-stack.md`
(cited below as **R§n**; its experiments as **EXP-n**; its "Open risks" list
as **R-open-n**). Every Claude Agent SDK
option, function, type, message field and environment variable this spec names
is listed with its research citation in §15.

---

## 1. Purpose and scope

The Anthill harness is a standalone TypeScript program (Node 24) that drives a
coding goal to done with an agent whose context is a **hierarchical stack**:

- The top of the stack holds the goal and a distilled background.
- Below it sit narrower **steps** toward the goal. A step runs in its own
  **frame**, records its results in persistent stores, and **pops**. The
  parent's context is then rewound to just under the parent's own head, and
  the next step's brief is placed there.
- Context holds only steering information: goal, priorities, plan state, the
  last step's distilled result, and references to files. Task details,
  artefacts and logs live in plain files with deterministic status.
- The top agent supervises: it picks the approach, tracks progress, and steers
  cheaper subagents (other model tiers, small contexts) through the `handoff`
  tool: a fresh subagent returns only a distilled result.
- Every frame has a hard context cap (default 300 000 tokens). The harness
  measures context per model request and enforces the cap.
- The goal is pinned as a **goal definition** (intent, success criteria,
  values) at the top. Every push states how the pusher will judge the step
  and what it does afterwards; every returned step carries an assessment and
  is judged by the frame that pushed it before its task counts as done.

The operating model this build serves — goal definition and alignment,
pinned statements, breadcrumbs, checkpoints and their contracts, return and
judgement — is described in `VISION.md`. This spec builds its first
milestone.

The harness runs on the user's **Claude subscription login** (`/login` OAuth
credential found by the Claude Code CLI). It never reads, stores, or passes
credentials and never uses an API key (§9.6).

In scope (this build):
- The provider-neutral core: stack engine, stores, budget guard, harness tools,
  renderers, status.
- Goal definition (charter), step contracts, breadcrumbs, assessments and the
  parent's verdict on every returned step (§4.3b, §5, §6.2).
- The Claude provider (the only module importing `@anthropic-ai/claude-agent-sdk`).
- A scripted fake provider for deterministic tests.
- CLI: `run`, `status`, `resume`.
- A commit per completed task, made by the harness's own code (§5.9).
- A live smoke test on haiku and an acceptance demo (§13).

Out of scope (this build): the `anthill harness` Go CLI wrapper (it later
shells out to this program; there is no coupling to the Go code); other
providers; parallel steps; branches or pushes managed by the harness; distribution to other
users (the subscription terms cover the user's own local use only, R§1).

Location: `anthill-harness/` at the repository root. The directory holds its
own `package.json`; it is not part of the Go module (Go commands name their
targets and never walk into it).

---

## 2. Glossary

- **Run** — one execution of one goal. It owns a **run directory** holding all
  persistent state (§7). A run is resumable.
- **Frame** — one bounded agent context with one purpose. Kinds:
  `background` (gathers and distils background for the goal), `root` (the
  supervisor; owns the goal), `step` (one step handed off by a parent frame with `handoff` context `inherit`),
  `delegate` (a fresh subagent called through `handoff` context `fresh`). A frame has a
  head, an anchor, a status, a model tier, a budget, and on exit a summary.
- **Head** — the frozen text that defines a frame: for the root, goal, goal
  definition and distilled background; for a step, the parent's brief,
  success criteria and references plus the linked task.
  The head is rendered once at frame creation and stored (`head.md`).
- **Head turn** — the frame's first model turn: the head as a user message,
  answered by the frame's checkpoint contract (approach, success check,
  after) in plain text with no tool calls. The approach is stored
  (`approach.md`). The root and background frames have a head turn; a step
  frame has none unless `stepHeadTurn` is true (§5.4): the parent's brief,
  criteria and `then` are the step's contract.
- **Anchor** — the conversation position every later cycle of the frame
  starts from, and every child step frame forks from. For a frame with a head
  turn it is the end of the head turn. For a step frame without one it is the
  step's first assistant message of its first cycle (a text message without
  tool calls).
- **Descent** — when a frame pushes a step. `lazy` (default): the first frame
  below the charter surveys and works the goal itself, and pushes only when
  the remaining work would exceed a context threshold, is separable enough to
  hand off, or suits a cheaper tier. `eager`: the root plans and pushes one
  step per task (`descent.mode`, §12).
- **Cycle** — one model run of a frame from its anchor: the anchor plus one
  **cycle message** (rendered state: last step result, plan, tasks, notes,
  budget, breadcrumb). A cycle ends when the agent calls a frame-ending tool, or the
  harness stops it.
- **Stack** — the chain of non-terminal frames from the bottom-most active
  frame up to the root (or the background frame before the root exists),
  stored in `run.json`.
- **Step** — a unit of work a frame hands to a child frame with `handoff` (context `inherit`).
  A step is usually linked to one task.
- **Push** — creating a child step frame under the current frame (the `inherit` handoff). The parent
  becomes `waiting`; the child runs.
- **Pop** — the end of a frame: its summary is recorded, it leaves the stack,
  and its parent runs a new cycle from its anchor with the pop result in the
  cycle message.
- **Rewind** — the parent's return to its anchor after a pop. Everything the
  parent did in the cycle that pushed the step, and everything the child did,
  is absent from the parent's next cycle; only the cycle message carries
  information forward.
- **Continuation** — an opaque provider token that addresses an anchor. The
  core stores and passes it back, never inspects it. The Claude provider's
  continuation is `{sessionId, uuid}`, realised by forking the recorded
  session at that message (R§2, R§8).
- **Rendered prefix** — the deterministic text rendering of a frame's
  ancestors' heads and approaches plus the frame's own head, produced purely
  from the run directory. It is byte-identical for identical files, so a
  provider's prompt cache hits on it. It is the fallback used whenever a
  continuation is unavailable or rejected.
- **Distillation** — the bounded text a frame returns when it pops (summary,
  outcome, file references), and the bounded background and plan texts. Caps
  are enforced by the tools that accept them (§9.4).
- **Goal definition (charter)** — the bounded statement the background frame
  produces from the goal: intent, success criteria, values and judgements,
  optional baseline and scope (`charter.md`). It is pinned in the root head.
  A plan file input is an aligned goal definition; its acceptance criteria
  are the success criteria.
- **Step contract** — what a frame states when it pushes a step: the
  child's success `criteria` (rendered in the child head) and its own `then`
  (what it does after the step returns: push a further step or complete).
- **Breadcrumb** — a frame's current next-step note (`FrameRecord.next`),
  rendered in the "Next" section of its cycle messages. A push sets the
  child's breadcrumb from `next` and the pusher's from `then`. Heads are
  durable; breadcrumbs are replaced on every push and never enter a head or
  prefix.
- **Assessment** — a frame's statement, at `complete_step`, of each success
  criterion it was given (the root: each criterion of the goal definition)
  as met or not met, with evidence.
- **Verdict** — the parent's judgement of a popped step against the criteria
  it set (`judge_step`: `accept`, `rework`, `reject`). A linked task becomes
  `done`, and is committed, only on `accept`.
- **Watchdog** — the in-process monitor of a run (§8.1). It checks six rules against the
  `watchdog` config key on every usage, tool result and cycle event and on a timer, records each
  alert as a `watchdog` event, rewrites `<run>/watch.json`, and with `hardStop` interrupts the run
  on a budget breach.
- **Churn** — the tokens of a request that cost fresh work: input + cache write + output. Cache
  reads are excluded. Token rate and token budget count churn.
- **Tier** — a provider-neutral model size: `small`, `medium`, `large`. The
  Claude provider maps them to `haiku`, `sonnet`, `opus` (R§8 table).

---

## 3. Architecture

```
            cli.ts (composition root) ── app.ts ── config.ts
                    │                       │
                    │                       ├── providers/index.ts ── providers/claude/*  (only SDK importer)
                    │                       │                     ├── providers/openai/*  (Codex app-server)
                    │                       │                     └── providers/fake/*
                    ▼                       ▼
   core/engine/stack-engine.ts ── core/engine/frame-runner.ts ── AgentProvider (core/provider.ts)
            │          │                     │
            │          └── core/engine/render.ts, budget.ts
            ├── core/store/* (run, frame, task, note, escalation, event-log)
            └── core/tools/* (ToolDef implementations: frame, handoff, task, note, plan, fresh runner)
```

Dependency rules (enforced by `test/isolation.test.ts`):
- Nothing under `src/core/` imports `@anthropic-ai/*` or anything under
  `src/providers/`.
- Only files under `src/providers/claude/` import `@anthropic-ai/claude-agent-sdk`.
- Only files under `src/providers/openai/` name `@openai/*` (the `@openai/codex` package is named
  in `transport.ts` alone).
- Providers do not import each other's directories (`providers/openai/` never imports
  `providers/claude/`, and the reverse).
- Providers import core types (`core/provider.ts`, `core/tokens.ts`) and
  nothing else from core.
- `src/app.ts` and `src/cli.ts` are the composition root: they may import
  everything.

### 3.1 Module layout

```
anthill-harness/
  HARNESS_SPEC.md
  README.md                     usage, setup, demo
  package.json                  type: module; bin anthill-harness → src/cli.ts
  tsconfig.json
  .gitignore                    node_modules/, .harness/
  src/
    cli.ts                      argv parsing, commands run/status/metrics/resume/answer/watch/inspect/serve/mcp, exit codes
    app.ts                      buildHarness(config, opts?): wires provider, stores, engine
    config.ts                   HarnessConfig zod schema, defaults, loadConfig()
    core/
      provider.ts               AgentProvider, FrameRequest, FrameRun, AgentEvent, ToolDef,
                                ToolContext, ToolResult, Continuation, Tier, Builtin, errors
      tokens.ts                 estimateTokens(), truncateToTokens()
      ids.ts                    Sequence (F-0001, T-0001, E-0001), runId()
      clock.ts                  Clock interface (now()), systemClock, fixed clock for tests
      fsutil.ts                 atomicWrite(), readFrontmatter(), writeFrontmatter(), RunLock
      git.ts                    Git: assertRepo(), commitAll() (child_process `git`; no SDK)
      store/
        run-store.ts            run.json, goal.md, input.md, background.md, plan.md, report.md
        frame-store.ts          frames/<id>/{frame.json, head.md, approach.md, summary.md}
        task-store.ts           tasks/T-NNNN-<slug>.md
        note-store.ts           notes/<slug>.md
        escalation-store.ts     escalations/E-NNNN.md
        event-log.ts            events.jsonl (append-only)
      engine/
        budget.ts               BudgetGuard
        spill.ts                outputGuard(): spill oversized tool output to a file
        render.ts               renderRootHead, renderStepHead, renderBackgroundHead,
                                renderFreshHead, renderFreshResult, renderPrefix, renderCycle, renderAutoSummary
        plan-charter.ts         parsePlan(), planCharter(), planBackground(): the charter from a plan file (§5.2a)
        prompts.ts              FRAME_SYSTEM, DELEGATE_SYSTEM, HEAD_TURN_SUFFIX, WRAP_UP texts
        frame-runner.ts         runs one provider call for one frame; events → log + budget
        stack-engine.ts         the run state machine (§5)
        status.ts               buildStatus(runDir): StatusReport; formatStatus(); renderReport()
        metrics.ts              buildMetrics(runDir): MetricsReport; formatMetrics(); priceFor(); usdOf()
        watchdog.ts             createWatchdog(): rules, latch, raise(), watch.json, replay, tick (§8.1)
        notify.ts               createNotifier(), watchNotice(), resumeCommand(), runHook(): supervisor channel (§8.2)
        watch-follow.ts         followRun(), watchLine(): the read-only follower behind `watch` (§11)
        tool-summary.ts         cut(), toolSummary(): the one-line input summary logged on `tool_call` (§7.7)
      inspect/                  the read-only run inspector (§7.11): types, runs (root scan, run refs),
                                load (snapshot + cache), line-parse (state versions from line.md),
                                model (derivations), queries (createInspector), text, follow (event
                                stream), server (HTTP, SSE, static, /mcp), mcp (tools, stdio)
      tools/
        frame-tools.ts          complete_step, fail_step, escalate, judge_step
        task-tools.ts           task_create, task_update, task_list, task_show
        note-tools.ts           note
        plan-tools.ts           plan_write
        handoff-tool.ts         handoff
        fresh-runner.ts         createFreshRunner(): the fresh child's provider loop
        report-tool.ts          report (delegate frames only)
        toolsets.ts             frameToolset(), delegateToolset()
    providers/
      index.ts                  createProvider(config): Promise<AgentProvider>
      fake/
        fake-provider.ts        FakeProvider implements AgentProvider
        script.ts               FakeScript types and helpers
      claude/
        claude-provider.ts      ClaudeProvider implements AgentProvider; exposes .claude
        extensions.ts           ClaudeExtensions interface (Claude-only capabilities)
        options.ts              buildQueryOptions(): the fixed isolation options
        mcp-tools.ts            ToolDef[] → createSdkMcpServer
        input-queue.ts          streaming-input AsyncIterable (append, steer, close)
        events.ts               SDK message → AgentEvent mapping, final per-request usage, provider report
        continuation.ts         anchor capture (getSessionMessages), fork options, refusal detection
        hooks.ts                PostToolUse: output guard + endFrame guard
        integrity.ts            system/init check, subscription assertion, env scrub
      openai/                   the OpenAI provider on the Codex app-server (§9a)
        openai-provider.ts      OpenAIProvider, OpenAIRun (one run = one Codex turn)
        transport.ts            AppServerTransport, JsonRpcError, spawnAppServer() (JSON-RPC over stdio)
        protocol.ts             hand-written wire types (checked against `codex app-server generate-ts`)
        mapping.ts              foldPrompt, mapUsage, continuation, sandbox, isolation config, env, turn errors
        tools.ts                dynamicToolSpecs(), runDynamicTool()
        integrity.ts            ChatGPT account, no MCP servers, model assertions
  web/inspector/                index.html, app.js, style.css: the web view served by `serve` (no build step)
  test/
    (per wave, §14)
    live/smoke.live.test.ts     opt-in live test on haiku
  demo/
    PLAN.md                     the acceptance plan (§13)
    fixture/                    the target project the plan modifies
    run-demo.ts                 copies fixture to a temp workdir, runs, checks
```

### 3.2 Package

- `package.json`: `"type": "module"`, `"engines": {"node": ">=24"}`.
  Dependencies: `@anthropic-ai/claude-agent-sdk` pinned **exactly** `0.3.353`
  (R, header; risk R-open-4), `zod` `^4` (SDK peer, R§4), `yaml` `^2` (task
  frontmatter). Dev: `typescript`, `tsx`, `@types/node`.
- Scripts: `"harness": "tsx src/cli.ts"`, `"typecheck": "tsc --noEmit"`,
  `"test": "node --import tsx --test \"test/**/*.test.ts\""` (live tests are
  named `*.live.test.ts` and skip unless `HARNESS_LIVE=1`),
  `"test:live": "tsx scripts/test-live.ts"` (sets `HARNESS_LIVE=1` and spawns
  `node --import tsx --test test/live/*.live.test.ts`; works in PowerShell and
  POSIX shells), `"demo": "tsx demo/run-demo.ts"`.
- `tsconfig.json`: `target ES2023`, `module/moduleResolution NodeNext`,
  `strict`, `noEmit`, `verbatimModuleSyntax`, `allowImportingTsExtensions`,
  `types: ["node"]`, include `src`, `test`, `demo/*.ts`.

---

## 4. Interfaces (TypeScript)

### 4.1 Provider seam — `src/core/provider.ts`

```ts
import type { z } from 'zod';

export type Tier = 'small' | 'medium' | 'large';
export type Builtin = 'read' | 'write' | 'edit' | 'shell' | 'glob' | 'grep';
export const ALL_BUILTINS: readonly Builtin[] = ['read', 'write', 'edit', 'shell', 'glob', 'grep'];

/** Opaque per-anchor token. The core stores it in frame.json and never inspects `opaque`. */
export interface Continuation { provider: string; opaque: unknown }

export interface Msg { role: 'user' | 'assistant'; text: string }

export interface ToolContext {
  runDir: string;
  frameId: string;          // the frame whose model called the tool
  signal: AbortSignal;      // aborted when the frame run is interrupted
}

export interface ToolResult {
  content: string;          // text returned to the model
  isError?: boolean;        // validation / domain error; never ends the frame
  endFrame?: boolean;       // overrides ToolDef.endsFrame for this call
}

/** A harness tool, defined once, exposed by every provider in its native form. */
export interface ToolDef<S extends z.ZodRawShape = z.ZodRawShape> {
  name: string;             // snake_case, unique per toolset
  description: string;
  schema: S;                // zod raw shape; JSON Schema derivable with z.toJSONSchema
  endsFrame: boolean;       // a successful call ends the frame run after its result
  handler(args: z.infer<z.ZodObject<S>>, ctx: ToolContext): Promise<ToolResult>;
}

export interface FrameRequest {
  frameId: string;
  system: string;                 // identical for every frame of one kind-family (cache prefix)
  model: Tier;
  cwd: string;                    // the workdir the agent edits
  tools: ToolDef[];               // identical list for every frame of one kind-family
  builtins: Builtin[];
  /** Where the run's `done.continuation` points: `end` (default) the end of the run;
   *  `first_assistant` the run's first assistant text message (no tool call), absent when
   *  the run produced none. Used for the first cycle of a step frame without a head turn. */
  anchorAt?: 'end' | 'first_assistant';
  /** Resume from this anchor and append `append`. */
  continuation?: Continuation;
  /** Used when `continuation` is absent: the full conversation to send, ending before `append`. */
  prefix: Msg[];
  /** The new user message of this run (head, cycle message, or nudge). */
  append: string;
  maxTurns: number;               // backstop on model requests in this run
  /** Core-provided guard applied to every built-in tool output (spill to file when large). */
  outputGuard(toolName: string, text: string): string;
}

export type DoneReason =
  | 'end_frame'     // a tool with endsFrame (or endFrame:true) succeeded
  | 'end_turn'      // the model stopped without a frame-ending tool
  | 'max_turns'     // maxTurns reached
  | 'interrupted'   // interrupt() was called
  | 'error';        // provider/transport error

export interface TokenCounts { input: number; cacheRead: number; cacheWrite: number; output: number }
export interface ProviderReport {
  /** This run's main-conversation totals as the provider counts them. */
  totals?: TokenCounts;
  /** Provider cost estimate; lifecycle is provider-defined (Claude: cumulative over the session,
   *  a forked session starts from its origin's saved total). Recorded, never summed by the core. */
  costUsd?: number;
  models?: Record<string, TokenCounts & { costUsd?: number }>;
}

export type AgentEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; builtin?: Builtin; input: unknown }
  | { type: 'tool_result'; id: string; name: string; chars: number; isError: boolean }
  | { type: 'usage'; requestId: string; inputTokens: number; cacheReadTokens: number;
      cacheWriteTokens: number; outputTokens: number;
      /** input + cacheRead + cacheWrite + output: the tokens the next request re-sends (R§3). */
      contextTokens: number }
  | { type: 'done'; reason: DoneReason;
      /** The provider's own accounting of this run (§7.7 `provider_report`). */
      report?: ProviderReport;
      /** Addresses the conversation position at the end of this run (present when the provider
       *  supports native continuation and the run reached a clean end). */
      continuation?: Continuation; error?: string };

export interface FrameRun extends AsyncIterable<AgentEvent> {
  /** Stop the run; the stream then yields done{reason:'interrupted'} and ends. */
  interrupt(): Promise<void>;
  /** Deliver a user message into the running conversation (capabilities.steer). */
  steer?(text: string): void;
}

export interface ProviderCapabilities {
  nativeContinuation: boolean;  // continuation tokens are produced and honoured
  promptCache: boolean;         // byte-identical prefixes are cached
  steer: boolean;               // FrameRun.steer is available
}

export interface AgentProvider {
  readonly id: string;
  readonly capabilities: ProviderCapabilities;
  runFrame(req: FrameRequest): FrameRun;
  /** Supplies `ToolContext.runDir` to tool handlers (optional). */
  bindRunDir?(get: () => string | undefined): void;
  /** Release processes/sessions held by the provider. */
  close(): Promise<void>;
}

/** Thrown by runFrame's iterator before any event when a continuation cannot be honoured. */
export class ContinuationRejected extends Error {}
/** Auth or isolation check failed; the run must stop (exit 5). */
export class ProviderIntegrityError extends Error {}
```

Rules every provider implements:
1. With `continuation`, the provider resumes at exactly that position, appends
   `append` as a user message, and never mutates the conversation the
   continuation came from (a second run from the same continuation sees the
   same history).
2. Without `continuation`, the provider sends `prefix` then `append`. A
   provider that accepts only user messages folds `prefix` and `append` into
   one user message, joined by `\n\n---\n\n`.
3. `usage` events are emitted once per model request for the main
   conversation only, carrying the request's final token counts: the event
   is emitted when the request is complete (not at its first streamed
   fragment), so `outputTokens` is the request's full output.
4. A `ToolDef` call is validated against its schema; on success with
   `endsFrame` (or `endFrame: true`) and without `isError`, the run ends after
   the tool result with no further model request, and `done.reason` is
   `end_frame`. The second and later frame-ending calls in the same run return
   `isError` with "frame already ending".
5. `outputGuard` is applied to every built-in tool output before it enters the
   conversation.
6. The `done` event is always the last event, exactly once, including after
   errors and interrupts.

### 4.2 Claude-only interface — `src/providers/claude/extensions.ts`

Capabilities that exist only on Claude. The composition root may use them;
the core never does.

```ts
export interface ClaudeExtensions {
  /** Subscription assertion result from the most recent init (R§1). */
  accountInfo(): Promise<{ subscriptionType?: string; apiKeySource: string }>;
  /** Context probe via Query.getContextUsage (R§3); undefined when no query is live. */
  contextProbe(frameId: string): Promise<{ totalTokens: number; maxTokens: number;
    isAutoCompactEnabled: boolean } | undefined>;
  /** Claude session ids created by this provider instance (for cleanup / diagnostics). */
  sessionIds(): string[];
  /** deleteSession() for each id (R§2). */
  deleteSessions(ids: string[]): Promise<void>;
}

export interface ClaudeProviderOptions {
  tiers: Record<Tier, string>;          // default {small:'haiku', medium:'sonnet', large:'opus'}
  cliPath?: string;                     // pathToClaudeCodeExecutable (R§1)
  serverName: 'harness';                // MCP server name → tool names mcp__harness__<name>
  runDir?: () => string | undefined;    // ToolContext.runDir for tool handlers; may be bound later
  debug?: (message: string) => void;    // diagnostics, e.g. a failed anchor capture
}

export class ClaudeProvider implements AgentProvider {
  readonly id = 'claude';
  readonly capabilities = { nativeContinuation: true, promptCache: true, steer: true };
  readonly claude: ClaudeExtensions;
  constructor(opts: ClaudeProviderOptions);
  /** Supplies the run directory handed to tool handlers (ToolContext.runDir). */
  bindRunDir(get: () => string | undefined): void;
  runFrame(req: FrameRequest): FrameRun;
  close(): Promise<void>;
}
```

### 4.3 Stores — `src/core/store/*`

All stores take `runDir` and a `Clock`. All writes are atomic (write to
`<file>.tmp-<pid>`, then rename). One process holds a run at a time
(`RunLock`, §7.1). Stores are the only writers of their files.

```ts
export type RunStatus = 'running' | 'escalated' | 'interrupted' | 'done' | 'failed';
export type Phase = 'background' | 'main' | 'finished';

export interface RunRecord {
  schema: 1; id: string; createdAt: string; updatedAt: string;
  status: RunStatus; phase: Phase;
  workdir: string; provider: string;
  input: { kind: 'text' | 'file'; source: string };   // goal text, or original file path
  stack: string[];                                    // frame ids, bottom (current) last
  rootFrame?: string; backgroundFrame?: string;
  config: HarnessConfig;                              // snapshot at run creation
  outcome?: { status: 'done' | 'failed'; summary: string };
}

export interface RunStore {
  create(rec: Omit<RunRecord, 'createdAt' | 'updatedAt'>): Promise<void>;
  load(): Promise<RunRecord>;
  update(patch: Partial<RunRecord>): Promise<RunRecord>;
  writeText(name: 'goal.md' | 'input.md' | 'background.md' | 'plan.md' | 'report.md', text: string): Promise<void>;
  readText(name: 'goal.md' | 'input.md' | 'background.md' | 'plan.md' | 'report.md'): Promise<string | undefined>;
}

export type FrameKind = 'background' | 'root' | 'step' | 'delegate';
export type FrameStatus = 'pending' | 'running' | 'waiting' | 'done' | 'failed' | 'overflow'
  | 'exhausted' | 'escalated';
export type Outcome = 'done' | 'partial' | 'blocked' | 'failed' | 'overflow' | 'exhausted';

export interface FrameRecord {
  id: string; parent?: string; kind: FrameKind; depth: number;
  task?: string; tier: Tier; status: FrameStatus;
  anchor?: { continuation?: Continuation; version: number; contextTokens: number };
  cycles: number; nudges: number; consecutiveOverflows: number;
  pending?: PendingInput;             // input for the next cycle message
  maxContextTokens: number; requests: number;
  outcome?: Outcome; files?: string[];
  createdAt: string; endedAt?: string;
}

/** What the next cycle message reports. Exactly one is set per cycle. */
export type PendingInput =
  | { kind: 'first' }
  | { kind: 'pop'; child: string }                    // read child's record + summary.md
  | { kind: 'nudge'; reason: 'no_frame_tool' | 'tool_error' }
  | { kind: 'answer'; escalation: string }
  | { kind: 'resumed' }
  | { kind: 'overflow_retry' };

export interface FrameStore {
  create(rec: Omit<FrameRecord, 'id' | 'createdAt'>, head: string): Promise<FrameRecord>;
  get(id: string): Promise<FrameRecord>;
  update(id: string, patch: Partial<FrameRecord>): Promise<FrameRecord>;
  head(id: string): Promise<string>;
  setApproach(id: string, text: string): Promise<void>;
  approach(id: string): Promise<string | undefined>;
  setSummary(id: string, text: string): Promise<void>;
  summary(id: string): Promise<string | undefined>;
  /** Pending frame-ending intent recorded by a tool handler during the current run. */
  setIntent(id: string, intent: FrameIntent | undefined): Promise<void>;
  intent(id: string): Promise<FrameIntent | undefined>;
  list(): Promise<FrameRecord[]>;
}

export type FrameIntent =
  | { kind: 'push'; brief: string; task?: string }
  | { kind: 'complete'; outcome: 'done' | 'partial' | 'blocked'; summary: string; files: string[] }
  | { kind: 'fail'; reason: string }
  | { kind: 'escalate'; escalation: string };

export type TaskStatus = 'new' | 'in-progress' | 'blocked' | 'done' | 'discarded';
export interface Task {
  id: string; title: string; summary: string; status: TaskStatus;
  priority: 'high' | 'normal' | 'low'; order: number; parent?: string; frame?: string;
  /** Set by the commit step (§5.9): a commit sha, or 'none' when there was nothing to commit. */
  commit?: string;
  createdAt: string; updatedAt: string; closedAt?: string;
  description: string; acceptance: string; evidence: string; log: string[];
}
export interface TaskStore {
  create(t: { title: string; summary: string; description: string; acceptance: string;
    priority?: Task['priority']; order?: number; parent?: string }, by: string): Promise<Task>;
  get(id: string): Promise<Task>;
  update(id: string, patch: { status?: TaskStatus; title?: string; summary?: string;
    priority?: Task['priority']; order?: number; acceptance?: string;
    appendEvidence?: string; appendLog?: string; frame?: string; commit?: string }, by: string): Promise<Task>;
  /** Tasks with status done and no `commit` field, sorted by closed-at then id. */
  uncommitted(): Promise<Task[]>;
  list(filter?: { status?: TaskStatus[]; parent?: string }): Promise<Task[]>;  // sorted order, id
}

export interface NoteStore {
  write(title: string, body: string, by: string): Promise<{ path: string }>;  // upsert by slug
  index(): Promise<{ title: string; path: string; updatedAt: string }[]>;     // sorted by path
}

export interface EscalationStore {
  create(e: { frame: string; question: string; context: string; options: string[] }): Promise<string>;
  get(id: string): Promise<{ id: string; frame: string; status: 'open' | 'answered';
    question: string; context: string; options: string[]; answer?: string }>;
  answer(id: string, text: string): Promise<void>;
  open(): Promise<string[]>;
}

export type HarnessEvent = { ts: string; frame?: string; type: string } & Record<string, unknown>;
export interface EventLog {
  append(e: Omit<HarnessEvent, 'ts'>): Promise<void>;
  read(filter?: { frame?: string; types?: string[] }): Promise<HarnessEvent[]>;
}
```

### 4.3b Contract and verdict state (W3 additions, built in W5)

These additions extend the §4.3 store types. They live in `run-store.ts` and
`frame-store.ts` and are built in wave W5 (§14).

```ts
// RunStore text files: the name union also includes 'charter.md'
type RunTextFile = 'goal.md' | 'input.md' | 'background.md' | 'charter.md' | 'plan.md' | 'report.md';

// RunRecord: additional field
  /** Breadcrumb from the background frame's complete_step; becomes the root frame's `next`. */
  rootNext?: string;
  /** Where charter.md came from; set when it is written. */
  charterSource?: 'plan' | 'survey';

/** One criterion; `check` is a shell command run in the workdir, `paths` the workdir-relative
 *  files, directories or globs the check depends on. */
export interface Criterion { text: string; check?: string; paths?: string[] }
export interface StepContract {
  criteria: string;   // how the pusher will judge the step's outcome (the criteria list rendered as text)
  then: string;       // what the pusher does after the step returns
  items?: Criterion[]; // the criteria as a list, when the pusher gave one
}
export interface EvidenceRef {
  path: string;       // run-dir relative: evidence/F-0003/evidence.md
  diffFiles: number | null; checks: number; passed: number; timedOut: number;
  auto: 'off' | 'accepted' | 'refused';
}
export type Verdict = 'accept' | 'rework' | 'reject';

// FrameRecord: additional fields
  /** Step frames: the contract their parent set at push. */
  contract?: StepContract;
  /** Current breadcrumb, rendered in the next cycle message's "Next" section. */
  next?: string;
  /** Set on a parent at a step child's pop; cleared by judge_step. While set, handoff
   *  and complete_step return an error (verdict gate, §5.4 B). */
  awaitingVerdict?: string;           // child frame id
  /** Set on a step frame by its parent's judge_step, or by the harness's auto-accept (`by: 'harness'`). */
  verdict?: { kind: Verdict; reason: string; by?: 'harness' };
  /** Step frames: work-tree snapshot (git tree sha) taken when the step was pushed (§5.10). */
  baseline?: { tree: string; at: string };
  /** Step frames: the evidence the harness gathered at the pop (§5.10). */
  evidence?: EvidenceRef;
  /** The frame's own assessment from complete_step. */
  assessment?: string;

export interface Charter {
  intent: string; criteria: string[]; values: string[]; baseline?: string; scope?: string;
}

/** FrameIntent with the contract fields: the push and complete members carry these fields. */
export type FrameIntent =
  | { kind: 'push'; brief: string; task?: string; criteria: string; items?: Criterion[]; next: string; then: string;
      refs: string[]; tier?: Tier }
  | { kind: 'complete'; outcome: 'done' | 'partial' | 'blocked'; summary: string; files: string[];
      assessment?: string; charter?: Charter; next?: string }
  | { kind: 'fail'; reason: string }
  | { kind: 'escalate'; escalation: string }
  /** Delegate frames: the result recorded by the `report` tool (§6.3). */
  | { kind: 'report'; outcome: 'done' | 'partial' | 'blocked' | 'failed'; summary: string; files: string[] };
```

All fields are optional on records, so frame and run files written without
them load unchanged.

### 4.3a Git — `src/core/git.ts`

Deterministic wrapper over the `git` executable (`child_process.execFile`,
`cwd = workdir`, no shell). It is the only code that runs git.

```ts
export class NotAGitRepo extends Error {}
export interface Git {
  /** `git rev-parse --is-inside-work-tree` == "true", else throws NotAGitRepo. */
  assertRepo(): Promise<void>;
  /** Stage everything except the excluded paths and commit.
   *  Returns the new HEAD sha, or undefined when nothing is staged (no commit made). */
  commitAll(message: { subject: string; body?: string }, exclude: string[]): Promise<string | undefined>;
  /** Tree sha of the work tree under the workdir: tracked and untracked files, except gitignored
   *  ones and the excluded paths. Leaves HEAD, the index and the work tree untouched. */
  snapshot?(exclude: string[]): Promise<string>;
  /** `git diff --stat` lines (last line is the summary) and changed paths, workdir-relative. */
  diffTrees?(from: string, to: string): Promise<{ stat: string[]; files: string[] }>;
}
export function createGit(workdir: string): Git;
```

`commitAll` runs, in order:
1. `git add -A -- . ':(exclude)<p>'` for each excluded path (always
   `.harness`, plus `runsDir` when it lies inside the workdir elsewhere).
2. `git diff --cached --quiet` — exit 0 means nothing staged: return
   `undefined`.
3. `git commit -m <subject> [-m <body>]` (hooks run normally; no
   `--no-verify`).
4. `git rev-parse HEAD` → sha.

A non-zero exit of any step throws an error carrying the command and stderr.

`snapshot` copies the real index to a temporary file (`GIT_INDEX_FILE`; an empty index in a
repository without one), runs `git add -A -- .`, unstages each excluded path with
`git rm -r --cached -q --ignore-unmatch`, and returns `git write-tree`; the temporary directory is
removed afterwards. The real index, HEAD and the work tree are not touched. `diffTrees` runs
`git diff --no-renames --relative --stat=200 <from> <to>` and `--name-only`; equal trees give empty
lists. Both are optional members: a Git double without them makes evidence report the diff as
unavailable.

### 4.4 Engine pieces

```ts
// core/engine/evidence.ts (§5.10)
export const CHECK_LOG_MAX_BYTES = 65536;
export interface CheckResult { n: number; criterion: string; command: string;
  exit: number | null; signal?: string; timedOut: boolean; ms: number; tail: string; error?: string }
export type DiffEvidence = { stat: string[]; files: string[] } | { unavailable: string };
export interface Evidence { child: string; diff: DiffEvidence; checks: CheckResult[]; criteria?: number; ms: number }
export interface AutoDecision { result: 'off' | 'accepted' | 'refused'; reason: string }
export function runCheck(command: string, o: { cwd: string; timeoutMs: number; shell: string[] | null;
  tailChars: number; logPath: string }): Promise<Omit<CheckResult, 'n' | 'criterion' | 'command'>>;
export function commandPaths(command: string, workdir: string): string[];
export function isGuarded(file: string, items: Criterion[], workdir: string, patterns: string[]): string | undefined;
export function decideAutoAccept(f: FrameRecord, e: Evidence, judge: HarnessConfig['judge'], workdir: string): AutoDecision;
export function renderEvidence(e: Evidence, d: AutoDecision, judge: HarnessConfig['judge']): string;
export function collectEvidence(o: { workdir: string; runDir: string; frame: FrameRecord; git: Git;
  exclude: string[]; judge: HarnessConfig['judge']; onCheck?: (r: CheckResult) => Promise<void> }): Promise<Evidence>;

// core/engine/budget.ts
export interface BudgetLimits { cap: number; soft: number; hard: number }
export type BudgetAction = 'none' | 'soft' | 'hard';
export class BudgetGuard {
  constructor(limits: BudgetLimits);
  /** Feed one usage event; returns the action to take now (each of soft/hard fires once). */
  observe(e: Extract<AgentEvent, { type: 'usage' }>): BudgetAction;
  readonly max: number;          // max contextTokens observed
  readonly overCap: number;      // count of observations with contextTokens > cap
}

// core/engine/frame-runner.ts
export interface RunResult {
  reason: DoneReason; continuation?: Continuation; error?: string;
  budget: 'none' | 'soft' | 'hard';  // highest threshold reached in this run
  maxContextTokens: number; requests: number;
  lastText: string;                  // last assistant text block (for auto-summary)
  filesTouched: string[];            // paths from write/edit built-in calls
}
export interface FrameRunner {
  run(frame: FrameRecord, req: Omit<FrameRequest, 'outputGuard'>, limits: BudgetLimits): Promise<RunResult>;
  /** Interrupt the run in progress (no-op when idle). */
  interrupt(): Promise<void>;
}
/** createFrameRunner({provider, events, runDir, budget}): wraps harness tools for the soft footer, builds
 *  the outputGuard, logs usage/tool/budget events; rethrows ContinuationRejected and ProviderIntegrityError. */

// core/engine/stack-engine.ts
export interface StackEngine {
  start(input: { kind: 'text' | 'file'; source: string }): Promise<RunRecord>;
  resume(opts: { answer?: string }): Promise<RunRecord>;
  /** Interrupt the active run: active frame `pending` (resumed), run `interrupted`. */
  interrupt(): Promise<void>;
  readonly runDir: string | undefined;   // set by start, or given in the deps for resume
}
/** createStackEngine({config, workdir, provider, clock?, git?, runsDir?, runDir?, retryDelayMs?,
 *  freshRunner?, renderReport?, onEvent?}); one engine drives one run. */

// core/engine/watchdog.ts (provider-neutral; §8.1)
export type WatchRule = 'context' | 'token_rate' | 'stall' | 'retries' | 'budget_usd' | 'budget_tokens';
export interface WatchAlert { rule: WatchRule; scope: 'frame' | 'run'; frame?: string;
  value: number; threshold: number; since: string }
export interface Watchdog {
  replay(events: readonly HarnessEvent[]): void;   // rebuild state and latches from a log; emits nothing
  resumed(): void;                                 // restart the stall clock, clear the recorded stop
  observe(e: HarnessEvent): Promise<void>;         // update state; evaluate the rules on check-types
  check(now?: string): Promise<void>;              // evaluate all rules, emit alerts/clears, rewrite watch.json
  start(): void; stop(): void;                     // the tick timer (unref'd, idempotent)
  finish(status: RunStatus): Promise<void>;        // final check; watch.json carries the final status
  snapshot(): WatchFile;
}
/** createWatchdog({config, runDir, runId, clock, emit, onBudgetBreach?, notify?}); `notify(kind, alert)`
 *  is called from raise() only (kind `watchdog`, and `watchdog_stop` once per run session) and must return at once. */

// core/engine/notify.ts (provider-neutral; §8.2)
export type NoticeKind = 'escalation' | 'run_end' | 'watchdog' | 'watchdog_stop';
export interface Notice { ts: string; runId: string; runDir: string; workdir: string; kind: NoticeKind;
  frame?: string; summary: string; status?: RunStatus; error?: string;
  escalation?: string; question?: string; options?: string[]; path?: string;
  rule?: WatchRule; scope?: 'frame' | 'run'; value?: number; threshold?: number; resume?: string }
export interface Notifier {
  readonly enabled: boolean;                       // an outbox or a command is configured
  readonly outbox: string | undefined;             // the resolved outbox path
  send(body: Omit<Notice, 'ts' | 'runId' | 'runDir' | 'workdir'>): void;  // queue; returns at once
  flush(): Promise<void>;                          // resolves when the queue is empty; never rejects
}
/** createNotifier({config: config.notify, workdir, runDir, clock, emit}) */
```

---

## 5. Stack lifecycle

The engine is an iterative state machine over `run.json.stack` (bottom frame
last). After every transition it persists `run.json` and the touched frame
records, so a killed process resumes from the last transition (§10).

### 5.1 Intake (no model call)

1. Create run id `YYYYMMDD-HHMMSS-<slug>` (slug: first 5 words of the goal
   text, or for a file input of its first `# ` heading (file name when it has
   none), kebab-case, max 40 chars) and the run directory (§7). Acquire the run lock.
   Before creating anything: `git.assertRepo()` on the workdir; failure is a
   startup error (exit 2, §10).
2. Input:
   - Text: `goal.md` = the text verbatim.
   - File: copy the file to `input.md`; `goal.md` =
     `Drive the plan in <runDir>/input.md (copied from <original path>) to done.`
     followed by a blank line and the file's first `# ` heading line, if any.
3. `run.json`: `status: running`, `phase: background`, config snapshot. Phase `background` is
   resolved by §5.2a, else §5.2.
4. Event `run_start`.

### 5.2a Charter from the plan (no model call)

Applies when `config.charter.mode` is `auto` (default), the input is a file, and the file carries
at least one acceptance item. Deterministic code (`plan-charter.ts`, core, no provider) builds the
charter; no background frame runs (DECISIONS D8: the frame costs about $0.05 and 28 s per run).
`charter.mode` `survey` runs §5.2 for every input; a text goal or a plan without acceptance items
runs §5.2.

Parsing (`parsePlan`): BOM and CRLF tolerated; fenced code blocks ignored. The first level-1
heading is the title; later level-1 and level-2 headings are sections. Acceptance items are the
list items under an `Acceptance:` marker line (also `**Acceptance**:`, `Acceptance criteria:`),
under a `## Acceptance` section, or under a deeper `Acceptance` heading; bullets (`-`, `*`, `+`)
and numbered items; deeper-indented lines continue an item. An item is tagged with its section
(else the title, else `Plan`). A marker with an empty list counts as none.

Charter (`planCharter`): `intent` = title and opening paragraph; `criteria` = every acceptance
item, verbatim, as `[<section>] <text>`, in document order (no size cap); `values` = the plan file
is the specification; `scope` = the section headings (a section without items is marked).

Steps: write `background.md` (`planBackground`: states that no survey ran and the root surveys the
project itself), `charter.md` (`renderCharter`), event `charter {source: plan, criteria, chars}`;
`run.json`: `phase: main`, `charterSource: plan`; continue at §5.3. The step is idempotent: a
resume in phase `background` without a frame recomputes it.

### 5.2 Background frame

Runs when §5.2a does not apply.

1. Create frame `background` (depth 0, tier `config.models.background`, no
   parent), head = `renderBackgroundHead({goal, workdir, runDir, inputPath?, backgroundMaxTokens?})`: the goal, the workdir path,
   the run directory path, and the instruction: survey what the goal needs
   (read the input file, explore the code), record details as notes, define
   the goal, and finish with `complete_step` carrying the **distilled
   background** as `summary` (≤ `distill.backgroundMaxTokens`: what exists,
   constraints, priorities, file references), the **goal definition** as
   `charter` (intent, observable success criteria, values and judgements,
   optional baseline and scope), and the root's first breadcrumb as `next`.
   Defining the goal: when the input is a plan, its deliverables, acceptance
   criteria and stated priorities are the definition, restated in the
   charter. Otherwise derive it from the goal text and the project's guidance
   (README, docs, conventions). When no observable criteria can be derived,
   `escalate` with a proposed definition as `context` and alternatives as
   `options`; otherwise proceed without asking.
2. Execute it as a frame (§5.4). It may hand off steps (inherit) and fresh children.
3. On pop with outcome `done` or `partial`: write its summary to
   `background.md`, `renderCharter(charter)` to `charter.md` (event
   `charter`), and `next` to `run.json.rootNext`; `phase: main`, `charterSource: survey`; continue at
   §5.3. On any other outcome: run `failed` with the frame's summary.

### 5.3 Root frame

1. Create frame `root` (depth 0, tier `config.models.frame`, `next` =
   `run.json.rootNext`), head = `renderRootHead({goal, charter, background, runDir,
   workdir, frameId, cap, survey?})` over `goal.md`, `charter.md`, `background.md`. `survey` is
   `<runDir>/input.md` when `run.json.charterSource` is `plan`.
2. Execute it as a frame (§5.4). On root pop:
   - `complete_step` outcome `done` → run `done`; write `report.md` (§7.8),
     including the root's assessment against the goal definition;
     `phase: finished`.
   - `fail_step`, or outcome `partial`/`blocked`, or `overflow`/`exhausted`
     beyond retry limits → run `failed`; write `report.md`.

### 5.4 Executing a frame (all kinds except `delegate`)

Let F be the bottom frame of the stack.

**A. Head turn** (when F has no anchor and has a head turn: the root,
the background frame, and step frames when `stepHeadTurn` is true):
1. Request: `continuation` = the parent's anchor continuation (none for
   background/root); `prefix` = `[user: renderPrefix(F)]` (used when no
   continuation; it ends with F's head); `append` = `head(F) + HEAD_TURN_SUFFIX` with a
   continuation, `HEAD_TURN_SUFFIX` alone without one (the prefix already holds the head), where
   `HEAD_TURN_SUFFIX` (§6.4, the variant of `descent.mode`) asks for the
   frame's checkpoint contract with no tool calls; `maxTurns: 1`.
2. Result `end_turn` → store the last assistant text as `approach.md`; anchor
   = `{continuation: result.continuation, version: n+1, contextTokens:
   result.maxContextTokens}`; F `running`; F.pending = `{kind:'first'}`.
3. Any other result → retry once without continuation (fallback, §5.6);
   a second failure → F pops with outcome `failed`, summary "head turn failed:
   <reason>".

**A'. First cycle without a head turn** (a step frame, `stepHeadTurn` false;
F has no anchor). There is no separate head request. The first cycle's request
has `continuation` = the parent's anchor continuation (none for a provider
without native continuation, or when the parent has none) and `anchorAt:
'first_assistant'`; `append` = `head(F)` + a blank line + `renderCycle(F)` with
a continuation, `renderCycle(F)` alone otherwise (the `prefix`,
`[user: renderPrefix(F)]`, ends with F's head). When the run ends, the anchor
is stored: `{continuation: result.continuation (the first assistant message,
absent when none exists), version: 1, contextTokens: the context of the
request that wrote that message}`, the message text is stored as `approach.md`,
and the engine logs `anchor {frame, anchorVersion, contextTokens, at:
'first_assistant', native}`. A step that never writes a text message before
its tool calls has an anchor without continuation: its later cycles and its
children send the rendered prefix. A `ContinuationRejected` on the first
cycle reruns it from the rendered prefix; on a later cycle it drops the
anchor's continuation (version + 1) and continues from the rendered prefix.
Cycles 2 and later fork from the anchor as in B.

**B. Cycle** (F has an anchor):
1. Clear F's intent. Request: `continuation` = F.anchor.continuation;
   `prefix` = `renderPrefix(F)` + assistant `approach(F)` (only for providers
   without native continuation); `append` = `renderCycle(F)`, rendered
   before `cycles` is incremented (the message reads "Cycle <cycles + 1>");
   `maxTurns: limits.maxTurnsPerCycle`. Run via the frame runner with F's
   budget limits (§8). Increment `cycles` after the run.
2. Branch on the result and F's recorded intent:

| Result / intent | Transition |
|---|---|
| `end_frame` + intent `push` | Create child C: kind `step`, depth F.depth+1, tier `intent.tier ?? config.models.frame`, task = intent.task, `contract = {criteria, then, items?}`, `next = intent.next`, head = `renderStepHead({frameId, depth, parent, brief, criteria, refs, task?})` with `refs` as absolute paths. F.next = intent.then. Linked task → `in-progress`, `frame: C`. C.baseline = a work-tree snapshot (`git.snapshot`, §5.10). F → `waiting`; push C on the stack. Event `push` (with `baseline`). |
| `end_frame` + intent `complete` | F's summary = intent.summary; outcome = intent.outcome; files = intent.files; assessment = intent.assessment. Linked task: `done` → stays `in-progress`, Evidence += summary, Log += "completed by <F.id>; awaiting verdict"; `partial` → stays `in-progress`, Log += "partial: <first line>"; `blocked` → status `blocked`, Log += summary first line. Pop F (§5.5). |
| `end_frame` + intent `fail` | summary = "failed: " + reason; outcome `failed`; linked task → `blocked`, Log += reason. Pop F. |
| `end_frame` + intent `escalate` | F → `escalated`; run → `escalated`; event `escalation`; release lock; exit 3. |
| `interrupted` after budget `hard` | outcome `overflow`; summary = `renderAutoSummary(F, result)`. If F is the root or background frame: `consecutiveOverflows += 1`; when ≤ `limits.maxConsecutiveOverflows`, F.pending = `overflow_retry` and run another cycle; else pop with outcome `overflow`. Other frames pop with outcome `overflow`. |
| `max_turns` | outcome `exhausted`; summary = auto-summary; same handling as `overflow`. |
| `end_turn` (no frame tool) | `nudges += 1`; when ≤ `limits.maxNudges` (default 2) F.pending = `nudge(no_frame_tool)` and run another cycle; else pop with outcome `failed`, summary = auto-summary. |
| `error` | Retry the same cycle once after 10 s; a second error (auth, network, unknown text: the provider's, not the frame's) interrupts the run (resumable with `harness resume`, exit 4) with the stack intact; a `cycle_end` event with `interrupt: true` records the error text; no frame is popped `failed`. A `ContinuationRejected` triggers the fallback (§5.6) instead and does not count as an error. |
| `error`, throttled | The error text names a usage or rate limit (`core/engine/throttle.ts`: usage limit, hit your limit, rate limit, 429, 529, overloaded). The engine logs a `throttled` event and retries the same cycle (or head turn) every `throttle.retrySeconds` (default 300) until the limit lifts; throttled attempts never count as errors. Past `throttle.maxWaitSeconds` (default null = indefinitely) it logs `throttle_gave_up` and the run becomes `interrupted` (resumable with `harness resume`). An interrupt during the wait takes effect within a second. |

A successful `end_frame` resets `consecutiveOverflows` and `nudges` to 0.

Verdict gate. While F.awaitingVerdict is set, `handoff` (except a fresh handoff
without a task, a cheap read before judging) and
`complete_step` return `isError` "judge step <child> first (judge_step)";
`fail_step` and `escalate` are allowed. The gate survives overflow retries,
nudges and resume (it is stored in `frame.json`). Every popped step frame that has a task is
judged, whatever its outcome (the gate is set only for tasked children); an
untasked step or fresh child needs no judgement (a fresh child returns inside
the calling cycle, §5.7).

`judge_step` (`accept`) that sets a task `done` commits it at once (§5.9). After every cycle, whatever its result, the engine runs the commit step
(§5.9) for any task that reached `done` during the cycle through
`task_update` (no agent is running while it
commits). Work a root or background frame does itself under lazy descent
lands the same way: it sets the task done with evidence through `task_update`
and the cycle-end commit step commits it.

### 5.5 Pop

1. F.status = outcome (`done` for `done`/`partial`/`blocked`; otherwise the
   outcome name), `endedAt`; write `summary.md`; event `pop` with `{outcome,
   maxContextTokens, requests, cycles}`.
2. Remove F from the stack. If the stack is empty, F was the background or
   root frame: continue at §5.2 step 3 or §5.3 step 2.
3. When F is a step frame with a task, the harness gathers its evidence (§5.10) and may auto-accept it.
4. Parent P: status `running`; P.pending = `{kind:'pop', child: F.id}`;
   when F is a tasked step frame without a verdict, P.awaitingVerdict = F.id. Continue at §5.4 B
   with P. P's next cycle starts from P's anchor.

**What the parent retains after a pop.** Exactly: the conversation up to P's
anchor (the system prompt, P's ancestors' heads and approaches, P's head, P's
approach), followed by one new user message, the cycle message, whose
"Last step result" section holds F's id, task id, outcome, the first line of
F's brief and the criteria P set at push, F's summary
(≤ `distill.summaryMaxTokens`), F's assessment, file list and, for a step frame, the evidence block (§5.10), and whose
"Next" section holds P's own breadcrumb (the `then` P gave at push). Nothing else from F, and
nothing from P's previous cycle (its tool calls, reads, or reasoning), is in
P's context. Durable facts from that cycle are in tasks, notes and the plan,
which the cycle message renders.

### 5.6 Continuation fallback

Triggered when a cycle or head turn throws `ContinuationRejected`, or the
provider lacks `nativeContinuation`.
- Head turn: rerun with no continuation; `prefix` = `renderPrefix(F)`.
- Step frame without a head turn: no head turn is rerun. First cycle: rerun
  it with `prefix` = `[user: renderPrefix(F)]` and no continuation. Later
  cycle: the anchor keeps its version + 1 and loses its continuation, then the
  cycle runs from the rendered prefix. Event `continuation_fallback`.
- Cycle (native provider, frame with a head turn): re-anchor — rerun F's head turn with no
  continuation (prefix = `renderPrefix(F)`, which ends with F's head), store
  the new anchor (`version + 1`), then run the cycle from it. Event
  `continuation_fallback {frame, anchorVersion, error}`.
- Cycle (non-native provider): every cycle sends
  `[user: renderPrefix(F), assistant: approach(F)]` as `prefix`.
Children created after a re-anchor fork from the new anchor.

### 5.7 Fresh handoffs

`handoff` with context `fresh` runs one child frame synchronously inside the tool handler (§6.2).
The child is kind `delegate`, never enters `run.json.stack`, and cannot hand off.
1. Checks as §6.2 (gate unless untasked; refs; task; frame limit). Create frame C: kind `delegate`,
   parent = calling frame, depth parent+1, tier = args.tier (default `models.child`; read-only: `lead.inquiryTiers.survey`),
   `task` and `contract` when given, head = `renderFreshHead({brief, refs, next?, criteria?, task?})`.
   Event `frame_start` (with `task`). A task becomes `in-progress` with `frame` = C, and the harness
   snapshots the work tree as C's baseline.
2. The injected fresh runner (`createFreshRunner`) makes one run: no continuation, `prefix: []`,
   `append` = head, system = `DELEGATE_SYSTEM`, tools = `delegateToolset()`, `maxTurns:
   limits.maxTurnsPerDelegate`, budget = delegate limits (§8, `budget.delegateCap`).
3. `end_frame` with a `report` intent → outcome and summary from the report.
   `end_turn` without `report` → one nudge run from `result.continuation`
   (append "Call report now with what you have."), then outcome `failed`
   with auto-summary. `interrupted` (hard) → `overflow` + auto-summary.
   `max_turns` → `exhausted` + auto-summary. `error` → `failed`.
4. Record C's outcome (status, files, requests, endedAt, summary), event `delegate` (with `task`).
   A tasked child also gets the task log of §5.4 (completed by C; awaiting verdict), then its
   evidence (§5.10; skipped on interrupt), and the caller's gate is set unless the harness
   auto-accepted. The tool returns `renderFreshResult` to the caller, and the caller's cycle continues
   (`endFrame: false`). A child without a task: summary only, no evidence, no gate, no commit.
Fresh children cannot hand off.

### 5.8 Lifecycle in one picture

Eager descent (`descent.mode` eager):

```
intake → [background frame: head turn → cycles (push/pop children) → complete(summary, charter, next)]
       → background.md, charter.md
       → [root frame: head turn → cycle 1 (no tasks: push planning step)
            → step frame (plan): head turn → cycle: task_create×N, plan_write, complete → pop
          → cycle 2 (plan + tasks rendered): judge_step(plan step) → push step for T-0001
            → step frame: head turn → cycles (edits, fresh handoffs, maybe sub-steps) → complete(assessment) → pop
          → cycle 3: judge_step(accept → T-0001 done; commit at cycle end) → push next step
          … → complete_step(done, assessment against the charter)] → report.md
```

Lazy descent (default): the root's first cycle surveys and works the goal
itself (task_create, edits, task_update done with evidence; the cycle-end
commit step commits each), pushing a step only past the context threshold,
for separable work, or for a cheaper tier; a goal that fits one frame
completes with no pushes. A pushed step has no head turn: its first cycle
forks from the parent's anchor with the step head and cycle message, and its
first assistant message is its anchor.

### 5.9 Commit per completed task

When a task reaches `done`, the harness — deterministic engine code, never
the agent — commits the workdir changes on the current branch:

1. Trigger point: the end of every cycle, for tasks returned by
   `TaskStore.uncommitted()`. A task reaches `done` through the
   parent's `judge_step` verdict `accept` on the step that worked it, through the harness's
   auto-accept (§5.10; committed at the pop, before the parent's next cycle), or
   through `task_update` by a non-step frame, which commits at once, inside the tool call
   (`ToolDeps.onTaskDone`), so a frame that finishes several tasks in one cycle gets one
   commit per task. The other paths commit between model runs.
2. Message: subject `<T-id>: <title>`; body = the first line of the
   accepted step's summary (judge_step path), else the first line of the
   `evidence` text given to `task_update`, else the task's `summary`.
3. `git.commitAll(message, ['.harness', <runsDir if inside workdir>])`.
4. Sha returned: task `commit: <sha>`, Evidence += `commit <sha>`, Log +=
   `<ts> committed <short sha> by harness`; event `commit {task, sha}`.
5. Nothing staged: task `commit: none`, Log += `<ts> nothing to commit`;
   event `commit_skipped {task}`.
6. Git error (e.g. a hook rejects): task keeps status `done` and no `commit`
   field; Log += `<ts> commit failed: <first stderr line>`; event
   `commit_failed {task, error}`; the run continues, and the task is retried
   at the next trigger point. `status` lists such tasks.

When several tasks reach `done` in one cycle, the first commit (in
closed-at order) holds all changes; the others are `commit_skipped`.
Agents never commit, push or switch branches (system prompt, §6.4).

### 5.10 Step evidence and auto-accept

The parent judges a popped step on evidence the harness gathers, next to the child's own report.
`handoff` criteria may each carry a check command (a test, a build, a grep); the pusher writes
it, and a step frame has no tool that edits its own contract.

**Baseline.** At a tasked handoff the harness snapshots the work tree (`git.snapshot`, excluding `.harness`,
the runs directory and the notify outbox) and stores `child.baseline = {tree, at}`. A snapshot
failure logs `error {where: 'evidence'}`; the run continues without a baseline.

**Evidence at pop** (`finishPop`, idempotent, rerun on resume). Only a tasked child has evidence: a step frame with a task and a parent, or a tasked fresh child (gathered right after its run). For such a frame with no `evidence` record:
1. Diff: snapshot again and `git.diffTrees(baseline, now)`: stat lines and changed files. A missing
   baseline, a Git without `snapshot`/`diffTrees`, or a git error gives `unavailable (<reason>)`.
2. Checks: each `contract.items[i].check`, in order, sequentially, in the workdir, for every
   outcome. Each runs with `judge.shell` (default: the platform shell), stdin closed, `CI=1`, a
   timeout of `judge.checkTimeoutSeconds` (the process tree is killed on timeout). Output goes to
   `evidence/<frame>/check-<n>.log` (last 64 KiB); the evidence keeps the last
   `judge.outputTailChars` characters. Event `check {child, n, exit, timedOut, ms}` after each.
3. Decision (`decideAutoAccept`), below.
4. Write `evidence/<frame>/evidence.md` (the block the parent reads), `evidence.json`
   (structured), set `child.evidence`, event `evidence`.
5. On `accepted`: events `auto_accept` and `judge {by: 'harness'}`; the verdict `accept` is set
   with `by: 'harness'` (same effects on the task as `judge_step`), and the task is committed at
   once (§5.9). On `refused` with the switch on: event `auto_accept_refused {child, reason}`.
6. The parent's `awaitingVerdict` is set only when the child has no verdict.
An unexpected failure in 1-4 is logged as `error {where: 'evidence'}`; a run never fails on
evidence. A kill between steps reruns from the first missing record.

**Auto-accept rule** (`decideAutoAccept`). With `judge.autoAccept` true (default false) a step is
accepted without a model call when all hold; the first failing condition is the refusal reason:
outcome `done`; every criterion is given in the list form and carries a check; the diff is
available; every check exited 0 within its timeout; no changed file is guarded. A file is guarded
when it matches, for any criterion, an entry of its `paths`, or a command token that names an
existing file or directory inside the workdir (a directory guards everything below it), or a
glob of `judge.guardPatterns` (default: test directories, `*.test.*`, `*.spec.*`, `*_test.*`,
`test_*.py`, `package.json`, `Makefile`). So a step cannot weaken the checks that judge it and
still pass unreviewed.

**Evidence block** (the body of `evidence.md`, appended to the pop message):
```
Evidence (gathered by the harness):
Diff since the step began: <summary line | no changes | unavailable (<reason>)>
<at most judge.diffStatMaxLines file lines, then "... +K more files">
Checks: <none (no criterion carries a check) | k of m criteria carry a check>
- [pass|fail|timeout] exit <x|none>, <s.s> s - <criterion first line>
  $ <command>
  <output tail, indented>
Auto-accept: <off | accepted: <reason> | refused: <reason>>
```
The block is capped by config (`diffStatMaxLines`, `outputTailChars`, `maxChecks` checks per
push), so the judge's context stays small; every measurement is also in `evidence/`, `events.jsonl`
and `metrics.json` (`judging`, §7.10). Trade-off: a cheap judge (or none) against the guard on
weakened checks; decision D3 in `DECISIONS.md` records the switch and how to compare.

---

## 6. Tools

### 6.1 Built-ins

Worker frames and fresh children get the six coding built-ins (`read`, `write`, `edit`,
`shell`, `glob`, `grep`). Lead frames get none (`builtins: []`); inquiry children get `read`,
`glob`, `grep`, `shell`. The Claude provider maps them to `Read`, `Write`,
`Edit`, `Bash`, `Glob`, `Grep` and exposes no other built-in (R§5, R§8b).

### 6.1a Roles and the lead toolset (`LEAD_SPEC.md`)

A frame has a role, set when it starts from its tier: tiers in config `lead.tiers` (default
`["large"]`) start as **lead**, all others as **worker**; fresh children are always workers. The
role is stored in `frame.json` (`role`) and logged on `frame_start`. A lead frame's request has
`builtins: []`, the system prompt `LEAD_SYSTEM` and the lead toolset: the frame toolset (§6.2) plus
`map_note`, `map_relate`, `map_kind`, `map_view`, `inquire` and `decide`. A worker frame keeps the
frame toolset and the six built-ins. `lead.tiers: []` makes every frame a worker. Each role's tool
list is identical across its frames (cache prefix). The lead's concept map is `<run>/map.json`
(rendered to `map.md`), its decisions `<run>/decisions.md`, and each inquiry's full report
`<run>/inquiries/<id>.md`. `handoff` and `task_create` accept `concepts` (map entry names): their
summaries and pointers enter the child's brief. `inquire` runs an off-stack fresh child (kind
`delegate`, `inquiry` set to its depth) on the tier `lead.inquiryTiers[depth]` with the read-only
built-ins and an inquiry `report` tool (`answer`, `concepts`, `relations`); the harness merges the
proposed entries into the map. `metrics` reports roles, inquiries by depth with USD, map size and
decisions.

### 6.1b Questions mode (`DESCENT_SPEC.md`)

With `lead.mode: "questions"` (default) a frame *uses questions* when it is the root, or when a
`descend` opened it (`descent` set on its record). The model tier picks the model and nothing else:
no frame is labelled lead or worker, and every questions frame, the root included, gets the same
two groups of tools.

- **Tools by depth and rights.** The frame tools `state`, `descend`, `answer`, `fail_step`,
  `escalate` (plus the `map_*` tools when `lead.map`) and the built-ins to work on the material:
  `read`, `glob`, `grep`, `shell` always; `edit`, `write` unless the frame was opened read-only. A
  frame on the last level (`depth == limits.maxDepth`) is offered the same list without `descend`,
  so no frame is left with neither material tools nor a way down. Each frame is told its depth and
  how many levels remain (`## Depth` in its head and in every cycle message); a read-only frame is
  told so. `lead.rootTools: false` gives the root the frame tools only (no built-ins); this is a
  trial switch (`DECISIONS.md` D13).
- **The frame** (`CONCEPTS.md`, `DECISIONS.md` D16). `state(want, picture, readings?, bar?, row, assumptions?)`: `readings` are non-empty statements of what the want could mean; the first state of the root frame (no parent, no earlier state) with fewer than two is refused with a message saying what a reading is; elsewhere they are optional; each call replaces the stored list;
  `picture` 1 to `lead.maxFacts` statements; `row` 0 to 7 bets `{name, why, standing}` with standing
  `untried`, `promising`, `good-enough` or `dead`, names distinct; `assumptions` 0 to 5 `{what,
  check}`. Each call replaces the stored frame, the row included; no rule ties it to the previous
  row. `lead.row` and `lead.openQuestions` are retired and have no effect (kept so old snapshots
  load).
- **No background frame.** A questions run has no background frame and no charter, whatever the
  root tier: the engine moves from phase `background` straight to `main`; the root head holds the
  goal (and the input file text for a file goal) and the Harness lines.
- **The line.** The frame record carries `state` (`want`, `picture`, `readings`, `bar`, `row`, `assumptions`,
  `newest`, `version`), `descent` (`bet`, `why`, `for`, `expect`, `changes`, `worth`, `bar`, `from`,
  `readOnly`), `answer` (`happened`, `surprise?`, `left`, `above`, `pointers`, `ground`) and
  `restateDue`. The breadcrumb is each level's want and newest picture joined with ` > `.
- **Descend.** One move: `descend(bet, for, expect, changes, worth, from, readOnly, tier, scope,
  refs)`; the five texts are required. `bet` names a bet on the caller's row (unknown or `dead` is
  refused). Gates in order: delegate, no state, restate due, bet, caps, refs, depth, read-only
  rights, anchor size. `from: "context"` (default) forks the parent's context like a plan-mode
  inherit step (native continuation, or the rendered prefix as fallback); at the soft threshold it
  is refused and the message names `from: "line"`. `from: "line"` gives the child a head with the
  line, its bet, never the parent's other bets or conversation. The child's head shows the
  bet and why, what it is for, the parent's expectation, what the result would change, the worth
  and the bar. `readOnly: true` opens a child with `read`, `glob`, `grep`, `shell` (no `edit`, `write`) that may build and run but may not change the project; its
  children are read-only too (`readOnly: false` is refused), and an omitted `readOnly` inherits. A
  read-only child writes what it needs outside the project (a temporary directory) and returns its
  findings in its answer. The harness snapshots the work tree when the frame opens (the project may
  already be dirty); an `answer` while the tree differs from that snapshot is refused with the
  changed paths, and is accepted once the frame has restored them (no snapshot or no git: no check). `tier` picks the model
  only; a read-only child without a tier defaults to `lead.inquiryTiers.survey`, others to
  `models.child` (default `medium`; the root and plan mode keep `models.frame`). Every descent
  pushes an on-stack child (a record-and-attach like `handoff` inherit). `inquire` stays in plan
  mode only.
- **Restatement.** `restateDue` is set on the parent when a child returns, and cleared by `state`;
  `descend` is refused while it is set. The new state replaces the stored one.
- **Answer.** `answer(happened, surprise?, left, above, pointers, ground)`: at most
  `lead.maxAnswerFacts` (default 5) statements in `happened`; more is refused with a message that
  points to a report file (`<run>/scratch/<frame>/report.md`); a read-only frame is told to merge
  instead. `left` is required and `surprise` is optional (given only when something turned out differently from what was expected; without it the resume message, `line.md` and the commit body show no surprise line); `ground` is one of `want-met`, `worth-spent`,
  `want-no-longer-holds`, `nothing-worth-its-cost`. The parent's resume message shows what it
  expected next to what happened, the surprise, what was left, what matters above and the ground.
  `none`, `nothing`, `no`, `no surprise`, `n/a` count as no surprise in events and metrics.
- **Commit.** The answer of a frame that may change things (not read-only; the root included)
  commits the work tree (`<frame id>: <bet>`, body = happened, `Surprise:`, `Left:`, `Ground:`) and
  adds `commit <sha>` to the answer's pointers; a read-only frame never commits (its work tree is checked against its opening state instead). A parent's own
  uncommitted changes at descent time end up in its child's answer commit; accepted for now.
- **Run record.** `<run>/line.md` is an append-only journal of every state, descent and return; a
  state prints `Want:`, `Picture:`, `Readings:`, `Bar:`, `Row (laid out|changed|unchanged):` and `Assumptions:`;
  a descent header reads `(from line|context, read-only|may change, <tier>)` and carries `Bet:`,
  `For:`, `Expects:`, `Changes:`, `Worth:` and what the parent had taken in with its own tools
  since its last state; a return prints `Happened:`, `Surprise:`, `Left:`, `Above:`, `Ground:` and
  `Pointers:`. Events: `state` (`picture`, `bets` counts by standing, `assumptions`, `readings`, `restated`,
  `rowChanged`), `descent` (`bet`, `from`, `readOnly`, `tier`), `answer` (`happened`, `pointers`,
  `surprise`, `ground`); the `push` event of a descent child adds `toolCallsSinceState`. Metrics add
  per-frame `from`, `readOnly`, `picture`, `bets`, `assumptions`, `restatements`, `rowChanges`,
  `bet`, `expect`, `surprise`, `ground`, the parent's `toolCallsSinceState`, lead `descents` by
  `from`, and lead `behaviour` (descents, with an expectation, answers, surprised, frames with readings, restatements,
  row changes, returns by ground, early returns), printed as the `behaviour:` line. Old run records
  (state with `facts`/`open`, descent with `question`) read without error; those without
  `from`/`readOnly` read as `line`, may change.

#### The trial (ANT-121)

- **descend** takes `rivals: [{bet, expect}]` (2 or 3; each a live bet of the row, none twice) in
  place of `bet` and `expect`, and `compared`. Refusals: `give either bet or rivals, not both`;
  `a trial takes 2 or 3 rivals, you gave <n>`; `rival <name> given twice`; `rivals are read-only ...`;
  `rivals start from your context; leave from out`; `a trial is the comparison; leave compared out`.
  Gates run in the usual order; the `compared` gate is last and applies to a single descent that
  may change things when `compared` is blank, `compareAsked` is unset, `trials` is empty and no
  child has a changing descent; it sets `compareAsked` and refuses once with the question.
- **Records.** `FrameRecord.trials[]` (`id` `<parent>/T<n>`, rivals, `deliveredAt`, `children`),
  `compareAsked`, `Descent.trial {id,index,of}`, `Descent.compared`, pending `{kind:'trial'}`,
  intent `kind: 'trial'`.
- **Events.** `trial`, `trial_end`; `descent` gains `trial`, `rival`, `of` and `compared`.
- **line.md.** `holds trial` and `trial ... delivered` entries; rival tag `rival i of n`;
  `Compared:` line.
- **Metrics.** The `behaviour:` line appends `trials <t> (<r> rivals); compared <named> named,
  <nothing> nothing; row-of-one questions <a> (<d> followed by a descent)`.
- **Row-of-one question.** `descend` without `rivals`, by a frame with `rowOneAsked` and `descended` unset (its first descent) whose
  row (`betCounts`: bets minus dead) holds exactly one live bet, sets `rowOneAsked` and is refused
  with the whole-want question; the repeat goes through. It runs before the `compared` gate. The
  `compared` question reads "what did you compare this way against, counting what is already
  there that does something like it?".
- **How.** `descend` (a descent that may change things, not a trial or read-only) requires
  `how: 'child'|'settled'` (refused every time without it: "Say whose the how is: ..."). It is
  stored as `Descent.how`, carried by the descent intent and event, shown in the child head
  ("## The how is yours" / "## The how is settled", after "What it is for") and in `line.md` as
  `How:`. `how: settled` from a frame with no trial and no read-only child answer sets
  `settledHowAsked` and is refused once; order: row-of-one, settled-how, compared. The frame's
  next trial, child or settled descent sets `settledHowOutcome` (trial, child, kept). The
  `behaviour:` line appends `how: child <n>, settled <m>; settled-how questions <a> (<t> then a
  trial, <c> then how: child, <k> kept)`.

### 6.2 Frame toolset (background, root, step frames)

One identical list for every frame (keeps the system+tools cache prefix
shared; R§2 "Cache", R§5). Handlers check the calling frame's kind where
semantics differ.

| Tool | Args | Ends frame | Effect |
|---|---|---|---|
| `handoff` | `context: 'inherit' \| 'fresh'`, `brief: string` (≤ `distill.briefMaxTokens`), `tier?: 'small' \| 'medium' \| 'large'` (the child's model tier; default `config.models.frame`), `task?: string`, `criteria?: string \| {text, check?, paths?}[]` (the list rendered ≤ `briefMaxTokens`; how you will judge the child's outcome; `check` is a command the harness runs when a tasked child returns, `paths` the files it depends on; at most `judge.maxChecks` checks; required for inherit and for a tasked handoff), `next?: string` (≤ `BREADCRUMB_MAX_TOKENS`; the child's first moves; required for inherit), `then?: string` (≤ `BREADCRUMB_MAX_TOKENS`; what you do after an inherit child returns; required for inherit, ignored by fresh), `refs?: string[]` (paths of notes, tasks, reports the child should read) | yes (inherit); no (fresh) | `inherit`: records intent `push`; the child is an on-stack step. `fresh`: runs an off-stack subagent (§5.7) and returns `renderFreshResult` (§6.3); the caller's cycle continues. With a `task` the child is judged (`judge_step`, evidence §5.10) and committed as that task on accept; without a task it returns a summary only (no evidence, no gate, no commit). Errors: verdict gate (§5.4 B; not for a fresh handoff without a task); inherit without criteria, next and then; tasked without criteria; more checks than `judge.maxChecks`; inherit depth would exceed `limits.maxDepth` or the anchor is at the soft threshold; task unknown or `done`; a text over its cap; a ref that does not exist; frame limit reached (fresh); fresh without a runner; caller is a fresh child. A ref is an absolute path, a path relative to the run directory, or a path relative to the workdir (first that exists); the child's head lists it as an absolute path. A fresh child's cap is `budget.delegateCap`. |
| `complete_step` | `outcome: 'done'\|'partial'\|'blocked'`, `summary: string` (≤ `summaryMaxTokens`; background frame: ≤ `backgroundMaxTokens`), `files?: string[]`, `assessment?: string` (≤ `summaryMaxTokens`; each success criterion met / not met, with evidence), `charter?: {intent: string, criteria: string[], values: string[], baseline?: string, scope?: string}` (rendered ≤ `planMaxTokens`), `next?: string` (≤ `BREADCRUMB_MAX_TOKENS`) | yes | Records intent `complete`. Errors: verdict gate; root or step frame without `assessment`; background frame without `charter` (with at least one criterion) or without `next`; `charter` or `next` from a non-background frame. Root frame: only `outcome: 'done'` accepted (others error: "use fail_step"). |
| `fail_step` | `reason: string` (≤ `summaryMaxTokens`) | yes | Records intent `fail`. |
| `escalate` | `question: string`, `context: string`, `options?: string[]` | yes | Creates `E-NNNN`, records intent `escalate`. Used for a decision only the user can make, and when the frame is blocked by the harness or its environment (§6.4). |
| `judge_step` | `child: string`, `verdict: 'accept'\|'rework'\|'reject'`, `reason: string` (≤ `summaryMaxTokens`; judged against the criteria you set) | no | Only for the caller's `awaitingVerdict` child (else error). Sets child.verdict (the auto-accept sets it with `by: 'harness'`, §5.10), clears awaitingVerdict. Linked task: `accept` + child outcome `done` → status `done` (committed at once, §5.9); `accept` + other outcome → status unchanged, Log += "accepted <outcome>: <reason first line>"; `rework` → `in-progress`, Log += "rework: <reason first line>"; `reject` → `blocked`, Log += "rejected: <reason first line>". Event `judge`. Returns the task's new one-line status (or "recorded" when no task). |
| `task_create` | `title`, `summary`, `description`, `acceptance`, `priority?`, `order?`, `parent?` | no | Creates `T-NNNN`; returns id and path. |
| `task_update` | `id`, `status?`, `title?`, `summary?`, `priority?`, `order?`, `acceptance?`, `evidence?` (appended), `log?` (appended) | no | Updates; returns the new one-line status. Error: a step frame sets `status: done` (a step's task becomes done when its parent accepts it with `judge_step`; the root may set done directly). |
| `task_list` | `status?: TaskStatus[]`, `parent?` | no | Table `id | status | priority | order | title`, ≤ 100 rows, then "+N more". |
| `task_show` | `id` | no | The task file text (passed through `outputGuard`). |
| `note` | `title`, `body` | no | Upserts `notes/<slug>.md`; returns path. |
| `plan_write` | `text` (≤ `distill.planMaxTokens`) | no | Overwrites `plan.md` (the distilled plan: approach, order, risks, task ids). Event `plan_write`. |

Every handler records `{frame, tool, ok}` in the event log; frame-ending
handlers write the intent through `FrameStore.setIntent` and return
`{content: 'recorded'}`. `BREADCRUMB_MAX_TOKENS = 400` is a constant in
`core/tools/frame-tools.ts`.

Claude aliases (safety net, R§8b): `TodoWrite → mcp__harness__task_create`,
`Agent → mcp__harness__handoff`. A stray call reaches our handler and fails
schema validation with an error naming the right tool.

### 6.3 Fresh child toolset

Built-ins plus:

| Tool | Args | Ends frame | Effect |
|---|---|---|---|
| `report` | `outcome: 'done'\|'partial'\|'blocked'\|'failed'`, `summary: string` (≤ `summaryMaxTokens`), `files?: string[]` | yes | Records the delegate's result. |
| `note` | as above | no | |
| `task_show` | as above | no | Read-only task access. |

`renderFreshResult(frames, runDir, C, summary)` (the only text the caller receives):

```
handoff <C.id> fresh (<tier>) task <T-id|none> outcome: <outcome>; max context <maxContextTokens>
<summary>
files: <comma-separated files, or "none">
transcript events: events.jsonl frame=<C.id>
[Criteria you set:\n<criteria>\n<evidence block, §5.10>\n<"Accepted by the harness (auto-accept): <reason>. No judge_step needed." | "Judge it now: judge_step child=<C.id>.">]   (tasked child only)
```

### 6.4 System prompts (`core/engine/prompts.ts`)

The frame system prompt is one string for all non-fresh-child frames of a run,
chosen by `descent.mode`: `frameSystem(config.descent)` returns
`FRAME_SYSTEM_EAGER` (eager) or `frameSystemLazy(pushAtFraction)` (lazy;
`FRAME_SYSTEM` is the lazy text at the default fraction). It contains no
frame-specific text. The lazy text states the shared rules below and,
instead of the checkpoint and division-of-labour bullets of the eager text:
- the objective: cost efficiency with output quality and preserved context;
  delegation has no value in itself, a strong model doing work itself is right
  when the work needs that reasoning and its context stays small;
- survey the goal, then work it; each cycle message shows the
  frame's context use; hand off only when the remaining work would take
  the context past about `pushAtFraction` of the cap (default 45%), is
  separable enough to hand off with a self-contained brief, or suits a cheaper
  tier without meaningful quality loss; otherwise keep working; a goal that
  fits one frame finishes with no handoffs;
- the lead role of a large-tier frame: plan, decide, write specs and judge; do small work and
  integration fixes itself; hand the implementation of a settled design and its build/test loop to
  medium steps (handoff, context inherit, task, spec-grade brief, check commands) and bulk
  reading to fresh small handoffs; goals that stay under the delegation thresholds (§8) finish in
  one frame with no handoffs;
- the tier guidance (settled-design steps on medium, large for open design,
  subtle bugs, cross-cutting work; a fresh handoff without a task on small for bulk reading, searching and summarising, which keeps the frame's own context lean (the model gets the summary, not the files); a tasked handoff is one task, judged and committed as that task; untasked children need no judgement);
- work done in the frame itself lands as task commits (one task at a time; set it
  done with evidence before starting the next; the harness commits it at that moment).

The eager `FRAME_SYSTEM_EAGER` states:
- You run inside a context-stack harness. Your context is a stack: the goal,
  its definition and background at the top, then the brief of each step down to yours.
  When you hand off with context inherit, your current work is discarded from context; when the
  child returns you resume from your frame's head with a status message. Record
  anything you need later in tasks, notes or the plan before such a handoff.
- Keep context small: read files narrowly. Keep your own context lean: send bulk reading, searching and summarising to a fresh handoff without a task on tier small; you get its summary, not the files. Hand off one task per step (context inherit, with the task).
- Every reply sequence ends with exactly one of `handoff` (context inherit), `complete_step`,
  `fail_step`, `escalate`; a fresh handoff returns into the cycle.
- Summaries are distillations: outcome, decisions, what changed (paths),
  what remains. No narrative.
- Briefs are self-contained: the child sees your head, not your current work.
- Never commit, push, or change git branches; the harness commits each
  completed task itself.
- Escalate when the goal cannot proceed without a user decision, or when you are blocked. Blocked means the harness lacks a capability you need, a harness bug, or a technical restriction (environment, tooling) stops you; then stop all work and escalate and do not work around it. A feature missing from the target project is not a blocker: you may change the target within your mission.
- Each frame is a checkpoint. When your work narrows to a subgoal, hand it off
  with a self-contained brief, the criteria you will judge it by (a list;
  attach a check command to each criterion a command can verify: a test, a
  build, a grep), the child's first moves (`next`), and what you will do after it returns
  (`then`). Reference the notes, tasks and reports it needs with `refs`.
- When a step returns, judge it against the criteria you set and the harness
  evidence in the step result (diff stat, check results); the step's report is
  its own claim (`judge_step`) before you complete or hand off again. An untasked child needs no judgement. A step the harness
  auto-accepted needs no `judge_step`. Accept only what meets them; send back
  (`rework`) what is close; reject what is wrong. Then fold the result into
  tasks and the plan, and follow your breadcrumb: hand off the next step, or
  complete.
- Complete with an assessment: each criterion of your head (the root: each
  criterion of the goal definition, compared with its baseline) met or not,
  with evidence.

`DELEGATE_SYSTEM`: you are a subagent with a small context; do exactly the
brief; write long outputs to files; finish with `report`; when the brief lists success criteria and a task, its caller judges the work against them, so it reports evidence for each. A fresh child has no `escalate`
tool: when it is blocked (the harness lacks a capability it needs, a harness bug, or a technical
restriction such as environment or tooling) it stops and reports outcome `blocked` naming the
blocker, and does not work around it; its caller escalates.

`HEAD_TURN_SUFFIX` (eager) and `HEAD_TURN_SUFFIX_LAZY` (lazy; its Tiers
label is replaced by Delegation: work it yourself or hand off (inherit or fresh, with or without a task), on which tier
and why), chosen by `headTurnSuffix(config.descent)`. Eager text: "State your checkpoint contract for this frame in at
most 8 lines, under three labels. Approach: how you will proceed. Success
check: how you will tell the work succeeded, against the criteria above.
After: what you do once it is done or fails (hand off a further step, or
complete and return). Do not call tools in this reply."

`WRAP_UP` (soft threshold steer, §8): "Context budget: <ctx> of <cap> tokens
used. Stop starting new work. Record results (task_update, note), then end
this frame now: complete_step (outcome partial if unfinished) or handoff (context inherit)."

`PUSH_STEER` (push threshold steer, lazy descent, §8): "Context budget: <ctx> of <cap> tokens
used, past the push threshold (<pushAt>). Record your state now (task_update, note, plan). Then
hand off the remaining separable work (handoff, context inherit, with a task, on the cheapest tier
that fits) or end this cycle. Continue yourself only for work that must stay with this frame."

---

## 7. Run directory and file formats

Default location: `<workdir>/.harness/runs/<run-id>/` (`config.runsDir`).
`config.logDir`, when set, replaces `runsDir`: run directories are then
`<logDir>/<run-id>/` (`runsDirFor(config, workdir)` resolves the directory; a relative value
resolves against the workdir, `--log-dir` against the CLI cwd). On
creation of `<workdir>/.harness/`, the harness writes `.harness/.gitignore`
containing `*` so the directory never shows up in the workdir's git status.

```
<run-id>/
  run.json  run.lock  goal.md  input.md?  background.md?  charter.md?  plan.md?  report.md?  metrics.json?
  watch.json                live watchdog snapshot, rewritten on every check (§8.1)
  events.jsonl
  frames/F-0001/{frame.json, head.md, approach.md, summary.md}
  frames/F-0001/states/v1.json  every state version as data, written at each `state` call (§7.7, §7.11)
  evidence/F-0002/{evidence.md, evidence.json, check-<n>.log}   step evidence (§5.10)
  tasks/T-0001-<slug>.md
  notes/<slug>.md
  escalations/E-0001.md
  spill/<frame>-<n>.txt
  sequences.json            {"F": n, "T": n, "E": n}
                            (spill numbers come from an in-memory counter per run directory,
                             seeded from the highest `spill/<frame>-<n>.txt` present)
```

### 7.1 `run.lock`
`{"pid": n, "host": "...", "startedAt": "..."}`. Acquired with exclusive
create; a lock whose pid is not alive on this host is stale and replaced
(event `stale_lock`). `status` never takes the lock.

### 7.2 `run.json`
The `RunRecord` of §4.3, pretty-printed JSON.

### 7.3 Frames
`frame.json` = `FrameRecord`. `head.md`, `approach.md`, `summary.md` are
plain text, written once each (approach rewritten on re-anchor).

### 7.4 Tasks — Anthill-item shape
File `tasks/T-NNNN-<slug>.md` (slug fixed at creation). YAML frontmatter
uses Anthill backlog field names where they apply (`anthill-cli/docs/BACKLOG_V2_SPEC.md` §1):

```markdown
---
id: T-0003
title: Add budget command
summary: `budget set <category> <amount>` persists per-category monthly budgets.
status: in-progress          # new | in-progress | blocked | done | discarded
priority: normal             # high | normal | low
order: 3
parent: T-0001               # optional
frame: F-0007                # last frame that worked it
commit:                      # sha of the task's commit, or none (§5.9)
created-at: 2026-12-20T22:40:00Z
updated-at: 2026-12-20T23:05:00Z
closed-at:                   # set when status becomes done or discarded
---

## Description
...

## Acceptance
...

## Evidence
...

## Log
- 2026-12-20T22:40:00Z new by F-0004
- 2026-12-20T22:51:12Z in-progress by F-0007
```

Status changes always append a Log line `<ts> <status> by <frame>`. The
commit step (§5.9) writes `commit`, an Evidence line and a Log line. Status is
a record, not a gate: every transition is allowed.

### 7.5 Notes
`notes/<slug>.md`: first line `# <title>`, blank line, body. Upsert by slug
of the title.

### 7.6 Escalations
`escalations/E-NNNN.md`: frontmatter `id, frame, status (open|answered),
created-at, answered-at`; sections `## Question`, `## Context`, `## Options`
(list), `## Answer`.

### 7.7 `events.jsonl`
One JSON object per line, `{ts, type, frame?, ...}`. Types and fields:

| type | fields |
|---|---|
| `run_start` | `input`, `workdir`, `provider` |
| `frame_start` | `kind`, `parent`, `depth`, `tier`, `cap` (the frame's context cap), `task` (steps and tasked fresh children) |
| `head_turn` | `anchorVersion`, `contextTokens` |
| `anchor` | `anchorVersion`, `contextTokens`, `at` (`first_assistant`), `native` (whether a continuation was captured); a step frame without a head turn, at the end of its first cycle |
| `cycle_start` | `cycle`, `pending` |
| `usage` | `requestId`, `input`, `cacheRead`, `cacheWrite`, `output`, `contextTokens` (the request's final counts, one event per request) |
| `provider_report` | `resumed`, `input?`, `cacheRead?`, `cacheWrite?`, `output?`, `costUsd?`, `models?` (one per provider run that ended with a provider result; `costUsd` is the provider's cumulative session estimate, never summed; a forked session starts from its origin's total) |
| `tool_call` | `id?` (the provider's call id), `name`, `builtin?`, `path?` (`read`, `grep` and `glob` only: the absolute target with `/` separators; the frame's working directory when the call names none), `inputChars`, `summary?` (what the call asked, cut to 200 characters: the shell command, the path, the search pattern, the harness tool's main argument; never written content) |
| `tool_result` | `id?`, `name`, `chars`, `isError` |
| `assistant_text` | `text` (what the frame said, cut to 300 characters), `chars` (the full length) |
| `spill` | `tool`, `chars`, `path` |
| `harness_tool` | `tool`, `ok` (one per harness-tool handler call) |
| `budget_soft` / `budget_hard` | `contextTokens`, `threshold` |
| `delegation_steer` | `kind` (`implement` or `ingest`), `chars` (the cycle's running total when it crossed), `threshold` (`delegation.implementChars` or `delegation.ingestChars`; §8; counted in `metrics` as delegation steers) |
| `push_threshold` | `contextTokens`, `threshold` (`floor(cap × descent.pushAtFraction)`; the lazy-descent push steer, §8; counted in `metrics` as push steers) |
| `cap_exceeded` | `contextTokens`, `cap` |
| `cycle_end` | `reason`, `intent`, `maxContextTokens`, `requests` |
| `push` | `child`, `task`, `refs`, `contextTokens?` (the caller's live context at the push: `contextTokens` of its last `usage` event), `sinceAnchor?` (`contextTokens` minus the caller's anchor, at least 0), `baseline?` (the snapshot tree sha) |
| `judge` | `child`, `task`, `verdict`, `by?` (`harness` for an auto-accept) |
| `check` | `child`, `n`, `exit`, `timedOut`, `ms` (one per criterion check run at a pop, §5.10) |
| `evidence` | `child`, `path` (run-dir relative), `diffFiles`, `checks`, `passed`, `timedOut`, `ms`, `auto` (`off`, `accepted`, `refused`) |
| `auto_accept` | `child`, `task`, `checks` (the harness accepted the step without a judge call) |
| `auto_accept_refused` | `child`, `reason` (only with `judge.autoAccept` on) |
| `charter` | `source` (`plan` or `survey`), `criteria` (count), `chars` |
| `pop` | `outcome`, `maxContextTokens`, `requests`, `cycles` |
| `delegate` | `child`, `tier`, `outcome`, `task?` (a fresh child returned) |
| `watchdog` | `rule`, `scope` (`frame` or `run`), `value`, `threshold` (one per rule and frame until the value drops below the threshold; `frame` is the active frame for a run-scoped rule) |
| `watchdog_clear` | `rule`, `scope`, `value`, `threshold`, `reason` (`below` or `ended`) |
| `watchdog_stop` | `rule`, `value`, `threshold` (a budget breach with `hardStop` interrupted the run) |
| `continuation_fallback` | `anchorVersion`, `error` |
| `task` | `id`, `status`, `by`, `evidence?` (first line of the evidence given in the same `task_update` call; used for the commit body, §5.9) |
| `commit` | `task`, `sha` |
| `commit_skipped` | `task` |
| `commit_failed` | `task`, `error` |
| `plan_write` | `chars` |
| `escalation` | `id` |
| `notify` | `kind` (a notice kind, §8.2), `outbox` (boolean: the line was appended), `command` (`ok`, `failed`, `timeout` or `none`), `ms` |
| `error` | `message`, `where` (`watchdog`, `report`, `provider_integrity`, `notify`, …) |
| `run_end` | `status`, `maxContextTokens` (max over all frames), `capViolations` |

### 7.8 `report.md`
Rendered by `status.ts` at run end: outcome and summary, the goal
definition (`charter.md`) and the root's assessment against it, task table,
frame table (id, kind, tier, task, outcome, verdict, max context,
requests), usage and cost by tier (requests, input/cache/output tokens, USD, a
total row, and the price line `Prices ($/MTok input/output/cache read/cache write)`), cap and
violations. A `## Watchdog` section lists every `watchdog` alert (`- <ts> <rule> <frame|-> value <v>
threshold <t>`), a line `Stopped by the watchdog at <ts>: <rule> value <v> >= threshold <t> (frame <f>);
the run is interrupted and resumable.` per `watchdog_stop`, or `No alerts.`

At run end the engine also writes `metrics.json` (the `MetricsReport` of §7.10: totals by tier
and by frame, tokens by kind, USD, wall time, peak context, tool calls, delegates, cap
violations, task counts, outcome) into the run directory and appends one summary line to
`runs.jsonl` in the runs directory (`logDir` or `runsDir`): run id, goal slug, start/end, wall
seconds, status, totals by tier, USD, peak context, requests, frames by kind, steps, delegates,
tasks done, cap violations and the harness git commit. `runs.jsonl` compares runs in one file.

### 7.10 Metrics (`core/engine/metrics.ts`)
`buildMetrics(runDir)` derives everything from the frame records and `events.jsonl`; every
number is traceable to events. Per frame, `own` counts the events with `frame === id`:
`usage` events give requests, tokens by kind and peak context (max `contextTokens`); `tool_call`
events give calls by name; `delegate` events give delegates by tier; `own.frames` is 1. `total` =
own plus the totals of the frame's children (sums; peak context is the max; maps merge).
`segments` split a frame's own events at its `cycle_start`/`cycle_end` events (`head` = before the
first cycle, then `cycle <n>`). Wall time is `endedAt - createdAt`; a frame without `endedAt` is
`running` and its wall runs to the latest event in its subtree. `byTier` sums `own` by frame tier;
`total` sums `byTier`. The run's wall time runs from `run.json` `createdAt` to the `run_end`
event, else to the last event.

USD = tokens x the per-MTok price of the frame's model (`config.tiers.claude[tier]`), looked up
in `config.prices` (§12) and rounded to 6 decimals; a model without a price counts USD 0 and is
listed in `unpriced`. `provider_report.costUsd` is never summed into metrics. Runs written
before a feature existed (no `provider_report`, partial output counts) still produce a report;
their snapshots are completed with the current defaults.

Fork-point fields (DECISIONS.md D6), on each child frame:
- `parentAtPush` (`step` frames; each inherit handoff creates one): `sinceAnchor` and
  `contextTokens`, copied from the frame's `push` event.
- `reReads` (every frame with a parent, fresh children included): the frame's `read`, `grep` and
  `glob` calls whose `path` is a file the parent had read (`read` calls) in the cycle that created
  the child, before the child's `frame_start`. Each call counts, repeats included. A search over a
  directory and a file read through `shell` do not count: the log does not say which files they
  touched. Paths with a drive letter compare case-insensitively.

A value the log cannot give is `null`, shown as `?` in the text: runs written before `push` had the
context fields or `tool_call` had `path` still render.

Per frame and per tier, `own` also carries `producedChars` (`tool_call` `inputChars` of `write`,
`edit` and `shell` calls over 300 chars), `ingestedChars` (`tool_result` `chars`) and
`delegationSteers` (`delegation_steer` events). The text report prints them per frame and per
tier; `--json` and `metrics.json` carry them in `own`, `total` and `byTier`.

`judging` (from events): `autoAccept` (the run's config), `steps` (`evidence` events), `checks`,
`passed`, `timedOut` (summed from `evidence`), `checkSeconds` (sum of `check.ms`), `autoAccepted`
(`auto_accept`), `autoRefused` (`auto_accept_refused`), `modelVerdicts` (`judge` events without
`by`). The text report has one `judging:` line and `runs.jsonl` carries the block.

### 7.9 Render formats (`core/engine/render.ts`)

All renderers are pure functions of store content; same files → same bytes.
Lists are sorted (tasks by `order` then id; notes by path). No timestamps
appear in heads or prefixes.

`renderCharter(charter)` (the text of `charter.md`):
```
## Intent
<intent>
## Success criteria
- <criterion>          (one per line, in given order)
## Values and judgements
- <value>
## Baseline              (omitted when unset)
<baseline>
## Scope                 (omitted when unset)
<scope>
```

`renderRootHead({goal, charter, background, runDir, workdir, frameId, cap, survey?})`:
```
# Goal
<goal.md>

# Goal definition (pinned)
<charter.md>

# Background (distilled)
<background.md>

# Survey            (only when survey is set: charter taken from the plan file)
Root frame: no background survey ran; the goal definition above was taken from the plan file <survey>.
Survey the project yourself before working: read the plan file and the code it names, narrowly,
and record what later work needs as notes.

# Harness
Run directory: <runDir>  Workdir: <workdir>
Frame: <id> (root, depth 0). Context cap per frame: <cap> tokens.
```

`renderStepHead({frameId, depth, parent, brief, criteria, refs, task?})`:
```
# Step <frame id> (depth <d>), pushed by <parent id>
<brief>

## Success criteria (set by <parent id>)
<criteria>

## References             (section omitted when no refs)
- <ref>

## Task <T-id>: <title>          (section omitted when no task)
File: <path>
Summary: <summary>
Acceptance:
<acceptance>
```

`renderPrefix(frames, F)` (async): one text, sections for each frame from the top ancestor
down to F:
```
# Stack context
<for each ancestor A, top first>
## Frame <A.id> (<kind>, depth <d>)
<head(A)>
### Approach recorded for <A.id>
<approach(A)>
</for>
## Frame <F.id> (<kind>, depth <d>) — current
<head(F)>
```
A prefix holds heads (pins) and approaches (contracts) only; breadcrumbs
never enter it.

`renderCycle(deps, F)` (async; `deps` = `{runDir, run, frames, tasks, notes, escalations}`) — the message appended at the anchor each cycle:
```
# Cycle <n> — frame <F.id>
## Last step result
<one of:
  "None (first cycle)."
  "Step <C.id> (task <T-id|none>) outcome: <outcome>; max context <tokens>.\nYou pushed it to: <first line of C's brief>\nCriteria you set:\n<C.contract.criteria>\nIts report:\n<summary>\nIts assessment:\n<C.assessment | none (stopped by the harness)>\nFiles: <files|none>[\n<evidence block, §5.10>][\nAccepted by the harness (auto-accept): <reason>. No judge_step needed.][\nUntasked handoff: no judge_step needed.]"
  "Your last cycle ended without handoff (context inherit), complete_step, fail_step or escalate. End this cycle with one of them."
  "User answer to <E-id> (<question first line>):\n<answer>"
  "The run was resumed after an interruption. Check task status before continuing."
  "Your last cycle hit the context limit and was stopped. Auto-summary:\n<auto-summary>\nDo less per cycle: hand off reading (fresh, small), hand off smaller steps.">
## Awaiting your judgement      (only while F.awaitingVerdict is set and pending is not pop)
Step <C.id> returned and is not judged. Call judge_step before complete_step or a further handoff.
## Plan
<plan.md, or "No plan yet.">
## Tasks
<root/background: all tasks; step: its task and the tasks whose parent is its task>
| id | status | order | title |
|---|---|---|---|
<≤ 40 rows; then "+N more (task_list)">
Counts: new <a>, in-progress <b>, blocked <c>, done <d>, discarded <e>
## Notes
- <path> — <title>        (≤ 30 entries, then "+N more")
## Budget
Context use: <n> of <cap> tokens (<p>% of the cap).      (n: F.anchor.contextTokens; a step's first cycle: its parent's anchor context)
Anchor context <anchor.contextTokens> tokens; soft <soft>; hard <hard>; cap <cap>.
Push threshold: <floor(cap × descent.pushAtFraction)> tokens (<f>% of the cap).      (lazy descent only)
## Next
<"Your breadcrumb: " + F.next, when set>
<"Judge <C.id> first (judge_step).", while F.awaitingVerdict is set>
End this cycle with handoff (context inherit), complete_step, fail_step or escalate.
```
For the root's first cycle with no tasks, "Next" adds: "No tasks exist. Push
a planning step that creates tasks (task_create) and writes the plan
(plan_write)." When `run.input.kind` is `file`, it adds the `input.md` path.

`renderAutoSummary(F, head, result)` (`head` = F's head text; `result` = `{reason, budget?, maxContextTokens, lastText, filesTouched}`):
```
Auto-summary (harness): frame <F.id> stopped: <overflow at <ctx> tokens | max turns | no frame tool | error>.
Brief: <first line of head>
Files written or edited: <result.filesTouched | none>
Last assistant text: <last 800 chars of result.lastText>
```

Cycle-message size is bounded by the caps: plan ≤ 3k, summary ≤ 1.5k,
assessment ≤ 1.5k, criteria ≤ 3k, breadcrumb ≤ 0.4k, task table ≤ 40 rows,
notes ≤ 30 lines, evidence block ≤ `diffStatMaxLines` lines + `maxChecks` x `outputTailChars`
characters (≈ 13k tokens worst case plus the evidence block).

---

### 7.11 Inspector (`core/inspect/`)

A read-only reader of run directories (INSPECTOR_SPEC.md; the exact HTTP contract is the ANT-124
`api.md`). It never calls `atomicWrite`, `mkdir`, `appendFile`, `rm` or `RunLock.acquire`, takes no
lock and makes no model call. `createInspector({root, clock?, git?})` has one method per query
(`listRuns`, `runSummary`, `frameTree`, `activePath`, `frameDetail`, `timeline`, `activity`, `cost`,
`escalations`, `readFile`, `view`), each result stamped `{asOf, live}`. A run ref is a key
`<name>/<id>`, a name (its latest run) or a run id; the runs root is a directory of runs or a parent
of `<name>/logs/<id>` directories. Costs are those of `buildMetrics`, labelled "configured prices".

What the inspector needs from the recording (§7.7): `tool_call.summary` and `id`,
`assistant_text`, and `frames/<id>/states/v<N>.json` = `{version, at, restatedAfter[], restated,
rowChanged, state}`. A run made without them is still inspected: state versions are parsed from
`line.md`, and each result says what is missing (`missing[]`, "(not recorded in this run)").

`serve` offers: `GET /api/<query>` (the queries by name, plus `view`), `GET /api/stream?run=&from=`
(server-sent events over `events.jsonl`, polled once a second from a byte offset), `GET
/api/raw?run=&path=` (a file under the run directory), `POST /mcp` (MCP over Streamable HTTP,
stateless), and the web view as static files (`/`, `/app.js`, `/style.css`). A path whose real path
is outside the run directory is refused (403). `mcp` offers the same tools over stdio.

## 8. Context budget

Limits per frame, from config:
- Frames (background, root, step): `cap = budget.cap` (default 300 000),
  `soft = floor(cap × budget.softRatio)` (default 0.75 → 225 000),
  `hard = floor(cap × budget.hardRatio)` (default 0.90 → 270 000).
- Fresh children: `cap = budget.delegateCap`
  (default 100 000), same ratios.
- Config validation: `cap − hard ≥ budget.maxToolResultTokens + 8 000`
  (headroom for one maximal tool result plus one output), else config error.

Measurement (R§3, EXP-4): the provider emits one `usage` event per model
request of the main conversation, at the end of the request (before its tool
calls run), with the request's final counts, `contextTokens = input + cacheRead +
cacheWrite + output`. The frame runner feeds every event to a fresh
`BudgetGuard` per run and to the event log.

Algorithm (`BudgetGuard.observe`, then frame runner reaction):
```
max = max(max, e.contextTokens)
if e.contextTokens > cap: overCap += 1; log cap_exceeded
if e.contextTokens >= hard and not hardFired:
    hardFired = true; log budget_hard; return 'hard'
if e.contextTokens >= soft and not softFired:
    softFired = true; log budget_soft; return 'soft'
return 'none'
```
- `soft` → if `capabilities.steer`: `run.steer(WRAP_UP)`; else the core sets a
  per-run flag that makes every harness-tool result end with the WRAP_UP
  text.
- Push threshold (lazy descent): with `descent.mode` `lazy`, `descent.steer` true and
  `pushAt = floor(cap × descent.pushAtFraction) < soft`, the first usage event of a run (one cycle)
  with `contextTokens >= pushAt`, before any soft or hard action, logs `push_threshold` and sends
  `PUSH_STEER`: `run.steer(PUSH_STEER)` if `capabilities.steer`, else every later harness-tool
  result ends with the `PUSH_STEER` text (the soft footer takes precedence). It fires once per
  cycle. No push steer in eager mode, with `descent.steer` false, or when `pushAt >= soft` (the
  soft wrap-up covers it).
- Delegation steer (DECISIONS D11): per cycle a frame on tier `large`, not a fresh (delegate) child,
  with `delegation.steer` true, tracks two counters. Produced code: the `tool_call` `inputChars` of
  `write` and `edit` built-ins plus `shell` calls whose input exceeds 300 chars. Ingested:
  `tool_result` `chars`. The first time a counter exceeds its threshold (`delegation.implementChars`,
  `delegation.ingestChars`; null = off) the harness logs `delegation_steer` and sends
  `delegationSteer(kind, chars, threshold)`: `run.steer(text)` if `capabilities.steer`, else every
  later harness-tool result ends with the text. The text states the amount and tells the frame to
  keep design, specs, judging and small integration fixes, and to hand the remaining implementation
  with its build/test loop to a medium step (handoff, context inherit, task, spec-grade brief, check
  commands); for `ingest` also bulk reading to a fresh untasked small handoff. Each kind fires once
  per cycle; both may fire in one cycle. No steer on small or medium frames, for fresh children,
  with `delegation.steer` false, or for a null threshold.
- `hard` → `run.interrupt()`; the run ends `interrupted`; the engine treats
  it as `overflow` (§5.4 B).
- A frame whose anchor `contextTokens ≥ soft` cannot push: an `inherit` handoff errors
  "frame anchor too large; complete_step or fail_step" (prevents children that
  start above the threshold).

Growth limits between measurements (usage is known only after a request,
R§3, risk R-open-5):
- `outputGuard(tool, text)`: when `estimateTokens(text) >
  budget.maxToolResultTokens` (default 20 000), write the full text to
  `spill/<frame>-<n>.txt` and return the first `budget.spillPreviewTokens`
  (default 2 000) tokens plus `[output truncated: <chars> chars; full text at
  <path>]`. Applied by providers to built-in outputs (the core guard passed in
  `FrameRequest.outputGuard`); harness tools are bounded by their own caps
  (`task_show` applies the guard itself).
- `estimateTokens(text) = ceil(text.length / 4)`. It is used only for local
  caps (distillations, spill); the budget always uses provider usage.

Compaction and auto-memory are disabled in the Claude provider (§9.4), so the
conversation the harness forks from is never rewritten.

Acceptance metric: `maxContextTokens` per frame is logged on every `pop` and
`run_end`; `capViolations` (sum of `overCap`) must be 0.

### 8.1 Watchdog (`core/engine/watchdog.ts`)

The watchdog runs inside the engine process and is provider-neutral. Every event the engine,
the frame runner, the harness tools and the fresh runner append passes through the engine's
event-log wrapper, which hands it to `watchdog.observe`. The watchdog's own events go straight to
the log and never re-enter `observe`. Its state derives from events only (frame caps from
`frame_start.cap`, usage, cycles, step results), so `replay` rebuilds it on resume.

| rule | scope | value | threshold (`watchdog.*`) |
|---|---|---|---|
| `context` | frame | last `contextTokens` of the frame | `floor(contextFraction × cap)` |
| `token_rate` | run | churn of usage events in the last `windowSeconds` | `windowTokens` |
| `stall` | run | seconds since the last step result (`push`, `pop`, `judge`; `run_start` or a resume starts the clock) | `stallSeconds` |
| `retries` | frame | `cycle_start` with `pending: nudge` plus `budget_hard` events of the frame | `frameRetries` |
| `budget_usd` | run | USD so far (`usdOf` × `priceFor`, as `metrics`) | `budgetUsd` |
| `budget_tokens` | run | run churn | `budgetTokens` |

A `null` threshold disables a rule. A rule fires when value >= threshold.

- **Latch.** A fired rule appends one `watchdog` event per rule and frame (run-scoped: per run) and
  stays latched until its value drops below the threshold, which appends `watchdog_clear`
  (`reason: below`). When a frame ends (`pop`, `delegate`), its alerts clear with `reason: ended`.
- **Checks.** The rules are evaluated after `run_start`, `frame_start`, `cycle_start`,
  `cycle_end`, `usage`, `tool_result`, `push`, `pop`, `judge`, `delegate`, `budget_hard` and
  `run_end`, and on a timer every `tickSeconds`, so a silent hang still trips `stall`. Watchdog
  failures never reach the run: the first is logged as `error` with `where: watchdog`, later ones
  are swallowed.
- **`raise`.** One function emits every alert. After the `watchdog` event it calls `deps.notify('watchdog', alert)`; for a budget alert with `hardStop` it also calls the hard-stop hook and, once per run session (reset by `resume`), `deps.notify('watchdog_stop', alert)`. A throwing `notify` never reaches the run. Replay never notifies.
- **`watch.json`.** Rewritten atomically on every check: `schema`, `runId`, `status` (`running`,
  then the final run status), `updatedAt`, `activeFrame`, `liveContext {frame, tokens, cap,
  fraction}`, `tokens {input, cacheRead, cacheWrite, output, churn}`, `usd`, `window {seconds,
  tokens}`, `lastStepResult`, `sinceStepResultSeconds`, `alerts` (the latched alerts), `stop`,
  `thresholds`.
- **Hard stop.** With `watchdog.hardStop` true, a newly raised `budget_usd` or `budget_tokens`
  alert interrupts the run like a user interruption: the active runner is interrupted (a fresh child
  in flight through its abort signal), the active frame becomes `pending: resumed`, the run
  `interrupted` (exit 4), then a `watchdog_stop` event is appended and `report.md` written.
- **Resume.** `resume` replays the log: totals and latches are restored. `resume --config <file>`
  with a `watchdog` section replaces the snapshot's watchdog section (other sections stay),
  rewrites `run.json` and appends a `config_change` event with the old and new `budgetUsd`. A
  resume whose spend is at or over the effective `budgetUsd` with `hardStop` is refused before
  any provider call ("raise watchdog.budgetUsd"). With `hardStop`, budget latches are dropped at
  the resume (and with any limit change), so the budget rule stops the run again at the
  effective limit. The stall clock restarts at the resume.

### 8.2 Supervisor channel (`core/engine/notify.ts`)

A supervisor session (a person or an agent watching the run) learns of escalations, run ends and
watchdog alerts through two optional channels configured by `notify` (§12): an outbox file and a
command. Both receive the same JSON object, a `Notice`.

- **Kinds.** `escalation` (the run paused for an answer), `run_end` (done, failed, interrupted, or
  an exception escaped the engine), `watchdog` (each raised alert), `watchdog_stop` (a budget
  breach with `hardStop` is interrupting the run; once per run session).
- **Shape.** `ts`, `runId`, `runDir`, `workdir`, `kind`, `summary` (one line) always; `frame` when
  known. `escalation` adds `escalation` (id), `question`, `options`, `path` (the escalation file)
  and `resume` (`anthill-harness answer <runId> "<answer>" --workdir … --log-dir …`). `run_end`
  adds `status`, `error` (an escaped exception) and, for `interrupted` or `running`, `resume`.
  The watchdog kinds add `rule`, `scope`, `value`, `threshold`.
- **Summaries.** `escalated E-0001 (F-0002): <question first line>`; `run done: <outcome first
  line>`, `run failed: …`, `run interrupted; resumable`, `run interrupted by the watchdog: <rule>
  value=<v> threshold=<t>; resumable`, `run stopped by an error: <first line>`;
  `<frame|-> watchdog <rule> value=<v> threshold=<t>`; `<frame|-> watchdog STOP <rule> value=<v>
  threshold=<t>: run interrupting, resumable`.
- **Delivery.** `send` stamps the notice, queues it on one promise chain and returns at once; the
  run never waits on a delivery. One delivery appends the JSON line to the outbox (parent
  directories created; a relative path resolves against the workdir), then runs the command
  (argv, no shell, cwd = workdir, the line plus a newline on stdin; a shell is `["sh","-c","…"]`),
  then appends the trace event `notify`. Notices are delivered in order.
- **Failures.** A non-zero exit, a signal, a spawn failure, an unwritable outbox or a command still
  running after `timeoutSeconds` (it is killed) each append one `error` event with `where:
  notify`. The run continues and its exit code is unchanged. A child that exits without reading
  stdin is not an error by itself.
- **Ordering.** The terminal notice (escalation or run end) is sent by the engine after the
  watchdog's final check and after the run lock is released, so a supervisor's `answer` or
  `resume` can take the lock at once; the engine then flushes the queue before returning.
- **Outbox in the workdir.** An outbox path inside the workdir is excluded from task commits
  (§5.9).
- **Limits.** `resume` that fails before the engine starts sends nothing. A second SIGINT exits
  the process at once and may lose queued notices.

Supervisor side: start a Monitor on `tail -f <outbox>` (or on `anthill-harness watch <run>`). Each
outbox line is one event. On an `escalation` line read the file at `path`, decide, then run
`anthill-harness answer <run> "<text>"` (the `resume` field of the line gives the full command).
On `run_end` with `interrupted`, run `anthill-harness resume <run>`. A command hook must return
quickly; it is killed after `timeoutSeconds`.

---

## 9. Claude provider (`src/providers/claude/`)

### 9.1 Tools → MCP
`mcp-tools.ts`: one `createSdkMcpServer({name: 'harness', version: '1',
tools})`, each `ToolDef` wrapped with `tool(name, description, schema,
handler)` (R§4). The wrapper calls the core handler, then the core output
guard, and returns `{content: [{type: 'text', text}], isError}`; when the call
ends the frame it adds `_meta: {'claude/endTurn': true}` (R§4, EXP-2) and sets
the run's `endFrame` flag. Tool names seen by the model are
`mcp__harness__<name>`.

### 9.2 Query options (`options.ts`, R§5, R§3)
```ts
{
  model: tiers[req.model],                     // 'haiku' | 'sonnet' | 'opus'
  cwd: req.cwd,
  systemPrompt: { type: 'custom', prompt: req.system, snapshot: true },
  settingSources: [],
  tools: req.builtins.map(toClaudeName),       // ['Read','Write','Edit','Bash','Glob','Grep']
  mcpServers: { harness: server },
  allowedTools: [...claudeBuiltins, 'mcp__harness__*'],
  strictMcpConfig: true,
  skills: [],
  toolAliases: { TodoWrite: 'mcp__harness__task_create', Agent: 'mcp__harness__handoff' },
  env: scrubbedEnv(),                          // §9.6
  hooks: { PostToolUse: [outputGuardHook, endFrameGuardHook] },
  includePartialMessages: true,                // stream events carry each request's final usage (§9.4)
  maxTurns: req.maxTurns,
  abortController,
  pathToClaudeCodeExecutable: opts.cliPath,    // only when configured
  // with a continuation (§9.3):
  resume, resumeSessionAt, forkSession: true,
}
```
The `agents` option is never passed. `permissionMode` is not set (all tools
are in `allowedTools`).

### 9.3 Running, continuation, interrupt
- Prompt is a streaming-input `AsyncIterable` (`input-queue.ts`) so that
  `interrupt()` and mid-run messages work (R§3). First item:
  `{type: 'user', message: {role: 'user', content: append}, parent_tool_use_id: null}`
  (shape as in EXP-4's script `exp2.mjs`). `steer(text)` enqueues another
  such message. The queue closes when the `result` message arrives.
- With a continuation `{sessionId, uuid}`: `resume: sessionId,
  resumeSessionAt: uuid, forkSession: true` (R§2 recommendation, EXP-3). The
  original session is never mutated, so the anchor is reusable for every
  sibling and every later cycle. `resumeDropsTurn` is not used (the adapter
  always forks).
- Without a continuation: a fresh session; `prefix` and `append` folded into
  one user message (rule 4.1.2; R§2 "Injecting synthetic history … deprecated").
- On the `result` message with a clean end (`end_turn` or `end_frame`):
  `getSessionMessages(sessionId, {dir: cwd})`, take the **last chain entry's**
  `uuid` (R§4, R-open-3), emit `done` with `continuation = {provider:
  'claude', opaque: {sessionId, uuid}}`. The session id is the `session_id`
  carried on SDK messages (EXP-3, `exp2.mjs`).
- With `anchorAt: 'first_assistant'` the `done` continuation addresses the
  run's first assistant message with text and no `tool_use` block, instead of
  the last chain entry: `EventMapper.firstAssistantUuid` records the `uuid` of
  that SDK `assistant` message; `captureAnchorAt(sessionId, cwd, uuid)` returns
  `{sessionId, uuid}` only when `getSessionMessages` lists that uuid (else no
  continuation, and the engine falls back to the rendered prefix). Later
  cycles and child steps fork from it with `resume` + `resumeSessionAt` +
  `forkSession` as above.
- Refusal: a `result` of subtype `error_during_execution` whose error text
  starts with `Resume rejected`, or a resume of a missing session →
  throw `ContinuationRejected` (R§2).
- `interrupt()` → `Query.interrupt()` (R§3); drain the iterator; emit
  `done{reason:'interrupted'}`. `interrupt()` and `close()` also abort the run's `abortController`, which fires `ToolContext.signal` so a running fresh handoff stops.
- The iterator throws after an `error_max_turns` result (R experiments,
  negative finding): catch it and emit `done{reason:'max_turns'}`.

### 9.4 Events and usage (`events.ts`, R§3, R§8 table)
- `SDKAssistantMessage` with `parent_tool_use_id === null`: content `text`
  blocks → `text`; `tool_use` blocks → `tool_call` (`builtin` set for the six
  built-ins). Its `message.usage` is merged (per-field max) into the pending
  usage of its `message.id`.
- `SDKPartialAssistantMessage` (`stream_event`, main conversation): `message_start` opens the
  request id with its initial usage, `message_delta.usage` carries the cumulative final counts,
  `message_stop` ends the request. The request's `usage` event is emitted at `message_stop`
  (exactly one per `message.id`), `contextTokens = input_tokens + cache_read_input_tokens +
  cache_creation_input_tokens + output_tokens`. Fallbacks when stream events are absent: a
  pending request is emitted when an assistant message with another id, a main-conversation user
  message or the `result` message arrives, and finally when the provider run drains before its
  `done`. The budget guard therefore sees a request's usage at its end.
- `SDKUserMessage` tool-result blocks → `tool_result`.
- `SDKResultMessage`: `success` → `end_frame` if the run's endFrame flag is
  set, else `end_turn`; `error_max_turns` → `max_turns`; other subtypes →
  `error` (or `ContinuationRejected`, §9.3).
- `SDKResultMessage` also yields the `done.report` (`ProviderReport`): `usage` → `totals`,
  `total_cost_usd` → `costUsd`, `modelUsage` → `models`; absent fields are omitted.
- Messages (including stream events) with a non-null `parent_tool_use_id` are ignored for usage.

### 9.5 Hooks (`hooks.ts`, R§3, R§4)
- `outputGuardHook` (PostToolUse, built-in tools): returns
  `updatedToolOutput = req.outputGuard(toolName, output)` when the guard
  changed it.
- `endFrameGuardHook` (PostToolUse, matched to the frame-ending MCP tools):
  returns `continue: false` when the run's endFrame flag is set — the second
  guard behind `claude/endTurn` (R§4, R-open-2).

### 9.6 Integrity and isolation (`integrity.ts`, R§1, R§5)
- Env (`scrubbedEnv`): `process.env` minus `ANTHROPIC_API_KEY`,
  `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`; plus `DISABLE_COMPACT=1`,
  `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`, `ENABLE_CLAUDEAI_MCP_SERVERS=false`.
- On every `system/init` message: `apiKeySource` ∈ {`none`, `oauth`,
  `/login managed key`}; `tools` equals exactly the expected set (the mapped
  built-ins plus `mcp__harness__<name>` for every ToolDef); `mcp_servers`
  contains only `harness`. Any mismatch → `interrupt()`, throw
  `ProviderIntegrityError` naming the field and values.
- Once per process: `Query.accountInfo()`; `subscriptionType` must be set,
  else `ProviderIntegrityError`.
- At the first cycle of each frame: `Query.getContextUsage({detail:
  'summary'})` must report `isAutoCompactEnabled === false` (R§3, R-open-9);
  else `ProviderIntegrityError`.

### 9.7 Sessions
Every head turn and cycle creates a forked session under
`~/.claude/projects/<encoded-workdir>/` (R§2, R-open-7). The provider records
the ids (`ClaudeExtensions.sessionIds`). Sessions are kept after the run (the
anchors of a resumable run live in them).

---

## 9a. Adapter boundary and the OpenAI provider (`src/providers/openai/`)

### 9a.1 The boundary
Everything model-specific lives in one directory under `src/providers/`; the core sees only
`AgentProvider` (§4.1). Every adapter owns:
- the seam rules 4.1.1-6 (continuation without mutation, prompt folding, one `usage` per request
  at its end, frame-ending tools, the output guard, `done` last and once);
- sign-in: the user's subscription login, never an API key; a wrong sign-in is a
  `ProviderIntegrityError` (exit 5);
- isolation: the user's own agent config (instructions files, MCP servers, plugins, sub-agents,
  web search, auto-compaction) stays out of harness frames;
- the tool encoding: how a `ToolDef` reaches the runtime and how a refusal comes back as a tool error.

`app.ts` calls `provider.bindRunDir?.(() => engine.runDir)` for any provider. `createProvider`
loads an adapter module on demand, so a runtime package is imported only when it is used.

### 9a.2 Runtime and sign-in
The `openai` provider runs on the Codex app-server (`codex app-server`, JSON-RPC over stdio,
newline-delimited JSON without a `jsonrpc` field) from `@openai/codex` pinned at `0.180.0`. One
process per provider instance, started lazily on the first `runFrame`, carries every run; messages
are routed to runs by thread id. The binary is the package's `bin.codex` run with
`process.execPath`, or `openai.codexPath`. Arguments: `app-server --forced-login-method chatgpt`.
The child's environment drops `CODEX_API_KEY`, `CODEX_ACCESS_TOKEN` and `OPENAI_API_KEY`.

Session start (once): `initialize` with `capabilities.experimentalApi: true` (dynamic tools are
experimental), the `initialized` notification, then `account/read`. An account other than
`type: "chatgpt"` (an API key, or no sign-in) throws `ProviderIntegrityError` naming
`npx codex login` (one browser sign-in, from `anthill-harness/`).

### 9a.3 Tools, run and continuation
Harness tools are dynamic tools: `thread/start.dynamicTools = [{type:'function', name,
description, inputSchema: z.toJSONSchema(z.object(schema))}]`. A call arrives as the server
request `item/tool/call`; the adapter runs it like the Claude adapter's `runToolDef` (invalid
arguments, a handler throw, a domain `isError`, "frame already ending") and answers
`{contentItems:[{type:'inputText', text}], success: !isError}`, so a refusal reaches the model as a
failed tool call with its text. The client reads each incoming line without waiting on an earlier
tool handler: a handler may run a whole nested run over the same connection.

One run is one Codex turn:
- without a continuation: `thread/start` (`baseInstructions: system`, `dynamicTools`, `model`,
  `cwd`, `sandbox`, `approvalPolicy: 'never'`, `config`: §9a.5), then `turn/start` with
  `foldPrompt(req)`;
- with a continuation `{provider:'openai', opaque:{threadId, turnId, tools}}`: `thread/fork
  {threadId, lastTurnId: turnId}` (the source thread is not changed), then `turn/start` with
  `append`. A foreign or malformed token, or a JSON-RPC error from `thread/fork`, is
  `ContinuationRejected` before any event (§5.6);
- `turn/start` also sets `model`, `cwd`, `sandboxPolicy`, `approvalPolicy` and `effort`
  (`openai.reasoningEffort`) per turn, since a fork can run another tier and other rights.

`done.continuation` is set only on `end_turn` with `anchorAt !== 'first_assistant'`.

### 9a.4 Events and usage
- `item/started` `commandExecution` → `tool_call{builtin:'shell', input:{command}}`; `fileChange`
  → `builtin:'edit'` (`'write'` when every change is an add), `input:{file_path, changes}`.
- `item/completed` of those → `tool_result` (chars = `aggregatedOutput.length`, 0 for file
  changes; `isError` = status not `completed`); a completed non-empty `agentMessage` → `text`.
- `item/tool/call` → `tool_call`, the tool, `tool_result`, the reply.
- `thread/tokenUsage/updated` → one `usage` per notification from `tokenUsage.last` (rule 4.1.3).
  Codex counts cached and cache-write tokens inside `input`, so `inputTokens = max(0, input −
  cached − cacheWrite)`, `cacheReadTokens = cached`, `cacheWriteTokens = cacheWrite`,
  `outputTokens = output` (reasoning included), `contextTokens` = the sum; `requestId =
  <turnId>#<n>`.
- `turn/completed`: `completed` → `end_frame` when a frame-ending tool succeeded, else `end_turn`;
  `interrupted` → the stop reason; `failed` → `error` with the turn error's text (a usage limit is
  prefixed `usage limit: ` so throttling applies, §10). An `error` notification with
  `willRetry: true` is not terminal. A dead process → `error` (`codex app-server exited: …`).
- `done.report = {totals, models: {[model]: totals}}` without `costUsd`; cost comes from the
  configured prices of `tiers.openai` (§12).
- Steer: `turn/steer {threadId, input, expectedTurnId}` while the turn is active; otherwise, or on
  error, the steer is dropped (logged through `debug`).

### 9a.5 Integrity and isolation
- `thread/start.config`: `project_doc_max_bytes: 0` (no AGENTS.md), `web_search: 'disabled'`,
  `features: {multi_agent, apps, memories, plugins: false}`, `tool_output_token_limit =
  budget.maxToolResultTokens`, `model_auto_compact_token_limit = budget.cap × 4`.
- Sandbox: `read-only` unless `builtins` holds `write` or `edit` (`workspace-write`, writable root
  = `cwd`); `approvalPolicy: 'never'`; shell network per `openai.networkAccess`.
- After the process's first `thread/start`, `mcpServerStatus/list {threadId}` must be empty.
- The thread must run the requested model (the `thread/start` / `thread/fork` response).
- A `contextCompaction` item, a `thread/compacted`, `mcpToolCall` or `webSearch` item, or a
  `model/rerouted` notification for the run's thread interrupts the turn and throws
  `ProviderIntegrityError`.

### 9a.6 Gaps: what Codex cannot carry, and what the adapter does instead

| Harness feature | Codex app-server | Adapter behaviour |
|---|---|---|
| End the run after a frame-ending tool, no further request (rule 4.1.4) | no tool-result "end turn" flag | reply to the call, then `turn/interrupt` at once; `done.reason = end_frame`; no continuation for that run (its history ends in a `<turn_aborted>` marker the engine never forks from) |
| `anchorAt: 'first_assistant'` (mid-turn anchor of a step without a head turn) | forks cut only at turn boundaries | no continuation; the engine continues from the rendered prefix (§5.6) |
| `outputGuard` on built-in output, spill to file (rule 4.1.5) | no output-rewrite hook | Codex truncation via `tool_output_token_limit = budget.maxToolResultTokens`; the guard applies to harness-tool output only |
| `maxTurns` | no per-turn request cap | requests counted by `thread/tokenUsage/updated`; once the count reaches `maxTurns`, a later tool-call start interrupts the turn (`max_turns`) and a later `item/tool/call` is answered `max turns reached` |
| Separate read / write / edit / glob / grep tools | shell plus `apply_patch` only | mapped to `shell` and `edit`/`write` events; read-only frames get the `read-only` sandbox |
| Auto-compact off (§9.6) | a threshold only | threshold far above the cap; any compaction → `ProviderIntegrityError` |
| `ProviderReport.costUsd` | not reported | omitted; cost from the configured prices |
| `ClaudeExtensions` (`contextProbe`, `accountInfo`, sessions) | partly (`account/read`, `modelContextWindow`) | not exposed through the core |
| Per-frame toolset change across a fork | dynamic tools fixed at the fork-tree root | a fork is allowed when `req.tools` ⊆ the source's tools (the continuation carries them); a call to a source tool the frame lacks returns `tool <x> is not available to this frame`; a tool the source lacks → `ContinuationRejected`, so the engine re-renders |
| Exact system prompt | Codex adds its environment and permission context | documented; stable per thread |
| Network in shell | off under the sandbox | `openai.networkAccess` (default false) |

### 9a.7 Threads
Every run creates a thread under `CODEX_HOME/sessions` (default `~/.codex/sessions`). Threads are
kept after the run: the anchors of a resumable run live in them.

---

## 10. Error handling and resume

| Condition | Behaviour | Exit |
|---|---|---|
| Config invalid | message naming the field | 2 |
| Workdir is not a git repository (`run`, `resume`) | "<workdir> is not a git repository" | 2 |
| Commit fails | §5.9 step 6; the run continues | — |
| Usage error (bad args, unknown run) | usage text | 2 |
| Run lock held by a live process | "run <id> is held by pid <n>" | 2 |
| `ProviderIntegrityError` | event `error`; run `failed`; message names the check | 5 |
| Provider error | retry once (§5.4 B); then frame `failed` | — |
| Usage or rate limit | wait and retry every `throttle.retrySeconds`; past `throttle.maxWaitSeconds` run `interrupted` (resumable) | — |
| `ContinuationRejected` | fallback §5.6 | — |
| Tool handler throws | the tool returns `isError` with the message; event `error`; the frame continues | — |
| Escalation | run `escalated`; prints the escalation file path and the `resume --answer` / `answer` commands; notice kind `escalation` (§8.2) | 3 |
| Notify outbox or command fails or times out | event `error` (`where: notify`); the run continues | — |
| SIGINT / SIGTERM | first signal: interrupt the active run, mark the active frame `pending` with `pending: resumed`, run `interrupted`, release lock; second signal: exit immediately | 4 |
| Watchdog budget breach with `hardStop` | run `interrupted` and resumable; event `watchdog_stop`; reported in `report.md` | 4 |
| Run finished `failed` | `report.md` written | 1 |
| Run finished `done` | `report.md` written | 0 |
| Limits: `maxFrames` reached | run `failed`, reason "frame limit" | 1 |

`resume [run-id] [--answer <text>]` (`answer <run-id> <text>` follows the same steps with the text as the answer and refuses a run that is not `escalated`, exit 2):
1. Load `run.json` (latest run when no id); refuse `done`/`failed` runs.
2. Acquire the lock. Frames in status `running` become `pending` with
   `pending: {kind:'resumed'}`.
3. If the run is `escalated`: `--answer` is required; answer the open
   escalation; the escalating frame gets `pending: {kind:'answer'}` and
   status `running`.
4. Run status `running`; continue the state machine at the bottom frame of
   the stack (head turn if it has no anchor, else a cycle). Ancestors stay
   `waiting` and resume normally on pops.
   A push is written parent-first (parent `waiting`, then the child frame, then
   `run.json.stack`); a `waiting` frame at the bottom of the stack is a push in
   flight, and resume completes it from the stored intent, reusing the child
   frame already created.

---

## 11. CLI surface (`src/cli.ts`)

Executable: `anthill-harness` (`npm run harness -- …` during development).

```
anthill-harness run <goal-text | plan-file> | --goal-file <file> [--workdir <dir>] [--config <file>]
                    [--cap <tokens>] [--frame-tier small|medium|large] [--log-dir <dir>]
anthill-harness status [<run-id>] [--workdir <dir>] [--config <file>] [--log-dir <dir>] [--json] [--events <n>]
anthill-harness metrics [<run-id>] [--workdir <dir>] [--config <file>] [--log-dir <dir>] [--json]
anthill-harness resume [<run-id>] [--workdir <dir>] [--config <file>] [--log-dir <dir>] [--answer <text>]
anthill-harness answer <run-id> <text> [--workdir <dir>] [--config <file>] [--log-dir <dir>]
anthill-harness watch [<run-id>] [--workdir <dir>] [--config <file>] [--log-dir <dir>]
anthill-harness inspect [<run>] [--runs <root>] [--workdir <dir>] [--config <file>] [--log-dir <dir>]
anthill-harness serve --runs <root> [--port <n>]
anthill-harness mcp --runs <root>
```

- `inspect`, `serve`, `mcp` (§7.11): read-only; they write nothing under a run directory and take no
  lock. `inspect` prints the plain-text run summary (exit 0; an unknown run exits 2); without `--runs`
  the root is the run directory of the config, as for `status`. `serve` binds `127.0.0.1` only
  (default port 4711, `--port 0` picks one), prints `inspector http://127.0.0.1:<port>/  runs <root>`
  and runs until SIGINT or SIGTERM; a port in use exits 2. `mcp` speaks MCP over stdio and keeps
  stdout for the protocol.

- `run`: the argument is a plan/goal file when it names an existing file,
  else goal text. `--goal-file <file>` reads free-text goal from a file and
  treats it exactly as the same text given as the argument; giving both is a
  usage error (exit 2). `--workdir` defaults to the current directory; `run`
  refuses (exit 2) a workdir that is the harness's own package directory and
  suggests `--workdir`. Prints the
  run id and run directory first, then one line per `push`/`pop`/`delegate`
  event (`F-0007 pop done max=84 213`), then the final status.
- `status`: deterministic, read-only, from the run directory only (no model
  calls, no lock). Default run: the most recent by run id. Text output:
  ```
  run <id>  status <status>  phase <phase>
  goal: <first line of goal.md>
  stack: F-0002 root (waiting) > F-0009 step T-0004 (running, max 61 230)
  tasks: new 2, in-progress 1, blocked 0, done 3, discarded 0
    T-0001 done        Data model v2            commit 1a2b3c4
    ...
  frames: 14 (done 12, overflow 0, failed 0); delegates 5
  context: cap 300 000; max frame context 142 118 (F-0006); cap violations 0
  usage by tier: large 61 req, medium 9 req, small 22 req
  verdicts: accept 5, rework 1, reject 0; awaiting F-0012
  open escalation: E-0001 <question first line>
  recent events: (last <n>, default 5)
  ```
  `--json` prints the `StatusReport` object (the same data).
- `status`, `metrics` and `resume` locate the runs directory from the config
  (`--config` and `--log-dir` as for `run`). `--log-dir <dir>` sets `logDir` for the command
  (resolved against the CLI cwd); run directories live under it.
- `metrics`: read-only, from the run directory only. Prints the frame tree with each frame's
  totals rolled up from its descendants (§7.10), per-tier totals and the run total:
  ```
  run <id>  status <status>  wall <h:mm:ss>
  prices $/MTok (input/output/cache read/cache write): small <model> 1/5/0.1/1.25; medium …; large …
  F-0002 root large - done wall 0:12:03 req 61 in … cr … cw … out … peak 142 118 $4.20 (own req 9 $0.60)
      tools Read 12, Edit 3; delegates small 2
    F-0003 step medium T-0001 done wall … (children indented two spaces per level)
        parent at push: since anchor 12 400, live 31 000; re-reads 2   (a fresh child: re-reads only)
  by tier:
    small req … in … cr … cw … out … peak … $…      (one line per tier)
  total: req … in … cr … cw … out … peak … $…
  unpriced models: <list>                          (only when non-empty)
  ```
  `--json` prints the `MetricsReport` object (the same data, also written as `metrics.json`).
- `resume`: §10.
- `answer`: `answer <run-id> <text>` answers the open escalation of an escalated run and resumes it, the same path as `resume --answer <text>` (§10). Exactly two positionals; a run that is not `escalated`, an unknown run or a wrong argument count exits 2. Otherwise the exit codes of `resume`. Text beginning with `--` is parsed as an option and rejected.
- `watch`: read-only follower of `events.jsonl`, suited to a Claude Code Monitor. Prints
  `watch <id> <runDir>`, then one line per event as it is appended, then `run <id> <status>`, and
  exits with the run's exit code (0 done, 1 failed, 3 escalated, 4 interrupted). When the run's
  process is gone while the status is still `running`, it prints
  `run <id> stopped: no live process (status running)` and exits 4. Exit 2 for an unknown run.
  `run` and `resume` print the alert and stop lines too. Line formats:
  ```
  <frame> push <child>[ task=<T>]
  <frame> pop <outcome> max=<n>
  <frame> judge <child> <verdict>[ task=<T>]
  <frame|-> watchdog <rule> value=<v> threshold=<t>
  <frame|-> watchdog clear <rule> value=<v> (<below|ended>)
  <frame|-> watchdog STOP <rule> value=<v> threshold=<t>: run interrupted, resumable
  run end <status>
  ```
  Values: `budget_usd` as `$1.50`, `stall` as `610s`, others with thousands grouped by spaces.

---

## 12. Configuration (`src/config.ts`)

Sources, later wins: built-in defaults < `<workdir>/harness.config.json` <
`--config <file>` < CLI flags. Validated by a zod schema; unknown keys are an
error. The resolved config is snapshotted into `run.json`; `resume` uses the
snapshot.

```json
{
  "provider": "claude",
  "runsDir": ".harness/runs",
  "logDir": null,
  "prices": {
    "haiku":  { "input": 1, "output": 5,  "cacheRead": 0.1, "cacheWrite": 1.25 },
    "sonnet": { "input": 2, "output": 10, "cacheRead": 0.1, "cacheWrite": 2.5 },
    "opus":   { "input": 4, "output": 20, "cacheRead": 0.2, "cacheWrite": 5 }
  },
  "models": { "frame": "large", "background": "large" },
  "tiers": { "claude": { "small": "haiku", "medium": "sonnet", "large": "opus" } },
  "budget": {
    "cap": 300000, "softRatio": 0.75, "hardRatio": 0.9,
    "delegateCap": 100000, "maxToolResultTokens": 20000, "spillPreviewTokens": 2000
  },
  "distill": {
    "summaryMaxTokens": 1500, "backgroundMaxTokens": 6000,
    "planMaxTokens": 3000, "briefMaxTokens": 3000
  },
  "limits": {
    "maxDepth": 4, "maxFrames": 400, "maxTurnsPerCycle": 150,
    "maxTurnsPerDelegate": 80, "maxNudges": 2, "maxConsecutiveOverflows": 2
  },
  "watchdog": {
    "contextFraction": 0.8, "windowSeconds": 300, "windowTokens": 400000, "stallSeconds": 600,
    "frameRetries": 3, "budgetUsd": null, "budgetTokens": null, "hardStop": false, "tickSeconds": 15
  },
  "notify": { "outbox": null, "command": null, "timeoutSeconds": 10 },
  "descent": { "mode": "lazy", "pushAtFraction": 0.45, "steer": true },
  "delegation": { "implementChars": 12000, "ingestChars": 80000, "steer": true },
  "lead": {
    "tiers": ["large"],
    "inquiryTiers": { "glance": "small", "survey": "small", "study": "medium" },
    "reportMaxTokens": 1500, "mapViewMaxTokens": 4000,
    "mode": "questions", "map": false, "openQuestions": true, "maxFacts": 7,
    "maxAnswerFacts": 5, "rootTools": true, "row": true
  },
  "charter": { "mode": "auto" },
  "stepHeadTurn": false,
  "judge": {
    "autoAccept": false, "checkTimeoutSeconds": 300, "outputTailChars": 1500,
    "diffStatMaxLines": 30, "maxChecks": 8, "shell": null,
    "guardPatterns": ["**/test/**", "**/tests/**", "**/__tests__/**", "**/*.test.*", "**/*.spec.*",
      "**/*_test.*", "**/test_*.py", "**/package.json", "**/Makefile"]
  },
  "claude": { "cliPath": null }
}
```

`watchdog` (§8.1): `contextFraction` is the share of a frame's cap that trips the `context` rule;
`windowSeconds` and `windowTokens` the rolling window and churn threshold of `token_rate`;
`stallSeconds` the time without a step result; `frameRetries` the nudges plus overflows in one
frame; `budgetUsd` and `budgetTokens` the run budget (churn tokens); `hardStop` makes a budget
breach interrupt the run; `tickSeconds` the timer period. Every threshold except `windowSeconds`
accepts `null` (rule off).

`charter` (DECISIONS D8): `mode` `auto` (default) takes the charter from a plan file's acceptance
items without a background frame (§5.2a); `survey` always runs the background frame (§5.2).

`descent` (DECISIONS D4): `mode` `lazy` (default) or `eager` selects the frame system prompt and
head-turn suffix (§6.4) and the root's first-cycle instruction; `pushAtFraction` (0 to 1,
exclusive; default 0.45) is the share of the frame cap past which a lazy frame pushes a step, shown
in the system prompt and as `Push threshold` in the cycle message (§7.9); `steer` (boolean, default
true) makes the harness steer a lazy frame once per cycle when its context crosses that threshold
(§8); false leaves the threshold to the prompt text. Each cycle message also
shows the frame's context use in tokens and percent of the cap. `stepHeadTurn` (DECISIONS D5;
boolean, default false): when true, step frames open with a head turn like the root; when false a
step has none and is anchored at its first assistant message (§5.4 A'). Flip either to compare runs
with `harness metrics`.

`delegation` (DECISIONS D11): `implementChars` (positive integer or null, default 12000) and
`ingestChars` (positive integer or null, default 80000) are the per-cycle thresholds of produced
code and ingested tool-result chars past which the harness steers a large-tier frame once per kind
to hand work to a cheaper tier (§8); null turns that threshold off. `steer` (boolean, default
false) false turns both off. `lead` (`LEAD_SPEC.md` §8): `tiers` (tiers whose frames start as
leads in plan mode, default `["large"]`; in questions mode the tier no longer sets a role),
`inquiryTiers` (`glance`, `survey`, `study` to a tier; default small,
small, medium), `reportMaxTokens` (1500), `mapViewMaxTokens` (4000), `mode` (`"questions"`
default: bets, expectations and restatement, `DESCENT_SPEC.md`, §6.1b; `"plan"`: the architect of `LEAD_SPEC.md`
§1-7), `map` (boolean, default false: offer the `map_*` tools; with `mode: "plan"` the baseline is
`map: true`), `openQuestions` and `row` (booleans, retired by ANT-114: no effect, kept so old snapshots
load), `maxFacts` (positive integer, default 7: most picture statements a frame state holds; more is
refused with a request to merge), `maxAnswerFacts` (positive integer, default 5: most statements in
an answer's `happened`; more is refused with a pointer to a report file) and
`rootTools` (boolean, default true: false gives the questions-mode root the frame tools only). A stored `run.json`
snapshot without `lead.mode` resumes as `mode: "plan"`, `map: true`.

`notify` (§8.2): `outbox` is a file path (relative: against the workdir) or null; `command` is an
argv array (at least one element, no shell) or null; `timeoutSeconds` (positive, fractions
allowed) bounds one command run. Both channels are off by default. The run's snapshot fixes
`notify` at `run` time.

`judge` (§5.10): `autoAccept` (boolean, default false) lets the harness accept a step whose
criteria all carry passing checks without a judge call; `checkTimeoutSeconds` (positive) bounds one
check; `outputTailChars` caps the output tail kept per check in the evidence; `diffStatMaxLines`
caps the diff stat lines shown; `maxChecks` caps the checks one `handoff` may carry; `shell` is
an argv array (command appended as the last argument) or null for the platform shell;
`guardPatterns` are globs of paths whose change refuses an auto-accept.

`logDir` (string or null): when set, run directories (and `runs.jsonl`) live under it instead of
`runsDir`; a relative value resolves against the workdir. `prices` maps a model key to USD per
million tokens (`input`, `output`, `cacheRead`, `cacheWrite`, each non-negative, no other keys).
Configs merge key by key, so `{"prices": {"opus": {"input": 5}}}` overrides one field and keeps
the rest. A frame's model is `tierModels(config)[tier]` (below); its price is the entry with that exact key,
else the longest key contained in the model name (case-insensitive: `claude-opus-4-5` → `opus`);
a model with no match is unpriced (USD 0, listed in `metrics`). A stored `run.json` snapshot
written before these keys existed is completed with the defaults when read.

`provider` is `"claude"` (default), `"openai"` (§9a) or `"fake"`. `"fake"` is accepted only
through `buildHarness(config, {provider})` in tests; the CLI accepts `claude` and `openai`.

A frame's model is `tierModels(config)[tier]`: `tiers.claude` for `claude`, `tiers.openai` for
`openai`. `DEFAULT_CONFIG` carries no OpenAI keys; `applyProviderDefaults` (run by `loadConfig` and
by `withDefaults` on a snapshot) fills them when `provider` is `"openai"`, keeping user values:
- `tiers.openai` (optional; default `{"small": "gpt-6.1-terra", "medium": "gpt-6.2-sol",
  "large": "gpt-6.3-astra"}`);
- `openai` (optional, strict; merged key by key): `codexPath` (string or null, default null: the
  pinned `@openai/codex` binary), `networkAccess` (boolean, default false: shell network inside the
  sandbox), `reasoningEffort` (non-empty string or null, default null: the model default);
- every missing price row of the OpenAI tier models (USD per million tokens, API-equivalent; under
  a ChatGPT login nothing is billed per token): `gpt-6.3-astra` 8 / 0.40 / 10 / 40, `gpt-6.2-sol`
  2 / 0.10 / 2.5 / 10, `gpt-6.1-terra` 1 / 0.05 / 1.25 / 5 (input / cacheRead / cacheWrite /
  output).

The run snapshot of an `openai` run therefore holds its tiers and prices.

---

## 13. Acceptance demo (first goal)

**Target.** `demo/fixture/` is a small Node 24 ESM project, "ledger": a CLI
that records expenses in a JSON file (`src/store.js`, `src/cli.js`,
`test/*.test.js` with `node:test`, ~300 lines total, all tests green).

**Plan.** `demo/PLAN.md` describes a moderately complex feature, "budgets and
monthly reports", in five deliverables with acceptance criteria:
1. Data file v2: entries gain `category`; a migration upgrades v1 files on
   load; tests for both versions.
2. `ledger budget set <category> <amount>` / `budget list`, persisted.
3. `ledger report --month YYYY-MM`: per-category totals against budget,
   over-budget marked; tests.
4. `ledger import <file.csv>` with row validation and a per-row error report;
   tests.
5. README section for the new commands.

**Run.** `npm run demo` (`demo/run-demo.ts`): copies the fixture to a fresh
temp directory, `git init` + initial commit there, runs
`anthill-harness run <tmp>/PLAN.md --workdir <tmp>` with the default config,
then runs the checks below (under the default config the plan's acceptance items form the
charter and no background frame runs, §5.2a) and prints a frame table (id, kind, tier, task,
outcome, max context) and PASS/FAIL per check. `npm run demo -- --cap 120000`
runs the same with a lower cap to exercise soft/hard handling.

**Checks (all must pass):**
1. Exit code 0; `run.json.status == done`.
2. Every task in `tasks/` is `done` or `discarded`, at least 4 `done` (at
   least 1 when the run made no pushes), each `done` task has non-empty
   Evidence.
3. One commit per `done` task: every `done` task has a `commit` sha; `git
   log` in the workdir has, after the initial commit, exactly one commit per
   `done` task with subject `<T-id>: <title>`, and no other commits; no
   commit touches `.harness/`.
4. `node --test` in the workdir exits 0, and the workdir's tests cover the new
   commands (the test files mention `budget`, `report`, `import`).
5. `events.jsonl`: every `pop` has `maxContextTokens ≤ cap`; `run_end.capViolations == 0`;
   max context per frame is printed.
6. Stack use: a run with no `push` events passes (lazy descent: the goal fit
   one frame); otherwise the root frame popped at least 3 step frames and at
   least one step or fresh handoff ran on a tier other than the root's.
7. `anthill-harness status <run-id>` exits 0 and reports `status done`.
8. Goal definition: `charter.md` exists with at least one success
   criterion; `report.md` contains the root's assessment.
9. Judgement: every popped step frame has a verdict (`judge` events equal
   step pops), and every `done` task a step worked was accepted by its parent
   (a task a frame did itself needs no verdict; vacuous with no pushes).

A task reaches `done` once, on its accepting verdict, so check 3 holds
through rework: reworked changes land in that one commit.

---

## 14. Build plan (waves)

Each wave is one worker. A wave starts after the waves it depends on are
merged; "Gate" = `npm run typecheck && npm test` green in `anthill-harness/`.
"Trivial path" waves need no tests of their own.

| Wave | Depends on | Implementation files | Tests | Path |
|---|---|---|---|---|
| W0 Scaffold | — | `package.json`, `tsconfig.json`, `.gitignore`, `README.md` (stub), `src/cli.ts` (prints usage) | none; `npm install`, `npm run typecheck` exit 0 | trivial |
| W1 Core contracts | W0 | `core/provider.ts`, `core/tokens.ts`, `core/ids.ts`, `core/clock.ts` | `test/tokens.test.ts`, `test/ids.test.ts`, `test/isolation.test.ts` (import rules of §3) | tested |
| W2 FS + task/note stores + git | W1 | `core/fsutil.ts`, `core/git.ts`, `core/store/task-store.ts`, `core/store/note-store.ts` | `test/fsutil.test.ts` (atomic write, frontmatter round-trip, lock + stale lock), `test/git.test.ts` (temp repo: not-a-repo error, commit returns sha, nothing-staged returns undefined, `.harness/` excluded, hook rejection throws), `test/task-store.test.ts` (create/update/list, Log lines, slug fixity, ordering, `commit` field, `uncommitted()`), `test/note-store.test.ts` | tested |
| W3 Run/frame/escalation stores + event log | W2 | `core/store/run-store.ts`, `frame-store.ts`, `escalation-store.ts`, `event-log.ts` | `test/run-frame-store.test.ts`, `test/escalation-store.test.ts`, `test/event-log.test.ts` | tested |
| W4 Config | W1 | `src/config.ts` | `test/config.test.ts` (defaults, layering, unknown key, headroom rule §8) | tested |
| W5 Render + budget + spill; W3 additions | W3, W4 | `core/engine/render.ts`, `budget.ts`, `spill.ts`, `prompts.ts`; **W3 additions** (§4.3b) in `core/store/run-store.ts` (`charter.md`, `RunRecord.rootNext`) and `core/store/frame-store.ts` (`StepContract`, `Verdict`, `Charter`, FrameRecord `contract`/`next`/`awaitingVerdict`/`verdict`/`assessment`, the §4.3b `FrameIntent`) | `test/render.test.ts` (byte-identical re-render; section bounds; cycle variants for every PendingInput; charter render; step head with criteria and refs; pop variant with criteria and assessment; breadcrumb in "Next"; awaiting-judgement section; prefix contains no breadcrumb), `test/budget.test.ts` (thresholds fire once, overCap, ratios), `test/spill.test.ts`, `test/store-additions.test.ts` (`charter.md` round-trip; the §4.3b fields persist; records without them load) | tested |
| W6 Fake provider | W1 | `providers/fake/fake-provider.ts`, `script.ts` | `test/fake-provider.test.ts` (continuation semantics: a fork from an anchor never sees later turns; rejection; endFrame; interrupt; steer; usage) | tested |
| W7 Harness tools | W5 | `core/tools/frame-tools.ts` (incl. `judge_step`), `task-tools.ts`, `note-tools.ts`, `plan-tools.ts`, `report-tool.ts`, `toolsets.ts` | `test/tools.test.ts` (each handler against real stores in a temp dir: caps, kind checks, intents, double-end error; push requires criteria/next/then and existing refs; complete requires assessment (root, step) and charter + next (background); judge_step task transitions per verdict and outcome, wrong-child error; verdict gate on push/complete, not on fail/escalate) | tested |
| W8 Frame runner | W6, W7 | `core/engine/frame-runner.ts` | `test/frame-runner.test.ts` (with fake: usage → log, soft steer, soft fallback footer when no steer, hard interrupt → interrupted, outputGuard applied, filesTouched) | tested |
| W9 Stack engine | W8 | `core/engine/stack-engine.ts` | `test/stack-engine.test.ts` (fake scripts: full lifecycle background → plan → 3 steps → done; rewind retains exactly anchor + cycle message; overflow auto-summary + retry; nudge; escalate + resume --answer; kill + resume; continuation rejected → re-anchor; maxDepth; anchor-too-large push refusal; background charter → `charter.md` and root head, `rootNext` → root breadcrumb; child gets `next`, parent gets `then` after the pop; verdict gate survives overflow retry and resume; commit step in a temp git repo: one commit per task on `accept` at cycle end and via task_update, rework → no commit then one commit on the later accept, skip when nothing changed, commit failure logged and retried, not-a-repo startup error) | tested |
| W10 Handoff tool | W9 | `core/tools/handoff-tool.ts`, `core/tools/fresh-runner.ts` (+ toolset wiring) | `test/handoff.test.ts` (fake: modes inherit/fresh with and without task, verdict gate only with a task, commit on accept, distilled result only, own cap/overflow, nudge then fail, no nested handoff) | tested |
| W11 Status, app, CLI | W10 | `core/engine/status.ts`, `src/app.ts`, `src/cli.ts`, `providers/index.ts` | `test/status.test.ts` (fixture run dir → text and JSON, verdict line, `report.md` with goal definition, root assessment and verdict column), `test/cli.test.ts` (arg parsing, exit codes, `run` end-to-end via `buildHarness` with the fake provider) | tested |
| W12 Claude adapter, pure parts | W1 | `providers/claude/options.ts`, `mcp-tools.ts`, `events.ts`, `hooks.ts`, `integrity.ts`, `extensions.ts` | `test/claude-pure.test.ts` (options snapshot incl. env scrub; event mapping from recorded SDK message fixtures incl. dedupe and subagent exclusion; init check accept/reject; hook outputs). No model calls. | tested |
| W13 Claude adapter, runtime | W11, W12 | `providers/claude/claude-provider.ts`, `input-queue.ts`, `continuation.ts` | `test/claude-queue.test.ts` (input queue, refusal detection on fixture results) + W14 live test. Check: the SDK's `tool()` accepts an `alwaysLoad` extra (d.ts:11641, not covered by the research); confirm from `system/init.tools` and the first request that all `mcp__harness__*` tools load up front (not deferred by tool search), and pass `alwaysLoad: true` if they would otherwise be deferred, since deferral changes the tool prefix the cache depends on | tested |
| W14 Live smoke test | W13 | `test/live/smoke.live.test.ts`, `scripts/test-live.ts` | itself, in a temp git repo, `HARNESS_LIVE=1`, all tiers → `haiku`, cap 60 000: integrity checks pass; head turn + 2 steps + delegate; first request after a rewind has `cacheRead > 0`; a secret word placed in step 1's brief is absent from step 2's answer (EXP-3 replay); `maxContextTokens ≤ cap` | tested (live) |
| W15 Demo | W14 | `demo/fixture/**`, `demo/PLAN.md`, `demo/run-demo.ts`, README usage section | the demo checks of §13 (1-9) are its acceptance; fixture tests green on the unmodified fixture | trivial (fixture/doc) + run |

W4, W6 and W12 depend only on W1 and can run in parallel with W2–W3.

---

## 15. SDK surface used (with research citations)

| Name | Use | Research |
|---|---|---|
| `query()` | one per head turn / cycle / delegate run | R§8 table, R§6 |
| `createSdkMcpServer`, `tool()` | harness tools as in-process MCP | R§4 |
| `_meta['claude/endTurn']` | end the run after a frame-ending tool | R§4, EXP-2 |
| `getSessionMessages()` | anchor = last chain entry uuid | R§2, R§4 |
| `deleteSession()` | `ClaudeExtensions.deleteSessions` | R§2 |
| `resume`, `resumeSessionAt`, `forkSession` (option) | rewind / fork at anchor | R§2, EXP-3 |
| `resumeDropsTurn` | not used | R§2 |
| `model` (`haiku`/`sonnet`/`opus`) | tier mapping | R§8 table |
| `systemPrompt {type:'custom', prompt, snapshot}` | harness prompts | R§5 |
| `settingSources: []`, `strictMcpConfig`, `skills: []`, `tools`, `allowedTools`, `toolAliases`, `mcpServers` | isolation and toolset | R§5, R§8b |
| `agents`, `permissionMode` | not passed | R§6, R§5 |
| `env`: `DISABLE_COMPACT`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY`, `ENABLE_CLAUDEAI_MCP_SERVERS`; scrub `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN` | compaction/memory/connectors off; subscription auth | R§1, R§3, R§5 |
| `hooks.PostToolUse` (`updatedToolOutput`, `continue: false`) | output guard; endFrame guard | R§3, R§4 |
| `maxTurns`, `abortController` | backstops, teardown | R§3 |
| `pathToClaudeCodeExecutable` | optional CLI pin | R§1 |
| `Query.interrupt()` | hard threshold | R§3 |
| `Query.getContextUsage()` (`isAutoCompactEnabled`) | compaction-off check | R§3, EXP-4 |
| `Query.accountInfo()` (`subscriptionType`) | subscription assertion | R§1 |
| `system/init` (`apiKeySource`, `tools`, `mcp_servers`) | drift / auth check | R§1, R§5, EXP-1 |
| `SDKAssistantMessage` (`message.usage`: `input_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`, `output_tokens`; `message.id`; `parent_tool_use_id`) | usage events | R§3, R§8 table |
| `SDKUserMessage` | streaming input; tool results | R§8 table, R§3 |
| `SDKResultMessage` (`success`, `error_max_turns`, `error_during_execution`, `Resume rejected`) | done mapping, refusal | R§2, R§3, EXP-2 |
| `session_id`, `uuid` | continuation token | EXP-3 (`exp2.mjs`) |

---

## 16. Decisions

Decided by the user, 2026-12-20.

- **Step-frame tier.** Step frames run on `models.frame` (`large`, opus on
  Claude) and fork from the parent's anchor, sharing its cache prefix.
  Cheaper work goes through a fresh `handoff`.
- **Run directory.** Runs live in `<workdir>/.harness/runs/`; `.harness/`
  carries a `.gitignore` containing `*`.
- **Claude sessions.** Forked sessions are kept after a run ends.
- **Git.** The harness commits each completed task on the current branch with
  its own code (§5.9). The workdir must be a git repository. Agents never
  commit, push or switch branches.
- **Escalation.** An escalation pauses the run (exit 3) until
  `resume --answer`.
- **Demo target.** The bundled "ledger" fixture and plan (§13).
- **Thresholds.** Soft 75 %, hard 90 % of the cap (default 300 000); delegate
  cap 100 000.
- **Tier names.** The model sees `small`/`medium`/`large` in the `handoff`
  schema.

Decided by the user, 2026-12-21.

- **Operating model.** `VISION.md` describes the operating model; this
  build implements its first milestone.
- **Goal definition.** A charter (intent, criteria, values, baseline, scope)
  is pinned in the root head. From a plan file with acceptance items the
  harness builds it deterministically, keeping every item verbatim, with no
  background frame (§5.2a, `charter.mode` `auto`); otherwise the background
  frame produces it (§5.2). For a text goal the agent escalates only when no observable
  criteria can be derived; otherwise it proceeds on its own charter.
- **Judgement.** A parent judges every popped step (`judge_step`), whatever
  its outcome. A task is `done`, and committed, only on `accept`.

### Later milestones

1. **Checkpoint restore.** `resume --from <frame>` abandons the frames below
   that frame and resumes at its anchor (the checkpoint), with a defined
   workdir policy (reset to the checkpoint's commit, or keep changes).
2. **Alignment gate.** `run --confirm-goal` escalates the charter for the
   user's confirmation before the root frame starts.
3. **Pin in place.** A `repin` tool amends the current frame's head and
   re-anchors through the §5.6 re-anchor path.
4. **Workflow profiles.** Background head, prompts and toolset per workflow
   (open goal, plan execution, defect, research), selected by config.
5. **Dedicated caps.** Config keys for charter and breadcrumb sizes.

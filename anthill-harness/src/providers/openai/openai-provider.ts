import {
  ContinuationRejected,
  ProviderIntegrityError,
  type AgentEvent,
  type AgentProvider,
  type DoneReason,
  type FrameRequest,
  type FrameRun,
  type ProviderCapabilities,
  type ProviderReport,
  type Tier,
  type TokenCounts,
} from '../../core/provider.ts';
import { assertChatGptAccount, assertModel, assertNoMcpServers } from './integrity.ts';
import {
  foldPrompt,
  isolationConfig,
  makeContinuation,
  mapUsage,
  parseContinuation,
  sandboxFor,
  sandboxPolicyFor,
  scrubbedEnv,
  turnError,
  type OpenAIAnchor,
} from './mapping.ts';
import type {
  DynamicToolCallParams,
  DynamicToolCallResponse,
  ErrorNotification,
  GetAccountResponse,
  InitializeResponse,
  ItemNotification,
  ListMcpServerStatusResponse,
  ModelReroutedNotification,
  TextInput,
  ThreadForkParams,
  ThreadStartParams,
  ThreadStartResponse,
  ThreadTokenUsageUpdatedNotification,
  Turn,
  TurnCompletedNotification,
  TurnStartParams,
  TurnStartResponse,
} from './protocol.ts';
import { dynamicToolSpecs, runDynamicTool, type RunState } from './tools.ts';
import { JsonRpcError, spawnAppServer, type AppServerTransport } from './transport.ts';

export interface OpenAIProviderOptions {
  /** Tier → OpenAI model name. */
  tiers: Record<Tier, string>;
  /** Path of a `codex` executable (default: the pinned `@openai/codex` package). */
  codexPath?: string | null;
  /** Shell network access inside the sandbox. */
  networkAccess: boolean;
  /** Codex reasoning effort per turn (`turn/start.effort`); null leaves the model default. */
  reasoningEffort?: string | null;
  /** `tool_output_token_limit`: Codex's own truncation of built-in tool output. */
  maxToolResultTokens: number;
  /** `model_auto_compact_token_limit`: set far above the budget cap (compaction is an integrity error). */
  autoCompactTokenLimit: number;
  /** Connection factory (tests); default spawns `codex app-server`. */
  transport?: () => Promise<AppServerTransport>;
  /** Run directory for `ToolContext.runDir` until `bindRunDir` is called. */
  runDir?: () => string | undefined;
  debug?: (msg: string) => void;
  /** Base environment of the app-server process (scrubbed of API keys); default process.env. */
  env?: NodeJS.ProcessEnv;
}

const zero = (): TokenCounts => ({ input: 0, cacheRead: 0, cacheWrite: 0, output: 0 });
const text = (t: string): TextInput => ({ type: 'text', text: t, text_elements: [] });
const toolReply = (t: string, success: boolean): DynamicToolCallResponse => ({
  contentItems: [{ type: 'inputText', text: t }],
  success,
});

/**
 * The OpenAI provider (HARNESS_SPEC §9a): runs frames on the Codex app-server with the user's
 * ChatGPT login. One app-server process per provider instance, started on the first run; messages
 * are routed to runs by thread id. One harness run is one Codex turn.
 */
export class OpenAIProvider implements AgentProvider {
  readonly id = 'openai';
  readonly capabilities: ProviderCapabilities = { nativeContinuation: true, promptCache: true, steer: true };

  private runDirOf: () => string | undefined;
  private session: Promise<AppServerTransport> | undefined;
  private transport: AppServerTransport | undefined;
  private readonly runs = new Map<string, OpenAIRun>();
  private readonly active = new Set<OpenAIRun>();
  private mcpChecked = false;

  constructor(readonly opts: OpenAIProviderOptions) {
    this.runDirOf = opts.runDir ?? (() => undefined);
  }

  bindRunDir(get: () => string | undefined): void {
    this.runDirOf = get;
  }

  runFrame(req: FrameRequest): FrameRun {
    return new OpenAIRun(this, req);
  }

  async close(): Promise<void> {
    await Promise.all([...this.active].map((r) => r.interrupt().catch(() => undefined)));
    const t = this.transport;
    this.transport = undefined;
    this.session = undefined;
    await t?.close().catch(() => undefined);
  }

  /** @internal */
  _debug(msg: string): void {
    this.opts.debug?.(msg);
  }
  /** @internal */
  _runDir(): string {
    return this.runDirOf() ?? '';
  }
  /** @internal */
  _track(run: OpenAIRun, on: boolean): void {
    if (on) this.active.add(run);
    else this.active.delete(run);
  }
  /** @internal */
  _route(threadId: string, run: OpenAIRun | undefined): void {
    if (run) this.runs.set(threadId, run);
    else this.runs.delete(threadId);
  }

  /** @internal: the connection, initialized and signed in (once per process). */
  _session(): Promise<AppServerTransport> {
    if (!this.session) {
      const s = this.open();
      this.session = s;
      s.catch(() => {
        if (this.session === s) this.session = undefined;
      });
    }
    return this.session;
  }

  /** @internal: the MCP check runs after the process's first thread/start. */
  async _checkMcp(t: AppServerTransport, threadId: string): Promise<void> {
    if (this.mcpChecked) return;
    const r = await t.request<ListMcpServerStatusResponse>('mcpServerStatus/list', { threadId });
    assertNoMcpServers(r?.data ?? []);
    this.mcpChecked = true;
  }

  private async open(): Promise<AppServerTransport> {
    const t = this.opts.transport
      ? await this.opts.transport()
      : await spawnAppServer({
          ...(this.opts.codexPath ? { codexPath: this.opts.codexPath } : {}),
          env: scrubbedEnv(this.opts.env ?? process.env),
          ...(this.opts.debug ? { debug: this.opts.debug } : {}),
        });
    t.onNotification((method, params) => {
      const threadId = (params as { threadId?: unknown } | undefined)?.threadId;
      if (typeof threadId !== 'string') return;
      this.runs.get(threadId)?.onNotification(method, params);
    });
    t.onServerRequest(async (method, params) => {
      if (method !== 'item/tool/call') throw new JsonRpcError(`method not supported: ${method}`, -32601);
      const p = params as DynamicToolCallParams;
      const run = this.runs.get(p.threadId);
      if (!run) return toolReply('no active run', false);
      return run.onToolCall(p);
    });
    t.onClose((reason) => {
      if (this.transport === t) {
        this.transport = undefined;
        this.session = undefined;
      }
      for (const r of [...this.runs.values()]) r.onClose(reason);
    });
    try {
      const init = await t.request<InitializeResponse>('initialize', {
        clientInfo: { name: 'anthill-harness', title: null, version: '0.0.0' },
        capabilities: { experimentalApi: true, requestAttestation: false },
      });
      this.opts.debug?.(`codex app-server: ${init?.userAgent ?? 'unknown version'}`);
      t.notify('initialized', undefined);
      const acct = await t.request<GetAccountResponse>('account/read', {});
      assertChatGptAccount(acct?.account);
    } catch (e) {
      await t.close().catch(() => undefined);
      throw e;
    }
    this.transport = t;
    return t;
  }
}

type QueueItem = { ev: AgentEvent } | { fatal: Error } | { end: true };

/** One frame run = one Codex turn on a new or forked thread. */
class OpenAIRun implements FrameRun {
  private readonly abort = new AbortController();
  private readonly state: RunState = { endFrame: false };
  private readonly items: QueueItem[] = [];
  private wake: (() => void) | undefined;
  private finished = false;
  private interrupted = false;
  private interruptSent = false;
  private stopReason: DoneReason | undefined;
  private transport: AppServerTransport | undefined;
  private threadId: string | undefined;
  private turnId: string | undefined;
  private turnActive = false;
  private model = '';
  private rootTools: string[] = [];
  private usageCount = 0;
  private readonly totals = zero();

  constructor(
    private readonly provider: OpenAIProvider,
    private readonly req: FrameRequest,
  ) {}

  readonly steer = (t: string): void => {
    const tr = this.transport;
    if (!tr || !this.threadId || !this.turnId || !this.turnActive || this.finished) {
      this.provider._debug(`openai: steer dropped (no active turn) for frame ${this.req.frameId}`);
      return;
    }
    tr.request('turn/steer', { threadId: this.threadId, input: [text(t)], expectedTurnId: this.turnId }).catch((e: Error) =>
      this.provider._debug(`openai: steer dropped: ${e.message}`),
    );
  };

  async interrupt(): Promise<void> {
    this.interrupted = true;
    if (this.turnActive) await this.sendInterrupt();
    this.abort.abort();
    // without an active turn (not started, or already over) the run ends here
    if (!this.turnActive && this.threadId) this.push({ end: true });
  }

  [Symbol.asyncIterator](): AsyncIterator<AgentEvent> {
    return this.events();
  }

  // ---- queue ----

  private push(item: QueueItem): void {
    if (this.finished) return;
    this.items.push(item);
    const w = this.wake;
    this.wake = undefined;
    w?.();
  }
  private async next(): Promise<QueueItem> {
    while (this.items.length === 0) await new Promise<void>((r) => (this.wake = r));
    return this.items.shift()!;
  }

  // ---- the run ----

  private async *events(): AsyncGenerator<AgentEvent> {
    const { req } = this;
    // Rule: ContinuationRejected is thrown before any event.
    const anchor = req.continuation ? parseContinuation(req.continuation) : undefined;
    if (anchor) {
      const missing = req.tools.map((t) => t.name).filter((n) => !anchor.tools.includes(n));
      if (missing.length) {
        throw new ContinuationRejected(`openai: the source thread does not offer ${missing.join(', ')}; a fork cannot add tools`);
      }
    }
    if (this.interrupted) {
      yield { type: 'done', reason: 'interrupted' };
      return;
    }
    this.provider._track(this, true);
    try {
      const t = await this.provider._session();
      this.transport = t;
      this.model = this.provider.opts.tiers[req.model];
      await this.openThread(t, anchor);
      if (this.interrupted) {
        yield this.done('interrupted');
        return;
      }
      const params: TurnStartParams = {
        threadId: this.threadId!,
        input: [text(anchor ? req.append : foldPrompt(req))],
        model: this.model,
        cwd: req.cwd,
        approvalPolicy: 'never',
        sandboxPolicy: sandboxPolicyFor(req.builtins, req.cwd, this.provider.opts.networkAccess),
        ...(this.provider.opts.reasoningEffort ? { effort: this.provider.opts.reasoningEffort } : {}),
      };
      this.turnActive = true;
      let started: TurnStartResponse;
      try {
        started = await t.request<TurnStartResponse>('turn/start', params);
      } catch (e) {
        this.turnActive = false;
        yield this.done(this.interrupted ? 'interrupted' : 'error', `turn/start failed: ${(e as Error).message}`);
        return;
      }
      this.turnId ??= started.turn.id;
      if (this.interrupted || this.stopReason) await this.sendInterrupt();

      for (;;) {
        const item = await this.next();
        if ('ev' in item) {
          yield item.ev;
          if (item.ev.type === 'done') return;
          continue;
        }
        if ('fatal' in item) throw item.fatal;
        // end without turn/completed (interrupt with no turn)
        yield this.done(this.interrupted ? 'interrupted' : (this.stopReason ?? 'error'), 'the turn ended without completion');
        return;
      }
    } finally {
      this.finished = true;
      this.turnActive = false;
      if (this.threadId) this.provider._route(this.threadId, undefined);
      this.provider._track(this, false);
    }
  }

  private async openThread(t: AppServerTransport, anchor: OpenAIAnchor | undefined): Promise<void> {
    const { req, provider } = this;
    const common = {
      model: this.model,
      cwd: req.cwd,
      approvalPolicy: 'never' as const,
      sandbox: sandboxFor(req.builtins),
      config: isolationConfig({
        maxToolResultTokens: provider.opts.maxToolResultTokens,
        autoCompactTokenLimit: provider.opts.autoCompactTokenLimit,
      }),
    };
    let resp: ThreadStartResponse;
    if (anchor) {
      const params: ThreadForkParams = { threadId: anchor.threadId, lastTurnId: anchor.turnId, ...common };
      try {
        resp = await t.request<ThreadStartResponse>('thread/fork', params);
      } catch (e) {
        throw new ContinuationRejected(`openai: thread/fork refused: ${(e as Error).message}`);
      }
      this.rootTools = [...anchor.tools];
    } else {
      const params: ThreadStartParams = {
        ...common,
        baseInstructions: req.system,
        dynamicTools: dynamicToolSpecs(req.tools),
      };
      resp = await t.request<ThreadStartResponse>('thread/start', params);
      this.rootTools = req.tools.map((d) => d.name);
    }
    this.threadId = resp.thread.id;
    provider._route(this.threadId, this);
    assertModel(this.model, resp.model);
    if (!anchor) await provider._checkMcp(t, this.threadId);
  }

  private async sendInterrupt(): Promise<void> {
    if (this.interruptSent || !this.transport || !this.threadId || !this.turnId) return;
    this.interruptSent = true;
    try {
      await this.transport.request('turn/interrupt', { threadId: this.threadId, turnId: this.turnId });
    } catch (e) {
      this.provider._debug(`openai: turn/interrupt failed: ${(e as Error).message}`);
      // no turn/completed will follow: end the run here
      this.turnActive = false;
      this.push({ end: true });
    }
  }

  /** Stops the turn for `reason` (end_frame, max_turns) unless a reason is already set. */
  private stop(reason: DoneReason): void {
    this.stopReason ??= reason;
    void this.sendInterrupt();
  }

  private fail(e: Error): void {
    void this.sendInterrupt();
    this.push({ fatal: e });
  }

  private report(): ProviderReport {
    return { totals: { ...this.totals }, models: { [this.model]: { ...this.totals } } };
  }

  private done(reason: DoneReason, error?: string): AgentEvent {
    const continuation =
      reason === 'end_turn' && this.req.anchorAt !== 'first_assistant' && this.threadId && this.turnId
        ? makeContinuation({ threadId: this.threadId, turnId: this.turnId, tools: this.rootTools })
        : undefined;
    return {
      type: 'done',
      reason,
      ...(continuation ? { continuation } : {}),
      ...(reason === 'error' && error ? { error } : {}),
      report: this.report(),
    };
  }

  // ---- incoming ----

  /** @internal */
  onClose(reason: string): void {
    if (this.finished) return;
    this.turnActive = false;
    this.push({ ev: this.done(this.interrupted ? 'interrupted' : 'error', `codex app-server exited: ${reason}`) });
  }

  private isToolStart(type: string): boolean {
    return type === 'commandExecution' || type === 'fileChange' || type === 'dynamicToolCall';
  }

  private overMaxTurns(): boolean {
    return this.usageCount >= this.req.maxTurns;
  }

  /** @internal */
  onNotification(method: string, params: unknown): void {
    if (this.finished) return;
    switch (method) {
      case 'item/started': {
        const { item, turnId } = params as ItemNotification;
        this.turnId ??= turnId;
        if (this.integrityItem(item.type)) return;
        if (this.isToolStart(item.type) && this.overMaxTurns() && !this.state.endFrame) this.stop('max_turns');
        if (item.type === 'commandExecution') {
          const it = item as { id: string; command: string };
          this.push({ ev: { type: 'tool_call', id: it.id, name: 'shell', builtin: 'shell', input: { command: it.command } } });
        } else if (item.type === 'fileChange') {
          const it = item as { id: string; changes: { path: string; kind: { type: string } }[] };
          const changes = it.changes ?? [];
          const write = changes.length > 0 && changes.every((c) => c.kind?.type === 'add');
          const builtin = write ? 'write' : 'edit';
          this.push({ ev: { type: 'tool_call', id: it.id, name: builtin, builtin, input: { file_path: changes[0]?.path, changes } } });
        }
        return;
      }
      case 'item/completed': {
        const { item } = params as ItemNotification;
        if (this.integrityItem(item.type)) return;
        if (item.type === 'commandExecution') {
          const it = item as { id: string; status: string; aggregatedOutput: string | null };
          this.push({ ev: { type: 'tool_result', id: it.id, name: 'shell', chars: it.aggregatedOutput?.length ?? 0, isError: it.status !== 'completed' } });
        } else if (item.type === 'fileChange') {
          const it = item as { id: string; status: string; changes: { kind: { type: string } }[] };
          const changes = it.changes ?? [];
          const name = changes.length > 0 && changes.every((c) => c.kind?.type === 'add') ? 'write' : 'edit';
          this.push({ ev: { type: 'tool_result', id: it.id, name, chars: 0, isError: it.status !== 'completed' } });
        } else if (item.type === 'agentMessage') {
          const t = (item as { text?: string }).text;
          if (typeof t === 'string' && t.length > 0) this.push({ ev: { type: 'text', text: t } });
        }
        return;
      }
      case 'thread/tokenUsage/updated': {
        const p = params as ThreadTokenUsageUpdatedNotification;
        this.turnId ??= p.turnId;
        this.usageCount++;
        const u = mapUsage(p.tokenUsage.last, p.turnId ?? this.turnId ?? 'turn', this.usageCount);
        this.totals.input += u.inputTokens;
        this.totals.cacheRead += u.cacheReadTokens;
        this.totals.cacheWrite += u.cacheWriteTokens;
        this.totals.output += u.outputTokens;
        this.push({ ev: u });
        return;
      }
      case 'turn/completed': {
        const { turn } = params as TurnCompletedNotification;
        this.turnActive = false;
        this.push({ ev: this.done(...this.completion(turn)) });
        return;
      }
      case 'model/rerouted': {
        const p = params as ModelReroutedNotification;
        this.fail(new ProviderIntegrityError(`openai: Codex rerouted the model from "${p.fromModel}" to "${p.toModel}"`));
        return;
      }
      case 'thread/compacted':
        this.fail(new ProviderIntegrityError('openai: Codex compacted the thread (auto-compaction must stay off)'));
        return;
      case 'error': {
        const p = params as ErrorNotification;
        this.provider._debug(`openai: error${p.willRetry ? ' (will retry)' : ''}: ${p.error?.message ?? ''}`);
        return;
      }
      default:
        return;
    }
  }

  private integrityItem(type: string): boolean {
    if (type === 'contextCompaction') {
      this.fail(new ProviderIntegrityError('openai: Codex compacted the thread (auto-compaction must stay off)'));
      return true;
    }
    if (type === 'mcpToolCall' || type === 'webSearch') {
      this.fail(new ProviderIntegrityError(`openai: Codex ran a ${type} item; harness threads allow no MCP or web search`));
      return true;
    }
    return false;
  }

  private completion(turn: Turn): [DoneReason, string?] {
    if (this.interrupted) return ['interrupted'];
    if (turn.status === 'failed') return ['error', turnError(turn)];
    if (this.state.endFrame) return ['end_frame'];
    if (this.stopReason) return [this.stopReason];
    if (turn.status === 'interrupted') return ['interrupted'];
    return ['end_turn'];
  }

  /** @internal: an `item/tool/call` for this run's thread. */
  async onToolCall(p: DynamicToolCallParams): Promise<DynamicToolCallResponse> {
    if (this.finished) return toolReply('no active run', false);
    this.turnId ??= p.turnId;
    const def = this.req.tools.find((d) => d.name === p.tool);
    if (!def) {
      return toolReply(this.rootTools.includes(p.tool) ? `tool ${p.tool} is not available to this frame` : `unknown tool ${p.tool}`, false);
    }
    if (this.overMaxTurns() && !this.state.endFrame) {
      this.stop('max_turns');
      return toolReply('max turns reached', false);
    }
    this.push({ ev: { type: 'tool_call', id: p.callId, name: def.name, input: p.arguments } });
    const ctx = { runDir: this.provider._runDir(), frameId: this.req.frameId, signal: this.abort.signal };
    const r = await runDynamicTool(def, p.arguments, ctx, this.state, this.req.outputGuard);
    this.push({ ev: { type: 'tool_result', id: p.callId, name: def.name, chars: r.text.length, isError: r.isError } });
    // reply first (the transport writes it when this promise settles), then stop the turn
    if (r.endFrame) setImmediate(() => this.stop('end_frame'));
    return toolReply(r.text, !r.isError);
  }
}

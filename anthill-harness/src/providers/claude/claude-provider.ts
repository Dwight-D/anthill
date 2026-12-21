import { deleteSession, query, type Query } from '@anthropic-ai/claude-agent-sdk';
import {
  ContinuationRejected,
  ProviderIntegrityError,
  type AgentEvent,
  type AgentProvider,
  type DoneReason,
  type ProviderReport,
  type FrameRequest,
  type FrameRun,
  type ProviderCapabilities,
} from '../../core/provider.ts';
import { captureAnchor, captureAnchorAt, parseContinuation } from './continuation.ts';
import { EventMapper } from './events.ts';
import type { ClaudeExtensions, ClaudeProviderOptions } from './extensions.ts';
import { buildHooks, type RunState } from './hooks.ts';
import { InputQueue } from './input-queue.ts';
import { assertAutoCompactOff, assertInit, assertSubscription, type InitMessage } from './integrity.ts';
import { buildHarnessServer } from './mcp-tools.ts';
import { buildQueryOptions, expectedToolNames, mcpToolName } from './options.ts';

/** Folds `prefix` and `append` into one user message (rule 4.1.2). */
export function foldPrompt(req: Pick<FrameRequest, 'prefix' | 'append'>): string {
  return [...req.prefix.map((m) => m.text), req.append].join('\n\n---\n\n');
}

export class ClaudeProvider implements AgentProvider {
  readonly id = 'claude';
  readonly capabilities: ProviderCapabilities = { nativeContinuation: true, promptCache: true, steer: true };
  readonly claude: ClaudeExtensions;

  private runDirOf: () => string | undefined;
  private readonly sessions = new Set<string>();
  private readonly live = new Map<string, Query>();
  private readonly active = new Set<ClaudeRun>();
  private readonly checkedFrames = new Set<string>();
  private readonly initProbes = new Map<string, { totalTokens: number; maxTokens: number; isAutoCompactEnabled: boolean }>();
  private subscriptionChecked = false;
  private lastAccount: { subscriptionType?: string; apiKeySource: string } | undefined;
  private lastApiKeySource = 'unknown';

  constructor(private readonly opts: ClaudeProviderOptions) {
    this.runDirOf = opts.runDir ?? (() => undefined);
    this.claude = {
      accountInfo: async () => {
        if (!this.lastAccount) throw new Error('claude: no query has run yet; no account info');
        return this.lastAccount;
      },
      contextProbe: async (frameId) => {
        const q = this.live.get(frameId);
        if (!q) return undefined;
        const u = await q.getContextUsage({ detail: 'summary' });
        return { totalTokens: u.totalTokens, maxTokens: u.maxTokens, isAutoCompactEnabled: u.isAutoCompactEnabled };
      },
      initProbe: (frameId) => this.initProbes.get(frameId),
      sessionIds: () => [...this.sessions],
      deleteSessions: async (ids) => {
        for (const id of ids) {
          await deleteSession(id);
          this.sessions.delete(id);
        }
      },
    };
  }

  /** Supplies the run directory handed to tool handlers (`ToolContext.runDir`). */
  bindRunDir(get: () => string | undefined): void {
    this.runDirOf = get;
  }

  runFrame(req: FrameRequest): FrameRun {
    return new ClaudeRun(this, req, this.opts);
  }

  async close(): Promise<void> {
    await Promise.all([...this.active].map((r) => r.interrupt().catch(() => undefined)));
  }

  /** @internal */
  _runDir(): string {
    return this.runDirOf() ?? '';
  }
  /** @internal */
  _register(run: ClaudeRun, frameId: string, q: Query | undefined): void {
    if (q) this.live.set(frameId, q);
    this.active.add(run);
  }
  /** @internal */
  _unregister(run: ClaudeRun, frameId: string): void {
    this.live.delete(frameId);
    this.active.delete(run);
  }
  /** @internal */
  _noteSession(id: string): void {
    this.sessions.add(id);
  }
  /** @internal: the checks run on every init (§9.6). */
  async _afterInit(q: Query, frameId: string, init: InitMessage): Promise<void> {
    this.lastApiKeySource = init.apiKeySource ?? 'unknown';
    if (!this.subscriptionChecked) {
      const info = await q.accountInfo();
      this.lastAccount = {
        ...(info.subscriptionType ? { subscriptionType: info.subscriptionType } : {}),
        apiKeySource: info.apiKeySource ?? this.lastApiKeySource,
      };
      assertSubscription(info);
      this.subscriptionChecked = true;
    }
    if (!this.checkedFrames.has(frameId)) {
      const usage = await q.getContextUsage({ detail: 'summary' });
      this.initProbes.set(frameId, {
        totalTokens: usage.totalTokens,
        maxTokens: usage.maxTokens,
        isAutoCompactEnabled: usage.isAutoCompactEnabled,
      });
      assertAutoCompactOff(usage);
      this.checkedFrames.add(frameId);
    }
  }
}

class ClaudeRun implements FrameRun {
  readonly steer = (text: string): void => {
    this.queue.push(text);
  };
  private readonly queue = new InputQueue();
  private readonly abort = new AbortController();
  private q: Query | undefined;
  private interrupted = false;

  constructor(
    private readonly provider: ClaudeProvider,
    private readonly req: FrameRequest,
    private readonly opts: ClaudeProviderOptions,
  ) {}

  async interrupt(): Promise<void> {
    this.interrupted = true;
    this.queue.close();
    try {
      await this.q?.interrupt();
    } catch {
      // the process may already be gone
    }
    // Fires ToolContext.signal so a running tool (e.g. delegate) stops too (§4.1, §9.3).
    this.abort.abort();
  }

  [Symbol.asyncIterator](): AsyncIterator<AgentEvent> {
    return this.events();
  }

  private async *events(): AsyncGenerator<AgentEvent> {
    const { req, opts } = this;
    // Rule: ContinuationRejected is thrown before any event.
    const anchor = req.continuation ? parseContinuation(req.continuation) : undefined;
    const state: RunState = { endFrame: false };
    const serverName = opts.serverName;
    const server = buildHarnessServer({
      serverName,
      tools: req.tools,
      ctx: { runDir: this.provider._runDir(), frameId: req.frameId, signal: this.abort.signal },
      state,
      guard: req.outputGuard,
    });
    const hooks = buildHooks({
      guard: req.outputGuard,
      state,
      builtins: req.builtins,
      endingTools: req.tools.filter((t) => t.endsFrame).map((t) => mcpToolName(serverName, t.name)),
    });
    const options = buildQueryOptions({
      req,
      opts,
      server,
      hooks,
      abortController: this.abort,
      ...(anchor ? { anchor } : {}),
    });
    this.queue.push(anchor ? req.append : foldPrompt(req));
    const expected = { tools: expectedToolNames(req, serverName), serverName };
    const mapper = new EventMapper(() => state.endFrame, serverName);

    if (this.interrupted) {
      yield { type: 'done', reason: 'interrupted' };
      return;
    }
    const q = query({ prompt: this.queue, options });
    this.q = q;
    this.provider._register(this, req.frameId, q);

    let done: AgentEvent | undefined;
    let fatal: unknown;
    try {
      for await (const msg of q) {
        const m = msg as { type?: string; subtype?: string; session_id?: string };
        if (typeof m.session_id === 'string') this.provider._noteSession(m.session_id);
        if (m.type === 'system' && m.subtype === 'init') {
          try {
            assertInit(msg as unknown as InitMessage, expected);
            await this.provider._afterInit(q, req.frameId, msg as unknown as InitMessage);
          } catch (e) {
            await this.interrupt();
            throw e;
          }
          continue;
        }
        const out = mapper.map(msg);
        for (const ev of out.events) yield ev;
        if (out.result) {
          done = await this.finish(out.result, mapper);
          break;
        }
      }
    } catch (e) {
      if (e instanceof ProviderIntegrityError || e instanceof ContinuationRejected) fatal = e;
      else if (!done) {
        // The iterator throws after an error_max_turns result; anything else is a transport error.
        done = this.interrupted
          ? { type: 'done', reason: 'interrupted' }
          : { type: 'done', reason: 'error', error: (e as Error).message };
      }
    } finally {
      this.queue.close();
      this.provider._unregister(this, req.frameId);
      try {
        q.close();
      } catch {
        // already closed
      }
    }
    if (fatal) throw fatal;
    if (done?.type === 'done' && done.reason === 'error' && this.rejected) throw new ContinuationRejected(done.error ?? 'resume rejected');
    for (const ev of mapper.drain()) yield ev;
    yield done ?? (this.interrupted ? { type: 'done', reason: 'interrupted' } : { type: 'done', reason: 'error', error: 'the query ended without a result' });
  }

  private rejected = false;

  private async finish(
    r: { reason: DoneReason; error?: string; rejected: boolean; sessionId?: string; report?: ProviderReport },
    mapper: EventMapper,
  ): Promise<AgentEvent> {
    const rep = r.report ? { report: r.report } : {};
    if (this.interrupted) return { type: 'done', reason: 'interrupted', ...rep };
    if (r.rejected) {
      this.rejected = true;
      return { type: 'done', reason: 'error', ...(r.error ? { error: r.error } : {}), ...rep };
    }
    const clean = r.reason === 'end_frame' || r.reason === 'end_turn';
    let continuation;
    const sessionId = r.sessionId ?? mapper.sessionId;
    if (clean && sessionId) {
      try {
        const first = this.req.anchorAt === 'first_assistant';
        continuation = first
          ? mapper.firstAssistantUuid
            ? await captureAnchorAt(sessionId, this.req.cwd, mapper.firstAssistantUuid)
            : undefined
          : await captureAnchor(sessionId, this.req.cwd);
      } catch (e) {
        continuation = undefined;
        this.opts.debug?.(`captureAnchor failed for session ${sessionId}: ${(e as Error).message}`);
      }
    }
    return {
      type: 'done',
      reason: r.reason,
      ...(continuation ? { continuation } : {}),
      ...(r.error ? { error: r.error } : {}),
      ...rep,
    };
  }
}

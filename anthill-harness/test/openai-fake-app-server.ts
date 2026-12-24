/**
 * A scripted, in-memory Codex app-server for the OpenAI adapter's unit tests (no process, no
 * network). It implements `AppServerTransport`; the test writer owns its final shape.
 */
import type { AppServerTransport } from '../src/providers/openai/transport.ts';
import { JsonRpcError } from '../src/providers/openai/transport.ts';
import type {
  Account,
  DynamicToolCallResponse,
  DynamicToolSpec,
  TokenUsageBreakdown,
  TurnError,
} from '../src/providers/openai/protocol.ts';

export type FakeCall = { tool: string; arguments: unknown } | { shell: string; output: string; failed?: boolean };

export interface FakeCodexRequest {
  /** Assistant text of this model request (an `agentMessage` item). */
  text?: string;
  calls?: FakeCall[];
  usage: Partial<TokenUsageBreakdown>;
  /** Emit a `contextCompaction` item before this request. */
  compaction?: boolean;
}

export interface FakeTurn {
  threadId: string;
  turnId: string;
  input: string;
  /** Inputs of the earlier turns in this thread (fork history included). */
  history: string[];
  /** Dynamic-tool names of the thread (inherited by forks). */
  tools: string[];
  /** Index of this turn among all turns the fake ran. */
  index: number;
  /** Answers to this turn's dynamic calls so far. */
  answers: DynamicToolCallResponse[];
}

export type FakeStep = FakeCodexRequest | ((turn: FakeTurn) => FakeCodexRequest);
export type FakeScript = (turn: FakeTurn) => FakeStep[];

export interface FakeThread {
  id: string;
  forkedFrom?: { threadId: string; lastTurnId: string | null };
  tools: DynamicToolSpec[];
  baseInstructions: string | null;
  turns: { id: string; input: string }[];
}

export interface FakeAppServerOptions {
  script: FakeScript;
  account?: Account | null;
  mcpServers?: { name: string }[];
  /** Model the server claims to run; default: the requested one. */
  model?: string;
}

const tick = () => new Promise<void>((r) => setImmediate(r));

export class FakeAppServer implements AppServerTransport {
  readonly requests: { method: string; params: unknown }[] = [];
  readonly notifies: { method: string; params: unknown }[] = [];
  readonly threads = new Map<string, FakeThread>();
  account: Account | null;
  mcpServers: { name: string }[];
  private readonly notifHandlers: ((m: string, p: unknown) => void)[] = [];
  private readonly closeHandlers: ((r: string) => void)[] = [];
  private serverRequest: ((m: string, p: unknown) => Promise<unknown>) | undefined;
  private ids = 0;
  private turnIndex = 0;
  private closed = false;
  private readonly interrupts = new Set<string>();
  private readonly steers = new Map<string, string[]>();
  private pendingFail: TurnError | undefined;
  private readonly running = new Map<string, Promise<void>>();

  constructor(private readonly opts: FakeAppServerOptions) {
    this.account = opts.account === undefined ? { type: 'chatgpt', email: null, planType: 'plus' } : opts.account;
    this.mcpServers = opts.mcpServers ?? [];
  }

  /** Steer texts received per turn id. */
  steersOf(turnId: string): string[] {
    return this.steers.get(turnId) ?? [];
  }

  /** The active (or next) turn fails with `error`. */
  fail(error: Partial<TurnError> & { message: string }): void {
    this.pendingFail = { codexErrorInfo: null, additionalDetails: null, ...error } as TurnError;
  }

  /** Simulates the process dying. */
  exit(reason = 'code 1'): void {
    if (this.closed) return;
    this.closed = true;
    for (const h of this.closeHandlers) h(reason);
  }

  /** Sends a server request to the client (as the app-server would) and returns its answer. */
  serverCall(method: string, params: unknown): Promise<unknown> {
    if (!this.serverRequest) return Promise.reject(new Error('no server-request handler registered'));
    return this.serverRequest(method, params);
  }

  /** Emits a notification to the client (as the app-server would). */
  notifyClient(method: string, params: unknown): void {
    this.emit(method, params);
  }

  /** Requests sent with `method`, in order. */
  requestsOf(method: string): Record<string, unknown>[] {
    return this.requests.filter((r) => r.method === method).map((r) => (r.params ?? {}) as Record<string, unknown>);
  }

  /** Waits until every started turn has finished playing. */
  async settle(): Promise<void> {
    while (this.running.size) await Promise.all([...this.running.values()]);
  }

  private id(prefix: string): string {
    return `${prefix}-${++this.ids}`;
  }

  private emit(method: string, params: unknown): void {
    if (this.closed) return;
    for (const h of this.notifHandlers) h(method, params);
  }

  async request<T>(method: string, params: unknown): Promise<T> {
    this.requests.push({ method, params });
    // an interrupt is seen by the playing turn at once
    if (method === 'turn/interrupt') this.interrupts.add((params as { turnId: string }).turnId);
    await tick();
    if (this.closed) throw new Error('codex app-server exited: closed');
    const p = (params ?? {}) as Record<string, unknown>;
    switch (method) {
      case 'initialize':
        return { userAgent: 'fake/0.180.0', codexHome: '/fake' } as T;
      case 'account/read':
        return { account: this.account, requiresOpenaiAuth: this.account === null } as T;
      case 'mcpServerStatus/list':
        return { data: this.mcpServers, nextCursor: null } as T;
      case 'thread/start': {
        const t: FakeThread = {
          id: this.id('thread'),
          tools: (p.dynamicTools as DynamicToolSpec[] | undefined) ?? [],
          baseInstructions: (p.baseInstructions as string | undefined) ?? null,
          turns: [],
        };
        this.threads.set(t.id, t);
        return { thread: { id: t.id, forkedFromId: null }, model: this.opts.model ?? (p.model as string) } as T;
      }
      case 'thread/fork': {
        const src = this.threads.get(p.threadId as string);
        const last = (p.lastTurnId as string | undefined) ?? null;
        if (!src) throw new JsonRpcError(`thread not found: ${String(p.threadId)}`, -32600);
        const cut = last === null ? src.turns.length : src.turns.findIndex((x) => x.id === last) + 1;
        if (cut === 0) throw new JsonRpcError(`turn not found: ${last}`, -32600);
        const t: FakeThread = {
          id: this.id('thread'),
          forkedFrom: { threadId: src.id, lastTurnId: last },
          tools: src.tools,
          baseInstructions: src.baseInstructions,
          turns: src.turns.slice(0, cut),
        };
        this.threads.set(t.id, t);
        return { thread: { id: t.id, forkedFromId: src.id }, model: this.opts.model ?? (p.model as string) } as T;
      }
      case 'turn/start': {
        const thread = this.threads.get(p.threadId as string);
        if (!thread) throw new JsonRpcError(`thread not found: ${String(p.threadId)}`, -32600);
        const input = ((p.input as { text: string }[]) ?? []).map((i) => i.text).join('\n');
        const turnId = this.id('turn');
        const turn: FakeTurn = {
          threadId: thread.id,
          turnId,
          input,
          history: thread.turns.map((x) => x.input),
          tools: thread.tools.map((x) => x.name),
          index: this.turnIndex++,
          answers: [],
        };
        thread.turns.push({ id: turnId, input });
        const play = tick()
          .then(() => this.play(turn))
          .finally(() => this.running.delete(turnId));
        this.running.set(turnId, play);
        return { turn: { id: turnId, status: 'inProgress', error: null } } as T;
      }
      case 'turn/interrupt':
        return {} as T;
      case 'turn/steer': {
        const id = p.expectedTurnId as string;
        if (!this.running.has(id)) throw new JsonRpcError('no active turn', -32600);
        const list = this.steers.get(id) ?? [];
        list.push(((p.input as { text: string }[]) ?? []).map((i) => i.text).join('\n'));
        this.steers.set(id, list);
        return { turnId: id } as T;
      }
      default:
        throw new JsonRpcError(`method not found: ${method}`, -32601);
    }
  }

  private async play(turn: FakeTurn): Promise<void> {
    const { threadId, turnId } = turn;
    const complete = (status: string, error: TurnError | null = null) =>
      this.emit('turn/completed', { threadId, turn: { id: turnId, status, error, items: [] } });
    const stopped = (): boolean => {
      if (this.closed) return true;
      if (this.pendingFail) {
        const e = this.pendingFail;
        this.pendingFail = undefined;
        complete('failed', e);
        return true;
      }
      if (this.interrupts.has(turnId)) {
        complete('interrupted');
        return true;
      }
      return false;
    };
    for (const step of this.opts.script(turn)) {
      if (stopped()) return;
      const r = typeof step === 'function' ? step(turn) : step;
      if (r.compaction) this.emit('item/completed', { threadId, turnId, item: { type: 'contextCompaction', id: this.id('item') } });
      if (r.text !== undefined) {
        this.emit('item/completed', { threadId, turnId, item: { type: 'agentMessage', id: this.id('item'), text: r.text } });
      }
      const u = r.usage;
      const last: TokenUsageBreakdown = {
        inputTokens: u.inputTokens ?? 0,
        cachedInputTokens: u.cachedInputTokens ?? 0,
        cacheWriteInputTokens: u.cacheWriteInputTokens ?? 0,
        outputTokens: u.outputTokens ?? 0,
        reasoningOutputTokens: u.reasoningOutputTokens ?? 0,
        totalTokens: u.totalTokens ?? (u.inputTokens ?? 0) + (u.outputTokens ?? 0),
      };
      this.emit('thread/tokenUsage/updated', { threadId, turnId, tokenUsage: { total: last, last, modelContextWindow: null } });
      await tick();
      for (const call of r.calls ?? []) {
        if (stopped()) return;
        const itemId = this.id('item');
        if ('shell' in call) {
          this.emit('item/started', { threadId, turnId, item: { type: 'commandExecution', id: itemId, command: call.shell, status: 'inProgress', aggregatedOutput: null } });
          await tick();
          this.emit('item/completed', {
            threadId,
            turnId,
            item: { type: 'commandExecution', id: itemId, command: call.shell, status: call.failed ? 'failed' : 'completed', aggregatedOutput: call.output },
          });
        } else {
          this.emit('item/started', { threadId, turnId, item: { type: 'dynamicToolCall', id: itemId, tool: call.tool, status: 'inProgress' } });
          const answer = (await this.serverRequest?.('item/tool/call', {
            threadId,
            turnId,
            callId: itemId,
            namespace: null,
            tool: call.tool,
            arguments: call.arguments,
          })) as DynamicToolCallResponse;
          turn.answers.push(answer);
          this.emit('item/completed', { threadId, turnId, item: { type: 'dynamicToolCall', id: itemId, tool: call.tool, status: 'completed' } });
        }
        await tick();
      }
    }
    if (stopped()) return;
    complete('completed');
  }

  notify(method: string, params: unknown): void {
    this.notifies.push({ method, params });
  }
  onNotification(h: (method: string, params: unknown) => void): void {
    this.notifHandlers.push(h);
  }
  onServerRequest(h: (method: string, params: unknown) => Promise<unknown>): void {
    this.serverRequest = h;
  }
  onClose(h: (reason: string) => void): void {
    this.closeHandlers.push(h);
  }
  async close(): Promise<void> {
    this.closed = true;
  }
}

import { z } from 'zod';
import {
  ContinuationRejected,
  type AgentEvent,
  type AgentProvider,
  type Continuation,
  type DoneReason,
  type FrameRequest,
  type FrameRun,
  type Msg,
  type ProviderCapabilities,
  type ToolDef,
  type ToolResult,
} from '../../core/provider.ts';
import { estimateTokens } from '../../core/tokens.ts';
import type {
  FakeCall,
  FakeCallRecord,
  FakeRunScript,
  FakeTurn,
  FakeUsage,
  RunScriptSource,
  TurnContext,
} from './script.ts';

export interface FakeProviderOptions {
  /** One script per `runFrame` call, consumed in order, or a function of the request. */
  scripts: RunScriptSource[] | ((req: FrameRequest, runIndex: number) => FakeRunScript);
  capabilities?: Partial<ProviderCapabilities>;
  /** Passed to tool handlers as `ToolContext.runDir`. */
  runDir?: string;
}

interface Opaque {
  conv: string;
  length: number;
}

/** A scripted AgentProvider: replays FakeRunScripts, honouring the §4.1 provider rules. */
export class FakeProvider implements AgentProvider {
  readonly id = 'fake';
  readonly capabilities: ProviderCapabilities;
  /** Every runFrame call, in order. */
  readonly calls: FakeCallRecord[] = [];
  private readonly conversations = new Map<string, Msg[]>();
  private runs = 0;

  constructor(private readonly opts: FakeProviderOptions) {
    this.capabilities = { nativeContinuation: true, promptCache: true, steer: true, ...opts.capabilities };
  }

  /** The conversation addressed by a continuation produced by this provider. */
  conversationOf(c: Continuation): Msg[] | undefined {
    const o = c.opaque as Opaque;
    return this.conversations.get(o.conv)?.slice(0, o.length);
  }

  runFrame(req: FrameRequest): FrameRun {
    const index = this.runs++;
    const src = Array.isArray(this.opts.scripts) ? this.opts.scripts[index] : this.opts.scripts(req, index);
    const script: FakeRunScript | undefined =
      typeof src === 'function' ? src(req, index) : (src as FakeRunScript | undefined);
    return new FakeRun(this, req, script, this.opts.runDir ?? '', this.capabilities);
  }

  async close(): Promise<void> {}

  /** @internal */
  _store(conv: Msg[], length = conv.length): Continuation {
    const id = `fake-${this.conversations.size + 1}`;
    this.conversations.set(id, conv);
    return { provider: 'fake', opaque: { conv: id, length } satisfies Opaque };
  }

  /** @internal */
  _resolve(c: Continuation): Msg[] | undefined {
    if (c.provider !== 'fake') return undefined;
    return this.conversationOf(c);
  }

  /** @internal */
  _record(r: FakeCallRecord): void {
    this.calls.push(r);
  }
}


class FakeRun implements FrameRun {
  readonly steer?: (text: string) => void;
  private interrupted = false;
  private readonly abort = new AbortController();
  private wake?: () => void;
  private readonly pendingSteers: string[] = [];
  private readonly deliveredSteers: string[] = [];

  constructor(
    private readonly provider: FakeProvider,
    private readonly req: FrameRequest,
    private readonly script: FakeRunScript | undefined,
    private readonly runDir: string,
    caps: ProviderCapabilities,
  ) {
    if (caps.steer) this.steer = (t) => void this.pendingSteers.push(t);
  }

  async interrupt(): Promise<void> {
    this.interrupted = true;
    this.abort.abort();
    this.wake?.();
  }

  [Symbol.asyncIterator](): AsyncIterator<AgentEvent> {
    return this.events();
  }

  private async *events(): AsyncGenerator<AgentEvent> {
    const { req, script } = this;
    let conv: Msg[];
    if (req.continuation) {
      const base = script?.rejectContinuation ? undefined : this.provider._resolve(req.continuation);
      if (!base || !this.provider.capabilities.nativeContinuation) {
        this.provider._record({ request: req, conversation: [] });
        throw new ContinuationRejected('fake: continuation not honoured');
      }
      conv = [...base];
    } else {
      conv = [...req.prefix];
    }
    conv.push({ role: 'user', text: req.append });
    this.provider._record({ request: req, conversation: [...conv] });

    let firstAssistantLen: number | undefined; // conversation length just after the first assistant text
    const done = (reason: DoneReason, error?: string): AgentEvent => {
      const clean = reason === 'end_frame' || reason === 'end_turn';
      const native = clean && this.provider.capabilities.nativeContinuation;
      const continuation = !native
        ? undefined
        : req.anchorAt === 'first_assistant'
          ? firstAssistantLen !== undefined
            ? this.provider._store(conv, firstAssistantLen)
            : undefined
          : this.provider._store(conv);
      return { type: 'done', reason, ...(continuation ? { continuation } : {}), ...(error ? { error } : {}) };
    };

    if (!script) {
      yield done('error', 'fake: no script for this run');
      return;
    }

    let requests = 0;
    let results: { name: string; content: string; isError: boolean }[] = [];
    for (let i = 0; ; i++) {
      if (this.interrupted) return yield done('interrupted');
      if (requests >= req.maxTurns) return yield done('max_turns');
      const source = script.turns[i];
      if (source === undefined) return yield done('error', 'fake: script exhausted');

      for (const s of this.pendingSteers.splice(0)) {
        this.deliveredSteers.push(s);
        conv.push({ role: 'user', text: s });
      }
      const ctx: TurnContext = {
        request: req,
        conversation: conv,
        steers: this.deliveredSteers,
        index: requests,
        results,
      };
      const turn: FakeTurn = typeof source === 'function' ? source(ctx) : source;
      requests += 1;

      if (turn.hang) {
        await new Promise<void>((resolve) => {
          this.wake = resolve;
          if (this.interrupted) resolve();
        });
        return yield done('interrupted');
      }
      if (turn.error !== undefined) return yield done('error', turn.error);

      if (turn.text) {
        conv.push({ role: 'assistant', text: turn.text });
        if (firstAssistantLen === undefined) firstAssistantLen = conv.length;
        yield { type: 'text', text: turn.text };
      }
      yield this.usageEvent(requests, conv, turn);

      const calls = turn.calls ?? [];
      if (calls.length === 0) return yield done('end_turn');

      results = [];
      let ending = false;
      for (const call of calls) {
        if (this.interrupted) return yield done('interrupted');
        const id = call.id ?? `call-${requests}-${results.length + 1}`;
        const name = 'tool' in call ? call.tool : call.builtin;
        conv.push({ role: 'assistant', text: `[tool_call ${name}] ${JSON.stringify(call.input ?? {})}` });
        yield {
          type: 'tool_call',
          id,
          name,
          ...('builtin' in call ? { builtin: call.builtin } : {}),
          input: call.input ?? {},
        };
        const r = await this.execute(call, ending);
        if (r.ends) ending = true;
        results.push({ name, content: r.content, isError: r.isError });
        conv.push({ role: 'user', text: `[tool_result ${name}] ${r.content}` });
        yield { type: 'tool_result', id, name, chars: r.content.length, isError: r.isError };
      }
      if (ending) return yield done('end_frame');
    }
  }

  private usageEvent(n: number, conv: readonly Msg[], turn: FakeTurn): AgentEvent {
    const u: FakeUsage = turn.usage ?? {};
    const output = u.output ?? estimateTokens(turn.text ?? '');
    const cacheRead = u.cacheRead ?? 0;
    const cacheWrite = u.cacheWrite ?? 0;
    let input = u.input ?? estimateTokens(conv.map((m) => m.text).join('\n'));
    if (u.contextTokens !== undefined) input = Math.max(0, u.contextTokens - cacheRead - cacheWrite - output);
    return {
      type: 'usage',
      requestId: `fake-req-${n}`,
      inputTokens: input,
      cacheReadTokens: cacheRead,
      cacheWriteTokens: cacheWrite,
      outputTokens: output,
      contextTokens: input + cacheRead + cacheWrite + output,
    };
  }

  private async execute(
    call: FakeCall,
    alreadyEnding: boolean,
  ): Promise<{ content: string; isError: boolean; ends: boolean }> {
    if ('builtin' in call) {
      const content = this.req.outputGuard(call.builtin, call.output ?? '');
      return { content, isError: call.isError ?? false, ends: false };
    }
    const def: ToolDef | undefined = this.req.tools.find((t) => t.name === call.tool);
    if (!def) return { content: `unknown tool: ${call.tool}`, isError: true, ends: false };
    const parsed = z.object(def.schema).safeParse(call.input ?? {});
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.') || '(args)'}: ${i.message}`).join('; ');
      return { content: `invalid arguments for ${def.name}: ${msg}`, isError: true, ends: false };
    }
    if (alreadyEnding && def.endsFrame) return { content: 'frame already ending', isError: true, ends: false };
    let r: ToolResult;
    try {
      r = await def.handler(parsed.data, {
        runDir: this.runDir,
        frameId: this.req.frameId,
        signal: this.abort.signal,
      });
    } catch (e) {
      return { content: `tool ${def.name} failed: ${(e as Error).message}`, isError: true, ends: false };
    }
    const wantsEnd = !r.isError && (r.endFrame ?? def.endsFrame);
    if (wantsEnd && alreadyEnding) return { content: 'frame already ending', isError: true, ends: false };
    return { content: r.content, isError: r.isError ?? false, ends: wantsEnd };
  }
}


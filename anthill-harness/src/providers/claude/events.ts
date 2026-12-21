import type { AgentEvent, DoneReason, ProviderReport, TokenCounts } from '../../core/provider.ts';
import { isResumeRejected } from './continuation.ts';
import { fromClaudeName } from './options.ts';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** How a `result` message ends the run; the provider turns it into the `done` event. */
export interface ResultInfo {
  reason: DoneReason;
  error?: string;
  /** A resume refusal: the provider throws ContinuationRejected. */
  rejected: boolean;
  sessionId?: string;
  report?: ProviderReport;
}

export interface MapOutput {
  events: AgentEvent[];
  result?: ResultInfo;
}

/** Maps the SDK message stream of one run to AgentEvents (§9.4), with usage dedupe. */
export class EventMapper {
  private readonly emitted = new Set<string>();
  /** Requests seen but not yet final, in arrival order. */
  private readonly open = new Map<string, TokenCounts>();
  private streamId: string | undefined;
  private readonly toolNames = new Map<string, string>();
  /** The `session_id` carried by the most recent message. */
  sessionId: string | undefined;
  /** The `uuid` of the first main-conversation assistant message that has text and no tool call. */
  firstAssistantUuid: string | undefined;

  /**
   * @param isEndFrame whether a frame-ending tool call succeeded in this run (read at `result` time)
   * @param serverName the MCP server name, stripped from tool names (mcp__<server>__x -> x)
   */
  constructor(
    private readonly isEndFrame: () => boolean,
    private readonly serverName = 'harness',
  ) {}

  map(msg: unknown): MapOutput {
    const events: AgentEvent[] = [];
    if (!isObj(msg)) return { events };
    if (typeof msg.session_id === 'string') this.sessionId = msg.session_id;
    switch (msg.type) {
      case 'stream_event':
        if (msg.parent_tool_use_id == null) this.stream(msg, events);
        return { events };
      case 'assistant':
        if (msg.parent_tool_use_id == null) this.assistant(msg, events);
        return { events };
      case 'user':
        if (msg.parent_tool_use_id == null) this.user(msg, events);
        return { events };
      case 'result':
        this.flush(events);
        return { events, result: this.result(msg) };
      default:
        return { events };
    }
  }

  /** Emit every pending request except `keep`: each request gets exactly one usage event. */
  private flush(events: AgentEvent[], keep?: string): void {
    for (const [id, u] of [...this.open]) {
      if (id === keep) continue;
      this.open.delete(id);
      this.emitted.add(id);
      events.push({
        type: 'usage',
        requestId: id,
        inputTokens: u.input,
        cacheReadTokens: u.cacheRead,
        cacheWriteTokens: u.cacheWrite,
        outputTokens: u.output,
        contextTokens: u.input + u.cacheRead + u.cacheWrite + u.output,
      });
    }
  }

  /** Per-field max of the usage seen for a request (counts only grow). */
  private merge(id: string, usage: unknown): void {
    if (this.emitted.has(id)) return;
    const cur = this.open.get(id) ?? { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
    if (isObj(usage)) {
      cur.input = Math.max(cur.input, num(usage.input_tokens));
      cur.cacheRead = Math.max(cur.cacheRead, num(usage.cache_read_input_tokens));
      cur.cacheWrite = Math.max(cur.cacheWrite, num(usage.cache_creation_input_tokens));
      cur.output = Math.max(cur.output, num(usage.output_tokens));
    }
    this.open.set(id, cur);
  }

  /** Flush every pending request (end of the provider run). */
  drain(): AgentEvent[] {
    const events: AgentEvent[] = [];
    this.flush(events);
    return events;
  }

  private stream(msg: Obj, events: AgentEvent[]): void {
    const ev = msg.event;
    if (!isObj(ev)) return;
    if (ev.type === 'message_start' && isObj(ev.message) && typeof ev.message.id === 'string') {
      this.flush(events, ev.message.id);
      this.streamId = ev.message.id;
      this.merge(ev.message.id, ev.message.usage);
    } else if (ev.type === 'message_delta' && this.streamId !== undefined) {
      this.merge(this.streamId, ev.usage);
    } else if (ev.type === 'message_stop' && this.streamId !== undefined) {
      const id = this.streamId;
      this.streamId = undefined;
      const keepOthers = [...this.open.keys()].filter((k) => k !== id);
      const saved = new Map(keepOthers.map((k) => [k, this.open.get(k) as TokenCounts]));
      for (const k of keepOthers) this.open.delete(k);
      this.flush(events);
      for (const [k, v] of saved) this.open.set(k, v);
    }
  }

  private assistant(msg: Obj, events: AgentEvent[]): void {
    const m = msg.message;
    if (!isObj(m)) return;
    if (typeof m.id === 'string') this.flush(events, m.id);
    const content = Array.isArray(m.content) ? m.content : [];
    if (
      this.firstAssistantUuid === undefined &&
      typeof msg.uuid === 'string' &&
      content.some((b) => isObj(b) && b.type === 'text' && typeof b.text === 'string' && b.text !== '') &&
      !content.some((b) => isObj(b) && b.type === 'tool_use')
    ) {
      this.firstAssistantUuid = msg.uuid;
    }
    for (const b of content) {
      if (!isObj(b)) continue;
      if (b.type === 'text' && typeof b.text === 'string' && b.text !== '') {
        events.push({ type: 'text', text: b.text });
      } else if (b.type === 'tool_use' && typeof b.id === 'string' && typeof b.name === 'string') {
        const builtin = fromClaudeName(b.name);
        const name = builtin ?? this.stripServer(b.name);
        this.toolNames.set(b.id, name);
        events.push({ type: 'tool_call', id: b.id, name, ...(builtin ? { builtin } : {}), input: b.input ?? {} });
      }
    }
    if (typeof m.id === 'string') this.merge(m.id, m.usage);
  }

  private user(msg: Obj, events: AgentEvent[]): void {
    const m = msg.message;
    if (!isObj(m) || !Array.isArray(m.content)) return;
    // Tools start while the model still streams: a tool result can arrive before the
    // request's message_delta, so the request still streaming stays open until message_stop.
    this.flush(events, this.streamId);
    for (const b of m.content) {
      if (!isObj(b) || b.type !== 'tool_result' || typeof b.tool_use_id !== 'string') continue;
      events.push({
        type: 'tool_result',
        id: b.tool_use_id,
        name: this.toolNames.get(b.tool_use_id) ?? 'unknown',
        chars: resultChars(b.content),
        isError: b.is_error === true,
      });
    }
  }

  private result(msg: Obj): ResultInfo {
    const sessionId = typeof msg.session_id === 'string' ? msg.session_id : this.sessionId;
    const report = buildReport(msg);
    const base = { ...(sessionId ? { sessionId } : {}), ...(report ? { report } : {}) };
    const errors = Array.isArray(msg.errors) ? msg.errors.filter((e): e is string => typeof e === 'string') : [];
    const resultText = typeof msg.result === 'string' ? msg.result : undefined;
    switch (msg.subtype) {
      case 'success':
        if (msg.is_error === true) {
          return { reason: 'error', rejected: false, error: resultText ?? 'the turn ended on an API error', ...base };
        }
        return { reason: this.isEndFrame() ? 'end_frame' : 'end_turn', rejected: false, ...base };
      case 'error_max_turns':
        return { reason: 'max_turns', rejected: false, ...base };
      default: {
        const rejected = isResumeRejected({
          ...(typeof msg.subtype === 'string' ? { subtype: msg.subtype } : {}),
          errors,
          ...(resultText !== undefined ? { result: resultText } : {}),
        });
        const error = errors.join('; ') || String(msg.subtype ?? 'error');
        return { reason: 'error', rejected, error, ...base };
      }
    }
  }

  private stripServer(name: string): string {
    const prefix = `mcp__${this.serverName}__`;
    return name.startsWith(prefix) ? name.slice(prefix.length) : name;
  }
}

function resultChars(content: unknown): number {
  if (typeof content === 'string') return content.length;
  if (Array.isArray(content)) {
    return content.reduce((n: number, c) => n + (isObj(c) && typeof c.text === 'string' ? c.text.length : 0), 0);
  }
  return 0;
}

function counts(u: Obj, keys: [string, string, string, string]): TokenCounts {
  return { input: num(u[keys[0]]), cacheRead: num(u[keys[1]]), cacheWrite: num(u[keys[2]]), output: num(u[keys[3]]) };
}

/** The provider report of an SDK `result` message; undefined when it carries none of the fields. */
function buildReport(msg: Obj): ProviderReport | undefined {
  const report: ProviderReport = {};
  if (isObj(msg.usage)) {
    report.totals = counts(msg.usage, ['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'output_tokens']);
  }
  if (typeof msg.total_cost_usd === 'number' && Number.isFinite(msg.total_cost_usd)) report.costUsd = msg.total_cost_usd;
  if (isObj(msg.modelUsage)) {
    const models: NonNullable<ProviderReport['models']> = {};
    for (const [name, mu] of Object.entries(msg.modelUsage)) {
      if (!isObj(mu)) continue;
      models[name] = {
        ...counts(mu, ['inputTokens', 'cacheReadInputTokens', 'cacheCreationInputTokens', 'outputTokens']),
        ...(typeof mu.costUSD === 'number' && Number.isFinite(mu.costUSD) ? { costUsd: mu.costUSD } : {}),
      };
    }
    report.models = models;
  }
  return Object.keys(report).length > 0 ? report : undefined;
}

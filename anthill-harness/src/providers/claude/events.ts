import type { AgentEvent, DoneReason } from '../../core/provider.ts';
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
}

export interface MapOutput {
  events: AgentEvent[];
  result?: ResultInfo;
}

/** Maps the SDK message stream of one run to AgentEvents (§9.4), with usage dedupe. */
export class EventMapper {
  private readonly seenRequests = new Set<string>();
  private readonly toolNames = new Map<string, string>();
  /** The `session_id` carried by the most recent message. */
  sessionId: string | undefined;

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
      case 'assistant':
        if (msg.parent_tool_use_id == null) this.assistant(msg, events);
        return { events };
      case 'user':
        if (msg.parent_tool_use_id == null) this.user(msg, events);
        return { events };
      case 'result':
        return { events, result: this.result(msg) };
      default:
        return { events };
    }
  }

  private assistant(msg: Obj, events: AgentEvent[]): void {
    const m = msg.message;
    if (!isObj(m)) return;
    const content = Array.isArray(m.content) ? m.content : [];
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
    const usage = m.usage;
    if (isObj(usage) && typeof m.id === 'string' && !this.seenRequests.has(m.id)) {
      this.seenRequests.add(m.id);
      const inputTokens = num(usage.input_tokens);
      const cacheReadTokens = num(usage.cache_read_input_tokens);
      const cacheWriteTokens = num(usage.cache_creation_input_tokens);
      const outputTokens = num(usage.output_tokens);
      events.push({
        type: 'usage',
        requestId: m.id,
        inputTokens,
        cacheReadTokens,
        cacheWriteTokens,
        outputTokens,
        contextTokens: inputTokens + cacheReadTokens + cacheWriteTokens + outputTokens,
      });
    }
  }

  private user(msg: Obj, events: AgentEvent[]): void {
    const m = msg.message;
    if (!isObj(m) || !Array.isArray(m.content)) return;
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
    const base = sessionId ? { sessionId } : {};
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

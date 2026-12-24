import { ContinuationRejected, type AgentEvent, type Builtin, type Continuation, type FrameRequest } from '../../core/provider.ts';
import type { SandboxMode, SandboxPolicy, TokenUsageBreakdown, Turn } from './protocol.ts';

/** Folds `prefix` and `append` into one user message (rule 4.1.2; same text as the Claude adapter). */
export function foldPrompt(req: Pick<FrameRequest, 'prefix' | 'append'>): string {
  return [...req.prefix.map((m) => m.text), req.append].join('\n\n---\n\n');
}

export type UsageEvent = Extract<AgentEvent, { type: 'usage' }>;

/**
 * One Codex request's usage (`tokenUsage.last`) as a harness `usage` event. Codex counts cached
 * and cache-write tokens inside `inputTokens`; the harness fields are disjoint.
 */
export function mapUsage(last: TokenUsageBreakdown, turnId: string, n: number): UsageEvent {
  const cacheRead = Math.max(0, last.cachedInputTokens ?? 0);
  const cacheWrite = Math.max(0, last.cacheWriteInputTokens ?? 0);
  const input = Math.max(0, (last.inputTokens ?? 0) - cacheRead - cacheWrite);
  const output = Math.max(0, last.outputTokens ?? 0);
  return {
    type: 'usage',
    requestId: `${turnId}#${n}`,
    inputTokens: input,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
    outputTokens: output,
    contextTokens: input + cacheRead + cacheWrite + output,
  };
}

/** The opaque value of an OpenAI continuation. */
export interface OpenAIAnchor {
  threadId: string;
  turnId: string;
  /** Dynamic-tool names declared at the root of the thread's fork tree. */
  tools: string[];
}

export function makeContinuation(a: OpenAIAnchor): Continuation {
  return { provider: 'openai', opaque: { threadId: a.threadId, turnId: a.turnId, tools: [...a.tools] } };
}

/** Reads an OpenAI continuation; throws ContinuationRejected when it is not one. */
export function parseContinuation(c: Continuation): OpenAIAnchor {
  const o = c.opaque as Partial<OpenAIAnchor> | null;
  if (
    c.provider !== 'openai' ||
    !o ||
    typeof o !== 'object' ||
    typeof o.threadId !== 'string' ||
    typeof o.turnId !== 'string' ||
    !Array.isArray(o.tools) ||
    !o.tools.every((t) => typeof t === 'string')
  ) {
    throw new ContinuationRejected(`not an OpenAI continuation (provider "${c.provider}")`);
  }
  return { threadId: o.threadId, turnId: o.turnId, tools: [...o.tools] };
}

const WRITE_BUILTINS: readonly Builtin[] = ['write', 'edit'];

/** `read-only` unless the frame may write or edit. */
export function sandboxFor(builtins: readonly Builtin[]): SandboxMode {
  return builtins.some((b) => WRITE_BUILTINS.includes(b)) ? 'workspace-write' : 'read-only';
}

/** The per-turn sandbox policy matching `sandboxFor`. */
export function sandboxPolicyFor(builtins: readonly Builtin[], cwd: string, networkAccess: boolean): SandboxPolicy {
  if (sandboxFor(builtins) === 'read-only') return { type: 'readOnly', networkAccess };
  return { type: 'workspaceWrite', writableRoots: [cwd], networkAccess, excludeTmpdirEnvVar: false, excludeSlashTmp: false };
}

/** `thread/start.config` overrides that keep the user's Codex setup out of harness threads (§9a.5). */
export function isolationConfig(opts: { maxToolResultTokens: number; autoCompactTokenLimit: number }): Record<string, unknown> {
  return {
    project_doc_max_bytes: 0,
    web_search: 'disabled',
    features: { multi_agent: false, apps: false, memories: false, plugins: false },
    tool_output_token_limit: opts.maxToolResultTokens,
    model_auto_compact_token_limit: opts.autoCompactTokenLimit,
  };
}

/** Env keys that would sign Codex in with an API key; never passed to the app-server. */
export const SCRUBBED_ENV_KEYS = ['CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'OPENAI_API_KEY'] as const;

export function scrubbedEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  for (const k of SCRUBBED_ENV_KEYS) delete env[k];
  return env;
}

function errorInfoName(info: unknown): string | undefined {
  if (typeof info === 'string') return info;
  if (info && typeof info === 'object') return Object.keys(info)[0];
  return undefined;
}

/** The `done.error` text of a failed turn; a usage limit reads as one to `isThrottled`. */
export function turnError(turn: Pick<Turn, 'error'>): string {
  const e = turn.error;
  if (!e) return 'turn failed';
  const name = errorInfoName(e.codexErrorInfo);
  const text = [e.message, e.additionalDetails].filter((s) => typeof s === 'string' && s.length > 0).join(': ') || 'turn failed';
  if (name === 'usageLimitExceeded') return `usage limit: ${text}`;
  if (name === 'rateLimitExceeded') return `rate limit: ${text}`;
  if (name === 'serverOverloaded') return `overloaded: ${text}`;
  return name && name !== 'other' ? `${name}: ${text}` : text;
}

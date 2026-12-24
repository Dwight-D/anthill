import type { z } from 'zod';

export type Tier = 'small' | 'medium' | 'large';
export type Builtin = 'read' | 'write' | 'edit' | 'shell' | 'glob' | 'grep';
export const ALL_BUILTINS: readonly Builtin[] = ['read', 'write', 'edit', 'shell', 'glob', 'grep'];
/** The built-ins of a read-only frame: read the material, change nothing. */
export const READ_ONLY_BUILTINS: readonly Builtin[] = ['read', 'glob', 'grep', 'shell'];

/** Opaque per-anchor token. The core stores it in frame.json and never inspects `opaque`. */
export interface Continuation {
  provider: string;
  opaque: unknown;
}

export interface Msg {
  role: 'user' | 'assistant';
  text: string;
}

export interface ToolContext {
  runDir: string;
  frameId: string; // the frame whose model called the tool
  signal: AbortSignal; // aborted when the frame run is interrupted
}

export interface ToolResult {
  content: string; // text returned to the model
  isError?: boolean; // validation / domain error; never ends the frame
  endFrame?: boolean; // overrides ToolDef.endsFrame for this call
}

/** A harness tool, defined once, exposed by every provider in its native form. */
export interface ToolDef<S extends z.ZodRawShape = z.ZodRawShape> {
  name: string; // snake_case, unique per toolset
  description: string;
  schema: S; // zod raw shape; JSON Schema derivable with z.toJSONSchema
  endsFrame: boolean; // a successful call ends the frame run after its result
  handler(args: z.infer<z.ZodObject<S>>, ctx: ToolContext): Promise<ToolResult>;
}

export interface FrameRequest {
  frameId: string;
  system: string; // identical for every frame of one kind-family (cache prefix)
  model: Tier;
  cwd: string; // the workdir the agent edits
  tools: ToolDef[]; // identical list for every frame of one kind-family
  builtins: Builtin[];
  /** Resume from this anchor and append `append`. */
  continuation?: Continuation;
  /** Where the run's `done.continuation` points. `end` (default): the end of the run.
   *  `first_assistant`: the run's first assistant text message (a message without tool calls), the
   *  anchor of a step frame that has no head turn; absent when the run produced no such message. */
  anchorAt?: 'end' | 'first_assistant';
  /** Used when `continuation` is absent: the full conversation to send, ending before `append`. */
  prefix: Msg[];
  /** The new user message of this run (head, cycle message, or nudge). */
  append: string;
  maxTurns: number; // backstop on model requests in this run
  /** Core-provided guard applied to every built-in tool output (spill to file when large). */
  outputGuard(toolName: string, text: string): string;
}

export type DoneReason =
  | 'end_frame' // a tool with endsFrame (or endFrame:true) succeeded
  | 'end_turn' // the model stopped without a frame-ending tool
  | 'max_turns' // maxTurns reached
  | 'interrupted' // interrupt() was called
  | 'error'; // provider/transport error

export interface TokenCounts {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}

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
  | {
      type: 'usage';
      requestId: string;
      inputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
      outputTokens: number;
      /** input + cacheRead + cacheWrite + output: the tokens the next request re-sends (R§3). */
      contextTokens: number;
    }
  | {
      type: 'done';
      reason: DoneReason;
      /** Addresses the conversation position at the end of this run (present when the provider
       *  supports native continuation and the run reached a clean end). */
      continuation?: Continuation;
      error?: string;
      report?: ProviderReport;
    };

export interface FrameRun extends AsyncIterable<AgentEvent> {
  /** Stop the run; the stream then yields done{reason:'interrupted'} and ends. */
  interrupt(): Promise<void>;
  /** Deliver a user message into the running conversation (capabilities.steer). */
  steer?(text: string): void;
}

export interface ProviderCapabilities {
  nativeContinuation: boolean; // continuation tokens are produced and honoured
  promptCache: boolean; // byte-identical prefixes are cached
  steer: boolean; // FrameRun.steer is available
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

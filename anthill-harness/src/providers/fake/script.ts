import type { Builtin, FrameRequest, Msg } from '../../core/provider.ts';

/** Token counts of one scripted model request. Unset fields are derived from the conversation. */
export interface FakeUsage {
  input?: number;
  cacheRead?: number;
  cacheWrite?: number;
  output?: number;
  /** Forces the total (input + cacheRead + cacheWrite + output) by adjusting `input`. */
  contextTokens?: number;
}

export type FakeCall =
  /** Call a harness tool from `request.tools` (input validated against its schema). */
  | { tool: string; input?: unknown; id?: string }
  /** A built-in tool call; `output` goes through `request.outputGuard`. */
  | { builtin: Builtin; input?: unknown; output?: string; isError?: boolean; id?: string };

/** What the fake model does in one request. A turn without calls ends the run (`end_turn`). */
export interface FakeTurn {
  text?: string;
  calls?: FakeCall[];
  usage?: FakeUsage;
  /** Block until the run is interrupted (then the run ends `interrupted`). */
  hang?: boolean;
  /** End the run with `done{reason:'error'}` instead of answering. */
  error?: string;
}

/** Context handed to a turn function. */
export interface TurnContext {
  request: FrameRequest;
  /** The conversation the model sees for this request, including delivered steers. */
  conversation: readonly Msg[];
  /** Steer messages delivered during this run so far. */
  steers: readonly string[];
  /** 0-based index of this request within the run. */
  index: number;
  /** Results of the previous turn's tool calls, in call order. */
  results: readonly { name: string; content: string; isError: boolean }[];
}

export type TurnSource = FakeTurn | ((ctx: TurnContext) => FakeTurn);

/** The scripted behaviour of one `runFrame` call. */
export interface FakeRunScript {
  turns: TurnSource[];
  /** Throw ContinuationRejected before any event (only when the request has a continuation). */
  rejectContinuation?: boolean;
}

export type RunScriptSource = FakeRunScript | ((req: FrameRequest, runIndex: number) => FakeRunScript);

/** One recorded `runFrame` call. */
export interface FakeCallRecord {
  request: FrameRequest;
  /** The conversation the first model request saw (empty when the continuation was rejected). */
  conversation: Msg[];
}

export const text = (t: string, usage?: FakeUsage): FakeTurn => ({ text: t, usage });
export const toolTurn = (name: string, input?: unknown, usage?: FakeUsage): FakeTurn => ({
  calls: [{ tool: name, input }],
  usage,
});
export const run = (...turns: TurnSource[]): FakeRunScript => ({ turns });

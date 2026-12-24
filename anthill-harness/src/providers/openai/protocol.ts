/**
 * Wire types of the Codex app-server messages the OpenAI adapter uses (HARNESS_SPEC §9a).
 * Hand-written subsets, cross-checked against `codex app-server generate-ts --experimental` of
 * `@openai/codex@0.180.0`. Deviations from the item spec found there (the generated types win):
 * - the wire carries no `jsonrpc` field (JSON-RPC "lite"; the generated envelopes have none);
 * - `account/read` params are `{ refreshToken?: boolean }`; the response is `{ account, requiresOpenaiAuth, ... }`;
 * - a `text` UserInput needs `text_elements` (an empty list for plain text);
 * - `turn/start` overrides are `cwd`, `model`, `approvalPolicy`, `sandboxPolicy`, `effort` (the
 *   thread-level `thread/start` uses `sandbox: SandboxMode` instead);
 * - `fileChange.changes[].kind` is `{ type: 'add' | 'delete' | 'update' }`;
 * - `mcpServerStatus/list` returns `{ data: McpServerStatus[], nextCursor }`;
 * - compaction also surfaces as a `thread/compacted` notification (treated like a `contextCompaction` item).
 */

export type JsonValue = null | boolean | number | string | JsonValue[] | { [k: string]: JsonValue };

export interface InitializeParams {
  clientInfo: { name: string; title: string | null; version: string };
  capabilities: { experimentalApi: boolean; requestAttestation: boolean } | null;
}
export interface InitializeResponse {
  userAgent: string;
  codexHome?: string;
}

export type Account =
  | { type: 'apiKey' }
  | { type: 'chatgpt'; email: string | null; planType: string; workspaceName?: string | null }
  | { type: string; [k: string]: unknown };
export interface GetAccountResponse {
  account: Account | null;
  requiresOpenaiAuth: boolean;
}

export type SandboxMode = 'read-only' | 'workspace-write' | 'danger-full-access';
export type SandboxPolicy =
  | { type: 'readOnly'; networkAccess: boolean }
  | {
      type: 'workspaceWrite';
      writableRoots: string[];
      networkAccess: boolean;
      excludeTmpdirEnvVar: boolean;
      excludeSlashTmp: boolean;
    };
export type AskForApproval = 'never' | 'on-request' | 'untrusted';

export interface DynamicToolSpec {
  type: 'function';
  name: string;
  description: string;
  inputSchema: unknown;
}

export interface ThreadStartParams {
  model?: string | null;
  cwd?: string | null;
  approvalPolicy?: AskForApproval | null;
  sandbox?: SandboxMode | null;
  config?: Record<string, unknown> | null;
  baseInstructions?: string | null;
  dynamicTools?: DynamicToolSpec[] | null;
}
export interface ThreadRef {
  id: string;
  forkedFromId?: string | null;
}
export interface ThreadStartResponse {
  thread: ThreadRef;
  model: string;
}
export interface ThreadForkParams {
  threadId: string;
  lastTurnId?: string | null;
  model?: string | null;
  cwd?: string | null;
  approvalPolicy?: AskForApproval | null;
  sandbox?: SandboxMode | null;
  config?: Record<string, unknown> | null;
}
export type ThreadForkResponse = ThreadStartResponse;

export interface TextInput {
  type: 'text';
  text: string;
  text_elements: unknown[];
}
export interface TurnStartParams {
  threadId: string;
  input: TextInput[];
  cwd?: string | null;
  approvalPolicy?: AskForApproval | null;
  sandboxPolicy?: SandboxPolicy | null;
  model?: string | null;
  effort?: string | null;
}
export type TurnStatus = 'completed' | 'interrupted' | 'failed' | 'inProgress';
export interface TurnError {
  message: string;
  codexErrorInfo: unknown;
  additionalDetails?: string | null;
}
export interface Turn {
  id: string;
  status: TurnStatus;
  error: TurnError | null;
}
export interface TurnStartResponse {
  turn: Turn;
}
export interface TurnInterruptParams {
  threadId: string;
  turnId: string;
}
export interface TurnSteerParams {
  threadId: string;
  input: TextInput[];
  expectedTurnId: string;
}
export interface TurnSteerResponse {
  turnId: string;
}

export interface ListMcpServerStatusParams {
  threadId?: string | null;
}
export interface ListMcpServerStatusResponse {
  data: { name: string }[];
  nextCursor: string | null;
}

export interface FileUpdateChange {
  path: string;
  kind: { type: 'add' | 'delete' | 'update'; move_path?: string | null };
  diff: string;
}
export type ThreadItem =
  | { type: 'agentMessage'; id: string; text: string }
  | { type: 'commandExecution'; id: string; command: string; status: string; aggregatedOutput: string | null }
  | { type: 'fileChange'; id: string; changes: FileUpdateChange[]; status: string }
  | { type: 'dynamicToolCall'; id: string; tool: string; status: string }
  | { type: 'mcpToolCall'; id: string; server: string; tool: string }
  | { type: 'webSearch'; id: string }
  | { type: 'contextCompaction'; id: string }
  | { type: string; id?: string; [k: string]: unknown };

export interface ItemNotification {
  item: ThreadItem;
  threadId: string;
  turnId: string;
}
export interface TokenUsageBreakdown {
  totalTokens: number;
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteInputTokens: number;
  outputTokens: number;
  reasoningOutputTokens: number;
}
export interface ThreadTokenUsageUpdatedNotification {
  threadId: string;
  turnId: string;
  tokenUsage: { total: TokenUsageBreakdown; last: TokenUsageBreakdown; modelContextWindow: number | null };
}
export interface TurnCompletedNotification {
  threadId: string;
  turn: Turn;
}
export interface ErrorNotification {
  error: TurnError;
  willRetry: boolean;
  threadId: string;
  turnId: string;
}
export interface ModelReroutedNotification {
  threadId: string;
  turnId: string;
  fromModel: string;
  toModel: string;
  reason: unknown;
}

/** Server request `item/tool/call`. */
export interface DynamicToolCallParams {
  threadId: string;
  turnId: string;
  callId: string;
  namespace: string | null;
  tool: string;
  arguments: unknown;
}
export interface DynamicToolCallResponse {
  contentItems: { type: 'inputText'; text: string }[];
  success: boolean;
}

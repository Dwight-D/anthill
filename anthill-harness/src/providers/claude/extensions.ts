import type { Tier } from '../../core/provider.ts';

/** Capabilities that exist only on Claude. The composition root may use them; the core never does. */
export interface ClaudeExtensions {
  /** Subscription assertion result from the most recent init (R§1). */
  accountInfo(): Promise<{ subscriptionType?: string; apiKeySource: string }>;
  /** Context probe via Query.getContextUsage (R§3); undefined when no query is live for the frame. */
  contextProbe(
    frameId: string,
  ): Promise<{ totalTokens: number; maxTokens: number; isAutoCompactEnabled: boolean } | undefined>;
  /** The context probe taken at the frame's system/init, before its first request; undefined when none was taken. */
  initProbe(
    frameId: string,
  ): { totalTokens: number; maxTokens: number; isAutoCompactEnabled: boolean } | undefined;
  /** Claude session ids created by this provider instance (for cleanup / diagnostics). */
  sessionIds(): string[];
  /** deleteSession() for each id (R§2). */
  deleteSessions(ids: string[]): Promise<void>;
}

export interface ClaudeProviderOptions {
  /** Tier to model alias: default {small:'haiku', medium:'sonnet', large:'opus'}. */
  tiers: Record<Tier, string>;
  /** pathToClaudeCodeExecutable (R§1). */
  cliPath?: string;
  /** MCP server name; tool names are mcp__<serverName>__<name>. */
  serverName: 'harness';
  /** Passed to tool handlers as ToolContext.runDir; may also be bound later (`bindRunDir`). */
  runDir?: () => string | undefined;
  /** Receives diagnostic messages (e.g. a failed anchor capture). */
  debug?: (message: string) => void;
}

import { ProviderIntegrityError } from '../../core/provider.ts';

/** Env vars removed so a stray key never takes precedence over the subscription login (R§1). */
export const SCRUBBED_ENV_KEYS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN'] as const;

/** Env vars set for every query: compaction, auto memory and claude.ai connectors off. */
export const FORCED_ENV: Readonly<Record<string, string>> = {
  DISABLE_COMPACT: '1',
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
};

/** `base` minus the credential vars, plus the forced vars (§9.6). */
export function scrubbedEnv(base: Record<string, string | undefined> = process.env): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...base };
  for (const k of SCRUBBED_ENV_KEYS) delete env[k];
  return { ...env, ...FORCED_ENV };
}

export const ALLOWED_API_KEY_SOURCES: readonly string[] = ['none', 'oauth', '/login managed key'];

export interface InitMessage {
  apiKeySource?: string;
  tools?: string[];
  mcp_servers?: { name: string }[];
}

export interface InitExpectation {
  /** The exact tool set `system/init.tools` must list (mapped built-ins plus mcp__harness__<name>). */
  tools: readonly string[];
  serverName: string;
}

/** Mismatches between a `system/init` message and the expectation; empty when it conforms. */
export function initProblems(init: InitMessage, expected: InitExpectation): string[] {
  const problems: string[] = [];
  if (init.apiKeySource === undefined || !ALLOWED_API_KEY_SOURCES.includes(init.apiKeySource)) {
    problems.push(`apiKeySource is ${JSON.stringify(init.apiKeySource)}, expected one of ${ALLOWED_API_KEY_SOURCES.join(', ')}`);
  }
  const have = [...(init.tools ?? [])].sort();
  const want = [...expected.tools].sort();
  if (have.length !== want.length || have.some((t, i) => t !== want[i])) {
    problems.push(`tools are [${have.join(', ')}], expected [${want.join(', ')}]`);
  }
  const servers = (init.mcp_servers ?? []).map((s) => s.name);
  if (servers.length !== 1 || servers[0] !== expected.serverName) {
    problems.push(`mcp_servers are [${servers.join(', ')}], expected only [${expected.serverName}]`);
  }
  return problems;
}

/** Throws ProviderIntegrityError naming each mismatching field and its values. */
export function assertInit(init: InitMessage, expected: InitExpectation): void {
  const p = initProblems(init, expected);
  if (p.length) throw new ProviderIntegrityError(`system/init check failed: ${p.join('; ')}`);
}

/** The subscription assertion (once per process): `subscriptionType` must be set (R§1). */
export function assertSubscription(info: { subscriptionType?: string }): void {
  if (!info.subscriptionType) {
    throw new ProviderIntegrityError('accountInfo().subscriptionType is not set: no subscription login is in use');
  }
}

/** Compaction must be off (R§3, R-open-9): it would rewrite the chain the harness forks from. */
export function assertAutoCompactOff(usage: { isAutoCompactEnabled: boolean }): void {
  if (usage.isAutoCompactEnabled !== false) {
    throw new ProviderIntegrityError('getContextUsage().isAutoCompactEnabled is not false: compaction is enabled');
  }
}

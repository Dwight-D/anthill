import { OPENAI_DEFAULT_OPTIONS, tierModels, type HarnessConfig } from '../config.ts';
import type { AgentProvider } from '../core/provider.ts';

/** The provider a config selects; thrown when it cannot be created. */
export class ProviderUnavailable extends Error {}

/** Module of the Claude adapter (loaded on demand: the SDK is imported only when it is used). */
const CLAUDE_MODULE = './claude/claude-provider.ts';
/** Module of the OpenAI adapter (Codex app-server; loaded on demand). */
const OPENAI_MODULE = './openai/openai-provider.ts';

/**
 * Creates the provider named by `config.provider`. `fake` is test-only and is given to
 * `buildHarness` directly (it needs scripts); `claude` loads the Claude adapter; `openai` loads the
 * OpenAI adapter (Codex app-server, HARNESS_SPEC §9a).
 */
export async function createProvider(config: HarnessConfig): Promise<AgentProvider> {
  if (config.provider === 'fake') {
    throw new ProviderUnavailable('provider "fake" is only available through buildHarness(config, {provider})');
  }
  if (config.provider === 'openai') {
    let om: { OpenAIProvider?: new (opts: unknown) => AgentProvider };
    try {
      om = (await import(OPENAI_MODULE)) as typeof om;
    } catch (e) {
      throw new ProviderUnavailable(`the OpenAI provider cannot be loaded: ${(e as Error).message}`);
    }
    if (!om.OpenAIProvider) throw new ProviderUnavailable('the OpenAI provider module has no OpenAIProvider export');
    return new om.OpenAIProvider({
      tiers: tierModels(config),
      ...(config.openai ?? OPENAI_DEFAULT_OPTIONS),
      maxToolResultTokens: config.budget.maxToolResultTokens,
      autoCompactTokenLimit: config.budget.cap * 4,
    });
  }
  let mod: { ClaudeProvider?: new (opts: unknown) => AgentProvider };
  try {
    mod = (await import(CLAUDE_MODULE)) as typeof mod;
  } catch (e) {
    throw new ProviderUnavailable(`the Claude provider cannot be loaded: ${(e as Error).message}`);
  }
  if (!mod.ClaudeProvider) throw new ProviderUnavailable('the Claude provider module has no ClaudeProvider export');
  return new mod.ClaudeProvider({
    tiers: config.tiers.claude,
    serverName: 'harness',
    ...(config.claude.cliPath ? { cliPath: config.claude.cliPath } : {}),
  });
}

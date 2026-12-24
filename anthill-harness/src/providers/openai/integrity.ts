import { ProviderIntegrityError } from '../../core/provider.ts';
import type { Account } from './protocol.ts';

export { SCRUBBED_ENV_KEYS } from './mapping.ts';

/** The app-server must be signed in with a ChatGPT account (no API key, §9a.2). */
export function assertChatGptAccount(account: Account | null | undefined): void {
  if (!account || account.type !== 'chatgpt') {
    const found = account ? `a "${account.type}" account` : 'no sign-in';
    throw new ProviderIntegrityError(
      `openai: Codex must be signed in with ChatGPT (found ${found}); run \`npx codex login\` from anthill-harness/`,
    );
  }
}

/** Harness threads must load no MCP servers from the user's Codex config (§9a.5). */
export function assertNoMcpServers(list: readonly { name: string }[]): void {
  if (list.length > 0) {
    throw new ProviderIntegrityError(
      `openai: Codex loaded MCP servers into a harness thread: ${list.map((s) => s.name).join(', ')}; remove them from ~/.codex/config.toml`,
    );
  }
}

/** The thread must run the requested model. */
export function assertModel(requested: string, actual: string | null | undefined): void {
  if (actual !== undefined && actual !== null && actual !== requested) {
    throw new ProviderIntegrityError(`openai: requested model "${requested}" but Codex runs "${actual}"`);
  }
}

// No-cost auth probe: starts an SDK query on a stream-input prompt that never yields a
// message (so no model request is sent), reads accountInfo (the init control response),
// prints JSON {apiKeySource, subscriptionType, source} and exits 0 only for apiKeySource 'none'.
import { query } from '@anthropic-ai/claude-agent-sdk';
import { scrubbedEnv } from '../src/providers/claude/integrity.ts';

const TIMEOUT_MS = 30_000;

async function* never(): AsyncGenerator<never> {
  await new Promise<never>(() => {});
}

const q = query({ prompt: never(), options: { env: scrubbedEnv(), persistSession: false } });
let code = 1;
try {
  const info = await Promise.race([
    q.accountInfo(),
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error('init timeout')), TIMEOUT_MS)),
  ]);
  // accountInfo omits apiKeySource for the subscription login; a present value other than 'none' is a key.
  const apiKeySource = info.apiKeySource ?? (info.subscriptionType ? 'none' : 'unknown');
  console.log(JSON.stringify({
    apiKeySource,
    reported: info.apiKeySource ?? null,
    tokenSource: info.tokenSource ?? null,
    subscriptionType: info.subscriptionType ?? null,
    apiProvider: info.apiProvider ?? null,
    source: 'sdk-init',
  }));
  code = apiKeySource === 'none' ? 0 : 1;
} catch (e) {
  console.log(JSON.stringify({ error: String(e instanceof Error ? e.message : e), source: 'sdk-init' }));
  code = 2;
} finally {
  try { q.close(); } catch { /* ignore */ }
}
process.exit(code);

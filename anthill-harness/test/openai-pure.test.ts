import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import {
  ALL_BUILTINS,
  ContinuationRejected,
  ProviderIntegrityError,
  READ_ONLY_BUILTINS,
  type ToolContext,
  type ToolDef,
} from '../src/core/provider.ts';
import { isThrottled } from '../src/core/engine/throttle.ts';
import {
  foldPrompt,
  isolationConfig,
  makeContinuation,
  mapUsage,
  parseContinuation,
  sandboxFor,
  sandboxPolicyFor,
  scrubbedEnv,
  SCRUBBED_ENV_KEYS,
  turnError,
} from '../src/providers/openai/mapping.ts';
import { dynamicToolSpecs, runDynamicTool } from '../src/providers/openai/tools.ts';
import {
  assertChatGptAccount,
  assertModel,
  assertNoMcpServers,
  SCRUBBED_ENV_KEYS as INTEGRITY_SCRUBBED,
} from '../src/providers/openai/integrity.ts';
import type { TokenUsageBreakdown } from '../src/providers/openai/protocol.ts';

const ctx: ToolContext = { runDir: '.', frameId: 'F-0001', signal: new AbortController().signal };
const noGuard = (_n: string, t: string): string => t;

function tool(over: Partial<ToolDef> = {}): ToolDef {
  return {
    name: 'echo',
    description: 'echo',
    schema: { msg: z.string() },
    endsFrame: false,
    handler: async (a) => ({ content: `got ${(a as { msg: string }).msg}` }),
    ...over,
  };
}

const breakdown = (o: Partial<TokenUsageBreakdown>): TokenUsageBreakdown => ({
  totalTokens: 0,
  inputTokens: 0,
  cachedInputTokens: 0,
  cacheWriteInputTokens: 0,
  outputTokens: 0,
  reasoningOutputTokens: 0,
  ...o,
});

// --- foldPrompt --------------------------------------------------------------------------------

test('foldPrompt joins the prefix texts and the append with the separator', () => {
  assert.equal(
    foldPrompt({
      prefix: [
        { role: 'user', text: 'A' },
        { role: 'assistant', text: 'B' },
      ],
      append: 'C',
    }),
    'A\n\n---\n\nB\n\n---\n\nC',
  );
  assert.equal(foldPrompt({ prefix: [], append: 'only' }), 'only');
});

// --- usage -------------------------------------------------------------------------------------

test('mapUsage: Codex input includes cached and cache-write tokens; they are split out', () => {
  const u = mapUsage(breakdown({ inputTokens: 100, cachedInputTokens: 40, cacheWriteInputTokens: 60, outputTokens: 10 }), 'turn-1', 1);
  assert.deepEqual(u, {
    type: 'usage',
    requestId: 'turn-1#1',
    inputTokens: 0,
    cacheReadTokens: 40,
    cacheWriteTokens: 60,
    outputTokens: 10,
    contextTokens: 110,
  });
});

test('mapUsage: uncached input stays input; input never goes negative', () => {
  const a = mapUsage(breakdown({ inputTokens: 500, cachedInputTokens: 100, cacheWriteInputTokens: 50, outputTokens: 7 }), 't', 3);
  assert.equal(a.inputTokens, 350);
  assert.equal(a.cacheReadTokens, 100);
  assert.equal(a.cacheWriteTokens, 50);
  assert.equal(a.outputTokens, 7);
  assert.equal(a.contextTokens, 350 + 100 + 50 + 7);
  const b = mapUsage(breakdown({ inputTokens: 10, cachedInputTokens: 40, cacheWriteInputTokens: 0, outputTokens: 1 }), 't', 1);
  assert.equal(b.inputTokens, 0);
});

test('mapUsage: request ids are unique per turn and per request', () => {
  const ids = [
    mapUsage(breakdown({}), 'turn-1', 1).requestId,
    mapUsage(breakdown({}), 'turn-1', 2).requestId,
    mapUsage(breakdown({}), 'turn-2', 1).requestId,
  ];
  assert.equal(new Set(ids).size, 3);
  assert.equal(ids[1], 'turn-1#2');
});

// --- continuation ------------------------------------------------------------------------------

test('continuation round trip', () => {
  const a = { threadId: 'th-1', turnId: 'tu-1', tools: ['state', 'answer'] };
  const c = makeContinuation(a);
  assert.equal(c.provider, 'openai');
  assert.deepEqual(c.opaque, a);
  assert.deepEqual(parseContinuation(JSON.parse(JSON.stringify(c))), a);
});

test('parseContinuation rejects a foreign provider', () => {
  assert.throws(
    () => parseContinuation({ provider: 'claude', opaque: { threadId: 'a', turnId: 'b', tools: [] } }),
    ContinuationRejected,
  );
});

test('parseContinuation rejects malformed tokens', () => {
  const bad: unknown[] = [
    null,
    'x',
    42,
    {},
    { threadId: 'a', tools: [] },
    { turnId: 'b', tools: [] },
    { threadId: 1, turnId: 'b', tools: [] },
    { threadId: 'a', turnId: 'b' },
    { threadId: 'a', turnId: 'b', tools: 'state' },
    { threadId: 'a', turnId: 'b', tools: [1, 2] },
  ];
  for (const opaque of bad) {
    assert.throws(() => parseContinuation({ provider: 'openai', opaque }), ContinuationRejected, JSON.stringify(opaque));
  }
});

// --- sandbox and isolation ---------------------------------------------------------------------

test('sandboxFor: read-only without write or edit, workspace-write with either', () => {
  assert.equal(sandboxFor(READ_ONLY_BUILTINS), 'read-only');
  assert.equal(sandboxFor([]), 'read-only');
  assert.equal(sandboxFor(ALL_BUILTINS), 'workspace-write');
  assert.equal(sandboxFor(['read', 'edit']), 'workspace-write');
  assert.equal(sandboxFor(['write']), 'workspace-write');
});

test('sandboxPolicyFor: readOnly or workspaceWrite rooted at the cwd, with the network flag', () => {
  assert.deepEqual(sandboxPolicyFor(READ_ONLY_BUILTINS, '/work', false), { type: 'readOnly', networkAccess: false });
  assert.deepEqual(sandboxPolicyFor(ALL_BUILTINS, '/work', true), {
    type: 'workspaceWrite',
    writableRoots: ['/work'],
    networkAccess: true,
    excludeTmpdirEnvVar: false,
    excludeSlashTmp: false,
  });
});

test('isolationConfig turns off project docs, web search and the extra features, and sets the limits', () => {
  assert.deepEqual(isolationConfig({ maxToolResultTokens: 20000, autoCompactTokenLimit: 1200000 }), {
    project_doc_max_bytes: 0,
    web_search: 'disabled',
    features: { multi_agent: false, apps: false, memories: false, plugins: false },
    tool_output_token_limit: 20000,
    model_auto_compact_token_limit: 1200000,
  });
});

test('scrubbedEnv drops the three API-key variables without touching the input', () => {
  assert.deepEqual([...SCRUBBED_ENV_KEYS].sort(), ['CODEX_ACCESS_TOKEN', 'CODEX_API_KEY', 'OPENAI_API_KEY']);
  assert.deepEqual([...INTEGRITY_SCRUBBED].sort(), [...SCRUBBED_ENV_KEYS].sort());
  const base = { CODEX_API_KEY: 'a', CODEX_ACCESS_TOKEN: 'b', OPENAI_API_KEY: 'c', PATH: '/bin', HOME: '/h' };
  const env = scrubbedEnv(base);
  for (const k of SCRUBBED_ENV_KEYS) assert.equal(k in env, false, k);
  assert.equal(env.PATH, '/bin');
  assert.equal(env.HOME, '/h');
  assert.equal(base.OPENAI_API_KEY, 'c');
});

// --- turn errors -------------------------------------------------------------------------------

test('turnError: a usage limit reads as throttled', () => {
  const t = turnError({ error: { message: 'You have hit your plan limit', codexErrorInfo: 'usageLimitExceeded', additionalDetails: null } });
  assert.match(t, /^usage limit: /);
  assert.match(t, /You have hit your plan limit/);
  assert.equal(isThrottled({ reason: 'error', error: t }), true);
});

test('turnError: message and details joined; other named infos prefix; null error', () => {
  const d = turnError({ error: { message: 'boom', codexErrorInfo: null, additionalDetails: 'more' } });
  assert.equal(d, 'boom: more');
  assert.match(turnError({ error: { message: 'slow down', codexErrorInfo: 'rateLimitExceeded' } }), /^rate limit: slow down/);
  assert.match(turnError({ error: { message: 'busy', codexErrorInfo: 'serverOverloaded' } }), /^overloaded: busy/);
  assert.equal(turnError({ error: { message: 'plain', codexErrorInfo: 'other' } }), 'plain');
  assert.match(turnError({ error: { message: 'x', codexErrorInfo: 'contextWindowExceeded' } }), /^contextWindowExceeded: x/);
  assert.equal(turnError({ error: null }), 'turn failed');
});

// --- dynamic tools -----------------------------------------------------------------------------

test('dynamicToolSpecs: one function spec per tool with the JSON schema of its arguments', () => {
  const specs = dynamicToolSpecs([tool(), tool({ name: 'other', description: 'd2' })]);
  assert.equal(specs.length, 2);
  assert.deepEqual(specs[0], {
    type: 'function',
    name: 'echo',
    description: 'echo',
    inputSchema: z.toJSONSchema(z.object({ msg: z.string() })),
  });
  assert.equal(specs[1]!.name, 'other');
  assert.equal(specs[1]!.description, 'd2');
});

test('runDynamicTool returns the handler output through the guard', async () => {
  const state = { endFrame: false };
  const r = await runDynamicTool(tool(), { msg: 'a' }, ctx, state, (_n, t) => t.toUpperCase());
  assert.deepEqual(r, { text: 'GOT A', isError: false, endFrame: false });
  assert.equal(state.endFrame, false);
});

test('runDynamicTool: invalid arguments are an error naming the tool and the field', async () => {
  let ran = 0;
  const t = tool({ handler: async () => (ran++, { content: 'x' }) });
  const r = await runDynamicTool(t, { msg: 5 }, ctx, { endFrame: false }, noGuard);
  assert.equal(r.isError, true);
  assert.equal(r.endFrame, false);
  assert.match(r.text, /invalid arguments for echo/);
  assert.match(r.text, /msg/);
  assert.equal(ran, 0);
});

test('runDynamicTool: a handler throw is an error with its message', async () => {
  const r = await runDynamicTool(
    tool({ handler: async () => Promise.reject(new Error('kaput')) }),
    { msg: 'a' },
    ctx,
    { endFrame: false },
    noGuard,
  );
  assert.equal(r.isError, true);
  assert.match(r.text, /tool echo failed: .*kaput/);
});

test('runDynamicTool: a domain isError passes through and does not end the frame', async () => {
  const state = { endFrame: false };
  const r = await runDynamicTool(
    tool({ endsFrame: true, handler: async () => ({ content: 'refused: state first', isError: true }) }),
    { msg: 'a' },
    ctx,
    state,
    noGuard,
  );
  assert.equal(r.isError, true);
  assert.equal(r.endFrame, false);
  assert.match(r.text, /refused: state first/);
  assert.equal(state.endFrame, false);
});

test('runDynamicTool: a frame-ending success sets the flag; a second ending call is refused without running', async () => {
  const state = { endFrame: false };
  let ran = 0;
  const ender = tool({
    name: 'end',
    endsFrame: true,
    handler: async () => {
      ran++;
      return { content: 'ok' };
    },
  });
  const first = await runDynamicTool(ender, { msg: 'a' }, ctx, state, noGuard);
  assert.deepEqual(first, { text: 'ok', isError: false, endFrame: true });
  assert.equal(state.endFrame, true);
  const second = await runDynamicTool(ender, { msg: 'a' }, ctx, state, noGuard);
  assert.equal(second.isError, true);
  assert.equal(second.endFrame, false);
  assert.match(second.text, /frame already ending/);
  assert.equal(ran, 1);
});

test('runDynamicTool: endFrame on the result overrides endsFrame', async () => {
  const state = { endFrame: false };
  const r = await runDynamicTool(tool({ handler: async () => ({ content: 'yes', endFrame: true }) }), { msg: 'a' }, ctx, state, noGuard);
  assert.equal(r.endFrame, true);
  assert.equal(state.endFrame, true);
  const s2 = { endFrame: false };
  const r2 = await runDynamicTool(
    tool({ endsFrame: true, handler: async () => ({ content: 'no end', endFrame: false }) }),
    { msg: 'a' },
    ctx,
    s2,
    noGuard,
  );
  assert.equal(r2.endFrame, false);
  assert.equal(s2.endFrame, false);
});

// --- integrity ---------------------------------------------------------------------------------

test('assertChatGptAccount: chatgpt passes; apiKey, null and undefined throw naming the login', () => {
  assert.doesNotThrow(() => assertChatGptAccount({ type: 'chatgpt', email: null, planType: 'plus' }));
  for (const bad of [{ type: 'apiKey' }, null, undefined]) {
    assert.throws(
      () => assertChatGptAccount(bad),
      (e: unknown) => e instanceof ProviderIntegrityError && /npx codex login/.test(e.message),
      JSON.stringify(bad),
    );
  }
});

test('assertNoMcpServers: empty passes; a listed server throws naming it', () => {
  assert.doesNotThrow(() => assertNoMcpServers([]));
  assert.throws(
    () => assertNoMcpServers([{ name: 'my-server' }]),
    (e: unknown) => e instanceof ProviderIntegrityError && /my-server/.test(e.message),
  );
});

test('assertModel: equal or absent passes; a different model throws', () => {
  assert.doesNotThrow(() => assertModel('gpt-6.2-sol', 'gpt-6.2-sol'));
  assert.doesNotThrow(() => assertModel('gpt-6.2-sol', null));
  assert.doesNotThrow(() => assertModel('gpt-6.2-sol', undefined));
  assert.throws(() => assertModel('gpt-6.2-sol', 'gpt-6.1-terra'), ProviderIntegrityError);
});

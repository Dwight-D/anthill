import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { ProviderIntegrityError, type FrameRequest, type ToolContext, type ToolDef } from '../src/core/provider.ts';
import {
  buildQueryOptions,
  expectedToolNames,
  fromClaudeName,
  mcpToolName,
  toClaudeName,
} from '../src/providers/claude/options.ts';
import { EventMapper } from '../src/providers/claude/events.ts';
import {
  assertAutoCompactOff,
  assertInit,
  assertSubscription,
  initProblems,
  scrubbedEnv,
  FORCED_ENV,
  SCRUBBED_ENV_KEYS,
} from '../src/providers/claude/integrity.ts';
import { buildHooks, endFrameGuardHook, outputGuardHook, responseText } from '../src/providers/claude/hooks.ts';
import { buildHarnessServer, runToolDef } from '../src/providers/claude/mcp-tools.ts';

const ctx: ToolContext = { runDir: '.', frameId: 'F-0001', signal: new AbortController().signal };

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

function req(over: Partial<FrameRequest> = {}): FrameRequest {
  return {
    frameId: 'F-0001',
    system: 'SYS',
    model: 'medium',
    cwd: '/work',
    tools: [tool()],
    builtins: ['read', 'shell'],
    prefix: [],
    append: 'hi',
    maxTurns: 7,
    outputGuard: (_n, t) => t,
    ...over,
  };
}

const tiers = { small: 'haiku', medium: 'sonnet', large: 'opus' } as const;
const noGuard = (_n: string, t: string): string => t;

// --- names -------------------------------------------------------------------------------------

test('builtin names map to Claude names and back', () => {
  assert.equal(toClaudeName('shell'), 'Bash');
  assert.equal(toClaudeName('read'), 'Read');
  assert.equal(fromClaudeName('Bash'), 'shell');
  assert.equal(fromClaudeName('Grep'), 'grep');
  assert.equal(fromClaudeName('WebFetch'), undefined);
  assert.equal(mcpToolName('harness', 'delegate'), 'mcp__harness__delegate');
});

test('expectedToolNames lists mapped builtins then mcp tools', () => {
  assert.deepEqual(expectedToolNames(req(), 'harness'), ['Read', 'Bash', 'mcp__harness__echo']);
});

// --- options -----------------------------------------------------------------------------------

function opts(over: Record<string, unknown> = {}) {
  const state = { endFrame: false };
  const server = buildHarnessServer({ serverName: 'harness', tools: [tool()], ctx, state, guard: noGuard });
  const hooks = buildHooks({ guard: noGuard, state, builtins: ['read', 'shell'], endingTools: [] });
  return buildQueryOptions({
    req: req(),
    opts: { tiers: { ...tiers }, serverName: 'harness' },
    server,
    hooks,
    abortController: new AbortController(),
    env: { PATH: '/bin', ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't', CLAUDE_CODE_OAUTH_TOKEN: 'o' },
    ...over,
  });
}

test('buildQueryOptions applies the isolation options', () => {
  const o = opts();
  assert.equal(o.model, 'sonnet');
  assert.equal(o.cwd, '/work');
  assert.deepEqual(o.settingSources, []);
  assert.deepEqual(o.skills, []);
  assert.equal(o.strictMcpConfig, true);
  assert.equal(o.maxTurns, 7);
  assert.deepEqual(o.tools, ['Read', 'Bash']);
  assert.deepEqual(o.allowedTools, ['Read', 'Bash', 'mcp__harness__*']);
  assert.deepEqual(o.systemPrompt, { type: 'custom', prompt: 'SYS', snapshot: true });
  assert.deepEqual(Object.keys(o.mcpServers ?? {}), ['harness']);
  assert.deepEqual(o.toolAliases, {
    TodoWrite: 'mcp__harness__task_create',
    Agent: 'mcp__harness__delegate',
  });
  assert.equal('resume' in o, false);
});

test('buildQueryOptions scrubs credentials and forces the safety env', () => {
  const env = opts().env ?? {};
  for (const k of SCRUBBED_ENV_KEYS) assert.equal(k in env, false, k);
  assert.equal(env.PATH, '/bin');
  for (const [k, v] of Object.entries(FORCED_ENV)) assert.equal(env[k], v);
});

test('buildQueryOptions forks from the anchor when given', () => {
  const o = opts({ anchor: { sessionId: 'S1', uuid: 'U1' } });
  assert.equal(o.resume, 'S1');
  assert.equal(o.resumeSessionAt, 'U1');
  assert.equal(o.forkSession, true);
});

test('buildQueryOptions maps the tier to the model and sets cliPath', () => {
  const o = opts({
    req: req({ model: 'large' }),
    opts: { tiers: { ...tiers }, serverName: 'harness', cliPath: '/usr/bin/claude' },
  });
  assert.equal(o.model, 'opus');
  assert.equal(o.pathToClaudeCodeExecutable, '/usr/bin/claude');
});

test('scrubbedEnv removes credentials without touching the input', () => {
  const base = { ANTHROPIC_API_KEY: 'k', X: '1' };
  const env = scrubbedEnv(base);
  assert.equal('ANTHROPIC_API_KEY' in env, false);
  assert.equal(env.X, '1');
  assert.equal(base.ANTHROPIC_API_KEY, 'k');
});

// --- events ------------------------------------------------------------------------------------

const assistant = (id: string, content: unknown[], usage?: unknown, extra: Record<string, unknown> = {}) => ({
  type: 'assistant',
  session_id: 'S1',
  parent_tool_use_id: null,
  message: { id, content, ...(usage ? { usage } : {}) },
  ...extra,
});
const usage = { input_tokens: 10, cache_read_input_tokens: 100, cache_creation_input_tokens: 5, output_tokens: 3 };

test('EventMapper maps text, tool_call (builtin and mcp), tool_result and usage', () => {
  const m = new EventMapper(() => false);
  const a = m.map(
    assistant(
      'req_1',
      [
        { type: 'text', text: 'hello' },
        { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } },
        { type: 'tool_use', id: 't2', name: 'mcp__harness__echo', input: { msg: 'x' } },
      ],
      usage,
    ),
  );
  assert.deepEqual(a.events, [
    { type: 'text', text: 'hello' },
    { type: 'tool_call', id: 't1', name: 'shell', builtin: 'shell', input: { command: 'ls' } },
    { type: 'tool_call', id: 't2', name: 'echo', input: { msg: 'x' } },
    {
      type: 'usage',
      requestId: 'req_1',
      inputTokens: 10,
      cacheReadTokens: 100,
      cacheWriteTokens: 5,
      outputTokens: 3,
      contextTokens: 118,
    },
  ]);
  assert.equal(m.sessionId, 'S1');
  const u = m.map({
    type: 'user',
    parent_tool_use_id: null,
    message: {
      content: [
        { type: 'tool_result', tool_use_id: 't1', content: 'abcd' },
        { type: 'tool_result', tool_use_id: 't2', content: [{ type: 'text', text: 'xy' }], is_error: true },
      ],
    },
  });
  assert.deepEqual(u.events, [
    { type: 'tool_result', id: 't1', name: 'shell', chars: 4, isError: false },
    { type: 'tool_result', id: 't2', name: 'echo', chars: 2, isError: true },
  ]);
});

test('EventMapper emits usage once per request id', () => {
  const m = new EventMapper(() => false);
  const first = m.map(assistant('req_1', [{ type: 'text', text: 'a' }], usage));
  const second = m.map(assistant('req_1', [{ type: 'tool_use', id: 't', name: 'Read', input: {} }], usage));
  assert.equal(first.events.filter((e) => e.type === 'usage').length, 1);
  assert.equal(second.events.filter((e) => e.type === 'usage').length, 0);
  assert.equal(second.events.filter((e) => e.type === 'tool_call').length, 1);
});

test('EventMapper excludes subagent messages', () => {
  const m = new EventMapper(() => false);
  const out = m.map(assistant('req_9', [{ type: 'text', text: 'sub' }], usage, { parent_tool_use_id: 'toolu_x' }));
  assert.deepEqual(out.events, []);
  const u = m.map({
    type: 'user',
    parent_tool_use_id: 'toolu_x',
    message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'r' }] },
  });
  assert.deepEqual(u.events, []);
});

test('EventMapper ignores non-object and unknown messages', () => {
  const m = new EventMapper(() => false);
  assert.deepEqual(m.map(null).events, []);
  assert.deepEqual(m.map('x').events, []);
  assert.deepEqual(m.map({ type: 'stream_event' }).events, []);
});

test('EventMapper result: end_turn, end_frame, max_turns, api error', () => {
  let ending = false;
  const m = new EventMapper(() => ending);
  assert.equal(m.map({ type: 'result', subtype: 'success', session_id: 'S1' }).result?.reason, 'end_turn');
  ending = true;
  const ef = m.map({ type: 'result', subtype: 'success', session_id: 'S1' }).result;
  assert.equal(ef?.reason, 'end_frame');
  assert.equal(ef?.sessionId, 'S1');
  assert.equal(m.map({ type: 'result', subtype: 'error_max_turns' }).result?.reason, 'max_turns');
  const err = m.map({ type: 'result', subtype: 'success', is_error: true, result: 'boom' }).result;
  assert.equal(err?.reason, 'error');
  assert.equal(err?.error, 'boom');
  assert.equal(err?.rejected, false);
});

test('EventMapper result: resume refusal is rejected', () => {
  const m = new EventMapper(() => false);
  const r = m.map({
    type: 'result',
    subtype: 'error_during_execution',
    errors: ['Resume rejected: session mismatch'],
  }).result;
  assert.equal(r?.reason, 'error');
  assert.equal(r?.rejected, true);
  const other = m.map({ type: 'result', subtype: 'error_during_execution', errors: ['disk full'] }).result;
  assert.equal(other?.rejected, false);
  assert.match(other?.error ?? '', /disk full/);
});

// --- init check --------------------------------------------------------------------------------

const expected = { tools: ['Read', 'mcp__harness__echo'], serverName: 'harness' };
const goodInit = { apiKeySource: 'none', tools: ['mcp__harness__echo', 'Read'], mcp_servers: [{ name: 'harness' }] };

test('init check accepts a conforming system/init', () => {
  assert.deepEqual(initProblems(goodInit, expected), []);
  assert.doesNotThrow(() => assertInit(goodInit, expected));
  assert.doesNotThrow(() => assertInit({ ...goodInit, apiKeySource: 'oauth' }, expected));
});

test('init check rejects an unexpected tool set', () => {
  const bad = { ...goodInit, tools: [...goodInit.tools, 'WebFetch'] };
  assert.equal(initProblems(bad, expected).length, 1);
  assert.throws(() => assertInit(bad, expected), ProviderIntegrityError);
});

test('init check rejects a wrong MCP server list', () => {
  assert.throws(() => assertInit({ ...goodInit, mcp_servers: [{ name: 'harness' }, { name: 'other' }] }, expected), ProviderIntegrityError);
  assert.throws(() => assertInit({ ...goodInit, mcp_servers: [] }, expected), ProviderIntegrityError);
});

test('init check rejects an API-key source', () => {
  assert.throws(() => assertInit({ ...goodInit, apiKeySource: 'ANTHROPIC_API_KEY' }, expected), ProviderIntegrityError);
  assert.throws(() => assertInit({ ...goodInit, apiKeySource: undefined }, expected), ProviderIntegrityError);
});

test('subscription and auto-compact assertions', () => {
  assert.doesNotThrow(() => assertSubscription({ subscriptionType: 'max' }));
  assert.throws(() => assertSubscription({}), ProviderIntegrityError);
  assert.doesNotThrow(() => assertAutoCompactOff({ isAutoCompactEnabled: false }));
  assert.throws(() => assertAutoCompactOff({ isAutoCompactEnabled: true }), ProviderIntegrityError);
});

// --- hooks -------------------------------------------------------------------------------------

test('responseText flattens strings, text content blocks and other values', () => {
  assert.equal(responseText('abc'), 'abc');
  assert.equal(responseText(undefined), '');
  assert.equal(responseText(null), '');
  assert.equal(responseText({ content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }), 'a\nb');
  assert.equal(responseText({ k: 1 }), '{"k":1}');
});

const postInput = (tool_name: string, tool_response: unknown) =>
  ({ hook_event_name: 'PostToolUse', tool_name, tool_response }) as never;
const hookArgs = [undefined, { signal: new AbortController().signal }] as const;

test('outputGuardHook replaces output only when the guard changes it', async () => {
  const hook = outputGuardHook((_n, t) => (t.length > 3 ? 'SPILLED' : t));
  assert.deepEqual(await hook(postInput('Read', 'ab'), ...hookArgs), {});
  const out = (await hook(postInput('Read', 'abcdef'), ...hookArgs)) as {
    hookSpecificOutput?: { hookEventName: string; updatedToolOutput: string };
  };
  assert.equal(out.hookSpecificOutput?.hookEventName, 'PostToolUse');
  assert.equal(out.hookSpecificOutput?.updatedToolOutput, 'SPILLED');
});

test('endFrameGuardHook stops the run only while endFrame is set', async () => {
  const state = { endFrame: false };
  const hook = endFrameGuardHook(state);
  assert.deepEqual(await hook(postInput('x', ''), ...hookArgs), {});
  state.endFrame = true;
  assert.deepEqual(await hook(postInput('x', ''), ...hookArgs), { continue: false });
});

test('buildHooks builds matchers for builtins and ending tools', () => {
  const state = { endFrame: false };
  const h = buildHooks({ guard: noGuard, state, builtins: ['read', 'shell'], endingTools: ['mcp__harness__end'] });
  assert.equal(h.PostToolUse.length, 2);
  const [b, e] = h.PostToolUse;
  assert.ok(new RegExp(b!.matcher!).test('Bash'));
  assert.ok(new RegExp(b!.matcher!).test('Read'));
  assert.ok(!new RegExp(b!.matcher!).test('Write'));
  assert.ok(new RegExp(e!.matcher!).test('mcp__harness__end'));
  assert.ok(!new RegExp(e!.matcher!).test('mcp__harness__endx'));
  assert.equal(buildHooks({ guard: noGuard, state, builtins: [], endingTools: [] }).PostToolUse.length, 0);
});

// --- mcp tools ---------------------------------------------------------------------------------

test('runToolDef returns handler output through the guard', async () => {
  const state = { endFrame: false };
  const r = await runToolDef(tool(), { msg: 'a' }, ctx, state, (_n, t) => t.toUpperCase());
  assert.deepEqual(r.content, [{ type: 'text', text: 'GOT A' }]);
  assert.equal(r.isError, undefined);
  assert.equal(state.endFrame, false);
});

test('runToolDef reports invalid arguments and handler failures as errors', async () => {
  const state = { endFrame: false };
  const bad = await runToolDef(tool(), { msg: 5 }, ctx, state, noGuard);
  assert.equal(bad.isError, true);
  assert.match(bad.content[0]!.text, /invalid arguments for echo/);
  const boom = await runToolDef(
    tool({ handler: async () => Promise.reject(new Error('kaput')) }),
    { msg: 'a' },
    ctx,
    state,
    noGuard,
  );
  assert.equal(boom.isError, true);
  assert.match(boom.content[0]!.text, /kaput/);
});

test('runToolDef marks a frame-ending success once and rejects a second ending call', async () => {
  const state = { endFrame: false };
  const ender = tool({ name: 'end', endsFrame: true });
  const first = await runToolDef(ender, { msg: 'a' }, ctx, state, noGuard);
  assert.equal(state.endFrame, true);
  assert.equal(first._meta?.['claude/endTurn'], true);
  const second = await runToolDef(ender, { msg: 'a' }, ctx, state, noGuard);
  assert.equal(second.isError, true);
  assert.match(second.content[0]!.text, /frame already ending/);
});

test('runToolDef: an erroring ending tool does not end the frame; endFrame override applies', async () => {
  const state = { endFrame: false };
  const failing = tool({ endsFrame: true, handler: async () => ({ content: 'no', isError: true }) });
  const r = await runToolDef(failing, { msg: 'a' }, ctx, state, noGuard);
  assert.equal(r.isError, true);
  assert.equal(state.endFrame, false);
  const forced = tool({ handler: async () => ({ content: 'yes', endFrame: true }) });
  const r2 = await runToolDef(forced, { msg: 'a' }, ctx, state, noGuard);
  assert.equal(state.endFrame, true);
  assert.equal(r2._meta?.['claude/endTurn'], true);
});

test('harness server and its tools are alwaysLoad (never deferred by tool search)', () => {
  const state = { endFrame: false };
  const server = buildHarnessServer({
    serverName: 'harness',
    tools: [tool(), tool({ name: 'other' })],
    ctx,
    state,
    guard: noGuard,
  }) as unknown as {
    type: string;
    name: string;
    alwaysLoad?: boolean;
    instance: { _registeredTools?: Record<string, { _meta?: Record<string, unknown> }> };
  };
  assert.equal(server.type, 'sdk');
  assert.equal(server.name, 'harness');
  assert.equal(server.alwaysLoad, true);
  const registered = server.instance._registeredTools;
  assert.ok(registered, 'server instance exposes registered tools');
  assert.deepEqual(Object.keys(registered).sort(), ['echo', 'other']);
  for (const t of Object.values(registered)) assert.equal(t._meta?.['anthropic/alwaysLoad'], true);
});

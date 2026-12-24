import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import {
  ContinuationRejected,
  ProviderIntegrityError,
  type AgentEvent,
  type Continuation,
  type FrameRequest,
  type FrameRun,
  type ToolContext,
  type ToolDef,
} from '../src/core/provider.ts';
import { OPENAI_DEFAULT_TIERS } from '../src/config.ts';
import { isThrottled } from '../src/core/engine/throttle.ts';
import { OpenAIProvider } from '../src/providers/openai/openai-provider.ts';
import { JsonRpcError } from '../src/providers/openai/transport.ts';
import type { DynamicToolCallResponse } from '../src/providers/openai/protocol.ts';
import { FakeAppServer, type FakeAppServerOptions, type FakeScript, type FakeTurn } from './openai-fake-app-server.ts';

type Done = Extract<AgentEvent, { type: 'done' }>;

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
const ender = (over: Partial<ToolDef> = {}): ToolDef => tool({ name: 'ender', endsFrame: true, handler: async () => ({ content: 'ended' }), ...over });

function req(over: Partial<FrameRequest> = {}): FrameRequest {
  return {
    frameId: 'F-0001',
    system: 'SYS',
    model: 'medium',
    cwd: '/work',
    tools: [tool(), ender()],
    builtins: ['read', 'shell'],
    prefix: [],
    append: 'hi',
    maxTurns: 50,
    outputGuard: (_n, t) => t,
    ...over,
  };
}

const usage = (inputTokens = 100, outputTokens = 10, cachedInputTokens = 0, cacheWriteInputTokens = 0) => ({
  inputTokens,
  outputTokens,
  cachedInputTokens,
  cacheWriteInputTokens,
});

function setup(script: FakeScript, fakeOpts: Partial<FakeAppServerOptions> = {}, provOpts: Record<string, unknown> = {}) {
  const fake = new FakeAppServer({ script, ...fakeOpts });
  const debug: string[] = [];
  const provider = new OpenAIProvider({
    tiers: { ...OPENAI_DEFAULT_TIERS },
    networkAccess: false,
    maxToolResultTokens: 20000,
    autoCompactTokenLimit: 1_200_000,
    transport: async () => fake,
    runDir: () => '/run',
    debug: (m) => void debug.push(m),
    ...provOpts,
  });
  return { fake, provider, debug };
}

async function collect(run: FrameRun): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];
  for await (const e of run) out.push(e);
  return out;
}

/** Collects and checks rule 4.1.6: exactly one done, and it is last. */
async function finish(run: FrameRun): Promise<{ events: AgentEvent[]; done: Done }> {
  const events = await collect(run);
  const dones = events.filter((e) => e.type === 'done');
  assert.equal(dones.length, 1, `exactly one done: ${JSON.stringify(events)}`);
  assert.equal(events.at(-1)!.type, 'done', 'done is last');
  return { events, done: events.at(-1) as Done };
}

/** Iterates a run that must throw `cls`; returns the events seen before the throw. */
async function expectThrow(run: FrameRun, cls: new (...a: never[]) => Error, msg?: RegExp): Promise<AgentEvent[]> {
  const seen: AgentEvent[] = [];
  await assert.rejects(
    (async () => {
      for await (const e of run) seen.push(e);
    })(),
    (e: unknown) => e instanceof cls && (!msg || msg.test((e as Error).message)),
  );
  assert.equal(seen.filter((e) => e.type === 'done').length, 0, 'no done when the run throws');
  return seen;
}

const answerText = (a: DynamicToolCallResponse | undefined): string => a?.contentItems.map((c) => c.text).join('') ?? '';

// --- session and thread start ------------------------------------------------------------------

test('first run: initialize, initialized, account/read, thread/start with tools, MCP list, then turn/start with the folded prompt', async () => {
  const { fake, provider } = setup(() => [{ text: 'done here', usage: usage() }]);
  const { done, events } = await finish(
    provider.runFrame(req({ prefix: [{ role: 'user', text: 'P1' }], append: 'A1', builtins: ['read', 'edit', 'shell'] })),
  );
  assert.equal(done.reason, 'end_turn');
  const methods = fake.requests.map((r) => r.method);
  assert.equal(methods[0], 'initialize');
  const init = fake.requestsOf('initialize')[0]!;
  assert.equal((init.capabilities as { experimentalApi: boolean }).experimentalApi, true);
  assert.ok(fake.notifies.some((n) => n.method === 'initialized'));
  assert.ok(methods.indexOf('account/read') < methods.indexOf('thread/start'));
  assert.ok(methods.indexOf('thread/start') < methods.indexOf('mcpServerStatus/list'));
  assert.ok(methods.indexOf('mcpServerStatus/list') < methods.indexOf('turn/start'));
  const ts = fake.requestsOf('thread/start')[0]!;
  assert.equal(ts.baseInstructions, 'SYS');
  assert.equal(ts.model, OPENAI_DEFAULT_TIERS.medium);
  assert.equal(ts.cwd, '/work');
  assert.equal(ts.approvalPolicy, 'never');
  assert.equal(ts.sandbox, 'workspace-write');
  assert.deepEqual(
    (ts.dynamicTools as { name: string }[]).map((t) => t.name),
    ['echo', 'ender'],
  );
  const turn = fake.requestsOf('turn/start')[0]!;
  const input = turn.input as { type: string; text: string }[];
  assert.equal(input.length, 1);
  assert.equal(input[0]!.type, 'text');
  assert.equal(input[0]!.text, 'P1\n\n---\n\nA1');
  assert.equal(turn.model, OPENAI_DEFAULT_TIERS.medium);
  assert.equal(turn.approvalPolicy, 'never');
  assert.equal((turn.sandboxPolicy as { type: string }).type, 'workspaceWrite');
  assert.ok(events.some((e) => e.type === 'text' && e.text === 'done here'));
  await provider.close();
});

test('the session opens once and the MCP list is checked once per provider', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }]);
  await finish(provider.runFrame(req()));
  await finish(provider.runFrame(req({ frameId: 'F-0002' })));
  assert.equal(fake.requestsOf('initialize').length, 1);
  assert.equal(fake.requestsOf('account/read').length, 1);
  assert.equal(fake.requestsOf('mcpServerStatus/list').length, 1);
  assert.equal(fake.requestsOf('thread/start').length, 2);
  await provider.close();
});

test('provider id and capabilities', () => {
  const { provider } = setup(() => []);
  assert.equal(provider.id, 'openai');
  assert.deepEqual(provider.capabilities, { nativeContinuation: true, promptCache: true, steer: true });
});

// --- harness tools -----------------------------------------------------------------------------

test('a harness tool call reaches the handler; tool_call and tool_result are emitted; the reply carries the text', async () => {
  const seen: { args: unknown; ctx: ToolContext }[] = [];
  const echo = tool({
    handler: async (a, c) => {
      seen.push({ args: a, ctx: c });
      return { content: `got ${(a as { msg: string }).msg}` };
    },
  });
  let answers: DynamicToolCallResponse[] = [];
  const { provider } = setup((turn) => {
    answers = turn.answers;
    return [{ usage: usage(), calls: [{ tool: 'echo', arguments: { msg: 'hello' } }] }];
  });
  const { events, done } = await finish(provider.runFrame(req({ tools: [echo, ender()] })));
  assert.equal(done.reason, 'end_turn');
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0]!.args, { msg: 'hello' });
  assert.equal(seen[0]!.ctx.frameId, 'F-0001');
  assert.equal(seen[0]!.ctx.runDir, '/run');
  assert.equal(answers.length, 1);
  assert.equal(answers[0]!.success, true);
  assert.deepEqual(answers[0]!.contentItems, [{ type: 'inputText', text: 'got hello' }]);
  const call = events.find((e) => e.type === 'tool_call' && e.name === 'echo');
  assert.ok(call, 'tool_call emitted');
  assert.deepEqual((call as { input: unknown }).input, { msg: 'hello' });
  const result = events.find((e) => e.type === 'tool_result' && e.name === 'echo') as { id: string; isError: boolean } | undefined;
  assert.ok(result, 'tool_result emitted');
  assert.equal(result.isError, false);
  assert.equal(result.id, (call as { id: string }).id);
  assert.ok(events.indexOf(call) < events.indexOf(result as AgentEvent));
  await provider.close();
});

test('bindRunDir supplies ToolContext.runDir', async () => {
  let runDir = '';
  const echo = tool({
    handler: async (_a, c) => {
      runDir = c.runDir;
      return { content: 'x' };
    },
  });
  const { provider } = setup(() => [{ usage: usage(), calls: [{ tool: 'echo', arguments: { msg: 'a' } }] }]);
  provider.bindRunDir(() => '/bound');
  await finish(provider.runFrame(req({ tools: [echo] })));
  assert.equal(runDir, '/bound');
  await provider.close();
});

test('refusals come back as success:false with the refusal text: domain error, invalid arguments, handler throw', async () => {
  const refuse = tool({ name: 'refuse', handler: async () => ({ content: 'REFUSED: state first', isError: true }) });
  const boom = tool({ name: 'boom', handler: async () => Promise.reject(new Error('kaput')) });
  let answers: DynamicToolCallResponse[] = [];
  const { provider } = setup((turn) => {
    answers = turn.answers;
    return [
      {
        usage: usage(),
        calls: [
          { tool: 'refuse', arguments: { msg: 'a' } },
          { tool: 'echo', arguments: { msg: 7 } },
          { tool: 'boom', arguments: { msg: 'a' } },
        ],
      },
    ];
  });
  const { events, done } = await finish(provider.runFrame(req({ tools: [tool(), refuse, boom] })));
  assert.equal(done.reason, 'end_turn');
  assert.equal(answers.length, 3);
  for (const a of answers) assert.equal(a.success, false);
  assert.match(answerText(answers[0]), /REFUSED: state first/);
  assert.match(answerText(answers[1]), /invalid arguments for echo/);
  assert.match(answerText(answers[2]), /kaput/);
  const results = events.filter((e) => e.type === 'tool_result') as { isError: boolean }[];
  assert.equal(results.length, 3);
  for (const r of results) assert.equal(r.isError, true);
  await provider.close();
});

test('a tool unknown to the thread is answered "unknown tool"', async () => {
  let answers: DynamicToolCallResponse[] = [];
  const { provider } = setup((turn) => {
    answers = turn.answers;
    return [{ usage: usage(), calls: [{ tool: 'zzz', arguments: {} }] }];
  });
  await finish(provider.runFrame(req()));
  assert.equal(answers[0]!.success, false);
  assert.match(answerText(answers[0]), /unknown tool zzz/);
  await provider.close();
});

// --- built-in items ----------------------------------------------------------------------------

test('a shell command maps to tool_call builtin shell and tool_result with the output length and status', async () => {
  const { provider } = setup(() => [
    {
      usage: usage(),
      calls: [
        { shell: 'ls -la', output: 'abcdef' },
        { shell: 'false', output: 'xy', failed: true },
      ],
    },
  ]);
  const { events } = await finish(provider.runFrame(req()));
  const calls = events.filter((e) => e.type === 'tool_call') as { id: string; name: string; builtin?: string; input: unknown }[];
  assert.equal(calls.length, 2);
  assert.equal(calls[0]!.builtin, 'shell');
  assert.deepEqual(calls[0]!.input, { command: 'ls -la' });
  const results = events.filter((e) => e.type === 'tool_result') as { id: string; chars: number; isError: boolean }[];
  assert.equal(results.length, 2);
  assert.equal(results[0]!.id, calls[0]!.id);
  assert.equal(results[0]!.chars, 6);
  assert.equal(results[0]!.isError, false);
  assert.equal(results[1]!.chars, 2);
  assert.equal(results[1]!.isError, true);
  await provider.close();
});

test('a fileChange item maps to edit, or write when every change is an add, with the first path as file_path', async () => {
  const add = { path: '/work/a.txt', kind: { type: 'add' }, diff: '+a' };
  const upd = { path: '/work/b.txt', kind: { type: 'update' }, diff: '-b\n+c' };
  const item = (id: string, changes: unknown[], status: string) => ({ type: 'fileChange', id, changes, status });
  const holder: { fake?: FakeAppServer } = {};
  const { fake, provider } = setup(() => [
    (turn: FakeTurn) => {
      const { threadId, turnId } = turn;
      const f = holder.fake!;
      f.notifyClient('item/started', { threadId, turnId, item: item('fc-1', [add], 'inProgress') });
      f.notifyClient('item/completed', { threadId, turnId, item: item('fc-1', [add], 'completed') });
      f.notifyClient('item/started', { threadId, turnId, item: item('fc-2', [upd, add], 'inProgress') });
      f.notifyClient('item/completed', { threadId, turnId, item: item('fc-2', [upd, add], 'completed') });
      return { usage: usage() };
    },
    { usage: usage() },
  ]);
  holder.fake = fake;
  const { events } = await finish(provider.runFrame(req({ builtins: ['read', 'write', 'edit'] })));
  const calls = events.filter((e) => e.type === 'tool_call') as { id: string; builtin?: string; input: { file_path: string } }[];
  assert.equal(calls.length, 2, JSON.stringify(events));
  assert.equal(calls[0]!.builtin, 'write');
  assert.equal(calls[0]!.input.file_path, '/work/a.txt');
  assert.equal(calls[1]!.builtin, 'edit');
  assert.equal(calls[1]!.input.file_path, '/work/b.txt');
  const results = events.filter((e) => e.type === 'tool_result') as { chars: number; isError: boolean }[];
  assert.equal(results.length, 2);
  for (const r of results) {
    assert.equal(r.chars, 0);
    assert.equal(r.isError, false);
  }
  await provider.close();
});

// --- ending a run ------------------------------------------------------------------------------

test('end_frame: the frame-ending call is answered, turn/interrupt is sent, reason end_frame, no continuation', async () => {
  let answers: DynamicToolCallResponse[] = [];
  const { fake, provider } = setup((turn) => {
    answers = turn.answers;
    return [{ usage: usage(), calls: [{ tool: 'ender', arguments: { msg: 'a' } }] }, { text: 'AFTER-END', usage: usage() }];
  });
  const { done } = await finish(provider.runFrame(req()));
  assert.equal(done.reason, 'end_frame');
  assert.equal(done.continuation, undefined);
  assert.equal(answers[0]!.success, true);
  assert.match(answerText(answers[0]), /ended/);
  const ints = fake.requestsOf('turn/interrupt');
  assert.ok(ints.length >= 1, 'turn/interrupt sent');
  const turnId = [...fake.threads.values()][0]!.turns[0]!.id;
  assert.equal(ints[0]!.turnId, turnId);
  await provider.close();
});

test('end_turn: a continuation addresses the thread and turn; a run from it forks with lastTurnId and sends append as the input', async () => {
  const { fake, provider } = setup(() => [{ text: 'ok', usage: usage() }]);
  const first = await finish(provider.runFrame(req()));
  assert.equal(first.done.reason, 'end_turn');
  const c = first.done.continuation;
  assert.ok(c, 'continuation on end_turn');
  assert.equal(c.provider, 'openai');
  const src = [...fake.threads.values()][0]!;
  const opaque = c.opaque as { threadId: string; turnId: string; tools: string[] };
  assert.equal(opaque.threadId, src.id);
  assert.equal(opaque.turnId, src.turns[0]!.id);
  assert.deepEqual([...opaque.tools].sort(), ['echo', 'ender']);

  const second = await finish(provider.runFrame(req({ continuation: c, append: 'NEXT-MESSAGE', prefix: [{ role: 'user', text: 'IGNORED' }] })));
  assert.equal(second.done.reason, 'end_turn');
  const forks = fake.requestsOf('thread/fork');
  assert.equal(forks.length, 1);
  assert.equal(forks[0]!.threadId, src.id);
  assert.equal(forks[0]!.lastTurnId, src.turns[0]!.id);
  assert.equal(fake.requestsOf('thread/start').length, 1, 'no new thread/start for a fork');
  const ts = fake.requestsOf('turn/start');
  assert.equal(ts.length, 2);
  assert.equal(ts[1]!.threadId, [...fake.threads.values()][1]!.id);
  assert.equal((ts[1]!.input as { text: string }[])[0]!.text, 'NEXT-MESSAGE');
  await provider.close();
});

test('a fork error becomes ContinuationRejected before any event', async () => {
  const { provider } = setup(() => [{ usage: usage() }]);
  const bad: Continuation = { provider: 'openai', opaque: { threadId: 'no-such-thread', turnId: 'no-such-turn', tools: ['echo', 'ender'] } };
  const seen = await expectThrow(provider.runFrame(req({ continuation: bad })), ContinuationRejected);
  assert.equal(seen.length, 0);
  await provider.close();
});

test('a foreign or malformed continuation is rejected before any event and before any fork', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }]);
  for (const c of [
    { provider: 'claude', opaque: { sessionId: 'S', uuid: 'U' } },
    { provider: 'openai', opaque: 'garbage' },
  ] as Continuation[]) {
    const seen = await expectThrow(provider.runFrame(req({ continuation: c })), ContinuationRejected);
    assert.equal(seen.length, 0);
  }
  assert.equal(fake.requestsOf('thread/fork').length, 0);
  await provider.close();
});

test('a continuation whose tools lack one of the request tools (superset request) is rejected without a fork', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }]);
  const first = await finish(provider.runFrame(req({ tools: [tool()] })));
  const c = first.done.continuation!;
  const seen = await expectThrow(provider.runFrame(req({ continuation: c, tools: [tool(), ender()] })), ContinuationRejected);
  assert.equal(seen.length, 0);
  assert.equal(fake.requestsOf('thread/fork').length, 0);
  await provider.close();
});

test('a subset fork is allowed; a call to a source tool the frame lacks is a tool error', async () => {
  let answers: DynamicToolCallResponse[] = [];
  let enderRan = 0;
  const { fake, provider } = setup((turn) => {
    if (turn.index === 0) return [{ usage: usage() }];
    answers = turn.answers;
    return [{ usage: usage(), calls: [{ tool: 'ender', arguments: { msg: 'a' } }] }];
  });
  const counting = ender({ handler: async () => (enderRan++, { content: 'ended' }) });
  const first = await finish(provider.runFrame(req({ tools: [tool(), counting] })));
  const c = first.done.continuation!;
  const second = await finish(provider.runFrame(req({ continuation: c, append: 'CHILD', tools: [tool()] })));
  assert.equal(fake.requestsOf('thread/fork').length, 1);
  assert.equal(second.done.reason, 'end_turn');
  assert.equal(answers.length, 1);
  assert.equal(answers[0]!.success, false);
  assert.match(answerText(answers[0]), /tool ender is not available to this frame/);
  assert.equal(enderRan, 0);
  // the subset fork's own continuation still names the root's tools
  const opaque = second.done.continuation!.opaque as { tools: string[] };
  assert.deepEqual([...opaque.tools].sort(), ['echo', 'ender']);
  await provider.close();
});

test('first_assistant: an end_turn run returns no continuation', async () => {
  const { provider } = setup(() => [{ text: 'approach', usage: usage() }]);
  const { done } = await finish(provider.runFrame(req({ anchorAt: 'first_assistant' })));
  assert.equal(done.reason, 'end_turn');
  assert.equal(done.continuation, undefined);
  await provider.close();
});

test('max_turns: a tool start after maxTurns requests interrupts the turn; the call is answered "max turns reached"', async () => {
  let ran = 0;
  const echo = tool({ handler: async () => (ran++, { content: 'x' }) });
  let answers: DynamicToolCallResponse[] = [];
  const { fake, provider } = setup((turn) => {
    answers = turn.answers;
    return [
      { usage: usage(), calls: [{ tool: 'echo', arguments: { msg: 'a' } }] },
      { usage: usage(), calls: [{ tool: 'echo', arguments: { msg: 'b' } }] },
      { text: 'NEVER', usage: usage() },
    ];
  });
  const { done, events } = await finish(provider.runFrame(req({ tools: [echo], maxTurns: 2 })));
  assert.equal(done.reason, 'max_turns');
  assert.equal(done.continuation, undefined);
  assert.equal(ran, 1, 'the call after the cap does not run');
  assert.equal(answers.length, 2);
  assert.equal(answers[0]!.success, true);
  assert.equal(answers[1]!.success, false);
  assert.match(answerText(answers[1]), /max turns reached/);
  assert.ok(fake.requestsOf('turn/interrupt').length >= 1);
  assert.ok(!events.some((e) => e.type === 'text' && e.text === 'NEVER'));
  await provider.close();
});

test('interrupt() during a turn: turn/interrupt, the tool signal is aborted, reason interrupted', async () => {
  let aborted = false;
  const holder: { run?: FrameRun } = {};
  const waiter = tool({
    name: 'wait',
    handler: async (_a, c) => {
      void holder.run!.interrupt();
      await new Promise<void>((res) => {
        if (c.signal.aborted) return res();
        c.signal.addEventListener('abort', () => res(), { once: true });
      });
      aborted = c.signal.aborted;
      return { content: 'stopped' };
    },
  });
  const { fake, provider } = setup(() => [
    { usage: usage(), calls: [{ tool: 'wait', arguments: { msg: 'a' } }] },
    { text: 'NEVER', usage: usage() },
  ]);
  holder.run = provider.runFrame(req({ tools: [waiter] }));
  const { done } = await finish(holder.run);
  assert.equal(done.reason, 'interrupted');
  assert.equal(aborted, true);
  assert.ok(fake.requestsOf('turn/interrupt').length >= 1);
  await provider.close();
});

test('interrupt() before the run starts yields done interrupted without a turn', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }]);
  const run = provider.runFrame(req());
  await run.interrupt();
  const { done } = await finish(run);
  assert.equal(done.reason, 'interrupted');
  assert.equal(fake.requestsOf('turn/start').length, 0);
  await provider.close();
});

test('steer() during a turn sends turn/steer with the expected turn id', async () => {
  const holder: { run?: FrameRun } = {};
  const { fake, provider } = setup(() => [
    (turn: FakeTurn) => {
      holder.run!.steer!('STEER-TEXT');
      void turn;
      return { usage: usage() };
    },
    { usage: usage() },
    { usage: usage() },
  ]);
  holder.run = provider.runFrame(req());
  const { done } = await finish(holder.run);
  assert.equal(done.reason, 'end_turn');
  await fake.settle();
  const steers = fake.requestsOf('turn/steer');
  assert.equal(steers.length, 1);
  const turnId = [...fake.threads.values()][0]!.turns[0]!.id;
  assert.equal(steers[0]!.expectedTurnId, turnId);
  assert.equal((steers[0]!.input as { text: string }[])[0]!.text, 'STEER-TEXT');
  assert.deepEqual(fake.steersOf(turnId), ['STEER-TEXT']);
  await provider.close();
});

test('steer() with no active turn is dropped without throwing', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }]);
  const run = provider.runFrame(req());
  await finish(run);
  assert.doesNotThrow(() => run.steer!('LATE'));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(fake.steersOf([...fake.threads.values()][0]!.turns[0]!.id), []);
  await provider.close();
});

// --- integrity ---------------------------------------------------------------------------------

test('integrity: an apiKey account throws ProviderIntegrityError naming the login, before any turn', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }], { account: { type: 'apiKey' } });
  await expectThrow(provider.runFrame(req()), ProviderIntegrityError, /npx codex login/);
  assert.equal(fake.requestsOf('turn/start').length, 0);
  await provider.close();
});

test('integrity: no account at all throws ProviderIntegrityError', async () => {
  const { provider } = setup(() => [{ usage: usage() }], { account: null });
  await expectThrow(provider.runFrame(req()), ProviderIntegrityError);
  await provider.close();
});

test('integrity: listed MCP servers throw ProviderIntegrityError', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }], { mcpServers: [{ name: 'stray-server' }] });
  await expectThrow(provider.runFrame(req()), ProviderIntegrityError, /stray-server/);
  assert.equal(fake.requestsOf('turn/start').length, 0);
  await provider.close();
});

test('integrity: a context compaction interrupts the turn and throws ProviderIntegrityError', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }, { compaction: true, usage: usage() }, { usage: usage() }]);
  await expectThrow(provider.runFrame(req()), ProviderIntegrityError);
  assert.ok(fake.requestsOf('turn/interrupt').length >= 1);
  await provider.close();
});

test('integrity: a model other than the requested one throws ProviderIntegrityError', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }], { model: 'gpt-something-else' });
  await expectThrow(provider.runFrame(req()), ProviderIntegrityError);
  assert.equal(fake.requestsOf('turn/start').length, 0);
  await provider.close();
});

test('integrity: an mcpToolCall item or a model/rerouted notification throws ProviderIntegrityError', async () => {
  for (const inject of ['mcp', 'reroute'] as const) {
    const holder: { threadId?: string; turnId?: string } = {};
    const { fake, provider } = setup(() => [
      (turn: FakeTurn) => {
        holder.threadId = turn.threadId;
        holder.turnId = turn.turnId;
        return { usage: usage() };
      },
      (turn: FakeTurn) => {
        if (inject === 'mcp') {
          const item = { type: 'mcpToolCall', id: 'm1', server: 's', tool: 't' };
          fake.notifyClient('item/started', { threadId: turn.threadId, turnId: turn.turnId, item });
          fake.notifyClient('item/completed', { threadId: turn.threadId, turnId: turn.turnId, item });
        } else {
          fake.notifyClient('model/rerouted', { threadId: turn.threadId, turnId: turn.turnId, fromModel: 'a', toModel: 'b', reason: 'x' });
        }
        return { usage: usage() };
      },
      { usage: usage() },
    ]);
    await expectThrow(provider.runFrame(req()), ProviderIntegrityError);
    await provider.close();
  }
});

// --- failures ----------------------------------------------------------------------------------

test('a failed turn ends with done error carrying the turn error; a usage limit reads as throttled', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }]);
  fake.fail({ message: 'You have reached your plan limit', codexErrorInfo: 'usageLimitExceeded' });
  const { done } = await finish(provider.runFrame(req()));
  assert.equal(done.reason, 'error');
  assert.match(done.error ?? '', /usage limit: /);
  assert.equal(isThrottled({ reason: done.reason, error: done.error }), true);
  assert.equal(done.continuation, undefined);
  await provider.close();
});

test('the transport closing mid-turn ends the run with done error', async () => {
  const holder: { fake?: FakeAppServer } = {};
  const { fake, provider } = setup(() => [
    { usage: usage() },
    () => {
      holder.fake!.exit('code 9');
      return { usage: usage() };
    },
    { usage: usage() },
  ]);
  holder.fake = fake;
  const { done } = await finish(provider.runFrame(req()));
  assert.equal(done.reason, 'error');
  assert.match(done.error ?? '', /codex app-server exited/);
  await provider.close();
});

test('an error notification with willRetry is not terminal', async () => {
  const { fake, provider } = setup(() => [
    (turn: FakeTurn) => {
      fake.notifyClient('error', { threadId: turn.threadId, turnId: turn.turnId, willRetry: true, error: { message: 'retrying', codexErrorInfo: null } });
      return { usage: usage() };
    },
    { text: 'recovered', usage: usage() },
  ]);
  const { done, events } = await finish(provider.runFrame(req()));
  assert.equal(done.reason, 'end_turn');
  assert.ok(events.some((e) => e.type === 'text' && e.text === 'recovered'));
  await provider.close();
});

// --- usage and report --------------------------------------------------------------------------

test('one usage event per token-usage notification; the report totals equal the summed usage, with no cost', async () => {
  const { provider } = setup(() => [
    { usage: usage(1000, 20, 400, 100) },
    { usage: usage(1500, 30, 1200, 50) },
  ]);
  const { events, done } = await finish(provider.runFrame(req()));
  const us = events.filter((e) => e.type === 'usage') as Extract<AgentEvent, { type: 'usage' }>[];
  assert.equal(us.length, 2);
  assert.deepEqual(
    us.map((u) => [u.inputTokens, u.cacheReadTokens, u.cacheWriteTokens, u.outputTokens, u.contextTokens]),
    [
      [500, 400, 100, 20, 1020],
      [250, 1200, 50, 30, 1530],
    ],
  );
  assert.equal(new Set(us.map((u) => u.requestId)).size, 2);
  const totals = { input: 750, cacheRead: 1600, cacheWrite: 150, output: 50 };
  assert.deepEqual(done.report?.totals, totals);
  assert.equal(done.report?.costUsd, undefined);
  const models = done.report?.models ?? {};
  assert.deepEqual(Object.keys(models), [OPENAI_DEFAULT_TIERS.medium]);
  assert.deepEqual(
    { input: models[OPENAI_DEFAULT_TIERS.medium]!.input, cacheRead: models[OPENAI_DEFAULT_TIERS.medium]!.cacheRead, cacheWrite: models[OPENAI_DEFAULT_TIERS.medium]!.cacheWrite, output: models[OPENAI_DEFAULT_TIERS.medium]!.output },
    totals,
  );
  assert.equal(models[OPENAI_DEFAULT_TIERS.medium]!.costUsd, undefined);
  await provider.close();
});

test('the tier picks the model on thread/start and turn/start', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }]);
  await finish(provider.runFrame(req({ model: 'large' })));
  assert.equal(fake.requestsOf('thread/start')[0]!.model, OPENAI_DEFAULT_TIERS.large);
  assert.equal(fake.requestsOf('turn/start')[0]!.model, OPENAI_DEFAULT_TIERS.large);
  await provider.close();
});

// --- routing and server requests ---------------------------------------------------------------

test('a tool handler that starts a nested run on the same provider completes (no deadlock)', async () => {
  let nested: Done | undefined;
  const holder: { provider?: OpenAIProvider } = {};
  const delegate = tool({
    name: 'delegate',
    handler: async () => {
      const r = await finish(holder.provider!.runFrame(req({ frameId: 'F-0002', append: 'NESTED', tools: [tool()] })));
      nested = r.done;
      return { content: 'child said ok' };
    },
  });
  let outerAnswers: DynamicToolCallResponse[] = [];
  let nestedAnswers: DynamicToolCallResponse[] = [];
  const { provider } = setup((turn) => {
    if (turn.input === 'NESTED') {
      nestedAnswers = turn.answers;
      return [{ text: 'inner', usage: usage(), calls: [{ tool: 'echo', arguments: { msg: 'in' } }] }];
    }
    outerAnswers = turn.answers;
    return [{ usage: usage(), calls: [{ tool: 'delegate', arguments: { msg: 'go' } }] }, { text: 'outer done', usage: usage() }];
  });
  holder.provider = provider;
  const { done } = await finish(provider.runFrame(req({ tools: [delegate] })));
  assert.equal(done.reason, 'end_turn');
  assert.equal(nested?.reason, 'end_turn');
  assert.equal(nestedAnswers[0]?.success, true);
  assert.match(answerText(nestedAnswers[0]), /got in/);
  assert.equal(outerAnswers[0]?.success, true);
  assert.match(answerText(outerAnswers[0]), /child said ok/);
  await provider.close();
});

test('server requests: item/tool/call for a thread without a run gets "no active run"; other methods get -32601', async () => {
  const { fake, provider } = setup(() => [{ usage: usage() }]);
  await finish(provider.runFrame(req()));
  const threadId = [...fake.threads.keys()][0]!;
  const r = (await fake.serverCall('item/tool/call', {
    threadId,
    turnId: 'x',
    callId: 'c1',
    namespace: null,
    tool: 'echo',
    arguments: { msg: 'a' },
  })) as DynamicToolCallResponse;
  assert.equal(r.success, false);
  assert.match(answerText(r), /no active run/);
  const r2 = (await fake.serverCall('item/tool/call', {
    threadId: 'unknown-thread',
    turnId: 'x',
    callId: 'c2',
    namespace: null,
    tool: 'echo',
    arguments: {},
  })) as DynamicToolCallResponse;
  assert.equal(r2.success, false);
  assert.match(answerText(r2), /no active run/);
  await assert.rejects(fake.serverCall('item/commandExecution/requestApproval', {}), (e: unknown) => e instanceof JsonRpcError && e.code === -32601);
  await provider.close();
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import {
  ContinuationRejected,
  type AgentEvent,
  type Continuation,
  type FrameRequest,
  type FrameRun,
  type ToolDef,
} from '../src/core/provider.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, toolTurn } from '../src/providers/fake/script.ts';

function req(over: Partial<FrameRequest> = {}): FrameRequest {
  return {
    frameId: 'F-0001',
    system: 'sys',
    model: 'small',
    cwd: '.',
    tools: [],
    builtins: ['read'],
    prefix: [],
    append: 'hello',
    maxTurns: 10,
    outputGuard: (_n, t) => t,
    ...over,
  };
}

async function collect(r: FrameRun): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];
  for await (const e of r) out.push(e);
  return out;
}

type Done = Extract<AgentEvent, { type: 'done' }>;
const doneOf = (ev: AgentEvent[]): Done => {
  const d = ev[ev.length - 1];
  assert.equal(d?.type, 'done');
  return d as Done;
};

function tool(name: string, endsFrame: boolean, handler?: ToolDef['handler']): ToolDef {
  return {
    name,
    description: name,
    schema: { x: z.string() },
    endsFrame,
    handler: handler ?? (async (a) => ({ content: `got ${(a as { x: string }).x}` })),
  };
}

test('defaults: id fake, every capability true', () => {
  const p = new FakeProvider({ scripts: [] });
  assert.equal(p.id, 'fake');
  assert.deepEqual(p.capabilities, { nativeContinuation: true, promptCache: true, steer: true });
});

test('script helpers build turns', () => {
  assert.deepEqual(text('hi'), { text: 'hi', usage: undefined });
  assert.deepEqual(toolTurn('t', { a: 1 }).calls, [{ tool: 't', input: { a: 1 } }]);
  assert.deepEqual(run(text('a'), text('b')).turns.length, 2);
});

test('a text-only turn emits text, one usage, then done end_turn with a continuation', async () => {
  const p = new FakeProvider({ scripts: [run(text('abcdefgh'))] });
  const ev = await collect(p.runFrame(req()));
  assert.deepEqual(ev.map((e) => e.type), ['text', 'usage', 'done']);
  const d = doneOf(ev);
  assert.equal(d.reason, 'end_turn');
  assert.ok(d.continuation);
  assert.equal(d.continuation.provider, 'fake');
});

test('usage defaults: output estimates the text, input is positive, contextTokens is the sum', async () => {
  const p = new FakeProvider({ scripts: [run(text('abcdefgh'))] });
  const u = (await collect(p.runFrame(req()))).find((e) => e.type === 'usage');
  assert.ok(u && u.type === 'usage');
  assert.equal(u.outputTokens, 2);
  assert.ok(u.inputTokens > 0);
  assert.equal(u.contextTokens, u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens + u.outputTokens);
});

test('usage: explicit fields are reported and summed; contextTokens overrides the total', async () => {
  const p = new FakeProvider({
    scripts: [
      run(
        text('a', { input: 10, cacheRead: 20, cacheWrite: 30, output: 40 }),
        text('b', { contextTokens: 5000 }),
      ),
    ],
  });
  // each text-only turn ends the run, so use two runs
  const first = (await collect(p.runFrame(req()))).find((e) => e.type === 'usage');
  assert.ok(first && first.type === 'usage');
  assert.deepEqual(
    [first.inputTokens, first.cacheReadTokens, first.cacheWriteTokens, first.outputTokens, first.contextTokens],
    [10, 20, 30, 40, 100],
  );
  const q = new FakeProvider({ scripts: [run(text('b', { contextTokens: 5000 }))] });
  const second = (await collect(q.runFrame(req()))).find((e) => e.type === 'usage');
  assert.ok(second && second.type === 'usage');
  assert.equal(second.contextTokens, 5000);
  assert.equal(second.inputTokens + second.cacheReadTokens + second.cacheWriteTokens + second.outputTokens, 5000);
});

test('one usage event per model request; later requests see a longer conversation', async () => {
  const p = new FakeProvider({
    scripts: [run(toolTurn('echo', { x: 'a' }), toolTurn('echo', { x: 'b' }), text('done'))],
  });
  const ev = await collect(p.runFrame(req({ tools: [tool('echo', false)] })));
  const usages = ev.filter((e) => e.type === 'usage');
  assert.equal(usages.length, 3);
  assert.ok(usages[2]!.type === 'usage' && usages[0]!.type === 'usage');
  assert.ok(usages[2]!.contextTokens > usages[0]!.contextTokens);
});

test('a harness tool call: tool_call then tool_result; the handler gets validated input and the run context', async () => {
  const seen: { runDir: string; frameId: string }[] = [];
  const t = tool('echo', false, async (a, ctx) => {
    seen.push({ runDir: ctx.runDir, frameId: ctx.frameId });
    return { content: `got ${(a as { x: string }).x}` };
  });
  const p = new FakeProvider({ scripts: [run(toolTurn('echo', { x: 'hi' }), text('fin'))], runDir: '/the/run' });
  const ev = await collect(p.runFrame(req({ tools: [t] })));
  const call = ev.find((e) => e.type === 'tool_call');
  const res = ev.find((e) => e.type === 'tool_result');
  assert.ok(call && call.type === 'tool_call' && res && res.type === 'tool_result');
  assert.equal(call.name, 'echo');
  assert.deepEqual(call.input, { x: 'hi' });
  assert.equal(res.id, call.id);
  assert.equal(res.isError, false);
  assert.equal(res.chars, 'got hi'.length);
  assert.deepEqual(seen, [{ runDir: '/the/run', frameId: 'F-0001' }]);
  assert.equal(doneOf(ev).reason, 'end_turn');
});

test('input that fails the tool schema yields an error result without running the handler', async () => {
  let ran = 0;
  const t = tool('echo', false, async () => {
    ran++;
    return { content: 'x' };
  });
  const p = new FakeProvider({ scripts: [run(toolTurn('echo', { x: 42 }), text('fin'))] });
  const ev = await collect(p.runFrame(req({ tools: [t] })));
  const res = ev.find((e) => e.type === 'tool_result');
  assert.ok(res && res.type === 'tool_result');
  assert.equal(res.isError, true);
  assert.equal(ran, 0);
});

test('a handler error result does not end the frame', async () => {
  const t = tool('flaky', true, async () => ({ content: 'nope', isError: true }));
  const p = new FakeProvider({ scripts: [run(toolTurn('flaky', { x: 'a' }), text('recovered'))] });
  const ev = await collect(p.runFrame(req({ tools: [t] })));
  assert.equal(doneOf(ev).reason, 'end_turn');
  assert.ok(ev.some((e) => e.type === 'text' && e.text === 'recovered'));
});

test('endFrame: a successful frame-ending tool ends the run end_frame after all calls ran', async () => {
  const ran: string[] = [];
  const end = tool('end', true, async () => {
    ran.push('end');
    return { content: 'recorded' };
  });
  const other = tool('other', false, async () => {
    ran.push('other');
    return { content: 'ok' };
  });
  const p = new FakeProvider({
    scripts: [
      {
        turns: [
          { calls: [{ tool: 'end', input: { x: 'a' } }, { tool: 'other', input: { x: 'b' } }] },
          text('never reached'),
        ],
      },
    ],
  });
  const ev = await collect(p.runFrame(req({ tools: [end, other] })));
  assert.deepEqual(ran, ['end', 'other']);
  const d = doneOf(ev);
  assert.equal(d.reason, 'end_frame');
  assert.ok(d.continuation);
  assert.ok(!ev.some((e) => e.type === 'text' && e.text === 'never reached'));
});

test('a second frame-ending call in the same turn returns "frame already ending" without running', async () => {
  let ran = 0;
  const end = tool('end', true, async () => {
    ran++;
    return { content: 'recorded' };
  });
  const p = new FakeProvider({
    scripts: [{ turns: [{ calls: [{ tool: 'end', input: { x: 'a' } }, { tool: 'end', input: { x: 'b' } }] }] }],
  });
  const ev = await collect(p.runFrame(req({ tools: [end] })));
  assert.equal(ran, 1);
  const results = ev.filter((e) => e.type === 'tool_result');
  assert.equal(results.length, 2);
  assert.ok(results[0]!.type === 'tool_result' && !results[0]!.isError);
  assert.ok(results[1]!.type === 'tool_result' && results[1]!.isError);
  assert.equal(doneOf(ev).reason, 'end_frame');
});

test('built-in calls: output goes through the request outputGuard and the guarded size is reported', async () => {
  const p = new FakeProvider({
    scripts: [{ turns: [{ calls: [{ builtin: 'read', input: { path: 'a' }, output: 'data' }] }, text('fin')] }],
  });
  const ev = await collect(p.runFrame(req({ outputGuard: (n, t) => `G[${n}]:${t}` })));
  const call = ev.find((e) => e.type === 'tool_call');
  const res = ev.find((e) => e.type === 'tool_result');
  assert.ok(call && call.type === 'tool_call' && res && res.type === 'tool_result');
  assert.equal(call.builtin, 'read');
  assert.equal(res.chars, 'G[read]:data'.length);
});

test('running out of script ends the run with an error', async () => {
  const p = new FakeProvider({ scripts: [run()] });
  const d = doneOf(await collect(p.runFrame(req())));
  assert.equal(d.reason, 'error');
  assert.match(d.error ?? '', /script exhausted/);
});

test('an error turn ends the run with that error', async () => {
  const p = new FakeProvider({ scripts: [run({ error: 'boom' })] });
  const d = doneOf(await collect(p.runFrame(req())));
  assert.equal(d.reason, 'error');
  assert.match(d.error ?? '', /boom/);
});

test('max_turns: the run stops when requests reach maxTurns and would continue', async () => {
  const echo = tool('echo', false);
  const p = new FakeProvider({
    scripts: [run(toolTurn('echo', { x: 'a' }), toolTurn('echo', { x: 'b' }), toolTurn('echo', { x: 'c' }), text('x'))],
  });
  const ev = await collect(p.runFrame(req({ tools: [echo], maxTurns: 2 })));
  assert.equal(doneOf(ev).reason, 'max_turns');
  assert.equal(ev.filter((e) => e.type === 'usage').length, 2);
});

test('scripts as a function receive the request and the run index', async () => {
  const seen: number[] = [];
  const p = new FakeProvider({
    scripts: (r, i) => {
      seen.push(i);
      return run(text(`run ${i} for ${r.frameId}`));
    },
  });
  const a = await collect(p.runFrame(req({ frameId: 'F-0001' })));
  const b = await collect(p.runFrame(req({ frameId: 'F-0002' })));
  assert.deepEqual(seen, [0, 1]);
  assert.ok(a.some((e) => e.type === 'text' && e.text === 'run 0 for F-0001'));
  assert.ok(b.some((e) => e.type === 'text' && e.text === 'run 1 for F-0002'));
});

test('turn functions receive index, conversation, steers and the previous results', async () => {
  const ctxs: { index: number; results: unknown; convLen: number }[] = [];
  const p = new FakeProvider({
    scripts: [
      run(toolTurn('echo', { x: 'a' }), (ctx) => {
        ctxs.push({ index: ctx.index, results: ctx.results, convLen: ctx.conversation.length });
        return text('fin');
      }),
    ],
  });
  await collect(p.runFrame(req({ tools: [tool('echo', false)] })));
  assert.equal(ctxs.length, 1);
  assert.equal(ctxs[0]!.index, 1);
  assert.deepEqual(ctxs[0]!.results, [{ name: 'echo', content: 'got a', isError: false }]);
  assert.ok(ctxs[0]!.convLen >= 2);
});

test('calls records every runFrame with its request and the first conversation seen', async () => {
  const p = new FakeProvider({ scripts: [run(text('a')), run(text('b'))] });
  const r1 = req({ prefix: [{ role: 'user', text: 'p0' }, { role: 'assistant', text: 'p1' }], append: 'now' });
  await collect(p.runFrame(r1));
  await collect(p.runFrame(req()));
  assert.equal(p.calls.length, 2);
  assert.equal(p.calls[0]!.request, r1);
  assert.deepEqual(p.calls[0]!.conversation, [
    { role: 'user', text: 'p0' },
    { role: 'assistant', text: 'p1' },
    { role: 'user', text: 'now' },
  ]);
});

// ---- continuation semantics

async function firstRun(p: FakeProvider): Promise<Continuation> {
  const d = doneOf(await collect(p.runFrame(req())));
  assert.ok(d.continuation);
  return d.continuation;
}

test('continuation addresses the conversation at the end of the run', async () => {
  const p = new FakeProvider({ scripts: [run(text('A'))] });
  const c = await firstRun(p);
  assert.deepEqual(p.conversationOf(c), [
    { role: 'user', text: 'hello' },
    { role: 'assistant', text: 'A' },
  ]);
});

test('a resumed run starts from the continuation conversation plus the appended message', async () => {
  const p = new FakeProvider({ scripts: [run(text('A')), run(text('B'))] });
  const c = await firstRun(p);
  await collect(p.runFrame(req({ continuation: c, append: 'second', prefix: [{ role: 'user', text: 'IGNORED' }] })));
  assert.deepEqual(p.calls[1]!.conversation, [
    { role: 'user', text: 'hello' },
    { role: 'assistant', text: 'A' },
    { role: 'user', text: 'second' },
  ]);
});

test('a fork from an anchor never sees later turns, and the source conversation is not mutated', async () => {
  const p = new FakeProvider({ scripts: [run(text('A')), run(text('B')), run(text('C'))] });
  const anchor = await firstRun(p);
  const d2 = doneOf(await collect(p.runFrame(req({ continuation: anchor, append: 'second' }))));
  await collect(p.runFrame(req({ continuation: anchor, append: 'third' })));
  const forked = JSON.stringify(p.calls[2]!.conversation);
  assert.ok(!forked.includes('second'));
  assert.ok(!forked.includes('"B"') && !forked.includes('B"'));
  assert.deepEqual(p.calls[2]!.conversation, [
    { role: 'user', text: 'hello' },
    { role: 'assistant', text: 'A' },
    { role: 'user', text: 'third' },
  ]);
  assert.equal(p.conversationOf(anchor)!.length, 2);
  assert.ok(p.conversationOf(d2.continuation!)!.length > 2);
});

test('without a continuation the conversation is prefix plus append', async () => {
  const p = new FakeProvider({ scripts: [run(text('A'))] });
  await collect(p.runFrame(req({ prefix: [{ role: 'user', text: 'P' }], append: 'Q' })));
  assert.deepEqual(p.calls[0]!.conversation, [
    { role: 'user', text: 'P' },
    { role: 'user', text: 'Q' },
  ]);
});

test('rejectContinuation throws ContinuationRejected before any event', async () => {
  const p = new FakeProvider({ scripts: [run(text('A')), { turns: [text('B')], rejectContinuation: true }] });
  const c = await firstRun(p);
  const events: AgentEvent[] = [];
  await assert.rejects(async () => {
    for await (const e of p.runFrame(req({ continuation: c }))) events.push(e);
  }, ContinuationRejected);
  assert.equal(events.length, 0);
});

test('an unknown continuation is rejected', async () => {
  const p = new FakeProvider({ scripts: [run(text('B'))] });
  await assert.rejects(
    collect(p.runFrame(req({ continuation: { provider: 'fake', opaque: { conv: 'nope', length: 1 } } }))),
    ContinuationRejected,
  );
});

test('a continuation is rejected when nativeContinuation is false', async () => {
  const src = new FakeProvider({ scripts: [run(text('A'))] });
  const c = await firstRun(src);
  const p = new FakeProvider({ scripts: [run(text('B'))], capabilities: { nativeContinuation: false } });
  await assert.rejects(collect(p.runFrame(req({ continuation: c }))), ContinuationRejected);
});

// ---- steer and interrupt

test('steer exists only when the capability is on', () => {
  const on = new FakeProvider({ scripts: [run(text('a'))] }).runFrame(req());
  assert.equal(typeof on.steer, 'function');
  const off = new FakeProvider({ scripts: [run(text('a'))], capabilities: { steer: false } }).runFrame(req());
  assert.equal(off.steer, undefined);
});

test('a steer is delivered as a user message before the next request', async () => {
  let handle: FrameRun | undefined;
  const steerer = tool('steerer', false, async () => {
    handle!.steer!('WRAP UP NOW');
    return { content: 'ok' };
  });
  let sawSteers: readonly string[] = [];
  let lastMsg: unknown;
  const p = new FakeProvider({
    scripts: [
      run(toolTurn('steerer', { x: 'a' }), (ctx) => {
        sawSteers = ctx.steers;
        lastMsg = ctx.conversation[ctx.conversation.length - 1];
        return text('fin');
      }),
    ],
  });
  handle = p.runFrame(req({ tools: [steerer] }));
  await collect(handle);
  assert.deepEqual(sawSteers, ['WRAP UP NOW']);
  assert.deepEqual(lastMsg, { role: 'user', text: 'WRAP UP NOW' });
});

test('interrupt ends a hanging run as interrupted', async () => {
  const p = new FakeProvider({ scripts: [run({ hang: true })] });
  const r = p.runFrame(req());
  const pending = collect(r);
  await new Promise((res) => setTimeout(res, 20));
  await r.interrupt();
  const ev = await pending;
  assert.equal(doneOf(ev).reason, 'interrupted');
});

test('interrupt aborts the tool context signal and ends the run interrupted', async () => {
  let signal: AbortSignal | undefined;
  const blocker = tool('blocker', false, async (_a, ctx) => {
    signal = ctx.signal;
    await new Promise<void>((res) => ctx.signal.addEventListener('abort', () => res()));
    return { content: 'aborted' };
  });
  const p = new FakeProvider({ scripts: [run(toolTurn('blocker', { x: 'a' }), text('never'))] });
  const r = p.runFrame(req({ tools: [blocker] }));
  const pending = collect(r);
  await new Promise((res) => setTimeout(res, 20));
  assert.equal(signal?.aborted, false);
  await r.interrupt();
  const ev = await pending;
  assert.equal(signal?.aborted, true);
  assert.equal(doneOf(ev).reason, 'interrupted');
  assert.ok(!ev.some((e) => e.type === 'text' && e.text === 'never'));
});

// ---- anchorAt (ANT-92)

test('anchorAt first_assistant addresses the conversation just after the first assistant text', async () => {
  const p = new FakeProvider({
    scripts: [run({ text: 'first', calls: [{ tool: 'ping' }] }, text('second'))],
  });
  const ping = tool('ping', false, async () => ({ content: 'pong' }));
  const d = doneOf(await collect(p.runFrame(req({ tools: [ping], anchorAt: 'first_assistant' }))));
  assert.ok(d.continuation);
  assert.deepEqual(p.conversationOf(d.continuation), [
    { role: 'user', text: 'hello' },
    { role: 'assistant', text: 'first' },
  ]);
});

test('anchorAt end (and the default) addresses the end of the run', async () => {
  const mk = () => new FakeProvider({ scripts: [run({ text: 'first', calls: [{ tool: 'ping' }] }, text('second'))] });
  const ping = tool('ping', false, async () => ({ content: 'pong' }));
  for (const anchorAt of [undefined, 'end' as const]) {
    const p = mk();
    const d = doneOf(await collect(p.runFrame(req({ tools: [ping], ...(anchorAt ? { anchorAt } : {}) }))));
    const conv = p.conversationOf(d.continuation!)!;
    assert.equal(conv[conv.length - 1]!.text, 'second');
  }
});

test('anchorAt first_assistant: no continuation when the run wrote no assistant text', async () => {
  const p = new FakeProvider({ scripts: [run(toolTurn('stop', { x: 'a' }))] });
  const d = doneOf(await collect(p.runFrame(req({ tools: [tool('stop', true)], anchorAt: 'first_assistant' }))));
  assert.equal(d.reason, 'end_frame');
  assert.equal(d.continuation, undefined);
});

test('anchorAt first_assistant: a fork from that anchor sees only the first text', async () => {
  const p = new FakeProvider({
    scripts: [run({ text: 'first', calls: [{ tool: 'ping' }] }, text('second')), run(text('next'))],
  });
  const ping = tool('ping', false, async () => ({ content: 'pong' }));
  const d = doneOf(await collect(p.runFrame(req({ tools: [ping], anchorAt: 'first_assistant' }))));
  await collect(p.runFrame(req({ continuation: d.continuation, append: 'cycle' })));
  assert.deepEqual(p.calls[1]!.conversation, [
    { role: 'user', text: 'hello' },
    { role: 'assistant', text: 'first' },
    { role: 'user', text: 'cycle' },
  ]);
});

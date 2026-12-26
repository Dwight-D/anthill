/**
 * End to end over the OpenAI adapter (ANT-128 acceptance lines 2 and 3): the stack engine in
 * questions mode with `OpenAIProvider` over the in-memory fake Codex app-server.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  applyProviderDefaults,
  DEFAULT_CONFIG,
  OPENAI_DEFAULT_PRICES,
  OPENAI_DEFAULT_TIERS,
  parseConfig,
  type HarnessConfig,
} from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { Git } from '../src/core/git.ts';
import type { Tier } from '../src/core/provider.ts';
import { buildMetrics } from '../src/core/engine/metrics.ts';
import { HEAD_TURN_SUFFIX_QUESTIONS } from '../src/core/engine/prompts.ts';
import { createStackEngine, type StackEngine } from '../src/core/engine/stack-engine.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import { createFrameStore } from '../src/core/store/frame-store.ts';
import { createFreshRunner } from '../src/core/tools/fresh-runner.ts';
import { OpenAIProvider } from '../src/providers/openai/openai-provider.ts';
import type { DynamicToolCallResponse, TokenUsageBreakdown } from '../src/providers/openai/protocol.ts';
import { FakeAppServer, type FakeCall, type FakeCodexRequest, type FakeStep, type FakeTurn } from './openai-fake-app-server.ts';

const clk = fixedClock('2026-12-21T10:00:00.000Z', 1000);

const CONFIG: HarnessConfig = parseConfig(
  applyProviderDefaults({
    ...DEFAULT_CONFIG,
    provider: 'openai',
    lead: { ...DEFAULT_CONFIG.lead, mode: 'questions' },
    // The default budget satisfies the headroom rule (cap - hard >= maxToolResultTokens + 8000);
    // the fake's per-request usage (about 1-3k tokens) stays far below the soft limit.
  } as unknown as Record<string, unknown>),
);

const ROW = [
  { name: 'BET-A', why: 'WHY-A', standing: 'untried' },
  { name: 'BET-B', why: 'WHY-B', standing: 'promising' },
];
const READINGS = ['READING-ONE', 'READING-TWO'];
const stateArgs = (want: string, picture: string[]) => ({ want, picture, readings: READINGS, row: ROW });
const descendArgs = {
  bet: 'BET-A',
  for: 'FOR-TEXT',
  expect: 'EXPECT-TEXT',
  changes: 'CHANGES-TEXT',
  worth: 'WORTH-TEXT',
  compared: 'nothing, because this is a test',
  how: 'child',
};
const answerArgs = (fact: string) => ({ happened: [fact], surprise: 'none', left: 'nothing', ground: 'want-met' });
const dyn = (tool: string, args: unknown): FakeCall => ({ tool, arguments: args });

/** A usage emitted by the fake, with the frame the script attributed it to. */
interface Emitted {
  frame: string;
  last: Required<Pick<TokenUsageBreakdown, 'inputTokens' | 'cachedInputTokens' | 'cacheWriteInputTokens' | 'outputTokens'>>;
}

interface Env {
  fake: FakeAppServer;
  provider: OpenAIProvider;
  engine: StackEngine;
  emitted: Emitted[];
  /** Turn records per frame, in order (head turns included). */
  turnsOf: Record<string, FakeTurn[]>;
  runDir(): string;
}

/** A model request step: records its usage as emitted (steps are evaluated when the fake plays them). */
type Req = Omit<FakeCodexRequest, 'usage'> | ((turn: FakeTurn) => Omit<FakeCodexRequest, 'usage'>);

/**
 * Frames are told apart by the fake's threads: a turn whose input starts with `# Frame F-…` belongs
 * to that frame; otherwise to the frame of the thread it was forked from; a thread with neither is
 * the root's. Head turns (input ends with the head-turn suffix) answer with plain text; each other
 * turn takes the next entry of its frame's queue (one entry = the requests of one turn).
 */
async function withEnv(queues: Record<string, Req[][]>, fn: (e: Env) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-openai-engine-'));
  const frameOfThread = new Map<string, string>();
  const used: Record<string, number> = {};
  const emitted: Emitted[] = [];
  const turnsOf: Record<string, FakeTurn[]> = {};
  let seq = 0;
  const holder: { fake?: FakeAppServer } = {};
  const frameOf = (turn: FakeTurn): string => {
    const m = /^# Frame (F-\d{4})/.exec(turn.input);
    let f = m?.[1];
    if (!f) {
      const src = holder.fake!.threads.get(turn.threadId)?.forkedFrom?.threadId;
      f = (src && frameOfThread.get(src)) || frameOfThread.get(turn.threadId) || 'F-0001';
    }
    frameOfThread.set(turn.threadId, f);
    return f;
  };
  const step = (frame: string, r: Req): FakeStep => (turn: FakeTurn) => {
    seq += 1;
    const last = { inputTokens: 1000 + 37 * seq, cachedInputTokens: 300 + 11 * seq, cacheWriteInputTokens: 50 + seq, outputTokens: 20 + 3 * seq };
    emitted.push({ frame, last });
    const body = typeof r === 'function' ? r(turn) : r;
    return { ...body, usage: last };
  };
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    const git: Git = {
      async assertRepo() {},
      async commitAll() {
        return undefined;
      },
    };
    const fake = new FakeAppServer({
      script: (turn) => {
        const frame = frameOf(turn);
        (turnsOf[frame] ??= []).push(turn);
        if (turn.input.endsWith(HEAD_TURN_SUFFIX_QUESTIONS)) return [step(frame, { text: 'approach' })];
        const i = used[frame] ?? 0;
        used[frame] = i + 1;
        const reqs = queues[frame]?.[i] ?? [{ text: 'nothing scripted' }];
        return reqs.map((r) => step(frame, r));
      },
    });
    holder.fake = fake;
    let engine: StackEngine | undefined;
    const provider = new OpenAIProvider({
      tiers: { ...OPENAI_DEFAULT_TIERS },
      networkAccess: false,
      maxToolResultTokens: CONFIG.budget.maxToolResultTokens,
      autoCompactTokenLimit: CONFIG.budget.cap * 4,
      transport: async () => fake,
      runDir: () => engine?.runDir,
    });
    engine = createStackEngine({
      config: CONFIG,
      workdir,
      provider,
      clock: fixedClock('2026-12-21T10:00:00.000Z', 1000),
      git,
      runsDir: join(dir, 'runs'),
      retryDelayMs: 0,
      freshRunner: (tools) => createFreshRunner(tools, { provider, workdir, clock: fixedClock('2026-12-21T10:00:00.000Z', 1000) }),
      renderReport: async () => 'REPORT',
    });
    const env: Env = { fake, provider, engine, emitted, turnsOf, runDir: () => engine!.runDir! };
    try {
      await fn(env);
    } finally {
      await provider.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const usdOf = (t: { input: number; cacheRead: number; cacheWrite: number; output: number }, model: string): number => {
  const p = OPENAI_DEFAULT_PRICES[model]!;
  return (t.input * p.input + t.cacheRead * p.cacheRead + t.cacheWrite * p.cacheWrite + t.output * p.output) / 1_000_000;
};
const mapped = (e: Emitted) => ({
  input: Math.max(0, e.last.inputTokens - e.last.cachedInputTokens - e.last.cacheWriteInputTokens),
  cacheRead: e.last.cachedInputTokens,
  cacheWrite: e.last.cacheWriteInputTokens,
  output: e.last.outputTokens,
});
const key = (t: { input: number; cacheRead: number; cacheWrite: number; output: number }) => `${t.input}/${t.cacheRead}/${t.cacheWrite}/${t.output}`;

const answersOf = (turns: FakeTurn[] | undefined): DynamicToolCallResponse[] => (turns ?? []).flatMap((t) => t.answers);
const textOf = (a: DynamicToolCallResponse | undefined): string => a?.contentItems.map((c) => c.text).join('') ?? '';

const HAPPY: Record<string, Req[][]> = {
  'F-0001': [
    [{ calls: [dyn('state', stateArgs('W', ['f1']))] }],
    [{ calls: [dyn('descend', descendArgs)] }],
    [{ calls: [dyn('answer', answerArgs('root finished'))] }],
  ],
  'F-0002': [[{ calls: [dyn('answer', answerArgs('child finished'))] }]],
};

test('questions run over the OpenAI adapter: state, descend, the child answers, the root answers, the run is done', async () => {
  await withEnv(HAPPY, async (e) => {
    const rec = await e.engine.start({ kind: 'text', source: 'Improve the widget' });
    assert.equal(rec.status, 'done');
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.deepEqual(frames.map((f) => f.id).sort(), ['F-0001', 'F-0002']);
    assert.equal(frames.find((f) => f.id === 'F-0002')!.parent, 'F-0001');
    // every scripted harness call succeeded
    const all = [...answersOf(e.turnsOf['F-0001']), ...answersOf(e.turnsOf['F-0002'])];
    assert.equal(all.length, 4);
    for (const a of all) assert.equal(a.success, true, textOf(a));
  });
});

test('the harness tools are declared as dynamic tools on the thread', async () => {
  await withEnv(HAPPY, async (e) => {
    await e.engine.start({ kind: 'text', source: 'Improve the widget' });
    const starts = e.fake.requestsOf('thread/start');
    assert.ok(starts.length >= 1);
    const names = (starts[0]!.dynamicTools as { name: string }[]).map((t) => t.name);
    for (const n of ['state', 'descend', 'answer', 'fail_step', 'escalate']) assert.ok(names.includes(n), `lacks ${n}: ${names.join(',')}`);
    // the frame tools ran through item/tool/call
    const roots = e.turnsOf['F-0001'] ?? [];
    assert.ok(roots.length >= 3);
  });
});

test("the child's first turn forks the root's head-turn anchor", async () => {
  await withEnv(HAPPY, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const store = createFrameStore(e.runDir(), clk);
    const parent = await store.get('F-0001');
    const opaque = parent.anchor?.continuation?.opaque as { threadId: string; turnId: string } | undefined;
    assert.ok(opaque, 'the root has an OpenAI anchor');
    // the root's head turn is the first turn of the first thread started
    const rootThread = [...e.fake.threads.values()].find((t) => !t.forkedFrom)!;
    assert.ok(rootThread.turns[0]!.input.endsWith(HEAD_TURN_SUFFIX_QUESTIONS), 'the first turn is the head turn');
    assert.equal(opaque.threadId, rootThread.id);
    assert.equal(opaque.turnId, rootThread.turns[0]!.id);
    const childFirst = e.turnsOf['F-0002']![0]!;
    const childThread = e.fake.threads.get(childFirst.threadId)!;
    assert.deepEqual(childThread.forkedFrom, { threadId: rootThread.id, lastTurnId: rootThread.turns[0]!.id });
    const forks = e.fake.requestsOf('thread/fork');
    assert.ok(forks.some((f) => f.threadId === rootThread.id && f.lastTurnId === rootThread.turns[0]!.id));
    assert.match(childFirst.input, /^# Frame F-0002/);
  });
});

test("events.jsonl usage rows are the fake's numbers after the mapping; metrics USD is the cost at the openai prices", async () => {
  await withEnv(HAPPY, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const events = await createEventLog(e.runDir(), clk).read();
    const rows = events.filter((ev) => ev.type === 'usage') as unknown as { frame: string; input: number; cacheRead: number; cacheWrite: number; output: number; contextTokens: number }[];
    assert.ok(e.emitted.length >= 5, `emitted ${e.emitted.length}`);
    for (const f of ['F-0001', 'F-0002']) assert.ok(e.emitted.some((x) => x.frame === f), `no usage emitted for ${f}`);
    assert.equal(rows.length, e.emitted.length);
    assert.deepEqual(rows.map((r) => `${r.frame}:${key(r)}`).sort(), e.emitted.map((x) => `${x.frame}:${key(mapped(x))}`).sort());
    for (const r of rows) assert.equal(r.contextTokens, r.input + r.cacheRead + r.cacheWrite + r.output);

    const frames = await createFrameStore(e.runDir(), clk).list();
    const tierOf = (id: string): Tier => frames.find((f) => f.id === id)!.tier;
    assert.equal(tierOf('F-0001'), CONFIG.models.frame);
    let expected = 0;
    for (const x of e.emitted) expected += usdOf(mapped(x), OPENAI_DEFAULT_TIERS[tierOf(x.frame)]);
    assert.ok(expected > 0);
    const m = await buildMetrics(e.runDir());
    // metrics round each frame's cost to six decimals, so allow a micro-dollar per usage row
    assert.ok(Math.abs(m.total.usd - expected) < 1e-6 * rows.length, `${m.total.usd} vs ${expected}`);
    assert.deepEqual(m.unpriced, []);
    assert.equal(m.prices.large.model, OPENAI_DEFAULT_TIERS.large);
    assert.equal(m.prices.medium.model, OPENAI_DEFAULT_TIERS.medium);
  });
});

test('refusals reach the model as success:false: descend before state, an over-long fail_step reason, an escalate without a question', async () => {
  const longReason = 'word '.repeat(20000);
  const queues: Record<string, Req[][]> = {
    'F-0001': [
      [
        { calls: [dyn('descend', descendArgs)] },
        { calls: [dyn('state', stateArgs('W', ['f1']))] },
        { calls: [dyn('descend', descendArgs)] },
      ],
      [{ calls: [dyn('answer', answerArgs('root finished'))] }],
    ],
    'F-0002': [
      [
        { calls: [dyn('fail_step', { reason: longReason })] },
        { calls: [dyn('escalate', { question: '', context: 'ctx' })] },
        { calls: [dyn('answer', answerArgs('child finished'))] },
      ],
    ],
  };
  await withEnv(queues, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const root = answersOf(e.turnsOf['F-0001']);
    assert.equal(root[0]!.success, false, 'descend before state is refused');
    assert.match(textOf(root[0]), /state/i);
    assert.equal(root[1]!.success, true);
    assert.equal(root[2]!.success, true);
    const child = answersOf(e.turnsOf['F-0002']);
    assert.equal(child.length, 3);
    assert.equal(child[0]!.success, false, 'fail_step with an over-long reason is refused by its handler');
    assert.match(textOf(child[0]), /reason/i);
    assert.equal(child[1]!.success, false, 'escalate without a question is refused');
    assert.match(textOf(child[1]), /escalate/);
    assert.equal(child[2]!.success, true);
  });
});

test('escalate reaches its handler over the OpenAI adapter: the run stops escalated', async () => {
  const queues: Record<string, Req[][]> = {
    'F-0001': [[{ calls: [dyn('escalate', { question: 'Which database?', context: 'two options', options: ['pg', 'sqlite'] })] }]],
  };
  await withEnv(queues, async (e) => {
    const rec = await e.engine.start({ kind: 'text', source: 'Improve the widget' });
    assert.equal(rec.status, 'escalated');
    const a = answersOf(e.turnsOf['F-0001']);
    assert.equal(a.length, 1);
    assert.equal(a[0]!.success, true, textOf(a[0]));
    assert.ok(e.fake.requestsOf('turn/interrupt').length >= 1, 'a frame-ending call interrupts the turn');
  });
});

test('fail_step reaches its handler over the OpenAI adapter: the child fails and the root still finishes', async () => {
  const queues: Record<string, Req[][]> = {
    'F-0001': [
      [{ calls: [dyn('state', stateArgs('W', ['f1']))] }, { calls: [dyn('descend', descendArgs)] }],
      [{ calls: [dyn('answer', answerArgs('root finished'))] }],
    ],
    'F-0002': [[{ calls: [dyn('fail_step', { reason: 'cannot be done here' })] }]],
  };
  await withEnv(queues, async (e) => {
    const rec = await e.engine.start({ kind: 'text', source: 'Improve the widget' });
    assert.equal(rec.status, 'done');
    const child = answersOf(e.turnsOf['F-0002']);
    assert.equal(child[0]!.success, true, textOf(child[0]));
    const f2 = (await createFrameStore(e.runDir(), clk).list()).find((f) => f.id === 'F-0002')!;
    assert.equal(f2.outcome, 'failed');
  });
});

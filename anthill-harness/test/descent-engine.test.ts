import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { Git } from '../src/core/git.ts';
import type { FrameRequest } from '../src/core/provider.ts';
import { buildMetrics, formatMetrics } from '../src/core/engine/metrics.ts';
import { HEAD_TURN_SUFFIX_QUESTIONS } from '../src/core/engine/prompts.ts';
import { createStackEngine, type StackEngine } from '../src/core/engine/stack-engine.ts';
import { createFrameStore } from '../src/core/store/frame-store.ts';
import { createFreshRunner } from '../src/core/tools/fresh-runner.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeCall, type FakeRunScript } from '../src/providers/fake/script.ts';

const BASE: HarnessConfig = {
  ...DEFAULT_CONFIG,
  provider: 'fake',
  lead: { ...DEFAULT_CONFIG.lead, mode: 'questions' },
  budget: { ...DEFAULT_CONFIG.budget, cap: 50000 },
};

const clk = fixedClock('2026-12-21T10:00:00.000Z', 1000);
const call = (tool: string, input: unknown): FakeCall => ({ tool, input });
const act = (tool: string, input: unknown): FakeRunScript => run({ calls: [call(tool, input)] });

/** Per-frame queues of cycle actions; head turns (request ends with the head-turn suffix) answer with plain text. */
type Queues = Record<string, FakeRunScript[]>;

interface Env {
  provider: FakeProvider;
  engine: StackEngine;
  commits: string[];
  runDir(): string;
}

async function withEnv(queues: Queues, config: HarnessConfig, fn: (e: Env) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-descent-engine-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    const commits: string[] = [];
    let n = 0;
    const git: Git = {
      async assertRepo() {},
      async commitAll(m) {
        n += 1;
        commits.push(m.subject);
        return `sha${n}`;
      },
    };
    const used: Record<string, number> = {};
    const provider = new FakeProvider({
      scripts: (req: FrameRequest) => {
        if (req.append.endsWith(HEAD_TURN_SUFFIX_QUESTIONS)) return run(text('approach'));
        const i = used[req.frameId] ?? 0;
        used[req.frameId] = i + 1;
        return queues[req.frameId]?.[i] as FakeRunScript;
      },
    });
    const engine: StackEngine = createStackEngine({
      config,
      workdir,
      provider,
      clock: fixedClock('2026-12-21T10:00:00.000Z', 1000),
      git,
      runsDir: join(dir, 'runs'),
      retryDelayMs: 0,
      freshRunner: (tools) => createFreshRunner(tools, { provider, workdir, clock: fixedClock('2026-12-21T10:00:00.000Z', 1000) }),
      renderReport: async () => 'REPORT',
    });
    await fn({ provider, engine, commits, runDir: () => engine.runDir! });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const requestsOf = (p: FakeProvider, frame: string) => p.calls.filter((c) => c.request.frameId === frame);
const promptsOf = (p: FakeProvider, frame: string): string =>
  requestsOf(p, frame)
    .map((c) => JSON.stringify([c.request.prefix, c.request.append, c.conversation]))
    .join('\n');

const stateCall = (want: string, facts: string[], open: string[] = ['SENTINEL-OPEN']) => act('state', { want, facts, open });
const rootAnswer = () => act('answer', { facts: ['root finished'] });

test('questions run: no background frame; the root offers state/descend/answer and no plan or map tools, no built-ins', async () => {
  await withEnv({ 'F-0001': [rootAnswer()] }, BASE, async (e) => {
    const rec = await e.engine.start({ kind: 'text', source: 'Improve the widget' });
    assert.equal(rec.status, 'done');
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.equal(frames.length, 1);
    assert.equal(frames[0]!.id, 'F-0001');
    const req = requestsOf(e.provider, 'F-0001')[0]!.request;
    assert.deepEqual(req.builtins, []);
    const names = req.tools.map((t) => t.name);
    for (const n of ['state', 'descend', 'answer']) assert.ok(names.includes(n), `lacks ${n}`);
    assert.ok(!names.some((x) => x.startsWith('task_') || x === 'plan_write' || x.startsWith('map_')), names.join(','));
    assert.ok(!existsSync(join(e.runDir(), 'charter.md')));
  });
});

test('plan mode with map true offers the map tools again', async () => {
  const config: HarnessConfig = { ...BASE, lead: { ...BASE.lead, mode: 'plan', map: true } };
  const dir = mkdtempSync(join(tmpdir(), 'harness-descent-plan-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    const provider = new FakeProvider({
      scripts: () => run({ calls: [call('complete_step', { outcome: 'done', summary: 's', assessment: 'a' })] }),
    });
    const engine = createStackEngine({
      config,
      workdir,
      provider,
      clock: fixedClock('2026-12-21T10:00:00.000Z', 1000),
      git: { async assertRepo() {}, async commitAll() { return undefined; } },
      runsDir: join(dir, 'runs'),
      retryDelayMs: 0,
      renderReport: async () => 'REPORT',
    });
    await engine.start({ kind: 'text', source: 'Build the widget now' }).catch(() => undefined);
    const first = provider.calls[0]?.request;
    assert.ok(first);
    const names = first.tools.map((t) => t.name);
    for (const m of ['map_note', 'map_relate', 'map_kind', 'map_view']) assert.ok(names.includes(m), `lacks ${m}`);
    assert.ok(!names.includes('state'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('try child: first prompt has the line, question and use, not the parent\'s open questions, and no continuation fork', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('Improve performance', ['no telemetry yet']),
      act('descend', { question: 'What is cheapest to measure?', use: 'pick the first baseline', way: 'try' }),
      stateCall('Improve performance', ['no telemetry yet', 'timing works'], ['ANOTHER-SENTINEL']),
      rootAnswer(),
    ],
    'F-0002': [act('answer', { facts: ['timing is cheap'], pointers: ['scratch/t.md'] })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const child = requestsOf(e.provider, 'F-0002');
    assert.ok(child.length > 0);
    for (const c of child) assert.equal(c.request.continuation, undefined, 'no fork from the parent anchor');
    const prompt = promptsOf(e.provider, 'F-0002');
    assert.match(prompt, /Improve performance/);
    assert.match(prompt, /no telemetry yet/);
    assert.match(prompt, /What is cheapest to measure\?/);
    assert.match(prompt, /pick the first baseline/);
    assert.doesNotMatch(prompt, /SENTINEL-OPEN/);
    const head = await createFrameStore(e.runDir(), clk).head('F-0002');
    assert.doesNotMatch(head, /SENTINEL-OPEN/);
  });
});

test('the answer reaches the parent\'s next cycle; a second descent without restating is refused; after state it works', async () => {
  let refusal = '';
  const queues: Queues = {
    'F-0001': [
      stateCall('W', ['f1']),
      act('descend', { question: 'Q1', use: 'U1', way: 'try' }),
      // next cycle: descend again without restating
      {
        turns: [
          (ctx) => ({ calls: [call('descend', { question: 'Q2', use: 'U2', way: 'try' })] }),
          (ctx) => {
            refusal = ctx.results.map((r) => r.content).join('\n');
            return { calls: [call('state', { want: 'W', facts: ['f1', 'learned'] })] };
          },
          () => ({ calls: [call('descend', { question: 'Q2', use: 'U2', way: 'try' })] }),
        ],
      },
      rootAnswer(),
    ],
    'F-0002': [act('answer', { facts: ['ANSWER-FACT-1'], pointers: ['PTR-ONE'] })],
    'F-0003': [act('answer', { facts: ['ANSWER-FACT-2'] })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const msgs = requestsOf(e.provider, 'F-0001').map((c) => c.request.append).join('\n=====\n');
    assert.match(msgs, /ANSWER-FACT-1/);
    assert.match(msgs, /PTR-ONE/);
    assert.match(msgs, /Restate your frame/);
    assert.match(refusal, /restate/i);
    assert.match(refusal, /second descent without a restatement is refused/);
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.ok(frames.some((f) => f.id === 'F-0003'), 'the descent after state opened a child');
  });
});

test('a look descent ends the cycle and its answer opens the next one', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('W', ['f1']),
      act('descend', { question: 'What is in the repo?', use: 'choose where to start', way: 'look' }),
      rootAnswer(),
    ],
    'F-0002': [act('answer', { facts: ['LOOK-FACT'], pointers: ['src/a.ts'] })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const look = requestsOf(e.provider, 'F-0002')[0]!.request;
    assert.deepEqual(look.tools.map((t) => t.name), ['answer']);
    assert.deepEqual([...look.builtins].sort(), ['glob', 'grep', 'read', 'shell']);
    const next = requestsOf(e.provider, 'F-0001').map((c) => c.request.append).join('\n=====\n');
    assert.match(next, /LOOK-FACT/);
    assert.match(next, /src\/a\.ts/);
    const f2 = (await createFrameStore(e.runDir(), clk).list()).find((f) => f.id === 'F-0002')!;
    assert.equal(f2.descent?.way, 'look');
  });
});

test('a make answer commits and its pointer shows the sha; a try answer does not commit', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('W', ['f1']),
      act('descend', { question: 'Try the thing', use: 'u', way: 'try' }),
      stateCall('W', ['f1', 'tried']),
      act('descend', { question: 'Make the thing', use: 'u', way: 'make' }),
      rootAnswer(),
    ],
    'F-0002': [act('answer', { facts: ['tried it'] })],
    'F-0003': [act('answer', { facts: ['made it'] })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    assert.equal(e.commits.length, 1);
    assert.match(e.commits[0]!, /^F-0003: Make the thing/);
    const f3 = (await createFrameStore(e.runDir(), clk).list()).find((f) => f.id === 'F-0003')!;
    assert.ok(f3.answer?.pointers.some((p) => /^commit sha\d+/.test(p)), JSON.stringify(f3.answer));
    const f2 = (await createFrameStore(e.runDir(), clk).list()).find((f) => f.id === 'F-0002')!;
    assert.ok(!f2.answer?.pointers.some((p) => /^commit /.test(p)));
  });
});

test('line.md records the states, descent and answer; metrics count descents by way and restatements', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('LINE-WANT', ['LINE-FACT'], ['LINE-OPEN']),
      act('descend', { question: 'LINE-QUESTION', use: 'LINE-USE', way: 'try' }),
      stateCall('LINE-WANT', ['LINE-FACT', 'LINE-FACT-2'], ['LINE-OPEN']),
      rootAnswer(),
    ],
    'F-0002': [act('answer', { facts: ['LINE-ANSWER'] })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const line = readFileSync(join(e.runDir(), 'line.md'), 'utf8');
    for (const s of ['LINE-WANT', 'LINE-FACT', 'LINE-OPEN', 'LINE-QUESTION', 'LINE-USE', 'LINE-ANSWER']) {
      assert.match(line, new RegExp(s), s);
    }
    assert.match(line, /F-0001 descends to F-0002 \(try/);
    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.descents.try.count, 1);
    assert.equal(m.lead.descents.look.count, 0);
    assert.equal(m.lead.descents.make.count, 0);
    assert.equal(m.lead.restatements, 1);
    assert.match(formatMetrics(m), /descents:/);
  });
});

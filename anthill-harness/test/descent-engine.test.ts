import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { Git } from '../src/core/git.ts';
import { ALL_BUILTINS, type FrameRequest } from '../src/core/provider.ts';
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
const rootAnswer = () => act('answer', { facts: ['root finished'], left: 'nothing' });
const childAnswer = (fact: string, extra: Record<string, unknown> = {}) => act('answer', { facts: [fact], left: 'nothing', ...extra });
const NO_LABELS = /\b(look|try|make|way)\b/;
const ALL_SIX = [...ALL_BUILTINS].sort();
const FRAME_TOOLS = ['state', 'descend', 'answer'];

for (const tier of ['small', 'medium', 'large'] as const) {
  test(`questions run, root of tier ${tier}: no background frame; all built-ins with state, descend and answer`, async () => {
    const config: HarnessConfig = { ...BASE, models: { ...BASE.models, frame: tier } };
    await withEnv({ 'F-0001': [rootAnswer()] }, config, async (e) => {
      const rec = await e.engine.start({ kind: 'text', source: 'Improve the widget' });
      assert.equal(rec.status, 'done');
      const frames = await createFrameStore(e.runDir(), clk).list();
      assert.equal(frames.length, 1);
      assert.equal(frames[0]!.id, 'F-0001');
      assert.equal(frames[0]!.role, undefined, 'no frame is labelled lead or worker in questions mode');
      const req = requestsOf(e.provider, 'F-0001')[0]!.request;
      assert.deepEqual([...req.builtins].sort(), ALL_SIX);
      const names = req.tools.map((t) => t.name);
      for (const n of FRAME_TOOLS) assert.ok(names.includes(n), `lacks ${n}`);
      assert.ok(!names.some((x) => x.startsWith('task_') || x === 'plan_write' || x.startsWith('map_')), names.join(','));
      assert.ok(!existsSync(join(e.runDir(), 'charter.md')));
      assert.doesNotMatch(req.system, /\b(look|try|make)\b/);
    });
  });
}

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

test('children of every tier, changing and read-only: built-ins by rights, frame tools always', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('W', ['f1']),
      act('descend', { question: 'Q small', use: 'u', tier: 'small', readOnly: false }),
      stateCall('W', ['f1', 'f2']),
      act('descend', { question: 'Q medium', use: 'u', tier: 'medium', readOnly: false }),
      stateCall('W', ['f1', 'f2', 'f3']),
      act('descend', { question: 'Q large', use: 'u', tier: 'large', readOnly: false }),
      stateCall('W', ['f1', 'f2', 'f3', 'f4']),
      act('descend', { question: 'Q reading', use: 'u', tier: 'small', readOnly: true }),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('a')],
    'F-0003': [childAnswer('b')],
    'F-0004': [childAnswer('c')],
    'F-0005': [childAnswer('d')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.deepEqual(
      ['F-0002', 'F-0003', 'F-0004'].map((id) => frames.find((f) => f.id === id)!.tier),
      ['small', 'medium', 'large'],
    );
    for (const id of ['F-0002', 'F-0003', 'F-0004']) {
      const req = requestsOf(e.provider, id)[0]!.request;
      assert.deepEqual([...req.builtins].sort(), ALL_SIX, id);
      const names = req.tools.map((t) => t.name);
      for (const n of FRAME_TOOLS) assert.ok(names.includes(n), `${id} lacks ${n}`);
    }
    const ro = requestsOf(e.provider, 'F-0005')[0]!.request;
    assert.deepEqual([...ro.builtins].sort(), ['glob', 'grep', 'read']);
    const roNames = ro.tools.map((t) => t.name);
    for (const n of FRAME_TOOLS) assert.ok(roNames.includes(n), `read-only child lacks ${n}`);
  });
});

async function childTiers(config: HarnessConfig, descends: Record<string, unknown>[]): Promise<{ root: string; children: string[] }> {
  const rootCycles: FakeRunScript[] = [];
  const queues: Queues = {};
  descends.forEach((d, i) => {
    rootCycles.push(stateCall('W', Array.from({ length: i + 1 }, (_, k) => `f${k}`)));
    rootCycles.push(act('descend', { question: `Q${i}`, use: 'u', ...d }));
    queues[`F-${String(i + 2).padStart(4, '0')}`] = [childAnswer(`c${i}`)];
  });
  rootCycles.push(rootAnswer());
  queues['F-0001'] = rootCycles;
  let out = { root: '', children: [] as string[] };
  await withEnv(queues, config, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const frames = await createFrameStore(e.runDir(), clk).list();
    out = {
      root: frames.find((f) => f.id === 'F-0001')!.tier,
      children: descends.map((_, i) => frames.find((f) => f.id === `F-${String(i + 2).padStart(4, '0')}`)!.tier),
    };
  });
  return out;
}

test('ANT-112: a changing child naming no tier runs on models.child (default medium), the root on models.frame', async () => {
  const r = await childTiers(BASE, [{ readOnly: false }]);
  assert.equal(r.root, 'large');
  assert.deepEqual(r.children, ['medium']);
});

test('ANT-112: a descend with readOnly omitted counts as changing and runs on models.child', async () => {
  const r = await childTiers(BASE, [{}]);
  assert.deepEqual(r.children, ['medium']);
});

test('ANT-112: models.child large puts the changing child on large; the root stays on models.frame', async () => {
  const config: HarnessConfig = { ...BASE, models: { ...BASE.models, frame: 'medium', child: 'large' } };
  const r = await childTiers(config, [{ readOnly: false }]);
  assert.equal(r.root, 'medium');
  assert.deepEqual(r.children, ['large']);
});

test('ANT-112: an explicit tier on descend wins over models.child', async () => {
  const r = await childTiers(BASE, [
    { readOnly: false, tier: 'small' },
    { readOnly: false, tier: 'large' },
  ]);
  assert.deepEqual(r.children, ['small', 'large']);
});

test('ANT-112: a read-only child naming no tier stays on the survey tier, whatever models.child says', async () => {
  const config: HarnessConfig = { ...BASE, models: { ...BASE.models, child: 'large' } };
  const withChild = await childTiers(config, [{ readOnly: true }]);
  const plain = await childTiers(BASE, [{ readOnly: true }]);
  assert.deepEqual(withChild.children, plain.children);
  assert.equal(withChild.children[0], BASE.lead.inquiryTiers.survey);
});

test('perf1 chain: large frames descending with change rights to the depth limit; the last frame can work', async () => {
  const down = { question: 'Narrower question', use: 'u', tier: 'large', readOnly: false };
  const mid = (id: string): FakeRunScript[] => [
    stateCall(`W-${id}`, ['f1']),
    act('descend', down),
    stateCall(`W-${id}`, ['f1', 'f2']),
    childAnswer(`done-${id}`),
  ];
  const queues: Queues = {
    'F-0001': [stateCall('W-1', ['f1']), act('descend', down), stateCall('W-1', ['f1', 'f2']), rootAnswer()],
    'F-0002': mid('2'),
    'F-0003': mid('3'),
    'F-0004': mid('4'),
    'F-0005': [act('answer', { facts: ['did the work'], left: 'an increment' })],
  };
  const config: HarnessConfig = { ...BASE, models: { ...BASE.models, frame: 'large' } };
  await withEnv(queues, config, async (e) => {
    const rec = await e.engine.start({ kind: 'text', source: 'Improve the widget' });
    assert.equal(rec.status, 'done');
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.equal(frames.length, 5);
    assert.equal(frames.find((f) => f.id === 'F-0005')!.depth, 4);
    const last = requestsOf(e.provider, 'F-0005')[0]!.request;
    const lastNames = last.tools.map((t) => t.name);
    assert.ok(!lastNames.includes('descend'), lastNames.join(','));
    for (const n of ['state', 'answer']) assert.ok(lastNames.includes(n), `last frame lacks ${n}`);
    assert.deepEqual([...last.builtins].sort(), ALL_SIX);
    assert.match(last.append, /Depth 4 of 4/);
    assert.match(last.append, /last level/);
    const above = requestsOf(e.provider, 'F-0004')[0]!.request;
    assert.ok(above.tools.map((t) => t.name).includes('descend'));
    assert.match(above.append, /1 level/);
    // the depth backstop in the descend handler is covered at unit level in descent.test.ts
  });
});

test('with maxDepth 1 the child on the last level is not offered descend and answers itself', async () => {
  const down = { question: 'Narrower question', use: 'u', readOnly: false };
  const config: HarnessConfig = { ...BASE, limits: { ...BASE.limits, maxDepth: 1 } };
  const queues: Queues = {
    'F-0001': [stateCall('W', ['f1']), act('descend', down), rootAnswer()],
    'F-0002': [stateCall('W2', ['g1']), act('answer', { facts: ['did it myself'], left: 'nothing' })],
  };
  await withEnv(queues, config, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const req = requestsOf(e.provider, 'F-0002')[0]!.request;
    const names = req.tools.map((t) => t.name);
    assert.ok(!names.includes('descend'), names.join(','));
    for (const n of ['state', 'answer']) assert.ok(names.includes(n), `last frame lacks ${n}`);
    assert.deepEqual([...req.builtins].sort(), ALL_SIX);
    assert.match(req.append, /last level/);
  });
});

test('line child (from omitted): first prompt has the line, question and use, not the parent\'s open questions, and no continuation fork', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('Improve performance', ['no telemetry yet']),
      act('descend', { question: 'What is cheapest to measure?', use: 'pick the first baseline' }),
      stateCall('Improve performance', ['no telemetry yet', 'timing works'], ['ANOTHER-SENTINEL']),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('timing is cheap', { pointers: ['scratch/t.md'] })],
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
    const f2 = (await createFrameStore(e.runDir(), clk).list()).find((f) => f.id === 'F-0002')!;
    assert.equal(f2.descent?.from, 'line');
    assert.equal(f2.descent?.readOnly, false);
  });
});

test('from context: the child forks the parent\'s anchor and its first message starts with the child head', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('W', ['f1']),
      act('descend', { question: 'FORK-QUESTION', use: 'u', from: 'context' }),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('forked answer')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const store = createFrameStore(e.runDir(), clk);
    const parent = await store.get('F-0001');
    assert.ok(parent.anchor?.continuation, 'the parent has an anchor to fork');
    const first = requestsOf(e.provider, 'F-0002')[0]!.request;
    assert.deepEqual(first.continuation, parent.anchor!.continuation);
    assert.match(first.append, /^# Frame F-0002/);
    assert.match(first.append, /FORK-QUESTION/);
    const f2 = (await store.list()).find((f) => f.id === 'F-0002')!;
    assert.equal(f2.descent?.from, 'context');
  });
});

test('the answer reaches the parent\'s next cycle; a second descent without restating is refused; after state it works', async () => {
  let refusal = '';
  const queues: Queues = {
    'F-0001': [
      stateCall('W', ['f1']),
      act('descend', { question: 'Q1', use: 'U1' }),
      // next cycle: descend again without restating
      {
        turns: [
          () => ({ calls: [call('descend', { question: 'Q2', use: 'U2' })] }),
          (ctx) => {
            refusal = ctx.results.map((r) => r.content).join('\n');
            return { calls: [call('state', { want: 'W', facts: ['f1', 'learned'] })] };
          },
          () => ({ calls: [call('descend', { question: 'Q2', use: 'U2' })] }),
        ],
      },
      rootAnswer(),
    ],
    'F-0002': [childAnswer('ANSWER-FACT-1', { pointers: ['PTR-ONE'], left: 'LEFT-ONE' })],
    'F-0003': [childAnswer('ANSWER-FACT-2')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const msgs = requestsOf(e.provider, 'F-0001').map((c) => c.request.append).join('\n=====\n');
    assert.match(msgs, /ANSWER-FACT-1/);
    assert.match(msgs, /PTR-ONE/);
    assert.match(msgs, /Left in the world: LEFT-ONE/);
    assert.match(msgs, /Restate your frame/);
    assert.match(refusal, /restate/i);
    assert.match(refusal, /second descent without a restatement is refused/);
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.ok(frames.some((f) => f.id === 'F-0003'), 'the descent after state opened a child');
  });
});

test('a changing child\'s answer commits with a commit pointer; a read-only child\'s does not', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('W', ['f1']),
      act('descend', { question: 'Read the thing', use: 'u', readOnly: true }),
      stateCall('W', ['f1', 'read']),
      act('descend', { question: 'Change the thing', use: 'u', readOnly: false }),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('read it')],
    'F-0003': [childAnswer('changed it', { left: 'a new file' })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    assert.ok(e.commits.some((c) => /^F-0003: Change the thing/.test(c)), e.commits.join('|'));
    assert.ok(!e.commits.some((c) => /^F-0002:/.test(c)), 'a read-only answer does not commit');
    const frames = await createFrameStore(e.runDir(), clk).list();
    const f3 = frames.find((f) => f.id === 'F-0003')!;
    assert.ok(f3.answer?.pointers.some((p) => /^commit sha\d+/.test(p)), JSON.stringify(f3.answer));
    assert.equal(f3.answer?.left, 'a new file');
    const f2 = frames.find((f) => f.id === 'F-0002')!;
    assert.ok(!f2.answer?.pointers.some((p) => /^commit /.test(p)));
  });
});

test('the root answer commits too, since the root may change things', async () => {
  await withEnv({ 'F-0001': [rootAnswer()] }, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    assert.ok(e.commits.some((c) => /^F-0001:/.test(c)), e.commits.join('|'));
  });
});

test('line.md records the states, descent and answer; metrics count descents by from and readOnly and restatements', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('LINE-WANT', ['LINE-FACT'], ['LINE-OPEN']),
      act('descend', { question: 'LINE-QUESTION', use: 'LINE-USE' }),
      stateCall('LINE-WANT', ['LINE-FACT', 'LINE-FACT-2'], ['LINE-OPEN']),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('LINE-ANSWER', { left: 'LINE-LEFT' })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const line = readFileSync(join(e.runDir(), 'line.md'), 'utf8');
    for (const s of ['LINE-WANT', 'LINE-FACT', 'LINE-OPEN', 'LINE-QUESTION', 'LINE-USE', 'LINE-ANSWER', 'LINE-LEFT']) {
      assert.match(line, new RegExp(s), s);
    }
    assert.match(line, /F-0001 descends to F-0002 \(from line, may change/);
    assert.doesNotMatch(line, NO_LABELS);
    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.descents.line.count, 1);
    assert.equal(m.lead.descents.line.readOnly, 0);
    assert.equal(m.lead.descents.context.count, 0);
    assert.equal(m.lead.restatements, 1);
    const text = formatMetrics(m);
    assert.match(text, /descents:/);
    const descentsLine = text.split('\n').find((l) => l.includes('descents:')) ?? '';
    assert.doesNotMatch(descentsLine, /\b(look|try|make)\b/);
    assert.match(descentsLine, /from line 1/);
  });
});

test('metrics: a read-only descent from context counts under context with a read-only count', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('W', ['f1']),
      act('descend', { question: 'Q', use: 'u', from: 'context', readOnly: true }),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('seen')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const line = readFileSync(join(e.runDir(), 'line.md'), 'utf8');
    assert.match(line, /F-0001 descends to F-0002 \(from context, read-only/);
    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.descents.context.count, 1);
    assert.equal(m.lead.descents.context.readOnly, 1);
    assert.equal(m.lead.descents.line.count, 0);
  });
});

// ---------------------------------------------------------------- ANT-113: the row

test('ANT-113: a root lays out a row, descends for an item, restates after the return, changes the row, then drops it', async () => {
  let childRefusal = '';
  let secondDescent = '';
  const row1 = { kind: 'alternatives', items: [{ name: 'ALT-ONE', status: 'open' }, { name: 'ALT-TWO', status: 'open' }] };
  const row2 = { kind: 'alternatives', items: [{ name: 'ALT-ONE', status: 'chosen' }, { name: 'ALT-TWO', status: 'open' }] };
  const queues: Queues = {
    'F-0001': [
      act('state', { want: 'ROW-WANT', facts: ['f1'], row: row1 }),
      act('descend', { question: 'Work out ALT-ONE', use: 'weigh it', item: 'ALT-ONE' }),
      {
        turns: [
          () => ({ calls: [call('descend', { question: 'again', use: 'u', item: 'ALT-TWO' })] }),
          (ctx) => {
            secondDescent = ctx.results.map((r) => r.content).join('\n');
            return { calls: [call('state', { want: 'ROW-WANT', facts: ['f1', 'f2'], row: row2 })] };
          },
          () => ({ calls: [call('state', { want: 'ROW-WANT', facts: ['f1', 'f2'] })] }),
          () => ({ calls: [call('answer', { facts: ['root finished'], left: 'nothing' })] }),
        ],
      },
    ],
    'F-0002': [
      {
        turns: [
          () => ({ calls: [call('answer', { facts: ['ITEM-FACT'], left: 'nothing' })] }),
          (ctx) => {
            childRefusal = ctx.results.map((r) => r.content).join('\n');
            return { calls: [call('answer', { facts: ['ITEM-FACT'], left: 'nothing', toward: 'TOWARD-ENGINE' })] };
          },
        ],
      },
    ],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    assert.match(childRefusal, /toward/);
    assert.match(secondDescent, /restate/i);

    const store = createFrameStore(e.runDir(), clk);
    const child = (await store.list()).find((f) => f.id === 'F-0002')!;
    assert.equal(child.descent?.item?.name, 'ALT-ONE');
    assert.deepEqual(child.descent?.item?.others, ['ALT-TWO']);
    assert.equal(child.answer?.toward, 'TOWARD-ENGINE');

    const childPrompt = promptsOf(e.provider, 'F-0002');
    assert.match(childPrompt, /Your work/);
    assert.match(childPrompt, /ROW-WANT/);
    assert.match(childPrompt, /ALT-TWO/);

    const parentMsgs = requestsOf(e.provider, 'F-0001').map((c) => c.request.append).join('\n=====\n');
    assert.match(parentMsgs, /Toward the want: TOWARD-ENGINE/);
    assert.match(parentMsgs, /Carry your row forward/);
    assert.match(parentMsgs, /Row \(alternatives\):/);

    const line = readFileSync(join(e.runDir(), 'line.md'), 'utf8');
    assert.match(line, /Row \(alternatives, laid out\):/);
    assert.match(line, /Row \(alternatives, changed\):/);
    assert.match(line, /Row dropped \(alternatives; open items: ALT-TWO\)/);
    assert.match(line, /Item: ALT-ONE of a row of alternatives \(others: ALT-TWO\)/);
    assert.match(line, /for item ALT-ONE/);
    assert.match(line, /Toward: TOWARD-ENGINE/);

    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.rows.alternatives, 1);
    assert.equal(m.lead.rows.parts, 0);
    assert.equal(m.lead.rows.droppedBeforeCompletion, 1);
    assert.equal(m.lead.rows.itemDescents, 1);
    assert.equal(m.lead.rows.items.chosen, 1);
    assert.equal(m.lead.rows.items.open, 1);
    assert.equal(m.lead.rows.items.dropped, 0);
    const text = formatMetrics(m);
    const rowsLine = text.split('\n').find((l) => l.startsWith('rows:')) ?? '';
    assert.match(rowsLine, /alternatives 1/);
    assert.match(rowsLine, /dropped before completion 1/);
    assert.match(rowsLine, /item descents 1/);
  });
});

test('ANT-113: a row of parts finished and left standing counts its done items, none dropped before completion', async () => {
  const parts = (a: string, b: string) => ({ kind: 'parts', items: [{ name: 'P-ONE', status: a }, { name: 'P-TWO', status: b }] });
  const queues: Queues = {
    'F-0001': [
      {
        turns: [
          () => ({ calls: [call('state', { want: 'W', facts: ['f1'], row: parts('open', 'open') })] }),
          () => ({ calls: [call('state', { want: 'W', facts: ['f1'], row: parts('done', 'done') })] }),
          () => ({ calls: [call('answer', { facts: ['root finished'], left: 'nothing' })] }),
        ],
      },
    ],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.rows.parts, 1);
    assert.equal(m.lead.rows.alternatives, 0);
    assert.equal(m.lead.rows.items.done, 2);
    assert.equal(m.lead.rows.droppedBeforeCompletion, 0);
    assert.equal(m.lead.rows.itemDescents, 0);
  });
});

test('ANT-113: a run without rows prints no rows line in the metrics text', async () => {
  await withEnv({ 'F-0001': [rootAnswer()] }, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const text = formatMetrics(await buildMetrics(e.runDir()));
    assert.ok(!text.split('\n').some((l) => l.startsWith('rows:')));
  });
});

test('ANT-113: with lead.row false the tools carry no row, item or toward and the system prompt no row', async () => {
  const config: HarnessConfig = { ...BASE, lead: { ...BASE.lead, row: false } };
  await withEnv({ 'F-0001': [rootAnswer()] }, config, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const req = requestsOf(e.provider, 'F-0001')[0]!.request;
    const keys = (name: string) => Object.keys((req.tools.find((t) => t.name === name)?.schema ?? {}) as object);
    assert.ok(req.tools.some((t) => t.name === 'descend'));
    assert.ok(!keys('state').includes('row'), keys('state').join(','));
    assert.ok(!keys('descend').includes('item'), keys('descend').join(','));
    assert.ok(!keys('answer').includes('toward'), keys('answer').join(','));
    assert.doesNotMatch(req.system, /\brow\b/i);
  });
});

test('ANT-113: with lead.row (default) the root tools carry row, item and toward and the prompt explains the row', async () => {
  await withEnv({ 'F-0001': [rootAnswer()] }, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const req = requestsOf(e.provider, 'F-0001')[0]!.request;
    const keys = (name: string) => Object.keys((req.tools.find((t) => t.name === name)?.schema ?? {}) as object);
    assert.ok(keys('state').includes('row'));
    assert.ok(keys('descend').includes('item'));
    assert.ok(keys('answer').includes('toward'));
    assert.match(req.system, /\brow\b/);
  });
});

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
import { groundLabel } from '../src/core/engine/render.ts';
import { createStackEngine, type StackEngine } from '../src/core/engine/stack-engine.ts';
import type { HarnessEvent } from '../src/core/store/event-log.ts';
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
  events: Record<string, unknown>[];
  /** A fresh engine on an existing run dir, for resume. */
  makeEngine(runDir: string): StackEngine;
  runDir(): string;
}

async function withEnv(
  queues: Queues,
  config: HarnessConfig,
  fn: (e: Env) => Promise<void>,
  opts: { onEvent?: (ev: Record<string, unknown>, env: Env) => void } = {},
): Promise<void> {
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
    const events: Record<string, unknown>[] = [];
    const build = (runDir?: string): StackEngine =>
      createStackEngine({
        config,
        workdir,
        provider,
        clock: fixedClock('2026-12-21T10:00:00.000Z', 1000),
        git,
        runsDir: join(dir, 'runs'),
        ...(runDir ? { runDir } : {}),
        retryDelayMs: 0,
        freshRunner: (tools) => createFreshRunner(tools, { provider, workdir, clock: fixedClock('2026-12-21T10:00:00.000Z', 1000) }),
        renderReport: async () => 'REPORT',
        onEvent: (ev: HarnessEvent) => {
          events.push(ev as unknown as Record<string, unknown>);
          opts.onEvent?.(ev as unknown as Record<string, unknown>, env);
        },
      });
    const env: Env = {
      provider,
      engine: build(),
      commits,
      events,
      makeEngine(runDir) {
        env.engine = build(runDir);
        return env.engine;
      },
      runDir: () => env.engine.runDir!,
    };
    await fn(env);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const requestsOf = (p: FakeProvider, frame: string) => p.calls.filter((c) => c.request.frameId === frame);
const promptsOf = (p: FakeProvider, frame: string): string =>
  requestsOf(p, frame)
    .map((c) => JSON.stringify([c.request.prefix, c.request.append, c.conversation]))
    .join('\n');

const ROW = [
  { name: 'BET-A', why: 'WHY-A', standing: 'untried' },
  { name: 'SIDE-BET-SENTINEL', why: 'WHY-SIDE', standing: 'promising' },
];
const READINGS = ['READING-ONE', 'READING-TWO'];
const stateCall = (want: string, picture: string[], row: unknown[] = ROW) => act('state', { want, picture, readings: READINGS, row });
const descendArgs = (extra: Record<string, unknown> = {}) => ({
  bet: 'BET-A',
  for: 'FOR-TEXT',
  expect: 'EXPECT-TEXT',
  changes: 'CHANGES-TEXT',
  worth: 'WORTH-TEXT',
  compared: 'nothing, because this is a test',
  ...(extra.readOnly === true ? {} : { how: 'child' }),
  ...extra,
});
const descendCall = (extra: Record<string, unknown> = {}) => act('descend', descendArgs(extra));
const answerArgs = (happened: string[], extra: Record<string, unknown> = {}) => ({ happened, surprise: 'none', left: 'nothing', ground: 'want-met', ...extra });
const rootAnswer = () => act('answer', answerArgs(['root finished']));
const childAnswer = (fact: string, extra: Record<string, unknown> = {}) => act('answer', answerArgs([fact], extra));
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
      assert.doesNotMatch(req.system, /open questions?/i);
      assert.doesNotMatch(req.system, /line of questions/i);
      assert.doesNotMatch(req.system, /rows? of (alternatives|parts)|alternatives and parts/i);
      const partA = req.system.indexOf('Hold bets, not a plan');
      assert.ok(partA >= 0, 'part A is in the system prompt');
      assert.ok(partA < req.system.indexOf('### Your tools'), 'part A comes before the tool mechanics');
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
      descendCall({ tier: 'small', readOnly: false }),
      stateCall('W', ['f1', 'f2']),
      descendCall({ tier: 'medium', readOnly: false }),
      stateCall('W', ['f1', 'f2', 'f3']),
      descendCall({ tier: 'large', readOnly: false }),
      stateCall('W', ['f1', 'f2', 'f3', 'f4']),
      descendCall({ tier: 'small', readOnly: true }),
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
    assert.deepEqual([...ro.builtins].sort(), ['glob', 'grep', 'read', 'shell']);
    assert.ok(!ro.builtins.includes('edit' as never) && !ro.builtins.includes('write' as never), 'read-only child has an edit or write tool');
    const roNames = ro.tools.map((t) => t.name);
    for (const n of FRAME_TOOLS) assert.ok(roNames.includes(n), `read-only child lacks ${n}`);
  });
});

async function childTiers(config: HarnessConfig, descends: Record<string, unknown>[]): Promise<{ root: string; children: string[] }> {
  const rootCycles: FakeRunScript[] = [];
  const queues: Queues = {};
  descends.forEach((d, i) => {
    rootCycles.push(stateCall('W', Array.from({ length: i + 1 }, (_, k) => `f${k}`)));
    rootCycles.push(descendCall({ ...d }));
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
  const down = descendArgs({ tier: 'large', readOnly: false });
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
    'F-0005': [act('answer', answerArgs(['did the work'], { left: 'an increment' }))],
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
  const down = descendArgs({ readOnly: false });
  const config: HarnessConfig = { ...BASE, limits: { ...BASE.limits, maxDepth: 1 } };
  const queues: Queues = {
    'F-0001': [stateCall('W', ['f1']), act('descend', down), rootAnswer()],
    'F-0002': [stateCall('W2', ['g1']), act('answer', answerArgs(['did it myself']))],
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

test('line child (from line): first prompt has the line, bet, expectation and worth, not the parent\'s other bets, and no continuation fork', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('Improve performance', ['no telemetry yet']),
      descendCall({ from: 'line', expect: 'EXPECT-LINE', worth: 'WORTH-LINE' }),
      stateCall('Improve performance', ['no telemetry yet', 'timing works']),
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
    assert.match(prompt, /BET-A/);
    assert.match(prompt, /EXPECT-LINE/);
    assert.match(prompt, /WORTH-LINE/);
    assert.doesNotMatch(prompt, /SIDE-BET-SENTINEL/);
    const head = await createFrameStore(e.runDir(), clk).head('F-0002');
    assert.doesNotMatch(head, /SIDE-BET-SENTINEL/);
    assert.match(head, /EXPECT-LINE/);
    const f2 = (await createFrameStore(e.runDir(), clk).list()).find((f) => f.id === 'F-0002')!;
    assert.equal(f2.descent?.from, 'line');
    assert.equal(f2.descent?.readOnly, false);
  });
});

test('from omitted: the child starts from the parent\'s context, forks its anchor, and its first message has the expectation and worth', async () => {
  const queues: Queues = {
    'F-0001': [stateCall('W', ['f1']), descendCall({ expect: 'EXPECT-FORK', worth: 'WORTH-FORK' }), rootAnswer()],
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
    assert.match(first.append, /BET-A/);
    assert.match(first.append, /EXPECT-FORK/);
    assert.match(first.append, /WORTH-FORK/);
    const f2 = (await store.list()).find((f) => f.id === 'F-0002')!;
    assert.equal(f2.descent?.from, 'context');
  });
});

test('the answer reaches the parent\'s next cycle; a second descent without restating is refused; after state it works', async () => {
  let refusal = '';
  const queues: Queues = {
    'F-0001': [
      stateCall('W', ['f1']),
      descendCall({ expect: 'EXPECT-ONE' }),
      // next cycle: descend again without restating
      {
        turns: [
          () => ({ calls: [call('descend', descendArgs())] }),
          (ctx) => {
            refusal = ctx.results.map((r) => r.content).join('\n');
            return { calls: [call('state', { want: 'W', picture: ['f1', 'learned'], readings: READINGS, row: ROW })] };
          },
          () => ({ calls: [call('descend', descendArgs())] }),
        ],
      },
      rootAnswer(),
    ],
    'F-0002': [
      childAnswer('ANSWER-FACT-1', { pointers: ['PTR-ONE'], left: 'LEFT-ONE', surprise: 'SURPRISE-ONE', above: 'ABOVE-ONE', ground: 'worth-spent' }),
    ],
    'F-0003': [childAnswer('ANSWER-FACT-2')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const msgs = requestsOf(e.provider, 'F-0001').map((c) => c.request.append).join('\n=====\n');
    for (const s of ['EXPECT-ONE', 'ANSWER-FACT-1', 'PTR-ONE', 'LEFT-ONE', 'SURPRISE-ONE', 'ABOVE-ONE']) assert.match(msgs, new RegExp(s), s);
    assert.match(msgs, /You expected/);
    assert.ok(msgs.includes(groundLabel('worth-spent')));
    assert.match(msgs, /Restate/i);
    assert.match(refusal, /restate/i);
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.ok(frames.some((f) => f.id === 'F-0003'), 'the descent after state opened a child');
  });
});

test('descend without a state is refused with a message to state first; after state it works', async () => {
  let refusal = '';
  const queues: Queues = {
    'F-0001': [
      {
        turns: [
          () => ({ calls: [call('descend', descendArgs())] }),
          (ctx) => {
            refusal = ctx.results.map((r) => r.content).join('\n');
            return { calls: [call('state', { want: 'W', picture: ['f1'], readings: READINGS, row: ROW })] };
          },
          () => ({ calls: [call('descend', descendArgs())] }),
        ],
      },
      rootAnswer(),
    ],
    'F-0002': [childAnswer('x')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    assert.match(refusal, /state/i);
    assert.ok((await createFrameStore(e.runDir(), clk).list()).some((f) => f.id === 'F-0002'));
  });
});

test('a changing child\'s answer commits with a commit pointer; a read-only child\'s does not', async () => {
  const queues: Queues = {
    'F-0001': [
      stateCall('W', ['f1']),
      descendCall({ readOnly: true }),
      stateCall('W', ['f1', 'read']),
      descendCall({ readOnly: false }),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('read it')],
    'F-0003': [childAnswer('changed it', { left: 'a new file' })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    assert.ok(e.commits.some((c) => /^F-0003:/.test(c)), e.commits.join('|'));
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

// ---------------------------------------------------------------- records (ANT-114)

const recordQueues = (): Queues => ({
  'F-0001': [
    stateCall('LINE-WANT', ['LINE-PIC']),
    descendCall({ from: 'line', expect: 'LINE-EXPECT', changes: 'LINE-CHANGES', worth: 'LINE-WORTH' }),
    stateCall('LINE-WANT', ['LINE-PIC', 'LINE-PIC-2'], [{ name: 'BET-A', why: 'WHY-A', standing: 'good-enough' }, ROW[1]]),
    rootAnswer(),
  ],
  'F-0002': [childAnswer('LINE-HAPPENED', { left: 'LINE-LEFT', surprise: 'LINE-SURPRISE', ground: 'worth-spent' })],
});

test('line.md and frame.json hold the expectation, the surprise and the ground', async () => {
  await withEnv(recordQueues(), BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const line = readFileSync(join(e.runDir(), 'line.md'), 'utf8');
    for (const s of ['LINE-WANT', 'LINE-PIC', 'BET-A', 'LINE-EXPECT', 'LINE-CHANGES', 'LINE-WORTH', 'LINE-HAPPENED', 'LINE-LEFT', 'LINE-SURPRISE']) {
      assert.match(line, new RegExp(s), s);
    }
    for (const label of ['Bet:', 'Expects:', 'Changes:', 'Worth:', 'Surprise:', 'Ground:']) assert.ok(line.includes(label), label);
    assert.match(line, /Row \(laid out\)/);
    assert.match(line, /Row \(changed\)/);
    assert.match(line, /F-0001 descends to F-0002 \(from line, may change/);
    const f2 = (await createFrameStore(e.runDir(), clk).list()).find((f) => f.id === 'F-0002')!;
    assert.equal(f2.descent?.bet, 'BET-A');
    assert.equal(f2.descent?.expect, 'LINE-EXPECT');
    assert.equal(f2.descent?.worth, 'LINE-WORTH');
    assert.equal(f2.answer?.surprise, 'LINE-SURPRISE');
    assert.equal(f2.answer?.ground, 'worth-spent');
    const root = (await createFrameStore(e.runDir(), clk).list()).find((f) => f.id === 'F-0001')!;
    assert.equal(root.state?.row.find((b) => b.name === 'BET-A')?.standing, 'good-enough');
  });
});

test('metrics: per-frame expect, surprise and ground; lead behaviour counts; a behaviour line in the text', async () => {
  await withEnv(recordQueues(), BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.descents.line.count, 1);
    assert.equal(m.lead.descents.line.readOnly, 0);
    assert.equal(m.lead.descents.context.count, 0);
    assert.equal(m.lead.restatements, 1);
    const b = m.lead.behaviour;
    assert.equal(b.descents, 1);
    assert.equal(b.withExpectation, 1);
    assert.ok(b.answers >= 1);
    assert.ok(b.surprised >= 1);
    assert.equal(b.restatements, 1);
    assert.equal(b.rowChanges, 1);
    assert.equal(b.grounds['worth-spent'], 1);
    assert.equal(b.early, 0);
    const flat: typeof m.frames = [];
    const walk = (fs: typeof m.frames): void => fs.forEach((f) => (flat.push(f), walk(f.children)));
    walk(m.frames);
    const child = flat.find((f) => f.id === 'F-0002')!;
    assert.equal(child.bet, 'BET-A');
    assert.equal(child.expect, 'LINE-EXPECT');
    assert.equal(child.surprise, 'LINE-SURPRISE');
    assert.equal(child.ground, 'worth-spent');
    const text = formatMetrics(m);
    const descentsLine = text.split('\n').find((l) => l.includes('descents:')) ?? '';
    assert.match(descentsLine, /from line 1/);
    assert.ok(text.split('\n').some((l) => l.startsWith('behaviour:')), text);
  });
});

const noSurpriseAnswer = (fact: string, extra: Record<string, unknown> = {}) => {
  const args: Record<string, unknown> = answerArgs([fact], extra);
  delete args.surprise;
  return act('answer', args);
};

test('a run with readings and an answer without a surprise: readings in line.md, no Surprise line, resume message without one, not counted surprised', async () => {
  const queues: Queues = {
    'F-0001': [stateCall('LINE-WANT', ['LINE-PIC']), descendCall(), stateCall('LINE-WANT', ['LINE-PIC', 'more']), noSurpriseAnswer('root finished')],
    'F-0002': [noSurpriseAnswer('QUIET-HAPPENED', { left: 'QUIET-LEFT' })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const line = readFileSync(join(e.runDir(), 'line.md'), 'utf8');
    for (const s of ['READING-ONE', 'READING-TWO', 'QUIET-HAPPENED']) assert.match(line, new RegExp(s), s);
    assert.doesNotMatch(line, /Surprise:/);
    const msgs = requestsOf(e.provider, 'F-0001').map((c) => c.request.append).join('\n=====\n');
    assert.match(msgs, /QUIET-HAPPENED/);
    assert.doesNotMatch(msgs, /Surprise:/);
    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.behaviour.surprised, 0);
    assert.equal(m.lead.behaviour.withReadings, 1);
  });
});

test('metrics: a given surprise counts as surprised; a "none" surprise does not; the behaviour line reports frames with readings', async () => {
  await withEnv(recordQueues(), BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.behaviour.surprised, 1);
    assert.equal(m.lead.behaviour.withReadings, 1);
    const line = formatMetrics(m).split('\n').find((l) => l.startsWith('behaviour:')) ?? '';
    assert.match(line, /readings stated in 1 frame/);
  });
  const none: Queues = { ...recordQueues(), 'F-0002': [childAnswer('x')] };
  await withEnv(none, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    assert.equal((await buildMetrics(e.runDir())).lead.behaviour.surprised, 0);
  });
});

test('metrics: a descent that ends early counts under early; a read-only descent from context counts under context', async () => {
  const queues: Queues = {
    'F-0001': [stateCall('W', ['f1']), descendCall({ from: 'context', readOnly: true }), rootAnswer()],
    'F-0002': [childAnswer('seen', { ground: 'want-no-longer-holds' })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const line = readFileSync(join(e.runDir(), 'line.md'), 'utf8');
    assert.match(line, /F-0001 descends to F-0002 \(from context, read-only/);
    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.descents.context.count, 1);
    assert.equal(m.lead.descents.context.readOnly, 1);
    assert.equal(m.lead.descents.line.count, 0);
    assert.equal(m.lead.behaviour.grounds['want-no-longer-holds'], 1);
    assert.equal(m.lead.behaviour.early, 1);
  });
});

test('metrics: a run without descents prints no behaviour line', async () => {
  await withEnv({ 'F-0001': [rootAnswer()] }, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const text = formatMetrics(await buildMetrics(e.runDir()));
    assert.ok(!text.split('\n').some((l) => l.startsWith('behaviour:')));
  });
});

test('metrics and watch read frame records of the old shape without throwing', async () => {
  await withEnv(recordQueues(), BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const store = createFrameStore(e.runDir(), clk);
    await store.update('F-0001', {
      state: { want: 'OLD-WANT', facts: ['OLD-FACT'], open: ['OLD-OPEN'], now: 'n', row: { kind: 'alternatives', items: [{ name: 'X', status: 'open' }] }, newest: ['OLD-FACT'], version: 1, at: 't' } as never,
    });
    await store.update('F-0002', {
      descent: { question: 'OLD-QUESTION', use: 'u', from: 'line', readOnly: false } as never,
      answer: { facts: ['OLD-ANSWER'], pointers: [], reframe: 'r', left: 'l' } as never,
    });
    const m = await buildMetrics(e.runDir());
    assert.ok(m.frames.length > 0);
    assert.equal(typeof formatMetrics(m), 'string');
  });
});

test('the system prompt is part A of the frame prompt: way of working first, no open questions or rows of alternatives', async () => {
  await withEnv({ 'F-0001': [rootAnswer()] }, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const req = requestsOf(e.provider, 'F-0001')[0]!.request;
    const how = req.system.indexOf('### How to work');
    assert.ok(how >= 0 && req.system.indexOf('### Your tools') > how);
    assert.doesNotMatch(req.system, /open question|line of questions|alternatives/i);
    const keys = (name: string) => Object.keys((req.tools.find((t) => t.name === name)?.schema ?? {}) as object);
    assert.ok(keys('state').includes('row'));
    assert.ok(keys('descend').includes('expect'));
    assert.ok(keys('answer').includes('ground'));
  });
});

// ---------------------------------------------------------------- the trial (ANT-121)

const TROW = [
  { name: 'BET-ALPHA', why: 'WHY-ALPHA', standing: 'untried' },
  { name: 'BET-BRAVO', why: 'WHY-BRAVO', standing: 'untried' },
  { name: 'BET-CHARLIE', why: 'WHY-CHARLIE', standing: 'untried' },
];
const trialCall = (...names: string[]) =>
  act('descend', {
    rivals: names.map((n) => ({ bet: n, expect: `EXPECT-OF-${n}` })),
    for: 'FOR-TRIAL',
    changes: 'CHANGES-TRIAL',
    worth: 'WORTH-TRIAL',
  });
const tstate = (...picture: string[]) => stateCall('W', picture, TROW);
const joined = (p: FakeProvider, frame: string): string => requestsOf(p, frame).map((c) => c.request.append).join('\n=====\n');
const START = { kind: 'text', source: 'Improve the widget' } as const;

test('trial E1: a trial of 2 runs two read-only children from the parent\'s anchor, one after another, and returns both answers once', async () => {
  let refusal = '';
  const queues: Queues = {
    'F-0001': [
      tstate('f1'),
      trialCall('BET-ALPHA', 'BET-BRAVO'),
      {
        turns: [
          () => ({ calls: [call('descend', { ...descendArgs(), bet: 'BET-CHARLIE' })] }),
          (ctx) => {
            refusal = ctx.results.map((r) => r.content).join('\n');
            return { calls: [call('state', { want: 'W', picture: ['f1', 'trial seen'], readings: READINGS, row: TROW })] };
          },
          () => ({ calls: [call('answer', answerArgs(['root finished']))] }),
        ],
      },
    ],
    'F-0002': [childAnswer('ANSWER-RIVAL-ONE', { pointers: ['PTR-RIVAL-ONE'] })],
    'F-0003': [childAnswer('ANSWER-RIVAL-TWO', { pointers: ['PTR-RIVAL-TWO'] })],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    const store = createFrameStore(e.runDir(), clk);
    const frames = await store.list();
    assert.deepEqual(frames.map((f) => f.id).sort(), ['F-0001', 'F-0002', 'F-0003']);
    const parent = frames.find((f) => f.id === 'F-0001')!;
    for (const id of ['F-0002', 'F-0003']) {
      const f = frames.find((x) => x.id === id)!;
      assert.equal(f.parent, 'F-0001');
      assert.equal(f.descent?.from, 'context', id);
      assert.equal(f.descent?.readOnly, true, id);
      const req = requestsOf(e.provider, id)[0]!.request;
      assert.deepEqual(req.continuation, parent.anchor!.continuation, `${id} forks the same point`);
      assert.deepEqual([...req.builtins].sort(), ['glob', 'grep', 'read', 'shell'], id);
    }
    // each rival's first message names its own way and no other
    const first2 = requestsOf(e.provider, 'F-0002')[0]!.request.append;
    const first3 = requestsOf(e.provider, 'F-0003')[0]!.request.append;
    assert.match(first2, /rival 1 of 2/);
    assert.match(first3, /rival 2 of 2/);
    assert.match(first2, /BET-ALPHA/);
    assert.match(first3, /BET-BRAVO/);
    assert.doesNotMatch(first2, /BET-BRAVO|EXPECT-OF-BET-BRAVO/);
    assert.doesNotMatch(first3, /BET-ALPHA|EXPECT-OF-BET-ALPHA/);
    const p3 = promptsOf(e.provider, 'F-0003');
    assert.match(p3, /rival 2 of 2/);
    assert.match(p3, /BET-BRAVO/);
    assert.doesNotMatch(p3, /BET-ALPHA/);
    assert.doesNotMatch(p3, /ANSWER-RIVAL-ONE/);
    // the rivals run one after another and the parent does not speak between them
    const order: string[] = [];
    for (const c of e.provider.calls) if (order.at(-1) !== c.request.frameId) order.push(c.request.frameId);
    const from2 = order.indexOf('F-0002');
    assert.deepEqual(order.slice(from2, from2 + 3), ['F-0002', 'F-0003', 'F-0001']);
    // both answers arrive in one message, under their names
    const msg = requestsOf(e.provider, 'F-0001').map((c) => c.request.append).find((a) => a.includes('ANSWER-RIVAL-ONE'));
    assert.ok(msg, 'the parent got the first answer');
    for (const s of ['ANSWER-RIVAL-TWO', 'PTR-RIVAL-ONE', 'PTR-RIVAL-TWO', 'BET-ALPHA', 'BET-BRAVO']) assert.match(msg, new RegExp(s), s);
    assert.ok(msg.indexOf('BET-ALPHA') < msg.indexOf('ANSWER-RIVAL-ONE') && msg.indexOf('ANSWER-RIVAL-ONE') < msg.indexOf('BET-BRAVO'));
    assert.ok(msg.indexOf('BET-BRAVO') < msg.indexOf('ANSWER-RIVAL-TWO'));
    for (const a of requestsOf(e.provider, 'F-0001').map((c) => c.request.append)) {
      assert.equal(a.includes('ANSWER-RIVAL-ONE'), a.includes('ANSWER-RIVAL-TWO'), 'the answers never arrive apart');
    }
    // a descend before the restatement is refused
    assert.match(refusal, /restate/i);
    assert.match(refusal, /F-0002/);
    assert.equal(parent.trials?.length, 1);
  });
});

test('trial E2: a trial of 3 opens three read-only children and delivers three answers in one message', async () => {
  const queues: Queues = {
    'F-0001': [tstate('f1'), trialCall('BET-ALPHA', 'BET-BRAVO', 'BET-CHARLIE'), rootAnswer()],
    'F-0002': [childAnswer('ANSWER-ONE')],
    'F-0003': [childAnswer('ANSWER-TWO')],
    'F-0004': [childAnswer('ANSWER-THREE')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.equal(frames.length, 4);
    for (const id of ['F-0002', 'F-0003', 'F-0004']) {
      const f = frames.find((x) => x.id === id)!;
      assert.equal(f.descent?.readOnly, true);
      assert.equal(f.descent?.trial?.of, 3);
    }
    assert.deepEqual(['F-0002', 'F-0003', 'F-0004'].map((id) => frames.find((x) => x.id === id)!.descent?.trial?.index), [1, 2, 3]);
    assert.match(requestsOf(e.provider, 'F-0004')[0]!.request.append, /rival 3 of 3/);
    const msg = requestsOf(e.provider, 'F-0001').map((c) => c.request.append).find((a) => a.includes('ANSWER-ONE'))!;
    for (const s of ['ANSWER-TWO', 'ANSWER-THREE', 'BET-CHARLIE']) assert.match(msg, new RegExp(s), s);
  });
});

test('trial E3: a rival that fails does not lose the others\' answers; the next rival still runs', async () => {
  const queues: Queues = {
    'F-0001': [tstate('f1'), trialCall('BET-ALPHA', 'BET-BRAVO'), rootAnswer()],
    'F-0002': [act('fail_step', { reason: 'RIVAL-ONE-BROKE' })],
    'F-0003': [childAnswer('ANSWER-RIVAL-TWO')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.ok(frames.some((f) => f.id === 'F-0003'), 'rival 2 ran');
    const msg = requestsOf(e.provider, 'F-0001').map((c) => c.request.append).find((a) => a.includes('ANSWER-RIVAL-TWO'));
    assert.ok(msg, 'the answer of rival 2 reached the parent');
    assert.match(msg, /BET-ALPHA/);
    assert.match(msg, /BET-BRAVO/);
    assert.match(msg, /RIVAL-ONE-BROKE|failed/i);
  });
});

test('trial E4: a run stopped after the first rival answered resumes with the second rival and delivers both answers', async () => {
  const queues: Queues = {
    'F-0001': [tstate('f1'), trialCall('BET-ALPHA', 'BET-BRAVO'), rootAnswer()],
    'F-0002': [childAnswer('ANSWER-RIVAL-ONE')],
    'F-0003': [childAnswer('ANSWER-RIVAL-TWO')],
  };
  let fired = false;
  await withEnv(
    queues,
    BASE,
    async (e) => {
      const rec = await e.engine.start(START);
      assert.equal(rec.status, 'interrupted');
      const dir = e.runDir();
      const mid = await createFrameStore(dir, clk).list();
      assert.ok(mid.some((f) => f.id === 'F-0002' && f.status === 'done'));
      assert.ok(!mid.some((f) => f.id === 'F-0003'), 'rival 2 has no frame yet');
      const final = await e.makeEngine(dir).resume({});
      assert.equal(final.status, 'done');
      const frames = await createFrameStore(dir, clk).list();
      assert.ok(frames.some((f) => f.id === 'F-0003'), 'rival 2 was created on resume');
      const msg = requestsOf(e.provider, 'F-0001').map((c) => c.request.append).find((a) => a.includes('ANSWER-RIVAL-ONE'));
      assert.ok(msg, 'the answers were delivered');
      assert.match(msg, /ANSWER-RIVAL-TWO/);
      assert.equal(requestsOf(e.provider, 'F-0003')[0]!.request.continuation !== undefined, true, 'rival 2 still forks the parent');
      const parent = frames.find((f) => f.id === 'F-0001')!;
      assert.ok(parent.trials?.[0]?.deliveredAt);
      assert.deepEqual(parent.trials?.[0]?.children, ['F-0002', 'F-0003']);
    },
    {
      onEvent: (ev, env) => {
        if (!fired && ev.type === 'pop' && ev.frame === 'F-0002') {
          fired = true;
          void env.engine.interrupt();
        }
      },
    },
  );
});

test('compared E5: the question is put once through the engine, the answer is recorded in line.md, and a later changing descent is not asked', async () => {
  let refusal = '';
  const noCmp = (over: Record<string, unknown> = {}) => {
    const a: Record<string, unknown> = descendArgs(over);
    delete a.compared;
    return a;
  };
  const queues: Queues = {
    'F-0001': [
      tstate('f1'),
      {
        turns: [
          () => ({ calls: [call('descend', { ...noCmp(), bet: 'BET-ALPHA', readOnly: false })] }),
          (ctx) => {
            refusal = ctx.results.map((r) => r.content).join('\n');
            return { calls: [call('descend', { ...noCmp(), bet: 'BET-ALPHA', readOnly: false, compared: 'COMPARED-ENGINE-TEXT' })] };
          },
        ],
      },
      tstate('f1', 'f2'),
      act('descend', { ...noCmp(), bet: 'BET-BRAVO', readOnly: false }),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('built one')],
    'F-0003': [childAnswer('built two')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    assert.match(refusal, /what did you compare this way against, counting what is already there/);
    const line = readFileSync(join(e.runDir(), 'line.md'), 'utf8');
    assert.match(line, /Compared: COMPARED-ENGINE-TEXT/);
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.equal(frames.find((f) => f.id === 'F-0002')?.descent?.compared, 'COMPARED-ENGINE-TEXT');
    assert.equal(frames.find((f) => f.id === 'F-0003')?.descent?.compared, undefined, 'the second changing descent went through unasked');
    assert.ok(e.events.some((ev) => ev.type === 'descent' && ev.child === 'F-0002' && ev.compared === 'COMPARED-ENGINE-TEXT'));
  });
});

test('trial E6: line.md, frame records, events and the behaviour line show the trial, its rivals and each compared answer', async () => {
  const noCmp = (over: Record<string, unknown>) => {
    const a: Record<string, unknown> = descendArgs(over);
    delete a.compared;
    return a;
  };
  const queues: Queues = {
    'F-0001': [
      tstate('f1'),
      trialCall('BET-ALPHA', 'BET-BRAVO'),
      tstate('f1', 'f2'),
      act('descend', { ...noCmp({ bet: 'BET-ALPHA', readOnly: false }), compared: 'nothing, because tiny' }),
      tstate('f1', 'f2', 'f3'),
      act('descend', { ...noCmp({ bet: 'BET-BRAVO', readOnly: false }), compared: 'a list view and a grid view' }),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('ANSWER-RIVAL-ONE')],
    'F-0003': [childAnswer('ANSWER-RIVAL-TWO')],
    'F-0004': [childAnswer('built one')],
    'F-0005': [childAnswer('built two')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    const line = readFileSync(join(e.runDir(), 'line.md'), 'utf8');
    assert.match(line, /holds trial F-0001\/T1 \(2 rivals/);
    assert.match(line, /trial F-0001\/T1 delivered to F-0001/);
    assert.match(line, /rival 1 of 2/);
    assert.match(line, /rival 2 of 2/);
    assert.match(line, /expects: EXPECT-OF-BET-ALPHA/);
    assert.match(line, /Compared: nothing, because tiny/);
    assert.match(line, /Compared: a list view and a grid view/);
    const frames = await createFrameStore(e.runDir(), clk).list();
    const parent = frames.find((f) => f.id === 'F-0001')!;
    const t = parent.trials?.[0];
    assert.equal(t?.id, 'F-0001/T1');
    assert.deepEqual(t?.rivals.map((r) => [r.bet, r.expect]), [['BET-ALPHA', 'EXPECT-OF-BET-ALPHA'], ['BET-BRAVO', 'EXPECT-OF-BET-BRAVO']]);
    assert.deepEqual(t?.children, ['F-0002', 'F-0003']);
    assert.ok(t?.deliveredAt);
    for (const [id, i] of [['F-0002', 1], ['F-0003', 2]] as const) {
      const f = frames.find((x) => x.id === id)!;
      assert.deepEqual(f.descent?.trial, { id: 'F-0001/T1', index: i, of: 2 });
      assert.ok(f.answer, `${id} has its answer`);
    }
    assert.equal(frames.find((f) => f.id === 'F-0004')?.descent?.compared, 'nothing, because tiny');
    // events
    const tev = e.events.find((ev) => ev.type === 'trial');
    assert.ok(tev && tev.frame === 'F-0001' && tev.trial === 'F-0001/T1' && tev.rivals === 2, JSON.stringify(tev));
    const end = e.events.find((ev) => ev.type === 'trial_end');
    assert.ok(end && end.trial === 'F-0001/T1' && end.answered === 2, JSON.stringify(end));
    const rd = e.events.filter((ev) => ev.type === 'descent' && ev.trial === 'F-0001/T1');
    assert.deepEqual(rd.map((ev) => [ev.child, ev.rival, ev.of]), [['F-0002', 1, 2], ['F-0003', 2, 2]]);
    // metrics
    const m = await buildMetrics(e.runDir());
    const b = m.lead.behaviour;
    assert.equal(b.trials, 1);
    assert.equal(b.rivals, 2);
    assert.equal(b.comparedNamed, 1);
    assert.equal(b.comparedNothing, 1);
    const bl = formatMetrics(m).split('\n').find((l) => l.startsWith('behaviour:')) ?? '';
    assert.match(bl, /trials 1 \(2 rivals\); compared 1 named, 1 nothing/);
  });
});

// ---------------------------------------------------------------- state versions as files (ANT-124)

const readVersion = (runDir: string, frame: string, n: number): Record<string, any> =>
  JSON.parse(readFileSync(join(runDir, 'frames', frame, 'states', `v${n}.json`), 'utf8'));

test('every state call leaves frames/<id>/states/vN.json with the state and what it restated', async () => {
  const queues: Queues = {
    'F-0001': [stateCall('W1', ['p1']), descendCall(), stateCall('W2', ['p1', 'p2']), rootAnswer()],
    'F-0002': [childAnswer('ANSWER-ONE')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    const v1 = readVersion(e.runDir(), 'F-0001', 1);
    const v2 = readVersion(e.runDir(), 'F-0001', 2);
    assert.equal(v1.version, 1);
    assert.equal(v2.version, 2);
    assert.equal(typeof v1.at, 'string');
    assert.equal(v1.state.want, 'W1');
    assert.equal(v2.state.want, 'W2');
    assert.deepEqual(v1.restatedAfter, []);
    assert.deepEqual(v2.restatedAfter, ['F-0002']);
    assert.ok(!existsSync(join(e.runDir(), 'frames', 'F-0001', 'states', 'v3.json')));
  });
});

test('a restatement after a trial of 3 records the three children in restatedAfter', async () => {
  const queues: Queues = {
    'F-0001': [tstate('f1'), trialCall('BET-ALPHA', 'BET-BRAVO', 'BET-CHARLIE'), tstate('f1', 'f2'), rootAnswer()],
    'F-0002': [childAnswer('ONE')],
    'F-0003': [childAnswer('TWO')],
    'F-0004': [childAnswer('THREE')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    assert.deepEqual(readVersion(e.runDir(), 'F-0001', 2).restatedAfter, ['F-0002', 'F-0003', 'F-0004']);
  });
});

test('metrics: row-of-one questions are counted, with those followed by a descent, on the behaviour line (ANT-127)', async () => {
  const oneRow = [{ name: 'BET-A', why: 'WHY-A', standing: 'untried' }];
  const followed: Queues = {
    'F-0001': [
      stateCall('W', ['f1'], oneRow),
      { turns: [() => ({ calls: [call('descend', descendArgs())] }), () => ({ calls: [call('descend', descendArgs())] })] },
      rootAnswer(),
    ],
    'F-0002': [childAnswer('seen')],
  };
  await withEnv(followed, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.behaviour.rowOneAsked, 1);
    assert.equal(m.lead.behaviour.rowOneDescended, 1);
    const line = formatMetrics(m).split('\n').find((l) => l.startsWith('behaviour:')) ?? '';
    assert.match(line, /row-of-one questions 1 \(1 followed by a descent\)/);
  });
  const notFollowed: Queues = {
    'F-0001': [
      stateCall('W', ['f1'], oneRow),
      { turns: [() => ({ calls: [call('descend', descendArgs())] }), () => ({ calls: [call('answer', answerArgs(['did it myself']))] })] },
    ],
  };
  await withEnv(notFollowed, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Improve the widget' })).status, 'done');
    const m = await buildMetrics(e.runDir());
    assert.equal(m.lead.behaviour.rowOneAsked, 1);
    assert.equal(m.lead.behaviour.rowOneDescended, 0);
    const line = formatMetrics(m).split('\n').find((l) => l.startsWith('behaviour:')) ?? '';
    assert.match(line, /row-of-one questions 1 \(0 followed by a descent\)/);
  });
});

// ---------------------------------------------------------------- whose the how is (ANT-135)

const behaviourLine = async (e: Env): Promise<string> => formatMetrics(await buildMetrics(e.runDir())).split('\n').find((l) => l.startsWith('behaviour:')) ?? '';
const trialInput = (...names: string[]) => ({
  rivals: names.map((n) => ({ bet: n, expect: `EXPECT-OF-${n}` })),
  for: 'FOR-TRIAL',
  changes: 'CHANGES-TRIAL',
  worth: 'WORTH-TRIAL',
});

test('how E1: the descent record, the descent event and line.md carry How for a changing descent; a read-only descent carries none', async () => {
  const queues: Queues = {
    'F-0001': [
      tstate('f1'),
      descendCall({ bet: 'BET-ALPHA', readOnly: true }),
      tstate('f1', 'f2'),
      descendCall({ bet: 'BET-ALPHA', readOnly: false, how: 'child' }),
      tstate('f1', 'f2', 'f3'),
      {
        turns: [
          () => ({ calls: [call('descend', descendArgs({ bet: 'BET-BRAVO', readOnly: false, how: 'settled' }))] }),
          () => ({ calls: [call('descend', descendArgs({ bet: 'BET-BRAVO', readOnly: false, how: 'settled' }))] }),
        ],
      },
      rootAnswer(),
    ],
    'F-0002': [childAnswer('looked')],
    'F-0003': [childAnswer('built one')],
    'F-0004': [childAnswer('built two')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.equal(frames.find((f) => f.id === 'F-0002')?.descent?.how, undefined);
    assert.equal(frames.find((f) => f.id === 'F-0003')?.descent?.how, 'child');
    assert.equal(frames.find((f) => f.id === 'F-0004')?.descent?.how, 'settled');
    const line = readFileSync(join(e.runDir(), 'line.md'), 'utf8');
    assert.match(line, /How: child/);
    assert.match(line, /How: settled/);
    assert.equal((line.match(/How:/g) ?? []).length, 2, 'only the two changing descents carry How');
    assert.equal(e.events.find((ev) => ev.type === 'descent' && ev.child === 'F-0003')?.how, 'child');
    assert.equal(e.events.find((ev) => ev.type === 'descent' && ev.child === 'F-0004')?.how, 'settled');
  });
});

test('how E2: the child head says whose the how is', async () => {
  const queues: Queues = {
    'F-0001': [
      tstate('f1'),
      descendCall({ bet: 'BET-ALPHA', readOnly: true }),
      tstate('f1', 'f2'),
      descendCall({ bet: 'BET-BRAVO', how: 'settled' }),
      tstate('f1', 'f2', 'f3'),
      descendCall({ bet: 'BET-CHARLIE', how: 'child' }),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('looked')],
    'F-0003': [childAnswer('built settled')],
    'F-0004': [childAnswer('built child')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    assert.match(joined(e.provider, 'F-0003'), /## The how is settled/);
    assert.doesNotMatch(joined(e.provider, 'F-0003'), /## The how is yours/);
    assert.match(joined(e.provider, 'F-0004'), /## The how is yours/);
    assert.doesNotMatch(joined(e.provider, 'F-0002'), /## The how is/);
  });
});

test('how E3: metrics count how child and how settled on the behaviour line', async () => {
  const queues: Queues = {
    'F-0001': [tstate('f1'), descendCall({ bet: 'BET-ALPHA', how: 'child' }), tstate('f1', 'f2'), descendCall({ bet: 'BET-BRAVO', how: 'child' }), rootAnswer()],
    'F-0002': [childAnswer('one')],
    'F-0003': [childAnswer('two')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    assert.match(await behaviourLine(e), /how: child 2, settled 0; settled-how questions 0 \(0 then a trial, 0 then how: child, 0 kept\)/);
  });
});

test('how E4: a settled-how question followed by a trial is counted as such', async () => {
  const queues: Queues = {
    'F-0001': [
      tstate('f1'),
      {
        turns: [
          () => ({ calls: [call('descend', descendArgs({ bet: 'BET-ALPHA', how: 'settled' }))] }),
          () => ({ calls: [call('descend', trialInput('BET-ALPHA', 'BET-BRAVO'))] }),
        ],
      },
      tstate('f1', 'tried'),
      rootAnswer(),
    ],
    'F-0002': [childAnswer('rival one')],
    'F-0003': [childAnswer('rival two')],
  };
  await withEnv(queues, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    assert.match(await behaviourLine(e), /how: child 0, settled 0; settled-how questions 1 \(1 then a trial, 0 then how: child, 0 kept\)/);
  });
});

test('how E5: a settled-how question followed by how child, and one followed by the same settled how, are counted', async () => {
  const toChild: Queues = {
    'F-0001': [
      tstate('f1'),
      {
        turns: [
          () => ({ calls: [call('descend', descendArgs({ bet: 'BET-ALPHA', how: 'settled' }))] }),
          () => ({ calls: [call('descend', descendArgs({ bet: 'BET-ALPHA', how: 'child' }))] }),
        ],
      },
      rootAnswer(),
    ],
    'F-0002': [childAnswer('built')],
  };
  await withEnv(toChild, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    assert.match(await behaviourLine(e), /how: child 1, settled 0; settled-how questions 1 \(0 then a trial, 1 then how: child, 0 kept\)/);
  });
  const kept: Queues = {
    'F-0001': [
      tstate('f1'),
      {
        turns: [
          () => ({ calls: [call('descend', descendArgs({ bet: 'BET-ALPHA', how: 'settled' }))] }),
          () => ({ calls: [call('descend', descendArgs({ bet: 'BET-ALPHA', how: 'settled' }))] }),
        ],
      },
      rootAnswer(),
    ],
    'F-0002': [childAnswer('built')],
  };
  await withEnv(kept, BASE, async (e) => {
    assert.equal((await e.engine.start(START)).status, 'done');
    assert.match(await behaviourLine(e), /how: child 0, settled 1; settled-how questions 1 \(0 then a trial, 0 then how: child, 1 kept\)/);
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.equal(frames.find((f) => f.id === 'F-0001')?.settledHowAsked, true);
    assert.equal(frames.find((f) => f.id === 'F-0002')?.descent?.how, 'settled');
  });
});

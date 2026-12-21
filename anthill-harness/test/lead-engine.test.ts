import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { Git } from '../src/core/git.ts';
import { ALL_BUILTINS } from '../src/core/provider.ts';
import { buildMetrics } from '../src/core/engine/metrics.ts';
import { createStackEngine, type StackEngine } from '../src/core/engine/stack-engine.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import { createFrameStore } from '../src/core/store/frame-store.ts';
import { createMapStore } from '../src/core/store/map-store.ts';
import { createFreshRunner } from '../src/core/tools/fresh-runner.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeCall, type FakeRunScript } from '../src/providers/fake/script.ts';

const BASE: HarnessConfig = {
  ...DEFAULT_CONFIG,
  lead: { ...DEFAULT_CONFIG.lead, mode: 'plan', map: true },
  provider: 'fake',
  descent: { mode: 'eager', pushAtFraction: 0.45, steer: true },
  stepHeadTurn: true,
  budget: { ...DEFAULT_CONFIG.budget, cap: 50000 },
};

const fakeGit = (): Git => {
  let n = 0;
  return {
    async assertRepo() {},
    async commitAll() {
      n += 1;
      return `sha${n}`;
    },
  };
};

const clk = fixedClock('2026-12-21T10:00:00.000Z', 1000);

type Scripts = Record<string, FakeRunScript[]>;

interface Env {
  provider: FakeProvider;
  engine: StackEngine;
  runDir(): string;
}

async function withEnv(scripts: Scripts, config: HarnessConfig, fn: (e: Env) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-lead-engine-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    const clock = fixedClock('2026-12-21T10:00:00.000Z', 1000);
    const used: Record<string, number> = {};
    const popts = {
      runDir: '',
      scripts: (req: { frameId: string }) => {
        popts.runDir = engine.runDir ?? '';
        const n = used[req.frameId] ?? 0;
        used[req.frameId] = n + 1;
        return scripts[req.frameId]?.[n] as FakeRunScript;
      },
    };
    const provider = new FakeProvider(popts);
    const engine: StackEngine = createStackEngine({
      config,
      workdir,
      provider,
      clock,
      git: fakeGit(),
      runsDir: join(dir, 'runs'),
      retryDelayMs: 0,
      freshRunner: (tools) => createFreshRunner(tools, { provider, workdir, clock }),
      renderReport: async () => 'REPORT',
    });
    await fn({ provider, engine, runDir: () => engine.runDir! });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const call = (tool: string, input: unknown): FakeCall => ({ tool, input });
const once = (tool: string, input: unknown): FakeRunScript => run({ calls: [call(tool, input)] });
const approach = (t = 'approach'): FakeRunScript => run(text(t));
const bg = (): FakeRunScript[] => [
  approach('bg approach'),
  once('complete_step', { outcome: 'done', summary: 'bg summary', charter: { intent: 'Build X', criteria: ['X works'], values: ['simple'] }, next: 'Plan' }),
];
const rootDone = (): FakeRunScript =>
  once('complete_step', { outcome: 'done', summary: 'root done', assessment: 'all met' });

const requestOf = (p: FakeProvider, frame: string) => {
  const r = p.calls.find((c) => c.request.frameId === frame);
  assert.ok(r, `no request for ${frame}`);
  return r.request;
};

test('roles: frames on a lead tier get no built-ins and the lead tools', async () => {
  await withEnv({ 'F-0001': bg(), 'F-0002': [approach('root'), rootDone()] }, BASE, async (e) => {
    const rec = await e.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    for (const f of ['F-0001', 'F-0002']) {
      const req = requestOf(e.provider, f);
      assert.deepEqual(req.builtins, [], `${f} builtins`);
      const names = req.tools.map((t) => t.name);
      for (const n of ['map_note', 'map_relate', 'map_kind', 'map_view', 'inquire', 'decide', 'handoff', 'complete_step']) {
        assert.ok(names.includes(n), `${f} lacks ${n}`);
      }
    }
    // same tool list and system for every lead frame
    assert.deepEqual(requestOf(e.provider, 'F-0001').tools.map((t) => t.name), requestOf(e.provider, 'F-0002').tools.map((t) => t.name));
    assert.equal(requestOf(e.provider, 'F-0001').system, requestOf(e.provider, 'F-0002').system);
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.ok(frames.every((f) => f.role === 'lead'));
    const starts = await createEventLog(e.runDir(), clk).read({ types: ['frame_start'] });
    assert.ok(starts.every((s) => s.role === 'lead'));
  });
});

test('roles: lead.tiers [] makes every frame a worker with today\'s toolset and all built-ins', async () => {
  const config: HarnessConfig = { ...BASE, lead: { ...BASE.lead, tiers: [] } };
  await withEnv({ 'F-0001': bg(), 'F-0002': [approach('root'), rootDone()] }, config, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Build the widget now' })).status, 'done');
    for (const f of ['F-0001', 'F-0002']) {
      const req = requestOf(e.provider, f);
      assert.deepEqual([...req.builtins].sort(), [...ALL_BUILTINS].sort());
      const names = req.tools.map((t) => t.name);
      assert.ok(!names.includes('inquire') && !names.includes('map_note') && !names.includes('decide'));
    }
    const frames = await createFrameStore(e.runDir(), clk).list();
    assert.ok(frames.every((f) => f.role === 'worker'));
  });
});

test('roles: a frame on a tier outside lead.tiers is a worker', async () => {
  const config: HarnessConfig = { ...BASE, lead: { ...BASE.lead, tiers: ['medium'] } };
  await withEnv({ 'F-0001': bg(), 'F-0002': [approach('root'), rootDone()] }, config, async (e) => {
    await e.engine.start({ kind: 'text', source: 'Build the widget now' });
    const req = requestOf(e.provider, 'F-0002');
    assert.ok(req.builtins.length > 0);
    assert.ok(!req.tools.some((t) => t.name === 'inquire'));
  });
});

test('inquiry end to end: worker on the depth tier, read-only built-ins, report tool only, merge and stored report', async () => {
  const scripts: Scripts = {
    'F-0001': bg(),
    'F-0002': [
      approach('root'),
      run(
        {
          calls: [
            call('map_note', { name: 'Goal', kind: 'abstraction', summary: 'what we build' }),
            call('inquire', { question: 'What are the parts?', scope: 'the repo', depth: 'survey', concepts: ['Goal'] }),
            call('decide', { question: 'Where to start?', options: ['A', 'B'], choice: 'A', rationale: 'cheaper', concepts: ['Goal', 'Codec'] }),
            call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'all met' }),
          ],
        },
      ),
    ],
    'F-0003': [
      run({
        calls: [
          { builtin: 'read', input: { file_path: 'a.ts' }, output: 'x' },
          call('report', {
            answer: 'The codec encodes records for the store.',
            concepts: [{ name: 'Codec', kind: 'abstraction', summary: 'encodes records', pointers: ['codec.ts'] }],
            relations: [{ from: 'Codec', verb: 'serves', to: 'Goal' }],
          }),
        ],
      }),
    ],
  };
  await withEnv(scripts, BASE, async (e) => {
    const rec = await e.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    const dir = e.runDir();

    const child = requestOf(e.provider, 'F-0003');
    assert.equal(child.model, 'small');
    assert.deepEqual([...child.builtins].sort(), ['glob', 'grep', 'read', 'shell']);
    assert.deepEqual(child.tools.map((t) => t.name), ['report']);

    const frames = await createFrameStore(dir, clk).list();
    const f3 = frames.find((f) => f.id === 'F-0003')!;
    assert.equal(f3.inquiry, 'survey');
    assert.equal(f3.role, 'worker');
    assert.equal(f3.parent, 'F-0002');

    const m = await createMapStore(dir).read();
    assert.equal(m.concepts.find((c) => c.name === 'Codec')?.source, 'F-0003');
    assert.ok(m.relations.some((r) => r.from === 'Codec' && r.verb === 'serves' && r.to === 'Goal'));
    assert.match(readFileSync(join(dir, 'map.md'), 'utf8'), /Codec/);
    assert.match(readFileSync(join(dir, 'inquiries', 'F-0003.md'), 'utf8'), /The codec encodes records for the store\./);
    assert.match(readFileSync(join(dir, 'decisions.md'), 'utf8'), /Where to start\?/);

    const metrics = await buildMetrics(dir);
    assert.equal(metrics.lead.inquiries.survey.count, 1);
    assert.equal(metrics.lead.map.concepts, 2);
    assert.equal(metrics.lead.decisions, 1);
    assert.ok(metrics.lead.frames.lead >= 2);
  });
});

test('concepts in briefs: a fresh handoff naming concepts carries their summaries and pointers in the child head', async () => {
  const scripts: Scripts = {
    'F-0001': bg(),
    'F-0002': [
      approach('root'),
      run({
        calls: [
          call('map_note', { name: 'Store', kind: 'component', summary: 'persists records to disk', pointers: ['internal/store.go#Save'] }),
          call('handoff', { context: 'fresh', brief: 'Look at the store', concepts: ['Store'] }),
        ],
      }),
      rootDone(),
    ],
    'F-0003': [once('report', { outcome: 'done', summary: 'looked' })],
  };
  await withEnv(scripts, BASE, async (e) => {
    assert.equal((await e.engine.start({ kind: 'text', source: 'Build the widget now' })).status, 'done');
    const head = await createFrameStore(e.runDir(), clk).head('F-0003');
    assert.match(head, /Concepts/);
    assert.match(head, /persists records to disk/);
    assert.match(head, /internal\/store\.go#Save/);
    assert.ok(existsSync(join(e.runDir(), 'map.json')));
  });
});

test('concepts in briefs: an inherit step handoff naming concepts carries them in the step head', async () => {
  const scripts: Scripts = {
    'F-0001': bg(),
    'F-0002': [
      approach('root'),
      run({
        calls: [
          call('map_note', { name: 'Store', kind: 'component', summary: 'persists records to disk', pointers: ['internal/store.go#Save'] }),
          call('handoff', { context: 'inherit', brief: 'Change the store', criteria: 'done', next: 'start', then: 'complete', concepts: ['Store'] }),
        ],
      }),
      run({ calls: [call('judge_step', { child: 'F-0003', verdict: 'accept', reason: 'ok' }), call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'met' })] }),
    ],
    'F-0003': [approach('step'), once('complete_step', { outcome: 'done', summary: 'step done', assessment: 'met' })],
  };
  await withEnv(scripts, BASE, async (e) => {
    await e.engine.start({ kind: 'text', source: 'Build the widget now' });
    const head = await createFrameStore(e.runDir(), clk).head('F-0003');
    assert.match(head, /persists records to disk/);
    assert.match(head, /internal\/store\.go#Save/);
  });
});

// ---------------------------------------------------------------- goal text in the lead head (ANT-105)

const GOAL_PLAN = '# Plan: Widgets\n\nBuild the widget.\n\n## 1. Parser\n\nAcceptance:\n- parses empty input\n- rejects junk\n';

async function leadRootHead(input: (dir: string) => { kind: 'file' | 'text'; source: string }, scripts: Scripts): Promise<string> {
  let head = '';
  await withEnv(scripts, BASE, async (e) => {
    const dir = mkdtempSync(join(tmpdir(), 'harness-lead-goal-'));
    try {
      const rec = await e.engine.start(input(dir));
      assert.equal(rec.status, 'done');
      const frames = await createFrameStore(e.runDir(), clk).list();
      const root = frames.find((f) => f.kind === 'root');
      assert.ok(root);
      head = await createFrameStore(e.runDir(), clk).head(root.id);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  return head;
}

test('goal text: a lead root started from a plan file carries the file content in its head', async () => {
  const head = await leadRootHead(
    (dir) => {
      const file = join(dir, 'plan.md');
      writeFileSync(file, GOAL_PLAN);
      return { kind: 'file', source: file };
    },
    { 'F-0001': [approach('root'), rootDone()] },
  );
  assert.ok(head.includes('Build the widget.'));
  assert.ok(head.includes('- rejects junk'));
});

test('goal text: a lead root started from a text goal does not get a goal text block', async () => {
  const head = await leadRootHead(() => ({ kind: 'text', source: 'Build the widget now' }), {
    'F-0001': bg(),
    'F-0002': [approach('root'), rootDone()],
  });
  assert.ok(head.includes('Build the widget now'));
  assert.ok(!head.includes('[goal truncated'));
});

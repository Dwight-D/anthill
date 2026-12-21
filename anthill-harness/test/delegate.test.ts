import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { Git } from '../src/core/git.ts';
import { DELEGATE_SYSTEM } from '../src/core/engine/prompts.ts';
import { createStackEngine, type StackEngine } from '../src/core/engine/stack-engine.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import { createFrameStore } from '../src/core/store/frame-store.ts';
import { createRunStore, type RunRecord } from '../src/core/store/run-store.ts';
import { delegateTool } from '../src/core/tools/delegate-tool.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeCall, type FakeRunScript, type FakeTurn, type TurnContext } from '../src/providers/fake/script.ts';

const BASE: HarnessConfig = {
  ...DEFAULT_CONFIG,
  provider: 'fake',
  budget: { ...DEFAULT_CONFIG.budget, cap: 50000 },
};

const noGit: Git = {
  async assertRepo() {},
  async commitAll() {
    return undefined;
  },
};

type Scripts = Record<string, FakeRunScript[]>;

interface Env {
  provider: FakeProvider;
  engine: StackEngine;
  workdir: string;
  open(): { run: ReturnType<typeof createRunStore>; frames: ReturnType<typeof createFrameStore>; events: ReturnType<typeof createEventLog> };
}

async function withEnv(scripts: Scripts, fn: (e: Env) => Promise<void>, config: HarnessConfig = BASE): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-delegate-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    const clock = fixedClock('2026-12-20T22:40:00.000Z', 1000);
    const used: Record<string, number> = {};
    const popts = {
      runDir: '',
      scripts: (req: { frameId: string }) => {
        popts.runDir = env.engine.runDir ?? '';
        const n = used[req.frameId] ?? 0;
        used[req.frameId] = n + 1;
        return scripts[req.frameId]?.[n] as FakeRunScript;
      },
    };
    const provider = new FakeProvider(popts);
    const engine = createStackEngine({
      config,
      workdir,
      provider,
      clock,
      git: noGit,
      runsDir: join(dir, 'runs'),
      retryDelayMs: 0,
      renderReport: async () => 'REPORT BODY',
      delegateTool: (deps) => delegateTool(deps, { provider, workdir, clock }),
    });
    const env: Env = {
      provider,
      engine,
      workdir,
      open() {
        const runDir = env.engine.runDir;
        assert.ok(runDir);
        return { run: createRunStore(runDir, clock), frames: createFrameStore(runDir, clock), events: createEventLog(runDir, clock) };
      },
    };
    await fn(env);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const call = (tool: string, input: unknown): FakeCall => ({ tool, input });
const approach = (t = 'approach'): FakeRunScript => run(text(t));
const bgScripts = (): FakeRunScript[] => [
  approach('bg approach'),
  run({
    calls: [
      call('complete_step', {
        outcome: 'done',
        summary: 'bg summary',
        charter: { intent: 'Build X', criteria: ['X works'], values: ['simple'] },
        next: 'Plan first',
      }),
    ],
  }),
];
const finish = (): FakeCall => call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'all met' });
const delegate = (extra: Record<string, unknown> = {}): FakeCall =>
  call('delegate', { tier: 'small', brief: 'Read a.ts and summarise it', ...extra });
const report = (extra: Record<string, unknown> = {}): FakeCall =>
  call('report', { outcome: 'done', summary: 'distilled summary', ...extra });

type Seen = { name: string; content: string; isError: boolean }[];

/** Root frame: approach, one turn calling `calls`, then a turn recording the results and completing. */
function rootCalling(calls: FakeCall[], seen: Seen): FakeRunScript[] {
  return [
    approach('root approach'),
    run({ calls }, (ctx: TurnContext): FakeTurn => {
      seen.push(...ctx.results);
      return { calls: [finish()] };
    }),
  ];
}

test('delegate returns only the distilled result; the delegate runs as an isolated frame', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([delegate({ files: ['a.ts'] })], seen),
    'F-0003': [
      run(
        { text: 'SECRET-CHATTER thinking out loud', calls: [{ builtin: 'read', input: { file_path: 'a.ts' }, output: 'SECRET-FILE-BODY' }] },
        { calls: [report({ files: ['a.ts', 'b.ts'] })] },
      ),
    ],
  };
  await withEnv(scripts, async (env) => {
    const rec: RunRecord = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');

    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.name, 'delegate');
    assert.equal(seen[0]!.isError, false);
    const lines = seen[0]!.content.split('\n');
    assert.match(lines[0]!, /^delegate F-0003 \(small\) outcome: done; max context \d+/);
    assert.equal(lines[1], 'distilled summary');
    assert.equal(lines[2], 'files: a.ts, b.ts');
    assert.equal(lines[3], 'transcript events: events.jsonl frame=F-0003');
    assert.ok(!seen[0]!.content.includes('SECRET'));

    const s = env.open();
    const f = await s.frames.get('F-0003');
    assert.equal(f.kind, 'delegate');
    assert.equal(f.parent, 'F-0002');
    assert.equal(f.depth, 1);
    assert.equal(f.tier, 'small');
    assert.equal(f.outcome, 'done');
    assert.equal((await s.run.load()).stack.includes('F-0003'), false);

    const ev = await s.events.read({ types: ['delegate'] });
    assert.equal(ev.length, 1);
    assert.equal(ev[0]!.child, 'F-0003');
    assert.equal(ev[0]!.tier, 'small');
    assert.equal(ev[0]!.outcome, 'done');

    const req = env.provider.calls.filter((c) => c.request.frameId === 'F-0003')[0]!.request;
    assert.equal(req.system, DELEGATE_SYSTEM);
    assert.deepEqual(req.prefix, []);
    assert.equal(req.continuation, undefined);
    assert.match(req.append, /Read a\.ts and summarise it/);
    assert.match(req.append, /a\.ts/);
    assert.equal(req.model, 'small');
    const names = req.tools.map((t) => t.name);
    assert.ok(names.includes('report'));
    assert.ok(!names.includes('delegate'), 'no nested delegate');
    assert.ok(!names.includes('push_step'));
    assert.ok(!names.includes('complete_step'));
  });
});

test('delegate exceeding its own hard limit ends as overflow with an auto-summary', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([delegate({ maxContextTokens: 2000 })], seen),
    // cap 2000 -> hard 1800
    'F-0003': [run({ text: 'partial progress', calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 1900 } })],
  };
  await withEnv(scripts, async (env) => {
    const rec = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    assert.equal(seen[0]!.isError, false);
    assert.match(seen[0]!.content, /^delegate F-0003 \(small\) outcome: overflow; max context 1900/);
    const s = env.open();
    assert.equal((await s.frames.get('F-0003')).outcome, 'overflow');
    assert.equal((await s.events.read({ types: ['budget_hard'], frame: 'F-0003' })).length, 1);
    assert.equal((await s.events.read({ types: ['delegate'] }))[0]!.outcome, 'overflow');
  });
});

test('delegate cap is clamped to budget.delegateCap even when a larger maxContextTokens is requested', async () => {
  const seen: Seen = [];
  const config: HarnessConfig = { ...BASE, budget: { ...BASE.budget, delegateCap: 10000 } };
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([delegate({ maxContextTokens: 200000 })], seen),
    // hard = 9000 under the clamped cap
    'F-0003': [run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 9500 } })],
  };
  await withEnv(
    scripts,
    async (env) => {
      await env.engine.start({ kind: 'text', source: 'Build the widget now' });
      assert.match(seen[0]!.content, /outcome: overflow/);
    },
    config,
  );
});

test('delegate under its limit is unaffected by a lower maxContextTokens', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([delegate({ maxContextTokens: 5000 })], seen),
    'F-0003': [run({ calls: [report()], usage: { contextTokens: 1000 } })],
  };
  await withEnv(scripts, async (env) => {
    await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.match(seen[0]!.content, /outcome: done; max context 1000/);
  });
});

test('delegate ending without report gets one nudge; reporting after the nudge succeeds', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([delegate()], seen),
    'F-0003': [run(text('I looked at it')), run({ calls: [report({ outcome: 'partial', summary: 'late report' })] })],
  };
  await withEnv(scripts, async (env) => {
    await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    const runs = env.provider.calls.filter((c) => c.request.frameId === 'F-0003');
    assert.equal(runs.length, 2);
    assert.match(runs[1]!.request.append, /Call report now with what you have\./);
    assert.match(seen[0]!.content, /^delegate F-0003 \(small\) outcome: partial/);
    assert.match(seen[0]!.content, /late report/);
  });
});

test('delegate ending without report after the nudge fails with an auto-summary', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([delegate()], seen),
    'F-0003': [run(text('first answer without report')), run(text('FINAL-LAST-TEXT still no report'))],
  };
  await withEnv(scripts, async (env) => {
    const rec = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done', 'a failed delegate does not fail the caller');
    assert.equal(env.provider.calls.filter((c) => c.request.frameId === 'F-0003').length, 2);
    assert.match(seen[0]!.content, /^delegate F-0003 \(small\) outcome: failed/);
    assert.equal(seen[0]!.isError, false);
    assert.equal((await env.open().frames.get('F-0003')).outcome, 'failed');
  });
});

test('delegate whose provider run errors ends as failed', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([delegate()], seen),
    'F-0003': [run({ error: 'boom' }), run({ error: 'boom' })],
  };
  await withEnv(scripts, async (env) => {
    const rec = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    assert.match(seen[0]!.content, /outcome: failed/);
  });
});

test('delegate is refused when the frame limit is reached; no frame is created', async () => {
  const seen: Seen = [];
  const config: HarnessConfig = { ...BASE, limits: { ...BASE.limits, maxFrames: 2 } };
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([delegate()], seen),
  };
  await withEnv(
    scripts,
    async (env) => {
      await env.engine.start({ kind: 'text', source: 'Build the widget now' });
      assert.equal(seen[0]!.name, 'delegate');
      assert.equal(seen[0]!.isError, true);
      assert.equal((await env.open().frames.list()).length, 2);
      assert.equal(env.provider.calls.filter((c) => c.request.frameId === 'F-0003').length, 0);
    },
    config,
  );
});

test('a delegate frame cannot delegate: the tool returns an error and creates no frame', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([delegate()], seen),
    'F-0003': [run({ calls: [report()] })],
  };
  await withEnv(scripts, async (env) => {
    await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    const s = env.open();
    const root = (await s.frames.list()).find((f) => f.kind === 'root');
    assert.ok(root);
    // a handler call made on behalf of the delegate frame F-0003
    const deps = {
      config: BASE,
      run: s.run,
      frames: s.frames,
      tasks: undefined as never,
      notes: undefined as never,
      escalations: undefined as never,
      events: s.events,
    };
    const tool = delegateTool(deps, { provider: env.provider, workdir: env.workdir });
    assert.equal(tool.name, 'delegate');
    assert.equal(tool.endsFrame, false);
    const res = await tool.handler(
      { tier: 'small', brief: 'nested' },
      { runDir: env.engine.runDir!, frameId: 'F-0003', signal: new AbortController().signal },
    );
    assert.equal(res.isError, true);
    assert.equal((await s.frames.list()).length, 3);
  });
});

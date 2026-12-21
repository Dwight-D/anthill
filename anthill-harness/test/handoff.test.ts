import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
import { createTaskStore } from '../src/core/store/task-store.ts';
import { createFreshRunner } from '../src/core/tools/fresh-runner.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeCall, type FakeRunScript, type FakeTurn, type TurnContext } from '../src/providers/fake/script.ts';

const BASE: HarnessConfig = {
  ...DEFAULT_CONFIG,
  lead: { ...DEFAULT_CONFIG.lead, mode: 'plan', map: true },
  provider: 'fake',
  budget: { ...DEFAULT_CONFIG.budget, cap: 50000 },
};

interface FakeGit extends Git {
  calls: string[];
}

/** A Git double recording the subject of every commit. */
function fakeGit(): FakeGit {
  const g: FakeGit = {
    calls: [],
    async assertRepo() {},
    async commitAll(message) {
      g.calls.push(message.subject);
      return `sha${g.calls.length}`;
    },
  };
  return g;
}

function sh(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function initRepo(dir: string): void {
  sh(dir, 'init');
  sh(dir, 'config', 'user.email', 'harness@example.test');
  sh(dir, 'config', 'user.name', 'harness test');
  sh(dir, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(dir, 'README.md'), 'readme\n');
  writeFileSync(join(dir, 'check.js'), "const fs = require('fs'); if (!fs.existsSync('a.txt')) process.exit(1);\n");
  sh(dir, 'add', '-A');
  sh(dir, 'commit', '-m', 'init');
}

type Scripts = Record<string, FakeRunScript[]>;

interface Env {
  provider: FakeProvider;
  engine: StackEngine;
  workdir: string;
  git: FakeGit;
  open(): {
    run: ReturnType<typeof createRunStore>;
    frames: ReturnType<typeof createFrameStore>;
    events: ReturnType<typeof createEventLog>;
    tasks: ReturnType<typeof createTaskStore>;
  };
}

async function withEnv(
  scripts: Scripts,
  fn: (e: Env) => Promise<void>,
  config: HarnessConfig = BASE,
  real = false,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-handoff-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    if (real) initRepo(workdir);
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
    const git = fakeGit();
    const engine = createStackEngine({
      config,
      workdir,
      provider,
      clock,
      ...(real ? {} : { git, runsDir: join(dir, 'runs') }),
      retryDelayMs: 0,
      renderReport: async () => 'REPORT BODY',
      freshRunner: (deps) => createFreshRunner(deps, { provider, workdir, clock }),
    });
    const env: Env = {
      provider,
      engine,
      workdir,
      git,
      open() {
        const runDir = env.engine.runDir;
        assert.ok(runDir);
        return {
          run: createRunStore(runDir, clock),
          frames: createFrameStore(runDir, clock),
          events: createEventLog(runDir, clock),
          tasks: createTaskStore(runDir, clock),
        };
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
const stepDone = (): FakeRunScript[] => [
  approach('step approach'),
  run({ calls: [call('complete_step', { outcome: 'done', summary: 'child finished', assessment: 'criteria met' })] }),
];
const taskCreate = (title: string): FakeCall =>
  call('task_create', { title, summary: `${title} summary`, description: `${title} description`, acceptance: `${title} accepted` });
const judge = (child: string, verdict: 'accept' | 'rework' | 'reject' = 'accept'): FakeCall =>
  call('judge_step', { child, verdict, reason: `${verdict} ${child}` });
const fresh = (extra: Record<string, unknown> = {}): FakeCall =>
  call('handoff', { context: 'fresh', tier: 'small', brief: 'Read a.ts and summarise it', ...extra });
const inherit = (extra: Record<string, unknown> = {}): FakeCall =>
  call('handoff', { context: 'inherit', brief: 'Do the thing', criteria: 'it is done', next: 'start', then: 'complete', ...extra });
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

// ---------------------------------------------------------------- fresh, no task

test('fresh, no task: returns only the distilled result; the child runs as an isolated off-stack delegate frame', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([fresh({ refs: [] })], seen),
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

    // the caller's cycle continued: the same run saw the result and made a later call
    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.name, 'handoff');
    assert.equal(seen[0]!.isError, false);
    const lines = seen[0]!.content.split('\n');
    assert.match(lines[0]!, /^handoff F-0003 fresh \(small\) task none outcome: done; max context \d+/);
    assert.equal(lines[1], 'distilled summary');
    assert.equal(lines[2], 'files: a.ts, b.ts');
    assert.equal(lines[3], 'transcript events: events.jsonl frame=F-0003');
    assert.equal(lines.length, 4);
    assert.ok(!seen[0]!.content.includes('SECRET'));

    const s = env.open();
    const f = await s.frames.get('F-0003');
    assert.equal(f.kind, 'delegate');
    assert.equal(f.parent, 'F-0002');
    assert.equal(f.depth, 1);
    assert.equal(f.tier, 'small');
    assert.equal(f.outcome, 'done');
    assert.equal(f.task, undefined);
    assert.equal((await s.run.load()).stack.includes('F-0003'), false);

    const ev = await s.events.read({ types: ['delegate'] });
    assert.equal(ev.length, 1);
    assert.equal(ev[0]!.child, 'F-0003');
    assert.equal(ev[0]!.tier, 'small');
    assert.equal(ev[0]!.outcome, 'done');
    const start = (await s.events.read({ types: ['frame_start'], frame: 'F-0003' }))[0]!;
    assert.equal(start.kind, 'delegate');

    // no gate, no evidence, no judge, no commit, no task
    assert.equal((await s.events.read({ types: ['evidence'] })).length, 0);
    assert.equal((await s.events.read({ types: ['judge'] })).length, 0);
    assert.equal((await s.frames.get('F-0002')).awaitingVerdict, undefined);
    assert.equal((await s.tasks.list()).length, 0);
    assert.equal(env.git.calls.length, 0);

    const req = env.provider.calls.filter((c) => c.request.frameId === 'F-0003')[0]!.request;
    assert.equal(req.system, DELEGATE_SYSTEM);
    assert.deepEqual(req.prefix, []);
    assert.equal(req.continuation, undefined);
    assert.match(req.append, /Read a\.ts and summarise it/);
    assert.equal(req.model, 'small');
    const names = req.tools.map((t) => t.name);
    assert.ok(names.includes('report'));
    assert.ok(!names.includes('handoff'), 'no nested handoff');
    assert.ok(!names.includes('push_step'));
    assert.ok(!names.includes('delegate'));
    assert.ok(!names.includes('complete_step'));
  });
});

test('fresh, no task: the head lists criteria, first moves and refs when given', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([fresh({ criteria: 'list every export', next: 'start with index.ts' })], seen),
    'F-0003': [run({ calls: [report()] })],
  };
  await withEnv(scripts, async (env) => {
    await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    const req = env.provider.calls.filter((c) => c.request.frameId === 'F-0003')[0]!.request;
    assert.match(req.append, /## Success criteria/);
    assert.match(req.append, /list every export/);
    assert.match(req.append, /## First moves/);
    assert.match(req.append, /start with index\.ts/);
    assert.equal(seen[0]!.isError, false);
    assert.ok(!seen[0]!.content.includes('Judge it now'));
  });
});

test('fresh exceeding its own hard limit (budget.delegateCap) ends as overflow with an auto-summary', async () => {
  const seen: Seen = [];
  const config: HarnessConfig = { ...BASE, budget: { ...BASE.budget, delegateCap: 2000 } };
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([fresh()], seen),
    // cap 2000 -> hard 1800
    'F-0003': [run({ text: 'partial progress', calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 1900 } })],
  };
  await withEnv(
    scripts,
    async (env) => {
      const rec = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
      assert.equal(rec.status, 'done');
      assert.equal(seen[0]!.isError, false);
      assert.match(seen[0]!.content, /^handoff F-0003 fresh \(small\) task none outcome: overflow; max context 1900/);
      const s = env.open();
      assert.equal((await s.frames.get('F-0003')).outcome, 'overflow');
      assert.equal((await s.events.read({ types: ['budget_hard'], frame: 'F-0003' })).length, 1);
      assert.equal((await s.events.read({ types: ['delegate'] }))[0]!.outcome, 'overflow');
    },
    config,
  );
});

test('fresh under its limit reports the child max context', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([fresh()], seen),
    'F-0003': [run({ calls: [report()], usage: { contextTokens: 1000 } })],
  };
  await withEnv(scripts, async (env) => {
    await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.match(seen[0]!.content, /outcome: done; max context 1000/);
  });
});

test('fresh ending without report gets one nudge; reporting after the nudge succeeds', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([fresh()], seen),
    'F-0003': [run(text('I looked at it')), run({ calls: [report({ outcome: 'partial', summary: 'late report' })] })],
  };
  await withEnv(scripts, async (env) => {
    await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    const runs = env.provider.calls.filter((c) => c.request.frameId === 'F-0003');
    assert.equal(runs.length, 2);
    assert.match(runs[1]!.request.append, /Call report now with what you have\./);
    assert.match(seen[0]!.content, /^handoff F-0003 fresh \(small\) task none outcome: partial/);
    assert.match(seen[0]!.content, /late report/);
  });
});

test('fresh ending without report after the nudge fails with an auto-summary; the caller is not failed', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([fresh()], seen),
    'F-0003': [run(text('first answer without report')), run(text('FINAL-LAST-TEXT still no report'))],
  };
  await withEnv(scripts, async (env) => {
    const rec = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    assert.equal(env.provider.calls.filter((c) => c.request.frameId === 'F-0003').length, 2);
    assert.match(seen[0]!.content, /^handoff F-0003 fresh \(small\) task none outcome: failed/);
    assert.equal(seen[0]!.isError, false);
    assert.equal((await env.open().frames.get('F-0003')).outcome, 'failed');
  });
});

test('fresh whose provider run errors ends as failed', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([fresh()], seen),
    'F-0003': [run({ error: 'boom' }), run({ error: 'boom' })],
  };
  await withEnv(scripts, async (env) => {
    const rec = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    assert.match(seen[0]!.content, /outcome: failed/);
  });
});

test('fresh is refused when the frame limit is reached; no frame is created', async () => {
  const seen: Seen = [];
  const config: HarnessConfig = { ...BASE, limits: { ...BASE.limits, maxFrames: 2 } };
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': rootCalling([fresh()], seen),
  };
  await withEnv(
    scripts,
    async (env) => {
      await env.engine.start({ kind: 'text', source: 'Build the widget now' });
      assert.equal(seen[0]!.name, 'handoff');
      assert.equal(seen[0]!.isError, true);
      assert.match(seen[0]!.content, /frame limit reached/);
      assert.equal((await env.open().frames.list()).length, 2);
      assert.equal(env.provider.calls.filter((c) => c.request.frameId === 'F-0003').length, 0);
    },
    config,
  );
});

// ---------------------------------------------------------------- inherit

test('inherit, no task: no gate, no evidence, untasked pop line, judge_step has nothing to judge, no commit', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [inherit()] }),
      run({ calls: [judge('F-0003')] }, (ctx: TurnContext): FakeTurn => {
        seen.push(...ctx.results);
        return { calls: [finish()] };
      }),
    ],
    'F-0003': stepDone(),
  };
  await withEnv(scripts, async (env) => {
    const rec = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    const s = env.open();
    const child = await s.frames.get('F-0003');
    assert.equal(child.kind, 'step');
    assert.equal(child.task, undefined);
    assert.equal(child.verdict, undefined);
    assert.equal((await s.frames.get('F-0002')).awaitingVerdict, undefined);
    assert.equal((await s.events.read({ types: ['evidence'] })).length, 0);
    assert.equal((await s.events.read({ types: ['push'] })).length, 1);

    const pop = env.provider.calls.filter((c) => c.request.frameId === 'F-0002')[2]!.request.append;
    assert.match(pop, /Untasked handoff: no judge_step needed\./);
    assert.doesNotMatch(pop, /Judge F-0003 first/);

    assert.equal(seen[0]!.isError, true);
    assert.match(seen[0]!.content, /no step is awaiting judgement/);
    assert.equal(env.git.calls.length, 0);
  });
});

test('inherit with a task: the child is gated, judge_step accept sets the task done and commits at once', async () => {
  const gitAtNextTurn: number[] = [];
  const scripts = (env: () => Env): Scripts => ({
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [taskCreate('Task A'), inherit({ task: 'T-0001' })] }),
      run({ calls: [judge('F-0003')] }, (): FakeTurn => {
        gitAtNextTurn.push(env().git.calls.length);
        return { calls: [finish()] };
      }),
    ],
    'F-0003': stepDone(),
  });
  let holder!: Env;
  const sc = scripts(() => holder);
  await withEnv(sc, async (env) => {
    holder = env;
    const rec = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    const s = env.open();
    assert.equal((await s.tasks.get('T-0001')).status, 'done');
    assert.equal((await s.frames.get('F-0003')).task, 'T-0001');
    assert.deepEqual(gitAtNextTurn, [1], 'the commit exists in the same cycle as the accept');
    assert.deepEqual(env.git.calls, ['T-0001: Task A']);
    const pop = env.provider.calls.filter((c) => c.request.frameId === 'F-0002')[2]!.request.append;
    assert.match(pop, /Judge F-0003 first/);
    assert.doesNotMatch(pop, /Untasked handoff/);
  });
});

test('inherit with a task: rework and reject commit nothing', async () => {
  for (const verdict of ['rework', 'reject'] as const) {
    const scripts: Scripts = {
      'F-0001': bgScripts(),
      'F-0002': [
        approach('root approach'),
        run({ calls: [taskCreate('Task A'), inherit({ task: 'T-0001' })] }),
        run({ calls: [judge('F-0003', verdict), finish()] }),
      ],
      'F-0003': stepDone(),
    };
    await withEnv(scripts, async (env) => {
      await env.engine.start({ kind: 'text', source: 'Build the widget now' });
      assert.notEqual((await env.open().tasks.get('T-0001')).status, 'done', verdict);
      assert.equal(env.git.calls.length, 0, verdict);
    });
  }
});

// ---------------------------------------------------------------- fresh with a task

test('fresh with a task: task in-progress on the child, evidence in the result, caller gated until judge_step; accept commits at once', async () => {
  const seen: Seen = [];
  const gitAtNextTurn: number[] = [];
  let holder!: Env;
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      // one reply: task, tasked fresh handoff (gates), then a cheap fresh untasked read (allowed), then a tasked inherit (refused)
      run(
        { calls: [taskCreate('Task A'), taskCreate('Task B'), fresh({ task: 'T-0001', criteria: 'A is done' }), fresh({ brief: 'cheap read of the diff' }), inherit({ task: 'T-0002' })] },
        (ctx: TurnContext): FakeTurn => {
          seen.push(...ctx.results);
          return { calls: [judge('F-0003')] };
        },
        (): FakeTurn => {
          gitAtNextTurn.push(holder.git.calls.length);
          return { calls: [finish()] };
        },
      ),
    ],
    'F-0003': [run({ calls: [report({ summary: 'A finished' })] })],
    'F-0004': [run({ calls: [report({ summary: 'cheap summary' })] })],
  };
  await withEnv(scripts, async (env) => {
    holder = env;
    const rec = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    // results: task_create x2, tasked fresh, untasked fresh, inherit
    const tasked = seen.find((r) => r.name === 'handoff' && r.content.includes('task T-0001'))!;
    assert.ok(tasked, 'tasked fresh result');
    assert.equal(tasked.isError, false);
    assert.match(tasked.content, /^handoff F-0003 fresh \(small\) task T-0001 outcome: done/);
    assert.ok(tasked.content.includes('Criteria you set:\nA is done'));
    assert.match(tasked.content, /Judge it now: judge_step child=F-0003\.|Accepted by the harness/);
    const cheap = seen.find((r) => r.content.includes('cheap summary'))!;
    assert.ok(cheap, 'a fresh untasked handoff is allowed while a child awaits judgement');
    assert.equal(cheap.isError, false);
    const refused = seen.filter((r) => r.isError);
    assert.equal(refused.length, 1);
    assert.match(refused[0]!.content, /judge step F-0003 first/);

    const s = env.open();
    const child = await s.frames.get('F-0003');
    assert.equal(child.kind, 'delegate');
    assert.equal(child.task, 'T-0001');
    assert.equal((await s.tasks.get('T-0001')).status, 'done');
    assert.equal((await s.tasks.get('T-0001')).frame, 'F-0003');
    assert.equal((await s.tasks.get('T-0002')).status, 'new');
    assert.equal((await s.frames.get('F-0002')).awaitingVerdict, undefined);
    assert.deepEqual(gitAtNextTurn, [1]);
    assert.deepEqual(env.git.calls, ['T-0001: Task A']);
    assert.equal((await s.frames.get('F-0004')).task, undefined);
  });
});

test('fresh with a task: reject marks the task blocked and commits nothing', async () => {
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [taskCreate('Task A'), fresh({ task: 'T-0001', criteria: 'A is done' })] }),
      run({ calls: [judge('F-0003', 'reject'), finish()] }),
    ],
    'F-0003': [run({ calls: [report()] })],
  };
  await withEnv(scripts, async (env) => {
    await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal((await env.open().tasks.get('T-0001')).status, 'blocked');
    assert.equal(env.git.calls.length, 0);
  });
});

test('fresh with a task whose child fails: the task is blocked and the verdict gate is still set', async () => {
  const seen: Seen = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [taskCreate('Task A'), fresh({ task: 'T-0001', criteria: 'A is done' })] }, (ctx: TurnContext): FakeTurn => {
        seen.push(...ctx.results);
        return { calls: [judge('F-0003', 'reject'), finish()] };
      }),
    ],
    'F-0003': [run(text('no report')), run(text('still no report'))],
  };
  await withEnv(scripts, async (env) => {
    await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.match(seen.find((r) => r.name === 'handoff')!.content, /task T-0001 outcome: failed/);
    assert.equal((await env.open().tasks.get('T-0001')).status, 'blocked');
  });
});

// ---------------------------------------------------------------- evidence and auto-accept (real repo)

const autoOn: HarnessConfig = { ...BASE, judge: { ...BASE.judge, autoAccept: true } };
const checked = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  task: 'T-0001',
  criteria: [{ text: 'a.txt exists', check: 'node check.js' }],
  ...extra,
});

function writesThenReport(workdir: () => string, write: boolean): (ctx: TurnContext) => FakeTurn {
  return () => {
    if (write) writeFileSync(join(workdir(), 'a.txt'), 'a\n');
    return { calls: [report({ files: write ? ['a.txt'] : [] })] };
  };
}

test('fresh with a task and passing checks (real repo, auto-accept on): evidence in the result, harness verdict, commit, no gate', async () => {
  const seen: Seen = [];
  let holder!: Env;
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [taskCreate('Task A'), fresh(checked())] }, (ctx: TurnContext): FakeTurn => {
        seen.push(...ctx.results);
        return { calls: [finish()] };
      }),
    ],
    'F-0003': [run(writesThenReport(() => holder.workdir, true))],
  };
  await withEnv(
    scripts,
    async (env) => {
      holder = env;
      const rec = await env.engine.start({ kind: 'text', source: 'Build the widget now' });
      assert.equal(rec.status, 'done');
      const res = seen.find((r) => r.name === 'handoff')!;
      assert.equal(res.isError, false);
      assert.match(res.content, /Evidence \(gathered by the harness\)/);
      assert.match(res.content, /a\.txt/);
      assert.match(res.content, /\$ node check\.js/);
      assert.match(res.content, /Accepted by the harness/);
      assert.match(res.content, /No judge_step needed/);
      assert.doesNotMatch(res.content, /Judge it now/);
      const s = env.open();
      assert.equal((await s.frames.get('F-0003')).verdict?.by, 'harness');
      assert.equal((await s.frames.get('F-0002')).awaitingVerdict, undefined);
      const t = await s.tasks.get('T-0001');
      assert.equal(t.status, 'done');
      assert.equal(sh(env.workdir, 'log', '-1', '--format=%s'), 'T-0001: Task A');
      assert.equal(t.commit, sh(env.workdir, 'rev-parse', 'HEAD'));
      assert.equal((await s.events.read({ types: ['auto_accept'] })).length, 1);
      assert.ok(existsSync(join(env.engine.runDir!, 'evidence', 'F-0003', 'evidence.md')));
    },
    autoOn,
    true,
  );
});

test('fresh with a task and a failing check (real repo, auto-accept on): refused, the judge is asked, no commit', async () => {
  const seen: Seen = [];
  let holder!: Env;
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [taskCreate('Task A'), fresh(checked())] }, (ctx: TurnContext): FakeTurn => {
        seen.push(...ctx.results);
        return { calls: [judge('F-0003', 'rework'), finish()] };
      }),
    ],
    'F-0003': [run(writesThenReport(() => holder.workdir, false))],
  };
  await withEnv(
    scripts,
    async (env) => {
      holder = env;
      await env.engine.start({ kind: 'text', source: 'Build the widget now' });
      const res = seen.find((r) => r.name === 'handoff')!;
      assert.match(res.content, /Judge it now: judge_step child=F-0003\./);
      assert.doesNotMatch(res.content, /Accepted by the harness/);
      assert.equal(sh(env.workdir, 'rev-list', '--count', 'HEAD'), '1');
      assert.equal((await env.open().tasks.get('T-0001')).status !== 'done', true);
    },
    autoOn,
    true,
  );
});

test('inherit without a task (real repo): no evidence event; with a task: an evidence event', async () => {
  const mk = (tasked: boolean): Scripts => ({
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: tasked ? [taskCreate('Task A'), inherit(checked())] : [inherit()] }),
      run({ calls: tasked ? [judge('F-0003'), finish()] : [finish()] }),
    ],
    'F-0003': [approach('step approach'), run({ calls: [call('complete_step', { outcome: 'done', summary: 's', assessment: 'a' })] })],
  });
  await withEnv(mk(false), async (env) => {
    await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal((await env.open().events.read({ types: ['evidence'] })).length, 0);
    assert.equal((await env.open().frames.get('F-0002')).awaitingVerdict, undefined);
  }, BASE, true);
  await withEnv(mk(true), async (env) => {
    await env.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal((await env.open().events.read({ types: ['evidence'] })).length, 1);
  }, BASE, true);
});

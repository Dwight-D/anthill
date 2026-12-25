import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { fixedClock, type Clock } from '../src/core/clock.ts';
import { NotAGitRepo, type Git } from '../src/core/git.ts';
import {
  ProviderIntegrityError,
  type AgentProvider,
  type FrameRun,
} from '../src/core/provider.ts';
import {
  FRAME_SYSTEM,
  FRAME_SYSTEM_EAGER,
  HEAD_TURN_SUFFIX,
  HEAD_TURN_SUFFIX_LAZY,
} from '../src/core/engine/prompts.ts';
import { buildMetrics, formatMetrics } from '../src/core/engine/metrics.ts';
import { createStackEngine, type StackEngine } from '../src/core/engine/stack-engine.ts';
import { createEscalationStore } from '../src/core/store/escalation-store.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import { createFrameStore } from '../src/core/store/frame-store.ts';
import { createRunStore, type RunRecord } from '../src/core/store/run-store.ts';
import { createTaskStore } from '../src/core/store/task-store.ts';
import { createFreshRunner } from '../src/core/tools/fresh-runner.ts';
import { FakeProvider, type FakeProviderOptions } from '../src/providers/fake/fake-provider.ts';
import {
  run,
  text,
  type FakeCall,
  type FakeRunScript,
  type FakeTurn,
  type TurnContext,
} from '../src/providers/fake/script.ts';

// ---------------------------------------------------------------- helpers

// BASE pins plan-and-push descent with a head turn on every frame; the ANT-92 tests at the end of
// the file use LAZY and LAZY_HEAD for the lazy-descent behavior.
const BASE: HarnessConfig = {
  ...DEFAULT_CONFIG,
  provider: 'fake',
  descent: { mode: 'eager', pushAtFraction: 0.45, steer: true },
  stepHeadTurn: true,
  lead: { ...DEFAULT_CONFIG.lead, mode: 'plan', tiers: [] },
  // cap 50000: soft 37500, hard 45000
  budget: { ...DEFAULT_CONFIG.budget, cap: 50000 },
};

const cfg = (limits: Partial<HarnessConfig['limits']> = {}): HarnessConfig => ({
  ...BASE,
  limits: { ...BASE.limits, ...limits },
});

interface FakeGit extends Git {
  calls: { subject: string; body?: string; exclude: string[] }[];
}

/** A Git double: `commitAll` throws for the first `failFirst` calls, then returns sha1, sha2, ... */
function fakeGit(failFirst = 0): FakeGit {
  let ok = 0;
  const g: FakeGit = {
    calls: [],
    async assertRepo() {},
    async commitAll(message, exclude) {
      g.calls.push({ subject: message.subject, body: message.body, exclude });
      if (g.calls.length <= failFirst) throw new Error('hook rejected the commit');
      ok += 1;
      return `sha${ok}`;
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
  sh(dir, 'add', '-A');
  sh(dir, 'commit', '-m', 'init');
}

type Scripts = Record<string, FakeRunScript[]>;

interface Env {
  dir: string;
  workdir: string;
  runsDir: string;
  provider: FakeProvider;
  git: FakeGit | undefined;
  config: HarnessConfig;
  clock: Clock;
  eventTypes: string[];
  engine: StackEngine;
  /** A new engine over the same provider; `runDir` makes it a resume engine. */
  makeEngine(runDir?: string, extra?: { git?: Git }): StackEngine;
  start(goal?: string): Promise<RunRecord>;
  open(runDir?: string): {
    runDir: string;
    run: ReturnType<typeof createRunStore>;
    frames: ReturnType<typeof createFrameStore>;
    tasks: ReturnType<typeof createTaskStore>;
    events: ReturnType<typeof createEventLog>;
    escalations: ReturnType<typeof createEscalationStore>;
  };
}

interface EnvOpts {
  scripts: Scripts;
  config?: HarnessConfig;
  /** 'real': the workdir is a git repo and the engine uses its own Git. Default: a FakeGit. */
  git?: 'real' | 'none' | FakeGit;
  caps?: FakeProviderOptions['capabilities'];
  clock?: Clock;
}

async function withEnv(o: EnvOpts, fn: (e: Env) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-engine-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    const real = o.git === 'real';
    if (real) initRepo(workdir);
    const git: FakeGit | undefined =
      typeof o.git === 'object' ? o.git : real || o.git === 'none' ? undefined : fakeGit();
    const runsDir = real ? join(workdir, '.harness', 'runs') : join(dir, 'runs');
    const config = o.config ?? BASE;
    const clock = o.clock ?? fixedClock('2026-12-20T22:40:00.000Z', 1000);
    const eventTypes: string[] = [];
    const used: Record<string, number> = {};
    const popts: FakeProviderOptions = {
      scripts: (req) => {
        // each run is served from the queue of its frame; tool handlers see the engine's run dir
        popts.runDir = env.engine.runDir ?? '';
        const n = used[req.frameId] ?? 0;
        used[req.frameId] = n + 1;
        return o.scripts[req.frameId]?.[n] as FakeRunScript;
      },
      capabilities: o.caps,
    };
    const provider = new FakeProvider(popts);
    const makeEngine = (runDir?: string, extra?: { git?: Git }): StackEngine =>
      createStackEngine({
        config,
        workdir,
        provider,
        clock,
        ...(extra?.git ? { git: extra.git } : git ? { git } : {}),
        ...(real ? {} : { runsDir }),
        ...(runDir ? { runDir } : {}),
        retryDelayMs: 0,
        freshRunner: (tools) => createFreshRunner(tools, { provider, workdir, clock }),
        renderReport: async () => 'REPORT BODY',
        onEvent: (e) => eventTypes.push(e.type),
      });
    const env: Env = {
      dir,
      workdir,
      runsDir,
      provider,
      git,
      config,
      clock,
      eventTypes,
      engine: makeEngine(),
      makeEngine(runDir, extra) {
        env.engine = makeEngine(runDir, extra);
        return env.engine;
      },
      start: (goal = 'Build the widget now') => env.engine.start({ kind: 'text', source: goal }),
      open(runDir = env.engine.runDir) {
        assert.ok(runDir, 'run dir not set');
        return {
          runDir,
          run: createRunStore(runDir, clock),
          frames: createFrameStore(runDir, clock),
          tasks: createTaskStore(runDir, clock),
          events: createEventLog(runDir, clock),
          escalations: createEscalationStore(runDir, clock),
        };
      },
    };
    await fn(env);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// script building blocks
const approach = (t = 'approach'): FakeRunScript => run(text(t));
const call = (tool: string, input: unknown): FakeCall => ({ tool, input });
const once = (tool: string, input: unknown): FakeRunScript => run({ calls: [call(tool, input)] });
const push = (extra: Record<string, unknown> = {}): FakeCall =>
  call('handoff', { context: 'inherit', brief: 'Do the thing', criteria: 'it is done', next: 'start', then: 'complete', ...extra });
/** A task plus a tasked inherit handoff on it (judged, committed on accept); `n` is the task's number. */
const tpush = (n: number, extra: Record<string, unknown> = {}): FakeCall[] => [
  taskCreate(`Task ${n}`),
  push({ task: `T-000${n}`, ...extra }),
];
const judge = (child: string, verdict: 'accept' | 'rework' | 'reject' = 'accept'): FakeCall =>
  call('judge_step', { child, verdict, reason: `${verdict} ${child}` });
const completeStep = (extra: Record<string, unknown> = {}): FakeCall =>
  call('complete_step', { outcome: 'done', summary: 'step summary', assessment: 'criteria met', ...extra });
const taskCreate = (title: string): FakeCall =>
  call('task_create', { title, summary: `${title} summary`, description: `${title} description`, acceptance: `${title} accepted` });

const bgScripts = (): FakeRunScript[] => [
  approach('bg approach'),
  once('complete_step', {
    outcome: 'done',
    summary: 'bg summary',
    charter: { intent: 'Build X', criteria: ['X works'], values: ['simple'] },
    next: 'Plan first',
  }),
];
const rootDone = (): FakeRunScript[] => [approach('root approach'), once('complete_step', { outcome: 'done', summary: 'root done', assessment: 'all met' })];
const stepDone = (extra: Record<string, unknown> = {}): FakeRunScript[] => [approach('step approach'), run({ calls: [completeStep(extra)] })];

/** Turn that records the previous turn's results, then makes `calls`. */
function grab(seen: { content: string; isError: boolean }[], calls: FakeCall[]): (ctx: TurnContext) => FakeTurn {
  return (ctx) => {
    seen.push(...ctx.results.map((r) => ({ content: r.content, isError: r.isError })));
    return { calls };
  };
}

const writes = (file: string, workdir: string, turn: FakeTurn): ((ctx: TurnContext) => FakeTurn) => () => {
  writeFileSync(join(workdir, file), `${file}\n`);
  return turn;
};

/** background -> plan step (3 tasks) -> 3 work steps -> done. */
function lifecycleScripts(): Scripts {
  return {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [push({ brief: 'Plan the work', criteria: 'tasks and plan exist', next: 'create the tasks', then: 'push the step for T-0001' })] }),
      run({ calls: [push({ brief: 'Do A', criteria: 'A is done', next: 'start A', then: 'push the step for T-0002', task: 'T-0001' })] }),
      run({ calls: [judge('F-0004'), push({ brief: 'Do B', criteria: 'B is done', next: 'start B', then: 'push the step for T-0003', task: 'T-0002' })] }),
      run({ calls: [judge('F-0005'), push({ brief: 'Do C', criteria: 'C is done', next: 'start C', then: 'complete', task: 'T-0003' })] }),
      run({ calls: [judge('F-0006'), call('complete_step', { outcome: 'done', summary: 'all done', assessment: 'every criterion met' })] }),
    ],
    'F-0003': [
      approach('plan approach'),
      run({
        calls: [taskCreate('Task A'), taskCreate('Task B'), taskCreate('Task C'), call('plan_write', { text: 'the plan' }), completeStep({ summary: 'plan written' })],
      }),
    ],
    'F-0004': stepDone({ summary: 'A finished', files: ['a.ts'] }),
    'F-0005': stepDone({ summary: 'B finished' }),
    'F-0006': stepDone({ summary: 'C finished' }),
  };
}

// ---------------------------------------------------------------- lifecycle

test('full lifecycle: background -> plan -> 3 steps -> done', async () => {
  await withEnv({ scripts: lifecycleScripts() }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.equal(rec.phase, 'finished');
    assert.deepEqual(rec.stack, []);
    assert.equal(rec.outcome?.status, 'done');

    const s = env.open();
    const frames = await s.frames.list();
    assert.equal(frames.length, 6);
    assert.deepEqual(
      frames.map((f) => f.kind),
      ['background', 'root', 'step', 'step', 'step', 'step'],
    );
    assert.deepEqual(
      frames.map((f) => f.status),
      ['done', 'done', 'done', 'done', 'done', 'done'],
    );
    assert.equal(await s.frames.approach('F-0001'), 'bg approach');
    assert.ok(frames[0]!.anchor?.continuation);
    assert.equal(frames[0]!.anchor?.version, 1);

    const tasks = await s.tasks.list();
    assert.deepEqual(
      tasks.map((t) => [t.id, t.status]),
      [
        ['T-0001', 'done'],
        ['T-0002', 'done'],
        ['T-0003', 'done'],
      ],
    );
    assert.equal(await s.run.readText('plan.md'), 'the plan');
    assert.equal(await s.run.readText('background.md'), 'bg summary');
    assert.match((await s.run.readText('report.md')) ?? '', /REPORT BODY/);
    assert.ok(!existsSync(join(s.runDir, 'run.lock')), 'lock released');

    const types = (await s.events.read()).map((e) => e.type);
    assert.equal(types.filter((t) => t === 'push').length, 4);
    assert.equal(types.filter((t) => t === 'pop').length, 6);
    assert.ok(types.includes('run_start'));
    const end = (await s.events.read({ types: ['run_end'] }))[0];
    assert.ok(end, 'run_end event');
    assert.ok('capViolations' in end);
    assert.ok(env.eventTypes.includes('run_start') && env.eventTypes.includes('run_end'));

    // one commit per accepted task, subject "<T-id>: <title>"
    assert.deepEqual(
      env.git!.calls.map((c) => c.subject),
      ['T-0001: Task A', 'T-0002: Task B', 'T-0003: Task C'],
    );
    assert.deepEqual(tasks.map((t) => t.commit), ['sha1', 'sha2', 'sha3']);
  });
});

test('intake: run dir under runsDir, goal.md verbatim, id slug from the first five words', async () => {
  await withEnv({ scripts: { 'F-0001': bgScripts(), 'F-0002': rootDone() } }, async (env) => {
    await env.start('Add a retry to the fetch helper');
    const dir = env.engine.runDir!;
    assert.match(basename(dir), /^\d{8}-\d{6}-add-a-retry-to-the$/);
    assert.ok(dir.startsWith(env.runsDir));
    assert.equal(readFileSync(join(dir, 'goal.md'), 'utf8'), 'Add a retry to the fetch helper');
    assert.equal(await env.open().run.load().then((r) => r.provider), 'fake');
  });
});

test('intake: a plan file is copied to input.md; goal.md points at it; slug from the first heading', async () => {
  await withEnv({ scripts: { 'F-0001': bgScripts(), 'F-0002': rootDone() } }, async (env) => {
    const file = join(env.dir, 'plan.md');
    writeFileSync(file, '# My Plan\n\nbody text\n');
    const rec = await env.engine.start({ kind: 'file', source: file });
    assert.equal(rec.status, 'done');
    const dir = env.engine.runDir!;
    assert.equal(readFileSync(join(dir, 'input.md'), 'utf8'), '# My Plan\n\nbody text\n');
    const goal = readFileSync(join(dir, 'goal.md'), 'utf8');
    assert.match(goal, /input\.md/);
    assert.match(goal, /# My Plan/);
    assert.match(basename(dir), /^\d{8}-\d{6}-my-plan$/);
    assert.equal(rec.input.kind, 'file');
  });
});

test('two runs started in the same second get distinct run dirs', async () => {
  const scripts: Scripts = {
    'F-0001': [...bgScripts(), ...bgScripts()],
    'F-0002': [...rootDone(), ...rootDone()],
  };
  await withEnv({ scripts, clock: fixedClock('2026-12-20T22:40:00.000Z', 0) }, async (env) => {
    await env.start('same goal text');
    const first = env.engine.runDir!;
    env.makeEngine();
    await env.start('same goal text');
    const second = env.engine.runDir!;
    assert.notEqual(first, second);
    assert.ok(existsSync(first) && existsSync(second));
    assert.ok(basename(second).startsWith(basename(first)));
  });
});

test('not a git repository: start throws NotAGitRepo before creating anything', async () => {
  const git: Git = {
    assertRepo: async () => {
      throw new NotAGitRepo('not a repo');
    },
    commitAll: async () => undefined,
  };
  await withEnv({ scripts: {}, git: git as FakeGit }, async (env) => {
    await assert.rejects(env.start(), NotAGitRepo);
    assert.ok(!existsSync(env.runsDir), 'no run dir created');
    assert.equal(env.provider.calls.length, 0);
  });
});

test('resume refuses a finished run', async () => {
  await withEnv({ scripts: { 'F-0001': bgScripts(), 'F-0002': rootDone() } }, async (env) => {
    await env.start();
    const dir = env.engine.runDir!;
    const again = env.makeEngine(dir);
    await assert.rejects(again.resume({}));
  });
});

// ---------------------------------------------------------------- requests, rewind, breadcrumbs

test('head turn requests: no continuation -> prefix + suffix only; with continuation -> head + suffix, maxTurns 1', async () => {
  await withEnv({ scripts: lifecycleScripts() }, async (env) => {
    await env.start();
    const root = env.provider.calls.filter((c) => c.request.frameId === 'F-0002');
    const rootHead = root[0]!.request;
    assert.equal(rootHead.continuation, undefined);
    assert.equal(rootHead.append, HEAD_TURN_SUFFIX.trimStart());
    assert.equal(rootHead.prefix.length, 1);
    assert.equal(rootHead.prefix[0]!.role, 'user');
    assert.match(rootHead.prefix[0]!.text, /F-0002/);
    assert.equal(rootHead.maxTurns, 1);

    const child = env.provider.calls.filter((c) => c.request.frameId === 'F-0003')[0]!.request;
    assert.ok(child.continuation, 'child forks from the parent anchor');
    assert.ok(child.append.endsWith(HEAD_TURN_SUFFIX));
    assert.match(child.append, /Plan the work/);
    assert.match(child.append, /tasks and plan exist/);
    assert.equal(child.maxTurns, 1);

    const cycle = root[1]!.request;
    assert.ok(cycle.continuation);
    assert.equal(cycle.maxTurns, env.config.limits.maxTurnsPerCycle);
    assert.match(cycle.append, /^# Cycle 1 /);
  });
});

test('background charter reaches charter.md and the root head; rootNext reaches the root breadcrumb', async () => {
  await withEnv({ scripts: lifecycleScripts() }, async (env) => {
    await env.start();
    const s = env.open();
    const charter = (await s.run.readText('charter.md')) ?? '';
    assert.match(charter, /Build X/);
    assert.match(charter, /X works/);
    assert.equal((await s.run.load()).rootNext, 'Plan first');
    assert.match(await s.frames.head('F-0002'), /X works/);

    const rootCycle1 = env.provider.calls.filter((c) => c.request.frameId === 'F-0002')[1]!.request.append;
    assert.match(rootCycle1, /Plan first/);
  });
});

test('child gets `next`; parent gets `then` after the pop; rewind keeps exactly anchor + one cycle message', async () => {
  await withEnv({ scripts: lifecycleScripts() }, async (env) => {
    await env.start();
    const childCycle = env.provider.calls.filter((c) => c.request.frameId === 'F-0003')[1]!.request.append;
    assert.match(childCycle, /create the tasks/);

    const root = env.provider.calls.filter((c) => c.request.frameId === 'F-0002');
    const headTurn = root[0]!;
    const anchorConversation = [...headTurn.conversation, { role: 'assistant' as const, text: 'root approach' }];

    const cycle2 = root[2]!;
    // anchor content, then exactly one new user message
    assert.equal(cycle2.conversation.length, anchorConversation.length + 1);
    assert.deepEqual(cycle2.conversation.slice(0, anchorConversation.length), anchorConversation);
    const msg = cycle2.conversation[anchorConversation.length]!;
    assert.equal(msg.role, 'user');
    assert.equal(msg.text, cycle2.request.append);
    assert.match(msg.text, /^# Cycle 2 /);
    assert.match(msg.text, /Step F-0003/);
    assert.match(msg.text, /Plan the work/);
    assert.match(msg.text, /tasks and plan exist/);
    assert.match(msg.text, /plan written/);
    assert.match(msg.text, /push the step for T-0001/);
    // nothing from the parent's previous cycle
    const text2 = cycle2.conversation.map((m) => m.text).join('\n');
    assert.ok(!text2.includes('[tool_call handoff]'));
    // nothing from the child's own conversation
    assert.ok(!text2.includes('[tool_call task_create]'));
    assert.ok(!text2.includes('step approach') && !text2.includes('plan approach'));
  });
});

// ---------------------------------------------------------------- overflow, nudge, errors

test('overflow: auto-summary is shown in the retry cycle, then the frame completes', async () => {
  const scripts: Scripts = {
    'F-0001': [
      approach('bg approach'),
      run(
        // a text-only turn ends the cycle, so the first turn also carries a call; the fake
        // provider emits usage before calls, so the over-limit turn's own calls are never seen
        { text: 'working on it', calls: [{ builtin: 'write', input: { file_path: 'x.ts' }, output: 'ok' }], usage: { contextTokens: 1000 } },
        { calls: [{ builtin: 'read', input: { file_path: 'y.ts' }, output: 'y' }], usage: { contextTokens: 46000 } },
      ),
      once('complete_step', {
        outcome: 'done',
        summary: 'bg summary',
        charter: { intent: 'Build X', criteria: ['X works'], values: [] },
        next: 'go',
      }),
    ],
    'F-0002': rootDone(),
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const retry = env.provider.calls.filter((c) => c.request.frameId === 'F-0001')[2]!.request.append;
    assert.match(retry, /hit the context limit/);
    assert.match(retry, /Auto-summary \(harness\)/);
    assert.match(retry, /x\.ts/);
    assert.match(retry, /working on it/);
    const events = await env.open().events.read({ types: ['budget_hard'] });
    assert.equal(events.length, 1);
  });
});

test('overflow beyond maxConsecutiveOverflows pops the frame as overflow and fails the background', async () => {
  const over = (): FakeRunScript =>
    run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 46000 } });
  const scripts: Scripts = { 'F-0001': [approach(), over(), over(), over()] };
  await withEnv({ scripts, config: cfg({ maxConsecutiveOverflows: 2 }) }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'failed');
    const f = await env.open().frames.get('F-0001');
    assert.equal(f.outcome, 'overflow');
  });
});

test('nudge: a cycle ending without a frame tool gets a nudge cycle', async () => {
  const scripts: Scripts = {
    'F-0001': [
      approach(),
      run(text('I thought about it')),
      once('complete_step', {
        outcome: 'done',
        summary: 'bg summary',
        charter: { intent: 'Build X', criteria: ['X works'], values: [] },
        next: 'go',
      }),
    ],
    'F-0002': rootDone(),
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const second = env.provider.calls.filter((c) => c.request.frameId === 'F-0001')[2]!.request.append;
    assert.match(second, /ended without handoff \(context inherit\), complete_step, fail_step or escalate/);
  });
});

test('nudges beyond maxNudges pop the frame as failed; a failed background fails the run', async () => {
  const scripts: Scripts = { 'F-0001': [approach(), run(text('a')), run(text('b')), run(text('c'))] };
  await withEnv({ scripts, config: cfg({ maxNudges: 2 }) }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'failed');
    const f = await env.open().frames.get('F-0001');
    assert.equal(f.outcome, 'failed');
    assert.match((await env.open().run.readText('report.md')) ?? '', /REPORT BODY/);
  });
});

test('max_turns pops the frame as exhausted (after the retry allowance)', async () => {
  const forever = (): FakeRunScript => run(...Array.from({ length: 5 }, () => ({ calls: [{ builtin: 'read' as const, input: {}, output: 'x' }] })));
  const scripts: Scripts = { 'F-0001': [approach(), forever(), forever(), forever()] };
  await withEnv({ scripts, config: cfg({ maxTurnsPerCycle: 2, maxConsecutiveOverflows: 0 }) }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'failed');
    const f = await env.open().frames.get('F-0001');
    assert.equal(f.outcome, 'exhausted');
  });
});

test('a provider error is retried once; the retry succeeding continues the run', async () => {
  const scripts: Scripts = {
    'F-0001': [
      approach(),
      run({ error: 'transport down' }),
      once('complete_step', {
        outcome: 'done',
        summary: 'bg summary',
        charter: { intent: 'Build X', criteria: ['X works'], values: [] },
        next: 'go',
      }),
    ],
    'F-0002': rootDone(),
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.equal(env.provider.calls.filter((c) => c.request.frameId === 'F-0001').length, 3);
  });
});

test('throttling (usage limit) waits and retries without failing the frame', async () => {
  const bg = (): Scripts[string] => [
    approach(),
    run({ error: "Claude AI usage limit reached|1734567890" }),
    run({ error: "You've hit your limit · resets 3pm (Europe/Stockholm)" }),
    run({ error: 'API Error: 429 rate_limit_error' }),
    once('complete_step', {
      outcome: 'done',
      summary: 'bg summary',
      charter: { intent: 'Build X', criteria: ['X works'], values: [] },
      next: 'go',
    }),
  ];
  const config = { ...BASE, throttle: { retrySeconds: 0, maxWaitSeconds: null } };
  await withEnv({ scripts: { 'F-0001': bg(), 'F-0002': rootDone() }, config }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const throttled = await env.open().events.read({ types: ['throttled'] });
    assert.equal(throttled.length, 3);
  });
});

test('throttling past maxWaitSeconds interrupts the run (resumable), never fails it', async () => {
  const config = { ...BASE, throttle: { retrySeconds: 0, maxWaitSeconds: 1 } };
  const limited = Array.from({ length: 400 }, () => run({ error: 'usage limit reached' }));
  await withEnv({ scripts: { 'F-0001': [approach(), ...limited] }, config }, async (env) => {
    const realNow = Date.now;
    let t = realNow();
    Date.now = () => (t += 600); // each check advances 0.6 s
    try {
      const rec = await env.start();
      assert.equal(rec.status, 'interrupted');
      assert.notEqual((await env.open().frames.get('F-0001')).outcome, 'failed');
      assert.equal((await env.open().events.read({ types: ['throttle_gave_up'] })).length, 1);
    } finally {
      Date.now = realNow;
    }
  });
});

test('two consecutive non-throttle provider errors interrupt the run, stack intact, text recorded (ANT-130)', async () => {
  const scripts: Scripts = {
    'F-0001': [approach(), run({ error: 'auth: invalid api key' }), run({ error: 'auth: invalid api key' })],
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'interrupted');
    const frame = await env.open().frames.get('F-0001');
    assert.notEqual(frame.outcome, 'failed');
    const failed = (await env.open().events.read({ types: ['pop'] })).filter((e) => JSON.stringify(e).includes('failed'));
    assert.equal(failed.length, 0);
    const ends = await env.open().events.read({ types: ['cycle_end'] });
    assert.ok(
      ends.some((e) => JSON.stringify(e).includes('auth: invalid api key') && JSON.stringify(e).includes('"interrupt":true')),
      'a cycle_end event records interrupt and the provider error text',
    );
  });
});

test('a network error on the head turn interrupts the run instead of failing the frame (ANT-130)', async () => {
  const scripts: Scripts = {
    'F-0001': [run({ error: 'connect ECONNREFUSED 1.2.3.4:443' }), run({ error: 'connect ECONNREFUSED 1.2.3.4:443' })],
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'interrupted');
    assert.notEqual((await env.open().frames.get('F-0001')).outcome, 'failed');
  });
});

test('ProviderIntegrityError marks the run failed and is rethrown', async () => {
  const provider: AgentProvider = {
    id: 'stub',
    capabilities: { nativeContinuation: true, promptCache: true, steer: true },
    runFrame(): FrameRun {
      return {
        interrupt: async () => {},
        [Symbol.asyncIterator]() {
          return {
            next: async () => {
              throw new ProviderIntegrityError('auth check failed');
            },
          };
        },
      };
    },
    close: async () => {},
  };
  const dir = mkdtempSync(join(tmpdir(), 'harness-engine-'));
  try {
    const engine = createStackEngine({
      config: BASE,
      workdir: dir,
      provider,
      git: fakeGit(),
      runsDir: join(dir, 'runs'),
      retryDelayMs: 0,
    });
    await assert.rejects(engine.start({ kind: 'text', source: 'goal' }), ProviderIntegrityError);
    const rec = await createRunStore(engine.runDir!, fixedClock()).load();
    assert.equal(rec.status, 'failed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- escalation, interrupt, resume

test('escalate stops the run; resume requires an answer, answers the escalation and continues', async () => {
  const scripts: Scripts = {
    'F-0001': [
      approach(),
      once('escalate', { question: 'Which database?', context: 'two options', options: ['pg', 'sqlite'] }),
      once('complete_step', {
        outcome: 'done',
        summary: 'bg summary',
        charter: { intent: 'Build X', criteria: ['X works'], values: [] },
        next: 'go',
      }),
    ],
    'F-0002': rootDone(),
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'escalated');
    const dir = env.engine.runDir!;
    assert.ok(!existsSync(join(dir, 'run.lock')), 'lock released');
    const s = env.open();
    assert.equal((await s.frames.get('F-0001')).status, 'escalated');
    assert.deepEqual(await s.escalations.open(), ['E-0001']);

    const resumed = env.makeEngine(dir);
    await assert.rejects(resumed.resume({}), 'an escalated run needs an answer');

    const final = await env.makeEngine(dir).resume({ answer: 'sqlite' });
    assert.equal(final.status, 'done');
    const esc = await s.escalations.get('E-0001');
    assert.equal(esc.status, 'answered');
    assert.equal(esc.answer, 'sqlite');
    const answerCycle = env.provider.calls.filter((c) => c.request.frameId === 'F-0001')[2]!.request.append;
    assert.match(answerCycle, /User answer to E-0001/);
    assert.match(answerCycle, /sqlite/);
  });
});

test('interrupt then resume: the active frame becomes pending/resumed and the run continues; the verdict gate survives', async () => {
  let reached!: () => void;
  const hanging = new Promise<void>((r) => (reached = r));
  const seen: { content: string; isError: boolean }[] = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: tpush(1) }),
      run(() => {
        reached();
        return { hang: true };
      }),
      run(grab(seen, [push()]), grab(seen, [judge('F-0003'), completeStep({ summary: 'root done' })])),
    ],
    'F-0003': stepDone({ summary: 'child finished' }),
  };
  await withEnv({ scripts }, async (env) => {
    const started = env.start();
    await hanging;
    await new Promise((r) => setTimeout(r, 20));
    await env.engine.interrupt();
    const rec = await started;
    assert.equal(rec.status, 'interrupted');
    const dir = env.engine.runDir!;
    assert.ok(!existsSync(join(dir, 'run.lock')), 'lock released');
    const mid = await env.open().frames.get('F-0002');
    assert.equal(mid.status, 'pending');
    assert.equal(mid.pending?.kind, 'pop');
    assert.equal(mid.awaitingVerdict, 'F-0003');

    const final = await env.makeEngine(dir).resume({});
    assert.equal(final.status, 'done');
    // the resumed cycle renders the child's result and still gates handoff
    const resumedCycle = env.provider.calls.filter((c) => c.request.frameId === 'F-0002')[3]!.request.append;
    assert.match(resumedCycle, /Step F-0003/);
    assert.match(resumedCycle, /Judge F-0003 first/);
    assert.equal(seen[0]!.isError, true);
    assert.match(seen[0]!.content, /judge step F-0003 first/);
  });
});

test('interrupting a frame without a pending pop resumes with the "resumed" notice', async () => {
  let reached!: () => void;
  const hanging = new Promise<void>((r) => (reached = r));
  const scripts: Scripts = {
    'F-0001': [
      approach(),
      run(() => {
        reached();
        return { hang: true };
      }),
      once('complete_step', {
        outcome: 'done',
        summary: 'bg summary',
        charter: { intent: 'Build X', criteria: ['X works'], values: [] },
        next: 'go',
      }),
    ],
    'F-0002': rootDone(),
  };
  await withEnv({ scripts }, async (env) => {
    const started = env.start();
    await hanging;
    await new Promise((r) => setTimeout(r, 20));
    await env.engine.interrupt();
    assert.equal((await started).status, 'interrupted');
    const dir = env.engine.runDir!;
    const f = await env.open().frames.get('F-0001');
    assert.equal(f.status, 'pending');
    const final = await env.makeEngine(dir).resume({});
    assert.equal(final.status, 'done');
    const resumed = env.provider.calls.filter((c) => c.request.frameId === 'F-0001')[2]!.request.append;
    assert.match(resumed, /resumed after an interruption/);
  });
});

// ---------------------------------------------------------------- verdict gate, limits, refusals

test('verdict gate survives an overflow retry: handoff errors until judge_step is called', async () => {
  const seen: { content: string; isError: boolean }[] = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: tpush(1) }),
      run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 46000 } }),
      run(grab(seen, [push()]), grab(seen, [judge('F-0003'), completeStep({ summary: 'root done' })])),
    ],
    'F-0003': stepDone(),
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.equal(seen[0]!.isError, true);
    assert.match(seen[0]!.content, /judge step F-0003 first/);
    const retry = env.provider.calls.filter((c) => c.request.frameId === 'F-0002')[3]!.request.append;
    assert.match(retry, /hit the context limit/);
    assert.match(retry, /Judge F-0003 first/);
  });
});

test('verdict gate: complete_step is refused before judge_step', async () => {
  const seen: { content: string; isError: boolean }[] = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: tpush(1) }),
      run(grab(seen, [completeStep()]), grab(seen, [judge('F-0003'), completeStep({ summary: 'root done' })])),
    ],
    'F-0003': stepDone(),
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.equal(seen[0]!.isError, true);
    assert.match(seen[0]!.content, /judge step F-0003 first/);
  });
});

test('handoff tier: the child runs on the pushed tier; without a tier it runs on models.frame', async () => {
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: tpush(1, { tier: 'medium' }) }),
      run({ calls: [judge('F-0003'), ...tpush(2)] }),
      run({ calls: [judge('F-0004'), completeStep({ summary: 'root done' })] }),
    ],
    'F-0003': stepDone(),
    'F-0004': stepDone(),
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const model = (id: string) => env.provider.calls.find((c) => c.request.frameId === id)!.request.model;
    assert.equal(model('F-0003'), 'medium');
    assert.equal(model('F-0004'), 'large');
  });
});

test('maxDepth: a step at the depth limit cannot push', async () => {
  const seen: { content: string; isError: boolean }[] = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: tpush(1) }),
      run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] }),
    ],
    'F-0003': [approach('step approach'), run(grab(seen, [push()]), grab(seen, [completeStep()]))],
  };
  await withEnv({ scripts, config: cfg({ maxDepth: 1 }) }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.equal(seen[0]!.isError, true);
    assert.match(seen[0]!.content, /maximum depth 1/);
  });
});

test('anchor at or above the soft threshold: handoff is refused', async () => {
  const seen: { content: string; isError: boolean }[] = [];
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      run(text('root approach', { contextTokens: 40000 })),
      run(grab(seen, [push()]), grab(seen, [completeStep({ summary: 'root done' })])),
    ],
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.equal((await env.open().frames.get('F-0002')).anchor?.contextTokens, 40000);
    assert.equal(seen[0]!.isError, true);
    assert.match(seen[0]!.content, /frame anchor too large/);
  });
});

test('maxFrames: creating a frame beyond the limit fails the run with "frame limit"', async () => {
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [approach('root approach'), run({ calls: tpush(1) }), run({ calls: [judge('F-0003'), ...tpush(2)] })],
    'F-0003': stepDone(),
  };
  await withEnv({ scripts, config: cfg({ maxFrames: 3 }) }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'failed');
    assert.match(rec.outcome?.summary ?? '', /frame limit/);
    assert.equal((await env.open().frames.list()).length, 3);
  });
});

// ---------------------------------------------------------------- continuation fallback

test('head turn with a rejected continuation reruns without it, from the prefix', async () => {
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [approach('root approach'), run({ calls: tpush(1) }), run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] })],
    'F-0003': [{ rejectContinuation: true, turns: [] }, approach('step approach'), run({ calls: [completeStep()] })],
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const calls = env.provider.calls.filter((c) => c.request.frameId === 'F-0003');
    assert.ok(calls[0]!.request.continuation);
    assert.equal(calls[1]!.request.continuation, undefined);
    assert.equal(calls[1]!.request.prefix.length, 1);
    assert.match(calls[1]!.request.prefix[0]!.text, /Do the thing/);
  });
});

test('cycle with a rejected continuation re-anchors: head turn rerun, version + 1, continuation_fallback event', async () => {
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: tpush(1) }),
      { rejectContinuation: true, turns: [] },
      approach('root approach again'),
      run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] }),
    ],
    'F-0003': stepDone(),
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const s = env.open();
    const root = await s.frames.get('F-0002');
    assert.equal(root.anchor?.version, 2);
    const fb = await s.events.read({ types: ['continuation_fallback'] });
    assert.equal(fb.length, 1);
    assert.equal(fb[0]!.frame, 'F-0002');
    assert.equal(fb[0]!.anchorVersion, 2);
    const rerun = env.provider.calls.filter((c) => c.request.frameId === 'F-0002')[3]!.request;
    assert.equal(rerun.continuation, undefined);
    assert.equal(rerun.prefix.length, 1);
    assert.equal(await s.frames.approach('F-0002'), 'root approach again');
  });
});

// ---------------------------------------------------------------- commit step

test('commit step (real repo): accept commits the workdir changes once, excluding .harness', async () => {
  const scripts = (workdir: string): Scripts => ({
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [taskCreate('Task A'), push({ task: 'T-0001' })] }),
      run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] }),
    ],
    'F-0003': [approach('step approach'), run(writes('a.txt', workdir, { calls: [completeStep({ summary: 'A done', files: ['a.txt'] })] }))],
  });
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real' }, async (env) => {
    Object.assign(holder, scripts(env.workdir));
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.deepEqual(sh(env.workdir, 'log', '--format=%s').split('\n'), ['T-0001: Task A', 'init']);
    assert.deepEqual(sh(env.workdir, 'show', '--name-only', '--format=', 'HEAD').split('\n'), ['a.txt']);
    const t = await env.open().tasks.get('T-0001');
    assert.equal(t.status, 'done');
    assert.equal(t.commit, sh(env.workdir, 'rev-parse', 'HEAD'));
    assert.match(t.evidence, new RegExp(`commit ${t.commit}`));
    const ev = await env.open().events.read({ types: ['commit'] });
    assert.equal(ev.length, 1);
    assert.equal(ev[0]!.task, 'T-0001');
    assert.equal(ev[0]!.sha, t.commit);
  });
});

test('commit step (real repo): task_update to done commits at cycle end with the evidence in the body', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real' }, async (env) => {
    Object.assign(holder, {
      'F-0001': bgScripts(),
      'F-0002': [
        approach('root approach'),
        run(
          writes('b.txt', env.workdir, {
            calls: [
              taskCreate('Task B'),
              call('task_update', { id: 'T-0001', status: 'done', evidence: 'implemented it fully' }),
              completeStep({ summary: 'root done' }),
            ],
          }),
        ),
      ],
    } satisfies Scripts);
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.equal(sh(env.workdir, 'log', '-1', '--format=%s'), 'T-0001: Task B');
    assert.match(sh(env.workdir, 'log', '-1', '--format=%B'), /implemented it fully/);
    assert.equal(sh(env.workdir, 'rev-list', '--count', 'HEAD'), '2');
  });
});

test('commit step (real repo): a frame setting a task done commits it at once, before its next tool call', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real' }, async (env) => {
    Object.assign(holder, {
      'F-0001': bgScripts(),
      'F-0002': [
        approach('root approach'),
        run(
          writes('a.txt', env.workdir, {
            calls: [
              taskCreate('Task A'),
              taskCreate('Task B'),
              call('task_update', { id: 'T-0001', status: 'done', evidence: 'a done' }),
              call('task_update', { id: 'T-0002', status: 'done', evidence: 'b done' }),
              completeStep({ summary: 'root done' }),
            ],
          }),
        ),
      ],
    } satisfies Scripts);
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.equal(sh(env.workdir, 'log', '-1', '--format=%s'), 'T-0001: Task A');
    const evs = (await env.open().events.read()) as unknown as { type: string; id?: string; task?: string; status?: string }[];
    const commitA = evs.findIndex((e) => e.type === 'commit' && e.task === 'T-0001');
    const doneB = evs.findIndex((e) => e.type === 'task' && e.id === 'T-0002' && e.status === 'done');
    assert.ok(commitA >= 0 && doneB > commitA, `commit of T-0001 (${commitA}) precedes T-0002 done (${doneB})`);
  });
});

test('commit step (real repo): rework makes no commit; the later accept makes one commit with both changes', async () => {
  const holder: Scripts = {};
  const countAtThirdCycle: string[] = [];
  await withEnv({ scripts: holder, git: 'real' }, async (env) => {
    Object.assign(holder, {
      'F-0001': bgScripts(),
      'F-0002': [
        approach('root approach'),
        run({ calls: [taskCreate('Task A'), push({ task: 'T-0001' })] }),
        run({ calls: [judge('F-0003', 'rework'), push({ task: 'T-0001' })] }),
        run(() => {
          countAtThirdCycle.push(sh(env.workdir, 'rev-list', '--count', 'HEAD'));
          return { calls: [judge('F-0004'), completeStep({ summary: 'root done' })] };
        }),
      ],
      'F-0003': [approach(), run(writes('a.txt', env.workdir, { calls: [completeStep({ summary: 'first try' })] }))],
      'F-0004': [approach(), run(writes('b.txt', env.workdir, { calls: [completeStep({ summary: 'second try' })] }))],
    } satisfies Scripts);
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.deepEqual(countAtThirdCycle, ['1'], 'no commit after the rework');
    assert.equal(sh(env.workdir, 'rev-list', '--count', 'HEAD'), '2');
    assert.deepEqual(sh(env.workdir, 'show', '--name-only', '--format=', 'HEAD').split('\n').sort(), ['a.txt', 'b.txt']);
  });
});

test('commit step (real repo): nothing changed -> commit "none", commit_skipped event, no new commit', async () => {
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [taskCreate('Task A'), push({ task: 'T-0001' })] }),
      run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] }),
    ],
    'F-0003': stepDone(),
  };
  await withEnv({ scripts, git: 'real' }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.equal((await env.open().tasks.get('T-0001')).commit, 'none');
    assert.equal((await env.open().events.read({ types: ['commit_skipped'] })).length, 1);
    assert.equal(sh(env.workdir, 'rev-list', '--count', 'HEAD'), '1');
  });
});

test('commit step: a failing commit is logged, the run continues, and the next cycle end retries', async () => {
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [taskCreate('Task A'), push({ task: 'T-0001' })] }),
      run({ calls: [judge('F-0003'), ...tpush(2)] }),
      run({ calls: [judge('F-0004'), completeStep({ summary: 'root done' })] }),
    ],
    'F-0003': stepDone(),
    'F-0004': stepDone(),
  };
  const git = fakeGit(1);
  await withEnv({ scripts, git }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const s = env.open();
    assert.equal((await s.events.read({ types: ['commit_failed'] })).length, 1);
    assert.equal((await s.events.read({ types: ['commit'] })).length, 2);
    assert.ok(git.calls.length >= 2);
    const t = await s.tasks.get('T-0001');
    assert.equal(t.status, 'done');
    assert.equal(t.commit, 'sha1');
    assert.ok(t.log.some((l) => /commit failed/.test(l)));
  });
});

test('commit step passes the run dir / .harness as exclusions', async () => {
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [taskCreate('Task A'), push({ task: 'T-0001' })] }),
      run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] }),
    ],
    'F-0003': stepDone({ summary: 'A done' }),
  };
  const git = fakeGit();
  await withEnv({ scripts, git }, async (env) => {
    await env.start();
    assert.equal(git.calls.length, 1);
    assert.ok(git.calls[0]!.exclude.includes('.harness'));
    assert.match(git.calls[0]!.body ?? '', /A done/);
  });
});

// ---------------------------------------------------------------- kill + resume, budget re-render, commit body

test('kill + resume: a run left running mid-cycle resumes at its frame with the "resumed" notice', async () => {
  let reached!: () => void;
  const hanging = new Promise<void>((r) => (reached = r));
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run(() => {
        reached();
        return { hang: true };
      }),
      run({ calls: [completeStep({ summary: 'root done' })] }),
    ],
  };
  await withEnv({ scripts }, async (env) => {
    const started = env.start();
    await hanging;
    await new Promise((r) => setTimeout(r, 20));
    await env.engine.interrupt();
    await started;
    const dir = env.engine.runDir!;
    // leave the files as a killed process would: run and frame still `running`, no pending input
    const s = env.open();
    await s.run.update({ status: 'running' });
    await s.frames.update('F-0002', { status: 'running', pending: undefined });

    const final = await env.makeEngine(dir).resume({});
    assert.equal(final.status, 'done');
    assert.deepEqual(final.stack, []);
    const frame = await env.open().frames.get('F-0002');
    assert.equal(frame.status, 'done');
    const resumed = env.provider.calls.filter((c) => c.request.frameId === 'F-0002')[2]!.request.append;
    assert.match(resumed, /resumed after an interruption/);
    assert.equal((await env.open().frames.list()).length, 2, 'no extra frame was created');
  });
});

test('kill + resume: a push in flight (parent waiting, child created, stack not yet updated) is completed without a second child', async () => {
  let reached!: () => void;
  const hanging = new Promise<void>((r) => (reached = r));
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: tpush(1) }),
      run(grab([], [judge('F-0003'), completeStep({ summary: 'root done' })])),
    ],
    'F-0003': [
      approach('step approach'),
      run(() => {
        reached();
        return { hang: true };
      }),
      approach('step approach again'),
      run({ calls: [completeStep({ summary: 'child finished' })] }),
    ],
  };
  await withEnv({ scripts }, async (env) => {
    const started = env.start();
    await hanging;
    await new Promise((r) => setTimeout(r, 20));
    await env.engine.interrupt();
    await started;
    const dir = env.engine.runDir!;
    // state after a kill between "parent waiting + child created" and "stack updated"
    const s = env.open();
    await s.run.update({ status: 'running', stack: ['F-0002'] });
    await s.frames.update('F-0002', { status: 'waiting' });
    await s.frames.update('F-0003', { status: 'pending', pending: undefined, anchor: undefined });
    await s.frames.setIntent('F-0002', {
      kind: 'push',
      brief: 'Do the thing',
      criteria: 'it is done',
      next: 'start',
      then: 'complete',
      refs: [],
    });

    const final = await env.makeEngine(dir).resume({});
    assert.equal(final.status, 'done');
    const frames = await env.open().frames.list();
    assert.equal(frames.filter((f) => f.parent === 'F-0002').length, 1, 'the child created before the kill is reused');
    assert.equal(frames.length, 3);
  });
});

test('re-anchor re-renders the cycle message: the Budget line shows the new anchor context', async () => {
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      run(text('root approach', { contextTokens: 1000 })),
      run({ calls: tpush(1) }),
      { rejectContinuation: true, turns: [] },
      run(text('root approach again', { contextTokens: 3000 })),
      run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] }),
    ],
    'F-0003': stepDone(),
  };
  await withEnv({ scripts }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const calls = env.provider.calls.filter((c) => c.request.frameId === 'F-0002');
    assert.match(calls[1]!.request.append, /Anchor context 1000 tokens/);
    const retried = calls[4]!.request.append;
    assert.match(retried, /Anchor context 3000 tokens/);
    assert.doesNotMatch(retried, /Anchor context 1000 tokens/);
  });
});

test('commit body uses the evidence given in the task_update call that closed the task, not earlier evidence', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real' }, async (env) => {
    Object.assign(holder, {
      'F-0001': bgScripts(),
      'F-0002': [
        approach('root approach'),
        run(
          writes('b.txt', env.workdir, {
            calls: [
              taskCreate('Task B'),
              call('task_update', { id: 'T-0001', status: 'in-progress', evidence: 'EARLIER-EVIDENCE' }),
              call('task_update', { id: 'T-0001', status: 'done', evidence: 'FINAL-EVIDENCE' }),
              completeStep({ summary: 'root done' }),
            ],
          }),
        ),
      ],
    } satisfies Scripts);
    assert.equal((await env.start()).status, 'done');
    const body = sh(env.workdir, 'log', '-1', '--format=%B');
    assert.match(body, /FINAL-EVIDENCE/);
    assert.doesNotMatch(body, /EARLIER-EVIDENCE/);
  });
});

test('commit body falls back to the task summary when the closing task_update gives no evidence', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real' }, async (env) => {
    Object.assign(holder, {
      'F-0001': bgScripts(),
      'F-0002': [
        approach('root approach'),
        run(
          writes('b.txt', env.workdir, {
            calls: [
              taskCreate('Task B'),
              call('task_update', { id: 'T-0001', status: 'in-progress', evidence: 'EARLIER-EVIDENCE' }),
              call('task_update', { id: 'T-0001', status: 'done' }),
              completeStep({ summary: 'root done' }),
            ],
          }),
        ),
      ],
    } satisfies Scripts);
    assert.equal((await env.start()).status, 'done');
    const body = sh(env.workdir, 'log', '-1', '--format=%B');
    assert.match(body, /Task B summary/);
    assert.doesNotMatch(body, /EARLIER-EVIDENCE/);
  });
});

// ---------------------------------------------------------------- step evidence and auto-accept (ANT-91)

const CHECK_JS = [
  "const fs = require('fs');",
  "console.log('CHECK-OUT-MARK');",
  "if (!fs.existsSync('a.txt')) { console.error('CHECK-FAIL-MARK'); process.exit(1); }",
  '',
].join('\n');

const judgeOn = (over: Partial<HarnessConfig['judge']> = {}): HarnessConfig => ({
  ...BASE,
  judge: { ...BASE.judge, autoAccept: true, ...over },
});

/** Commit check.js so the baseline already contains it. */
function seedCheck(workdir: string): void {
  writeFileSync(join(workdir, 'check.js'), CHECK_JS);
  sh(workdir, 'add', '-A');
  sh(workdir, 'commit', '-m', 'add check');
}

const checkedPush = (extra: Record<string, unknown> = {}): FakeCall =>
  push({ task: 'T-0001', criteria: [{ text: 'a.txt exists', check: 'node check.js' }], ...extra });

/** root: task + checked push; child writes a.txt (or runs `childTurn`); `rootRest` are the root's later runs. */
function evidenceScripts(workdir: string, rootRest: FakeRunScript[], childWrites = true): Scripts {
  return {
    'F-0001': bgScripts(),
    'F-0002': [approach('root approach'), run({ calls: [taskCreate('Task A'), checkedPush()] }), ...rootRest],
    'F-0003': [
      approach('step approach'),
      run(
        childWrites
          ? writes('a.txt', workdir, { calls: [completeStep({ summary: 'A done', files: ['a.txt'] })] })
          : { calls: [completeStep({ summary: 'A done' })] },
      ),
    ],
  };
}

const popAppend = (env: Env): string => env.provider.calls.filter((c) => c.request.frameId === 'F-0002')[2]!.request.append;

test('evidence (real repo): the pop message holds the diff stat and check result; files and events record it', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real' }, async (env) => {
    seedCheck(env.workdir);
    Object.assign(
      holder,
      evidenceScripts(env.workdir, [run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] })]),
    );
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const append = popAppend(env);
    assert.match(append, /Evidence \(gathered by the harness\)/);
    assert.match(append, /Diff since the step began:/);
    assert.match(append, /a\.txt/);
    assert.match(append, /exit 0/);
    assert.match(append, /\$ node check\.js/);
    assert.match(append, /CHECK-OUT-MARK/);
    assert.match(append, /Judge F-0003 first/);

    const s = env.open();
    const dir = join(s.runDir, 'evidence', 'F-0003');
    for (const f of ['evidence.md', 'evidence.json', 'check-1.log']) assert.ok(existsSync(join(dir, f)), f);
    assert.match(readFileSync(join(dir, 'check-1.log'), 'utf8'), /CHECK-OUT-MARK/);
    const json = JSON.parse(readFileSync(join(dir, 'evidence.json'), 'utf8'));
    assert.equal(json.child, 'F-0003');
    assert.equal(json.checks[0].exit, 0);
    assert.match(readFileSync(join(dir, 'evidence.md'), 'utf8'), /Evidence \(gathered by the harness\)/);

    const ev = (await s.events.read({ types: ['evidence'] }))[0]!;
    assert.equal(ev.child, 'F-0003');
    assert.equal(ev.path, 'evidence/F-0003/evidence.md');
    assert.equal(ev.checks, 1);
    assert.equal(ev.passed, 1);
    const ck = (await s.events.read({ types: ['check'] }))[0]!;
    assert.equal(ck.n, 1);
    assert.equal(ck.exit, 0);
    assert.equal(typeof (await s.events.read({ types: ['push'] }))[0]!.baseline, 'string');
    const child = await s.frames.get('F-0003');
    assert.equal(child.evidence?.path, 'evidence/F-0003/evidence.md');
    assert.ok(child.baseline?.tree);
  });
});

test('evidence (real repo): a failing check shows exit 1 and its output tail', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real' }, async (env) => {
    seedCheck(env.workdir);
    Object.assign(
      holder,
      evidenceScripts(env.workdir, [run({ calls: [judge('F-0003', 'rework'), completeStep({ summary: 'root done' })] })], false),
    );
    await env.start();
    const append = popAppend(env);
    assert.match(append, /\[fail\] exit 1/);
    assert.match(append, /CHECK-FAIL-MARK/);
    const ck = (await env.open().events.read({ types: ['check'] }))[0]!;
    assert.equal(ck.exit, 1);
  });
});

test('auto-accept on (real repo): the harness accepts, commits before the parent next cycle, no judge_step is needed', async () => {
  const holder: Scripts = {};
  const countAtNextCycle: string[] = [];
  await withEnv({ scripts: holder, git: 'real', config: judgeOn() }, async (env) => {
    seedCheck(env.workdir);
    Object.assign(
      holder,
      evidenceScripts(env.workdir, [
        run(() => {
          countAtNextCycle.push(sh(env.workdir, 'rev-list', '--count', 'HEAD'));
          return { calls: [completeStep({ summary: 'root done' })] };
        }),
      ]),
    );
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.deepEqual(countAtNextCycle, ['3'], 'task commit exists before the parent next cycle');
    assert.equal(sh(env.workdir, 'log', '-1', '--format=%s'), 'T-0001: Task A');
    assert.deepEqual(sh(env.workdir, 'show', '--name-only', '--format=', 'HEAD').split('\n'), ['a.txt']);

    const s = env.open();
    const t = await s.tasks.get('T-0001');
    assert.equal(t.status, 'done');
    assert.equal(t.commit, sh(env.workdir, 'rev-parse', 'HEAD'));
    const accepts = await s.events.read({ types: ['auto_accept'] });
    assert.equal(accepts.length, 1);
    assert.equal(accepts[0]!.child, 'F-0003');
    assert.equal((await s.events.read({ types: ['auto_accept_refused'] })).length, 0);
    const judges = await s.events.read({ types: ['judge'] });
    assert.equal(judges.length, 1);
    assert.equal(judges[0]!.by, 'harness');
    const child = await s.frames.get('F-0003');
    assert.equal(child.verdict?.kind, 'accept');
    assert.equal(child.verdict?.by, 'harness');
    assert.equal((await s.frames.get('F-0002')).awaitingVerdict, undefined);

    const append = popAppend(env);
    assert.match(append, /Accepted by the harness/);
    assert.match(append, /No judge_step needed/);
    assert.doesNotMatch(append, /Judge F-0003 first/);
  });
});

test('auto-accept off (real repo): awaitingVerdict is set, handoff is refused until judge_step, no auto_accept events', async () => {
  const holder: Scripts = {};
  const seen: { content: string; isError: boolean }[] = [];
  await withEnv({ scripts: holder, git: 'real' }, async (env) => {
    seedCheck(env.workdir);
    Object.assign(
      holder,
      evidenceScripts(env.workdir, [
        run(grab(seen, [push()]), grab(seen, [judge('F-0003'), completeStep({ summary: 'root done' })])),
      ]),
    );
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    assert.equal(seen[0]!.isError, true);
    assert.match(seen[0]!.content, /judge step F-0003 first/);
    const s = env.open();
    assert.equal((await s.events.read({ types: ['auto_accept'] })).length, 0);
    assert.equal((await s.events.read({ types: ['auto_accept_refused'] })).length, 0);
    const judges = await s.events.read({ types: ['judge'] });
    assert.equal(judges.length, 1);
    assert.equal('by' in judges[0]!, false);
    assert.equal((await s.frames.get('F-0003')).verdict?.by, undefined);
  });
});

test('auto-accept (real repo): a failing check refuses and the judge is asked', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real', config: judgeOn() }, async (env) => {
    seedCheck(env.workdir);
    Object.assign(
      holder,
      evidenceScripts(env.workdir, [run({ calls: [judge('F-0003', 'rework'), completeStep({ summary: 'root done' })] })], false),
    );
    await env.start();
    const s = env.open();
    assert.equal((await s.events.read({ types: ['auto_accept'] })).length, 0);
    const refused = await s.events.read({ types: ['auto_accept_refused'] });
    assert.equal(refused.length, 1);
    assert.match(String(refused[0]!.reason), /check 1 failed \(exit 1\)/);
    assert.match(popAppend(env), /Judge F-0003 first/);
  });
});

test('auto-accept (real repo): a diff that touches a file the check names is refused', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real', config: judgeOn() }, async (env) => {
    seedCheck(env.workdir);
    holder['F-0001'] = bgScripts();
    holder['F-0002'] = [
      approach('root approach'),
      run({ calls: [taskCreate('Task A'), checkedPush()] }),
      run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] }),
    ];
    holder['F-0003'] = [
      approach('step approach'),
      run(() => {
        writeFileSync(join(env.workdir, 'a.txt'), 'a\n');
        appendFileSync(join(env.workdir, 'check.js'), '// weakened\n');
        return { calls: [completeStep({ summary: 'A done' })] };
      }),
    ];
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const s = env.open();
    assert.equal((await s.events.read({ types: ['auto_accept'] })).length, 0);
    const refused = await s.events.read({ types: ['auto_accept_refused'] });
    assert.equal(refused.length, 1);
    assert.match(String(refused[0]!.reason), /check\.js/);
    const judges = await s.events.read({ types: ['judge'] });
    assert.equal(judges.length, 1);
    assert.equal('by' in judges[0]!, false);
    assert.match(popAppend(env), /Judge F-0003 first/);
  });
});

test('auto-accept: plain-string criteria are refused (criteria without checks) and the judge is asked', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real', config: judgeOn() }, async (env) => {
    Object.assign(holder, {
      'F-0001': bgScripts(),
      'F-0002': [
        approach('root approach'),
        run({ calls: [taskCreate('Task A'), push({ task: 'T-0001' })] }),
        run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] }),
      ],
      'F-0003': stepDone(),
    } satisfies Scripts);
    await env.start();
    const s = env.open();
    const refused = await s.events.read({ types: ['auto_accept_refused'] });
    assert.equal(refused.length, 1);
    assert.match(String(refused[0]!.reason), /criteria without checks/);
    assert.ok(existsSync(join(s.runDir, 'evidence', 'F-0003', 'evidence.md')), 'diff-only evidence is still written');
  });
});

test('evidence with a Git that has no snapshot: diff unavailable, the check still runs, auto-accept is refused', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, config: judgeOn() }, async (env) => {
    writeFileSync(join(env.workdir, 'check.js'), CHECK_JS);
    Object.assign(
      holder,
      evidenceScripts(env.workdir, [run({ calls: [judge('F-0003'), completeStep({ summary: 'root done' })] })]),
    );
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const s = env.open();
    const md = readFileSync(join(s.runDir, 'evidence', 'F-0003', 'evidence.md'), 'utf8');
    assert.match(md, /unavailable/);
    assert.match(md, /exit 0/);
    assert.ok(existsSync(join(s.runDir, 'evidence', 'F-0003', 'check-1.log')));
    assert.equal((await s.events.read({ types: ['check'] })).length, 1);
    assert.equal((await s.events.read({ types: ['auto_accept'] })).length, 0);
    const refused = await s.events.read({ types: ['auto_accept_refused'] });
    assert.equal(refused.length, 1);
    assert.match(String(refused[0]!.reason), /diff unavailable/);
  });
});

// ---------------------------------------------------------------- lazy descent, headless steps (ANT-92)

const LAZY: HarnessConfig = {
  ...BASE,
  descent: { mode: 'lazy', pushAtFraction: 0.45, steer: true },
  stepHeadTurn: false,
};
const LAZY_HEAD: HarnessConfig = { ...LAZY, stepHeadTurn: true };

/** background -> root pushes one step -> judges it -> done. `step` scripts the step frame F-0003. */
function oneStepScripts(step: FakeRunScript[]): Scripts {
  return {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: tpush(1) }),
      run({ calls: [judge('F-0003'), call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'met' })] }),
    ],
    'F-0003': step,
  };
}

const reqsOf = (env: Env, frame: string) => env.provider.calls.filter((c) => c.request.frameId === frame);

test('lazy: a root that works the goal itself finishes with no push and its done tasks are committed', async () => {
  const holder: Scripts = {};
  await withEnv({ scripts: holder, git: 'real', config: LAZY }, async (env) => {
    Object.assign(holder, {
      'F-0001': bgScripts(),
      'F-0002': [
        approach('root approach'),
        run(
          writes('work.txt', env.workdir, {
            calls: [
              taskCreate('Do it'),
              call('task_update', { id: 'T-0001', status: 'done', evidence: 'did it myself' }),
              completeStep({ summary: 'root done' }),
            ],
          }),
        ),
      ],
    } satisfies Scripts);
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const s = env.open();
    const types = (await s.events.read()).map((e) => e.type);
    assert.equal(types.filter((t) => t === 'push').length, 0);
    assert.equal((await s.frames.list()).length, 2);
    assert.equal(sh(env.workdir, 'log', '-1', '--format=%s'), 'T-0001: Do it');
    assert.match(sh(env.workdir, 'log', '-1', '--format=%B'), /did it myself/);
    assert.equal((await s.tasks.get('T-0001')).status, 'done');
  });
});

test('lazy: requests carry the lazy system prompt and head suffix; eager carries the plan-and-push text', async () => {
  await withEnv({ scripts: lifecycleScripts(), config: LAZY_HEAD }, async (env) => {
    await env.start();
    const root = reqsOf(env, 'F-0002');
    assert.equal(root[0]!.request.system, FRAME_SYSTEM);
    assert.equal(root[0]!.request.append, HEAD_TURN_SUFFIX_LAZY.trimStart());
    assert.equal(reqsOf(env, 'F-0003')[0]!.request.system, FRAME_SYSTEM);
    assert.ok(reqsOf(env, 'F-0003')[0]!.request.append.endsWith(HEAD_TURN_SUFFIX_LAZY));
  });
  await withEnv({ scripts: lifecycleScripts() }, async (env) => {
    await env.start();
    const root = reqsOf(env, 'F-0002');
    assert.equal(root[0]!.request.system, FRAME_SYSTEM_EAGER);
    assert.equal(root[0]!.request.append, HEAD_TURN_SUFFIX.trimStart());
    assert.ok(reqsOf(env, 'F-0003')[0]!.request.append.endsWith(HEAD_TURN_SUFFIX));
  });
});

test('lazy: pushAtFraction reaches the system prompt of every frame', async () => {
  const config: HarnessConfig = { ...LAZY, descent: { mode: 'lazy', pushAtFraction: 0.3, steer: true } };
  await withEnv({ scripts: oneStepScripts([run({ text: 'step approach', calls: [completeStep()] })]), config }, async (env) => {
    await env.start();
    for (const c of env.provider.calls.filter((x) => x.request.frameId !== 'F-0001')) {
      assert.ok(c.request.system.includes('about 30% of the cap'), c.request.frameId);
    }
  });
});

test('cycle messages show the context use of the frame', async () => {
  await withEnv({ scripts: lifecycleScripts(), config: LAZY_HEAD }, async (env) => {
    await env.start();
    const cycles = reqsOf(env, 'F-0002').slice(1);
    assert.ok(cycles.length >= 2);
    for (const c of cycles) assert.match(c.request.append, /Context use: \d+ of 50000 tokens \(\d+(\.\d+)?% of the cap\)\./);
    assert.match(cycles[0]!.request.append, /Push threshold: 22500 tokens/);
  });
});

test('lazy root, first cycle: tasks are created and the goal is worked, no planning step', async () => {
  await withEnv({ scripts: { 'F-0001': bgScripts(), 'F-0002': rootDone() }, config: LAZY }, async (env) => {
    await env.start();
    const first = reqsOf(env, 'F-0002')[1]!.request.append;
    assert.ok(first.includes('then work them.'), first);
  });
});

test('step without a head turn: one request from the parent anchor, brief and cycle message together, anchored at its first text', async () => {
  await withEnv({ scripts: oneStepScripts([run({ text: 'step approach', calls: [completeStep()] })]), config: LAZY }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const s = env.open();
    const frames = await s.frames.list();
    const rootAnchor = frames.find((f) => f.id === 'F-0002')!.anchor!;
    const step = frames.find((f) => f.id === 'F-0003')!;

    const calls = reqsOf(env, 'F-0003');
    assert.equal(calls.length, 1, 'no head turn run');
    const r = calls[0]!.request;
    assert.deepEqual(r.continuation, rootAnchor.continuation);
    assert.equal(r.anchorAt, 'first_assistant');
    assert.equal(r.maxTurns, env.config.limits.maxTurnsPerCycle);
    assert.match(r.append, /Do the thing/);
    assert.match(r.append, /it is done/);
    assert.match(r.append, /# Cycle 1 /);
    assert.ok(!r.append.includes('Approach'), 'no head turn suffix');
    assert.ok(!r.append.endsWith(HEAD_TURN_SUFFIX_LAZY));

    assert.ok(step.anchor?.continuation, 'step anchor addresses its first assistant message');
    assert.equal(step.anchor!.version, 1);
    assert.equal(typeof step.anchor!.contextTokens, 'number');
    assert.equal(await s.frames.approach('F-0003'), 'step approach');
    const conv = env.provider.conversationOf(step.anchor!.continuation!)!;
    assert.deepEqual(conv[conv.length - 1], { role: 'assistant', text: 'step approach' });
    assert.ok(
      !conv.some((m) => m.role === 'assistant' && m.text.startsWith('[tool_call')),
      'anchor excludes the later tool call',
    );
    assert.equal(conv.length, conv.lastIndexOf(conv[conv.length - 1]!) + 1);
    // the first message of the cycle is the parent's brief and the cycle together
    assert.equal(conv[conv.length - 2]!.text, r.append);

    const ev = (await s.events.read({ types: ['anchor'] })).filter((e) => e.frame === 'F-0003');
    assert.equal(ev.length, 1);
    assert.equal(ev[0]!.at, 'first_assistant');
    assert.equal(ev[0]!.native, true);
  });
});

test('step without a head turn on a provider without native continuation: rendered prefix, cycle message appended', async () => {
  await withEnv(
    {
      scripts: oneStepScripts([run({ text: 'step approach', calls: [completeStep()] })]),
      config: LAZY,
      caps: { nativeContinuation: false, promptCache: true, steer: true },
    },
    async (env) => {
      const rec = await env.start();
      assert.equal(rec.status, 'done');
      const calls = reqsOf(env, 'F-0003');
      assert.equal(calls.length, 1);
      const r = calls[0]!.request;
      assert.equal(r.continuation, undefined);
      assert.ok(r.prefix.length >= 1);
      assert.equal(r.prefix[0]!.role, 'user');
      assert.match(r.append, /^# Cycle 1 /);
      const step = (await env.open().frames.list()).find((f) => f.id === 'F-0003')!;
      assert.equal(step.anchor?.continuation, undefined);
      assert.equal(await env.open().frames.approach('F-0003'), 'step approach');
    },
  );
});

test('step whose first message is a tool call: anchor without a continuation', async () => {
  await withEnv({ scripts: oneStepScripts([run({ calls: [completeStep()] })]), config: LAZY }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const step = (await env.open().frames.list()).find((f) => f.id === 'F-0003')!;
    assert.ok(step.anchor);
    assert.equal(step.anchor!.continuation, undefined);
  });
});

test('step without a head turn: a rejected parent continuation reruns the first cycle from the prefix', async () => {
  const rejected: FakeRunScript = { ...run(), rejectContinuation: true };
  await withEnv(
    { scripts: oneStepScripts([rejected, run({ text: 'step approach', calls: [completeStep()] })]), config: LAZY },
    async (env) => {
      const rec = await env.start();
      assert.equal(rec.status, 'done');
      const calls = reqsOf(env, 'F-0003');
      assert.equal(calls.length, 2);
      assert.ok(calls[0]!.request.continuation);
      assert.equal(calls[1]!.request.continuation, undefined);
      assert.ok(calls[1]!.request.prefix.length >= 1);
    },
  );
});

test('stepHeadTurn true: a step has a head turn (max one turn, suffix) and a separate cycle, anchored at the end of the head turn', async () => {
  await withEnv({ scripts: oneStepScripts(stepDone()), config: LAZY_HEAD }, async (env) => {
    const rec = await env.start();
    assert.equal(rec.status, 'done');
    const calls = reqsOf(env, 'F-0003');
    assert.equal(calls.length, 2);
    assert.equal(calls[0]!.request.maxTurns, 1);
    assert.ok(calls[0]!.request.append.endsWith(HEAD_TURN_SUFFIX_LAZY));
    assert.match(calls[1]!.request.append, /^# Cycle 1 /);
    assert.equal(calls[0]!.request.anchorAt === 'first_assistant', false);
  });
});

test('the root keeps its head turn when stepHeadTurn is false', async () => {
  await withEnv({ scripts: { 'F-0001': bgScripts(), 'F-0002': rootDone() }, config: LAZY }, async (env) => {
    await env.start();
    const root = reqsOf(env, 'F-0002');
    assert.equal(root.length, 2);
    assert.equal(root[0]!.request.maxTurns, 1);
    assert.equal(root[0]!.request.append, HEAD_TURN_SUFFIX_LAZY.trimStart());
  });
});

// ---------------------------------------------------------------- charter from the plan (ANT-93)

const PLAN_WITH_ACCEPTANCE =
  '# Plan: Widgets\n\nBuild the widget.\n\n## 1. Parser\n\nAcceptance:\n- parses empty input\n- rejects junk\n\n## 2. Docs\n\nAcceptance:\n- README mentions it\n';

async function startPlan(env: Env, text: string): Promise<RunRecord> {
  const file = join(env.dir, 'plan.md');
  writeFileSync(file, text);
  return env.engine.start({ kind: 'file', source: file });
}

test('charter from plan: auto + plan with acceptance runs no background frame; F-0001 is the root', async () => {
  await withEnv({ scripts: { 'F-0001': rootDone() }, config: LAZY }, async (env) => {
    const rec = await startPlan(env, PLAN_WITH_ACCEPTANCE);
    assert.equal(rec.status, 'done');
    const s = env.open();
    const frames = await s.frames.list();
    assert.deepEqual(frames.map((f) => f.kind), ['root']);
    assert.equal(frames[0]!.id, 'F-0001');

    const charter = (await s.run.readText('charter.md')) ?? '';
    for (const item of ['parses empty input', 'rejects junk', 'README mentions it']) assert.ok(charter.includes(item), item);
    assert.match(charter, /\[1\. Parser\] parses empty input/);
    const bg = (await s.run.readText('background.md')) ?? '';
    assert.match(bg, /root frame surveys the project itself/i);

    const ev = (await s.events.read({ types: ['charter'] }))[0] as unknown as { source: string; criteria: number };
    assert.equal(ev.source, 'plan');
    assert.equal(ev.criteria, 3);
    assert.equal((await s.run.load()).charterSource, 'plan');

    const head = await s.frames.head('F-0001');
    assert.ok(head.includes('# Survey'));
    assert.ok(head.includes('rejects junk'));
  });
});

test('charter from plan: charter.mode survey runs the background frame for the same plan', async () => {
  const config: HarnessConfig = { ...LAZY, charter: { mode: 'survey' } };
  await withEnv({ scripts: { 'F-0001': bgScripts(), 'F-0002': rootDone() }, config }, async (env) => {
    const rec = await startPlan(env, PLAN_WITH_ACCEPTANCE);
    assert.equal(rec.status, 'done');
    const s = env.open();
    assert.deepEqual((await s.frames.list()).map((f) => f.kind), ['background', 'root']);
    const ev = (await s.events.read({ types: ['charter'] }))[0] as unknown as { source: string };
    assert.equal(ev.source, 'survey');
    assert.equal((await s.run.load()).charterSource, 'survey');
    assert.ok(!(await s.frames.head('F-0002')).includes('# Survey'));
  });
});

test('charter from plan: a text goal under auto runs the background frame', async () => {
  await withEnv({ scripts: { 'F-0001': bgScripts(), 'F-0002': rootDone() }, config: LAZY }, async (env) => {
    await env.start('Add a retry to the fetch helper');
    const s = env.open();
    assert.deepEqual((await s.frames.list()).map((f) => f.kind), ['background', 'root']);
    const ev = (await s.events.read({ types: ['charter'] }))[0] as unknown as { source: string };
    assert.equal(ev.source, 'survey');
  });
});

test('charter from plan: a plan file without acceptance items under auto runs the background frame', async () => {
  await withEnv({ scripts: { 'F-0001': bgScripts(), 'F-0002': rootDone() }, config: LAZY }, async (env) => {
    await startPlan(env, '# My Plan\n\nbody text\n\n## One\n\n- a bullet\n');
    assert.deepEqual((await env.open().frames.list()).map((f) => f.kind), ['background', 'root']);
  });
});

// ---------------------------------------------------------------- fork-point metrics (D6)

test('metrics: parent context at each inherit push and re-reads per child, from a scripted run', async () => {
  const read = (file_path: string): FakeCall => ({ builtin: 'read', input: { file_path } });
  const grep = (input: unknown): FakeCall => ({ builtin: 'grep', input });
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      run({ text: 'root approach', usage: { contextTokens: 1000 } }),
      run(
        { calls: [read('src/a.ts'), read('src/b.ts'), grep({ pattern: 'x', path: 'src/d.ts' })], usage: { contextTokens: 5000 } },
        { calls: [call('handoff', { context: 'fresh', brief: 'Look at a' })], usage: { contextTokens: 6000 } },
        { calls: [push()], usage: { contextTokens: 7500 } },
      ),
      // the second cycle has read only c.ts: a.ts is no longer in the parent's context
      run({ calls: [read('src/c.ts')], usage: { contextTokens: 1500 } }, { calls: [push()], usage: { contextTokens: 1800 } }),
      once('complete_step', { outcome: 'done', summary: 'root done', assessment: 'all met' }),
    ],
    'F-0003': [run({ calls: [read('src/a.ts')] }, { calls: [call('report', { outcome: 'done', summary: 'looked' })] })],
    'F-0004': [
      approach('step approach'),
      run(
        {
          calls: [
            read('./src/a.ts'), // counts
            grep({ pattern: 'x', path: 'src/b.ts' }), // counts
            read('src/a.ts'), // counts again
            grep({ pattern: 'x', path: 'src' }), // a directory
            grep({ pattern: 'x' }), // the working directory
            read('src/d.ts'), // the parent only searched it
            read('src/new.ts'),
          ],
        },
        { calls: [completeStep()] },
      ),
    ],
    'F-0005': [approach('step approach'), run({ calls: [read('src/a.ts')] }, { calls: [completeStep()] })],
  };
  await withEnv({ scripts }, async (e) => {
    assert.equal((await e.start()).status, 'done');
    const s = e.open();
    const pushes = await s.events.read({ types: ['push'] });
    assert.deepEqual(
      pushes.map((p) => [p.child, p.sinceAnchor, p.contextTokens]),
      [['F-0004', 6500, 7500], ['F-0005', 800, 1800]],
    );

    const report = await buildMetrics(s.runDir);
    const root = report.frames.find((f) => f.id === 'F-0002')!;
    assert.equal(root.parentAtPush, undefined);
    assert.equal(root.reReads, undefined);
    assert.deepEqual(
      root.children.map((f) => [f.id, f.kind, f.parentAtPush, f.reReads]),
      [
        ['F-0003', 'delegate', undefined, 1],
        ['F-0004', 'step', { sinceAnchor: 6500, contextTokens: 7500 }, 3],
        ['F-0005', 'step', { sinceAnchor: 800, contextTokens: 1800 }, 0],
      ],
    );
    const out = formatMetrics(report);
    assert.match(out, /^ {6}re-reads 1$/m);
    assert.match(out, /^ {6}parent at push: since anchor 6 500, live 7 500; re-reads 3$/m);
    assert.match(out, /^ {6}parent at push: since anchor 800, live 1 800; re-reads 0$/m);

    // a run written before the fields existed: same log without them
    const file = join(s.runDir, 'events.jsonl');
    const old = readFileSync(file, 'utf8').trim().split('\n').map((l) => {
      const ev = JSON.parse(l) as Record<string, unknown>;
      if (ev.type === 'tool_call') delete ev.path;
      if (ev.type === 'push') {
        delete ev.contextTokens;
        delete ev.sinceAnchor;
      }
      return JSON.stringify(ev);
    });
    writeFileSync(file, old.join('\n') + '\n');
    const before = await buildMetrics(s.runDir);
    const step = before.frames.find((f) => f.id === 'F-0002')!.children[1]!;
    assert.deepEqual(step.parentAtPush, { sinceAnchor: null, contextTokens: null });
    assert.equal(step.reReads, null);
    assert.match(formatMetrics(before), /parent at push: since anchor \?, live \?; re-reads \?/);
  });
});

import { TEST_WORKDIR } from './test-workdir.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { Git } from '../src/core/git.ts';
import { buildStatus, fmt, formatStatus, latestRunDir, renderReport } from '../src/core/engine/status.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import { createFrameStore, type FrameRecord } from '../src/core/store/frame-store.ts';
import { createRunStore } from '../src/core/store/run-store.ts';
import { createStackEngine } from '../src/core/engine/stack-engine.ts';
import { createFreshRunner } from '../src/core/tools/fresh-runner.ts';
import type { ToolDeps } from '../src/core/tools/deps.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeCall, type FakeRunScript } from '../src/providers/fake/script.ts';

const BASE: HarnessConfig = {
  ...DEFAULT_CONFIG,
  lead: { ...DEFAULT_CONFIG.lead, mode: 'plan', map: true },
  provider: 'fake',
  budget: { ...DEFAULT_CONFIG.budget, cap: 50000 },
};

const okGit: Git = {
  async assertRepo() {},
  async commitAll() {
    return 'abc1234';
  },
};
const failingGit: Git = {
  async assertRepo() {},
  async commitAll() {
    throw new Error('hook rejected the commit');
  },
};

type Scripts = Record<string, FakeRunScript[]>;

const call = (tool: string, input: unknown): FakeCall => ({ tool, input });
const approach = (t = 'approach'): FakeRunScript => run(text(t));
const once = (tool: string, input: unknown): FakeRunScript => run({ calls: [call(tool, input)] });
const bgScripts = (): FakeRunScript[] => [
  approach('bg approach'),
  once('complete_step', {
    outcome: 'done',
    summary: 'bg summary',
    charter: { intent: 'Build X', criteria: ['X works'], values: ['simple'] },
    next: 'Plan first',
  }),
];
const taskCreate = (title: string): FakeCall =>
  call('task_create', { title, summary: `${title} summary`, description: `${title} description`, acceptance: `${title} accepted` });
const push = (extra: Record<string, unknown> = {}): FakeCall =>
  call('handoff', { context: 'inherit', brief: 'Do the thing', criteria: 'it is done', next: 'start', then: 'complete', ...extra });

/** background -> root (task T-0001, one step, accept) -> done. */
const taskRun = (): Scripts => ({
  'F-0001': bgScripts(),
  'F-0002': [
    approach('root approach'),
    run({ calls: [taskCreate('Data model'), push({ task: 'T-0001' })] }),
    run({
      calls: [
        call('judge_step', { child: 'F-0003', verdict: 'accept', reason: 'accept F-0003' }),
        call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'ROOT-ASSESSMENT all criteria met' }),
      ],
    }),
  ],
  'F-0003': [
    approach('step approach'),
    run({ calls: [call('complete_step', { outcome: 'done', summary: 'step summary', assessment: 'criteria met' })] }),
  ],
});

async function withRun(
  scripts: Scripts,
  fn: (e: { runDir: string; runsDir: string; dir: string }) => Promise<void>,
  o: { git?: Git; withDelegate?: boolean; goal?: string; config?: HarnessConfig } = {},
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-status-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    const runsDir = join(dir, 'runs');
    const clock = fixedClock('2026-12-20T22:40:00.000Z', 1000);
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
    const engine = createStackEngine({
      config: o.config ?? BASE,
      workdir,
      provider,
      clock,
      git: o.git ?? okGit,
      runsDir,
      retryDelayMs: 0,
      renderReport: async (d) => renderReport(d),
      ...(o.withDelegate ? { freshRunner: (deps: ToolDeps) => createFreshRunner(deps, { provider, workdir, clock }) } : {}),
    });
    await engine.start({ kind: 'text', source: o.goal ?? 'Build the widget now' });
    assert.ok(engine.runDir);
    await fn({ runDir: engine.runDir, runsDir, dir });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('buildStatus reports a finished run: run, tasks, frames, context, usage, verdicts', async () => {
  await withRun(taskRun(), async ({ runDir }) => {
    const r = await buildStatus(runDir);
    assert.equal(r.run.status, 'done');
    assert.equal(r.run.phase, 'finished');
    assert.equal(r.run.goal.split('\n')[0], 'Build the widget now');
    assert.equal(r.run.outcome?.status, 'done');
    assert.deepEqual(r.stack, []);

    assert.equal(r.tasks.counts.done, 1);
    assert.equal(r.tasks.counts.new, 0);
    assert.equal(r.tasks.items.length, 1);
    assert.equal(r.tasks.items[0]!.id, 'T-0001');
    assert.equal(r.tasks.items[0]!.title, 'Data model');
    assert.equal(r.tasks.items[0]!.status, 'done');
    assert.equal(r.tasks.items[0]!.commit, 'abc1234');
    assert.deepEqual(r.tasks.uncommitted, []);

    assert.equal(r.frames.total, 3);
    assert.equal(r.frames.done, 3);
    assert.equal(r.frames.delegates, 0);
    assert.deepEqual(
      r.frames.rows.map((f) => f.id),
      ['F-0001', 'F-0002', 'F-0003'],
    );
    const step = r.frames.rows.find((f) => f.id === 'F-0003')!;
    assert.equal(step.kind, 'step');
    assert.equal(step.task, 'T-0001');
    assert.equal(step.verdict, 'accept');

    assert.equal(r.context.cap, 50000);
    assert.equal(r.context.capViolations, 0);
    assert.ok(r.context.maxFrameContext > 0);
    assert.ok(r.context.maxFrame);

    const requests = Object.values(r.usage).reduce((n, u) => n + u.requests, 0);
    assert.ok(requests > 0);

    assert.equal(r.verdicts.accept, 1);
    assert.equal(r.verdicts.rework, 0);
    assert.equal(r.verdicts.reject, 0);
    assert.deepEqual(r.verdicts.awaiting, []);
    assert.equal(r.openEscalation, undefined);
  });
});

test('buildStatus limits recent events to the requested count', async () => {
  await withRun(taskRun(), async ({ runDir }) => {
    assert.equal((await buildStatus(runDir, { events: 3 })).recentEvents.length, 3);
    assert.equal((await buildStatus(runDir)).recentEvents.length, 5);
  });
});

test('formatStatus prints the spec layout', async () => {
  await withRun(taskRun(), async ({ runDir }) => {
    const r = await buildStatus(runDir);
    const t = formatStatus(r);
    const lines = t.split('\n');
    assert.equal(lines[0], `run ${r.run.id}  status done  phase finished`);
    assert.equal(lines[1], 'goal: Build the widget now');
    assert.ok(lines.some((l) => l === 'tasks: new 0, in-progress 0, blocked 0, done 1, discarded 0'));
    assert.ok(lines.some((l) => /^\s+T-0001 done\s+Data model\s+commit abc1234/.test(l)), t);
    assert.ok(lines.some((l) => l === 'frames: 3 (done 3, overflow 0, failed 0); delegates 0'), t);
    assert.ok(lines.some((l) => /^context: cap 50.000; max frame context .+ \(F-\d{4}\); cap violations 0$/.test(l)), t);
    assert.ok(lines.some((l) => /^usage by tier: /.test(l)), t);
    assert.ok(lines.some((l) => l === 'verdicts: accept 1, rework 0, reject 0'), t);
    assert.ok(lines.some((l) => /^recent events/.test(l)), t);
    assert.ok(!lines.some((l) => /^open escalation/.test(l)));
  });
});

test('status of an escalated run shows the stack and the open escalation', async () => {
  const scripts: Scripts = {
    'F-0001': [approach(), once('escalate', { question: 'Which database?\nmore detail', context: 'two options', options: ['pg', 'sqlite'] })],
  };
  await withRun(scripts, async ({ runDir }) => {
    const r = await buildStatus(runDir);
    assert.equal(r.run.status, 'escalated');
    assert.equal(r.stack.length, 1);
    assert.equal(r.stack[0]!.id, 'F-0001');
    assert.equal(r.openEscalation?.id, 'E-0001');
    assert.match(r.openEscalation!.question, /^Which database\?/);
    const t = formatStatus(r);
    assert.match(t, /^run .+  status escalated  phase background$/m);
    assert.match(t, /^stack: F-0001 background/m);
    assert.match(t, /^open escalation: E-0001 Which database\?$/m);
  });
});

test('delegate frames are counted separately from the other frames', async () => {
  const scripts: Scripts = {
    'F-0001': bgScripts(),
    'F-0002': [
      approach('root approach'),
      run({ calls: [call('handoff', { context: 'fresh', tier: 'small', brief: 'look' })] }),
      run({ calls: [call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'met' })] }),
    ],
    'F-0003': [run({ calls: [call('report', { outcome: 'done', summary: 'looked' })] })],
  };
  await withRun(
    scripts,
    async ({ runDir }) => {
      const r = await buildStatus(runDir);
      assert.equal(r.frames.delegates, 1);
      assert.ok(r.frames.rows.some((f) => f.id === 'F-0003' && f.kind === 'delegate'));
      assert.match(formatStatus(r), /delegates 1$/m);
    },
    { withDelegate: true },
  );
});

test('a done task whose commit failed is listed as uncommitted', async () => {
  await withRun(
    taskRun(),
    async ({ runDir }) => {
      const r = await buildStatus(runDir);
      assert.equal(r.tasks.counts.done, 1);
      assert.deepEqual(r.tasks.uncommitted, ['T-0001']);
      assert.equal(r.tasks.items[0]!.commit, undefined);
    },
    { git: failingGit },
  );
});

test('buildStatus is read-only: no lock, no new or changed files', async () => {
  await withRun(taskRun(), async ({ runDir }) => {
    const snapshot = (): string[] =>
      (readdirSync(runDir, { recursive: true }) as string[]).sort().map((p) => `${p}:${statSync(join(runDir, p)).mtimeMs}`);
    const before = snapshot();
    await buildStatus(runDir);
    formatStatus(await buildStatus(runDir));
    assert.deepEqual(snapshot(), before);
    assert.ok(!existsSync(join(runDir, 'run.lock')));
  });
});

test('renderReport: outcome, goal definition, root assessment, task table, frame table with verdicts, tier totals', async () => {
  await withRun(taskRun(), async ({ runDir }) => {
    const md = await renderReport(runDir);
    assert.match(md, /root done/);
    assert.match(md, /Build X/);
    assert.match(md, /X works/);
    assert.match(md, /ROOT-ASSESSMENT all criteria met/);
    assert.match(md, /T-0001/);
    assert.match(md, /Data model/);
    assert.match(md, /verdict/i);
    assert.match(md, /^\|.*F-0003.*accept.*\|$/m);
    assert.match(md, /small|medium|large/);
    assert.match(md, /cap/i);
  });
});

test('renderReport: cost by tier has a usd column, a total row and the prices line', async () => {
  await withRun(taskRun(), async ({ runDir }) => {
    const md = await renderReport(runDir);
    assert.match(md, /^\|.*tier.*model.*requests.*input.*cache read.*cache write.*output.*usd.*\|$/m);
    assert.match(md, /^\|\s*total\s*\|.*\|$/m);
    assert.match(md, /Prices \(\$\/MTok input\/output\/cache read\/cache write\)/);
  });
});

test('the engine writes report.md at run end using the report renderer', async () => {
  await withRun(taskRun(), async ({ runDir }) => {
    assert.ok(existsSync(join(runDir, 'report.md')));
  });
});

test('latestRunDir picks the most recent run id and ignores other entries', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-latest-'));
  try {
    assert.equal(await latestRunDir(join(dir, 'missing')), undefined);
    assert.equal(await latestRunDir(dir), undefined);
    mkdirSync(join(dir, '20261220-224000-alpha'));
    mkdirSync(join(dir, '20261221-000100-beta'));
    mkdirSync(join(dir, '20261219-235959-gamma'));
    mkdirSync(join(dir, 'not-a-run'));
    const latest = await latestRunDir(dir);
    assert.ok(latest);
    assert.match(latest.replaceAll('\\', '/'), /20261221-000100-beta$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fmt groups thousands and leaves small numbers alone', () => {
  assert.equal(fmt(84), '84');
  assert.match(fmt(84213), /^84.213$/);
  assert.match(fmt(300000), /^300.000$/);
  assert.notEqual(fmt(84213), '84213');
});

// ---------------------------------------------------------------- watchdog section (ANT-87)

/** Rewrites events.jsonl without the watchdog events a default-config run may have raised. */
function stripWatchdogEvents(runDir: string): void {
  const file = join(runDir, 'events.jsonl');
  const kept = readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '' && !/"type":"watchdog/.test(l));
  writeFileSync(file, kept.join('\n') + '\n');
}

test('renderReport: ## Watchdog says "No alerts." when the run raised none', async () => {
  await withRun(taskRun(), async ({ runDir }) => {
    stripWatchdogEvents(runDir);
    const md = await renderReport(runDir);
    assert.match(md, /^## Watchdog$/m);
    assert.match(md, /No alerts\./);
    assert.doesNotMatch(md, /Stopped by the watchdog/);
  });
});

test('renderReport: ## Watchdog lists alerts and the stop line', async () => {
  await withRun(taskRun(), async ({ runDir }) => {
    stripWatchdogEvents(runDir);
    const log = createEventLog(runDir, fixedClock('2026-12-20T23:00:00.000Z', 1000));
    await log.append({ type: 'watchdog', frame: 'F-0002', rule: 'context', scope: 'frame', value: 45000, threshold: 40000 });
    await log.append({ type: 'watchdog', rule: 'stall', scope: 'run', value: 700, threshold: 600 });
    await log.append({ type: 'watchdog', frame: 'F-0002', rule: 'budget_tokens', scope: 'run', value: 52000, threshold: 50000 });
    await log.append({ type: 'watchdog_stop', frame: 'F-0002', rule: 'budget_tokens', value: 52000, threshold: 50000 });
    const md = await renderReport(runDir);
    assert.match(md, /^## Watchdog$/m);
    assert.doesNotMatch(md, /No alerts\./);
    assert.match(md, new RegExp(String.raw`^- \S+ context F-0002 value ${fmt(45000)} threshold ${fmt(40000)}$`, 'm'));
    assert.match(md, new RegExp(String.raw`^- \S+ stall - value 700s threshold 600s$`, 'm'));
    assert.match(md, new RegExp(String.raw`^- \S+ budget_tokens F-0002 value ${fmt(52000)} threshold ${fmt(50000)}$`, 'm'));
    assert.match(
      md,
      new RegExp(
        String.raw`Stopped by the watchdog at \S+: budget_tokens value ${fmt(52000)} >= threshold ${fmt(50000)} \(frame F-0002\); the run is interrupted and resumable\.`,
      ),
    );
  });
});

// ---- harness auto-accept label (ANT-91)

const snapshotGit: Git = {
  async assertRepo() {},
  async commitAll() {
    return 'abc1234';
  },
  async snapshot() {
    return 'tree0';
  },
  async diffTrees() {
    return { stat: [], files: [] };
  },
};

/** root pushes a step with a passing check; the harness accepts it, so the root never calls judge_step. */
const autoRun = (): Scripts => ({
  'F-0001': bgScripts(),
  'F-0002': [
    approach('root approach'),
    run({ calls: [taskCreate('Data model'), push({ task: 'T-0001', criteria: [{ text: 'node runs', check: 'node -v' }] })] }),
    run({ calls: [call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'ok' })] }),
  ],
  'F-0003': [
    approach('step approach'),
    run({ calls: [call('complete_step', { outcome: 'done', summary: 'step summary', assessment: 'criteria met' })] }),
  ],
});

const autoConfig: HarnessConfig = { ...BASE, judge: { ...BASE.judge, autoAccept: true } };

test('a harness auto-accepted step shows "accept (harness)" in status and in the report frame table', async () => {
  await withRun(
    autoRun(),
    async ({ runDir }) => {
      const r = await buildStatus(runDir);
      assert.equal(r.frames.rows.find((f) => f.id === 'F-0003')!.verdict, 'accept (harness)');
      const md = await renderReport(runDir);
      assert.match(md, /^\|.*F-0003.*accept \(harness\).*\|$/m);
    },
    { git: snapshotGit, config: autoConfig },
  );
});

test('old logs: a run whose events hold push, delegate, push_step and delegate tool calls still renders in status', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-status-old-'));
  try {
    const clock = fixedClock('2026-12-20T22:40:00.000Z', 1000);
    await createRunStore(dir, clock).create({
      schema: 1,
      id: '20261220-224000-goal',
      status: 'done',
      phase: 'finished',
      workdir: TEST_WORKDIR,
      provider: 'fake',
      input: { kind: 'text', source: 'old goal' },
      stack: [],
      config: BASE,
    });
    const base: Omit<FrameRecord, 'id' | 'createdAt'> = {
      kind: 'root',
      depth: 0,
      tier: 'large',
      status: 'done',
      cycles: 1,
      nudges: 0,
      consecutiveOverflows: 0,
      maxContextTokens: 0,
      requests: 0,
      pending: { kind: 'first' },
    };
    const frames = createFrameStore(dir, clock);
    await frames.create({ ...base, kind: 'background' }, 'h');
    await frames.create(base, 'h');
    await frames.create({ ...base, kind: 'step', depth: 1, parent: 'F-0002' }, 'h');
    await frames.create({ ...base, kind: 'delegate', depth: 1, parent: 'F-0002', tier: 'small' }, 'h');
    const events = createEventLog(dir, clock);
    await events.append({ type: 'tool_call', frame: 'F-0002', tool: 'push_step' });
    await events.append({ type: 'push', frame: 'F-0002', child: 'F-0003', task: 'T-0001' });
    await events.append({ type: 'tool_call', frame: 'F-0002', tool: 'delegate' });
    await events.append({ type: 'delegate', frame: 'F-0002', child: 'F-0004', tier: 'small', outcome: 'done' });
    const r = await buildStatus(dir);
    assert.equal(r.frames.delegates, 1);
    assert.ok(r.frames.rows.some((f) => f.id === 'F-0003' && f.kind === 'step'));
    assert.ok(r.frames.rows.some((f) => f.id === 'F-0004' && f.kind === 'delegate'));
    assert.match(formatStatus(r), /delegates 1$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

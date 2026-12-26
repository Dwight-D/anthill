import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { Git } from '../src/core/git.ts';
import { buildMetrics } from '../src/core/engine/metrics.ts';
import { createStackEngine, type StackEngine } from '../src/core/engine/stack-engine.ts';
import { renderReport } from '../src/core/engine/status.ts';
import type { WatchFile } from '../src/core/engine/watchdog.ts';
import { createEventLog, type HarnessEvent } from '../src/core/store/event-log.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeCall, type FakeRunScript, type FakeUsage } from '../src/providers/fake/script.ts';

// ---------------------------------------------------------------- helpers

const okGit: Git = {
  async assertRepo() {},
  async commitAll() {
    return 'abc1234';
  },
};

const OFF: HarnessConfig['watchdog'] = {
  contextFraction: null,
  windowSeconds: 3600,
  windowTokens: null,
  stallSeconds: null,
  frameRetries: null,
  budgetUsd: null,
  budgetTokens: null,
  hardStop: false,
  tickSeconds: 15,
};

/** cap 50000: soft 37500, hard 45000. */
function cfg(w: Partial<HarnessConfig['watchdog']>, cap = 50000): HarnessConfig {
  return {
    ...DEFAULT_CONFIG,
    lead: { ...DEFAULT_CONFIG.lead, mode: 'plan', map: true },
    provider: 'fake',
    budget: { ...DEFAULT_CONFIG.budget, cap },
    watchdog: { ...OFF, ...w },
  };
}

type Scripts = Record<string, FakeRunScript[]>;
const call = (tool: string, input: unknown): FakeCall => ({ tool, input });
const read = (): FakeCall => ({ builtin: 'read', input: {}, output: 'x' });
const approach = (t = 'approach'): FakeRunScript => run(text(t));
const once = (tool: string, input: unknown): FakeRunScript => run({ calls: [call(tool, input)] });
const bgDone = (): FakeRunScript =>
  once('complete_step', {
    outcome: 'done',
    summary: 'bg summary',
    charter: { intent: 'Build X', criteria: ['X works'], values: ['simple'] },
    next: 'Plan first',
  });
const rootComplete = (): FakeCall => call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'all met' });
const rootDone = (): FakeRunScript => run({ calls: [rootComplete()] });
const bg = (): FakeRunScript[] => [approach('bg approach'), bgDone()];

/** A root frame whose first working cycle makes one request with `usage`, then (next turn) completes. */
const rootWith = (...usages: FakeUsage[]): FakeRunScript[] => [
  approach('root approach'),
  run(...usages.map((u) => ({ calls: [read()], usage: u })), { calls: [rootComplete()] }),
];

/** A root frame whose first working cycle makes one request and ends there (the cycle is cut short by the stop). */
const rootCutShort = (u: FakeUsage): FakeRunScript[] => [approach('root approach'), run({ calls: [read()], usage: u }), rootDone()];

interface Ctx {
  dir: string;
  runDir: string;
  engine: StackEngine;
  events(): Promise<HarnessEvent[]>;
  watch(): WatchFile;
  report(): string;
  /** A resume engine over the same provider and run. */
  resume(config?: HarnessConfig): ReturnType<StackEngine['resume']>;
}

async function withRun(
  scripts: Scripts,
  config: HarnessConfig,
  fn: (c: Ctx, start: () => Promise<Awaited<ReturnType<StackEngine['start']>>>) => Promise<void>,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-wd-engine-'));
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
    const make = (runDir?: string, cfgOverride?: HarnessConfig): StackEngine =>
      createStackEngine({
        config: cfgOverride ?? config,
        workdir,
        provider,
        clock,
        git: okGit,
        runsDir,
        retryDelayMs: 0,
        renderReport: async (d) => renderReport(d),
        ...(runDir ? { runDir } : {}),
      });
    let engine = make();
    const ctx = {
      dir,
      get runDir() {
        assert.ok(engine.runDir, 'run dir not set');
        return engine.runDir;
      },
      get engine() {
        return engine;
      },
      events: () => createEventLog(ctx.runDir, clock).read(),
      watch: () => JSON.parse(readFileSync(join(ctx.runDir, 'watch.json'), 'utf8')) as WatchFile,
      report: () => readFileSync(join(ctx.runDir, 'report.md'), 'utf8'),
      resume: (resumeConfig?: HarnessConfig) => {
        const dirOf = ctx.runDir;
        engine = make(dirOf, resumeConfig);
        return engine.resume({});
      },
    } as Ctx;
    await fn(ctx, () => engine.start({ kind: 'text', source: 'Build the widget now' }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const ofType = (evs: HarnessEvent[], type: string): HarnessEvent[] => evs.filter((e) => e.type === type);
const alertsOf = (evs: HarnessEvent[], rule: string): HarnessEvent[] => evs.filter((e) => e.type === 'watchdog' && e.rule === rule);

// ---------------------------------------------------------------- each rule from a scripted provider

test('context: a usage above the fraction of the cap raises a watchdog event for that frame', async () => {
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': rootWith({ contextTokens: 30000 }) };
  await withRun(scripts, cfg({ contextFraction: 0.5 }), async (c, start) => {
    assert.equal((await start()).status, 'done');
    const evs = await c.events();
    const a = alertsOf(evs, 'context');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.frame, 'F-0002');
    assert.equal(a[0]!.scope, 'frame');
    assert.equal(a[0]!.value, 30000);
    assert.equal(a[0]!.threshold, 25000);
  });
});

test('frame_start events carry the frame cap', async () => {
  await withRun({ 'F-0001': bg(), 'F-0002': [approach(), rootDone()] }, cfg({}), async (c, start) => {
    await start();
    const starts = ofType(await c.events(), 'frame_start');
    assert.ok(starts.length >= 2);
    for (const s of starts) assert.equal(s.cap, 50000, String(s.frame));
  });
});

test('token_rate: churn inside the window at or above windowTokens raises a run alert', async () => {
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': rootWith({ input: 5000 }) };
  await withRun(scripts, cfg({ windowTokens: 4000, windowSeconds: 3600 }), async (c, start) => {
    assert.equal((await start()).status, 'done');
    const a = alertsOf(await c.events(), 'token_rate');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.scope, 'run');
    assert.equal(a[0]!.threshold, 4000);
    assert.ok((a[0]!.value as number) >= 4000);
  });
});

test('stall: wall time without a push, pop or judge raises a run alert', async () => {
  // the clock steps one second per call, so a few events after run_start exceed 3 seconds
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': [approach(), rootDone()] };
  await withRun(scripts, cfg({ stallSeconds: 3 }), async (c, start) => {
    assert.equal((await start()).status, 'done');
    const a = alertsOf(await c.events(), 'stall');
    assert.ok(a.length >= 1);
    assert.equal(a[0]!.scope, 'run');
    assert.equal(a[0]!.threshold, 3);
    assert.ok((a[0]!.value as number) >= 3);
  });
});

test('retries: a nudge cycle counts toward the frame\'s retries', async () => {
  const scripts: Scripts = {
    'F-0001': [approach(), run(text('I thought about it')), bgDone()],
    'F-0002': [approach(), rootDone()],
  };
  await withRun(scripts, cfg({ frameRetries: 1 }), async (c, start) => {
    assert.equal((await start()).status, 'done');
    const a = alertsOf(await c.events(), 'retries');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.frame, 'F-0001');
    assert.equal(a[0]!.scope, 'frame');
    assert.equal(a[0]!.value, 1);
    assert.equal(a[0]!.threshold, 1);
  });
});

test('retries: a context overflow (budget_hard) counts toward the frame\'s retries', async () => {
  const scripts: Scripts = {
    'F-0001': [
      approach(),
      run({ calls: [read()], usage: { contextTokens: 1000 } }, { calls: [read()], usage: { contextTokens: 46000 } }),
      bgDone(),
    ],
    'F-0002': [approach(), rootDone()],
  };
  await withRun(scripts, cfg({ frameRetries: 1 }), async (c, start) => {
    assert.equal((await start()).status, 'done');
    const evs = await c.events();
    assert.equal(ofType(evs, 'budget_hard').length, 1);
    const a = alertsOf(evs, 'retries');
    assert.ok(a.length >= 1);
    assert.equal(a[0]!.frame, 'F-0001');
  });
});

test('budget_usd: run spend at the threshold raises an alert; without hardStop the run finishes done', async () => {
  // opus input is $4 per million tokens: 100k input tokens is $0.40
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': rootWith({ input: 100000 }) };
  await withRun(scripts, cfg({ budgetUsd: 0.1 }, 1_000_000), async (c, start) => {
    assert.equal((await start()).status, 'done');
    const evs = await c.events();
    const a = alertsOf(evs, 'budget_usd');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.scope, 'run');
    assert.equal(a[0]!.threshold, 0.1);
    assert.ok((a[0]!.value as number) >= 0.1);
    assert.equal(ofType(evs, 'watchdog_stop').length, 0);
  });
});

test('budget_tokens: run churn at the threshold raises an alert; hardStop false leaves the run alone', async () => {
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': rootWith({ input: 30000 }) };
  await withRun(scripts, cfg({ budgetTokens: 20000 }), async (c, start) => {
    const rec = await start();
    assert.equal(rec.status, 'done');
    const evs = await c.events();
    const a = alertsOf(evs, 'budget_tokens');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.threshold, 20000);
    assert.ok((a[0]!.value as number) >= 20000);
    assert.equal(ofType(evs, 'watchdog_stop').length, 0);
    assert.equal(c.watch().status, 'done');
  });
});

// ---------------------------------------------------------------- latch

test('several high usages in one frame raise one alert per rule and frame', async () => {
  const scripts: Scripts = {
    'F-0001': bg(),
    'F-0002': rootWith({ contextTokens: 30000 }, { contextTokens: 31000 }, { contextTokens: 32000 }),
  };
  await withRun(scripts, cfg({ contextFraction: 0.5, budgetTokens: 1000 }), async (c, start) => {
    assert.equal((await start()).status, 'done');
    const evs = await c.events();
    assert.equal(alertsOf(evs, 'context').filter((e) => e.frame === 'F-0002').length, 1);
    assert.equal(alertsOf(evs, 'budget_tokens').length, 1);
  });
});

// ---------------------------------------------------------------- watch.json

test('watch.json after a finished run: status, tokens and usd match the run metrics', async () => {
  const scripts: Scripts = {
    'F-0001': bg(),
    'F-0002': rootWith({ input: 1000, output: 200, cacheRead: 300, cacheWrite: 50 }),
  };
  await withRun(scripts, cfg({ contextFraction: 0.9 }), async (c, start) => {
    assert.equal((await start()).status, 'done');
    const w = c.watch();
    assert.equal(w.schema, 1);
    assert.equal(w.runId, basename(c.runDir));
    assert.equal(w.status, 'done');
    assert.equal(typeof w.updatedAt, 'string');
    assert.equal(typeof w.sinceStepResultSeconds, 'number');
    assert.ok(Array.isArray(w.alerts));
    assert.deepEqual(w.thresholds, cfg({ contextFraction: 0.9 }).watchdog);
    const total = (await buildMetrics(c.runDir)).total;
    assert.equal(w.tokens.input, total.tokens.input);
    assert.equal(w.tokens.output, total.tokens.output);
    assert.equal(w.tokens.cacheRead, total.tokens.cacheRead);
    assert.equal(w.tokens.cacheWrite, total.tokens.cacheWrite);
    assert.equal(w.tokens.churn, total.tokens.input + total.tokens.cacheWrite + total.tokens.output);
    assert.ok(Math.abs(w.usd - total.usd) < 1e-6, `${w.usd} vs ${total.usd}`);
    assert.ok(w.usd > 0);
  });
});

test('an alert clears with reason ended when its frame pops, and watch.json then lists no alerts', async () => {
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': rootWith({ contextTokens: 30000 }) };
  await withRun(scripts, cfg({ contextFraction: 0.5 }), async (c, start) => {
    await start();
    const evs = await c.events();
    // the alert was raised and later cleared when the frame ended
    assert.equal(alertsOf(evs, 'context').length, 1);
    assert.deepEqual(c.watch().alerts, []);
    const clearsF2 = evs.filter((e) => e.type === 'watchdog_clear' && e.rule === 'context' && e.frame === 'F-0002');
    for (const cl of clearsF2) assert.ok(cl.reason === 'ended' || cl.reason === 'below', String(cl.reason));
  });
});

// ---------------------------------------------------------------- hard stop

test('hardStop on budget_tokens: the run is interrupted with the breach in the log, report.md and watch.json', async () => {
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': rootCutShort({ input: 30000 }) };
  await withRun(scripts, cfg({ budgetTokens: 20000, hardStop: true }), async (c, start) => {
    const rec = await start();
    assert.equal(rec.status, 'interrupted');
    const evs = await c.events();
    assert.equal(alertsOf(evs, 'budget_tokens').length, 1);
    const stop = ofType(evs, 'watchdog_stop');
    assert.equal(stop.length, 1);
    assert.equal(stop[0]!.rule, 'budget_tokens');
    assert.equal(stop[0]!.threshold, 20000);
    assert.ok((stop[0]!.value as number) >= 20000);
    assert.ok(evs.findIndex((e) => e.type === 'watchdog') < evs.findIndex((e) => e.type === 'watchdog_stop'));

    assert.ok(existsSync(join(c.runDir, 'report.md')));
    const md = c.report();
    assert.match(md, /## Watchdog/);
    assert.match(md, /Stopped by the watchdog at \S+: budget_tokens/);
    assert.match(md, /interrupted and resumable/);

    const w = c.watch();
    assert.equal(w.status, 'interrupted');
    assert.ok(w.stop);
    assert.equal(w.stop.rule, 'budget_tokens');
    assert.ok(!existsSync(join(c.runDir, 'run.lock')), 'the lock is released after the final watch.json');
  });
});

test('hardStop on budget_usd: the run is interrupted', async () => {
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': rootCutShort({ input: 200000 }) };
  await withRun(scripts, cfg({ budgetUsd: 0.5, hardStop: true }, 1_000_000), async (c, start) => {
    const rec = await start();
    assert.equal(rec.status, 'interrupted');
    const evs = await c.events();
    assert.equal(alertsOf(evs, 'budget_usd').length, 1);
    const stop = ofType(evs, 'watchdog_stop');
    assert.equal(stop.length, 1);
    assert.equal(stop[0]!.rule, 'budget_usd');
    assert.match(c.report(), /Stopped by the watchdog at \S+: budget_usd/);
    assert.equal(c.watch().status, 'interrupted');
  });
});

test('hardStop does not stop a run on a non-budget alert', async () => {
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': rootWith({ contextTokens: 30000 }) };
  await withRun(scripts, cfg({ contextFraction: 0.5, hardStop: true }), async (c, start) => {
    assert.equal((await start()).status, 'done');
    const evs = await c.events();
    assert.equal(alertsOf(evs, 'context').length, 1);
    assert.equal(ofType(evs, 'watchdog_stop').length, 0);
  });
});

test('resume after a hard stop with a raised budget runs to done with no second stop', async () => {
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': rootCutShort({ input: 30000 }) };
  await withRun(scripts, cfg({ budgetTokens: 20000, hardStop: true }), async (c, start) => {
    assert.equal((await start()).status, 'interrupted');
    const final = await c.resume(cfg({ budgetTokens: 100000, hardStop: true }));
    assert.equal(final.status, 'done');
    const evs = await c.events();
    assert.equal(ofType(evs, 'watchdog_stop').length, 1, 'spend stays under the raised limit: no second stop');
    assert.equal(alertsOf(evs, 'budget_tokens').length, 1);
    assert.equal(c.watch().status, 'done');
    assert.equal(c.watch().stop, undefined);
  });
});

test('resume with a raised budget: a budget alert latched before the resume does not prevent the stop at the new limit', async () => {
  // $0.80 per 200k input tokens; the first run stops at the $0.50 limit.
  const cut = (): FakeRunScript => run({ calls: [read()], usage: { input: 200000 } });
  const scripts: Scripts = { 'F-0001': bg(), 'F-0002': [approach('root approach'), cut(), cut(), rootDone()] };
  await withRun(scripts, cfg({ budgetUsd: 0.5, hardStop: true }, 1_000_000), async (c, start) => {
    assert.equal((await start()).status, 'interrupted');
    const raised = cfg({ budgetUsd: 1, hardStop: true }, 1_000_000);
    const final = await c.resume(raised);
    assert.equal(final.status, 'interrupted', 'spend $1.60 crosses the raised $1 limit');
    const evs = await c.events();
    const stops = ofType(evs, 'watchdog_stop');
    assert.equal(stops.length, 2);
    assert.equal(stops[1]!.rule, 'budget_usd');
    assert.equal(stops[1]!.threshold, 1);
    assert.equal(c.watch().thresholds.budgetUsd, 1);
  });
});

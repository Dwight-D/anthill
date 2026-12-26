import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import type { Clock } from '../src/core/clock.ts';
import { priceFor, usdOf } from '../src/core/engine/metrics.ts';
import { fmt } from '../src/core/engine/status.ts';
import {
  BUDGET_RULES,
  CHECK_TYPES,
  churnOf,
  createWatchdog,
  formatWatchValue,
  type WatchAlert,
  type WatchFile,
  type WatchRule,
  type Watchdog,
} from '../src/core/engine/watchdog.ts';
import type { HarnessEvent } from '../src/core/store/event-log.ts';

// ---------------------------------------------------------------- helpers

const T0 = Date.parse('2026-12-20T22:00:00Z');
const iso = (sec: number): string => new Date(T0 + sec * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');

const OFF: HarnessConfig['watchdog'] = {
  contextFraction: null,
  windowSeconds: 60,
  windowTokens: null,
  stallSeconds: null,
  frameRetries: null,
  budgetUsd: null,
  budgetTokens: null,
  hardStop: false,
  tickSeconds: 15,
};

interface Env {
  dir: string;
  wd: Watchdog;
  emitted: Omit<HarnessEvent, 'ts'>[];
  breaches: WatchAlert[];
  /** Calls of the `notify` dep, in order. */
  notices: { kind: 'watchdog' | 'watchdog_stop'; alert: WatchAlert }[];
  /** Sets the clock `check()` and `resumed()` read, in seconds after T0. */
  at(sec: number): void;
  watchFile(): WatchFile;
  config: HarnessConfig;
}

async function withWd(
  w: Partial<HarnessConfig['watchdog']>,
  fn: (e: Env) => Promise<void>,
  opts: { emit?: (e: Omit<HarnessEvent, 'ts'>) => Promise<void>; cap?: number } = {},
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-watchdog-'));
  let current: Watchdog | undefined;
  try {
    const config: HarnessConfig = {
      ...DEFAULT_CONFIG,
      provider: 'fake',
      budget: { ...DEFAULT_CONFIG.budget, cap: opts.cap ?? 1000, delegateCap: 500 },
      watchdog: { ...OFF, ...w },
    };
    let now = T0;
    const clock: Clock = { now: () => new Date(now) };
    const emitted: Omit<HarnessEvent, 'ts'>[] = [];
    const breaches: WatchAlert[] = [];
    const notices: Env['notices'] = [];
    const wd = createWatchdog({
      config,
      runDir: dir,
      runId: 'run-x',
      clock,
      emit: opts.emit ?? (async (e) => void emitted.push(e)),
      onBudgetBreach: (a) => void breaches.push(a),
      notify: (kind, alert) => void notices.push({ kind, alert }),
    });
    current = wd;
    await fn({
      dir,
      wd,
      emitted,
      breaches,
      notices,
      config,
      at: (sec) => void (now = T0 + sec * 1000),
      watchFile: () => JSON.parse(readFileSync(join(dir, 'watch.json'), 'utf8')) as WatchFile,
    });
  } finally {
    current?.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}

const ev = (sec: number, type: string, extra: Record<string, unknown> = {}): HarnessEvent =>
  ({ ts: iso(sec), type, ...extra }) as HarnessEvent;
const frameStart = (sec: number, frame: string, extra: Record<string, unknown> = {}): HarnessEvent =>
  ev(sec, 'frame_start', { frame, kind: 'step', tier: 'large', cap: 1000, ...extra });
const usage = (sec: number, frame: string, u: Partial<Record<'input' | 'cacheRead' | 'cacheWrite' | 'output' | 'contextTokens', number>>): HarnessEvent =>
  ev(sec, 'usage', { frame, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, contextTokens: 0, ...u });

const alerts = (e: Env, rule?: WatchRule): Omit<HarnessEvent, 'ts'>[] =>
  e.emitted.filter((x) => x.type === 'watchdog' && (!rule || x.rule === rule));
const clears = (e: Env, rule?: WatchRule): Omit<HarnessEvent, 'ts'>[] =>
  e.emitted.filter((x) => x.type === 'watchdog_clear' && (!rule || x.rule === rule));

// ---------------------------------------------------------------- exports

test('churnOf is input + cacheWrite + output; cache reads are not part of it', () => {
  assert.equal(churnOf({ input: 10, cacheWrite: 20, output: 5 }), 35);
  assert.equal(churnOf({ input: 0, cacheWrite: 0, output: 0 }), 0);
});

test('BUDGET_RULES and CHECK_TYPES', () => {
  assert.deepEqual([...BUDGET_RULES].sort(), ['budget_tokens', 'budget_usd']);
  for (const t of ['run_start', 'frame_start', 'cycle_start', 'cycle_end', 'usage', 'tool_result', 'push', 'pop', 'judge', 'delegate', 'budget_hard', 'run_end']) {
    assert.ok(CHECK_TYPES.has(t), t);
  }
  assert.ok(!CHECK_TYPES.has('tool_call'));
});

test('formatWatchValue: usd with two decimals, stall in seconds, others grouped like fmt', () => {
  assert.equal(formatWatchValue('budget_usd', 4), '$4.00');
  assert.equal(formatWatchValue('budget_usd', 0.8), '$0.80');
  assert.equal(formatWatchValue('stall', 12), '12s');
  assert.equal(formatWatchValue('context', 84213), fmt(84213));
  assert.equal(formatWatchValue('budget_tokens', 300000), fmt(300000));
  assert.equal(formatWatchValue('retries', 3), '3');
});

// ---------------------------------------------------------------- rules

test('context fires at floor(fraction x cap) and not below', async () => {
  await withWd({ contextFraction: 0.8 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { cap: 1000 }));
    await e.wd.observe(usage(1, 'F-0001', { contextTokens: 799 }));
    assert.equal(alerts(e).length, 0);
    await e.wd.observe(usage(2, 'F-0001', { contextTokens: 800 }));
    const a = alerts(e, 'context');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.frame, 'F-0001');
    assert.equal(a[0]!.scope, 'frame');
    assert.equal(a[0]!.value, 800);
    assert.equal(a[0]!.threshold, 800);
  });
});

test('context threshold floors a fractional product and uses the frame cap from frame_start', async () => {
  await withWd({ contextFraction: 0.5 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { cap: 1001 })); // floor(500.5) = 500
    await e.wd.observe(usage(1, 'F-0001', { contextTokens: 499 }));
    assert.equal(alerts(e).length, 0);
    await e.wd.observe(usage(2, 'F-0001', { contextTokens: 500 }));
    assert.equal(alerts(e, 'context')[0]!.threshold, 500);
  });
});

test('context falls back to budget.delegateCap for a delegate frame without cap, and budget.cap otherwise', async () => {
  await withWd({ contextFraction: 0.5 }, async (e) => {
    // cap 1000, delegateCap 500 in this config
    await e.wd.observe(ev(0, 'frame_start', { frame: 'F-0002', kind: 'delegate', tier: 'small' }));
    await e.wd.observe(ev(0, 'frame_start', { frame: 'F-0003', kind: 'step', tier: 'large' }));
    await e.wd.observe(usage(1, 'F-0002', { contextTokens: 250 }));
    await e.wd.observe(usage(1, 'F-0003', { contextTokens: 250 }));
    const a = alerts(e, 'context');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.frame, 'F-0002');
    assert.equal(a[0]!.threshold, 250);
    await e.wd.observe(usage(2, 'F-0003', { contextTokens: 500 }));
    assert.equal(alerts(e, 'context').length, 2);
  });
});

test('token_rate sums churn over the rolling window and fires at the threshold', async () => {
  await withWd({ windowSeconds: 60, windowTokens: 1000 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001'));
    await e.wd.observe(usage(1, 'F-0001', { input: 300, output: 100 }));
    await e.wd.observe(usage(10, 'F-0001', { cacheWrite: 300, output: 200 }));
    assert.equal(alerts(e, 'token_rate').length, 0, 'churn 900 < 1000');
    await e.wd.observe(usage(20, 'F-0001', { input: 100 }));
    const a = alerts(e, 'token_rate');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.scope, 'run');
    assert.equal(a[0]!.value, 1000);
    assert.equal(a[0]!.threshold, 1000);
  });
});

test('token_rate: cache reads are excluded and old entries leave the window (alert clears)', async () => {
  await withWd({ windowSeconds: 60, windowTokens: 1000 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001'));
    await e.wd.observe(usage(1, 'F-0001', { cacheRead: 5_000_000, input: 10 }));
    assert.equal(alerts(e).length, 0);
    await e.wd.observe(usage(2, 'F-0001', { input: 1000 }));
    assert.equal(alerts(e, 'token_rate').length, 1);
    e.at(200);
    await e.wd.check();
    const c = clears(e, 'token_rate');
    assert.equal(c.length, 1);
    assert.equal(c[0]!.reason, 'below');
  });
});

test('stall fires when the time since the last step result reaches stallSeconds', async () => {
  await withWd({ stallSeconds: 100 }, async (e) => {
    await e.wd.observe(ev(0, 'run_start'));
    await e.wd.observe(frameStart(1, 'F-0001'));
    await e.wd.check(iso(99));
    assert.equal(alerts(e).length, 0);
    await e.wd.check(iso(100));
    const a = alerts(e, 'stall');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.scope, 'run');
    assert.equal(a[0]!.value, 100);
    assert.equal(a[0]!.threshold, 100);
    assert.equal(a[0]!.frame, 'F-0001', 'a run-scoped alert carries the active frame');
  });
});

test('stall resets on push, pop and judge and the alert clears', async () => {
  for (const type of ['push', 'pop', 'judge']) {
    await withWd({ stallSeconds: 100 }, async (e) => {
      await e.wd.observe(ev(0, 'run_start'));
      await e.wd.check(iso(150));
      assert.equal(alerts(e, 'stall').length, 1, type);
      await e.wd.observe(ev(160, type, { frame: 'F-0001', child: 'F-0002' }));
      assert.equal(clears(e, 'stall').length, 1, type);
      await e.wd.check(iso(200));
      assert.equal(alerts(e, 'stall').length, 1, `${type}: no new alert 40s after the step result`);
      assert.equal(e.watchFile().sinceStepResultSeconds, 40);
    });
  }
});

test('stall: a usage or tool_result event is not a step result', async () => {
  await withWd({ stallSeconds: 100 }, async (e) => {
    await e.wd.observe(ev(0, 'run_start'));
    await e.wd.observe(usage(90, 'F-0001', { input: 1 }));
    await e.wd.observe(ev(95, 'tool_result', { frame: 'F-0001', name: 'read', chars: 1, isError: false }));
    await e.wd.check(iso(100));
    assert.equal(alerts(e, 'stall').length, 1);
  });
});

test('retries counts nudge cycles plus budget_hard events of a frame', async () => {
  await withWd({ frameRetries: 2 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001'));
    await e.wd.observe(ev(1, 'cycle_start', { frame: 'F-0001', cycle: 1, pending: 'first' }));
    await e.wd.observe(ev(2, 'cycle_start', { frame: 'F-0001', cycle: 2, pending: 'nudge' }));
    assert.equal(alerts(e).length, 0);
    await e.wd.observe(ev(3, 'budget_hard', { frame: 'F-0001', contextTokens: 900, threshold: 900 }));
    const a = alerts(e, 'retries');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.frame, 'F-0001');
    assert.equal(a[0]!.scope, 'frame');
    assert.equal(a[0]!.value, 2);
    assert.equal(a[0]!.threshold, 2);
  });
});

test('retries is counted per frame', async () => {
  await withWd({ frameRetries: 2 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001'));
    await e.wd.observe(frameStart(0, 'F-0002'));
    await e.wd.observe(ev(1, 'cycle_start', { frame: 'F-0001', pending: 'nudge' }));
    await e.wd.observe(ev(2, 'cycle_start', { frame: 'F-0002', pending: 'nudge' }));
    assert.equal(alerts(e).length, 0);
    await e.wd.observe(ev(3, 'cycle_start', { frame: 'F-0002', pending: 'nudge' }));
    const a = alerts(e, 'retries');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.frame, 'F-0002');
  });
});

test('budget_usd matches usdOf over priceFor(tier of the frame) and fires at the threshold', async () => {
  const price = priceFor(DEFAULT_CONFIG.prices, DEFAULT_CONFIG.tiers.claude.large)!;
  const tokens = { input: 100000, output: 50000, cacheRead: 200000, cacheWrite: 10000 };
  const expected = Math.round(usdOf(tokens, price) * 1e6) / 1e6;
  assert.ok(expected > 0);
  await withWd({ budgetUsd: expected }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { tier: 'large' }));
    await e.wd.observe(usage(1, 'F-0001', { input: 100000, output: 40000, cacheRead: 200000, cacheWrite: 10000 }));
    assert.equal(alerts(e).length, 0);
    await e.wd.observe(usage(2, 'F-0001', { output: 10000 }));
    const a = alerts(e, 'budget_usd');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.scope, 'run');
    assert.ok(Math.abs((a[0]!.value as number) - expected) < 1e-6);
    assert.equal(a[0]!.threshold, expected);
    assert.ok(Math.abs(e.watchFile().usd - expected) < 1e-6);
  });
});

test('budget_usd prices each usage by its own frame tier', async () => {
  const small = priceFor(DEFAULT_CONFIG.prices, DEFAULT_CONFIG.tiers.claude.small)!;
  const large = priceFor(DEFAULT_CONFIG.prices, DEFAULT_CONFIG.tiers.claude.large)!;
  const t = { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 };
  const expected = usdOf(t, small) + usdOf(t, large);
  await withWd({}, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { tier: 'small' }));
    await e.wd.observe(frameStart(0, 'F-0002', { tier: 'large' }));
    await e.wd.observe(usage(1, 'F-0001', { input: 1_000_000 }));
    await e.wd.observe(usage(2, 'F-0002', { input: 1_000_000 }));
    await e.wd.check(iso(3));
    assert.ok(Math.abs(e.watchFile().usd - expected) < 1e-6);
  });
});

test('budget_tokens counts churn only: cache reads never count', async () => {
  await withWd({ budgetTokens: 1000 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001'));
    await e.wd.observe(usage(1, 'F-0001', { cacheRead: 9_000_000, input: 400, cacheWrite: 100 }));
    assert.equal(alerts(e).length, 0);
    await e.wd.observe(usage(2, 'F-0001', { output: 499 }));
    assert.equal(alerts(e).length, 0, '999 < 1000');
    await e.wd.observe(usage(3, 'F-0001', { output: 1 }));
    const a = alerts(e, 'budget_tokens');
    assert.equal(a.length, 1);
    assert.equal(a[0]!.value, 1000);
    assert.equal(a[0]!.threshold, 1000);
    assert.equal(e.watchFile().tokens.cacheRead, 9_000_000);
    assert.equal(e.watchFile().tokens.churn, 1000);
  });
});

test('a null threshold disables its rule', async () => {
  await withWd({}, async (e) => {
    await e.wd.observe(ev(0, 'run_start'));
    await e.wd.observe(frameStart(0, 'F-0001'));
    for (let i = 1; i <= 5; i++) await e.wd.observe(ev(i, 'cycle_start', { frame: 'F-0001', pending: 'nudge' }));
    await e.wd.observe(usage(10, 'F-0001', { input: 9_000_000, output: 9_000_000, contextTokens: 999_999 }));
    await e.wd.check(iso(100_000));
    assert.equal(e.emitted.length, 0);
    assert.deepEqual(e.watchFile().alerts, []);
  });
});

// ---------------------------------------------------------------- latch

test('the latch fires once while the value stays high, clears below and fires again', async () => {
  await withWd({ contextFraction: 0.5 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { cap: 1000 }));
    await e.wd.observe(usage(1, 'F-0001', { contextTokens: 600 }));
    await e.wd.observe(usage(2, 'F-0001', { contextTokens: 700 }));
    await e.wd.observe(usage(3, 'F-0001', { contextTokens: 650 }));
    await e.wd.check(iso(4));
    assert.equal(alerts(e, 'context').length, 1);
    assert.equal(clears(e).length, 0);

    await e.wd.observe(usage(5, 'F-0001', { contextTokens: 100 }));
    const c = clears(e, 'context');
    assert.equal(c.length, 1);
    assert.equal(c[0]!.reason, 'below');
    assert.equal(c[0]!.frame, 'F-0001');
    assert.equal(c[0]!.scope, 'frame');
    assert.equal(c[0]!.threshold, 500);
    assert.equal(c[0]!.value, 100);
    assert.deepEqual(e.watchFile().alerts, []);

    await e.wd.observe(usage(6, 'F-0001', { contextTokens: 900 }));
    assert.equal(alerts(e, 'context').length, 2);
  });
});

test('frame keys and run keys latch separately', async () => {
  await withWd({ contextFraction: 0.5, budgetTokens: 100 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { cap: 1000 }));
    await e.wd.observe(frameStart(0, 'F-0002', { cap: 1000 }));
    await e.wd.observe(usage(1, 'F-0001', { input: 600, contextTokens: 600 }));
    assert.equal(alerts(e, 'context').length, 1);
    assert.equal(alerts(e, 'budget_tokens').length, 1);
    await e.wd.observe(usage(2, 'F-0002', { input: 600, contextTokens: 600 }));
    const ctx = alerts(e, 'context');
    assert.deepEqual(ctx.map((a) => a.frame).sort(), ['F-0001', 'F-0002']);
    assert.equal(alerts(e, 'budget_tokens').length, 1, 'the run key is already latched');
    const snap = e.wd.snapshot();
    assert.deepEqual(
      snap.alerts.map((a) => `${a.rule}:${a.frame ?? ''}`).sort(),
      ['budget_tokens:F-0001', 'context:F-0001', 'context:F-0002'],
      'the run alert carries the frame active when it fired',
    );
  });
});

test('pop clears that frame\'s alerts with reason ended and leaves other frames alone', async () => {
  await withWd({ contextFraction: 0.5, frameRetries: 1 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { cap: 1000 }));
    await e.wd.observe(frameStart(0, 'F-0002', { cap: 1000 }));
    await e.wd.observe(usage(1, 'F-0001', { contextTokens: 600 }));
    await e.wd.observe(usage(1, 'F-0002', { contextTokens: 600 }));
    await e.wd.observe(ev(2, 'cycle_start', { frame: 'F-0002', pending: 'nudge' }));
    assert.equal(alerts(e).length, 3);
    await e.wd.observe(ev(3, 'pop', { frame: 'F-0002', outcome: 'done', maxContextTokens: 600 }));
    const c = clears(e);
    assert.deepEqual(c.map((x) => `${x.rule}:${x.frame}:${x.reason}`).sort(), ['context:F-0002:ended', 'retries:F-0002:ended']);
    assert.deepEqual(e.wd.snapshot().alerts.map((a) => a.frame), ['F-0001']);
    // the ended frame no longer re-fires on later events
    await e.wd.check(iso(4));
    assert.equal(alerts(e).length, 3);
  });
});

test('a delegate event clears the delegate frame\'s alerts with reason ended', async () => {
  await withWd({ contextFraction: 0.5 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0002'));
    await e.wd.observe(ev(0, 'frame_start', { frame: 'F-0003', kind: 'delegate', tier: 'small', cap: 500, parent: 'F-0002' }));
    await e.wd.observe(usage(1, 'F-0003', { contextTokens: 300 }));
    assert.equal(alerts(e, 'context').length, 1);
    await e.wd.observe(ev(2, 'delegate', { frame: 'F-0002', child: 'F-0003', tier: 'small', outcome: 'done' }));
    const c = clears(e, 'context');
    assert.equal(c.length, 1);
    assert.equal(c[0]!.frame, 'F-0003');
    assert.equal(c[0]!.reason, 'ended');
  });
});

// ---------------------------------------------------------------- hard stop hook

test('onBudgetBreach is called once per newly raised budget rule with hardStop, and for no other rule', async () => {
  await withWd({ hardStop: true, contextFraction: 0.5, budgetTokens: 1000, budgetUsd: 1000 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { cap: 1000 }));
    await e.wd.observe(usage(1, 'F-0001', { contextTokens: 600 }));
    assert.equal(alerts(e, 'context').length, 1);
    assert.equal(e.breaches.length, 0, 'a context alert is not a budget breach');
    await e.wd.observe(usage(2, 'F-0001', { input: 2000 }));
    assert.equal(e.breaches.length, 1);
    assert.equal(e.breaches[0]!.rule, 'budget_tokens');
    await e.wd.observe(usage(3, 'F-0001', { input: 2000 }));
    assert.equal(e.breaches.length, 1, 'latched: no second call');
  });
});

test('onBudgetBreach is not called without hardStop', async () => {
  await withWd({ hardStop: false, budgetTokens: 100 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001'));
    await e.wd.observe(usage(1, 'F-0001', { input: 500 }));
    assert.equal(alerts(e, 'budget_tokens').length, 1);
    assert.equal(e.breaches.length, 0);
  });
});

test('budget_usd with hardStop also calls onBudgetBreach', async () => {
  await withWd({ hardStop: true, budgetUsd: 0.5 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { tier: 'large' }));
    await e.wd.observe(usage(1, 'F-0001', { input: 1_000_000 }));
    assert.equal(e.breaches.length, 1);
    assert.equal(e.breaches[0]!.rule, 'budget_usd');
  });
});

// ---------------------------------------------------------------- notify dep (ANT-85)

test('notify is called once per raised alert with kind watchdog', async () => {
  await withWd({ contextFraction: 0.5 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { cap: 1000 }));
    await e.wd.observe(usage(1, 'F-0001', { contextTokens: 600 }));
    assert.equal(e.notices.length, 1);
    assert.equal(e.notices[0]!.kind, 'watchdog');
    assert.equal(e.notices[0]!.alert.rule, 'context');
    assert.equal(e.notices[0]!.alert.frame, 'F-0001');
    await e.wd.observe(usage(2, 'F-0001', { contextTokens: 700 }));
    assert.equal(e.notices.length, 1, 'a latched alert is not notified again');
  });
});

test('notify: hardStop on a budget rule sends watchdog then watchdog_stop, once', async () => {
  await withWd({ hardStop: true, budgetTokens: 1000, budgetUsd: 0.001 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { cap: 1000, tier: 'large' }));
    await e.wd.observe(usage(1, 'F-0001', { input: 2000 }));
    const kinds = e.notices.map((n) => n.kind);
    assert.equal(kinds.filter((k) => k === 'watchdog_stop').length, 1, 'one stop notice for two breaching rules');
    assert.equal(kinds.filter((k) => k === 'watchdog').length, 2, 'one watchdog notice per rule');
    assert.equal(kinds.indexOf('watchdog') < kinds.indexOf('watchdog_stop'), true);
  });
});

test('notify: no watchdog_stop without hardStop or for a non-budget rule', async () => {
  await withWd({ hardStop: false, budgetTokens: 100 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001'));
    await e.wd.observe(usage(1, 'F-0001', { input: 500 }));
    assert.deepEqual(e.notices.map((n) => n.kind), ['watchdog']);
  });
  await withWd({ hardStop: true, contextFraction: 0.5 }, async (e) => {
    await e.wd.observe(frameStart(0, 'F-0001', { cap: 1000 }));
    await e.wd.observe(usage(1, 'F-0001', { contextTokens: 600 }));
    assert.deepEqual(e.notices.map((n) => n.kind), ['watchdog']);
  });
});

test('notify: a throwing notify never reaches the caller', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-watchdog-'));
  try {
    const emitted: Omit<HarnessEvent, 'ts'>[] = [];
    const wd = createWatchdog({
      config: { ...DEFAULT_CONFIG, provider: 'fake', watchdog: { ...OFF, budgetTokens: 100 } },
      runDir: dir,
      runId: 'run-x',
      clock: { now: () => new Date(T0) },
      emit: async (e) => void emitted.push(e),
      onBudgetBreach: () => undefined,
      notify: () => {
        throw new Error('boom');
      },
    });
    await wd.observe(frameStart(0, 'F-0001'));
    await wd.observe(usage(1, 'F-0001', { input: 500 }));
    assert.equal(emitted.filter((x) => x.type === 'watchdog').length, 1);
    wd.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('notify: replay of existing events does not notify', async () => {
  await withWd({ budgetTokens: 100 }, async (e) => {
    e.wd.replay([frameStart(0, 'F-0001'), usage(1, 'F-0001', { input: 500 })]);
    assert.equal(e.notices.length, 0);
  });
});

// ---------------------------------------------------------------- replay and resume

test('replay restores totals and latches without emitting or writing watch.json', async () => {
  await withWd({ budgetTokens: 1000, contextFraction: 0.5 }, async (e) => {
    const history: HarnessEvent[] = [
      ev(0, 'run_start'),
      frameStart(0, 'F-0001', { cap: 1000 }),
      usage(1, 'F-0001', { input: 900, cacheRead: 77, contextTokens: 400 }),
      usage(2, 'F-0001', { input: 300, output: 10, contextTokens: 600 }),
      ev(2, 'watchdog', { frame: 'F-0001', rule: 'context', scope: 'frame', value: 600, threshold: 500 }),
      ev(2, 'watchdog', { frame: 'F-0001', rule: 'budget_tokens', scope: 'run', value: 1210, threshold: 1000 }),
    ];
    e.wd.replay(history);
    assert.equal(e.emitted.length, 0);
    assert.throws(() => e.watchFile(), 'replay writes no file');
    const s = e.wd.snapshot();
    assert.deepEqual(s.tokens, { input: 1200, cacheRead: 77, cacheWrite: 0, output: 10, churn: 1210 });
    assert.deepEqual(s.alerts.map((a) => a.rule).sort(), ['budget_tokens', 'context']);
    assert.equal(s.liveContext.tokens, 600);
    // still above: no repeat alerts
    await e.wd.observe(usage(3, 'F-0001', { input: 50, contextTokens: 650 }));
    assert.equal(alerts(e).length, 0);
    assert.equal(e.breaches.length, 0);
  });
});

test('replay: a watchdog_clear unlatches so the rule can fire again', async () => {
  await withWd({ contextFraction: 0.5 }, async (e) => {
    e.wd.replay([
      frameStart(0, 'F-0001', { cap: 1000 }),
      usage(1, 'F-0001', { contextTokens: 600 }),
      ev(1, 'watchdog', { frame: 'F-0001', rule: 'context', scope: 'frame', value: 600, threshold: 500 }),
      usage(2, 'F-0001', { contextTokens: 100 }),
      ev(2, 'watchdog_clear', { frame: 'F-0001', rule: 'context', scope: 'frame', value: 100, threshold: 500, reason: 'below' }),
    ]);
    assert.deepEqual(e.wd.snapshot().alerts, []);
    await e.wd.observe(usage(3, 'F-0001', { contextTokens: 700 }));
    assert.equal(alerts(e, 'context').length, 1);
  });
});

test('replay restores a stop; resumed clears it and restarts the stall clock', async () => {
  await withWd({ stallSeconds: 100 }, async (e) => {
    e.wd.replay([
      ev(0, 'run_start'),
      ev(10, 'watchdog_stop', { frame: 'F-0001', rule: 'budget_tokens', value: 1210, threshold: 1000 }),
    ]);
    const stop = e.wd.snapshot().stop;
    assert.ok(stop);
    assert.equal(stop.rule, 'budget_tokens');
    assert.equal(stop.value, 1210);
    assert.equal(stop.threshold, 1000);

    e.at(5000);
    e.wd.resumed();
    assert.equal(e.wd.snapshot().stop, undefined);
    await e.wd.check(iso(5050));
    assert.equal(alerts(e, 'stall').length, 0, '50s after the resume');
    assert.equal(e.watchFile().lastStepResult?.type, 'resume');
    assert.equal(e.watchFile().sinceStepResultSeconds, 50);
    await e.wd.check(iso(5100));
    assert.equal(alerts(e, 'stall').length, 1);
  });
});

test('resume with hardStop: a latched budget_usd alert does not survive, so the budget stops the run again past the limit', async () => {
  await withWd({ hardStop: true, budgetUsd: 1 }, async (e) => {
    // $0.40 spent; the old limit 0.1 had been crossed and latched before the resume.
    e.wd.replay([
      ev(0, 'run_start'),
      frameStart(0, 'F-0001', { tier: 'large' }),
      usage(1, 'F-0001', { input: 100000 }),
      ev(1, 'watchdog', { frame: 'F-0001', rule: 'budget_usd', scope: 'run', value: 0.4, threshold: 0.1 }),
      ev(1, 'watchdog_stop', { frame: 'F-0001', rule: 'budget_usd', value: 0.4, threshold: 0.1 }),
    ]);
    e.at(100);
    e.wd.resumed();
    await e.wd.observe(usage(101, 'F-0001', { input: 100000 }));
    assert.equal(alerts(e, 'budget_usd').length, 0, 'still under the raised limit');
    await e.wd.observe(usage(102, 'F-0001', { input: 400000 }));
    assert.equal(alerts(e, 'budget_usd').length, 1);
    assert.equal(alerts(e, 'budget_usd')[0]!.threshold, 1);
    assert.equal(e.breaches.length, 1);
    assert.equal(e.breaches[0]!.rule, 'budget_usd');
  });
});

test('resume with a raised budget and no hardStop: the alert for the old limit is dropped and the new limit alerts', async () => {
  await withWd({ hardStop: false, budgetUsd: 1 }, async (e) => {
    e.wd.replay([
      frameStart(0, 'F-0001', { tier: 'large' }),
      usage(1, 'F-0001', { input: 100000 }),
      ev(1, 'watchdog', { frame: 'F-0001', rule: 'budget_usd', scope: 'run', value: 0.4, threshold: 0.1 }),
    ]);
    e.wd.resumed();
    await e.wd.observe(usage(2, 'F-0001', { input: 500000 }));
    assert.equal(alerts(e, 'budget_usd').length, 1);
    assert.equal(alerts(e, 'budget_usd')[0]!.threshold, 1);
  });
});

test('observe records a watchdog_stop event as the stop', async () => {
  await withWd({}, async (e) => {
    await e.wd.observe(ev(1, 'watchdog_stop', { frame: 'F-0002', rule: 'budget_usd', value: 0.8, threshold: 0.5 }));
    const s = e.wd.snapshot().stop;
    assert.ok(s);
    assert.equal(s.rule, 'budget_usd');
    assert.equal(s.frame, 'F-0002');
  });
});

// ---------------------------------------------------------------- watch.json

test('watch.json holds run id, status, live context, tokens, usd, time since the last step result and alerts', async () => {
  await withWd({ contextFraction: 0.5, windowSeconds: 60 }, async (e) => {
    await e.wd.observe(ev(0, 'run_start'));
    await e.wd.observe(frameStart(1, 'F-0001', { cap: 1000, tier: 'large' }));
    await e.wd.observe(usage(5, 'F-0001', { input: 300, cacheRead: 100, cacheWrite: 50, output: 20, contextTokens: 600 }));
    await e.wd.check(iso(35));
    const w = e.watchFile();
    assert.equal(w.schema, 1);
    assert.equal(w.runId, 'run-x');
    assert.equal(w.status, 'running');
    assert.equal(w.updatedAt, iso(35));
    assert.equal(w.activeFrame, 'F-0001');
    assert.deepEqual(w.liveContext, { frame: 'F-0001', tokens: 600, cap: 1000, fraction: 0.6 });
    assert.deepEqual(w.tokens, { input: 300, cacheRead: 100, cacheWrite: 50, output: 20, churn: 370 });
    const price = priceFor(DEFAULT_CONFIG.prices, DEFAULT_CONFIG.tiers.claude.large)!;
    const usd = usdOf({ input: 300, output: 20, cacheRead: 100, cacheWrite: 50 }, price);
    assert.ok(Math.abs(w.usd - usd) < 1e-6);
    assert.deepEqual(w.window, { seconds: 60, tokens: 370 });
    assert.deepEqual(w.lastStepResult, { type: 'start', at: iso(0) });
    assert.equal(w.sinceStepResultSeconds, 35);
    assert.equal(w.alerts.length, 1);
    assert.equal(w.alerts[0]!.rule, 'context');
    assert.equal(w.alerts[0]!.frame, 'F-0001');
    assert.equal(w.alerts[0]!.value, 600);
    assert.equal(w.alerts[0]!.threshold, 500);
    assert.deepEqual(w.thresholds, e.config.watchdog);
    assert.equal(w.stop, undefined);
  });
});

test('watch.json is rewritten on every check and finish(status) records the final status', async () => {
  await withWd({}, async (e) => {
    await e.wd.observe(ev(0, 'run_start'));
    assert.equal(e.watchFile().sinceStepResultSeconds, 0);
    await e.wd.check(iso(30));
    assert.equal(e.watchFile().sinceStepResultSeconds, 30);
    await e.wd.check(iso(45));
    assert.equal(e.watchFile().sinceStepResultSeconds, 45);
    await e.wd.finish('interrupted');
    assert.equal(e.watchFile().status, 'interrupted');
  });
});

test('watch.json carries the stop', async () => {
  await withWd({}, async (e) => {
    await e.wd.observe(ev(1, 'watchdog_stop', { frame: 'F-0001', rule: 'budget_tokens', value: 12, threshold: 10 }));
    await e.wd.check(iso(2));
    const s = e.watchFile().stop;
    assert.ok(s);
    assert.equal(s.rule, 'budget_tokens');
    assert.equal(s.frame, 'F-0001');
    assert.equal(s.value, 12);
    assert.equal(s.threshold, 10);
    assert.equal(typeof s.at, 'string');
  });
});

test('a lenient read: missing numeric fields count as zero', async () => {
  await withWd({}, async (e) => {
    await e.wd.observe(ev(0, 'frame_start', { frame: 'F-0001' }));
    await e.wd.observe(ev(1, 'usage', { frame: 'F-0001', input: 'x' }));
    await e.wd.check(iso(2));
    assert.deepEqual(e.watchFile().tokens, { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, churn: 0 });
  });
});

// ---------------------------------------------------------------- failures

test('a throwing emit does not throw from observe or check', async () => {
  await withWd(
    { contextFraction: 0.5, budgetTokens: 10 },
    async (e) => {
      await e.wd.observe(frameStart(0, 'F-0001', { cap: 1000 }));
      await e.wd.observe(usage(1, 'F-0001', { input: 500, contextTokens: 600 }));
      await e.wd.check(iso(2));
      await e.wd.finish('done');
    },
    {
      emit: async () => {
        throw new Error('disk full');
      },
    },
  );
});

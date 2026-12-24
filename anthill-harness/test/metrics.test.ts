import { TEST_WORKDIR } from './test-workdir.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, OPENAI_DEFAULT_PRICES, OPENAI_DEFAULT_TIERS, withDefaults, type HarnessConfig } from '../src/config.ts';
import type { Clock } from '../src/core/clock.ts';
import type { Tier } from '../src/core/provider.ts';
import { buildMetrics, formatMetrics, priceFor, summaryLine, usdOf, type MetricsReport } from '../src/core/engine/metrics.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import { createFrameStore, type FrameRecord } from '../src/core/store/frame-store.ts';
import { createRunStore } from '../src/core/store/run-store.ts';

const day = '2026-12-21T';
const at = (hms: string): string => `${day}${hms}Z`;

/** A clock the test moves explicitly. */
function movableClock(): Clock & { set(iso: string): void } {
  let t = new Date(at('10:00:00')).getTime();
  return {
    now: () => new Date(t),
    set(iso) {
      t = new Date(iso).getTime();
    },
  };
}

const frameBase: Omit<FrameRecord, 'id' | 'createdAt'> = {
  kind: 'root',
  depth: 0,
  tier: 'large',
  status: 'done',
  cycles: 0,
  nudges: 0,
  consecutiveOverflows: 0,
  maxContextTokens: 0,
  requests: 0,
};

const use = (frame: string, input: number, cacheRead: number, cacheWrite: number, output: number) => ({
  type: 'usage',
  frame,
  requestId: `req_${frame}_${input}_${output}`,
  input,
  cacheRead,
  cacheWrite,
  output,
  contextTokens: input + cacheRead + cacheWrite + output,
});
const toolCall = (frame: string, name: string) => ({ type: 'tool_call', frame, name, inputChars: 1 });

/**
 * F-0001 background (large), F-0002 root (large), F-0003 step of F-0002 (medium, T-0001),
 * F-0004 delegate of F-0003 (small), F-0005 step of F-0002 (medium) still running.
 */
async function buildRun(
  runDir: string,
  o: { config?: unknown; tiers?: Partial<Record<Tier, string>> } = {},
): Promise<void> {
  const clock = movableClock();
  const config =
    o.config ??
    ({
      ...DEFAULT_CONFIG,
      tiers: { claude: { ...DEFAULT_CONFIG.tiers.claude, ...o.tiers } },
    } satisfies HarnessConfig);
  clock.set(at('10:00:00'));
  await createRunStore(runDir, clock).create({
    schema: 1,
    id: '20261221-100000-goal',
    status: 'running',
    phase: 'background',
    workdir: TEST_WORKDIR,
    provider: 'fake',
    input: { kind: 'text', source: 'goal' },
    stack: [],
    config: config as HarnessConfig,
  });
  const frames = createFrameStore(runDir, clock);
  const events = createEventLog(runDir, clock);
  const mk = async (ts: string, over: Partial<FrameRecord>): Promise<void> => {
    clock.set(ts);
    await frames.create({ ...frameBase, ...over }, 'head');
  };
  await mk(at('10:00:00'), { kind: 'background', depth: 0, tier: 'large' });
  await mk(at('10:00:30'), { kind: 'root', depth: 0, tier: 'large' });
  await mk(at('10:01:00'), { kind: 'step', depth: 1, tier: 'medium', parent: 'F-0002', task: 'T-0001' });
  await mk(at('10:02:00'), { kind: 'delegate', depth: 2, tier: 'small', parent: 'F-0003' });
  await mk(at('10:06:00'), { kind: 'step', depth: 1, tier: 'medium', parent: 'F-0002', status: 'running' });
  await frames.update('F-0001', { endedAt: at('10:00:30'), outcome: 'done', status: 'done' });
  await frames.update('F-0002', { endedAt: at('10:10:30'), outcome: 'done', status: 'done' });
  await frames.update('F-0003', { endedAt: at('10:05:00'), outcome: 'done', status: 'done' });
  await frames.update('F-0004', { endedAt: at('10:03:00'), outcome: 'done', status: 'done' });

  const log = async (ts: string, e: Record<string, unknown> & { type: string }): Promise<void> => {
    clock.set(ts);
    await events.append(e);
  };
  await log(at('10:00:10'), use('F-0001', 50, 0, 0, 5));
  // F-0002: head usage, cycle 1 (two requests worth of tools), cycle 2
  await log(at('10:00:35'), use('F-0002', 100, 1000, 0, 10));
  await log(at('10:00:40'), { type: 'cycle_start', frame: 'F-0002', cycle: 1 });
  await log(at('10:00:45'), use('F-0002', 10, 2000, 100, 50));
  await log(at('10:00:46'), toolCall('F-0002', 'shell'));
  await log(at('10:00:47'), toolCall('F-0002', 'shell'));
  await log(at('10:00:48'), toolCall('F-0002', 'push_step'));
  await log(at('10:01:40'), { type: 'cycle_end', frame: 'F-0002', reason: 'push', intent: 'push_step' });
  await log(at('10:01:41'), { type: 'cycle_start', frame: 'F-0002', cycle: 2 });
  await log(at('10:09:00'), use('F-0002', 20, 3000, 0, 200));
  await log(at('10:10:00'), { type: 'cycle_end', frame: 'F-0002', reason: 'complete', intent: 'complete_step' });
  // F-0003 with a delegate
  await log(at('10:01:05'), { type: 'cycle_start', frame: 'F-0003', cycle: 1 });
  await log(at('10:01:10'), use('F-0003', 5, 500, 50, 100));
  await log(at('10:01:11'), toolCall('F-0003', 'read'));
  await log(at('10:01:12'), toolCall('F-0003', 'shell'));
  await log(at('10:03:00'), { type: 'delegate', frame: 'F-0003', child: 'F-0004', tier: 'small', outcome: 'done' });
  await log(at('10:04:00'), { type: 'cycle_end', frame: 'F-0003', reason: 'complete', intent: 'complete_step' });
  await log(at('10:02:30'), use('F-0004', 1, 0, 0, 20));
  // F-0005 still running; its last event is the latest in its subtree
  await log(at('10:07:00'), use('F-0005', 7, 700, 0, 70));
  await log(at('10:10:30'), { type: 'run_end', status: 'done', maxContextTokens: 3220, capViolations: 0 });
  clock.set(at('10:10:30'));
  await createRunStore(runDir, clock).update({ status: 'done', phase: 'finished' });
}

async function withMetrics(
  fn: (r: MetricsReport, dir: string) => Promise<void> | void,
  o: Parameters<typeof buildRun>[1] = {},
  extra?: (dir: string) => Promise<void>,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-metrics-'));
  try {
    await buildRun(dir, o);
    if (extra) await extra(dir);
    await fn(await buildMetrics(dir), dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const near = (a: number, b: number, msg?: string): void => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} vs ${b}`);
const find = (r: MetricsReport, id: string) => {
  const walk = (fs: MetricsReport['frames']): MetricsReport['frames'][number] | undefined => {
    for (const f of fs) {
      if (f.id === id) return f;
      const c = walk(f.children);
      if (c) return c;
    }
    return undefined;
  };
  const f = walk(r.frames);
  assert.ok(f, `frame ${id}`);
  return f;
};

// ------------------------------------------------------------------ price table helpers

test('priceFor: exact key, longest contained key, case-insensitive, else undefined', () => {
  const table = {
    opus: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
    'opus-4': { input: 9, output: 9, cacheRead: 9, cacheWrite: 9 },
    haiku: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 },
  };
  assert.equal(priceFor(table, 'opus'), table.opus);
  assert.equal(priceFor(table, 'claude-haiku-4-5'), table.haiku);
  assert.equal(priceFor(table, 'Claude-OPUS-X'), table.opus);
  assert.equal(priceFor(table, 'claude-opus-4-1'), table['opus-4']);
  assert.equal(priceFor(table, 'mystery'), undefined);
});

test('usdOf prices tokens per million by kind; no price is zero', () => {
  const p = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 };
  near(usdOf({ input: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0 }, p), 4);
  near(usdOf({ input: 0, cacheRead: 1_000_000, cacheWrite: 0, output: 0 }, p), 0.2);
  near(usdOf({ input: 0, cacheRead: 0, cacheWrite: 1_000_000, output: 0 }, p), 5);
  near(usdOf({ input: 0, cacheRead: 0, cacheWrite: 0, output: 1_000_000 }, p), 20);
  assert.equal(usdOf({ input: 5, cacheRead: 5, cacheWrite: 5, output: 5 }, undefined), 0);
});

// ------------------------------------------------------------------ rollup

test('frame tree: top-level frames by id, children nested by parent', async () => {
  await withMetrics((r) => {
    assert.deepEqual(r.frames.map((f) => f.id), ['F-0001', 'F-0002']);
    const root = find(r, 'F-0002');
    assert.deepEqual(root.children.map((f) => f.id), ['F-0003', 'F-0005']);
    assert.deepEqual(find(r, 'F-0003').children.map((f) => f.id), ['F-0004']);
    assert.equal(find(r, 'F-0003').task, 'T-0001');
    assert.equal(find(r, 'F-0003').parent, 'F-0002');
    assert.equal(find(r, 'F-0004').kind, 'delegate');
    assert.equal(find(r, 'F-0004').tier, 'small');
  });
});

test('own totals count only the frame own events', async () => {
  await withMetrics((r) => {
    const root = find(r, 'F-0002');
    assert.equal(root.own.requests, 3);
    assert.deepEqual(root.own.tokens, { input: 130, cacheRead: 6000, cacheWrite: 100, output: 260 });
    assert.equal(root.own.peakContext, 3220);
    assert.deepEqual(root.own.toolCalls, { shell: 2, push_step: 1 });
    assert.equal(root.own.frames, 1);
    near(root.own.usd, 0.00742, 'opus own usd');
    const step = find(r, 'F-0003');
    assert.equal(step.own.requests, 1);
    assert.deepEqual(step.own.toolCalls, { read: 1, shell: 1 });
    assert.equal(step.own.delegates.small, 1);
    assert.equal(step.own.delegates.medium, 0);
    near(step.own.usd, 0.001185, 'sonnet own usd');
    near(find(r, 'F-0004').own.usd, 0.000101, 'haiku own usd');
  });
});

test('total rolls up descendants: sums, max peak, merged maps, frame count', async () => {
  await withMetrics((r) => {
    const step = find(r, 'F-0003');
    assert.equal(step.total.requests, 2);
    assert.deepEqual(step.total.tokens, { input: 6, cacheRead: 500, cacheWrite: 50, output: 120 });
    assert.equal(step.total.peakContext, 655);
    assert.equal(step.total.frames, 2);
    near(step.total.usd, 0.001286);
    assert.equal(step.total.delegates.small, 1);

    const root = find(r, 'F-0002');
    assert.equal(root.total.requests, 6);
    assert.deepEqual(root.total.tokens, { input: 143, cacheRead: 7200, cacheWrite: 150, output: 450 });
    assert.equal(root.total.peakContext, 3220);
    assert.equal(root.total.frames, 4);
    assert.deepEqual(root.total.toolCalls, { shell: 3, push_step: 1, read: 1 });
    assert.equal(root.total.delegates.small, 1);
    near(root.total.usd, 0.00949);
  });
});

test('byTier sums own totals by frame tier; total is the sum over tiers', async () => {
  await withMetrics((r) => {
    assert.equal(r.byTier.small.requests, 1);
    assert.equal(r.byTier.medium.requests, 2);
    assert.equal(r.byTier.large.requests, 4);
    assert.deepEqual(r.byTier.large.tokens, { input: 180, cacheRead: 6000, cacheWrite: 100, output: 265 });
    assert.deepEqual(r.byTier.medium.tokens, { input: 12, cacheRead: 1200, cacheWrite: 50, output: 170 });
    near(r.byTier.small.usd, 0.000101);
    near(r.byTier.medium.usd, 0.001969);
    near(r.byTier.large.usd, 0.00772);
    assert.equal(r.total.requests, 7);
    assert.deepEqual(r.total.tokens, { input: 193, cacheRead: 7200, cacheWrite: 150, output: 455 });
    assert.equal(r.total.peakContext, 3220);
    near(r.total.usd, 0.00979);
    assert.equal(r.total.frames, 5);
    near(r.total.usd, r.byTier.small.usd + r.byTier.medium.usd + r.byTier.large.usd);
  });
});

// ------------------------------------------------------------------ segments and wall time

test('segments: head before the first cycle, then one per cycle in log order', async () => {
  await withMetrics((r) => {
    const s = find(r, 'F-0002').segments;
    assert.deepEqual(s.map((x) => x.label), ['head', 'cycle 1', 'cycle 2']);
    assert.equal(s[0]!.own.requests, 1);
    assert.equal(s[0]!.own.tokens.output, 10);
    assert.equal(s[1]!.own.requests, 1);
    assert.equal(s[1]!.own.tokens.output, 50);
    assert.deepEqual(s[1]!.own.toolCalls, { shell: 2, push_step: 1 });
    assert.equal(s[1]!.reason, 'push');
    assert.equal(s[1]!.wallSeconds, 60);
    assert.equal(s[2]!.own.tokens.output, 200);
    assert.equal(s[2]!.reason, 'complete');
  });
});

test('wall time: endedAt - createdAt; a frame without endedAt runs to its latest subtree event', async () => {
  await withMetrics((r) => {
    assert.equal(find(r, 'F-0001').wallSeconds, 30);
    assert.equal(find(r, 'F-0002').wallSeconds, 600);
    assert.equal(find(r, 'F-0003').wallSeconds, 240);
    assert.equal(find(r, 'F-0004').wallSeconds, 60);
    assert.equal(find(r, 'F-0002').running, false);
    const running = find(r, 'F-0005');
    assert.equal(running.running, true);
    assert.equal(running.wallSeconds, 60);
    assert.equal(r.run.wallSeconds, 630);
    assert.equal(r.run.id, '20261221-100000-goal');
    assert.equal(r.run.status, 'done');
  });
});

// ------------------------------------------------------------------ prices

test('USD uses the default prices per tier model; prices lists model and price per tier', async () => {
  await withMetrics((r) => {
    assert.deepEqual(r.prices.small, { model: 'haiku', price: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 } });
    assert.deepEqual(r.prices.medium.price, { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 });
    assert.deepEqual(r.prices.large.price, { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 });
    assert.deepEqual(r.unpriced, []);
  });
});

test('a tier model containing a price key is priced as that key', async () => {
  await withMetrics(
    (r) => {
      assert.equal(r.prices.small.model, 'claude-haiku-x');
      assert.deepEqual(r.prices.small.price, { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 });
      near(find(r, 'F-0004').own.usd, 0.000101);
      assert.deepEqual(r.unpriced, []);
    },
    { tiers: { small: 'claude-haiku-x' } },
  );
});

test('an unpriced model counts USD 0 and is listed in unpriced', async () => {
  await withMetrics(
    (r) => {
      assert.deepEqual(r.unpriced, ['mystery-model']);
      assert.equal(r.prices.large.price, null);
      assert.equal(find(r, 'F-0002').own.usd, 0);
      assert.equal(r.byTier.large.usd, 0);
      assert.equal(r.byTier.large.requests, 4);
      near(r.total.usd, 0.001969 + 0.000101);
      assert.match(formatMetrics(r), /^unpriced models: mystery-model$/m);
    },
    { tiers: { large: 'mystery-model' } },
  );
});

test('a run snapshot without logDir and prices still produces a report with default prices', async () => {
  const { logDir: _l, prices: _p, ...old } = DEFAULT_CONFIG;
  await withMetrics(
    (r) => {
      assert.equal(r.total.requests, 7);
      near(r.total.usd, 0.00979);
    },
    { config: old },
  );
});

// ------------------------------------------------------------------ text and JSON

test('formatMetrics: header, indented tree, tools/delegates lines, by tier and total', async () => {
  await withMetrics((r) => {
    const out = formatMetrics(r);
    const lines = out.split('\n');
    assert.match(lines[0]!, /^run 20261221-100000-goal {2}status done {2}wall 0:10:30$/);
    assert.match(out, /^prices \$\/MTok \(input\/output\/cache read\/cache write\): small haiku 1\/5\/0\.1\/1\.25; medium sonnet 2\/10\/0\.1\/2\.5; large opus 4\/20\/0\.2\/5$/m);
    assert.match(out, /^F-0001 background large - done wall 0:00:30 req 1 /m);
    assert.match(out, /^F-0002 root large - done wall 0:10:00 req 6 /m);
    assert.match(out, /^ {2}F-0003 step medium T-0001 done wall 0:04:00 req 2 /m);
    assert.match(out, /^ {4}F-0004 delegate small - done wall 0:01:00 req 1 /m);
    assert.match(out, /^ {2}F-0005 step medium - running wall 0:01:00 req 1 /m);
    assert.match(out, /in 143 cr 7.?200 cw 150 out 450 peak 3.?220 \$0\.01 \(own req 3 \$0\.01\)/);
    assert.match(out, /^ {4}tools push_step 1, shell 2$/m);
    assert.match(out, /^ {6}tools read 1, shell 1; delegates small 1$/m);
    assert.match(out, /^by tier:$/m);
    assert.match(out, /^ {2}small req 1 in 1 cr 0 cw 0 out 20 peak 21 \$0\.00/m);
    assert.match(out, /^ {2}medium req 2 /m);
    assert.match(out, /^ {2}large req 4 /m);
    assert.match(out, /^total: req 7 in 193 cr 7.?200 cw 150 out 455 peak 3.?220 \$0\.01$/m);
    assert.doesNotMatch(out, /unpriced models/);
    assert.ok(out.indexOf('F-0002') < out.indexOf('by tier:'));
  });
});

test('the report is JSON-serialisable and round-trips unchanged', async () => {
  await withMetrics((r) => {
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
  });
});

// ------------------------------------------------------------------ judging (ANT-91)

async function addJudgingEvents(dir: string): Promise<void> {
  const clock = movableClock();
  clock.set(at('10:08:00'));
  const events = createEventLog(dir, clock);
  const evt = (e: Record<string, unknown> & { type: string }) => events.append(e);
  await evt({ type: 'check', frame: 'F-0003', child: 'F-0003', n: 1, exit: 0, timedOut: false, ms: 1500 });
  await evt({ type: 'check', frame: 'F-0003', child: 'F-0003', n: 2, exit: null, timedOut: true, ms: 500 });
  await evt({ type: 'evidence', frame: 'F-0003', child: 'F-0003', path: 'evidence/F-0003/evidence.md', diffFiles: 2, checks: 2, passed: 1, timedOut: 1, ms: 2100, auto: 'refused' });
  await evt({ type: 'auto_accept_refused', frame: 'F-0002', child: 'F-0003', reason: 'check 2 timed out' });
  await evt({ type: 'judge', frame: 'F-0002', child: 'F-0003', verdict: 'accept' });
  await evt({ type: 'check', frame: 'F-0005', child: 'F-0005', n: 1, exit: 0, timedOut: false, ms: 250 });
  await evt({ type: 'evidence', frame: 'F-0005', child: 'F-0005', path: 'evidence/F-0005/evidence.md', diffFiles: 1, checks: 1, passed: 1, timedOut: 0, ms: 300, auto: 'accepted' });
  await evt({ type: 'auto_accept', frame: 'F-0002', child: 'F-0005', task: 'T-0001', checks: 1 });
  await evt({ type: 'judge', frame: 'F-0002', child: 'F-0005', verdict: 'accept', by: 'harness' });
  await evt({ type: 'judge', frame: 'F-0002', child: 'F-0003', verdict: 'rework' });
}

test('judging: counts derived from check, evidence, auto_accept and judge events', async () => {
  await withMetrics(
    async (r) => {
      assert.deepEqual(
        { ...r.judging, checkSeconds: Math.round(r.judging.checkSeconds * 1000) / 1000 },
        {
          autoAccept: false,
          steps: 2,
          checks: 3,
          passed: 2,
          timedOut: 1,
          checkSeconds: 2.25,
          autoAccepted: 1,
          autoRefused: 1,
          modelVerdicts: 2,
        },
      );
    },
    {},
    addJudgingEvents,
  );
});

test('judging: a run without evidence events reports zeros and the config switch', async () => {
  await withMetrics((r) => {
    assert.deepEqual(r.judging, {
      autoAccept: false,
      steps: 0,
      checks: 0,
      passed: 0,
      timedOut: 0,
      checkSeconds: 0,
      autoAccepted: 0,
      autoRefused: 0,
      modelVerdicts: 0,
    });
  });
});

test('judging: autoAccept follows the run config snapshot', async () => {
  const config = { ...DEFAULT_CONFIG, judge: { ...DEFAULT_CONFIG.judge, autoAccept: true } };
  await withMetrics((r) => assert.equal(r.judging.autoAccept, true), { config });
});

test('summaryLine and the text report carry judging', async () => {
  await withMetrics(
    (r) => {
      const line = summaryLine(r);
      assert.equal(typeof line.judging, 'object');
      assert.ok(line.judging !== null);
      assert.match(formatMetrics(r), /^judging: /m);
    },
    {},
    addJudgingEvents,
  );
});

// ------------------------------------------------------------------ push steers (ANT-97)

async function addPushEvents(dir: string): Promise<void> {
  const clock = movableClock();
  clock.set(at('10:08:00'));
  const events = createEventLog(dir, clock);
  await events.append({ type: 'push_threshold', frame: 'F-0003', contextTokens: 500, threshold: 450 });
  await events.append({ type: 'push_threshold', frame: 'F-0003', contextTokens: 510, threshold: 450 });
  await events.append({ type: 'push_threshold', frame: 'F-0002', contextTokens: 480, threshold: 450 });
}

test('push_threshold is counted per frame (own), rolled into total, and zero when absent', async () => {
  await withMetrics((r) => assert.equal(r.total.pushSteers, 0));
  await withMetrics(
    (r) => {
      assert.equal(find(r, 'F-0003').own.pushSteers, 2);
      assert.equal(find(r, 'F-0002').own.pushSteers, 1);
      assert.equal(find(r, 'F-0004').own.pushSteers, 0);
      assert.equal(find(r, 'F-0002').total.pushSteers, 3);
      assert.equal(r.total.pushSteers, 3);
    },
    {},
    addPushEvents,
  );
});

test('push steers show in the text report, summaryLine and JSON', async () => {
  await withMetrics(
    (r) => {
      assert.match(formatMetrics(r), /push steers 2/);
      assert.equal(summaryLine(r).pushSteers, 3);
      assert.equal(JSON.parse(JSON.stringify(r)).total.pushSteers, 3);
    },
    {},
    addPushEvents,
  );
});

// ---- delegation counters (ANT-101)

const wcall = (frame: string, name: string, inputChars: number) => ({ type: 'tool_call', frame, name, builtin: name, inputChars });
const tres = (frame: string, name: string, chars: number) => ({ type: 'tool_result', frame, name, chars, isError: false });

async function addDelegationEvents(dir: string): Promise<void> {
  const events = createEventLog(dir, movableClock());
  await events.append(wcall('F-0002', 'write', 500));
  await events.append(wcall('F-0002', 'edit', 200));
  await events.append(wcall('F-0002', 'shell', 301));
  await events.append(wcall('F-0002', 'shell', 300));
  await events.append(wcall('F-0002', 'read', 9999));
  await events.append(tres('F-0002', 'read', 4000));
  await events.append(tres('F-0002', 'shell', 1000));
  await events.append(wcall('F-0003', 'write', 40));
  await events.append(tres('F-0003', 'read', 60));
  await events.append({ type: 'delegation_steer', frame: 'F-0002', kind: 'implement', chars: 1001, threshold: 1000 });
  await events.append({ type: 'delegation_steer', frame: 'F-0002', kind: 'ingest', chars: 5001, threshold: 5000 });
  await events.append({ type: 'delegation_steer', frame: 'F-0003', kind: 'implement', chars: 41, threshold: 40 });
}

test('delegation counters: zero when the run has no such events', async () => {
  await withMetrics((r) => {
    assert.equal(r.total.producedChars, 0);
    assert.equal(r.total.ingestedChars, 0);
    assert.equal(r.total.delegationSteers, 0);
    assert.equal(find(r, 'F-0002').own.delegationSteers, 0);
  });
});

test('delegation counters: produced, ingested and steers per frame (own), rolled into total and byTier', async () => {
  await withMetrics(
    (r) => {
      const root = find(r, 'F-0002');
      assert.equal(root.own.producedChars, 500 + 200 + 301);
      assert.equal(root.own.ingestedChars, 5000);
      assert.equal(root.own.delegationSteers, 2);
      const step = find(r, 'F-0003');
      assert.equal(step.own.producedChars, 40);
      assert.equal(step.own.ingestedChars, 60);
      assert.equal(step.own.delegationSteers, 1);
      assert.equal(find(r, 'F-0004').own.producedChars, 0);
      assert.equal(root.total.producedChars, 1041);
      assert.equal(root.total.ingestedChars, 5060);
      assert.equal(root.total.delegationSteers, 3);
      assert.equal(r.byTier.large.producedChars, 1001);
      assert.equal(r.byTier.large.delegationSteers, 2);
      assert.equal(r.byTier.medium.producedChars, 40);
      assert.equal(r.byTier.medium.ingestedChars, 60);
      assert.equal(r.byTier.small.producedChars, 0);
      assert.equal(r.total.producedChars, 1041);
      assert.equal(r.total.ingestedChars, 5060);
      assert.equal(r.total.delegationSteers, 3);
    },
    {},
    addDelegationEvents,
  );
});

test('delegation counters show in the text report, summaryLine and JSON', async () => {
  await withMetrics(
    (r) => {
      const text = formatMetrics(r);
      assert.match(text, /produced 1\s001 chars/);
      assert.match(text, /ingested 5\s000 chars/);
      const s = summaryLine(r);
      assert.equal(s.producedChars, 1041);
      assert.equal(s.ingestedChars, 5060);
      assert.equal(s.delegationSteers, 3);
      const j = JSON.parse(JSON.stringify(r));
      assert.equal(j.total.producedChars, 1041);
      assert.equal(j.byTier.large.delegationSteers, 2);
    },
    {},
    addDelegationEvents,
  );
});

// ------------------------------------------------------------------ openai provider (ANT-128)

test('an openai-provider run is priced with the openai tiers and prices', async () => {
  const config = withDefaults({ ...DEFAULT_CONFIG, provider: 'openai' });
  await withMetrics(
    (r) => {
      for (const t of ['small', 'medium', 'large'] as const) {
        assert.equal(r.prices[t].model, OPENAI_DEFAULT_TIERS[t], t);
        assert.deepEqual(r.prices[t].price, OPENAI_DEFAULT_PRICES[OPENAI_DEFAULT_TIERS[t]], t);
        near(r.byTier[t].usd, usdOf(r.byTier[t].tokens, OPENAI_DEFAULT_PRICES[OPENAI_DEFAULT_TIERS[t]]), t);
      }
      assert.deepEqual(r.unpriced, []);
      assert.ok(r.total.usd > 0);
      // large F-0001 + F-0002: (50+130) input, 6000 cacheRead, 100 cacheWrite, (5+260) output
      near(r.byTier.large.usd, (180 * 8 + 6000 * 0.4 + 100 * 10 + 265 * 40) / 1_000_000, 'large by hand');
    },
    { config },
  );
});

test('a claude run is still priced with the claude tiers', async () => {
  await withMetrics((r) => {
    assert.equal(r.prices.large.model, DEFAULT_CONFIG.tiers.claude.large);
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import {
  ContinuationRejected,
  ProviderIntegrityError,
  type AgentProvider,
  type FrameRequest,
  type ProviderReport,
  type FrameRun,
  type ToolDef,
} from '../src/core/provider.ts';
import { fixedClock } from '../src/core/clock.ts';
import { DEFAULT_CONFIG } from '../src/config.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import type { FrameRecord } from '../src/core/store/frame-store.ts';
import { budgetLimits, type BudgetLimits } from '../src/core/engine/budget.ts';
import { createFrameRunner, type RunResult } from '../src/core/engine/frame-runner.ts';
import { delegationSteer, pushSteer } from '../src/core/engine/prompts.ts';
import { FakeProvider, type FakeProviderOptions } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeRunScript, type TurnContext } from '../src/providers/fake/script.ts';

const frame: FrameRecord = {
  id: 'F-0001',
  kind: 'step',
  depth: 1,
  tier: 'large',
  status: 'running',
  cycles: 1,
  nudges: 0,
  consecutiveOverflows: 0,
  maxContextTokens: 0,
  requests: 0,
  createdAt: '2026-12-20T22:40:00Z',
};

// cap 1000: soft 750, hard 900
const limits: BudgetLimits = { cap: 1000, soft: 750, hard: 900 };
const EAGER = { mode: 'eager', pushAtFraction: 0.45, steer: true } as const;
const LAZY_DESCENT = { mode: 'lazy', pushAtFraction: 0.45, steer: true } as const;

function req(over: Partial<Omit<FrameRequest, 'outputGuard'>> = {}): Omit<FrameRequest, 'outputGuard'> {
  return {
    frameId: 'F-0001',
    system: 'sys',
    model: 'small',
    cwd: '.',
    tools: [],
    builtins: ['read', 'write', 'edit'],
    prefix: [],
    append: 'go',
    maxTurns: 20,
    ...over,
  };
}

const ping: ToolDef = {
  name: 'ping',
  description: 'ping',
  schema: { x: z.string().optional() },
  endsFrame: false,
  handler: async () => ({ content: 'pong' }),
};

async function withRunner(
  scripts: FakeRunScript[],
  fn: (e: {
    runDir: string;
    provider: FakeProvider;
    runner: ReturnType<typeof createFrameRunner>;
    events: ReturnType<typeof createEventLog>;
    go(r?: Omit<FrameRequest, 'outputGuard'>, l?: BudgetLimits): Promise<RunResult>;
  }) => Promise<void>,
  opts: {
    caps?: FakeProviderOptions['capabilities'];
    budget?: typeof DEFAULT_CONFIG.budget;
    descent?: typeof DEFAULT_CONFIG.descent;
    delegation?: typeof DEFAULT_CONFIG.delegation;
  } = {},
): Promise<void> {
  const runDir = mkdtempSync(join(tmpdir(), 'harness-runner-'));
  try {
    const provider = new FakeProvider({ scripts, capabilities: opts.caps, runDir });
    const events = createEventLog(runDir, fixedClock('2026-12-20T22:40:00.000Z', 1000));
    const runner = createFrameRunner({ provider, events, runDir, budget: opts.budget ?? DEFAULT_CONFIG.budget, descent: opts.descent ?? EAGER, delegation: opts.delegation });
    await fn({ runDir, provider, runner, events, go: (r = req(), l = limits) => runner.run(frame, r, l) });
  } finally {
    rmSync(runDir, { recursive: true, force: true });
  }
}

test('usage events are logged with the frame id; result carries requests, max context, last text', async () => {
  await withRunner(
    [
      run(
        { text: 'a', calls: [{ tool: 'ping' }], usage: { contextTokens: 100 } },
        { calls: [{ tool: 'ping' }], usage: { contextTokens: 300 } },
        text('final', { contextTokens: 200 }),
      ),
    ],
    async ({ go, events }) => {
      const r = await go(req({ tools: [ping] }));
      assert.equal(r.reason, 'end_turn');
      assert.equal(r.requests, 3);
      assert.equal(r.maxContextTokens, 300);
      assert.equal(r.budget, 'none');
      assert.equal(r.lastText, 'final');
      const usage = await events.read({ types: ['usage'] });
      assert.equal(usage.length, 3);
      assert.deepEqual(
        usage.map((u) => u.contextTokens),
        [100, 300, 200],
      );
      assert.ok(usage.every((u) => u.frame === 'F-0001'));
    },
  );
});

test('tool_call and tool_result events are logged', async () => {
  await withRunner(
    [run({ calls: [{ tool: 'ping' }, { builtin: 'read', input: { path: 'a' }, output: 'abc' }] })],
    async ({ go, events }) => {
      await go(req({ tools: [ping] }));
      const calls = await events.read({ types: ['tool_call'] });
      const results = await events.read({ types: ['tool_result'] });
      assert.deepEqual(
        calls.map((c) => c.name),
        ['ping', 'read'],
      );
      assert.deepEqual(
        results.map((c) => c.name),
        ['ping', 'read'],
      );
    },
  );
});

test('soft threshold: steers the wrap-up text when the provider can steer, and logs budget_soft once', async () => {
  let seen: readonly string[] = [];
  const probe = (ctx: TurnContext) => {
    seen = ctx.steers;
    return { text: 'done' };
  };
  await withRunner(
    [run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 800 } }, probe)],
    async ({ go, events }) => {
      const r = await go();
      assert.equal(r.budget, 'soft');
      assert.equal(r.reason, 'end_turn');
      assert.equal(seen.length, 1);
      assert.match(seen[0]!, /Context budget: 800 of 1000 tokens used/);
      assert.equal((await events.read({ types: ['budget_soft'] })).length, 1);
      assert.equal((await events.read({ types: ['budget_hard'] })).length, 0);
    },
  );
});

test('soft threshold without steer: harness-tool results end with the wrap-up text', async () => {
  let results: TurnContext['results'] = [];
  const probe = (ctx: TurnContext) => {
    results = ctx.results;
    return { text: 'done' };
  };
  await withRunner(
    [run({ calls: [{ tool: 'ping' }], usage: { contextTokens: 800 } }, probe)],
    async ({ go, events }) => {
      const r = await go(req({ tools: [ping] }));
      assert.equal(r.budget, 'soft');
      assert.equal(results.length, 1);
      assert.ok(results[0]!.content.startsWith('pong'));
      assert.match(results[0]!.content, /Context budget: 800 of 1000 tokens used\. Stop starting new work/);
      assert.equal((await events.read({ types: ['budget_soft'] })).length, 1);
    },
    { caps: { steer: false } },
  );
});

test('below the soft threshold no footer is added and no steer is sent', async () => {
  let results: TurnContext['results'] = [];
  let steers: readonly string[] = ['x'];
  const probe = (ctx: TurnContext) => {
    results = ctx.results;
    steers = ctx.steers;
    return { text: 'done' };
  };
  await withRunner(
    [run({ calls: [{ tool: 'ping' }], usage: { contextTokens: 100 } }, probe)],
    async ({ go }) => {
      const r = await go(req({ tools: [ping] }));
      assert.equal(r.budget, 'none');
      assert.equal(results[0]!.content, 'pong');
      assert.equal(steers.length, 0);
    },
    { caps: { steer: false } },
  );
});

test('hard threshold interrupts the run: reason interrupted, budget hard, events logged', async () => {
  await withRunner(
    [run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 950 } })],
    async ({ go, events }) => {
      const r = await go();
      assert.equal(r.reason, 'interrupted');
      assert.equal(r.budget, 'hard');
      assert.equal(r.maxContextTokens, 950);
      const hard = await events.read({ types: ['budget_hard'] });
      assert.equal(hard.length, 1);
      assert.equal((await events.read({ types: ['budget_soft'] })).length, 0);
    },
  );
});

test('a usage above the cap logs cap_exceeded', async () => {
  await withRunner(
    [run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 1200 } })],
    async ({ go, events }) => {
      await go();
      const ev = await events.read({ types: ['cap_exceeded'] });
      assert.equal(ev.length, 1);
      assert.equal(ev[0]!.cap, 1000);
    },
  );
});

test('outputGuard is applied to built-in output: large text spills to a file and logs spill', async () => {
  let results: TurnContext['results'] = [];
  const probe = (ctx: TurnContext) => {
    results = ctx.results;
    return { text: 'done' };
  };
  const budget = { ...DEFAULT_CONFIG.budget, maxToolResultTokens: 10, spillPreviewTokens: 2 };
  await withRunner(
    [run({ calls: [{ builtin: 'read', input: {}, output: 'y'.repeat(400) }] }, probe)],
    async ({ go, events, runDir }) => {
      await go();
      assert.match(results[0]!.content, /output truncated: 400 chars/);
      const spill = await events.read({ types: ['spill'] });
      assert.equal(spill.length, 1);
      assert.equal(spill[0]!.tool, 'read');
      assert.equal(spill[0]!.chars, 400);
      assert.ok(existsSync(String(spill[0]!.path)));
      assert.ok(String(spill[0]!.path).startsWith(join(runDir, 'spill')) || String(spill[0]!.path).includes('spill'));
    },
    { budget },
  );
});

test('filesTouched lists write and edit paths (file_path or path), deduplicated, not reads', async () => {
  await withRunner(
    [
      run({
        calls: [
          { builtin: 'write', input: { file_path: 'a.ts' }, output: 'ok' },
          { builtin: 'edit', input: { path: 'b.ts' }, output: 'ok' },
          { builtin: 'read', input: { file_path: 'c.ts' }, output: 'text' },
          { builtin: 'write', input: { file_path: 'a.ts' }, output: 'ok' },
        ],
      }),
    ],
    async ({ go }) => {
      const r = await go();
      assert.deepEqual(r.filesTouched, ['a.ts', 'b.ts']);
    },
  );
});

test('a provider error turn gives reason error with the message', async () => {
  await withRunner([run({ error: 'boom' })], async ({ go }) => {
    const r = await go();
    assert.equal(r.reason, 'error');
    assert.match(r.error ?? '', /boom/);
  });
});

test('ContinuationRejected from the provider is rethrown', async () => {
  await withRunner([run(text('x'))], async ({ go }) => {
    await assert.rejects(
      go(req({ continuation: { provider: 'fake', opaque: { conv: 'missing', length: 0 } } })),
      ContinuationRejected,
    );
  });
});

function throwingProvider(err: Error): AgentProvider {
  return {
    id: 'stub',
    capabilities: { nativeContinuation: false, promptCache: false, steer: false },
    runFrame(): FrameRun {
      return {
        interrupt: async () => {},
        [Symbol.asyncIterator]() {
          return {
            next: async () => {
              throw err;
            },
          };
        },
      };
    },
    close: async () => {},
  };
}

test('ProviderIntegrityError is rethrown; any other exception becomes reason error', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-runner-'));
  try {
    const events = createEventLog(dir, fixedClock());
    const mk = (e: Error) =>
      createFrameRunner({ provider: throwingProvider(e), events, runDir: dir, budget: DEFAULT_CONFIG.budget, descent: EAGER });
    await assert.rejects(mk(new ProviderIntegrityError('bad auth')).run(frame, req(), limits), ProviderIntegrityError);
    const r = await mk(new Error('transport down')).run(frame, req(), limits);
    assert.equal(r.reason, 'error');
    assert.match(r.error ?? '', /transport down/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('interrupt() ends the run in progress as interrupted', async () => {
  await withRunner([run({ hang: true })], async ({ runner }) => {
    const p = runner.run(frame, req(), limits);
    await new Promise((r) => setTimeout(r, 20));
    await runner.interrupt();
    const r = await p;
    assert.equal(r.reason, 'interrupted');
  });
});

test('interrupt() with no run in progress is a no-op', async () => {
  await withRunner([], async ({ runner }) => {
    await runner.interrupt();
  });
});

test('budgetLimits helper agrees with the limits the runner uses (cap 1000 -> soft 750, hard 900)', () => {
  assert.deepEqual(budgetLimits({ ...DEFAULT_CONFIG.budget, softRatio: 0.75, hardRatio: 0.9 }, 1000), limits);
});

test('soft observed after hard in one run: no steer, no footer, no budget_soft event', async () => {
  let steers: readonly string[] = [];
  const probe = (ctx: TurnContext) => {
    steers = ctx.steers;
    return { text: 'done' };
  };
  await withRunner(
    [
      run(
        { calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 950 } },
        { calls: [{ builtin: 'read', input: {}, output: 'y' }], usage: { contextTokens: 800 } },
        probe,
      ),
    ],
    async ({ go, events }) => {
      const r = await go();
      assert.equal(r.budget, 'hard');
      assert.equal(steers.length, 0);
      assert.equal((await events.read({ types: ['budget_soft'] })).length, 0);
      assert.equal((await events.read({ types: ['budget_hard'] })).length, 1);
    },
  );
});

function reportingProvider(report?: ProviderReport): AgentProvider {
  return {
    id: 'reporting',
    capabilities: { nativeContinuation: false, promptCache: false, steer: false },
    runFrame: (): FrameRun => ({
      async *[Symbol.asyncIterator]() {
        yield {
          type: 'usage',
          requestId: 'r1',
          inputTokens: 1,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: 2,
          contextTokens: 3,
        } as const;
        yield { type: 'done', reason: 'end_turn', ...(report ? { report } : {}) } as const;
      },
      interrupt: async () => {},
    }),
    close: async () => {},
  };
}

test('a done with a report logs exactly one provider_report event', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-runner-'));
  try {
    const events = createEventLog(dir, fixedClock());
    const runner = createFrameRunner({
      provider: reportingProvider({
        totals: { input: 10, cacheRead: 20, cacheWrite: 30, output: 40 },
        costUsd: 0.5,
      }),
      events,
      runDir: dir,
      budget: DEFAULT_CONFIG.budget,
      descent: EAGER,
    });
    await runner.run(frame, req(), limits);
    const reports = await events.read({ types: ['provider_report'] });
    assert.equal(reports.length, 1);
    const e = reports[0]!;
    assert.equal(e.frame, 'F-0001');
    assert.equal(e.resumed, false);
    assert.equal(e.input, 10);
    assert.equal(e.cacheRead, 20);
    assert.equal(e.cacheWrite, 30);
    assert.equal(e.output, 40);
    assert.equal(e.costUsd, 0.5);
    assert.equal('models' in e, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a done without a report logs no provider_report', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-runner-'));
  try {
    const events = createEventLog(dir, fixedClock());
    const runner = createFrameRunner({
      provider: reportingProvider(),
      events,
      runDir: dir,
      budget: DEFAULT_CONFIG.budget,
      descent: EAGER,
    });
    await runner.run(frame, req(), limits);
    assert.equal((await events.read({ types: ['provider_report'] })).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- first assistant text (ANT-92)

test('firstText and firstTextContextTokens come from the first text and the request that wrote it', async () => {
  await withRunner(
    [
      run(
        { calls: [{ tool: 'ping' }], usage: { contextTokens: 100 } },
        { text: 'first words', calls: [{ tool: 'ping' }], usage: { contextTokens: 250 } },
        text('later', { contextTokens: 400 }),
      ),
    ],
    async ({ go }) => {
      const r = await go(req({ tools: [ping] }));
      assert.equal(r.firstText, 'first words');
      assert.equal(r.firstTextContextTokens, 250);
      assert.equal(r.lastText, 'later');
    },
  );
});

test('firstText is absent when the run wrote no assistant text', async () => {
  await withRunner([run({ calls: [{ tool: 'ping' }] }, { calls: [{ tool: 'ping' }] })], async ({ go }) => {
    const r = await go(req({ tools: [ping], maxTurns: 2 }));
    assert.equal(r.firstText, undefined);
    assert.equal(r.firstTextContextTokens, undefined);
  });
});

// ---- push-threshold steer (ANT-97): cap 1000, lazy pushAtFraction 0.45 -> pushAt 450, soft 750

const PUSH = pushSteer(500, 1000, 450);

test('push threshold (steer path): steers once at the crossing and logs push_threshold', async () => {
  let seen: readonly string[] = [];
  const probe = (ctx: TurnContext) => {
    seen = ctx.steers;
    return { text: 'done' };
  };
  await withRunner(
    [
      run(
        { calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 400 } },
        { calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 500 } },
        { calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 600 } },
        probe,
      ),
    ],
    async ({ go, events }) => {
      const r = await go();
      assert.equal(r.budget, 'none');
      assert.equal(seen.filter((s) => s === PUSH).length, 1);
      const ev = await events.read({ types: ['push_threshold'] });
      assert.equal(ev.length, 1);
      assert.equal(ev[0]!.frame, 'F-0001');
      assert.equal(ev[0]!.contextTokens, 500);
      assert.equal(ev[0]!.threshold, 450);
      assert.equal((await events.read({ types: ['budget_soft'] })).length, 0);
    },
    { descent: LAZY_DESCENT },
  );
});

test('push threshold: the steer text states the context use and the record-then-handoff-or-end guidance', () => {
  assert.match(PUSH, /500/);
  assert.match(PUSH, /1000/);
  assert.match(PUSH, /handoff/);
  assert.match(PUSH, /inherit/);
});

test('push threshold (footer path): without provider steer the next harness-tool result ends with the text, once', async () => {
  let results: TurnContext['results'] = [];
  let steers: readonly string[] = ['x'];
  const probe = (ctx: TurnContext) => {
    results = ctx.results;
    steers = ctx.steers;
    return { text: 'done' };
  };
  await withRunner(
    [run({ calls: [{ tool: 'ping' }], usage: { contextTokens: 500 } }, { calls: [{ tool: 'ping' }], usage: { contextTokens: 550 } }, probe)],
    async ({ go, events }) => {
      await go(req({ tools: [ping] }));
      assert.equal(steers.length, 0);
      assert.equal(results.length, 1);
      assert.ok(results[0]!.content.startsWith('pong'));
      assert.ok(!results[0]!.content.includes(PUSH), 'second result has no footer');
      assert.equal((await events.read({ types: ['push_threshold'] })).length, 1);
    },
    { caps: { steer: false }, descent: LAZY_DESCENT },
  );
  await withRunner(
    [run({ calls: [{ tool: 'ping' }], usage: { contextTokens: 500 } }, probe)],
    async ({ go }) => {
      await go(req({ tools: [ping] }));
      assert.ok(results[0]!.content.startsWith('pong'));
      assert.ok(results[0]!.content.includes(PUSH));
    },
    { caps: { steer: false }, descent: LAZY_DESCENT },
  );
});

test('push threshold: no steer in eager mode', async () => {
  let steers: readonly string[] = ['x'];
  const probe = (ctx: TurnContext) => {
    steers = ctx.steers;
    return { text: 'done' };
  };
  await withRunner(
    [run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 500 } }, probe)],
    async ({ go, events }) => {
      await go();
      assert.equal(steers.length, 0);
      assert.equal((await events.read({ types: ['push_threshold'] })).length, 0);
    },
    { descent: EAGER },
  );
});

test('push threshold: no steer and no event with descent.steer false', async () => {
  let steers: readonly string[] = ['x'];
  const probe = (ctx: TurnContext) => {
    steers = ctx.steers;
    return { text: 'done' };
  };
  await withRunner(
    [run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 500 } }, probe)],
    async ({ go, events }) => {
      await go();
      assert.equal(steers.length, 0);
      assert.equal((await events.read({ types: ['push_threshold'] })).length, 0);
    },
    { descent: { ...LAZY_DESCENT, steer: false } },
  );
});

test('push threshold: pushAt at or above the soft threshold does not steer; the soft wrap-up covers it', async () => {
  let seen: readonly string[] = [];
  const probe = (ctx: TurnContext) => {
    seen = ctx.steers;
    return { text: 'done' };
  };
  await withRunner(
    [run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 800 } }, probe)],
    async ({ go, events }) => {
      const r = await go();
      assert.equal(r.budget, 'soft');
      assert.equal(seen.length, 1);
      assert.match(seen[0]!, /Context budget: 800 of 1000 tokens used/);
      assert.equal((await events.read({ types: ['push_threshold'] })).length, 0);
    },
    { descent: { mode: 'lazy', pushAtFraction: 0.75, steer: true } },
  );
});

test('push threshold: a usage that crosses soft directly gets the wrap-up only', async () => {
  await withRunner(
    [run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 800 } }, text('done'))],
    async ({ go, events }) => {
      await go();
      assert.equal((await events.read({ types: ['budget_soft'] })).length, 1);
      assert.equal((await events.read({ types: ['push_threshold'] })).length, 0);
    },
    { descent: LAZY_DESCENT },
  );
});

test('push threshold: below the threshold nothing fires', async () => {
  await withRunner(
    [run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 440 } }, text('done'))],
    async ({ go, events }) => {
      await go();
      assert.equal((await events.read({ types: ['push_threshold'] })).length, 0);
    },
    { descent: LAZY_DESCENT },
  );
});

test('push threshold: fires once per run, again in the next run (cycle)', async () => {
  const one = () =>
    run({ calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 500 } }, { calls: [{ builtin: 'read', input: {}, output: 'x' }], usage: { contextTokens: 520 } }, text('done'));
  await withRunner(
    [one(), one()],
    async ({ go, events }) => {
      await go();
      assert.equal((await events.read({ types: ['push_threshold'] })).length, 1);
      await go();
      assert.equal((await events.read({ types: ['push_threshold'] })).length, 2);
    },
    { descent: LAZY_DESCENT },
  );
});

// ---- delegation steer (ANT-101): large-tier frames hand implementation / bulk reading to cheaper tiers

const DELEG = { implementChars: 100, ingestChars: 1000, steer: true } as const;
const bigWrite = { builtin: 'write', input: { path: 'a.ts', content: 'x'.repeat(150) }, output: 'ok' } as const;
const bigRead = { builtin: 'read', input: { path: 'a.ts' }, output: 'y'.repeat(1200) } as const;
const steerEvents = (events: ReturnType<typeof createEventLog>) => events.read({ types: ['delegation_steer'] });

test('delegation steer (steer path): implement fires once at the crossing, with the amount, and logs delegation_steer', async () => {
  let seen: readonly string[] = [];
  const probe = (ctx: TurnContext) => {
    seen = ctx.steers;
    return { text: 'done' };
  };
  await withRunner(
    [run({ calls: [bigWrite] }, { calls: [bigWrite] }, probe)],
    async ({ go, events }) => {
      await go();
      const ev = await steerEvents(events);
      assert.equal(ev.length, 1);
      assert.equal(ev[0]!.frame, 'F-0001');
      assert.equal(ev[0]!.kind, 'implement');
      assert.equal(ev[0]!.threshold, 100);
      assert.ok((ev[0]!.chars as number) > 100);
      const text = delegationSteer('implement', ev[0]!.chars as number, 100);
      assert.equal(seen.filter((s) => s === text).length, 1);
      assert.match(text, new RegExp(String(ev[0]!.chars)));
      assert.match(text, /handoff/);
    },
    { delegation: DELEG },
  );
});

test('delegation steer (steer path): ingest fires once at the crossing and logs kind ingest', async () => {
  let seen: readonly string[] = [];
  const probe = (ctx: TurnContext) => {
    seen = ctx.steers;
    return { text: 'done' };
  };
  await withRunner(
    [run({ calls: [bigRead] }, { calls: [bigRead] }, probe)],
    async ({ go, events }) => {
      await go();
      const ev = await steerEvents(events);
      assert.equal(ev.length, 1);
      assert.equal(ev[0]!.kind, 'ingest');
      assert.equal(ev[0]!.threshold, 1000);
      assert.ok((ev[0]!.chars as number) > 1000);
      const text = delegationSteer('ingest', ev[0]!.chars as number, 1000);
      assert.equal(seen.filter((s) => s === text).length, 1);
    },
    { delegation: DELEG },
  );
});

test('delegation steer: the texts name the amount and the hand-off guidance per kind', () => {
  const impl = delegationSteer('implement', 15000, 12000);
  assert.match(impl, /15000/);
  assert.match(impl, /handoff/);
  assert.match(impl, /inherit/);
  const ing = delegationSteer('ingest', 90000, 80000);
  assert.match(ing, /90000/);
  assert.match(ing, /handoff/);
  assert.match(ing, /small/);
  assert.notEqual(impl, ing);
});

test('delegation steer (footer path): without provider steer the next harness-tool result ends with the text, once', async () => {
  for (const [call, kind, threshold] of [
    [bigWrite, 'implement', 100],
    [bigRead, 'ingest', 1000],
  ] as const) {
    const got: TurnContext['results'][] = [];
    let steers: readonly string[] = ['x'];
    const probe = (ctx: TurnContext) => {
      got.push(ctx.results);
      steers = ctx.steers;
      return { calls: [{ tool: 'ping' }] };
    };
    const last = (ctx: TurnContext) => {
      got.push(ctx.results);
      return { text: 'done' };
    };
    await withRunner(
      [run({ calls: [call] }, { calls: [{ tool: 'ping' }] }, probe, last)],
      async ({ go, events }) => {
        await go(req({ tools: [ping] }));
        const ev = await steerEvents(events);
        assert.equal(ev.length, 1);
        assert.equal(ev[0]!.kind, kind);
        const text = delegationSteer(kind, ev[0]!.chars as number, threshold);
        assert.equal(steers.length, 0);
        const first = got[0]![0]!.content;
        assert.ok(first.startsWith('pong'));
        assert.ok(first.includes(text), 'first harness-tool result carries the footer');
        assert.ok(got[1]![0]!.content.includes(text), 'footer stays on later harness-tool results');
      },
      { caps: { steer: false }, delegation: DELEG },
    );
  }
});

test('delegation steer: implement and ingest both fire in one cycle, each once', async () => {
  await withRunner(
    [run({ calls: [bigWrite] }, { calls: [bigRead] }, { calls: [bigWrite] }, { calls: [bigRead] }, text('done'))],
    async ({ go, events }) => {
      await go();
      const kinds = (await steerEvents(events)).map((e) => e.kind).sort();
      assert.deepEqual(kinds, ['implement', 'ingest']);
    },
    { delegation: DELEG },
  );
});

test('delegation steer: accumulates across calls and fires at the crossing', async () => {
  const small = { builtin: 'write', input: { content: 'x'.repeat(40) }, output: 'ok' } as const;
  await withRunner(
    [run({ calls: [small] }, { calls: [small] }, { calls: [small] }, { calls: [small] }, text('done'))],
    async ({ go, events }) => {
      await go();
      const ev = await steerEvents(events);
      assert.equal(ev.length, 1);
      const per = JSON.stringify(small.input).length;
      assert.equal(ev[0]!.chars, per * 2, 'fires on the call that first exceeds 100');
    },
    { delegation: DELEG },
  );
});

test('delegation steer: shell input counts as produced code only above 300 chars; reads do not count', async () => {
  const shortShell = { builtin: 'shell', input: { command: 'x'.repeat(250) }, output: 'ok' } as const;
  const longShell = { builtin: 'shell', input: { command: 'x'.repeat(400) }, output: 'ok' } as const;
  await withRunner(
    [run({ calls: [shortShell] }, { calls: [shortShell] }, { calls: [{ builtin: 'read', input: { path: 'x'.repeat(200) }, output: 'z' }] }, text('done'))],
    async ({ go, events }) => {
      await go();
      assert.equal((await steerEvents(events)).length, 0);
    },
    { delegation: DELEG },
  );
  await withRunner(
    [run({ calls: [longShell] }, text('done'))],
    async ({ go, events }) => {
      await go();
      const ev = await steerEvents(events);
      assert.equal(ev.length, 1);
      assert.equal(ev[0]!.kind, 'implement');
    },
    { delegation: DELEG },
  );
});

test('delegation steer: below the thresholds nothing fires', async () => {
  await withRunner(
    [run({ calls: [{ builtin: 'write', input: { content: 'x' }, output: 'ok' }] }, { calls: [{ builtin: 'read', input: {}, output: 'y'.repeat(100) }] }, text('done'))],
    async ({ go, events }) => {
      await go();
      assert.equal((await steerEvents(events)).length, 0);
    },
    { delegation: DELEG },
  );
});

test('delegation steer: no steer and no event on medium or small frames', async () => {
  for (const tier of ['medium', 'small'] as const) {
    let steers: readonly string[] = ['x'];
    const probe = (ctx: TurnContext) => {
      steers = ctx.steers;
      return { text: 'done' };
    };
    await withRunner(
      [run({ calls: [bigWrite] }, { calls: [bigRead] }, probe)],
      async ({ runner, events }) => {
        await runner.run({ ...frame, tier }, req(), limits);
        assert.equal(steers.length, 0, tier);
        assert.equal((await steerEvents(events)).length, 0, tier);
      },
      { delegation: DELEG },
    );
  }
});

test('delegation steer: no steer for a runner without delegation config (fresh delegate children)', async () => {
  await withRunner(
    [run({ calls: [bigWrite] }, { calls: [bigRead] }, text('done'))],
    async ({ go, events }) => {
      await go();
      assert.equal((await steerEvents(events)).length, 0);
    },
    {},
  );
});

test('delegation steer: no steer and no event with delegation.steer false', async () => {
  await withRunner(
    [run({ calls: [bigWrite] }, { calls: [bigRead] }, text('done'))],
    async ({ go, events }) => {
      await go();
      assert.equal((await steerEvents(events)).length, 0);
    },
    { delegation: { ...DELEG, steer: false } },
  );
});

test('delegation steer: a null threshold turns that kind off, the other still fires', async () => {
  await withRunner(
    [run({ calls: [bigWrite] }, { calls: [bigRead] }, text('done'))],
    async ({ go, events }) => {
      await go();
      const ev = await steerEvents(events);
      assert.deepEqual(ev.map((e) => e.kind), ['ingest']);
    },
    { delegation: { ...DELEG, implementChars: null } },
  );
  await withRunner(
    [run({ calls: [bigWrite] }, { calls: [bigRead] }, text('done'))],
    async ({ go, events }) => {
      await go();
      const ev = await steerEvents(events);
      assert.deepEqual(ev.map((e) => e.kind), ['implement']);
    },
    { delegation: { ...DELEG, ingestChars: null } },
  );
});

test('delegation steer: fires once per run, again in the next run (cycle)', async () => {
  const one = () => run({ calls: [bigWrite] }, { calls: [bigWrite] }, text('done'));
  await withRunner(
    [one(), one()],
    async ({ go, events }) => {
      await go();
      assert.equal((await steerEvents(events)).length, 1);
      await go();
      assert.equal((await steerEvents(events)).length, 2);
    },
    { delegation: DELEG },
  );
});

// ---------------------------------------------------------------- recording (ANT-124)

test('tool_call carries the call id and a summary; tool_result carries the id', async () => {
  await withRunner(
    [run({ calls: [{ tool: 'ping', input: { x: 'hello' }, id: 'call-1' }, { builtin: 'shell', input: { command: 'echo hi' }, output: 'hi', id: 'call-2' }] })],
    async ({ go, events }) => {
      await go(req({ tools: [ping], builtins: ['shell'] }));
      const calls = await events.read({ types: ['tool_call'] });
      const results = await events.read({ types: ['tool_result'] });
      assert.deepEqual(calls.map((c) => c.id), ['call-1', 'call-2']);
      assert.equal(calls[0]!.summary, '{"x":"hello"}');
      assert.equal(calls[1]!.summary, 'echo hi');
      assert.ok(String(calls[1]!.summary).length <= 200);
      assert.deepEqual(results.map((r) => r.id), ['call-1', 'call-2']);
    },
  );
});

test('a write call logs its path in the summary and never the written content', async () => {
  await withRunner(
    [run({ calls: [{ builtin: 'write', input: { file_path: '/x/w.ts', content: 'TOP-SECRET-CONTENT' }, output: 'ok' }] })],
    async ({ go, events }) => {
      await go(req({ builtins: ['write'] }));
      const [c] = await events.read({ types: ['tool_call'] });
      assert.match(String(c!.summary), /\/x\/w\.ts/);
      assert.doesNotMatch(JSON.stringify(await events.read({})), /TOP-SECRET/);
    },
  );
});

test('assistant_text is logged cut to 300 characters with the full length', async () => {
  await withRunner([run({ text: 'z'.repeat(500), calls: [{ tool: 'ping' }] }, text('short answer'))], async ({ go, events }) => {
    await go(req({ tools: [ping] }));
    const texts = await events.read({ types: ['assistant_text'] });
    assert.equal(texts.length, 2);
    assert.ok(String(texts[0]!.text).length <= 300);
    assert.equal(texts[0]!.chars, 500);
    assert.equal(texts[1]!.text, 'short answer');
    assert.equal(texts[1]!.chars, 12);
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  applyProviderDefaults,
  ConfigError,
  DEFAULT_CONFIG,
  HarnessConfigSchema,
  loadConfig,
  mergeConfig,
  OPENAI_DEFAULT_OPTIONS,
  OPENAI_DEFAULT_PRICES,
  OPENAI_DEFAULT_TIERS,
  parseConfig,
  runsDirFor,
  tierModels,
  withDefaults,
  type HarnessConfig,
} from '../src/config.ts';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'harness-config-'));
}

function withDir(fn: (dir: string) => void): void {
  const dir = tmp();
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('defaults match spec section 12', () => {
  withDir((dir) => {
    const c = loadConfig({ workdir: dir });
    assert.equal(c.provider, 'claude');
    assert.equal(c.runsDir, '.harness/runs');
    assert.deepEqual(c.models, { frame: 'large', child: 'medium', background: 'large' });
    assert.deepEqual(c.tiers, { claude: { small: 'haiku', medium: 'sonnet', large: 'opus' } });
    assert.deepEqual(c.budget, {
      cap: 300000,
      softRatio: 0.75,
      hardRatio: 0.9,
      delegateCap: 100000,
      maxToolResultTokens: 20000,
      spillPreviewTokens: 2000,
    });
    assert.deepEqual(c.distill, {
      summaryMaxTokens: 1500,
      backgroundMaxTokens: 6000,
      planMaxTokens: 3000,
      briefMaxTokens: 3000,
    });
    assert.deepEqual(c.limits, {
      maxDepth: 4,
      maxFrames: 400,
      maxTurnsPerCycle: 150,
      maxTurnsPerDelegate: 80,
      maxNudges: 2,
      maxConsecutiveOverflows: 2,
    });
    assert.deepEqual(c.claude, { cliPath: null });
  });
});

test('models.child defaults to medium and a workdir file overrides it, keeping the other models keys', () => {
  withDir((dir) => {
    assert.equal(loadConfig({ workdir: dir }).models.child, 'medium');
    writeFileSync(join(dir, 'harness.config.json'), JSON.stringify({ models: { child: 'large' } }));
    const c = loadConfig({ workdir: dir });
    assert.deepEqual(c.models, { frame: 'large', child: 'large', background: 'large' });
  });
});

test('DEFAULT_CONFIG equals loaded defaults and passes the schema', () => {
  withDir((dir) => {
    assert.deepEqual(loadConfig({ workdir: dir }), DEFAULT_CONFIG);
    assert.doesNotThrow(() => HarnessConfigSchema.parse(DEFAULT_CONFIG));
    assert.deepEqual(parseConfig(DEFAULT_CONFIG), DEFAULT_CONFIG);
  });
});

test('layering: workdir file overrides defaults, merging nested keys', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'harness.config.json'), JSON.stringify({ budget: { delegateCap: 50000 }, limits: { maxDepth: 2 } }));
    const c = loadConfig({ workdir: dir });
    assert.equal(c.budget.delegateCap, 50000);
    assert.equal(c.budget.cap, 300000);
    assert.equal(c.limits.maxDepth, 2);
    assert.equal(c.limits.maxFrames, 400);
  });
});

test('layering: configFile overrides workdir file; flags override both', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'harness.config.json'), JSON.stringify({ limits: { maxDepth: 2, maxFrames: 10, maxNudges: 5 } }));
    const extra = join(dir, 'extra.json');
    writeFileSync(extra, JSON.stringify({ limits: { maxDepth: 3, maxFrames: 20 } }));
    const c1 = loadConfig({ workdir: dir, configFile: extra });
    assert.equal(c1.limits.maxDepth, 3);
    assert.equal(c1.limits.maxFrames, 20);
    assert.equal(c1.limits.maxNudges, 5);
    const c2 = loadConfig({ workdir: dir, configFile: extra, flags: { limits: { maxDepth: 1 } } });
    assert.equal(c2.limits.maxDepth, 1);
    assert.equal(c2.limits.maxFrames, 20);
  });
});

test('layering: flags alone override defaults', () => {
  withDir((dir) => {
    const c = loadConfig({ workdir: dir, flags: { runsDir: 'out/runs', models: { frame: 'small' } } });
    assert.equal(c.runsDir, 'out/runs');
    assert.equal(c.models.frame, 'small');
    assert.equal(c.models.background, 'large');
  });
});

test('mergeConfig: nested objects merge, scalars and arrays are replaced, inputs not mutated', () => {
  const base = { a: { b: 1, c: 2 }, d: [1, 2], e: 'x' };
  const over = { a: { b: 9 }, d: [3], e: 'y' };
  const snapshot = JSON.stringify(base);
  const out = mergeConfig(base, over);
  assert.deepEqual(out, { a: { b: 9, c: 2 }, d: [3], e: 'y' });
  assert.equal(JSON.stringify(base), snapshot);
});

test('unknown top-level key is a ConfigError', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'harness.config.json'), JSON.stringify({ bogus: 1 }));
    assert.throws(() => loadConfig({ workdir: dir }), ConfigError);
  });
});

test('unknown nested key is a ConfigError', () => {
  withDir((dir) => {
    assert.throws(() => loadConfig({ workdir: dir, flags: { budget: { nope: 1 } } }), ConfigError);
  });
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, limits: { ...DEFAULT_CONFIG.limits, extra: 1 } }), ConfigError);
});

test('wrong value types are a ConfigError', () => {
  withDir((dir) => {
    assert.throws(() => loadConfig({ workdir: dir, flags: { limits: { maxDepth: 'deep' } } }), ConfigError);
  });
});

test('provider enum accepts claude and fake, rejects others', () => {
  withDir((dir) => {
    assert.equal(loadConfig({ workdir: dir, flags: { provider: 'fake' } }).provider, 'fake');
    assert.equal(loadConfig({ workdir: dir, flags: { provider: 'claude' } }).provider, 'claude');
    assert.throws(() => loadConfig({ workdir: dir, flags: { provider: 'gpt' } }), ConfigError);
  });
});

test('unreadable configFile is a ConfigError', () => {
  withDir((dir) => {
    assert.throws(() => loadConfig({ workdir: dir, configFile: join(dir, 'missing.json') }), ConfigError);
  });
});

test('invalid JSON in a config file is a ConfigError', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'harness.config.json'), '{ not json');
    assert.throws(() => loadConfig({ workdir: dir }), ConfigError);
  });
  withDir((dir) => {
    const f = join(dir, 'c.json');
    writeFileSync(f, '{"a":');
    assert.throws(() => loadConfig({ workdir: dir, configFile: f }), ConfigError);
  });
});

test('softRatio >= hardRatio is a ConfigError', () => {
  withDir((dir) => {
    assert.throws(() => loadConfig({ workdir: dir, flags: { budget: { softRatio: 0.9 } } }), ConfigError);
    assert.throws(() => loadConfig({ workdir: dir, flags: { budget: { softRatio: 0.95 } } }), ConfigError);
    assert.doesNotThrow(() => loadConfig({ workdir: dir, flags: { budget: { softRatio: 0.5 } } }));
  });
});

test('headroom rule: cap - floor(cap*hardRatio) >= maxToolResultTokens + 8000', () => {
  withDir((dir) => {
    // cap 280000: hard 252000, headroom 28000 == 20000 + 8000 -> accepted
    assert.doesNotThrow(() => loadConfig({ workdir: dir, flags: { budget: { cap: 280000 } } }));
    // cap 279990: hard 251991, headroom 27999 -> rejected
    assert.throws(() => loadConfig({ workdir: dir, flags: { budget: { cap: 279990 } } }), ConfigError);
    // cap 250000: headroom 25000 -> rejected
    assert.throws(() => loadConfig({ workdir: dir, flags: { budget: { cap: 250000 } } }), ConfigError);
  });
});

test('headroom rule follows maxToolResultTokens', () => {
  withDir((dir) => {
    // cap 100000, hard 90000, headroom 10000: needs maxToolResultTokens <= 2000
    assert.doesNotThrow(() =>
      loadConfig({ workdir: dir, flags: { budget: { cap: 100000, maxToolResultTokens: 2000, spillPreviewTokens: 500 } } }),
    );
    assert.throws(
      () => loadConfig({ workdir: dir, flags: { budget: { cap: 100000, maxToolResultTokens: 2001, spillPreviewTokens: 500 } } }),
      ConfigError,
    );
  });
});

test('headroom rule is checked on budget.cap only, not delegateCap', () => {
  withDir((dir) => {
    assert.doesNotThrow(() => loadConfig({ workdir: dir, flags: { budget: { delegateCap: 10000 } } }));
  });
});

test('logDir defaults to null and the default price table covers haiku, sonnet, opus', () => {
  withDir((dir) => {
    const c = loadConfig({ workdir: dir });
    assert.equal(c.logDir, null);
    assert.deepEqual(c.prices, {
      haiku: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 },
      sonnet: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
      opus: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
    });
  });
});

test('prices: overriding one field keeps the rest of the row; a new model key is accepted', () => {
  withDir((dir) => {
    const c = loadConfig({
      workdir: dir,
      flags: { prices: { opus: { input: 5 }, 'my-model': { input: 1, output: 2, cacheRead: 0.5, cacheWrite: 3 } } },
    });
    assert.deepEqual(c.prices.opus, { input: 5, output: 20, cacheRead: 0.2, cacheWrite: 5 });
    assert.deepEqual(c.prices.sonnet, { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 });
    assert.deepEqual(c.prices['my-model'], { input: 1, output: 2, cacheRead: 0.5, cacheWrite: 3 });
  });
});

test('prices: a negative price and an unknown price field are a ConfigError', () => {
  withDir((dir) => {
    assert.throws(() => loadConfig({ workdir: dir, flags: { prices: { opus: { input: -1 } } } }), ConfigError);
    assert.throws(() => loadConfig({ workdir: dir, flags: { prices: { opus: { bogus: 1 } } } }), ConfigError);
  });
});

test('logDir: empty string is a ConfigError; a string is accepted', () => {
  withDir((dir) => {
    assert.throws(() => loadConfig({ workdir: dir, flags: { logDir: '' } }), ConfigError);
    assert.equal(loadConfig({ workdir: dir, flags: { logDir: 'logs' } }).logDir, 'logs');
  });
});

test('runsDirFor: default, relative and absolute logDir; logDir wins over runsDir', () => {
  const wd = resolve('some', 'work');
  assert.equal(runsDirFor(DEFAULT_CONFIG, wd), resolve(wd, '.harness/runs'));
  assert.equal(runsDirFor({ ...DEFAULT_CONFIG, runsDir: 'out/runs' }, wd), resolve(wd, 'out/runs'));
  assert.equal(runsDirFor({ ...DEFAULT_CONFIG, logDir: 'logs' }, wd), resolve(wd, 'logs'));
  const abs = resolve('elsewhere', 'logs');
  assert.equal(runsDirFor({ ...DEFAULT_CONFIG, logDir: abs }, wd), abs);
  assert.equal(runsDirFor({ ...DEFAULT_CONFIG, runsDir: 'out/runs', logDir: abs }, wd), abs);
});

test('withDefaults parses a snapshot that lacks logDir and prices', () => {
  const { logDir: _l, prices: _p, ...old } = DEFAULT_CONFIG;
  const c = withDefaults(old);
  assert.equal(c.logDir, null);
  assert.deepEqual(c.prices, DEFAULT_CONFIG.prices);
  assert.deepEqual(c, DEFAULT_CONFIG);
  assert.throws(() => withDefaults({ budget: { cap: 'x' } }), ConfigError);
});

// ---------------------------------------------------------------- watchdog (ANT-87)

test('watchdog defaults', () => {
  withDir((dir) => {
    const c = loadConfig({ workdir: dir });
    assert.deepEqual(c.watchdog, {
      contextFraction: 0.8,
      windowSeconds: 300,
      windowTokens: 400000,
      stallSeconds: 600,
      frameRetries: 3,
      budgetUsd: null,
      budgetTokens: null,
      hardStop: false,
      tickSeconds: 15,
    });
  });
});

test('watchdog rejects a bad contextFraction, a non-positive window and unknown keys', () => {
  const w = DEFAULT_CONFIG.watchdog;
  for (const bad of [0, -0.1, 1.5]) {
    assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, watchdog: { ...w, contextFraction: bad } }).success, false, `contextFraction ${bad}`);
    assert.throws(() => withDefaults({ ...DEFAULT_CONFIG, watchdog: { ...w, contextFraction: bad } }), ConfigError);
  }
  assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, watchdog: { ...w, windowSeconds: 0 } }).success, false);
  assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, watchdog: { ...w, budgetUsd: 0 } }).success, false);
  assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, watchdog: { ...w, bogus: 1 } }).success, false);
});

test('watchdog thresholds accept null (rule disabled) and 1 for contextFraction', () => {
  const w = { ...DEFAULT_CONFIG.watchdog, contextFraction: 1, windowTokens: null, stallSeconds: null, frameRetries: null };
  const r = HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, watchdog: w });
  assert.equal(r.success, true);
});

test('withDefaults fills watchdog for a snapshot that lacks it', () => {
  const { watchdog: _w, ...old } = DEFAULT_CONFIG;
  const c = withDefaults(old);
  assert.deepEqual(c.watchdog, DEFAULT_CONFIG.watchdog);
});

test('loadConfig merges a partial watchdog from a config file', () => {
  withDir((dir) => {
    const file = join(dir, 'c.json');
    writeFileSync(file, JSON.stringify({ watchdog: { hardStop: true, budgetTokens: 5000 } }));
    const c = loadConfig({ workdir: dir, configFile: file });
    assert.equal(c.watchdog.hardStop, true);
    assert.equal(c.watchdog.budgetTokens, 5000);
    assert.equal(c.watchdog.contextFraction, 0.8);
  });
});

// ---------------------------------------------------------------- notify (ANT-85)

test('notify defaults: both channels off, 10 s command timeout', () => {
  withDir((dir) => {
    const c = loadConfig({ workdir: dir });
    assert.deepEqual(c.notify, { outbox: null, command: null, timeoutSeconds: 10 });
  });
});

test('notify accepts an outbox path, an argv command and a fractional timeout', () => {
  const n = { outbox: 'out.jsonl', command: ['sh', '-c', 'cat'], timeoutSeconds: 0.3 };
  assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, notify: n }).success, true);
});

test('notify rejects an unknown key, an empty command array, an empty outbox and a non-positive timeout', () => {
  const n = DEFAULT_CONFIG.notify;
  assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, notify: { ...n, bogus: 1 } }).success, false);
  assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, notify: { ...n, command: [] } }).success, false);
  assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, notify: { ...n, outbox: '' } }).success, false);
  assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, notify: { ...n, command: 'echo hi' } }).success, false);
  for (const bad of [0, -1]) {
    assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, notify: { ...n, timeoutSeconds: bad } }).success, false, `timeoutSeconds ${bad}`);
    assert.throws(() => withDefaults({ ...DEFAULT_CONFIG, notify: { ...n, timeoutSeconds: bad } }), ConfigError);
  }
});

test('withDefaults fills notify for a snapshot that lacks it', () => {
  const { notify: _n, ...old } = DEFAULT_CONFIG;
  const c = withDefaults(old);
  assert.deepEqual(c.notify, DEFAULT_CONFIG.notify);
});

test('loadConfig merges a partial notify from a config file', () => {
  withDir((dir) => {
    const file = join(dir, 'c.json');
    writeFileSync(file, JSON.stringify({ notify: { outbox: 'o.jsonl' } }));
    const c = loadConfig({ workdir: dir, configFile: file });
    assert.equal(c.notify.outbox, 'o.jsonl');
    assert.equal(c.notify.command, null);
    assert.equal(c.notify.timeoutSeconds, 10);
  });
});

// ---------------------------------------------------------------- judge (ANT-91)

test('judge defaults: autoAccept off, caps and guard patterns', () => {
  const j = DEFAULT_CONFIG.judge;
  assert.equal(j.autoAccept, false);
  assert.equal(j.checkTimeoutSeconds, 300);
  assert.equal(j.outputTailChars, 1500);
  assert.equal(j.diffStatMaxLines, 30);
  assert.equal(j.maxChecks, 8);
  assert.equal(j.shell, null);
  for (const p of ['**/test/**', '**/*.test.*', '**/*.spec.*', '**/package.json', '**/Makefile']) {
    assert.ok(j.guardPatterns.includes(p), p);
  }
});

test('withDefaults fills judge for a snapshot that lacks it', () => {
  const { judge: _j, ...old } = DEFAULT_CONFIG;
  assert.deepEqual(withDefaults(old).judge, DEFAULT_CONFIG.judge);
});

test('judge rejects an empty shell array, unknown keys and non-positive numbers', () => {
  const j = DEFAULT_CONFIG.judge;
  const ok = (judge: unknown) => HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, judge }).success;
  assert.equal(ok(j), true);
  assert.equal(ok({ ...j, shell: [] }), false);
  assert.equal(ok({ ...j, shell: ['sh', '-c'] }), true);
  assert.equal(ok({ ...j, bogus: 1 }), false);
  assert.equal(ok({ ...j, maxChecks: 0 }), false);
  assert.equal(ok({ ...j, checkTimeoutSeconds: 0 }), false);
  assert.equal(ok({ ...j, checkTimeoutSeconds: 0.5 }), true);
  assert.throws(() => withDefaults({ ...DEFAULT_CONFIG, judge: { ...j, shell: [] } }), ConfigError);
});

test('loadConfig merges a partial judge from a config file', () => {
  withDir((dir) => {
    const file = join(dir, 'c.json');
    writeFileSync(file, JSON.stringify({ judge: { autoAccept: true } }));
    const c = loadConfig({ workdir: dir, configFile: file });
    assert.equal(c.judge.autoAccept, true);
    assert.equal(c.judge.maxChecks, 8);
    assert.deepEqual(c.judge.guardPatterns, DEFAULT_CONFIG.judge.guardPatterns);
  });
});

// ---------------------------------------------------------------- lazy descent (ANT-92)

test('descent and stepHeadTurn defaults', () => {
  withDir((dir) => {
    const c = loadConfig({ workdir: dir });
    assert.deepEqual(c.descent, { mode: 'lazy', pushAtFraction: 0.45, steer: true });
    assert.equal(c.stepHeadTurn, false);
  });
});

test('descent and stepHeadTurn merge from flags', () => {
  withDir((dir) => {
    const c = loadConfig({ workdir: dir, flags: { descent: { mode: 'eager' }, stepHeadTurn: true } });
    assert.deepEqual(c.descent, { mode: 'eager', pushAtFraction: 0.45, steer: true });
    assert.equal(c.stepHeadTurn, true);
  });
});

test('descent rejects a bad mode, a fraction outside (0,1) and unknown keys', () => {
  withDir((dir) => {
    assert.throws(() => loadConfig({ workdir: dir, flags: { descent: { mode: 'sometimes' } } }), ConfigError);
    assert.throws(() => loadConfig({ workdir: dir, flags: { descent: { pushAtFraction: 0 } } }), ConfigError);
    assert.throws(() => loadConfig({ workdir: dir, flags: { descent: { pushAtFraction: 1 } } }), ConfigError);
    assert.throws(() => loadConfig({ workdir: dir, flags: { descent: { nope: 1 } } }), ConfigError);
    assert.throws(() => loadConfig({ workdir: dir, flags: { stepHeadTurn: 'yes' } }), ConfigError);
  });
});

test('withDefaults completes a snapshot that lacks descent and stepHeadTurn', () => {
  const { descent: _d, stepHeadTurn: _s, ...old } = DEFAULT_CONFIG;
  const c = withDefaults(old);
  assert.deepEqual(c.descent, { mode: 'lazy', pushAtFraction: 0.45, steer: true });
  assert.equal(c.stepHeadTurn, false);
});

// ---------------------------------------------------------------- charter mode (ANT-93)

test('charter default is auto', () => {
  withDir((dir) => {
    assert.deepEqual(loadConfig({ workdir: dir }).charter, { mode: 'auto' });
  });
});

test('charter.mode survey merges from flags', () => {
  withDir((dir) => {
    assert.deepEqual(loadConfig({ workdir: dir, flags: { charter: { mode: 'survey' } } }).charter, { mode: 'survey' });
  });
});

test('charter rejects a bad mode and unknown keys', () => {
  withDir((dir) => {
    assert.throws(() => loadConfig({ workdir: dir, flags: { charter: { mode: 'plan' } } }), ConfigError);
    assert.throws(() => loadConfig({ workdir: dir, flags: { charter: { nope: 1 } } }), ConfigError);
  });
});

test('withDefaults completes a snapshot that lacks charter', () => {
  const { charter: _c, ...old } = DEFAULT_CONFIG;
  assert.deepEqual(withDefaults(old).charter, { mode: 'auto' });
});

test('descent.steer defaults to true, merges from flags, rejects a non-boolean', () => {
  withDir((dir) => {
    assert.equal(loadConfig({ workdir: dir }).descent.steer, true);
    assert.equal(loadConfig({ workdir: dir, flags: { descent: { steer: false } } }).descent.steer, false);
    assert.throws(() => loadConfig({ workdir: dir, flags: { descent: { steer: 'no' } } }), ConfigError);
  });
});

test('withDefaults gives a snapshot whose descent lacks steer the default true', () => {
  const c = withDefaults({ ...DEFAULT_CONFIG, descent: { mode: 'eager', pushAtFraction: 0.3 } });
  assert.deepEqual(c.descent, { mode: 'eager', pushAtFraction: 0.3, steer: true });
});

test('delegation defaults: implementChars 12000, ingestChars 80000, steer false', () => {
  withDir((dir) => {
    assert.deepEqual(loadConfig({ workdir: dir }).delegation, { implementChars: 12000, ingestChars: 80000, steer: false });
    assert.deepEqual(DEFAULT_CONFIG.delegation, { implementChars: 12000, ingestChars: 80000, steer: false });
  });
});

test('delegation: thresholds accept positive integers and null; anything else is a ConfigError', () => {
  const d = DEFAULT_CONFIG.delegation;
  const ok = HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, delegation: { implementChars: null, ingestChars: 5, steer: false } });
  assert.equal(ok.success, true);
  for (const bad of [0, -1, 1.5, '10', true]) {
    assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, delegation: { ...d, implementChars: bad } }).success, false, `implementChars ${String(bad)}`);
    assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, delegation: { ...d, ingestChars: bad } }).success, false, `ingestChars ${String(bad)}`);
  }
  assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, delegation: { ...d, steer: 'yes' } }).success, false);
  assert.equal(HarnessConfigSchema.safeParse({ ...DEFAULT_CONFIG, delegation: { ...d, bogus: 1 } }).success, false);
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, delegation: { ...d, implementChars: 0 } }), ConfigError);
});

test('delegation: a config without the block gets the defaults; a partial block fills the rest', () => {
  const { delegation: _d, ...old } = DEFAULT_CONFIG;
  assert.deepEqual(withDefaults(old).delegation, DEFAULT_CONFIG.delegation);
  assert.deepEqual(withDefaults({ ...old, delegation: { ingestChars: null } }).delegation, { implementChars: 12000, ingestChars: null, steer: false });
});

// ---------------------------------------------------------------- openai provider (ANT-128)

test('provider openai is accepted; the default stays claude and adds no openai keys', () => {
  withDir((dir) => {
    assert.equal(loadConfig({ workdir: dir, flags: { provider: 'openai' } }).provider, 'openai');
    const c = loadConfig({ workdir: dir });
    assert.equal(c.provider, 'claude');
    assert.equal(c.openai, undefined);
    assert.equal(c.tiers.openai, undefined);
    assert.deepEqual(c, DEFAULT_CONFIG);
    assert.equal('openai' in DEFAULT_CONFIG, false);
    assert.equal('openai' in DEFAULT_CONFIG.tiers, false);
    for (const m of Object.keys(OPENAI_DEFAULT_PRICES)) assert.equal(m in DEFAULT_CONFIG.prices, false, m);
  });
});

test('OpenAI defaults: tiers, options and the price table', () => {
  assert.deepEqual(OPENAI_DEFAULT_TIERS, { small: 'gpt-6.1-terra', medium: 'gpt-6.2-sol', large: 'gpt-6.3-astra' });
  assert.deepEqual(OPENAI_DEFAULT_OPTIONS, { codexPath: null, networkAccess: false, reasoningEffort: null });
  assert.deepEqual(OPENAI_DEFAULT_PRICES, {
    'gpt-6.3-astra': { input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10 },
    'gpt-6.2-sol': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
    'gpt-6.1-terra': { input: 1, output: 5, cacheRead: 0.05, cacheWrite: 1.25 },
  });
});

test('loadConfig with provider openai fills tiers.openai, the openai options and the openai prices, keeping the claude ones', () => {
  withDir((dir) => {
    const c = loadConfig({ workdir: dir, flags: { provider: 'openai' } });
    assert.deepEqual(c.tiers.openai, OPENAI_DEFAULT_TIERS);
    assert.deepEqual(c.tiers.claude, DEFAULT_CONFIG.tiers.claude);
    assert.deepEqual(c.openai, OPENAI_DEFAULT_OPTIONS);
    for (const [m, p] of Object.entries(OPENAI_DEFAULT_PRICES)) assert.deepEqual(c.prices[m], p, m);
    for (const [m, p] of Object.entries(DEFAULT_CONFIG.prices)) assert.deepEqual(c.prices[m], p, m);
  });
});

test('applyProviderDefaults: only openai is filled; other providers are returned unchanged', () => {
  for (const provider of ['claude', 'fake']) {
    const c = { ...DEFAULT_CONFIG, provider } as unknown as Record<string, unknown>;
    const snapshot = JSON.stringify(c);
    assert.equal(applyProviderDefaults(c), c, provider);
    assert.equal(JSON.stringify(c), snapshot);
  }
  const o = applyProviderDefaults({ ...DEFAULT_CONFIG, provider: 'openai' } as unknown as Record<string, unknown>) as unknown as HarnessConfig;
  assert.deepEqual(o.tiers.openai, OPENAI_DEFAULT_TIERS);
  assert.deepEqual(o.openai, OPENAI_DEFAULT_OPTIONS);
  for (const m of Object.keys(OPENAI_DEFAULT_PRICES)) assert.ok(m in o.prices, m);
});

test('applyProviderDefaults keeps user overrides of tiers, options and price rows', () => {
  withDir((dir) => {
    const file = join(dir, 'c.json');
    const tiers = { small: 'my-small', medium: 'my-medium', large: 'my-large' };
    const sol = { input: 3, output: 11, cacheRead: 0.2, cacheWrite: 3 };
    writeFileSync(
      file,
      JSON.stringify({ provider: 'openai', tiers: { openai: tiers }, openai: { networkAccess: true }, prices: { 'gpt-6.2-sol': sol } }),
    );
    const c = loadConfig({ workdir: dir, configFile: file });
    assert.deepEqual(c.tiers.openai, tiers);
    assert.deepEqual(c.openai, { codexPath: null, networkAccess: true, reasoningEffort: null });
    assert.deepEqual(c.prices['gpt-6.2-sol'], sol);
    assert.deepEqual(c.prices['gpt-6.3-astra'], OPENAI_DEFAULT_PRICES['gpt-6.3-astra']);
  });
  const direct = applyProviderDefaults({
    ...DEFAULT_CONFIG,
    provider: 'openai',
    openai: { codexPath: '/usr/local/bin/codex', reasoningEffort: 'high' },
  } as unknown as Record<string, unknown>) as unknown as HarnessConfig;
  assert.deepEqual(direct.openai, { codexPath: '/usr/local/bin/codex', networkAccess: false, reasoningEffort: 'high' });
});

test('openai options and tiers.openai are strict', () => {
  withDir((dir) => {
    assert.throws(() => loadConfig({ workdir: dir, flags: { provider: 'openai', openai: { bogus: 1 } } }), ConfigError);
    assert.throws(() => loadConfig({ workdir: dir, flags: { provider: 'openai', openai: { reasoningEffort: '' } } }), ConfigError);
    assert.throws(() => loadConfig({ workdir: dir, flags: { provider: 'openai', openai: { networkAccess: 'yes' } } }), ConfigError);
    assert.throws(
      () => loadConfig({ workdir: dir, flags: { provider: 'openai', tiers: { openai: { small: 'a', medium: 'b', large: 'c', huge: 'd' } } } }),
      ConfigError,
    );
  });
});

test('tierModels: openai tiers for openai (defaults when absent), claude tiers otherwise', () => {
  assert.deepEqual(tierModels(DEFAULT_CONFIG), DEFAULT_CONFIG.tiers.claude);
  assert.deepEqual(tierModels({ ...DEFAULT_CONFIG, provider: 'fake' }), DEFAULT_CONFIG.tiers.claude);
  assert.deepEqual(tierModels(parseConfig({ ...DEFAULT_CONFIG, provider: 'openai' })), OPENAI_DEFAULT_TIERS);
  const custom = { small: 'x', medium: 'y', large: 'z' };
  assert.deepEqual(tierModels(parseConfig({ ...DEFAULT_CONFIG, provider: 'openai', tiers: { ...DEFAULT_CONFIG.tiers, openai: custom } })), custom);
});

test('withDefaults completes an openai snapshot that lacks tiers.openai, openai and the openai prices', () => {
  const c = withDefaults({ ...DEFAULT_CONFIG, provider: 'openai' });
  assert.equal(c.provider, 'openai');
  assert.deepEqual(c.tiers.openai, OPENAI_DEFAULT_TIERS);
  assert.deepEqual(c.openai, OPENAI_DEFAULT_OPTIONS);
  for (const [m, p] of Object.entries(OPENAI_DEFAULT_PRICES)) assert.deepEqual(c.prices[m], p, m);
  assert.deepEqual(tierModels(c), OPENAI_DEFAULT_TIERS);
  assert.deepEqual(withDefaults(DEFAULT_CONFIG), DEFAULT_CONFIG);
});

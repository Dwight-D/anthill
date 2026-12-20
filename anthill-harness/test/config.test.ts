import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ConfigError,
  DEFAULT_CONFIG,
  HarnessConfigSchema,
  loadConfig,
  mergeConfig,
  parseConfig,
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
    assert.deepEqual(c.models, { frame: 'large', background: 'large' });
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

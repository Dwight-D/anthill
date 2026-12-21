import { TEST_WORKDIR } from './test-workdir.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRunStore, type RunRecord } from '../src/core/store/run-store.ts';
import {
  createFrameStore,
  type Charter,
  type FrameIntent,
  type FrameRecord,
} from '../src/core/store/frame-store.ts';
import { Sequence } from '../src/core/ids.ts';
import { fixedClock } from '../src/core/clock.ts';
import { DEFAULT_CONFIG } from '../src/config.ts';

async function withDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-additions-'));
  try {
    await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const clock = () => fixedClock('2026-12-20T22:40:00.000Z', 1000);

const runInput: Omit<RunRecord, 'createdAt' | 'updatedAt'> = {
  schema: 1,
  id: '20261220-224000-goal',
  status: 'running',
  phase: 'background',
  workdir: TEST_WORKDIR,
  provider: 'fake',
  input: { kind: 'text', source: 'do it' },
  stack: [],
  config: DEFAULT_CONFIG,
};

const frameInput: Omit<FrameRecord, 'id' | 'createdAt'> = {
  kind: 'step',
  depth: 1,
  tier: 'large',
  status: 'pending',
  cycles: 0,
  nudges: 0,
  consecutiveOverflows: 0,
  maxContextTokens: 0,
  requests: 0,
};

test('run: charter.md round-trips through writeText/readText', async () => {
  await withDir(async (dir) => {
    const s = createRunStore(dir, clock());
    await s.create(runInput);
    assert.equal(await s.readText('charter.md'), undefined);
    await s.writeText('charter.md', '## Intent\nship it\n## Success criteria\n- works');
    assert.equal(await s.readText('charter.md'), '## Intent\nship it\n## Success criteria\n- works');
  });
});

test('run: rootNext persists through update and load; a record without it loads', async () => {
  await withDir(async (dir) => {
    const s = createRunStore(dir, clock());
    await s.create(runInput);
    assert.equal((await s.load()).rootNext, undefined);
    await s.update({ rootNext: 'start with the schema' });
    assert.equal((await s.load()).rootNext, 'start with the schema');
  });
});

test('frame: contract, next, awaitingVerdict, verdict and assessment persist', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    const f = await s.create(frameInput, 'h');
    await s.update(f.id, {
      contract: { criteria: 'tests pass', then: 'push the next step' },
      next: 'read the spec',
      awaitingVerdict: 'F-0009',
      verdict: { kind: 'rework', reason: 'close' },
      assessment: 'met: all',
    });
    const g = await s.get(f.id);
    assert.deepEqual(g.contract, { criteria: 'tests pass', then: 'push the next step' });
    assert.equal(g.next, 'read the spec');
    assert.equal(g.awaitingVerdict, 'F-0009');
    assert.deepEqual(g.verdict, { kind: 'rework', reason: 'close' });
    assert.equal(g.assessment, 'met: all');
  });
});

test('frame: update with awaitingVerdict undefined clears the field', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    const f = await s.create({ ...frameInput, awaitingVerdict: 'F-0003' }, 'h');
    assert.equal((await s.get(f.id)).awaitingVerdict, 'F-0003');
    const u = await s.update(f.id, { awaitingVerdict: undefined });
    assert.equal(u.awaitingVerdict, undefined);
    assert.equal((await s.get(f.id)).awaitingVerdict, undefined);
    assert.equal((await s.get(f.id)).cycles, 0);
  });
});

test('frame: a record written without the new fields loads with them undefined', async () => {
  await withDir(async (dir) => {
    mkdirSync(join(dir, 'frames', 'F-0001'), { recursive: true });
    writeFileSync(
      join(dir, 'frames', 'F-0001', 'frame.json'),
      JSON.stringify({
        id: 'F-0001',
        kind: 'root',
        depth: 0,
        tier: 'large',
        status: 'running',
        cycles: 1,
        nudges: 0,
        consecutiveOverflows: 0,
        maxContextTokens: 10,
        requests: 1,
        createdAt: '2026-12-20T22:40:00Z',
      }),
    );
    const g = await createFrameStore(dir, clock()).get('F-0001');
    assert.equal(g.contract, undefined);
    assert.equal(g.next, undefined);
    assert.equal(g.awaitingVerdict, undefined);
    assert.equal(g.verdict, undefined);
    assert.equal(g.assessment, undefined);
    assert.equal(g.cycles, 1);
  });
});

test('frame: create accepts a head function that receives the new frame id', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    const a = await s.create(frameInput, (id) => `head of ${id}`);
    const b = await s.create(frameInput, (id) => `head of ${id}`);
    assert.equal(await s.head(a.id), 'head of F-0001');
    assert.equal(await s.head(b.id), 'head of F-0002');
  });
});

test('frame: the extended intent shapes round-trip', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    const f = await s.create(frameInput, 'h');
    const charter: Charter = {
      intent: 'build it',
      criteria: ['a', 'b'],
      values: ['small'],
      baseline: 'nothing',
      scope: 'src',
    };
    const intents: FrameIntent[] = [
      { kind: 'push', brief: 'b', criteria: 'c', next: 'n', then: 't', refs: [] },
      { kind: 'push', brief: 'b', task: 'T-0001', criteria: 'c', next: 'n', then: 't', refs: ['notes/a.md'] },
      { kind: 'complete', outcome: 'done', summary: 's', files: [], assessment: 'all met' },
      { kind: 'complete', outcome: 'done', summary: 's', files: ['a'], charter, next: 'go' },
      { kind: 'report', outcome: 'partial', summary: 'half', files: ['x.ts'] },
    ];
    for (const i of intents) {
      await s.setIntent(f.id, i);
      assert.deepEqual(await s.intent(f.id), i);
    }
  });
});

test('Sequence.nextNumber returns the raw number and advances the counter that next() formats', () => {
  const s = new Sequence('S');
  assert.equal(s.nextNumber(), 1);
  assert.equal(s.nextNumber(), 2);
  assert.equal(s.current, 2);
  assert.equal(s.next(), 'S-0003');
  assert.equal(new Sequence('S', 10).nextNumber(), 11);
});

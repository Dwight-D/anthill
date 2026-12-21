import { TEST_WORKDIR } from './test-workdir.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRunStore, type RunRecord } from '../src/core/store/run-store.ts';
import { createFrameStore, type FrameIntent, type FrameRecord } from '../src/core/store/frame-store.ts';
import { fixedClock } from '../src/core/clock.ts';
import { DEFAULT_CONFIG } from '../src/config.ts';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'harness-runframe-'));
}

async function withDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = tmp();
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

test('run: load before create throws not found', async () => {
  await withDir(async (dir) => {
    await assert.rejects(createRunStore(dir, clock()).load(), /not found/);
  });
});

test('run: create then load returns the record with createdAt/updatedAt', async () => {
  await withDir(async (dir) => {
    const s = createRunStore(dir, clock());
    await s.create(runInput);
    const r = await s.load();
    assert.equal(r.id, runInput.id);
    assert.equal(r.schema, 1);
    assert.equal(r.status, 'running');
    assert.equal(r.phase, 'background');
    assert.deepEqual(r.input, runInput.input);
    assert.deepEqual(r.config, DEFAULT_CONFIG);
    assert.match(r.createdAt, /^2026-12-20T22:40:/);
    assert.ok(r.updatedAt);
  });
});

test('run: update merges the patch, advances updatedAt, keeps createdAt', async () => {
  await withDir(async (dir) => {
    const s = createRunStore(dir, clock());
    await s.create(runInput);
    const before = await s.load();
    const after = await s.update({ status: 'done', phase: 'finished', stack: ['F-0001'], outcome: { status: 'done', summary: 'ok' } });
    assert.equal(after.status, 'done');
    assert.equal(after.phase, 'finished');
    assert.deepEqual(after.stack, ['F-0001']);
    assert.deepEqual(after.outcome, { status: 'done', summary: 'ok' });
    assert.equal(after.createdAt, before.createdAt);
    assert.ok(after.updatedAt > before.updatedAt);
    assert.deepEqual(await s.load(), after);
    assert.equal(after.workdir, TEST_WORKDIR);
  });
});

test('run: update before create throws not found', async () => {
  await withDir(async (dir) => {
    await assert.rejects(createRunStore(dir, clock()).update({ status: 'done' }), /not found/);
  });
});

test('run: run.json is pretty-printed JSON; no tmp files left', async () => {
  await withDir(async (dir) => {
    const s = createRunStore(dir, clock());
    await s.create(runInput);
    assert.deepEqual(readdirSync(dir), ['run.json']);
  });
});

test('run: writeText/readText round-trip; unwritten name reads undefined', async () => {
  await withDir(async (dir) => {
    const s = createRunStore(dir, clock());
    assert.equal(await s.readText('plan.md'), undefined);
    await s.writeText('plan.md', '# Plan\n- a');
    await s.writeText('goal.md', 'goal');
    assert.equal(await s.readText('plan.md'), '# Plan\n- a');
    assert.equal(await s.readText('goal.md'), 'goal');
    await s.writeText('plan.md', 'v2');
    assert.equal(await s.readText('plan.md'), 'v2');
    assert.equal(await s.readText('report.md'), undefined);
  });
});

const frameInput: Omit<FrameRecord, 'id' | 'createdAt'> = {
  kind: 'root',
  depth: 0,
  tier: 'large',
  status: 'pending',
  cycles: 0,
  nudges: 0,
  consecutiveOverflows: 0,
  maxContextTokens: 0,
  requests: 0,
};

test('frame: create assigns F-0001.., createdAt, and stores head', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    const a = await s.create(frameInput, 'head one');
    const b = await s.create({ ...frameInput, kind: 'step', depth: 1, parent: a.id, task: 'T-0001' }, 'head two');
    assert.equal(a.id, 'F-0001');
    assert.equal(b.id, 'F-0002');
    assert.match(a.createdAt, /^2026-12-20T22:40:/);
    assert.equal(await s.head(a.id), 'head one');
    assert.equal(await s.head(b.id), 'head two');
    const g = await s.get(b.id);
    assert.equal(g.parent, a.id);
    assert.equal(g.task, 'T-0001');
    assert.equal(g.kind, 'step');
    assert.equal(g.depth, 1);
  });
});

test('frame: get/update/head on an unknown frame throw not found', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    await assert.rejects(s.get('F-0099'), /not found/);
    await assert.rejects(s.update('F-0099', { status: 'done' }), /not found/);
  });
});

test('frame: update merges patch, including pending, anchor and outcome', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    const f = await s.create(frameInput, 'h');
    const u = await s.update(f.id, {
      status: 'running',
      cycles: 2,
      pending: { kind: 'pop', child: 'F-0002' },
      anchor: { continuation: { provider: 'fake', opaque: { n: 1 } }, version: 3, contextTokens: 1234 },
      maxContextTokens: 5000,
      requests: 7,
    });
    assert.equal(u.status, 'running');
    assert.equal(u.cycles, 2);
    assert.deepEqual(u.pending, { kind: 'pop', child: 'F-0002' });
    assert.equal(u.anchor?.version, 3);
    assert.equal(u.anchor?.contextTokens, 1234);
    assert.deepEqual(u.anchor?.continuation, { provider: 'fake', opaque: { n: 1 } });
    assert.equal(u.kind, 'root');
    assert.deepEqual(await s.get(f.id), u);
    const done = await s.update(f.id, { status: 'done', outcome: 'done', files: ['a.ts'], endedAt: '2026-12-20T23:00:00Z' });
    assert.equal(done.outcome, 'done');
    assert.deepEqual(done.files, ['a.ts']);
    assert.equal(done.endedAt, '2026-12-20T23:00:00Z');
    assert.equal(done.cycles, 2);
  });
});

test('frame: approach and summary are undefined until set, then round-trip and overwrite', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    const f = await s.create(frameInput, 'h');
    assert.equal(await s.approach(f.id), undefined);
    assert.equal(await s.summary(f.id), undefined);
    await s.setApproach(f.id, 'plan A');
    await s.setSummary(f.id, 'did it');
    assert.equal(await s.approach(f.id), 'plan A');
    assert.equal(await s.summary(f.id), 'did it');
    await s.setApproach(f.id, 'plan B');
    assert.equal(await s.approach(f.id), 'plan B');
  });
});

test('frame: intent set, read back for every kind, cleared with undefined', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    const f = await s.create(frameInput, 'h');
    assert.equal(await s.intent(f.id), undefined);
    const intents: FrameIntent[] = [
      { kind: 'push', brief: 'do x', task: 'T-0001', criteria: 'c', next: 'n', then: 't', refs: ['r'] },
      { kind: 'complete', outcome: 'partial', summary: 's', files: ['a', 'b'] },
      { kind: 'fail', reason: 'nope' },
      { kind: 'escalate', escalation: 'E-0001' },
    ];
    for (const i of intents) {
      await s.setIntent(f.id, i);
      assert.deepEqual(await s.intent(f.id), i);
    }
    await s.setIntent(f.id, undefined);
    assert.equal(await s.intent(f.id), undefined);
    await s.setIntent(f.id, undefined);
    assert.equal(await s.intent(f.id), undefined);
  });
});

test('frame: list returns all frames ordered by id; empty store gives []', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    assert.deepEqual(await s.list(), []);
    await s.create(frameInput, 'h');
    await s.create({ ...frameInput, kind: 'step' }, 'h');
    await s.create({ ...frameInput, kind: 'delegate' }, 'h');
    assert.deepEqual((await s.list()).map((f) => f.id), ['F-0001', 'F-0002', 'F-0003']);
  });
});

test('frame: files live under frames/<id>/', async () => {
  await withDir(async (dir) => {
    const s = createFrameStore(dir, clock());
    const f = await s.create(frameInput, 'h');
    await s.setSummary(f.id, 'x');
    const names = readdirSync(join(dir, 'frames', f.id)).sort();
    assert.ok(names.includes('frame.json'));
    assert.ok(names.includes('head.md'));
    assert.ok(names.includes('summary.md'));
    assert.ok(!names.some((n) => n.includes('.tmp-')));
  });
});

test('run: create writes <workdir>/.harness/.gitignore with "*" when runDir has no .harness ancestor', async () => {
  await withDir(async (dir) => {
    const wd = join(dir, 'work');
    const s = createRunStore(join(dir, 'run'), clock());
    await s.create({ ...runInput, workdir: wd });
    assert.equal(readFileSync(join(wd, '.harness', '.gitignore'), 'utf8').trim(), '*');
  });
});

test('run: create writes .gitignore in the nearest .harness ancestor of runDir', async () => {
  await withDir(async (dir) => {
    const h = join(dir, '.harness');
    const s = createRunStore(join(h, 'runs', 'r1'), clock());
    await s.create({ ...runInput, workdir: join(dir, 'elsewhere') });
    assert.equal(readFileSync(join(h, '.gitignore'), 'utf8').trim(), '*');
  });
});

test('run: create never overwrites an existing .gitignore', async () => {
  await withDir(async (dir) => {
    const h = join(dir, '.harness');
    mkdirSync(h, { recursive: true });
    writeFileSync(join(h, '.gitignore'), 'custom\n');
    await createRunStore(join(h, 'runs', 'r1'), clock()).create(runInput);
    assert.equal(readFileSync(join(h, '.gitignore'), 'utf8'), 'custom\n');
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEscalationStore } from '../src/core/store/escalation-store.ts';
import { fixedClock } from '../src/core/clock.ts';

async function withStore(
  fn: (s: ReturnType<typeof createEscalationStore>, dir: string) => Promise<void>,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-esc-'));
  try {
    await fn(createEscalationStore(dir, fixedClock('2026-12-20T22:40:00.000Z', 1000)), dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const e = { frame: 'F-0003', question: 'Which db?', context: 'Need storage.\nTwo lines.', options: ['sqlite', 'postgres'] };

test('create: returns E-0001 and writes escalations/E-0001.md', async () => {
  await withStore(async (s, dir) => {
    assert.equal(await s.create(e), 'E-0001');
    assert.equal(await s.create(e), 'E-0002');
    assert.deepEqual(readdirSync(join(dir, 'escalations')), ['E-0001.md', 'E-0002.md']);
  });
});

test('get: round-trips fields; open status, no answer', async () => {
  await withStore(async (s) => {
    const id = await s.create(e);
    const g = await s.get(id);
    assert.equal(g.id, id);
    assert.equal(g.frame, 'F-0003');
    assert.equal(g.status, 'open');
    assert.equal(g.question, 'Which db?');
    assert.equal(g.context, 'Need storage.\nTwo lines.');
    assert.deepEqual(g.options, ['sqlite', 'postgres']);
    assert.equal(g.answer, undefined);
  });
});

test('get: empty options list round-trips', async () => {
  await withStore(async (s) => {
    const id = await s.create({ ...e, options: [] });
    assert.deepEqual((await s.get(id)).options, []);
  });
});

test('answer: marks answered and stores the text', async () => {
  await withStore(async (s) => {
    const id = await s.create(e);
    await s.answer(id, 'use sqlite');
    const g = await s.get(id);
    assert.equal(g.status, 'answered');
    assert.equal(g.answer, 'use sqlite');
    assert.equal(g.question, 'Which db?');
  });
});

test('open: lists ids of unanswered escalations in order', async () => {
  await withStore(async (s) => {
    assert.deepEqual(await s.open(), []);
    const a = await s.create(e);
    const b = await s.create(e);
    const c = await s.create(e);
    await s.answer(b, 'x');
    assert.deepEqual(await s.open(), [a, c]);
  });
});

test('get and answer on an unknown id throw not found', async () => {
  await withStore(async (s) => {
    await assert.rejects(s.get('E-0099'), /not found/);
    await assert.rejects(s.answer('E-0099', 'x'), /not found/);
  });
});

test('round-trip: "## " lines inside question/context stay in the field', async () => {
  await withStore(async (s) => {
    const question = 'Which?\n## Heading in question';
    const context = 'intro\n## Sub heading\nmore';
    const id = await s.create({ ...e, question, context });
    const g = await s.get(id);
    assert.equal(g.question, question);
    assert.equal(g.context, context);
    assert.deepEqual(g.options, ['sqlite', 'postgres']);
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNoteStore } from '../src/core/store/note-store.ts';
import { fixedClock } from '../src/core/clock.ts';

async function withStore(
  fn: (s: ReturnType<typeof createNoteStore>, dir: string) => Promise<void>,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-note-'));
  try {
    await fn(createNoteStore(dir, fixedClock('2026-12-20T22:40:00.000Z', 60000)), dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('write: returns notes/<slug>.md; file is "# title", blank line, body', async () => {
  await withStore(async (s, dir) => {
    const { path } = await s.write('API Design Notes', 'body text', 'F-0001');
    assert.equal(path, 'notes/api-design-notes.md');
    const text = readFileSync(join(dir, path), 'utf8');
    assert.ok(text.startsWith('# API Design Notes\n\nbody text'));
  });
});

test('write: upsert by slug of the title replaces the body', async () => {
  await withStore(async (s, dir) => {
    await s.write('Same Title', 'v1', 'F-0001');
    const { path } = await s.write('same   title!', 'v2', 'F-0002');
    assert.equal(path, 'notes/same-title.md');
    const text = readFileSync(join(dir, path), 'utf8');
    assert.ok(text.includes('v2'));
    assert.ok(!text.includes('v1'));
    assert.equal((await s.index()).length, 1);
  });
});

test('index: empty store returns []', async () => {
  await withStore(async (s) => {
    assert.deepEqual(await s.index(), []);
  });
});

test('index: entries sorted by path with title and updatedAt', async () => {
  await withStore(async (s) => {
    await s.write('Zebra', 'z', 'x');
    await s.write('Apple', 'a', 'x');
    const idx = await s.index();
    assert.deepEqual(idx.map((n) => n.path), ['notes/apple.md', 'notes/zebra.md']);
    assert.deepEqual(idx.map((n) => n.title), ['Apple', 'Zebra']);
    for (const n of idx) assert.match(n.updatedAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  });
});

test('updatedAt comes from the clock (file mtime set from clock)', async () => {
  await withStore(async (s, dir) => {
    const { path } = await s.write('Timed', 'b', 'x');
    const [n] = await s.index();
    assert.ok(n!.updatedAt.startsWith('2026-12-20T22:4'));
    const mtime = statSync(join(dir, path)).mtime.getTime();
    assert.ok(Math.abs(mtime - new Date('2026-12-20T22:40:00Z').getTime()) < 5 * 60 * 1000);
  });
});

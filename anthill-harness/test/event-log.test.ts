import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEventLog } from '../src/core/store/event-log.ts';
import { fixedClock } from '../src/core/clock.ts';

async function withLog(
  fn: (l: ReturnType<typeof createEventLog>, dir: string) => Promise<void>,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-events-'));
  try {
    await fn(createEventLog(dir, fixedClock('2026-12-20T22:40:00.000Z', 1000)), dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('read: empty when no events file exists', async () => {
  await withLog(async (l) => {
    assert.deepEqual(await l.read(), []);
  });
});

test('append: one JSON line per event with ts added', async () => {
  await withLog(async (l, dir) => {
    await l.append({ type: 'run_start', input: 'goal', workdir: '/w', provider: 'fake' });
    await l.append({ type: 'frame_start', frame: 'F-0001', kind: 'root' });
    const lines = readFileSync(join(dir, 'events.jsonl'), 'utf8').trimEnd().split('\n');
    assert.equal(lines.length, 2);
    const first = JSON.parse(lines[0]!);
    assert.equal(first.type, 'run_start');
    assert.equal(first.input, 'goal');
    assert.match(first.ts, /^2026-12-20T22:40:00/);
    const second = JSON.parse(lines[1]!);
    assert.equal(second.frame, 'F-0001');
    assert.notEqual(second.ts, first.ts);
  });
});

test('read: returns events in append order', async () => {
  await withLog(async (l) => {
    for (const t of ['a', 'b', 'c']) await l.append({ type: t });
    assert.deepEqual((await l.read()).map((e) => e.type), ['a', 'b', 'c']);
  });
});

test('read: filters by frame and by types', async () => {
  await withLog(async (l) => {
    await l.append({ type: 'usage', frame: 'F-0001' });
    await l.append({ type: 'push', frame: 'F-0001', child: 'F-0002' });
    await l.append({ type: 'usage', frame: 'F-0002' });
    await l.append({ type: 'run_end' });
    assert.equal((await l.read({ frame: 'F-0001' })).length, 2);
    assert.deepEqual((await l.read({ types: ['usage'] })).map((e) => e.frame), ['F-0001', 'F-0002']);
    const both = await l.read({ frame: 'F-0002', types: ['usage', 'push'] });
    assert.equal(both.length, 1);
    assert.equal(both[0]!.type, 'usage');
    assert.deepEqual(await l.read({ types: ['nonexistent'] }), []);
  });
});

test('append: concurrent appends all land as intact lines', async () => {
  await withLog(async (l) => {
    await Promise.all(Array.from({ length: 20 }, (_, i) => l.append({ type: 'n', i })));
    const evs = await l.read();
    assert.equal(evs.length, 20);
    assert.deepEqual(new Set(evs.map((e) => e.i)).size, 20);
  });
});

test('read: skips a truncated line and keeps the rest', async () => {
  await withLog(async (l, dir) => {
    await l.append({ type: 'a' });
    await l.append({ type: 'b' });
    appendFileSync(join(dir, 'events.jsonl'), '{"type":"c","ts":"2026-12-2');
    assert.deepEqual((await l.read()).map((e) => e.type), ['a', 'b']);
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  RunLock,
  RunLockHeld,
  atomicWrite,
  formatFrontmatter,
  nextSequence,
  parseFrontmatter,
  readFrontmatter,
  readTextIfExists,
  splitSections,
  serialized,
  writeFrontmatter,
} from '../src/core/fsutil.ts';
import { fixedClock } from '../src/core/clock.ts';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'harness-fsutil-'));
}

async function withDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = tmp();
  try {
    await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('atomicWrite: writes content, creates parent dirs, leaves no tmp file', async () => {
  await withDir(async (dir) => {
    const f = join(dir, 'a', 'b', 'x.txt');
    await atomicWrite(f, 'hello');
    assert.equal(readFileSync(f, 'utf8'), 'hello');
    await atomicWrite(f, 'again');
    assert.equal(readFileSync(f, 'utf8'), 'again');
    assert.deepEqual(readdirSync(join(dir, 'a', 'b')), ['x.txt']);
  });
});

test('readTextIfExists: undefined for a missing file, text otherwise', async () => {
  await withDir(async (dir) => {
    assert.equal(await readTextIfExists(join(dir, 'nope.txt')), undefined);
    writeFileSync(join(dir, 'y.txt'), 'yo');
    assert.equal(await readTextIfExists(join(dir, 'y.txt')), 'yo');
  });
});

test('frontmatter: format then parse round-trips data and body', () => {
  const data = { id: 'T-0001', title: 'Add: budget', order: 3, nested: false };
  const text = formatFrontmatter(data, '## Description\nbody text\n');
  assert.ok(text.startsWith('---\n'));
  const parsed = parseFrontmatter(text);
  assert.equal(parsed.data.id, 'T-0001');
  assert.equal(parsed.data.title, 'Add: budget');
  assert.equal(parsed.data.order, 3);
  assert.equal(parsed.data.nested, false);
  assert.ok(parsed.body.includes('## Description\nbody text'));
});

test('frontmatter: empty YAML values read as absent', () => {
  const parsed = parseFrontmatter('---\nid: T-0001\ncommit:\nclosed-at:\n---\n\nbody\n');
  assert.equal(parsed.data.id, 'T-0001');
  assert.ok(parsed.data.commit === undefined || parsed.data.commit === null);
  assert.ok(parsed.data['closed-at'] === undefined || parsed.data['closed-at'] === null);
});

test('frontmatter: writeFrontmatter / readFrontmatter round-trip through a file', async () => {
  await withDir(async (dir) => {
    const f = join(dir, 'doc.md');
    await writeFrontmatter(f, { id: 'E-0001', status: 'open' }, 'the body');
    const r = await readFrontmatter(f);
    assert.equal(r.data.id, 'E-0001');
    assert.equal(r.data.status, 'open');
    assert.ok(r.body.includes('the body'));
  });
});

test('serialized: same key runs sections one after another', async () => {
  const order: string[] = [];
  const a = serialized('k', async () => {
    order.push('a-start');
    await new Promise((r) => setTimeout(r, 30));
    order.push('a-end');
  });
  const b = serialized('k', async () => {
    order.push('b-start');
    order.push('b-end');
  });
  await Promise.all([a, b]);
  assert.deepEqual(order, ['a-start', 'a-end', 'b-start', 'b-end']);
});

test('serialized: returns the section result and survives a rejected section', async () => {
  await assert.rejects(serialized('k2', async () => Promise.reject(new Error('boom'))), /boom/);
  assert.equal(await serialized('k2', async () => 42), 42);
});

test('nextSequence: increments per key, formats ids, persists in sequences.json', async () => {
  await withDir(async (dir) => {
    assert.equal((await nextSequence(dir, 'F', 'F')).id, 'F-0001');
    const second = await nextSequence(dir, 'F', 'F');
    assert.equal(second.n, 2);
    assert.equal(second.id, 'F-0002');
    assert.equal((await nextSequence(dir, 'T', 'T')).id, 'T-0001');
    const seq = JSON.parse(readFileSync(join(dir, 'sequences.json'), 'utf8'));
    assert.equal(seq.F, 2);
    assert.equal(seq.T, 1);
  });
});

test('nextSequence: concurrent callers get distinct numbers', async () => {
  await withDir(async (dir) => {
    const ids = await Promise.all(Array.from({ length: 10 }, () => nextSequence(dir, 'T', 'T')));
    assert.equal(new Set(ids.map((i) => i.n)).size, 10);
  });
});

test('RunLock: acquire writes pid, host, startedAt; release removes it', async () => {
  await withDir(async (dir) => {
    const lock = await RunLock.acquire(dir, fixedClock('2026-12-20T22:40:00.000Z'));
    const info = await RunLock.read(dir);
    assert.ok(info);
    assert.equal(info.pid, process.pid);
    assert.equal(info.host, hostname());
    assert.ok(info.startedAt.startsWith('2026-12-20T22:40:00'));
    assert.equal(lock.staleReplaced, undefined);
    await lock.release();
    assert.equal(await RunLock.read(dir), undefined);
    assert.ok(!existsSync(join(dir, 'run.lock')));
  });
});

test('RunLock: a live holder on this host blocks a second acquire', async () => {
  await withDir(async (dir) => {
    const lock = await RunLock.acquire(dir, fixedClock());
    await assert.rejects(RunLock.acquire(dir, fixedClock()), RunLockHeld);
    await lock.release();
    const again = await RunLock.acquire(dir, fixedClock());
    await again.release();
  });
});

test('RunLock: stale lock (dead pid, same host) is replaced and reported', async () => {
  await withDir(async (dir) => {
    writeFileSync(
      join(dir, 'run.lock'),
      JSON.stringify({ pid: 2147483646, host: hostname(), startedAt: '2026-01-01T00:00:00Z' }),
    );
    const lock = await RunLock.acquire(dir, fixedClock());
    assert.ok(lock.staleReplaced);
    assert.equal(lock.staleReplaced.pid, 2147483646);
    assert.equal((await RunLock.read(dir))?.pid, process.pid);
    await lock.release();
  });
});

test('RunLock: a lock from another host throws RunLockHeld', async () => {
  await withDir(async (dir) => {
    writeFileSync(
      join(dir, 'run.lock'),
      JSON.stringify({ pid: 2147483646, host: 'some-other-host-xyz', startedAt: '2026-01-01T00:00:00Z' }),
    );
    await assert.rejects(RunLock.acquire(dir, fixedClock()), RunLockHeld);
  });
});

test('RunLock.read: undefined when no lock exists', async () => {
  await withDir(async (dir) => {
    assert.equal(await RunLock.read(dir), undefined);
  });
});

test('splitSections: only known headings start a section; other "## " lines stay in content', () => {
  const body = '## A\none\n## Other\ntwo\n\n## B\nthree\n';
  const s = splitSections(body, ['A', 'B']);
  assert.deepEqual(Object.keys(s).sort(), ['A', 'B']);
  assert.match(s['A']!, /one\n## Other\ntwo/);
  assert.match(s['B']!, /three/);
});

test('splitSections: a line equal to a known heading starts a section', () => {
  const s = splitSections('## Log\nx\n', ['Log']);
  assert.match(s['Log']!, /x/);
});

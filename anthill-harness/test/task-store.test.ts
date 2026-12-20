import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { createTaskStore } from '../src/core/store/task-store.ts';
import { fixedClock } from '../src/core/clock.ts';

async function withStore(
  fn: (s: ReturnType<typeof createTaskStore>, dir: string) => Promise<void>,
  stepMs = 1000,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-task-'));
  try {
    await fn(createTaskStore(dir, fixedClock('2026-12-20T22:40:00.000Z', stepMs)), dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const base = { title: 'Add budget command', summary: 'sum', description: 'desc', acceptance: 'acc' };

test('create: assigns T-0001, defaults, file tasks/T-0001-<slug>.md, Log line', async () => {
  await withStore(async (s, dir) => {
    const t = await s.create(base, 'F-0004');
    assert.equal(t.id, 'T-0001');
    assert.equal(t.title, 'Add budget command');
    assert.equal(t.status, 'new');
    assert.equal(t.priority, 'normal');
    assert.equal(t.description, 'desc');
    assert.equal(t.acceptance, 'acc');
    assert.ok(t.createdAt.startsWith('2026-12-20T22:40:'));
    assert.equal(t.closedAt, undefined);
    assert.equal(t.commit, undefined);
    assert.equal(t.log.length, 1);
    assert.match(t.log[0]!, /new by F-0004/);
    assert.deepEqual(readdirSync(join(dir, 'tasks')), ['T-0001-add-budget-command.md']);
  });
});

test('create: ids increment', async () => {
  await withStore(async (s) => {
    assert.equal((await s.create(base, 'a')).id, 'T-0001');
    assert.equal((await s.create(base, 'a')).id, 'T-0002');
  });
});

test('get: returns what create stored; unknown id throws not found', async () => {
  await withStore(async (s) => {
    const t = await s.create({ ...base, priority: 'high', order: 5, parent: 'T-0009' }, 'a');
    const g = await s.get(t.id);
    assert.equal(g.priority, 'high');
    assert.equal(g.order, 5);
    assert.equal(g.parent, 'T-0009');
    assert.equal(g.summary, 'sum');
    await assert.rejects(s.get('T-0099'), /not found/);
  });
});

test('update: status change appends a Log line "<ts> <status> by <by>"', async () => {
  await withStore(async (s) => {
    const t = await s.create(base, 'F-0001');
    const u = await s.update(t.id, { status: 'in-progress' }, 'F-0007');
    assert.equal(u.status, 'in-progress');
    assert.equal(u.log.length, 2);
    assert.match(u.log[1]!, /^\S*\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ in-progress by F-0007$/);
    assert.equal(u.closedAt, undefined);
  });
});

test('update: done and discarded set closed-at; other statuses allowed after (status is a record)', async () => {
  await withStore(async (s) => {
    const a = await s.create(base, 'x');
    const b = await s.create(base, 'x');
    assert.ok((await s.update(a.id, { status: 'done' }, 'x')).closedAt);
    assert.ok((await s.update(b.id, { status: 'discarded' }, 'x')).closedAt);
    const re = await s.update(a.id, { status: 'new' }, 'x');
    assert.equal(re.status, 'new');
  });
});

test('update: patch fields, appendEvidence, appendLog, frame', async () => {
  await withStore(async (s) => {
    const t = await s.create(base, 'x');
    const u = await s.update(
      t.id,
      { title: 'Renamed', summary: 's2', priority: 'low', order: 9, acceptance: 'acc2', frame: 'F-0003' },
      'x',
    );
    assert.equal(u.title, 'Renamed');
    assert.equal(u.summary, 's2');
    assert.equal(u.priority, 'low');
    assert.equal(u.order, 9);
    assert.equal(u.acceptance, 'acc2');
    assert.equal(u.frame, 'F-0003');
    await s.update(t.id, { appendEvidence: 'ran tests' }, 'x');
    const e2 = await s.update(t.id, { appendEvidence: 'second line' }, 'x');
    assert.ok(e2.evidence.includes('ran tests'));
    assert.ok(e2.evidence.includes('second line'));
    assert.ok(e2.evidence.indexOf('ran tests') < e2.evidence.indexOf('second line'));
    const l = await s.update(t.id, { appendLog: 'custom note' }, 'x');
    assert.ok(l.log.some((x) => x.includes('custom note')));
  });
});

test('update: unknown id throws not found', async () => {
  await withStore(async (s) => {
    await assert.rejects(s.update('T-0042', { status: 'done' }, 'x'), /not found/);
  });
});

test('slug is fixed at creation: renaming keeps the file name', async () => {
  await withStore(async (s, dir) => {
    const t = await s.create(base, 'x');
    await s.update(t.id, { title: 'Totally different title' }, 'x');
    assert.deepEqual(readdirSync(join(dir, 'tasks')), ['T-0001-add-budget-command.md']);
    assert.equal((await s.get(t.id)).title, 'Totally different title');
  });
});

test('tasks dir has only the task file after updates (atomic writes leave no tmp files)', async () => {
  await withStore(async (s, dir) => {
    const t = await s.create(base, 'x');
    await s.update(t.id, { status: 'done' }, 'x');
    assert.equal(readdirSync(join(dir, 'tasks')).length, 1);
    assert.ok(existsSync(join(dir, 'sequences.json')));
  });
});

test('list: sorted by order then id', async () => {
  await withStore(async (s) => {
    const a = await s.create({ ...base, title: 'a', order: 3 }, 'x');
    const b = await s.create({ ...base, title: 'b', order: 1 }, 'x');
    const c = await s.create({ ...base, title: 'c', order: 1 }, 'x');
    assert.deepEqual((await s.list()).map((t) => t.id), [b.id, c.id, a.id]);
  });
});

test('list: filters by status and parent', async () => {
  await withStore(async (s) => {
    const a = await s.create({ ...base, title: 'a' }, 'x');
    const b = await s.create({ ...base, title: 'b', parent: a.id }, 'x');
    await s.update(a.id, { status: 'done' }, 'x');
    assert.deepEqual((await s.list({ status: ['done'] })).map((t) => t.id), [a.id]);
    assert.deepEqual((await s.list({ status: ['new', 'blocked'] })).map((t) => t.id), [b.id]);
    assert.deepEqual((await s.list({ parent: a.id })).map((t) => t.id), [b.id]);
    assert.deepEqual((await s.list({ status: ['done'], parent: a.id })).map((t) => t.id), []);
  });
});

test('list: empty store returns []', async () => {
  await withStore(async (s) => {
    assert.deepEqual(await s.list(), []);
  });
});

test('commit field: update stores it and it survives get', async () => {
  await withStore(async (s) => {
    const t = await s.create(base, 'x');
    await s.update(t.id, { status: 'done' }, 'x');
    const u = await s.update(t.id, { commit: 'abc1234' }, 'x');
    assert.equal(u.commit, 'abc1234');
    assert.equal((await s.get(t.id)).commit, 'abc1234');
  });
});

test('uncommitted: done tasks without commit, sorted by closed-at then id; "none" counts as committed', async () => {
  await withStore(async (s) => {
    const a = await s.create({ ...base, title: 'a' }, 'x');
    const b = await s.create({ ...base, title: 'b' }, 'x');
    const c = await s.create({ ...base, title: 'c' }, 'x');
    const d = await s.create({ ...base, title: 'd' }, 'x');
    await s.update(c.id, { status: 'done' }, 'x'); // closed first
    await s.update(a.id, { status: 'done' }, 'x');
    await s.update(d.id, { status: 'done' }, 'x');
    await s.update(d.id, { commit: 'none' }, 'x');
    await s.update(b.id, { status: 'in-progress' }, 'x');
    assert.deepEqual((await s.uncommitted()).map((t) => t.id), [c.id, a.id]);
    await s.update(c.id, { commit: 'deadbeef' }, 'x');
    assert.deepEqual((await s.uncommitted()).map((t) => t.id), [a.id]);
  });
});

test('uncommitted: same closed-at ties break by id', async () => {
  await withStore(async (s) => {
    const a = await s.create({ ...base, title: 'a' }, 'x');
    const b = await s.create({ ...base, title: 'b' }, 'x');
    await s.update(b.id, { status: 'done' }, 'x');
    await s.update(a.id, { status: 'done' }, 'x');
    assert.deepEqual((await s.uncommitted()).map((t) => t.id), [a.id, b.id]);
  }, 0);
});

test('round-trip: "## " lines inside description/acceptance stay in the field', async () => {
  await withStore(async (s) => {
    const description = 'intro\n## Sub heading\nmore';
    const acceptance = '## Not a section\nstill acceptance';
    const t = await s.create({ ...base, description, acceptance }, 'a');
    const g = await s.get(t.id);
    assert.equal(g.description, description);
    assert.equal(g.acceptance, acceptance);
    const u = await s.update(t.id, { status: 'in-progress' }, 'a');
    assert.equal(u.description, description);
    assert.equal(u.acceptance, acceptance);
    assert.equal(u.log.length, 2);
  });
});

test('path: returns the task file path; unknown id throws task not found', async () => {
  await withStore(async (s, dir) => {
    const t = await s.create(base, 'a');
    const p = await s.path(t.id);
    assert.ok(existsSync(p));
    assert.ok(p.split(sep).join('/').endsWith('tasks/T-0001-add-budget-command.md'));
    assert.ok(p.startsWith(dir));
    await assert.rejects(s.path('T-0099'), /task not found: T-0099/);
  });
});

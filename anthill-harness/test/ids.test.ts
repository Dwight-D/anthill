import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sequence, formatId, slugify, runId } from '../src/core/ids.ts';
import { fixedClock, isoSeconds, systemClock } from '../src/core/clock.ts';

test('formatId: zero-pads to 4 digits', () => {
  assert.equal(formatId('F', 1), 'F-0001');
  assert.equal(formatId('T', 42), 'T-0042');
  assert.equal(formatId('E', 1234), 'E-1234');
});

test('Sequence: starts at 0001 and increments', () => {
  const s = new Sequence('F');
  assert.equal(s.current, 0);
  assert.equal(s.next(), 'F-0001');
  assert.equal(s.next(), 'F-0002');
  assert.equal(s.current, 2);
});

test('Sequence: start offset continues after it', () => {
  const s = new Sequence('T', 7);
  assert.equal(s.current, 7);
  assert.equal(s.next(), 'T-0008');
  assert.equal(s.current, 8);
});

test('Sequence: independent instances do not share state', () => {
  const a = new Sequence('E');
  const b = new Sequence('E');
  a.next();
  a.next();
  assert.equal(b.next(), 'E-0001');
});

test('slugify: kebab-case, lowercase, punctuation collapsed', () => {
  assert.equal(slugify('Hello, World!'), 'hello-world');
  assert.equal(slugify('  Add   a   Feature  '), 'add-a-feature');
});

test('slugify: no leading or trailing dashes', () => {
  const s = slugify('--Fix: the bug--');
  assert.ok(!s.startsWith('-'));
  assert.ok(!s.endsWith('-'));
  assert.equal(s, 'fix-the-bug');
});

test('slugify: empty or symbol-only input gives untitled', () => {
  assert.equal(slugify(''), 'untitled');
  assert.equal(slugify('   '), 'untitled');
  assert.equal(slugify('!!!'), 'untitled');
});

test('slugify: respects max length (default 40)', () => {
  const long = 'word '.repeat(30);
  assert.ok(slugify(long).length <= 40);
  assert.ok(slugify(long, 10).length <= 10);
  assert.ok(slugify(long, 10).length > 0);
});

test('fixedClock: constant by default, steps when asked', () => {
  const c = fixedClock('2026-03-04T05:06:07.000Z');
  assert.equal(c.now().toISOString(), '2026-03-04T05:06:07.000Z');
  assert.equal(c.now().toISOString(), '2026-03-04T05:06:07.000Z');
  const st = fixedClock('2026-03-04T05:06:07.000Z', 1000);
  const t1 = st.now().getTime();
  const t2 = st.now().getTime();
  assert.equal(t2 - t1, 1000);
});

test('fixedClock: accepts a Date start', () => {
  const c = fixedClock(new Date('2026-01-02T03:04:05.000Z'));
  assert.equal(c.now().toISOString(), '2026-01-02T03:04:05.000Z');
});

test('systemClock: returns a Date near now', () => {
  const d = systemClock.now();
  assert.ok(d instanceof Date);
  assert.ok(Math.abs(d.getTime() - Date.now()) < 5000);
});

test('isoSeconds: ISO string without milliseconds, ending in Z', () => {
  assert.equal(isoSeconds(new Date('2026-03-04T05:06:07.891Z')), '2026-03-04T05:06:07Z');
});

test('runId: YYYYMMDD-HHMMSS-<slug of first 5 words> in UTC', () => {
  const c = fixedClock('2026-03-04T05:06:07.000Z');
  assert.equal(runId(c, 'Add a login page to the app now'), '20260304-050607-add-a-login-page-to');
});

test('runId: empty goal falls back to untitled slug', () => {
  const c = fixedClock('2026-12-31T23:59:59.000Z');
  assert.equal(runId(c, ''), '20261231-235959-untitled');
});

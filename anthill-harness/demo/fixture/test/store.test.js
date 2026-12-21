import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { addEntry, emptyData, formatAmount, isDate, load, parseAmount, save, total } from '../src/store.js';

const tmp = () => mkdtemp(join(tmpdir(), 'ledger-store-'));

test('load of a missing file is an empty ledger', async () => {
  const dir = await tmp();
  assert.deepEqual(await load(join(dir, 'none.json')), emptyData());
});

test('save then load round-trips', async () => {
  const file = join(await tmp(), 'l.json');
  const data = emptyData();
  addEntry(data, { amount: 1250, description: 'lunch', date: '2026-01-05' });
  await save(file, data);
  assert.deepEqual(await load(file), data);
  assert.ok((await readFile(file, 'utf8')).endsWith('\n'));
});

test('load rejects unsupported versions and bad shapes', async () => {
  const file = join(await tmp(), 'l.json');
  await writeFile(file, JSON.stringify({ version: 9, entries: [] }));
  await assert.rejects(load(file), /unsupported data file version 9/);
  await writeFile(file, JSON.stringify({ version: 1 }));
  await assert.rejects(load(file), /no entries/);
  await writeFile(file, 'not json');
  await assert.rejects(load(file));
});

test('parseAmount and formatAmount', () => {
  assert.equal(parseAmount('12.5'), 1250);
  assert.equal(parseAmount('3'), 300);
  assert.equal(parseAmount('0.07'), 7);
  assert.throws(() => parseAmount('1.234'), /invalid amount/);
  assert.throws(() => parseAmount('-4'), /invalid amount/);
  assert.equal(formatAmount(1250), '12.50');
  assert.equal(formatAmount(7), '0.07');
  assert.equal(formatAmount(-250), '-2.50');
});

test('isDate checks calendar validity', () => {
  assert.ok(isDate('2026-02-28'));
  assert.ok(!isDate('2026-02-30'));
  assert.ok(!isDate('26-02-01'));
});

test('addEntry assigns sequential ids and validates', () => {
  const data = emptyData();
  const a = addEntry(data, { amount: 100, description: ' tea ', date: '2026-03-01' });
  const b = addEntry(data, { amount: 200, description: 'cake', date: '2026-03-02' });
  assert.equal(a.id, 1);
  assert.equal(a.description, 'tea');
  assert.equal(b.id, 2);
  assert.throws(() => addEntry(data, { amount: 1, description: '', date: '2026-03-01' }), /description/);
  assert.throws(() => addEntry(data, { amount: 1, description: 'x', date: 'nope' }), /invalid date/);
  assert.equal(total(data), 300);
});

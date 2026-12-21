import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main, parseArgs } from '../src/cli.js';

async function run(file, ...argv) {
  const lines = [];
  const errs = [];
  const code = await main(argv, {
    env: { LEDGER_FILE: file },
    out: (l) => lines.push(l),
    err: (l) => errs.push(l),
  });
  return { code, lines, errs };
}

const fresh = async () => join(await mkdtemp(join(tmpdir(), 'ledger-cli-')), 'ledger.json');

test('parseArgs splits positionals and options', () => {
  assert.deepEqual(parseArgs(['1.5', 'a', 'b', '--date', '2026-01-01']), {
    positionals: ['1.5', 'a', 'b'],
    options: { date: '2026-01-01' },
  });
  assert.throws(() => parseArgs(['--date']), /needs a value/);
});

test('add, list and total', async () => {
  const file = await fresh();
  assert.equal((await run(file, 'add', '12.50', 'team', 'lunch', '--date', '2026-01-05')).code, 0);
  const second = await run(file, 'add', '3', 'coffee', '--date', '2026-01-06');
  assert.deepEqual(second.lines, ['added #2 3.00 coffee']);
  const list = await run(file, 'list');
  assert.deepEqual(list.lines, ['#1 2026-01-05 12.50 team lunch', '#2 2026-01-06 3.00 coffee']);
  assert.deepEqual((await run(file, 'total')).lines, ['15.50']);
});

test('errors give exit code 1, unknown commands exit code 2', async () => {
  const file = await fresh();
  const bad = await run(file, 'add', 'abc', 'thing');
  assert.equal(bad.code, 1);
  assert.match(bad.errs[0], /invalid amount/);
  assert.equal((await run(file, 'add', '5')).code, 1);
  assert.equal((await run(file, 'frobnicate')).code, 2);
  assert.equal((await run(file)).code, 2);
});

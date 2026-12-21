#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { addEntry, formatAmount, load, parseAmount, save, total } from './store.js';

const USAGE = `usage: ledger <command>

  add <amount> <description> [--date YYYY-MM-DD]
  list
  total
`;

function today() {
  return new Date().toISOString().slice(0, 10);
}

/** Splits argv into positionals and `--name value` options. */
export function parseArgs(argv) {
  const positionals = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const value = argv[++i];
      if (value === undefined) throw new Error(`option ${a} needs a value`);
      options[a.slice(2)] = value;
    } else {
      positionals.push(a);
    }
  }
  return { positionals, options };
}

/**
 * Runs the CLI. `env.LEDGER_FILE` names the data file (default ledger.json).
 * Returns the exit code; output goes through `out` and `err`.
 */
export async function main(argv, { env = process.env, out = console.log, err = console.error } = {}) {
  const file = env.LEDGER_FILE ?? 'ledger.json';
  try {
    const [command, ...rest] = argv;
    const { positionals, options } = parseArgs(rest);
    if (command === 'add') {
      const [amountText, ...words] = positionals;
      if (amountText === undefined || words.length === 0) throw new Error('add needs <amount> <description>');
      const data = await load(file);
      const entry = addEntry(data, {
        amount: parseAmount(amountText),
        description: words.join(' '),
        date: options.date ?? today(),
      });
      await save(file, data);
      out(`added #${entry.id} ${formatAmount(entry.amount)} ${entry.description}`);
      return 0;
    }
    if (command === 'list') {
      const data = await load(file);
      for (const e of data.entries) out(`#${e.id} ${e.date} ${formatAmount(e.amount)} ${e.description}`);
      return 0;
    }
    if (command === 'total') {
      out(formatAmount(total(await load(file))));
      return 0;
    }
    err(USAGE);
    return 2;
  } catch (e) {
    err(`error: ${e.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}

import { readFile, writeFile } from 'node:fs/promises';

/** Current data file format version. */
export const VERSION = 1;

/** An empty ledger document. */
export function emptyData() {
  return { version: VERSION, entries: [] };
}

/**
 * Loads the ledger file. A missing file yields an empty ledger.
 * Throws when the file is not valid JSON or has an unsupported version.
 */
export async function load(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return emptyData();
    throw e;
  }
  const data = JSON.parse(text);
  if (data.version !== VERSION) {
    throw new Error(`unsupported data file version ${data.version}`);
  }
  if (!Array.isArray(data.entries)) throw new Error('data file has no entries array');
  return data;
}

/** Writes the ledger document, pretty-printed, with a trailing newline. */
export async function save(file, data) {
  await writeFile(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

/** Returns true when `date` is a calendar date in YYYY-MM-DD form. */
export function isDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

/** Converts a decimal amount string to integer cents; throws on bad input. */
export function parseAmount(text) {
  if (!/^\d+(\.\d{1,2})?$/.test(text)) throw new Error(`invalid amount "${text}"`);
  const [whole, frac = ''] = text.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/** Formats integer cents as a decimal string with two places. */
export function formatAmount(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Appends an entry and returns it. Ids are sequential from 1. */
export function addEntry(data, { amount, description, date }) {
  if (!description || description.trim() === '') throw new Error('description is required');
  if (!isDate(date)) throw new Error(`invalid date "${date}"`);
  const id = data.entries.reduce((max, e) => Math.max(max, e.id), 0) + 1;
  const entry = { id, date, amount, description: description.trim() };
  data.entries.push(entry);
  return entry;
}

/** Sum of all entry amounts in cents. */
export function total(data) {
  return data.entries.reduce((sum, e) => sum + e.amount, 0);
}

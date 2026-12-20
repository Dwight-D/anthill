import type { Clock } from './clock.ts';

/** Zero-padded counter producing ids such as F-0001, T-0001, E-0001. */
export class Sequence {
  private n: number;

  constructor(
    readonly prefix: string,
    start = 0,
  ) {
    this.n = start;
  }

  /** The last number issued (0 before any `next()`). */
  get current(): number {
    return this.n;
  }

  /** Advance the counter and return the raw number issued. */
  nextNumber(): number {
    this.n += 1;
    return this.n;
  }

  next(): string {
    return formatId(this.prefix, this.nextNumber());
  }
}

export function formatId(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(4, '0')}`;
}

/** kebab-case slug: lowercase alphanumerics joined by '-', at most `max` characters. */
export function slugify(text: string, max = 40): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return s || 'untitled';
}

/** Run id `YYYYMMDD-HHMMSS-<slug>`; slug = first 5 words of the goal, kebab-case, max 40 chars. */
export function runId(clock: Clock, goal: string): string {
  const d = clock.now();
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp =
    `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}` +
    `-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
  const words = goal.trim().split(/\s+/).slice(0, 5).join(' ');
  return `${stamp}-${slugify(words, 40)}`;
}

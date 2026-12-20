export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** A clock for tests: returns `start` (ISO string or Date) and advances by `stepMs` per call. */
export function fixedClock(start: string | Date = '2026-01-01T00:00:00.000Z', stepMs = 0): Clock {
  let t = new Date(start).getTime();
  return {
    now() {
      const d = new Date(t);
      t += stepMs;
      return d;
    },
  };
}

/** ISO timestamp without milliseconds, e.g. 2026-12-20T22:40:00Z. */
export function isoSeconds(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

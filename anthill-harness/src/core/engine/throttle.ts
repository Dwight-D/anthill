/**
 * Throttling: the provider refused work because of a usage or rate limit (the subscription's
 * session or weekly limit, HTTP 429, an overloaded API). A throttled run waits and retries the
 * same request on a fixed interval until the limit lifts; it never fails a frame for it.
 */

/** Error texts that mean "limited, try later" rather than "this request is wrong". */
export const THROTTLE_PATTERN =
  /usage limit|hit your (?:[\w-]+ ){0,2}limit|limit reached|limit will reset|resets? at|rate[ _-]?limit|session limit|weekly limit|\b429\b|\b529\b|overloaded/i;

export function isThrottled(r: { reason: string; error?: string }): boolean {
  return r.reason === 'error' && typeof r.error === 'string' && THROTTLE_PATTERN.test(r.error);
}

export interface ThrottlePolicy {
  /** Seconds between retries while throttled. */
  retrySeconds: number;
  /** Give up (interrupt the run, resumable) after this many seconds of one throttle; null waits indefinitely. */
  maxWaitSeconds: number | null;
}

/**
 * Sleep one retry interval in short slices, returning early when `stop()` turns true.
 * Returns false when the throttle has lasted past `maxWaitSeconds` (the caller interrupts the run).
 */
export async function waitOutThrottle(
  policy: ThrottlePolicy,
  since: number,
  now: () => number,
  stop: () => boolean,
): Promise<boolean> {
  if (policy.maxWaitSeconds !== null && now() - since >= policy.maxWaitSeconds * 1000) return false;
  const end = now() + policy.retrySeconds * 1000;
  while (!stop() && now() < end) {
    await new Promise<void>((r) => setTimeout(r, Math.min(1000, Math.max(0, end - now()))));
  }
  return true;
}

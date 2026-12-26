import { tierModels, type HarnessConfig } from '../../config.ts';
import { isoSeconds, type Clock } from '../clock.ts';
import { atomicWrite, serialized } from '../fsutil.ts';
import type { Tier } from '../provider.ts';
import type { HarnessEvent } from '../store/event-log.ts';
import type { RunStatus } from '../store/run-store.ts';
import { priceFor, usdOf } from './metrics.ts';

export type WatchRule = 'context' | 'token_rate' | 'stall' | 'retries' | 'budget_usd' | 'budget_tokens';
export const BUDGET_RULES: readonly WatchRule[] = ['budget_usd', 'budget_tokens'];
/** Event types after which the watchdog evaluates its rules. */
export const CHECK_TYPES: ReadonlySet<string> = new Set([
  'run_start',
  'frame_start',
  'cycle_start',
  'cycle_end',
  'usage',
  'tool_result',
  'push',
  'pop',
  'judge',
  'delegate',
  'descent',
  'answer',
  'budget_hard',
  'run_end',
]);

export interface WatchAlert {
  rule: WatchRule;
  scope: 'frame' | 'run';
  frame?: string;
  value: number;
  threshold: number;
  since: string;
}

export interface WatchFile {
  schema: 1;
  runId: string;
  status: RunStatus;
  updatedAt: string;
  activeFrame?: string;
  liveContext: { frame?: string; tokens: number; cap: number; fraction: number };
  tokens: { input: number; cacheRead: number; cacheWrite: number; output: number; churn: number };
  usd: number;
  window: { seconds: number; tokens: number };
  lastStepResult?: { type: 'push' | 'pop' | 'judge' | 'start' | 'resume'; frame?: string; at: string };
  sinceStepResultSeconds: number;
  alerts: WatchAlert[];
  stop?: { rule: WatchRule; frame?: string; value: number; threshold: number; at: string };
  thresholds: HarnessConfig['watchdog'];
}

export interface WatchdogDeps {
  config: HarnessConfig;
  runDir: string;
  runId: string;
  clock: Clock;
  /** Appends one event to the run's log (and the progress sink); never calls observe. */
  emit(e: Omit<HarnessEvent, 'ts'>): Promise<void>;
  /** Budget rule newly raised with hardStop: must return without waiting on the run. */
  onBudgetBreach?(alert: WatchAlert): void;
  /** Supervisor channel: called from raise() only; must return at once. */
  notify?(kind: 'watchdog' | 'watchdog_stop', alert: WatchAlert): void;
}

export interface Watchdog {
  /** State and latches from a recorded log; emits nothing and writes no file. */
  replay(events: readonly HarnessEvent[]): void;
  /** The stall clock restarts now and the recorded stop is cleared. */
  resumed(): void;
  /** Update the state from one event; evaluates the rules when the type is in CHECK_TYPES. */
  observe(e: HarnessEvent): Promise<void>;
  /** Evaluate all rules, emit alerts and clears, rewrite watch.json. */
  check(now?: string): Promise<void>;
  /** Start the tick timer (unref'd). Idempotent. */
  start(): void;
  /** Stop the tick timer. Idempotent. */
  stop(): void;
  /** Final check; watch.json carries `status`. */
  finish(status: RunStatus): Promise<void>;
  snapshot(): WatchFile;
}

/** Tokens that cost fresh work: input + cache write + output (cache reads excluded). */
export function churnOf(t: { input: number; cacheWrite: number; output: number }): number {
  return t.input + t.cacheWrite + t.output;
}

/** `budget_usd` → `$1.50`, `stall` → `610s`, other rules → `84 213`. */
export function formatWatchValue(rule: WatchRule | string, n: number): string {
  if (rule === 'budget_usd') return `$${n.toFixed(2)}`;
  if (rule === 'stall') return `${n}s`;
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

const num = (v: unknown): number => Number(v ?? 0) || 0;
const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;
const RULES: readonly WatchRule[] = ['context', 'token_rate', 'stall', 'retries', 'budget_usd', 'budget_tokens'];

interface FrameInfo {
  tier: Tier;
  kind: string;
  cap?: number;
}
type LastStep = NonNullable<WatchFile['lastStepResult']>;

export function createWatchdog(deps: WatchdogDeps): Watchdog {
  const { config, runDir, runId, clock } = deps;
  const wd = config.watchdog;
  const file = `${runDir}/watch.json`;

  const frames = new Map<string, FrameInfo>();
  const live = new Map<string, number>();
  const retries = new Map<string, number>();
  const ended = new Set<string>();
  const totals = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
  let usd = 0;
  let window: { ms: number; churn: number }[] = [];
  let latestUsage: { frame?: string; tokens: number } | undefined;
  let lastStep: LastStep | undefined;
  let activeFrame: string | undefined;
  const latched = new Map<string, WatchAlert>();
  let stopInfo: WatchFile['stop'];
  let finalStatus: RunStatus | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let failed = false;
  let stopNotified = false;

  const keyOf = (rule: WatchRule, frame?: string): string => `${rule}:${frame ?? 'run'}`;
  const capOf = (frame: string | undefined): number => {
    const info = frame ? frames.get(frame) : undefined;
    if (info?.cap !== undefined) return info.cap;
    return info?.kind === 'delegate' ? config.budget.delegateCap : config.budget.cap;
  };
  const churnTotal = (): number => churnOf(totals);
  const windowTokens = (nowMs: number): number => {
    const cutoff = nowMs - wd.windowSeconds * 1000;
    return window.reduce((a, w) => (w.ms > cutoff ? a + w.churn : a), 0);
  };
  const sinceStep = (nowMs: number): number =>
    lastStep ? Math.max(0, Math.floor((nowMs - Date.parse(lastStep.at)) / 1000)) : 0;

  /** The current value and threshold of a rule, or undefined when it is disabled or has no value. */
  function evaluate(rule: WatchRule, frame: string | undefined, nowMs: number): { value: number; threshold: number } | undefined {
    switch (rule) {
      case 'context': {
        if (wd.contextFraction === null || !frame || !live.has(frame)) return undefined;
        return { value: live.get(frame) ?? 0, threshold: Math.floor(wd.contextFraction * capOf(frame)) };
      }
      case 'token_rate':
        return wd.windowTokens === null ? undefined : { value: windowTokens(nowMs), threshold: wd.windowTokens };
      case 'stall':
        return wd.stallSeconds === null || !lastStep ? undefined : { value: sinceStep(nowMs), threshold: wd.stallSeconds };
      case 'retries': {
        if (wd.frameRetries === null || !frame || !retries.has(frame)) return undefined;
        return { value: retries.get(frame) ?? 0, threshold: wd.frameRetries };
      }
      case 'budget_usd':
        return wd.budgetUsd === null ? undefined : { value: round6(usd), threshold: wd.budgetUsd };
      case 'budget_tokens':
        return wd.budgetTokens === null ? undefined : { value: churnTotal(), threshold: wd.budgetTokens };
    }
  }

  const scopeOf = (rule: WatchRule): 'frame' | 'run' => (rule === 'context' || rule === 'retries' ? 'frame' : 'run');

  /**
   * The only place an alert leaves the watchdog: appends the `watchdog` event, notifies the
   * supervisor channel and, for a budget rule with hardStop, calls the hard-stop hook and notifies
   * the stop once per run session.
   */
  async function raise(a: WatchAlert): Promise<void> {
    await deps.emit({
      type: 'watchdog',
      ...(a.frame ? { frame: a.frame } : {}),
      rule: a.rule,
      scope: a.scope,
      value: a.value,
      threshold: a.threshold,
    });
    tellSupervisor('watchdog', a);
    if (wd.hardStop && BUDGET_RULES.includes(a.rule)) {
      deps.onBudgetBreach?.(a);
      if (!stopNotified) {
        stopNotified = true;
        tellSupervisor('watchdog_stop', a);
      }
    }
  }

  function tellSupervisor(kind: 'watchdog' | 'watchdog_stop', a: WatchAlert): void {
    try {
      deps.notify?.(kind, a);
    } catch {
      /* a throwing notify never reaches the run */
    }
  }

  async function clearAlert(a: WatchAlert, value: number, reason: 'below' | 'ended'): Promise<void> {
    latched.delete(keyOf(a.rule, a.scope === 'frame' ? a.frame : undefined));
    await deps.emit({
      type: 'watchdog_clear',
      ...(a.frame ? { frame: a.frame } : {}),
      rule: a.rule,
      scope: a.scope,
      value,
      threshold: a.threshold,
      reason,
    });
  }

  function apply(e: HarnessEvent, replaying: boolean): void {
    const frame = typeof e.frame === 'string' ? e.frame : undefined;
    if (frame && e.type !== 'watchdog' && e.type !== 'watchdog_clear' && e.type !== 'watchdog_stop') activeFrame = frame;
    switch (e.type) {
      case 'run_start':
        lastStep = { type: 'start', at: e.ts };
        break;
      case 'frame_start': {
        if (frame) {
          frames.set(frame, {
            tier: (e.tier as Tier) ?? config.models.frame,
            kind: String(e.kind ?? ''),
            ...(typeof e.cap === 'number' ? { cap: e.cap } : {}),
          });
        }
        break;
      }
      case 'usage': {
        const t = { input: num(e.input), cacheRead: num(e.cacheRead), cacheWrite: num(e.cacheWrite), output: num(e.output) };
        totals.input += t.input;
        totals.cacheRead += t.cacheRead;
        totals.cacheWrite += t.cacheWrite;
        totals.output += t.output;
        const tier = (frame ? frames.get(frame)?.tier : undefined) ?? config.models.frame;
        usd += usdOf(t, priceFor(config.prices, tierModels(config)[tier]));
        const ms = Date.parse(e.ts);
        window.push({ ms: Number.isNaN(ms) ? 0 : ms, churn: churnOf(t) });
        const tokens = num(e.contextTokens);
        if (frame) live.set(frame, tokens);
        latestUsage = { ...(frame ? { frame } : {}), tokens };
        break;
      }
      case 'cycle_start':
        if (frame && e.pending === 'nudge') retries.set(frame, (retries.get(frame) ?? 0) + 1);
        break;
      case 'budget_hard':
        if (frame) retries.set(frame, (retries.get(frame) ?? 0) + 1);
        break;
      case 'push':
      case 'judge':
        lastStep = { type: e.type, ...(frame ? { frame } : {}), at: e.ts };
        break;
      case 'pop':
        lastStep = { type: 'pop', ...(frame ? { frame } : {}), at: e.ts };
        if (frame) endFrame(frame);
        break;
      case 'delegate':
        if (typeof e.child === 'string') endFrame(e.child);
        break;
      case 'descent':
        lastStep = { type: 'push', ...(frame ? { frame } : {}), at: e.ts };
        break;
      case 'answer':
        // an answer event with a parent (a read-only fresh child of older runs) never pops; a descent child's answer carries none
        if (frame && typeof e.parent === 'string') endFrame(frame);
        break;
      case 'watchdog':
        if (replaying) {
          const rule = e.rule as WatchRule;
          latched.set(keyOf(rule, e.scope === 'frame' ? frame : undefined), {
            rule,
            scope: e.scope === 'frame' ? 'frame' : 'run',
            ...(frame ? { frame } : {}),
            value: num(e.value),
            threshold: num(e.threshold),
            since: e.ts,
          });
        }
        break;
      case 'watchdog_clear':
        if (replaying) latched.delete(keyOf(e.rule as WatchRule, e.scope === 'frame' ? frame : undefined));
        break;
      case 'watchdog_stop':
        stopInfo = {
          rule: e.rule as WatchRule,
          ...(frame ? { frame } : {}),
          value: num(e.value),
          threshold: num(e.threshold),
          at: e.ts,
        };
        break;
      default:
        break;
    }
  }

  function endFrame(frame: string): void {
    live.delete(frame);
    retries.delete(frame);
    ended.add(frame);
  }

  async function doCheck(nowIso: string): Promise<void> {
    const nowMs = Date.parse(nowIso);
    window = window.filter((w) => w.ms > nowMs - wd.windowSeconds * 1000);
    // frame ended: its alerts clear
    for (const a of [...latched.values()]) {
      if (a.scope === 'frame' && a.frame && ended.has(a.frame)) await clearAlert(a, a.value, 'ended');
    }
    ended.clear();
    for (const rule of RULES) {
      const scope = scopeOf(rule);
      const frameIds = scope === 'frame' ? [...(rule === 'context' ? live.keys() : retries.keys())] : [undefined];
      for (const frame of frameIds) {
        const ev = evaluate(rule, frame, nowMs);
        if (!ev) continue;
        const key = keyOf(rule, frame);
        const held = latched.get(key);
        if (ev.value >= ev.threshold) {
          if (!held) {
            const alert: WatchAlert = {
              rule,
              scope,
              ...(scope === 'frame' ? { frame } : activeFrame ? { frame: activeFrame } : {}),
              value: ev.value,
              threshold: ev.threshold,
              since: nowIso,
            };
            latched.set(key, alert);
            await raise(alert);
          }
        } else if (held) {
          await clearAlert(held, ev.value, 'below');
        }
      }
    }
    // latched alerts whose rule is now disabled or has no value clear as below
    for (const [key, a] of [...latched]) {
      if (evaluate(a.rule, a.scope === 'frame' ? a.frame : undefined, nowMs) === undefined && latched.has(key)) {
        await clearAlert(a, 0, 'below');
      }
    }
    await atomicWrite(file, JSON.stringify(build(nowIso), null, 2) + '\n');
  }

  function build(nowIso: string): WatchFile {
    const nowMs = Date.parse(nowIso);
    const lf = latestUsage;
    const cap = capOf(lf?.frame);
    const alerts = [...latched.values()].sort((a, b) =>
      a.rule === b.rule ? (a.frame ?? '').localeCompare(b.frame ?? '') : RULES.indexOf(a.rule) - RULES.indexOf(b.rule),
    );
    return {
      schema: 1,
      runId,
      status: finalStatus ?? 'running',
      updatedAt: nowIso,
      ...(activeFrame ? { activeFrame } : {}),
      liveContext: {
        ...(lf?.frame ? { frame: lf.frame } : {}),
        tokens: lf?.tokens ?? 0,
        cap,
        fraction: lf ? Math.round((lf.tokens / cap) * 10000) / 10000 : 0,
      },
      tokens: { ...totals, churn: churnTotal() },
      usd: round6(usd),
      window: { seconds: wd.windowSeconds, tokens: windowTokens(nowMs) },
      ...(lastStep ? { lastStepResult: lastStep } : {}),
      sinceStepResultSeconds: sinceStep(nowMs),
      alerts,
      ...(stopInfo ? { stop: stopInfo } : {}),
      thresholds: wd,
    };
  }

  async function guardedCheck(nowIso: string): Promise<void> {
    try {
      await serialized(file, () => doCheck(nowIso));
    } catch (e) {
      if (failed) return;
      failed = true;
      try {
        await deps.emit({ type: 'error', message: (e as Error).message, where: 'watchdog' });
      } catch {
        /* never reaches the engine */
      }
    }
  }

  const nowIso = (): string => isoSeconds(clock.now());

  return {
    replay(events) {
      for (const e of events) apply(e, true);
      for (const a of [...latched.values()]) {
        if (a.scope === 'frame' && a.frame && ended.has(a.frame)) latched.delete(keyOf(a.rule, a.frame));
      }
      ended.clear();
    },
    resumed() {
      // a budget alert latched before the resume belongs to that session's limit: judge the resumed
      // run against the effective limit again
      for (const [k, a] of [...latched]) {
        if (BUDGET_RULES.includes(a.rule) && (wd.hardStop || a.threshold !== evaluate(a.rule, undefined, 0)?.threshold)) {
          latched.delete(k);
        }
      }
      lastStep = { type: 'resume', at: nowIso() };
      stopInfo = undefined;
      finalStatus = undefined;
      stopNotified = false;
    },
    async observe(e) {
      try {
        apply(e, false);
      } catch {
        return;
      }
      if (CHECK_TYPES.has(e.type)) await guardedCheck(e.ts);
    },
    check: (now) => guardedCheck(now ?? nowIso()),
    start() {
      if (timer) return;
      timer = setInterval(() => void guardedCheck(nowIso()), wd.tickSeconds * 1000);
      timer.unref();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = undefined;
    },
    async finish(status) {
      finalStatus = status;
      await guardedCheck(nowIso());
    },
    snapshot: () => build(nowIso()),
  };
}

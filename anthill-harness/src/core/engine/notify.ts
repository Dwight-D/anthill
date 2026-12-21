import { spawn } from 'node:child_process';
import { appendFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { HarnessConfig } from '../../config.ts';
import type { Clock } from '../clock.ts';
import { isoSeconds } from '../clock.ts';
import type { HarnessEvent } from '../store/event-log.ts';
import type { RunStatus } from '../store/run-store.ts';
import { firstLine } from '../tools/deps.ts';
import { formatWatchValue, type WatchAlert, type WatchRule } from './watchdog.ts';

export type NoticeKind = 'escalation' | 'run_end' | 'watchdog' | 'watchdog_stop';

/** One supervisor notice: one outbox line, and the command's stdin (the same line). */
export interface Notice {
  ts: string;
  runId: string;
  runDir: string;
  workdir: string;
  kind: NoticeKind;
  frame?: string;
  /** One line, no newline. */
  summary: string;
  // run_end
  status?: RunStatus;
  error?: string;
  // escalation
  escalation?: string;
  question?: string;
  options?: string[];
  path?: string;
  // watchdog kinds
  rule?: WatchRule;
  scope?: 'frame' | 'run';
  value?: number;
  threshold?: number;
  // escalation, run_end interrupted/running
  resume?: string;
}

export type NoticeBody = Omit<Notice, 'ts' | 'runId' | 'runDir' | 'workdir'>;

export interface NotifierDeps {
  config: HarnessConfig['notify'];
  workdir: string;
  runDir: string;
  clock: Clock;
  /** Appends one event to the run's log (not through the watchdog). */
  emit(e: Omit<HarnessEvent, 'ts'>): Promise<void>;
}

export interface Notifier {
  readonly enabled: boolean;
  /** The resolved outbox path, or undefined. */
  readonly outbox: string | undefined;
  /** Queue a notice; returns at once. */
  send(body: NoticeBody): void;
  /** Resolves when the queue is empty; never rejects. */
  flush(): Promise<void>;
}

export type HookResult =
  | { result: 'ok' }
  | { result: 'exit'; code: number | null; signal: string | null; stderr: string }
  | { result: 'timeout' }
  | { result: 'error'; message: string };

const oneLine = (s: string): string => firstLine(s).trim();

/** The command a supervisor runs to continue the run: `answer` for an escalation, else `resume`. */
export function resumeCommand(r: { runId: string; workdir: string; runDir: string }, answer: boolean): string {
  const verb = answer ? `answer ${r.runId} "<answer>"` : `resume ${r.runId}`;
  const logDir = dirname(r.runDir);
  return `anthill-harness ${verb} --workdir "${r.workdir}" --log-dir "${logDir}"`;
}

export function watchNotice(kind: 'watchdog' | 'watchdog_stop', a: WatchAlert): NoticeBody {
  const where = a.frame ?? '-';
  const vt = `value=${formatWatchValue(a.rule, a.value)} threshold=${formatWatchValue(a.rule, a.threshold)}`;
  const summary =
    kind === 'watchdog'
      ? `${where} watchdog ${a.rule} ${vt}`
      : `${where} watchdog STOP ${a.rule} ${vt}: run interrupting, resumable`;
  return {
    kind,
    ...(a.frame ? { frame: a.frame } : {}),
    summary,
    rule: a.rule,
    scope: a.scope,
    value: a.value,
    threshold: a.threshold,
  };
}

/** Spawn argv without a shell, feed it stdin, and settle once: ok, exit, timeout or error. */
export function runHook(argv: string[], stdin: string, timeoutMs: number, cwd: string): Promise<HookResult> {
  return new Promise<HookResult>((done) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (r: HookResult): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      done(r);
    };
    let child;
    try {
      child = spawn(argv[0] as string, argv.slice(1), { cwd, stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    } catch (e) {
      settle({ result: 'error', message: (e as Error).message });
      return;
    }
    let stderr = '';
    child.stderr?.on('data', (d: Buffer) => {
      if (stderr.length < 4096) stderr += d.toString('utf8');
    });
    child.stdin?.on('error', () => {});
    child.on('error', (e) => settle({ result: 'error', message: e.message }));
    child.on('close', (code, signal) =>
      settle(code === 0 ? { result: 'ok' } : { result: 'exit', code, signal, stderr: stderr.slice(0, 4096) }),
    );
    timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* already gone */
      }
      settle({ result: 'timeout' });
    }, timeoutMs);
    try {
      child.stdin?.write(stdin);
      child.stdin?.end();
    } catch {
      /* EPIPE is not an error by itself */
    }
  });
}

export function createNotifier(deps: NotifierDeps): Notifier {
  const { config, workdir, runDir, clock } = deps;
  const outbox = config.outbox ? resolve(workdir, config.outbox) : undefined;
  const command = config.command ?? undefined;
  const enabled = outbox !== undefined || command !== undefined;
  const runId = runDir.split(/[\\/]/).filter(Boolean).at(-1) ?? runDir;
  let chain: Promise<void> = Promise.resolve();

  const emit = async (e: Omit<HarnessEvent, 'ts'>): Promise<void> => {
    try {
      await deps.emit(e);
    } catch {
      /* never reaches the run */
    }
  };
  const fail = (message: string): Promise<void> => emit({ type: 'error', where: 'notify', message });

  async function deliver(notice: Notice): Promise<void> {
    const t0 = Date.now();
    const line = JSON.stringify(notice);
    let wrote = false;
    if (outbox) {
      try {
        await mkdir(dirname(outbox), { recursive: true });
        await appendFile(outbox, line + '\n', 'utf8');
        wrote = true;
      } catch (e) {
        await fail(`notify outbox ${outbox}: ${(e as Error).message}`);
      }
    }
    let cmd: 'ok' | 'failed' | 'timeout' | 'none' = 'none';
    if (command) {
      const r = await runHook(command, line + '\n', config.timeoutSeconds * 1000, workdir);
      if (r.result === 'ok') cmd = 'ok';
      else if (r.result === 'timeout') {
        cmd = 'timeout';
        await fail(`notify command timed out after ${config.timeoutSeconds}s on ${notice.kind}`);
      } else {
        cmd = 'failed';
        if (r.result === 'exit') {
          const err = oneLine(r.stderr).slice(0, 200);
          await fail(`notify command exited ${r.code ?? r.signal} on ${notice.kind}: ${err}`);
        } else await fail(`notify command failed on ${notice.kind}: ${r.message}`);
      }
    }
    await emit({ type: 'notify', kind: notice.kind, outbox: wrote, command: cmd, ms: Date.now() - t0 });
  }

  return {
    enabled,
    outbox,
    send(body) {
      if (!enabled) return;
      const notice: Notice = {
        ts: isoSeconds(clock.now()),
        runId,
        runDir,
        workdir,
        ...body,
        summary: oneLine(body.summary),
      };
      chain = chain.then(() => deliver(notice)).catch(() => {});
    },
    async flush() {
      try {
        await chain;
      } catch {
        /* never rejects */
      }
    },
  };
}

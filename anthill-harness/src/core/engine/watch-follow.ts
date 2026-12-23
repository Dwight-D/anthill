import { hostname } from 'node:os';
import { open } from 'node:fs/promises';
import { systemClock } from '../clock.ts';
import { pidAlive, RunLock } from '../fsutil.ts';
import type { HarnessEvent } from '../store/event-log.ts';
import { createRunStore, type RunStatus } from '../store/run-store.ts';
import { fmt } from './status.ts';
import { formatWatchValue } from './watchdog.ts';

/** The line `watch` prints for an event, or undefined when the event has none. */
export function watchLine(e: HarnessEvent): string | undefined {
  const frame = typeof e.frame === 'string' ? e.frame : '-';
  const rule = String(e.rule);
  switch (e.type) {
    case 'push':
      return `${e.frame} push ${e.child}${e.task ? ` task=${e.task}` : ''}`;
    case 'pop':
      return `${e.frame} pop ${e.outcome} max=${fmt(Number(e.maxContextTokens ?? 0))}`;
    case 'descent':
      return `${e.frame} descend ${e.child} from ${e.from ?? 'line'}${e.readOnly ? ' read-only' : ''} ${e.tier}${e.bet ? ` bet ${e.bet}` : ''}`;
    case 'answer':
      return `${e.frame} answer happened=${e.happened ?? e.facts} ground=${e.ground ?? '-'}`;
    case 'judge':
      return `${e.frame} judge ${e.child} ${e.verdict}${e.task ? ` task=${e.task}` : ''}`;
    case 'watchdog':
      return `${frame} watchdog ${rule} value=${formatWatchValue(rule, Number(e.value))} threshold=${formatWatchValue(rule, Number(e.threshold))}`;
    case 'watchdog_clear':
      return `${frame} watchdog clear ${rule} value=${formatWatchValue(rule, Number(e.value))} (${e.reason})`;
    case 'watchdog_stop':
      return `${frame} watchdog STOP ${rule} value=${formatWatchValue(rule, Number(e.value))} threshold=${formatWatchValue(rule, Number(e.threshold))}: run interrupted, resumable`;
    case 'run_end':
      return `run end ${e.status}`;
    default:
      return undefined;
  }
}

export interface FollowOptions {
  out(line: string): void;
  pollMs?: number;
  sleep?(ms: number): Promise<void>;
}
export interface FollowResult {
  status: RunStatus;
  ended: 'finished' | 'process_gone';
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Follow `<runDir>/events.jsonl` until the run ends or its process is gone. Read-only. */
export async function followRun(runDir: string, opts: FollowOptions): Promise<FollowResult> {
  const sleep = opts.sleep ?? defaultSleep;
  const pollMs = opts.pollMs ?? 1000;
  const file = `${runDir}/events.jsonl`;
  const run = createRunStore(runDir, systemClock);
  let offset = 0;
  let partial = '';

  async function drain(): Promise<void> {
    let fh;
    try {
      fh = await open(file, 'r');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw e;
    }
    try {
      const size = (await fh.stat()).size;
      if (size <= offset) return;
      const buf = Buffer.alloc(size - offset);
      const { bytesRead } = await fh.read(buf, 0, buf.length, offset);
      offset += bytesRead;
      partial += buf.subarray(0, bytesRead).toString('utf8');
    } finally {
      await fh.close();
    }
    const parts = partial.split('\n');
    partial = parts.pop() ?? '';
    for (const l of parts) {
      if (l.trim() === '') continue;
      let ev: HarnessEvent;
      try {
        ev = JSON.parse(l) as HarnessEvent;
      } catch {
        continue;
      }
      const line = watchLine(ev);
      if (line !== undefined) opts.out(line);
    }
  }

  const lockLive = async (): Promise<boolean> => {
    const lock = await RunLock.read(runDir);
    if (!lock) return false;
    return lock.host !== hostname() || pidAlive(lock.pid);
  };

  for (;;) {
    await drain();
    if (!(await lockLive())) {
      await drain();
      const last = await run.load();
      if (last.status !== 'running') {
        opts.out(`run ${last.id} ${last.status}`);
        return { status: last.status, ended: 'finished' };
      }
      opts.out(`run ${last.id} stopped: no live process (status running)`);
      return { status: 'running', ended: 'process_gone' };
    }
    await sleep(pollMs);
  }
}

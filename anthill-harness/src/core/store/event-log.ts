import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Clock } from '../clock.ts';
import { isoSeconds } from '../clock.ts';
import { readTextIfExists, serialized } from '../fsutil.ts';

export type HarnessEvent = { ts: string; frame?: string; type: string } & Record<string, unknown>;
export interface EventLog {
  append(e: Omit<HarnessEvent, 'ts'>): Promise<void>;
  read(filter?: { frame?: string; types?: string[] }): Promise<HarnessEvent[]>;
}

/** Append-only `events.jsonl`, one JSON object per line. */
export function createEventLog(runDir: string, clock: Clock): EventLog {
  const file = `${runDir}/events.jsonl`;
  return {
    append(e) {
      return serialized(file, async () => {
        await mkdir(dirname(file), { recursive: true });
        const line = JSON.stringify({ ts: isoSeconds(clock.now()), ...e });
        await appendFile(file, line + '\n', 'utf8');
      });
    },
    async read(filter) {
      const txt = await readTextIfExists(file);
      if (!txt) return [];
      return txt
        .split('\n')
        .filter((l) => l.trim() !== '')
        .flatMap((l) => {
          try {
            return [JSON.parse(l) as HarnessEvent];
          } catch {
            return []; // truncated line (killed process)
          }
        })
        .filter((ev) => !filter?.frame || ev.frame === filter.frame)
        .filter((ev) => !filter?.types || filter.types.includes(ev.type));
    },
  };
}

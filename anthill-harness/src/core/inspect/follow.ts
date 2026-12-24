import { open } from 'node:fs/promises';
import type { HarnessEvent } from '../store/event-log.ts';

/**
 * Read `events.jsonl` from a byte offset to the end and return the complete lines only.
 * The returned offset is past the last complete line, so a truncated last line is read again later.
 * A line that does not parse is skipped, but its offset is still consumed.
 */
export async function readEventsFrom(file: string, offset: number): Promise<{ events: { offset: number; event: HarnessEvent }[]; offset: number }> {
  let fh;
  try {
    fh = await open(file, 'r');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { events: [], offset };
    throw e;
  }
  try {
    const size = (await fh.stat()).size;
    if (size < offset) offset = 0; // the file was replaced
    if (size === offset) return { events: [], offset };
    const buf = Buffer.alloc(size - offset);
    const { bytesRead } = await fh.read(buf, 0, buf.length, offset);
    const events: { offset: number; event: HarnessEvent }[] = [];
    let start = 0;
    for (;;) {
      const nl = buf.indexOf(0x0a, start);
      if (nl === -1 || nl >= bytesRead) break;
      const line = buf.subarray(start, nl).toString('utf8');
      start = nl + 1;
      if (line.trim() === '') continue;
      try {
        events.push({ offset: offset + start, event: JSON.parse(line) as HarnessEvent });
      } catch {
        // truncated or damaged line: skipped
      }
    }
    return { events, offset: offset + start };
  } finally {
    await fh.close();
  }
}

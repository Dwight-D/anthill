import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { readTextIfExists, serialized } from '../fsutil.ts';
import { descentFrom, descentReadOnly, type Bet, type Descent, type FrameRecord, type FrameState, type Outcome } from './frame-store.ts';
import { rowsEqual } from '../tools/question-tools.ts';
import type { Tier } from '../provider.ts';

/** Append-only `line.md`: the readable record of a questions run (DESCENT_SPEC). */
export interface LineLog {
  state(frameId: string, s: FrameState, restatedAfter?: string, prevRow?: Bet[]): Promise<void>;
  /** `parentTook`: what the parent had taken in with its own tools since its last stated frame. */
  descent(parentId: string, childId: string, d: Descent, tier: Tier, parentTook?: string): Promise<void>;
  returned(child: FrameRecord, outcome: Outcome | string, summary: string): Promise<void>;
}

function rowLines(row: Bet[], prev: Bet[] | undefined): string[] {
  const mark = !prev ? 'laid out' : rowsEqual(prev, row) ? 'unchanged' : 'changed';
  return [`Row (${mark}):`, ...row.map((b) => `- ${b.name} (${b.standing}): ${b.why}`)];
}

function bullets(label: string, items: string[]): string[] {
  return items.length === 0 ? [] : [`${label}:`, ...items.map((x) => `- ${x}`)];
}

export function createLineLog(runDir: string, stamp: () => string): LineLog {
  const file = `${runDir}/line.md`;
  const write = (lines: string[]) =>
    serialized(file, async () => {
      await mkdir(dirname(file), { recursive: true });
      const head = (await readTextIfExists(file)) === undefined ? '# Line\n' : '';
      await appendFile(file, `${head}\n${lines.join('\n')}\n`, 'utf8');
    });
  return {
    state(frameId, s, restatedAfter, prevRow) {
      return write([
        `## ${stamp()} ${frameId} states (v${s.version})${restatedAfter ? ` after ${restatedAfter}` : ''}`,
        `Want: ${s.want}`,
        ...bullets('Picture', s.picture),
        ...(s.bar ? [`Bar: ${s.bar}`] : []),
        ...(s.row.length > 0 || prevRow ? rowLines(s.row, prevRow) : []),
        ...(s.assumptions.length > 0 ? ['Assumptions:', ...s.assumptions.map((x) => `- ${x.what} (check: ${x.check})`)] : []),
      ]);
    },
    descent(parentId, childId, d, tier, parentTook) {
      return write([
        `## ${stamp()} ${parentId} descends to ${childId} (from ${descentFrom(d)}, ${descentReadOnly(d) ? 'read-only' : 'may change'}, ${tier})`,
        `Bet: ${d.bet}: ${d.why}`,
        `For: ${d.for}`,
        `Expects: ${d.expect}`,
        `Changes: ${d.changes}`,
        `Worth: ${d.worth}`,
        ...(parentTook ? [`Parent since its last state: ${parentTook}`] : []),
      ]);
    },
    returned(child, outcome, summary) {
      const to = child.parent ?? 'run';
      if (child.answer) {
        const a = child.answer;
        return write([
          `## ${stamp()} ${child.id} answers ${to}`,
          ...bullets('Happened', a.happened),
          `Surprise: ${a.surprise}`,
          `Left: ${a.left}`,
          ...(a.above ? [`Above: ${a.above}`] : []),
          `Ground: ${a.ground}`,
          ...bullets('Pointers', a.pointers),
        ]);
      }
      return write([
        `## ${stamp()} ${child.id} returns to ${to} without an answer (${outcome})`,
        summary.split('\n', 1)[0] ?? '',
      ]);
    },
  };
}

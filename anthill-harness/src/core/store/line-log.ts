import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { readTextIfExists, serialized } from '../fsutil.ts';
import { descentFrom, descentReadOnly, type Descent, type FrameRecord, type FrameState, type Outcome, type Row } from './frame-store.ts';
import type { Tier } from '../provider.ts';

/** Append-only `line.md`: the readable record of the line of questions (DESCENT_SPEC). */
export interface LineLog {
  state(frameId: string, s: FrameState, openQuestions: boolean, restatedAfter?: string, prevRow?: Row): Promise<void>;
  /** `parentTook`: what the parent had taken in with its own tools since its last stated frame. */
  descent(parentId: string, childId: string, d: Descent, tier: Tier, parentTook?: string): Promise<void>;
  returned(child: FrameRecord, outcome: Outcome | string, summary: string): Promise<void>;
}

function rowsEqual(a: Row, b: Row): boolean {
  return a.kind === b.kind && a.items.length === b.items.length && a.items.every((x, i) => x.name === b.items[i]?.name && x.status === b.items[i]?.status);
}

function rowLines(row: Row | undefined, prev: Row | undefined): string[] {
  if (!row) {
    if (!prev) return [];
    const open = prev.items.filter((i) => i.status === 'open').map((i) => i.name);
    return [`Row dropped (${prev.kind}; ${open.length > 0 ? `open items: ${open.join(', ')}` : 'no open item'})`];
  }
  const mark = !prev || prev.kind !== row.kind ? ', laid out' : rowsEqual(prev, row) ? '' : ', changed';
  return [`Row (${row.kind}${mark}):`, ...row.items.map((i) => `- ${i.name}: ${i.status}`)];
}

function bullets(label: string, items: string[]): string[] {
  return items.length === 0 ? [] : [`${label}:`, ...items.map((x) => `- ${x}`)];
}

export function createLineLog(runDir: string, stamp: () => string): LineLog {
  const file = `${runDir}/line.md`;
  const write = (lines: string[]) =>
    serialized(file, async () => {
      await mkdir(dirname(file), { recursive: true });
      const head = (await readTextIfExists(file)) === undefined ? '# Line of questions\n' : '';
      await appendFile(file, `${head}\n${lines.join('\n')}\n`, 'utf8');
    });
  return {
    state(frameId, s, openQuestions, restatedAfter, prevRow) {
      return write([
        `## ${stamp()} ${frameId} states (v${s.version})${restatedAfter ? ` after ${restatedAfter}` : ''}`,
        `Want: ${s.want}`,
        ...bullets('Facts', s.facts),
        ...(openQuestions ? bullets('Open questions', s.open) : []),
        ...(s.now ? [`Now: ${s.now}`] : []),
        ...rowLines(s.row, prevRow),
      ]);
    },
    descent(parentId, childId, d, tier, parentTook) {
      return write([
        `## ${stamp()} ${parentId} descends to ${childId} (from ${descentFrom(d)}, ${descentReadOnly(d) ? 'read-only' : 'may change'}, ${tier})`,
        `Question: ${d.question}`,
        ...(d.item ? [`Item: ${d.item.name} of a row of ${d.item.kind} (others: ${d.item.others.join(', ')})`] : []),
        `Used for: ${d.use}`,
        ...(parentTook ? [`Parent since its last state: ${parentTook}`] : []),
      ]);
    },
    returned(child, outcome, summary) {
      const to = child.parent ?? 'run';
      if (child.answer) {
        const a = child.answer;
        return write([
          `## ${stamp()} ${child.id} answers ${to}${child.descent?.item ? ` for item ${child.descent.item.name}` : ''}`,
          ...bullets('Facts', a.facts),
          ...(a.toward ? [`Toward: ${a.toward}`] : []),
          ...(a.reframe ? [`Changes the picture: ${a.reframe}`] : []),
          ...(a.left ? [`Left: ${a.left}`] : []),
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

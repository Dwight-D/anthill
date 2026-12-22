import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { readTextIfExists, serialized } from '../fsutil.ts';
import { descentFrom, descentReadOnly, type Descent, type FrameRecord, type FrameState, type Outcome } from './frame-store.ts';
import type { Tier } from '../provider.ts';

/** Append-only `line.md`: the readable record of the line of questions (DESCENT_SPEC). */
export interface LineLog {
  state(frameId: string, s: FrameState, openQuestions: boolean, restatedAfter?: string): Promise<void>;
  /** `parentTook`: what the parent had taken in with its own tools since its last stated frame. */
  descent(parentId: string, childId: string, d: Descent, tier: Tier, parentTook?: string): Promise<void>;
  returned(child: FrameRecord, outcome: Outcome | string, summary: string): Promise<void>;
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
    state(frameId, s, openQuestions, restatedAfter) {
      return write([
        `## ${stamp()} ${frameId} states (v${s.version})${restatedAfter ? ` after ${restatedAfter}` : ''}`,
        `Want: ${s.want}`,
        ...bullets('Facts', s.facts),
        ...(openQuestions ? bullets('Open questions', s.open) : []),
        ...(s.now ? [`Now: ${s.now}`] : []),
      ]);
    },
    descent(parentId, childId, d, tier, parentTook) {
      return write([
        `## ${stamp()} ${parentId} descends to ${childId} (from ${descentFrom(d)}, ${descentReadOnly(d) ? 'read-only' : 'may change'}, ${tier})`,
        `Question: ${d.question}`,
        `Used for: ${d.use}`,
        ...(parentTook ? [`Parent since its last state: ${parentTook}`] : []),
      ]);
    },
    returned(child, outcome, summary) {
      const to = child.parent ?? 'run';
      if (child.answer) {
        const a = child.answer;
        return write([
          `## ${stamp()} ${child.id} answers ${to}`,
          ...bullets('Facts', a.facts),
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

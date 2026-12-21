import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { readTextIfExists, serialized } from '../fsutil.ts';
import type { Descent, FrameRecord, FrameState, Outcome } from './frame-store.ts';
import type { Tier } from '../provider.ts';

/** Append-only `line.md`: the readable record of the line of questions (DESCENT_SPEC). */
export interface LineLog {
  state(frameId: string, s: FrameState, openQuestions: boolean, restatedAfter?: string): Promise<void>;
  descent(parentId: string, childId: string, d: Descent, tier: Tier): Promise<void>;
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
    descent(parentId, childId, d, tier) {
      return write([
        `## ${stamp()} ${parentId} descends to ${childId} (${d.way}, ${tier})`,
        `Question: ${d.question}`,
        `Used for: ${d.use}`,
      ]);
    },
    returned(child, outcome, summary) {
      const to = child.parent ?? 'run';
      if (child.answer) {
        const a = child.answer;
        return write([
          `## ${stamp()} ${child.id} answers ${to} (${a.way ?? child.descent?.way ?? 'answer'})`,
          ...bullets('Facts', a.facts),
          ...(a.reframe ? [`Changes the picture: ${a.reframe}`] : []),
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

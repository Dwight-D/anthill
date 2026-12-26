import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { readTextIfExists, serialized } from '../fsutil.ts';
import { betsOf, descentBet, descentFrom, descentReadOnly, pictureOf, type Bet, type Descent, type FrameRecord, type FrameState, type Outcome, type Trial } from './frame-store.ts';
import { rowsEqual } from '../tools/question-tools.ts';
import type { Tier } from '../provider.ts';

/** Append-only `line.md`: the readable record of a questions run (DESCENT_SPEC). */
export interface LineLog {
  state(frameId: string, s: FrameState, restatedAfter?: string, prevRow?: Bet[]): Promise<void>;
  /** `parentTook`: what the parent had taken in with its own tools since its last stated frame. */
  descent(parentId: string, childId: string, d: Descent, tier: Tier, parentTook?: string): Promise<void>;
  returned(child: FrameRecord, outcome: Outcome | string, summary: string): Promise<void>;
  trial(parentId: string, t: Trial, tier: Tier): Promise<void>;
  trialDelivered(parentId: string, t: Trial, kids: FrameRecord[]): Promise<void>;
}

function rowLines(row: Bet[], prev: Bet[] | undefined): string[] {
  const mark = !prev ? 'laid out' : rowsEqual(prev, row) ? 'unchanged' : 'changed';
  return [`Row (${mark}):`, ...row.map((b) => `- ${b.name} (${b.standing}): ${b.why}`)];
}

function bullets(label: string, items: string[] | undefined): string[] {
  return !Array.isArray(items) || items.length === 0 ? [] : [`${label}:`, ...items.map((x) => `- ${x}`)];
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);
const field = (label: string, v: unknown): string[] => {
  const s = str(v);
  return s === undefined ? [] : [`${label}: ${s}`];
};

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
      const row = betsOf(s);
      const assumptions = Array.isArray(s.assumptions) ? s.assumptions : [];
      return write([
        `## ${stamp()} ${frameId} states (v${s.version})${restatedAfter ? ` after ${restatedAfter}` : ''}`,
        ...field('Want', s.want),
        ...bullets('Picture', pictureOf(s)),
        ...bullets('Readings', s.readings),
        ...field('Bar', s.bar),
        ...(row.length > 0 || prevRow ? rowLines(row, prevRow) : []),
        ...(assumptions.length > 0 ? ['Assumptions:', ...assumptions.map((x) => `- ${x.what} (check: ${x.check})`)] : []),
      ]);
    },
    descent(parentId, childId, d, tier, parentTook) {
      return write([
        `## ${stamp()} ${parentId} descends to ${childId} (${d.trial ? `rival ${d.trial.index} of ${d.trial.of}, ` : ''}from ${descentFrom(d)}, ${descentReadOnly(d) ? 'read-only' : 'may change'}, ${tier})`,
        `Bet: ${descentBet(d)}${str(d.why) ? `: ${d.why}` : ''}`,
        ...field('For', d.for),
        ...field('Expects', d.expect),
        ...field('Changes', d.changes),
        ...field('Worth', d.worth),
        ...field('Compared', d.compared),
        ...field('How', d.how),
        ...(parentTook ? [`Parent since its last state: ${parentTook}`] : []),
      ]);
    },
    trial(parentId, t, tier) {
      return write([
        `## ${stamp()} ${parentId} holds trial ${t.id} (${t.rivals.length} rivals, from context, read-only, ${tier})`,
        ...field('For', t.for),
        ...field('Changes', t.changes),
        ...field('Worth', t.worth),
        'Rivals:',
        ...t.rivals.map((r) => `- ${r.bet} (expects: ${r.expect})`),
      ]);
    },
    trialDelivered(parentId, t, kids) {
      return write([
        `## ${stamp()} trial ${t.id} delivered to ${parentId}`,
        ...kids.map((k) => `- ${k.id} ${descentBet(k.descent)}: ${k.answer ? 'answered' : (k.outcome ?? 'failed')}`),
      ]);
    },
    returned(child, outcome, summary) {
      const to = child.parent ?? 'run';
      if (child.answer) {
        const a = child.answer;
        return write([
          `## ${stamp()} ${child.id} answers ${to}`,
          ...bullets('Happened', a.happened),
          ...field('Surprise', a.surprise),
          ...field('Left', a.left),
          ...field('Above', a.above),
          ...field('Ground', a.ground),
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

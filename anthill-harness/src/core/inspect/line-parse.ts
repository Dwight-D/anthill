import type { Assumption, Bet, FrameState, Standing } from '../store/frame-store.ts';

export interface ParsedVersion {
  frame: string;
  at: string;
  version: number;
  restatedAfter: string[];
  state: FrameState;
}

const HEAD = /^## (\S+) (F-\d+) states \(v(\d+)\)(?: after (.+))?$/;
const LABEL = /^(Want|Picture|Readings|Bar|Row \([^)]*\)|Assumptions):(?: (.*))?$/;
const BET = /^- (.+?) \((untried|promising|good-enough|dead)\): ?(.*)$/;
const ASSUME = /^- (.*) \(check: (.*)\)$/;

/** State versions out of `line.md` (entry format of line-log.ts `state`). Runs made before `states/` existed have only this. */
export function parseLineStates(text: string): ParsedVersion[] {
  const out: ParsedVersion[] = [];
  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length) {
    const m = HEAD.exec(lines[i]!);
    if (!m) {
      i++;
      continue;
    }
    const head = { at: m[1]!, frame: m[2]!, version: Number(m[3]), after: m[4] };
    i++;
    const fields: Record<string, string[]> = {};
    let cur: string | undefined;
    for (; i < lines.length && !lines[i]!.startsWith('## '); i++) {
      const l = lines[i]!;
      const lm = LABEL.exec(l);
      if (lm) {
        cur = lm[1]!.startsWith('Row') ? 'Row' : lm[1]!;
        fields[cur] = lm[2] !== undefined && lm[2] !== '' ? [lm[2]] : [];
      } else if (cur) fields[cur]!.push(l);
    }
    const bullets = (k: string): string[] => (fields[k] ?? []).filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
    const row: Bet[] = [];
    for (const l of fields.Row ?? []) {
      const bm = BET.exec(l);
      if (bm) row.push({ name: bm[1]!, why: bm[3]!, standing: bm[2] as Standing });
    }
    const assumptions: Assumption[] = [];
    for (const l of fields.Assumptions ?? []) {
      const am = ASSUME.exec(l);
      if (am) assumptions.push({ what: am[1]!, check: am[2]! });
    }
    const state: FrameState = {
      want: (fields.Want ?? []).join('\n').trim(),
      picture: bullets('Picture'),
      ...(fields.Readings ? { readings: bullets('Readings') } : {}),
      ...(fields.Bar ? { bar: fields.Bar.join('\n').trim() } : {}),
      row,
      assumptions,
      newest: [],
      version: head.version,
      at: head.at,
    };
    out.push({ frame: head.frame, at: head.at, version: head.version, restatedAfter: head.after ? head.after.split(', ') : [], state });
  }
  // newest = picture lines absent from the previous version of the same frame
  const prev = new Map<string, string[]>();
  for (const v of out) {
    const before = prev.get(v.frame) ?? [];
    const fresh = v.state.picture.filter((p) => !before.includes(p));
    v.state.newest = fresh.slice(-2);
    prev.set(v.frame, v.state.picture);
  }
  return out;
}

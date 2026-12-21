import { atomicWrite, readTextIfExists, serialized } from '../fsutil.ts';
import { estimateTokens } from '../tokens.ts';
import type { InquiryProposal } from './frame-store.ts';

/** The lead's concept map and decisions (LEAD_SPEC §3, §5): `<run>/map.json`, rendered to `map.md` and `decisions.md`. */

export type Confidence = 'known' | 'assumed' | 'unknown';
export const SUMMARY_MAX_CHARS = 400;

export interface Concept {
  name: string;
  kind: string;
  summary: string;
  pointers: string[];
  confidence: Confidence;
  /** `lead`, or the id of the inquiry that proposed it. */
  source: string;
}
export interface Relation {
  from: string;
  verb: string;
  to: string;
  note?: string;
  source: string;
  /** Set on the `decided` relation a decision adds; `to` is then the choice, not a concept. */
  decision?: number;
}
export interface Decision {
  n: number;
  at: string;
  question: string;
  options: string[];
  choice: string;
  rationale: string;
  concepts: string[];
}
export interface MapData {
  kinds: Record<string, string>;
  concepts: Concept[];
  relations: Relation[];
  decisions: Decision[];
}

export const SEED_KINDS: Record<string, string> = {
  component: 'a part with a responsibility',
  abstraction: 'an idea the material is organised around',
  flow: 'how something moves through the parts',
  data: 'a shape of information',
  constraint: 'a rule that must hold',
  question: 'something not yet known',
};

export interface NoteInput {
  name: string;
  kind?: string;
  summary?: string;
  pointers?: string[];
  confidence?: Confidence;
}
export interface MergeResult {
  added: string[];
  updated: string[];
  conflicts: string[];
  relations: number;
  skippedRelations: number;
}
export interface ViewOptions {
  focus?: string;
  radius?: number;
  kinds?: string[];
}

export class MapError extends Error {}

const key = (s: string): string => s.trim().toLowerCase();

export function emptyMap(): MapData {
  return { kinds: { ...SEED_KINDS }, concepts: [], relations: [], decisions: [] };
}

export interface MapStore {
  read(): Promise<MapData>;
  /** Add or update a concept; fields given replace fields stored. Creating needs kind and summary. */
  note(input: NoteInput, source?: string): Promise<{ created: boolean; concept: Concept }>;
  relate(r: { from: string; verb: string; to: string; note?: string }, source?: string): Promise<void>;
  addKind(name: string, meaning: string): Promise<void>;
  view(opts: ViewOptions, maxTokens: number): Promise<string>;
  /** Merge an inquiry's proposed entries (LEAD_SPEC §4): lead entries are never overwritten. */
  merge(proposal: InquiryProposal, inquiryId: string): Promise<MergeResult>;
  decide(d: Omit<Decision, 'n'>): Promise<Decision>;
  /** The named concepts as a brief block (summaries and pointers); throws MapError on unknown names. */
  describe(names: string[]): Promise<string>;
  /** Names with no concept. */
  unknown(names: string[]): Promise<string[]>;
}

const relSentence = (r: Relation): string =>
  r.decision !== undefined
    ? `${r.from} decided: ${r.to} (D${r.decision}).`
    : `${r.from} ${r.verb} ${r.to}${r.note ? `: ${r.note}` : ''}.`;

function find(m: MapData, name: string): Concept | undefined {
  const k = key(name);
  return m.concepts.find((c) => key(c.name) === k);
}

function conceptLine(c: Concept, withPointers: boolean): string {
  let out = `- ${c.name} — ${c.summary} [${c.confidence}]`;
  if (withPointers && c.pointers.length > 0) out += `\n  pointers: ${c.pointers.join('; ')}`;
  return out;
}

/** The map as an outline: concepts by kind, then relations as sentences. */
export function renderMapOutline(m: MapData, opts: { pointers: boolean; subset?: Set<string> }): string {
  const lines: string[] = [];
  const visible = (c: Concept): boolean => !opts.subset || opts.subset.has(key(c.name));
  for (const kind of Object.keys(m.kinds)) {
    const cs = m.concepts.filter((c) => c.kind === kind && visible(c));
    if (cs.length === 0) continue;
    lines.push(`## ${kind}`, ...cs.map((c) => conceptLine(c, opts.pointers)), '');
  }
  const rels = m.relations.filter((r) => !opts.subset || (opts.subset.has(key(r.from)) && (r.decision !== undefined || opts.subset.has(key(r.to)))));
  if (rels.length > 0) lines.push('## relations', ...rels.map((r) => `- ${relSentence(r)}`), '');
  return lines.join('\n').trimEnd();
}

function renderMapFile(m: MapData): string {
  const out: string[] = ['# Concept map', '', '## Kinds', ...Object.entries(m.kinds).map(([k, v]) => `- ${k}: ${v}`), ''];
  for (const kind of Object.keys(m.kinds)) {
    const cs = m.concepts.filter((c) => c.kind === kind);
    if (cs.length === 0) continue;
    out.push(`## ${kind}`);
    for (const c of cs) {
      out.push(`- **${c.name}** — ${c.summary} [${c.confidence}; source ${c.source}]`);
      if (c.pointers.length > 0) out.push(`  - pointers: ${c.pointers.join('; ')}`);
    }
    out.push('');
  }
  if (m.relations.length > 0) out.push('## Relations', ...m.relations.map((r) => `- ${relSentence(r)}`), '');
  return out.join('\n').trimEnd() + '\n';
}

function renderDecisionsFile(m: MapData): string {
  const out: string[] = ['# Decisions', ''];
  for (const d of m.decisions) {
    out.push(
      `## D${d.n}: ${d.question}`,
      `Date: ${d.at}`,
      `Options: ${d.options.join(' | ')}`,
      `Choice: ${d.choice}`,
      `Rationale: ${d.rationale}`,
      ...(d.concepts.length > 0 ? [`Concepts: ${d.concepts.join(', ')}`] : []),
      '',
    );
  }
  return out.join('\n').trimEnd() + '\n';
}

export function createMapStore(runDir: string, now: () => string = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z')): MapStore {
  const file = `${runDir}/map.json`;

  async function load(): Promise<MapData> {
    const txt = await readTextIfExists(file);
    if (txt === undefined) return emptyMap();
    const d = JSON.parse(txt) as Partial<MapData>;
    return {
      kinds: d.kinds ?? { ...SEED_KINDS },
      concepts: d.concepts ?? [],
      relations: d.relations ?? [],
      decisions: d.decisions ?? [],
    };
  }
  async function save(m: MapData): Promise<void> {
    await atomicWrite(file, JSON.stringify(m, null, 2) + '\n');
    await atomicWrite(`${runDir}/map.md`, renderMapFile(m));
    if (m.decisions.length > 0) await atomicWrite(`${runDir}/decisions.md`, renderDecisionsFile(m));
  }
  /** Read-modify-write one change; `fn` mutates and returns a result. */
  const change = <T>(fn: (m: MapData) => T): Promise<T> =>
    serialized(file, async () => {
      const m = await load();
      const r = fn(m);
      await save(m);
      return r;
    });

  function checkSummary(summary: string): void {
    if (summary.trim() === '') throw new MapError('summary must not be empty');
    if (summary.length > SUMMARY_MAX_CHARS) throw new MapError(`summary too long: ${summary.length} chars, max ${SUMMARY_MAX_CHARS}`);
  }
  function checkKind(m: MapData, kind: string): void {
    if (!Object.hasOwn(m.kinds, kind)) {
      throw new MapError(`unknown kind: ${kind}; kinds: ${Object.keys(m.kinds).join(', ')} (add one with map_kind)`);
    }
  }
  function addRelation(m: MapData, r: Omit<Relation, 'source'>, source: string): void {
    const dup = m.relations.find((x) => x.decision === undefined && key(x.from) === key(r.from) && x.verb === r.verb && key(x.to) === key(r.to));
    if (dup) {
      if (r.note !== undefined) dup.note = r.note;
      return;
    }
    m.relations.push({ ...r, source });
  }

  return {
    read: load,
    note(input, source = 'lead') {
      return change((m) => {
        if (input.name.trim() === '') throw new MapError('name must not be empty');
        const existing = find(m, input.name);
        if (input.kind !== undefined) checkKind(m, input.kind);
        if (input.summary !== undefined) checkSummary(input.summary);
        if (!existing) {
          if (input.kind === undefined || input.summary === undefined) throw new MapError('a new concept needs kind and summary');
          const c: Concept = {
            name: input.name.trim(),
            kind: input.kind,
            summary: input.summary,
            pointers: input.pointers ?? [],
            confidence: input.confidence ?? 'assumed',
            source,
          };
          m.concepts.push(c);
          return { created: true, concept: c };
        }
        if (input.kind !== undefined) existing.kind = input.kind;
        if (input.summary !== undefined) existing.summary = input.summary;
        if (input.pointers !== undefined) existing.pointers = input.pointers;
        if (input.confidence !== undefined) existing.confidence = input.confidence;
        existing.source = source;
        return { created: false, concept: existing };
      });
    },
    relate(r, source = 'lead') {
      return change((m) => {
        if (r.verb.trim() === '') throw new MapError('verb must not be empty');
        const missing = [r.from, r.to].filter((n) => !find(m, n));
        if (missing.length > 0) throw new MapError(`unknown concepts: ${missing.join(', ')} (map_note them first)`);
        addRelation(m, { from: find(m, r.from)!.name, verb: r.verb, to: find(m, r.to)!.name, ...(r.note ? { note: r.note } : {}) }, source);
      });
    },
    addKind(name, meaning) {
      return change((m) => {
        if (name.trim() === '' || meaning.trim() === '') throw new MapError('name and meaning must not be empty');
        if (Object.hasOwn(m.kinds, name)) throw new MapError(`kind exists: ${name}`);
        m.kinds[name] = meaning;
      });
    },
    async view(opts, maxTokens) {
      const m = await load();
      let subset: Set<string> | undefined;
      if (opts.focus !== undefined) {
        const center = find(m, opts.focus);
        if (!center) throw new MapError(`unknown concept: ${opts.focus}`);
        subset = new Set([key(center.name)]);
        let frontier = [key(center.name)];
        for (let i = 0; i < (opts.radius ?? 1); i++) {
          const next: string[] = [];
          for (const r of m.relations) {
            if (r.decision !== undefined) continue;
            const a = key(r.from);
            const b = key(r.to);
            if (frontier.includes(a) && !subset.has(b)) (subset.add(b), next.push(b));
            if (frontier.includes(b) && !subset.has(a)) (subset.add(a), next.push(a));
          }
          frontier = next;
        }
      }
      if (opts.kinds !== undefined) {
        const kinds = new Set(opts.kinds);
        const keep = new Set(m.concepts.filter((c) => kinds.has(c.kind) && (!subset || subset.has(key(c.name)))).map((c) => key(c.name)));
        subset = keep;
      }
      if (m.concepts.length === 0) return 'the map is empty';
      const lines: string[] = [];
      let used = 0;
      let cutConcepts = 0;
      let cutRelations = 0;
      const push = (line: string): boolean => {
        const t = estimateTokens(line + '\n');
        if (used + t > maxTokens) return false;
        used += t;
        lines.push(line);
        return true;
      };
      const visible = (c: Concept): boolean => !subset || subset.has(key(c.name));
      for (const kind of Object.keys(m.kinds)) {
        const cs = m.concepts.filter((c) => c.kind === kind && visible(c));
        if (cs.length === 0) continue;
        if (!push(`## ${kind}`)) {
          cutConcepts += cs.length;
          continue;
        }
        for (const c of cs) if (!push(conceptLine(c, opts.focus !== undefined))) cutConcepts += 1;
      }
      const rels = m.relations.filter((r) => !subset || (subset.has(key(r.from)) && (r.decision !== undefined || subset.has(key(r.to)))));
      if (rels.length > 0 && push('## relations')) {
        for (const r of rels) if (!push(`- ${relSentence(r)}`)) cutRelations += 1;
      } else cutRelations += rels.length;
      if (lines.length === 0 && subset) return 'no concepts match';
      if (cutConcepts > 0 || cutRelations > 0) {
        lines.push(`[cut to fit ${maxTokens} tokens: ${cutConcepts} concepts, ${cutRelations} relations not shown; use focus or kinds]`);
      }
      return lines.join('\n');
    },
    merge(proposal, id) {
      return change((m) => {
        const res: MergeResult = { added: [], updated: [], conflicts: [], relations: 0, skippedRelations: 0 };
        for (const p of proposal.concepts) {
          if (p.name.trim() === '' || p.summary.trim() === '') continue;
          const summary = p.summary.length > SUMMARY_MAX_CHARS ? p.summary.slice(0, SUMMARY_MAX_CHARS) : p.summary;
          if (!Object.hasOwn(m.kinds, p.kind)) m.kinds[p.kind] = `(proposed by ${id})`;
          const existing = find(m, p.name);
          if (!existing) {
            m.concepts.push({
              name: p.name.trim(),
              kind: p.kind,
              summary,
              pointers: p.pointers ?? [],
              confidence: p.confidence ?? 'assumed',
              source: id,
            });
            res.added.push(p.name.trim());
          } else if (existing.source === 'lead') {
            if (existing.kind === p.kind && existing.summary === summary) continue;
            const name = `${existing.name} (${id} view)`;
            if (find(m, name)) continue;
            const text = `Conflict on "${existing.name}": lead has ${existing.kind}: ${existing.summary} / ${id} proposes ${p.kind}: ${summary}`;
            m.concepts.push({
              name,
              kind: 'question',
              summary: text.length > SUMMARY_MAX_CHARS ? text.slice(0, SUMMARY_MAX_CHARS) : text,
              pointers: p.pointers ?? [],
              confidence: 'unknown',
              source: id,
            });
            res.conflicts.push(name);
          } else {
            existing.kind = p.kind;
            existing.summary = summary;
            if (p.pointers !== undefined) existing.pointers = p.pointers;
            if (p.confidence !== undefined) existing.confidence = p.confidence;
            existing.source = id;
            res.updated.push(existing.name);
          }
        }
        for (const r of proposal.relations) {
          const a = find(m, r.from);
          const b = find(m, r.to);
          if (!a || !b || r.verb.trim() === '') {
            res.skippedRelations += 1;
            continue;
          }
          addRelation(m, { from: a.name, verb: r.verb, to: b.name, ...(r.note ? { note: r.note } : {}) }, id);
          res.relations += 1;
        }
        return res;
      });
    },
    decide(d) {
      return change((m) => {
        if (d.question.trim() === '' || d.choice.trim() === '') throw new MapError('question and choice must not be empty');
        const missing = d.concepts.filter((n) => !find(m, n));
        if (missing.length > 0) throw new MapError(`unknown concepts: ${missing.join(', ')}`);
        const n = m.decisions.length + 1;
        const names = d.concepts.map((c) => find(m, c)!.name);
        const rec: Decision = { ...d, concepts: names, n };
        m.decisions.push(rec);
        for (const from of names) m.relations.push({ from, verb: 'decided', to: d.choice, source: 'lead', decision: n });
        return rec;
      });
    },
    async describe(names) {
      const m = await load();
      const missing = names.filter((n) => !find(m, n));
      if (missing.length > 0) throw new MapError(`unknown concepts: ${missing.join(', ')}`);
      return names
        .map((n) => find(m, n)!)
        .map((c) => `- ${c.name} (${c.kind}): ${c.summary}${c.pointers.length > 0 ? `\n  pointers: ${c.pointers.join('; ')}` : ''}`)
        .join('\n');
    },
    async unknown(names) {
      const m = await load();
      return names.filter((n) => !find(m, n));
    },
  };
}

/** Counts for metrics: read leniently (a missing map is empty). */
export async function mapSize(runDir: string): Promise<{ concepts: number; relations: number; kinds: number; decisions: number }> {
  const m = await createMapStore(runDir).read();
  return { concepts: m.concepts.length, relations: m.relations.filter((r) => r.decision === undefined).length, kinds: Object.keys(m.kinds).length, decisions: m.decisions.length };
}

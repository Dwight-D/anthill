import { readdir } from 'node:fs/promises';
import type { Continuation, Tier } from '../provider.ts';
import type { Clock } from '../clock.ts';
import { isoSeconds } from '../clock.ts';
import { atomicWrite, nextSequence, readTextIfExists, serialized } from '../fsutil.ts';
import { rm } from 'node:fs/promises';

export type FrameKind = 'background' | 'root' | 'step' | 'delegate';
export type FrameStatus =
  | 'pending'
  | 'running'
  | 'waiting'
  | 'done'
  | 'failed'
  | 'overflow'
  | 'exhausted'
  | 'escalated';
export type Outcome = 'done' | 'partial' | 'blocked' | 'failed' | 'overflow' | 'exhausted';

/** A frame's stated want, facts and open questions. `newest` holds the facts new in this version (at most 2). */
export type RowKind = 'alternatives' | 'parts';
export type RowStatus = 'open' | 'chosen' | 'done' | 'dropped';
export interface RowItem {
  name: string;
  status: RowStatus;
}
/** A row (CONCEPTS.md §2): a short list of named items of the same depth, alternatives or parts. */
export interface Row {
  kind: RowKind;
  items: RowItem[];
}
/** Set on a descent opened for a row item: a snapshot taken at descend time. */
export interface DescentItem {
  name: string;
  kind: RowKind;
  want: string;
  others: string[];
}

export interface FrameState {
  want: string;
  facts: string[];
  open: string[];
  now?: string;
  row?: Row;
  newest: string[];
  version: number;
  at: string;
}
/** The question a descent child was opened for. */
export interface Descent {
  question: string;
  use: string;
  from: DescentFrom;
  readOnly: boolean;
  item?: DescentItem;
}
/** What a descent child starts from: the line and its question, or a fork of the parent's context. */
export type DescentFrom = 'line' | 'context';
/** Old run records carry no `from`/`readOnly`: they read as `line` and `false`. */
export const descentFrom = (d?: Partial<Descent>): DescentFrom => d?.from ?? 'line';
export const descentReadOnly = (d?: Partial<Descent>): boolean => d?.readOnly === true;
/** What a frame on a line of questions returns. */
export interface Answer {
  facts: string[];
  pointers: string[];
  reframe?: string;
  /** What stays in the world: "nothing", or the increment. Absent only on old records. */
  left?: string;
  /** For an item child: how far this moved the parent's want. */
  toward?: string;
}

export interface FrameRecord {
  id: string;
  parent?: string;
  kind: FrameKind;
  depth: number;
  task?: string;
  tier: Tier;
  /** Set when the frame starts (LEAD_SPEC §2); absent on frames of runs written without roles (worker). */
  role?: 'lead' | 'worker';
  /** Inquiry children: the depth they were commissioned at (LEAD_SPEC §4). */
  inquiry?: 'glance' | 'survey' | 'study';
  status: FrameStatus;
  anchor?: { continuation?: Continuation; version: number; contextTokens: number };
  cycles: number;
  nudges: number;
  consecutiveOverflows: number;
  pending?: PendingInput; // input for the next cycle message
  maxContextTokens: number;
  requests: number;
  outcome?: Outcome;
  files?: string[];
  /** Step and fresh-child frames: the contract the caller set at handoff. */
  contract?: StepContract;
  /** Current breadcrumb, rendered in the next cycle message's "Next" section. */
  next?: string;
  /** Set on a parent at a step child's pop; cleared by judge_step. While set, handoff
   *  and complete_step return an error (verdict gate, §5.4 B). */
  awaitingVerdict?: string; // child frame id
  /** Set on a step frame by its parent's judge_step. */
  verdict?: { kind: Verdict; reason: string; by?: 'harness' };
  /** Step frames: work-tree snapshot taken when the step was pushed. */
  baseline?: { tree: string; at: string };
  /** Step frames: the evidence the harness gathered at the pop. */
  evidence?: EvidenceRef;
  /** The frame's own assessment from complete_step. */
  assessment?: string;
  /** Questions mode: the frame's stated want, facts and open questions. */
  state?: FrameState;
  /** Questions mode: set on a child opened by descend. */
  descent?: Descent;
  /** Questions mode: the answer the frame returned. */
  answer?: Answer;
  /** Questions mode: set on a parent when a child returned; descend is refused until state clears it. Holds the child id. */
  restateDue?: string;
  createdAt: string;
  endedAt?: string;
}

/** What the next cycle message reports. Exactly one is set per cycle. */
export type PendingInput =
  | { kind: 'first' }
  | { kind: 'pop'; child: string } // read child's record + summary.md
  | { kind: 'nudge'; reason: 'no_frame_tool' | 'tool_error' }
  | { kind: 'answer'; escalation: string }
  | { kind: 'resumed' }
  | { kind: 'overflow_retry' };

/** One criterion; `check` is a shell command run in the workdir, `paths` the workdir-relative
 *  files, directories or globs the check depends on. */
export interface Criterion {
  text: string;
  check?: string;
  paths?: string[];
}
export interface StepContract {
  criteria: string; // how the pusher will judge the step's outcome
  then?: string; // what the caller does after the step returns (inherit handoffs only)
  items?: Criterion[]; // the criteria as a list, when the pusher gave one
}
export interface EvidenceRef {
  path: string; // run-dir relative: evidence/F-0003/evidence.md
  diffFiles: number | null;
  checks: number;
  passed: number;
  timedOut: number;
  auto: 'off' | 'accepted' | 'refused';
}
export type Verdict = 'accept' | 'rework' | 'reject';

export interface Charter {
  intent: string;
  criteria: string[];
  values: string[];
  baseline?: string;
  scope?: string;
}

/** Map entries an inquiry child proposes in its report (LEAD_SPEC §4). */
export interface InquiryProposal {
  concepts: { name: string; kind: string; summary: string; pointers?: string[]; confidence?: 'known' | 'assumed' | 'unknown' }[];
  relations: { from: string; verb: string; to: string; note?: string }[];
}

export type FrameIntent =
  | { kind: 'push'; brief: string; task?: string; criteria: string; items?: Criterion[]; next: string; then: string; refs: string[]; tier?: Tier; concepts?: string[] }
  | {
      kind: 'complete';
      outcome: 'done' | 'partial' | 'blocked';
      summary: string;
      files: string[];
      assessment?: string;
      charter?: Charter;
      next?: string;
    }
  | { kind: 'fail'; reason: string }
  | { kind: 'escalate'; escalation: string }
  | { kind: 'descend'; question: string; use: string; from: DescentFrom; readOnly: boolean; tier?: Tier; scope?: string; refs: string[]; line: string; item?: DescentItem }
  | { kind: 'answer'; facts: string[]; pointers: string[]; reframe?: string; left: string; toward?: string }
  /** Fresh handoff children: the result recorded by the `report` tool. */
  | { kind: 'report'; outcome: 'done' | 'partial' | 'blocked' | 'failed'; summary: string; files: string[]; proposal?: InquiryProposal };

export interface FrameStore {
  /** `head` may be a function of the new frame id, for heads that name their own frame. */
  create(rec: Omit<FrameRecord, 'id' | 'createdAt'>, head: string | ((id: string) => string)): Promise<FrameRecord>;
  get(id: string): Promise<FrameRecord>;
  update(id: string, patch: Partial<FrameRecord>): Promise<FrameRecord>;
  head(id: string): Promise<string>;
  setApproach(id: string, text: string): Promise<void>;
  approach(id: string): Promise<string | undefined>;
  setSummary(id: string, text: string): Promise<void>;
  summary(id: string): Promise<string | undefined>;
  /** Pending frame-ending intent recorded by a tool handler during the current run. */
  setIntent(id: string, intent: FrameIntent | undefined): Promise<void>;
  intent(id: string): Promise<FrameIntent | undefined>;
  list(): Promise<FrameRecord[]>;
}

/** Frames live at `frames/<id>/{frame.json, head.md, approach.md, summary.md, intent.json}`. */
export function createFrameStore(runDir: string, clock: Clock): FrameStore {
  const root = `${runDir}/frames`;
  const dirOf = (id: string) => `${root}/${id}`;

  async function get(id: string): Promise<FrameRecord> {
    const txt = await readTextIfExists(`${dirOf(id)}/frame.json`);
    if (txt === undefined) throw new Error(`frame not found: ${id}`);
    return JSON.parse(txt) as FrameRecord;
  }
  const put = (rec: FrameRecord) => atomicWrite(`${dirOf(rec.id)}/frame.json`, JSON.stringify(rec, null, 2) + '\n');
  async function required(id: string, name: string): Promise<string> {
    const t = await readTextIfExists(`${dirOf(id)}/${name}`);
    if (t === undefined) throw new Error(`${name} not found for frame ${id}`);
    return t;
  }

  return {
    async create(rec, head) {
      const { id } = await nextSequence(runDir, 'F');
      const full: FrameRecord = { ...rec, id, createdAt: isoSeconds(clock.now()) };
      await atomicWrite(`${dirOf(id)}/head.md`, typeof head === 'function' ? head(id) : head);
      await put(full);
      return full;
    },
    get,
    update(id, patch) {
      return serialized(`${dirOf(id)}/frame.json`, async () => {
        const next: FrameRecord = { ...(await get(id)), ...patch, id };
        await put(next);
        return next;
      });
    },
    head: (id) => required(id, 'head.md'),
    setApproach: (id, text) => atomicWrite(`${dirOf(id)}/approach.md`, text),
    approach: (id) => readTextIfExists(`${dirOf(id)}/approach.md`),
    setSummary: (id, text) => atomicWrite(`${dirOf(id)}/summary.md`, text),
    summary: (id) => readTextIfExists(`${dirOf(id)}/summary.md`),
    async setIntent(id, intent) {
      const f = `${dirOf(id)}/intent.json`;
      if (intent === undefined) await rm(f, { force: true });
      else await atomicWrite(f, JSON.stringify(intent));
    },
    async intent(id) {
      const t = await readTextIfExists(`${dirOf(id)}/intent.json`);
      return t === undefined ? undefined : (JSON.parse(t) as FrameIntent);
    },
    async list() {
      let names: string[] = [];
      try {
        names = await readdir(root);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      }
      const out: FrameRecord[] = [];
      for (const n of names.filter((x) => /^F-\d+$/.test(x)).sort()) out.push(await get(n));
      return out;
    },
  };
}

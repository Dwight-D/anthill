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

export type Standing = 'untried' | 'promising' | 'good-enough' | 'dead';
export interface Bet {
  name: string;
  why: string;
  standing: Standing;
}
export interface Assumption {
  what: string;
  check: string;
}
export const STANDINGS: Standing[] = ['untried', 'promising', 'good-enough', 'dead'];

/** A frame's stated want, picture (with the bar), row of bets and assumptions. `newest` holds the picture statements new in this version (at most 2). */
export interface FrameState {
  want: string;
  picture: string[];
  /** What the want could mean, each reading with what it would lead to; the root frame states at least two. */
  readings?: string[];
  bar?: string;
  row: Bet[];
  assumptions: Assumption[];
  newest: string[];
  version: number;
  at: string;
}
/** The bet a descent child was opened for, with what the parent expects and what it is worth. */
export interface Descent {
  bet: string;
  why: string;
  for: string;
  expect: string;
  changes: string;
  worth: string;
  bar?: string;
  from: DescentFrom;
  readOnly: boolean;
  /** What the way was compared against (single descents). */
  compared?: string;
  /** Whose the how is: the child's to find, or settled by the parent. Absent on trials, read-only descents without it and old records. */
  how?: DescentHow;
  /** Set on a rival of a trial. */
  trial?: { id: string; index: number; of: number };
}
/** Whose the how is on a descent that may change things. */
export type DescentHow = 'child' | 'settled';
export interface TrialRival {
  bet: string;
  why: string;
  expect: string;
}
/** Two or three bets sent down together as read-only children, one after another. */
export interface Trial {
  id: string;
  for: string;
  changes: string;
  worth: string;
  bar?: string;
  tier?: Tier;
  scope?: string;
  refs: string[];
  line: string;
  rivals: TrialRival[];
  startedAt: string;
  deliveredAt?: string;
  children?: string[];
}
/** What a descent child starts from: the line and its bet, or a fork of the parent's context. */
export type DescentFrom = 'line' | 'context';
/** Old run records carry no `from`/`readOnly`: they read as `line` and `false`. */
export const descentFrom = (d?: Partial<Descent>): DescentFrom => d?.from ?? 'line';
export const descentReadOnly = (d?: Partial<Descent>): boolean => d?.readOnly === true;
export type Ground = 'want-met' | 'worth-spent' | 'want-no-longer-holds' | 'nothing-worth-its-cost';
export const GROUNDS: Ground[] = ['want-met', 'worth-spent', 'want-no-longer-holds', 'nothing-worth-its-cost'];
/** What a frame returns to the frame above. */
export interface Answer {
  happened: string[];
  /** Set only when something turned out differently from what the level above expected. */
  surprise?: string;
  left: string;
  above?: string;
  pointers: string[];
  ground: Ground;
}

const rec = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {});
/** The picture of a stored state; reads the legacy `facts` of older records. Never throws. */
export function pictureOf(s: unknown): string[] {
  const o = rec(s);
  const v = Array.isArray(o.picture) ? o.picture : Array.isArray(o.facts) ? o.facts : [];
  return v.filter((x): x is string => typeof x === 'string');
}
/** The bets of a stored state; legacy rows (an object with items) read as none. Never throws. */
export function betsOf(s: unknown): Bet[] {
  const r = rec(s).row;
  return Array.isArray(r) ? (r as Bet[]) : [];
}
/** The bet a descent was opened for; reads the legacy `question`. Never throws. */
export function descentBet(d: unknown): string {
  const o = rec(d);
  const v = o.bet ?? o.question;
  return typeof v === 'string' ? v : '';
}

/** One stated version of a frame's state, kept as data at each `state` call (`frames/<id>/states/vN.json`). */
export interface StateVersionRecord {
  version: number;
  at: string;
  /** The child ids whose returns this version followed (one, or a trial's children). */
  restatedAfter: string[];
  restated: boolean;
  rowChanged: boolean;
  state: FrameState;
}
export const stateVersionsDir = (runDir: string, frameId: string): string => `${runDir}/frames/${frameId}/states`;
export function writeStateVersion(runDir: string, frameId: string, rec: StateVersionRecord): Promise<void> {
  return atomicWrite(`${stateVersionsDir(runDir, frameId)}/v${rec.version}.json`, `${JSON.stringify(rec, null, 2)}\n`);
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
  /** Questions mode: the frame's stated want, picture, row of bets and assumptions. */
  state?: FrameState;
  /** Questions mode: set on a child opened by descend. */
  descent?: Descent;
  /** Questions mode: the answer the frame returned. */
  answer?: Answer;
  /** Questions mode: set on a parent when a child returned; descend is refused until state clears it. Holds the child id. */
  restateDue?: string;
  /** Questions mode: trials this frame held. */
  trials?: Trial[];
  /** Questions mode: the `compared` question was put once. */
  compareAsked?: boolean;
  /** Questions mode: a how handed down as settled with nothing looked at was questioned once. */
  settledHowAsked?: boolean;
  /** Questions mode: what followed the settled-how question: the frame's next trial, child (how: child) or kept (how: settled). */
  settledHowOutcome?: 'trial' | 'child' | 'kept';
  /** Questions mode: the row-of-one question was put once. */
  rowOneAsked?: boolean;
  /** Questions mode: this frame has sent a descent or a trial down. The row-of-one question is for a first descent only: a frame that has judged an answer and has one bet left is not passing its want down. */
  descended?: boolean;
  createdAt: string;
  endedAt?: string;
}

/** What the next cycle message reports. Exactly one is set per cycle. */
export type PendingInput =
  | { kind: 'first' }
  | { kind: 'trial'; trial: string }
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
  | {
      kind: 'descend';
      bet: string;
      why: string;
      for: string;
      expect: string;
      changes: string;
      worth: string;
      bar?: string;
      from: DescentFrom;
      readOnly: boolean;
      tier?: Tier;
      scope?: string;
      refs: string[];
      line: string;
      compared?: string;
      how?: DescentHow;
    }
  | {
      kind: 'trial';
      for: string;
      changes: string;
      worth: string;
      bar?: string;
      tier?: Tier;
      scope?: string;
      refs: string[];
      line: string;
      rivals: TrialRival[];
    }
  | ({ kind: 'answer' } & Answer)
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

import { DEFAULT_CONFIG, mergeConfig, tierModels, type HarnessConfig, type Price, type PriceTable } from '../../config.ts';
import { systemClock } from '../clock.ts';
import type { Tier, TokenCounts } from '../provider.ts';
import { readTextIfExists } from '../fsutil.ts';
import { createEventLog, type HarnessEvent } from '../store/event-log.ts';
import { createFrameStore, betsOf, descentBet, descentFrom, descentReadOnly, pictureOf, type DescentFrom, type Ground, type FrameKind, type FrameRecord, type FrameStatus, type Outcome } from '../store/frame-store.ts';
import { mapSize } from '../store/map-store.ts';
import { createRunStore, type RunStatus } from '../store/run-store.ts';
import { createTaskStore, type TaskStatus } from '../store/task-store.ts';
import { comparedKind, isSurprise } from '../tools/question-tools.ts';
import { fmt } from './status.ts';

const TIERS: Tier[] = ['small', 'medium', 'large'];
const DEPTHS = ['glance', 'survey', 'study'] as const;

export interface MetricsTotals {
  requests: number;
  tokens: TokenCounts;
  usd: number;
  peakContext: number;
  toolCalls: Record<string, number>;
  delegates: Record<Tier, number>;
  /** `push_threshold` steers (lazy descent). */
  pushSteers: number;
  /** Code produced: input chars of write/edit calls plus shell calls over 300 chars. */
  producedChars: number;
  /** Tool-result chars the frame read into its context. */
  ingestedChars: number;
  /** `delegation_steer` events (implement and ingest). */
  delegationSteers: number;
  frames: number;
}

/** `head` = usage before the frame's first cycle_start. */
export interface SegmentMetrics {
  label: string;
  startedAt?: string;
  endedAt?: string;
  wallSeconds: number | null;
  reason?: string;
  own: MetricsTotals;
}

/** The caller's context when it handed off with `inherit`; null where the log has no value. */
export interface ParentAtPush {
  /** Live context minus the caller's anchor. */
  sinceAnchor: number | null;
  /** Descent children only: the parent's own built-in tool calls since its last state; null where the log lacks it. */
  toolCallsSinceState?: number | null;
  /** Total live context (the caller's last request, output included). */
  contextTokens: number | null;
}

export interface FrameMetrics {
  id: string;
  kind: FrameKind;
  tier: Tier;
  /** lead | worker; absent on frames written without roles. */
  role?: 'lead' | 'worker';
  /** Inquiry children: the depth they were commissioned at. */
  inquiry?: 'glance' | 'survey' | 'study';
  /** Frames opened by descend: what they started from, and whether they were read-only. */
  from?: DescentFrom;
  readOnly?: boolean;
  /** Questions mode: picture statements, bets and assumptions in the frame's state; state calls that followed a return. */
  picture?: number;
  bets?: number;
  assumptions?: number;
  /** Readings the frame stated (count). */
  readings?: number;
  restatements?: number;
  /** Restatements that changed the row. */
  rowChanges?: number;
  /** Descent children: the bet, the parent's expectation, and what came back. */
  bet?: string;
  expect?: string;
  surprise?: string;
  ground?: Ground;
  /** Trials held (on the parent). */
  trials?: number;
  /** Rival children: the trial id and the rival's index. */
  trial?: string;
  rival?: number;
  compared?: string;
  /** The row-of-one question was put to this frame, and whether a descent followed. */
  rowOneAsked?: boolean;
  rowOneDescended?: boolean;
  /** Whose the how is on a descent that may change things. */
  how?: 'child' | 'settled';
  /** The settled-how question was put to this frame, and what followed. */
  settledHowAsked?: boolean;
  settledHowOutcome?: 'trial' | 'child' | 'kept';
  model: string;
  task?: string;
  parent?: string;
  status: FrameStatus;
  outcome?: Outcome;
  startedAt: string;
  endedAt?: string;
  wallSeconds: number;
  running: boolean;
  own: MetricsTotals;
  total: MetricsTotals;
  segments: SegmentMetrics[];
  /** Step frames only: every inherit handoff creates one step. */
  parentAtPush?: ParentAtPush;
  /** Child frames only: read/grep/glob calls on a file the parent had read in the cycle that made
   *  this child; null when the log lacks the paths (runs written before `tool_call.path`). */
  reReads?: number | null;
  children: FrameMetrics[];
}

export interface LeadMetrics {
  frames: { lead: number; worker: number };
  inquiries: Record<'glance' | 'survey' | 'study', { count: number; usd: number }>;
  /** Descents by what the child started from: count, subtree USD and how many were read-only. */
  descents: Record<DescentFrom, { count: number; usd: number; readOnly: number }>;
  restatements: number;
  /** The four behaviours of CONCEPTS.md §6.1, counted. */
  behaviour: {
    descents: number;
    withExpectation: number;
    answers: number;
    surprised: number;
    /** Frames that stated readings of the want. */
    withReadings: number;
    restatements: number;
    rowChanges: number;
    grounds: Record<Ground, number>;
    early: number;
    trials: number;
    rivals: number;
    comparedNamed: number;
    comparedNothing: number;
    rowOneAsked: number;
    rowOneDescended: number;
    howChild: number;
    howSettled: number;
    settledHowAsked: number;
    settledHowTrial: number;
    settledHowChild: number;
    settledHowKept: number;
  };
  map: { concepts: number; relations: number; kinds: number };
  decisions: number;
}

export interface MetricsReport {
  run: {
    id: string;
    status: RunStatus;
    startedAt: string;
    endedAt?: string;
    wallSeconds: number;
    goal: string;
    outcome?: { status: 'done' | 'failed'; summary: string };
  };
  prices: Record<Tier, { model: string; price: Price | null }>;
  /** Models without a price (priced at USD 0), sorted. */
  unpriced: string[];
  /** Top-level frames (no parent or an unknown parent), by id. */
  frames: FrameMetrics[];
  byTier: Record<Tier, MetricsTotals>;
  total: MetricsTotals;
  capViolations: number;
  tasks: Record<TaskStatus, number>;
  /** Frame counts by kind. */
  frameKinds: Record<FrameKind, number>;
  /** Lead frames (LEAD_SPEC §9): roles, inquiries by depth, the concept map and decisions. */
  lead: LeadMetrics;
  /** Step evidence and judging (HARNESS_SPEC §5.10), derived from events. */
  judging: {
    autoAccept: boolean;
    steps: number;
    checks: number;
    passed: number;
    timedOut: number;
    checkSeconds: number;
    autoAccepted: number;
    autoRefused: number;
    modelVerdicts: number;
  };
}

const zeroTokens = (): TokenCounts => ({ input: 0, cacheRead: 0, cacheWrite: 0, output: 0 });
const zeroTotals = (): MetricsTotals => ({
  requests: 0,
  tokens: zeroTokens(),
  usd: 0,
  peakContext: 0,
  toolCalls: {},
  delegates: { small: 0, medium: 0, large: 0 },
  pushSteers: 0,
  producedChars: 0,
  ingestedChars: 0,
  delegationSteers: 0,
  frames: 0,
});

function addInto(a: MetricsTotals, b: MetricsTotals): void {
  a.requests += b.requests;
  a.tokens.input += b.tokens.input;
  a.tokens.cacheRead += b.tokens.cacheRead;
  a.tokens.cacheWrite += b.tokens.cacheWrite;
  a.tokens.output += b.tokens.output;
  a.usd += b.usd;
  a.peakContext = Math.max(a.peakContext, b.peakContext);
  for (const [k, v] of Object.entries(b.toolCalls)) a.toolCalls[k] = (a.toolCalls[k] ?? 0) + v;
  for (const t of TIERS) a.delegates[t] += b.delegates[t];
  a.pushSteers += b.pushSteers;
  a.producedChars += b.producedChars;
  a.ingestedChars += b.ingestedChars;
  a.delegationSteers += b.delegationSteers;
  a.frames += b.frames;
}

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;
function roundTotals(t: MetricsTotals): MetricsTotals {
  t.usd = round6(t.usd);
  return t;
}

/** Exact key, else the longest key contained in the model name (case-insensitive). */
export function priceFor(table: PriceTable, model: string): Price | undefined {
  if (Object.hasOwn(table, model)) return table[model];
  const lower = model.toLowerCase();
  let best: string | undefined;
  for (const k of Object.keys(table)) {
    if (k !== '' && lower.includes(k.toLowerCase()) && (best === undefined || k.length > best.length)) best = k;
  }
  return best === undefined ? undefined : table[best];
}

/** USD for the tokens at a per-million-token price; 0 without a price. */
export function usdOf(t: TokenCounts, p: Price | undefined): number {
  if (!p) return 0;
  return (t.input * p.input + t.output * p.output + t.cacheRead * p.cacheRead + t.cacheWrite * p.cacheWrite) / 1e6;
}

const n = (v: unknown): number => Number(v ?? 0) || 0;
const secs = (from: string, to: string): number => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));

function applyEvent(t: MetricsTotals, e: HarnessEvent): void {
  switch (e.type) {
    case 'usage':
      t.requests += 1;
      t.tokens.input += n(e.input);
      t.tokens.cacheRead += n(e.cacheRead);
      t.tokens.cacheWrite += n(e.cacheWrite);
      t.tokens.output += n(e.output);
      t.peakContext = Math.max(t.peakContext, n(e.contextTokens));
      break;
    case 'tool_call': {
      const name = String(e.name ?? 'unknown');
      t.toolCalls[name] = (t.toolCalls[name] ?? 0) + 1;
      const inputChars = n(e.inputChars);
      if (e.builtin === 'write' || e.builtin === 'edit' || (e.builtin === 'shell' && inputChars > 300)) t.producedChars += inputChars;
      break;
    }
    case 'tool_result':
      t.ingestedChars += n(e.chars);
      break;
    case 'delegation_steer':
      t.delegationSteers += 1;
      break;
    case 'delegate':
      if (e.tier === 'small' || e.tier === 'medium' || e.tier === 'large') t.delegates[e.tier] += 1;
      break;
    case 'push_threshold':
      t.pushSteers += 1;
      break;
  }
}

const SEARCH_BUILTINS = new Set<unknown>(['read', 'grep', 'glob']);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);
/** Comparison key of a logged path: Windows paths (drive letter) ignore case. */
const pathKey = (p: string): string => (/^[a-z]:/i.test(p) ? p.toLowerCase() : p);

/** Child read/search calls on files the parent read between its cycle start and the child's start. */
function countReReads(events: HarnessEvent[], parent: string, child: string): number | null {
  const start = events.findIndex((e) => e.type === 'frame_start' && e.frame === child);
  if (start < 0) return null;
  const before = events.slice(0, start).filter((e) => e.frame === parent);
  const cycle = before.slice(before.findLastIndex((e) => e.type === 'cycle_start') + 1);
  const parentReads = cycle.filter((e) => e.type === 'tool_call' && e.builtin === 'read');
  const calls = events.filter((e) => e.frame === child && e.type === 'tool_call' && SEARCH_BUILTINS.has(e.builtin));
  if (parentReads.length === 0 || calls.length === 0) return 0;
  if ([...parentReads, ...calls].some((e) => typeof e.path !== 'string')) return null;
  const seen = new Set(parentReads.map((e) => pathKey(e.path as string)));
  return calls.filter((e) => seen.has(pathKey(e.path as string))).length;
}

const hasContent = (t: MetricsTotals): boolean =>
  t.requests > 0 || Object.keys(t.toolCalls).length > 0 || TIERS.some((x) => t.delegates[x] > 0) || t.pushSteers > 0 || t.delegationSteers > 0;

/** Read-only report of a run directory: every number derives from events.jsonl and the frame records. */
export async function buildMetrics(runDir: string): Promise<MetricsReport> {
  const run = await createRunStore(runDir, systemClock).load();
  const frames = await createFrameStore(runDir, systemClock).list();
  const events = await createEventLog(runDir, systemClock).read();
  const tasks = await createTaskStore(runDir, systemClock).list();
  // the snapshot is read leniently: reporting must work on any stored run
  const config = mergeConfig(DEFAULT_CONFIG as unknown as Record<string, unknown>, run.config as unknown as Record<string, unknown>) as unknown as HarnessConfig;
  const models = tierModels(config);
  const table: PriceTable = config.prices;
  const unpriced = new Set<string>();
  const priceOfTier = (tier: Tier): Price | undefined => {
    const p = priceFor(table, models[tier]);
    if (!p) unpriced.add(models[tier]);
    return p;
  };

  const byFrame = new Map<string, HarnessEvent[]>();
  for (const e of events) {
    if (!e.frame) continue;
    const list = byFrame.get(e.frame);
    if (list) list.push(e);
    else byFrame.set(e.frame, [e]);
  }
  const ids = new Set(frames.map((f) => f.id));
  const kids = new Map<string, FrameRecord[]>();
  const roots: FrameRecord[] = [];
  for (const f of frames) {
    if (f.parent && ids.has(f.parent)) kids.set(f.parent, [...(kids.get(f.parent) ?? []), f]);
    else roots.push(f);
  }
  const byId = (a: FrameRecord, b: FrameRecord): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  const pushes = new Map(events.filter((e) => e.type === 'push').map((e) => [e.child, e]));

  /** Latest event timestamp in each frame's subtree. */
  const subtreeLast = new Map<string, string>();

  const build = (f: FrameRecord): FrameMetrics => {
    const price = priceOfTier(f.tier);
    const evs = byFrame.get(f.id) ?? [];
    const own = zeroTotals();
    own.frames = 1;
    const segments: SegmentMetrics[] = [];
    let seg: SegmentMetrics = { label: 'head', wallSeconds: null, own: zeroTotals() };
    const closeSeg = (): void => {
      if (seg.label !== 'head' || hasContent(seg.own)) {
        seg.own.usd = round6(usdOf(seg.own.tokens, price));
        segments.push(seg);
      }
    };
    let cycleNo = 0;
    for (const e of evs) {
      if (e.type === 'cycle_start') {
        closeSeg();
        cycleNo = typeof e.cycle === 'number' ? e.cycle : cycleNo + 1;
        seg = { label: `cycle ${cycleNo}`, startedAt: e.ts, wallSeconds: null, own: zeroTotals() };
        continue;
      }
      if (e.type === 'cycle_end') {
        seg.endedAt = e.ts;
        if (seg.startedAt) seg.wallSeconds = secs(seg.startedAt, e.ts);
        if (typeof e.reason === 'string') seg.reason = e.reason;
        continue;
      }
      applyEvent(own, e);
      applyEvent(seg.own, e);
    }
    closeSeg();
    own.usd = usdOf(own.tokens, price);
    const children = (kids.get(f.id) ?? []).sort(byId).map(build);
    const total = zeroTotals();
    addInto(total, own);
    for (const c of children) addInto(total, c.total);
    roundTotals(own);
    roundTotals(total);
    const fm: FrameMetrics = {
      id: f.id,
      kind: f.kind,
      tier: f.tier,
      ...(f.role ? { role: f.role } : {}),
      ...(f.inquiry ? { inquiry: f.inquiry } : {}),
      ...(f.descent ? { from: descentFrom(f.descent), readOnly: descentReadOnly(f.descent) } : {}),
      ...(f.state
        ? { picture: pictureOf(f.state).length, bets: betsOf(f.state).length, assumptions: Array.isArray(f.state.assumptions) ? f.state.assumptions.length : 0, readings: Array.isArray(f.state.readings) ? f.state.readings.length : 0 }
        : {}),
      ...(f.state || f.descent
        ? {
            restatements: (byFrame.get(f.id) ?? []).filter((e) => e.type === 'state' && e.restated === true).length,
            rowChanges: (byFrame.get(f.id) ?? []).filter((e) => e.type === 'state' && e.restated === true && e.rowChanged === true).length,
          }
        : {}),
      ...(f.descent
        ? {
            bet: descentBet(f.descent),
            ...(typeof f.descent.expect === 'string' ? { expect: f.descent.expect } : {}),
          }
        : {}),
      ...(Array.isArray(f.trials) && f.trials.length > 0 ? { trials: f.trials.length } : {}),
      ...(f.descent?.trial ? { trial: f.descent.trial.id, rival: f.descent.trial.index } : {}),
      ...(typeof f.descent?.compared === 'string' && f.descent.compared !== '' ? { compared: f.descent.compared } : {}),
      ...(f.descent?.how ? { how: f.descent.how } : {}),
      ...(f.settledHowAsked ? { settledHowAsked: true, ...(f.settledHowOutcome ? { settledHowOutcome: f.settledHowOutcome } : {}) } : {}),
      ...(f.rowOneAsked ? { rowOneAsked: true, rowOneDescended: (kids.get(f.id) ?? []).some((k) => k.descent !== undefined) } : {}),
      ...(f.answer && typeof f.answer.surprise === 'string' ? { surprise: f.answer.surprise } : {}),
      ...(f.answer && typeof f.answer.ground === 'string' ? { ground: f.answer.ground } : {}),
      model: models[f.tier],
      ...(f.task ? { task: f.task } : {}),
      ...(f.parent ? { parent: f.parent } : {}),
      status: f.status,
      ...(f.outcome ? { outcome: f.outcome } : {}),
      startedAt: f.createdAt,
      ...(f.endedAt ? { endedAt: f.endedAt } : {}),
      wallSeconds: 0,
      running: !f.endedAt,
      own,
      total,
      segments,
      ...(f.kind === 'step'
        ? {
            parentAtPush: {
              sinceAnchor: numOrNull(pushes.get(f.id)?.sinceAnchor),
              contextTokens: numOrNull(pushes.get(f.id)?.contextTokens),
              ...(f.descent ? { toolCallsSinceState: numOrNull(pushes.get(f.id)?.toolCallsSinceState) } : {}),
            },
          }
        : {}),
      ...(f.parent ? { reReads: countReReads(events, f.parent, f.id) } : {}),
      children,
    };
    let last = evs.at(-1)?.ts;
    for (const c of children) {
      const cl = subtreeLast.get(c.id);
      if (cl && (!last || cl > last)) last = cl;
    }
    if (last) subtreeLast.set(f.id, last);
    if (f.endedAt) fm.wallSeconds = secs(f.createdAt, f.endedAt);
    else if (last) fm.wallSeconds = secs(f.createdAt, last);
    return fm;
  };

  const top = roots.sort(byId).map(build);

  const byTier: Record<Tier, MetricsTotals> = { small: zeroTotals(), medium: zeroTotals(), large: zeroTotals() };
  const leadFrames = { lead: 0, worker: 0 };
  const inquiries: LeadMetrics['inquiries'] = {
    glance: { count: 0, usd: 0 },
    survey: { count: 0, usd: 0 },
    study: { count: 0, usd: 0 },
  };
  const descents: LeadMetrics['descents'] = {
    line: { count: 0, usd: 0, readOnly: 0 },
    context: { count: 0, usd: 0, readOnly: 0 },
  };
  let restatements = 0;
  const behaviour: LeadMetrics['behaviour'] = {
    descents: 0,
    withExpectation: 0,
    answers: 0,
    surprised: 0,
    withReadings: 0,
    restatements: 0,
    rowChanges: 0,
    grounds: { 'want-met': 0, 'worth-spent': 0, 'want-no-longer-holds': 0, 'nothing-worth-its-cost': 0 },
    early: 0,
    trials: 0,
    rivals: 0,
    comparedNamed: 0,
    comparedNothing: 0,
    rowOneAsked: 0,
    rowOneDescended: 0,
    howChild: 0,
    howSettled: 0,
    settledHowAsked: 0,
    settledHowTrial: 0,
    settledHowChild: 0,
    settledHowKept: 0,
  };
  const visit = (fm: FrameMetrics): void => {
    restatements += fm.restatements ?? 0;
    behaviour.rowChanges += fm.rowChanges ?? 0;
    behaviour.restatements += fm.restatements ?? 0;
    if (fm.bet !== undefined) {
      behaviour.descents += 1;
      if (fm.expect) behaviour.withExpectation += 1;
    }
    if ((fm.readings ?? 0) > 0) behaviour.withReadings += 1;
    behaviour.trials += fm.trials ?? 0;
    if (fm.trial !== undefined) behaviour.rivals += 1;
    if (fm.compared) {
      if (comparedKind(fm.compared) === 'nothing') behaviour.comparedNothing += 1;
      else behaviour.comparedNamed += 1;
    }
    if (fm.how === 'child') behaviour.howChild += 1;
    if (fm.how === 'settled') behaviour.howSettled += 1;
    if (fm.settledHowAsked) {
      behaviour.settledHowAsked += 1;
      if (fm.settledHowOutcome === 'trial') behaviour.settledHowTrial += 1;
      if (fm.settledHowOutcome === 'child') behaviour.settledHowChild += 1;
      if (fm.settledHowOutcome === 'kept') behaviour.settledHowKept += 1;
    }
    if (fm.rowOneAsked) {
      behaviour.rowOneAsked += 1;
      if (fm.rowOneDescended) behaviour.rowOneDescended += 1;
    }
    if (fm.ground !== undefined) behaviour.answers += 1;
    if (fm.surprise !== undefined && isSurprise(fm.surprise)) behaviour.surprised += 1;
    if (fm.ground && fm.ground in behaviour.grounds) {
      behaviour.grounds[fm.ground] += 1;
      if (fm.ground === 'want-no-longer-holds' || fm.ground === 'nothing-worth-its-cost') behaviour.early += 1;
    }
    if (fm.from) {
      descents[fm.from].count += 1;
      descents[fm.from].usd = round6(descents[fm.from].usd + fm.total.usd);
      if (fm.readOnly) descents[fm.from].readOnly += 1;
    }
    addInto(byTier[fm.tier], fm.own);
    if (fm.role) leadFrames[fm.role] += 1;
    if (fm.inquiry) {
      inquiries[fm.inquiry].count += 1;
      inquiries[fm.inquiry].usd = round6(inquiries[fm.inquiry].usd + fm.own.usd);
    }
    fm.children.forEach(visit);
  };
  top.forEach(visit);
  const total = zeroTotals();
  for (const t of TIERS) {
    roundTotals(byTier[t]);
    addInto(total, byTier[t]);
  }
  roundTotals(total);

  const priceInfo = Object.fromEntries(
    TIERS.map((t) => [t, { model: models[t], price: priceFor(table, models[t]) ?? null }]),
  ) as MetricsReport['prices'];

  const end = events.findLast((e) => e.type === 'run_end');
  const lastTs = events.at(-1)?.ts;
  const endedAt = end?.ts ?? lastTs;
  const taskCounts: Record<TaskStatus, number> = { new: 0, 'in-progress': 0, blocked: 0, done: 0, discarded: 0 };
  for (const t of tasks) taskCounts[t.status] += 1;
  const frameKinds: Record<FrameKind, number> = { background: 0, root: 0, step: 0, delegate: 0 };
  for (const f of frames) frameKinds[f.kind] += 1;
  const map = await mapSize(runDir);
  const goalText = (await readTextIfExists(`${runDir}/goal.md`)) ?? '';
  const evidenceEvents = events.filter((e) => e.type === 'evidence');
  const judging: MetricsReport['judging'] = {
    autoAccept: config.judge.autoAccept,
    steps: evidenceEvents.length,
    checks: evidenceEvents.reduce((a, e) => a + n(e.checks), 0),
    passed: evidenceEvents.reduce((a, e) => a + n(e.passed), 0),
    timedOut: evidenceEvents.reduce((a, e) => a + n(e.timedOut), 0),
    checkSeconds:
      Math.round(events.filter((e) => e.type === 'check').reduce((a, e) => a + n(e.ms), 0)) / 1000,
    autoAccepted: events.filter((e) => e.type === 'auto_accept').length,
    autoRefused: events.filter((e) => e.type === 'auto_accept_refused').length,
    modelVerdicts: events.filter((e) => e.type === 'judge' && !e.by).length,
  };

  return {
    run: {
      id: run.id,
      status: run.status,
      startedAt: run.createdAt,
      ...(end ? { endedAt: end.ts } : {}),
      wallSeconds: endedAt ? secs(run.createdAt, endedAt) : 0,
      goal: goalText.split('\n', 1)[0] ?? '',
      ...(run.outcome ? { outcome: run.outcome } : {}),
    },
    prices: priceInfo,
    unpriced: [...unpriced].sort(),
    frames: top,
    byTier,
    total,
    capViolations: events.filter((e) => e.type === 'cap_exceeded').length,
    tasks: taskCounts,
    frameKinds,
    lead: {
      frames: leadFrames,
      inquiries,
      descents,
      restatements,
      behaviour,
      map: { concepts: map.concepts, relations: map.relations, kinds: map.kinds },
      decisions: map.decisions,
    },
    judging,
  };
}

const FROMS: DescentFrom[] = ['line', 'context'];
const hms = (s: number): string => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const usd = (v: number): string => `$${v.toFixed(2)}`;
const tok = (t: MetricsTotals): string =>
  `req ${fmt(t.requests)} in ${fmt(t.tokens.input)} cr ${fmt(t.tokens.cacheRead)} cw ${fmt(t.tokens.cacheWrite)} out ${fmt(t.tokens.output)} peak ${fmt(t.peakContext)} ${usd(t.usd)}`;

/** The text of `metrics`. */
export function formatMetrics(r: MetricsReport): string {
  const out: string[] = [];
  out.push(`run ${r.run.id}  status ${r.run.status}  wall ${hms(r.run.wallSeconds)}`);
  const p = (t: Tier): string => {
    const x = r.prices[t];
    const v = x.price ? [x.price.input, x.price.output, x.price.cacheRead, x.price.cacheWrite].join('/') : '?';
    return `${t} ${x.model} ${v}`;
  };
  out.push(`prices $/MTok (input/output/cache read/cache write): ${TIERS.map(p).join('; ')}`);
  const walk = (f: FrameMetrics, depth: number): void => {
    const ind = '  '.repeat(depth);
    const t = f.total;
    out.push(
      `${ind}${f.id} ${f.kind} ${f.tier} ${f.task ?? '-'} ${f.running ? 'running' : (f.outcome ?? f.status)} wall ${hms(f.wallSeconds)} ` +
        `req ${fmt(t.requests)} in ${fmt(t.tokens.input)} cr ${fmt(t.tokens.cacheRead)} cw ${fmt(t.tokens.cacheWrite)} out ${fmt(t.tokens.output)} ` +
        `peak ${fmt(t.peakContext)} ${usd(t.usd)} (own req ${fmt(f.own.requests)} ${usd(f.own.usd)})`,
    );
    const parts: string[] = [];
    const tools = Object.entries(f.own.toolCalls).sort(([a], [b]) => (a < b ? -1 : 1));
    if (tools.length > 0) parts.push(`tools ${tools.map(([k, v]) => `${k} ${v}`).join(', ')}`);
    const dels = TIERS.filter((x) => f.own.delegates[x] > 0);
    if (dels.length > 0) parts.push(`delegates ${dels.map((x) => `${x} ${f.own.delegates[x]}`).join(', ')}`);
    if (f.own.pushSteers > 0) parts.push(`push steers ${f.own.pushSteers}`);
    if (f.own.producedChars > 0 || f.own.ingestedChars > 0) parts.push(`produced ${fmt(f.own.producedChars)} chars, ingested ${fmt(f.own.ingestedChars)} chars`);
    if (f.own.delegationSteers > 0) parts.push(`delegation steers ${f.own.delegationSteers}`);
    if (f.bet !== undefined) parts.unshift(`bet ${f.bet}${f.ground ? `; ground ${f.ground}` : ''}${f.surprise !== undefined ? `; surprise ${isSurprise(f.surprise) ? 'yes' : 'no'}` : ''}${f.trial !== undefined ? `; rival ${f.rival} of trial ${f.trial}` : ''}${f.compared ? `; compared ${comparedKind(f.compared)}` : ''}`);
    if (f.picture !== undefined) parts.unshift(`picture ${f.picture}, bets ${f.bets ?? 0}, assumptions ${f.assumptions ?? 0}, restatements ${f.restatements ?? 0}, row changes ${f.rowChanges ?? 0}`);
    if (f.from) parts.unshift(`descent from ${f.from}${f.readOnly ? ', read-only' : ''}`);
    if (f.role === 'lead') parts.unshift('role lead');
    if (f.inquiry) parts.unshift(`inquiry ${f.inquiry}`);
    if (parts.length > 0) out.push(`${ind}    ${parts.join('; ')}`);
    const fork: string[] = [];
    const known = (v: number | null): string => (v === null ? '?' : fmt(v));
    if (f.parentAtPush) {
      const calls = f.parentAtPush.toolCallsSinceState;
      fork.push(
        `parent at push: since anchor ${known(f.parentAtPush.sinceAnchor)}, live ${known(f.parentAtPush.contextTokens)}` +
          (calls !== undefined ? `, own tool calls since its last state ${known(calls)}` : ''),
      );
    }
    if (f.reReads !== undefined) fork.push(`re-reads ${known(f.reReads)}`);
    if (fork.length > 0) out.push(`${ind}    ${fork.join('; ')}`);
    for (const c of f.children) walk(c, depth + 1);
  };
  for (const f of r.frames) walk(f, 0);
  out.push('by tier:');
  for (const t of TIERS) {
    const b = r.byTier[t];
    out.push(`  ${t} ${tok(b)}; produced ${fmt(b.producedChars)} chars, ingested ${fmt(b.ingestedChars)} chars, delegation steers ${b.delegationSteers}`);
  }
  out.push(`total: ${tok(r.total)}`);
  const l = r.lead;
  if (l.frames.lead > 0 || l.map.concepts > 0 || l.decisions > 0 || DEPTHS.some((d) => l.inquiries[d].count > 0)) {
    out.push(
      `lead: frames lead ${l.frames.lead}, worker ${l.frames.worker}; inquiries ${DEPTHS.map((d) => `${d} ${l.inquiries[d].count} ${usd(l.inquiries[d].usd)}`).join(', ')}; ` +
        `map ${l.map.concepts} concepts, ${l.map.relations} relations, ${l.map.kinds} kinds; decisions ${l.decisions}`,
    );
  }
  if (l.restatements > 0 || FROMS.some((w) => l.descents[w].count > 0)) {
    out.push(
      `descents: ${FROMS.map((w) => `from ${w} ${l.descents[w].count} ${usd(l.descents[w].usd)} (${l.descents[w].readOnly} read-only)`).join(', ')}; restatements ${l.restatements}`,
    );
  }
  const bh = l.behaviour;
  if (bh.descents + bh.restatements + bh.rowOneAsked > 0) {
    const g = bh.grounds;
    out.push(
      `behaviour: descents ${bh.descents} (${bh.withExpectation} with an expectation); answers ${bh.answers} (${bh.surprised} with a surprise); restatements ${bh.restatements} (${bh.rowChanges} changed the row); readings stated in ${bh.withReadings} frames; ` +
        `returns want-met ${g['want-met']}, worth-spent ${g['worth-spent']}, want-no-longer-holds ${g['want-no-longer-holds']}, nothing-worth-its-cost ${g['nothing-worth-its-cost']} (early ${bh.early}); trials ${bh.trials} (${bh.rivals} rivals); compared ${bh.comparedNamed} named, ${bh.comparedNothing} nothing; row-of-one questions ${bh.rowOneAsked} (${bh.rowOneDescended} followed by a descent); how: child ${bh.howChild}, settled ${bh.howSettled}; settled-how questions ${bh.settledHowAsked} (${bh.settledHowTrial} then a trial, ${bh.settledHowChild} then how: child, ${bh.settledHowKept} kept)`,
    );
  }
  const j = r.judging;
  out.push(
    `judging: autoAccept ${j.autoAccept ? 'on' : 'off'}; evidence for ${j.steps} steps; checks ${j.checks} (${j.passed} passed, ${j.timedOut} timed out, ${j.checkSeconds} s); ` +
      `auto-accepted ${j.autoAccepted}, refused ${j.autoRefused}; model verdicts ${j.modelVerdicts}`,
  );
  if (r.unpriced.length > 0) out.push(`unpriced models: ${r.unpriced.join(', ')}`);
  return out.join('\n') + '\n';
}

/** One line per finished run for `runs.jsonl`: enough to compare runs without opening them. */
export function summaryLine(r: MetricsReport, extra: { commit?: string | null } = {}): Record<string, unknown> {
  const slug = r.run.id.replace(/^\d{8}-\d{6}-/, '');
  const delegates = TIERS.reduce((s, t) => s + r.total.delegates[t], 0);
  return {
    id: r.run.id,
    goal: slug,
    startedAt: r.run.startedAt,
    ...(r.run.endedAt ? { endedAt: r.run.endedAt } : {}),
    wallSeconds: r.run.wallSeconds,
    status: r.run.status,
    byTier: Object.fromEntries(
      TIERS.map((t) => [
        t,
        { requests: r.byTier[t].requests, tokens: r.byTier[t].tokens, usd: r.byTier[t].usd, peakContext: r.byTier[t].peakContext },
      ]),
    ),
    tokens: r.total.tokens,
    usd: r.total.usd,
    peakContext: r.total.peakContext,
    requests: r.total.requests,
    frames: r.frameKinds,
    steps: r.frameKinds.step,
    delegates,
    pushSteers: r.total.pushSteers,
    delegationSteers: r.total.delegationSteers,
    producedChars: r.total.producedChars,
    ingestedChars: r.total.ingestedChars,
    tasksDone: r.tasks.done,
    capViolations: r.capViolations,
    lead: r.lead,
    judging: r.judging,
    harnessCommit: extra.commit ?? null,
  };
}

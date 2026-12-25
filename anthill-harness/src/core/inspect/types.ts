/** Result types of the inspector API (INSPECTOR_SPEC §B-§D). Optional fields are omitted, never null, unless the type says so. */
import type { MetricsTotals } from '../engine/metrics.ts';
import type { FrameRecord, FrameState, Standing } from '../store/frame-store.ts';

export type { Standing };

export interface Recording {
  toolSummaries: boolean;
  assistantTexts: boolean;
  stateFiles: boolean;
}
export const PRICE_BASIS = 'configured prices' as const;

export interface Stamped {
  asOf: string;
  live: boolean;
}

export interface RunListItem {
  key: string;
  name: string;
  id: string;
  path: string;
  status: string;
  live: boolean;
  startedAt: string;
  endedAt?: string;
  spentUsd: number | null;
  goal: string;
}

export interface ListRunsResult extends Stamped {
  runs: RunListItem[];
}

export interface Alert {
  rule: string;
  scope: string;
  frame?: string;
  value: number;
  threshold: number;
  since: string;
  active: boolean;
  clearedAt?: string;
}

export interface Run {
  key: string;
  name: string;
  id: string;
  path: string;
  status: string;
  phase: string;
  live: boolean;
  workdir: string;
  provider: string;
  goal: string;
  goalLine: string;
  startedAt: string;
  endedAt?: string;
  elapsedSeconds: number;
  rootFrame?: string;
  stack: string[];
  frames: number;
  depth: number;
  maxDepth: number;
  contextCap: number;
  budgetUsd: number | null;
  spentUsd: number;
  priceBasis: typeof PRICE_BASIS;
  alerts: Alert[];
  outcome?: { status: string; summary: string };
  harnessVersion?: string;
  recording: Recording;
  missing: string[];
  note?: string;
}

export interface Bet {
  name: string;
  why: string;
  standing: Standing;
  descents: string[];
}

export interface RivalView {
  index: number;
  frame?: string;
  bet: string;
  why: string;
  expect: string;
  status: string;
  usdTotal: number;
  wallSeconds: number;
  ground?: string;
  surprise?: string;
  nextStanding?: Standing | 'left' | 'pending';
  chosen: boolean;
}
export interface TrialView {
  id: string;
  for: string;
  startedAt: string;
  deliveredAt?: string;
  usdTotal: number;
  chosen?: string;
  rivals: RivalView[];
}

export interface ToolRow {
  at: string;
  name: string;
  builtin?: string;
  summary?: string;
  path?: string;
  inputChars: number;
  resultChars?: number;
  isError?: boolean;
  seconds?: number;
}
export interface Activity {
  frame: string;
  status: string;
  cycle: number;
  lastEventAt?: string;
  idleSeconds: number;
  sinceReturnSeconds: number;
  inFlight?: { name: string; summary?: string; since: string; seconds: number };
  recentTools: ToolRow[];
  said?: { at: string; text: string };
  context: { tokens: number; cap: number; fraction: number };
  harnessMoves: { at: string; tool: string; ok: boolean }[];
  filesTouched: string[];
  stall?: { since: string; seconds: number };
  throttled?: boolean;
  missing: string[];
}

export interface PathLevel {
  id: string;
  depth: number;
  label: string;
  bet?: string;
  for?: string;
  want: string;
  wantSource: 'state' | 'descent' | 'goal';
  bar?: string;
  row: Bet[];
  taking?: string;
  stateVersion?: number;
  status: string;
  atWork: boolean;
  openedAt: string;
  endedAt?: string;
  openSeconds: number;
  usdOwn: number;
  usdTotal: number;
  descentsSent: number;
  descentsAnswered: number;
  trial?: TrialView;
  activity?: Activity;
}

export interface TreeRow {
  id: string;
  label: string;
  tier: string;
  status: string;
  betStanding?: Standing;
  trial?: { id: string; index: number; of: number };
  usdTotal: number;
  phrase: string;
  children: TreeRow[];
}

export interface Diff {
  wantChanged: boolean;
  barChanged: boolean;
  added: string[];
  dropped: string[];
  moved: { name: string; from: string; to: string }[];
  pictureNew: string[];
  assumptionsAdded: string[];
  assumptionsDropped: string[];
}
export interface Version {
  version: number;
  at: string;
  restatedAfter: string[];
  source: 'states' | 'line.md' | 'frame.json';
  diff?: Diff;
  state: FrameState;
}

export interface Pointer {
  text: string;
  kind: 'run-file' | 'project-path' | 'commit' | 'other';
  path?: string;
  exists?: boolean;
}
export interface FrameDetail extends Stamped {
  frame: FrameRecord;
  label: string;
  descent?: FrameRecord['descent'];
  state?: FrameState;
  versions?: Version[];
  children: { frame: string; label: string; descent?: FrameRecord['descent']; answer?: FrameRecord['answer']; status: string; usdTotal: number; wallSeconds: number }[];
  answer?: FrameRecord['answer'];
  activity?: Activity;
  cost: { own: MetricsTotals | null; total: MetricsTotals | null };
  opening?: string;
  firstWords?: string;
  files: {
    scratch: { path: string; size: number; dir: boolean }[];
    pointers: Pointer[];
    commit?: { sha: string; files?: string[] };
  };
  missing: string[];
}

export type TimelineKind =
  | 'run_start' | 'state' | 'trial' | 'descent' | 'answer' | 'return' | 'trial_end'
  | 'watchdog' | 'watchdog_clear' | 'commit' | 'escalation' | 'run_end' | 'tool' | 'said';
export interface TimelineEntry {
  seq: number;
  ts: string;
  frame?: string;
  kind: TimelineKind;
  text: string;
  ref?: { frame?: string; child?: string; version?: number; sha?: string; escalation?: string; trial?: string };
}

export interface TimeStrip {
  start: string;
  end: string;
  lanes: { depth: number; bars: { frame: string; label: string; start: string; end?: string; status: string; onPath: boolean }[] }[];
  marks: { ts: string; kind: 'trial' | 'surprise' | 'alert' | 'restate' | 'escalation' | 'commit'; frame: string; text: string }[];
  cost: { ts: string; usd: number }[];
}

export interface Return {
  frame: string;
  parent: string;
  bet: string;
  at: string;
  usdTotal: number;
  wallSeconds: number;
  ground: string;
  early: boolean;
  surprise?: string;
  surpriseShort?: string;
  trial?: { id: string; index: number; of: number };
}

export interface NeedsPerson {
  kind: 'assumption' | 'escalation';
  frame: string;
  text: string;
  check?: string;
  guessed?: boolean;
  escalation?: string;
  status?: string;
}

/** One frame in the whole-run tree the inspector draws: children are the descents it sent, in order. */
export interface GraphNode {
  id: string;
  label: string;
  /** What the frame is about, in a few words: the first clause of what it was sent for, else its want. */
  gist: string;
  status: string;
  depth: number;
  createdAt: string;
  endedAt?: string;
  openSeconds: number;
  usdTotal: number;
  atWork: boolean;
  onPath: boolean;
  betStanding?: Standing;
  trial?: { id: string; index: number; of: number };
  ground?: string;
  surprise?: string;
  children: GraphNode[];
}

export interface View extends Stamped {
  run: Run;
  path: PathLevel[];
  tree?: GraphNode;
  pathSource: 'stack' | 'root' | 'at';
  timestrip: TimeStrip;
  returns: Return[];
  needsPerson: NeedsPerson[];
  alerts: Alert[];
}

export interface CostRow {
  id: string;
  label: string;
  depth: number;
  ownUsd: number;
  totalUsd: number;
  share: number;
  wallSeconds: number;
  requests: number;
  peakContext: number;
}

export interface EscalationRow {
  id: string;
  frame: string;
  status: string;
  question: string;
  context: string;
  options: string[];
  answer?: string;
  createdAt?: string;
  answeredAt?: string;
}

export interface FileResult {
  path: string;
  kind: 'text' | 'image' | 'dir';
  text?: string;
  truncated?: boolean;
  mimeType?: string;
  data?: string;
  entries?: { name: string; dir: boolean; size: number }[];
}

export class InspectError extends Error {
  constructor(
    readonly code: 'bad_request' | 'unknown_run' | 'unknown_frame' | 'not_found' | 'outside_run' | 'binary' | 'too_large',
    message: string,
  ) {
    super(message);
  }
  get status(): number {
    switch (this.code) {
      case 'bad_request': return 400;
      case 'outside_run': return 403;
      case 'binary': return 415;
      case 'too_large': return 413;
      default: return 404;
    }
  }
}

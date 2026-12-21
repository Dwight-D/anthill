// Pure parsing, row and table code for the occasional benchmark (scripts/bench.ts). No I/O, no model calls.
import type { MetricsReport } from '../src/core/engine/metrics.ts';

export type Side = 'cc' | 'harness';

export interface BenchArgs {
  plan: string;
  fixture: string;
  logDir: string;
  only?: Side;
  harnessConfig?: string;
}

export const DEFAULT_LOG_DIR = 'E:/Dev/harness-runs/bench';

export function parseBenchArgs(argv: string[]): BenchArgs {
  const pos: string[] = [];
  let logDir = DEFAULT_LOG_DIR;
  let only: Side | undefined;
  let harnessConfig: string | undefined;
  const value = (i: number, flag: string): string => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`${flag} needs a value`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--log-dir') logDir = value(i++, a);
    else if (a === '--only') {
      const v = value(i++, a);
      if (v !== 'cc' && v !== 'harness') throw new Error('--only takes cc or harness');
      only = v;
    } else if (a === '--harness-config') harnessConfig = value(i++, a);
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else pos.push(a);
  }
  if (pos.length !== 2) throw new Error('usage: bench <plan> <fixture-dir> [--log-dir <dir>] [--only cc|harness] [--harness-config <file>]');
  return { plan: pos[0]!, fixture: pos[1]!, logDir, ...(only ? { only } : {}), ...(harnessConfig ? { harnessConfig } : {}) };
}

/** Copy of `env` without API-key and auth-token variables, so the subscription login is used. */
export function scrubEnv(env: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue;
    if (/API_?KEY/i.test(k) || k === 'ANTHROPIC_AUTH_TOKEN') continue;
    out[k] = v;
  }
  return out;
}

export interface Row {
  side: Side;
  label: string;
  costUsd: number;
  costByModel: Record<string, number>;
  wallSeconds: number;
  requests: number;
  cacheWrites: number;
  cacheReads: number;
  outputTokens: number;
  peakContext: number;
  testsPassing: number | null;
  commits: number;
}

export interface CcResult {
  costUsd: number;
  costByModel: Record<string, number>;
  wallSeconds: number;
  sessionId: string;
}

/** The JSON object `claude -p --output-format json` prints. */
export function parseClaudeResult(text: string): CcResult {
  const j = JSON.parse(text) as Record<string, unknown>;
  const usage = (j.modelUsage ?? {}) as Record<string, { costUSD?: number }>;
  const costByModel: Record<string, number> = {};
  for (const [m, u] of Object.entries(usage)) costByModel[m] = Number(u.costUSD ?? 0);
  return {
    costUsd: Number(j.total_cost_usd ?? 0),
    costByModel,
    wallSeconds: Number(j.duration_ms ?? 0) / 1000,
    sessionId: String(j.session_id ?? ''),
  };
}

export interface TranscriptTotals {
  requests: number;
  cacheWrites: number;
  cacheReads: number;
  input: number;
  outputTokens: number;
  peakContext: number;
}

/** Session transcript JSONL: one request per assistant message id, with its last (final) usage record. */
export function parseTranscript(text: string): TranscriptTotals {
  const byId = new Map<string, { input: number; read: number; write: number; out: number }>();
  let anon = 0;
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let rec: { type?: string; message?: { id?: string; usage?: Record<string, number> } };
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }
    if (rec.type !== 'assistant' || !rec.message?.usage) continue;
    const u = rec.message.usage;
    const id = rec.message.id ?? `anon-${anon++}`;
    const prev = byId.get(id);
    const out = Number(u.output_tokens ?? 0);
    // streamed copies of one message repeat the input counts; the output count grows to its final value
    byId.set(id, {
      input: Number(u.input_tokens ?? 0),
      read: Number(u.cache_read_input_tokens ?? 0),
      write: Number(u.cache_creation_input_tokens ?? 0),
      out: Math.max(prev?.out ?? 0, out),
    });
  }
  const t: TranscriptTotals = { requests: byId.size, cacheWrites: 0, cacheReads: 0, input: 0, outputTokens: 0, peakContext: 0 };
  for (const r of byId.values()) {
    t.cacheWrites += r.write;
    t.cacheReads += r.read;
    t.input += r.input;
    t.outputTokens += r.out;
    t.peakContext = Math.max(t.peakContext, r.input + r.read + r.write);
  }
  return t;
}

export interface Extras {
  testsPassing: number | null;
  commits: number;
}

export function ccRow(result: CcResult, transcript: TranscriptTotals, extras: Extras): Row {
  return {
    side: 'cc',
    label: 'plain Claude Code',
    costUsd: result.costUsd,
    costByModel: result.costByModel,
    wallSeconds: result.wallSeconds,
    requests: transcript.requests,
    cacheWrites: transcript.cacheWrites,
    cacheReads: transcript.cacheReads,
    outputTokens: transcript.outputTokens,
    peakContext: transcript.peakContext,
    ...extras,
  };
}

/** Harness row from a run's metrics.json; cost by model is the per-tier USD keyed by the tier's model. */
export function harnessRow(report: MetricsReport, extras: Extras): Row {
  const costByModel: Record<string, number> = {};
  for (const tier of ['small', 'medium', 'large'] as const) {
    const usd = report.byTier[tier]?.usd ?? 0;
    if (usd === 0) continue;
    const model = report.prices[tier]?.model ?? tier;
    costByModel[model] = (costByModel[model] ?? 0) + usd;
  }
  return {
    side: 'harness',
    label: 'harness',
    costUsd: report.total.usd,
    costByModel,
    wallSeconds: report.run.wallSeconds,
    requests: report.total.requests,
    cacheWrites: report.total.tokens.cacheWrite,
    cacheReads: report.total.tokens.cacheRead,
    outputTokens: report.total.tokens.output,
    peakContext: report.total.peakContext,
    ...extras,
  };
}

/** Passing test count from `node --test` output (`# pass N`); null when absent. */
export function parsePassingTests(output: string): number | null {
  const m = /^# pass (\d+)/m.exec(output);
  return m ? Number(m[1]) : null;
}

const k = (n: number): string => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const usd = (n: number): string => `$${n.toFixed(2)}`;
const mins = (s: number): string => `${(s / 60).toFixed(1)} min`;
const byModel = (m: Record<string, number>): string => {
  const e = Object.entries(m);
  return e.length === 0 ? '-' : e.map(([name, v]) => `${name} ${usd(v)}`).join(', ');
};

export function renderTable(rows: Row[]): string {
  const head = ['', ...rows.map((r) => r.label)];
  const lines: [string, (r: Row) => string][] = [
    ['cost', (r) => usd(r.costUsd)],
    ['cost by model', (r) => byModel(r.costByModel)],
    ['wall time', (r) => mins(r.wallSeconds)],
    ['requests', (r) => String(r.requests)],
    ['cache writes', (r) => k(r.cacheWrites)],
    ['cache reads', (r) => k(r.cacheReads)],
    ['output', (r) => k(r.outputTokens)],
    ['peak context', (r) => k(r.peakContext)],
    ['fixture tests after', (r) => (r.testsPassing === null ? 'n/a' : String(r.testsPassing))],
    ['commits', (r) => String(r.commits)],
  ];
  const out = [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`];
  for (const [name, f] of lines) out.push(`| ${name} | ${rows.map(f).join(' | ')} |`);
  return out.join('\n') + '\n';
}

export interface RunInfo {
  date: string;
  harnessCommit: string;
  models: string;
  plan: string;
  fixture: string;
}

/** Block appended to BENCHMARKS.md for one bench run. */
export function renderAppend(rows: Row[], info: RunInfo): string {
  return [
    '',
    `## Run ${info.date}`,
    '',
    `Harness commit ${info.harnessCommit}; models ${info.models}; plan ${info.plan}; fixture ${info.fixture}.`,
    '',
    renderTable(rows),
  ].join('\n');
}

export function renderReport(rows: Row[], info: RunInfo): string {
  return `# Bench ${info.date}\n\nHarness commit ${info.harnessCommit}; models ${info.models}; plan ${info.plan}; fixture ${info.fixture}.\n\n${renderTable(rows)}`;
}

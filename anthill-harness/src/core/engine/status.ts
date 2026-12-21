import { readdir } from 'node:fs/promises';
import { systemClock } from '../clock.ts';
import { readTextIfExists } from '../fsutil.ts';
import type { Tier } from '../provider.ts';
import { buildMetrics } from './metrics.ts';
import { formatWatchValue } from './watchdog.ts';
import { createEscalationStore } from '../store/escalation-store.ts';
import { createEventLog, type HarnessEvent } from '../store/event-log.ts';
import { createFrameStore, type FrameRecord } from '../store/frame-store.ts';
import { createRunStore, type RunRecord } from '../store/run-store.ts';
import { createTaskStore, type Task, type TaskStatus } from '../store/task-store.ts';

const TASK_STATUSES: TaskStatus[] = ['new', 'in-progress', 'blocked', 'done', 'discarded'];
const TIERS: Tier[] = ['small', 'medium', 'large'];

export interface TierUsage {
  requests: number;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}

export interface FrameRow {
  id: string;
  kind: FrameRecord['kind'];
  tier: Tier;
  status: FrameRecord['status'];
  task?: string;
  outcome?: string;
  verdict?: string;
  maxContextTokens: number;
  requests: number;
}

export interface StatusReport {
  run: {
    id: string;
    status: RunRecord['status'];
    phase: RunRecord['phase'];
    goal: string;
    workdir: string;
    provider: string;
    outcome?: { status: 'done' | 'failed'; summary: string };
  };
  stack: { id: string; kind: string; task?: string; status: string; maxContextTokens: number }[];
  tasks: {
    counts: Record<TaskStatus, number>;
    items: { id: string; status: TaskStatus; title: string; commit?: string }[];
    /** Done tasks whose commit failed or has not run yet. */
    uncommitted: string[];
  };
  frames: { total: number; done: number; overflow: number; failed: number; delegates: number; rows: FrameRow[] };
  context: { cap: number; maxFrameContext: number; maxFrame?: string; capViolations: number };
  usage: Record<Tier, TierUsage>;
  verdicts: { accept: number; rework: number; reject: number; awaiting: string[] };
  openEscalation?: { id: string; question: string };
  recentEvents: HarnessEvent[];
}

const firstLine = (s: string): string => s.split('\n', 1)[0] ?? '';

/** Latest run directory under `runsDir` (run ids sort chronologically), or undefined. */
export async function latestRunDir(runsDir: string): Promise<string | undefined> {
  let names: string[];
  try {
    names = await readdir(runsDir);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw e;
  }
  const hit = names.filter((n) => /^\d{8}-\d{6}-/.test(n)).sort().at(-1);
  return hit ? `${runsDir}/${hit}` : undefined;
}

/** Read-only report of a run directory: no model calls, no lock. */
export async function buildStatus(runDir: string, opts: { events?: number } = {}): Promise<StatusReport> {
  const run = await createRunStore(runDir, systemClock).load();
  const frames = await createFrameStore(runDir, systemClock).list();
  const tasks = await createTaskStore(runDir, systemClock).list();
  const log = createEventLog(runDir, systemClock);
  const events = await log.read();
  const escalations = createEscalationStore(runDir, systemClock);

  const goal = firstLine((await readTextIfExists(`${runDir}/goal.md`)) ?? '');
  const byId = new Map(frames.map((f) => [f.id, f]));

  const counts = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;
  for (const t of tasks) counts[t.status] += 1;

  const real = frames.filter((f) => f.kind !== 'delegate');
  let maxFrame: FrameRecord | undefined;
  for (const f of frames) if (!maxFrame || f.maxContextTokens > maxFrame.maxContextTokens) maxFrame = f;

  const usage = Object.fromEntries(
    TIERS.map((t) => [t, { requests: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }]),
  ) as Record<Tier, TierUsage>;
  for (const e of events) {
    if (e.type !== 'usage' || !e.frame) continue;
    const f = byId.get(e.frame);
    if (!f) continue;
    const u = usage[f.tier];
    u.requests += 1;
    u.input += Number(e.input ?? 0);
    u.cacheRead += Number(e.cacheRead ?? 0);
    u.cacheWrite += Number(e.cacheWrite ?? 0);
    u.output += Number(e.output ?? 0);
  }

  const verdicts = { accept: 0, rework: 0, reject: 0, awaiting: [] as string[] };
  for (const f of frames) {
    if (f.verdict) verdicts[f.verdict.kind] += 1;
    if (f.awaitingVerdict) verdicts.awaiting.push(f.awaitingVerdict);
  }

  const openIds = await escalations.open();
  const openId = openIds.at(-1);
  const open = openId ? await escalations.get(openId) : undefined;

  const n = opts.events ?? 5;
  return {
    run: {
      id: run.id,
      status: run.status,
      phase: run.phase,
      goal,
      workdir: run.workdir,
      provider: run.provider,
      ...(run.outcome ? { outcome: run.outcome } : {}),
    },
    stack: run.stack.flatMap((id) => {
      const f = byId.get(id);
      return f
        ? [{ id, kind: f.kind, ...(f.task ? { task: f.task } : {}), status: f.status, maxContextTokens: f.maxContextTokens }]
        : [];
    }),
    tasks: {
      counts,
      items: tasks.map((t: Task) => ({
        id: t.id,
        status: t.status,
        title: t.title,
        ...(t.commit ? { commit: t.commit } : {}),
      })),
      uncommitted: tasks.filter((t) => t.status === 'done' && t.commit === undefined).map((t) => t.id),
    },
    frames: {
      total: real.length,
      done: real.filter((f) => f.status === 'done').length,
      overflow: real.filter((f) => f.status === 'overflow').length,
      failed: real.filter((f) => f.status === 'failed').length,
      delegates: frames.length - real.length,
      rows: frames.map((f) => ({
        id: f.id,
        kind: f.kind,
        tier: f.tier,
        status: f.status,
        ...(f.task ? { task: f.task } : {}),
        ...(f.outcome ? { outcome: f.outcome } : {}),
        ...(f.verdict ? { verdict: f.verdict.by ? `${f.verdict.kind} (${f.verdict.by})` : f.verdict.kind } : {}),
        maxContextTokens: f.maxContextTokens,
        requests: f.requests,
      })),
    },
    context: {
      cap: run.config.budget.cap,
      maxFrameContext: maxFrame?.maxContextTokens ?? 0,
      ...(maxFrame && maxFrame.maxContextTokens > 0 ? { maxFrame: maxFrame.id } : {}),
      capViolations: events.filter((e) => e.type === 'cap_exceeded').length,
    },
    usage,
    verdicts,
    ...(open ? { openEscalation: { id: open.id, question: open.question } } : {}),
    recentEvents: n > 0 ? events.slice(-n) : [],
  };
}

/** `84213` → `84 213`. */
export const fmt = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

function eventLine(e: HarnessEvent): string {
  const { ts, type, frame, ...rest } = e;
  const fields = Object.entries(rest)
    .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' ');
  return `  ${ts} ${type}${frame ? ` ${frame}` : ''}${fields ? ` ${fields}` : ''}`;
}

/** The text of `status` (§11). */
export function formatStatus(r: StatusReport): string {
  const out: string[] = [];
  out.push(`run ${r.run.id}  status ${r.run.status}  phase ${r.run.phase}`);
  out.push(`goal: ${r.run.goal}`);
  out.push(
    'stack: ' +
      (r.stack.length === 0
        ? '(empty)'
        : r.stack
            .map((s, i) => {
              const last = i === r.stack.length - 1;
              return `${s.id} ${s.kind}${s.task ? ` ${s.task}` : ''} (${s.status}${last ? `, max ${fmt(s.maxContextTokens)}` : ''})`;
            })
            .join(' > ')),
  );
  const c = r.tasks.counts;
  out.push(
    `tasks: new ${c.new}, in-progress ${c['in-progress']}, blocked ${c.blocked}, done ${c.done}, discarded ${c.discarded}`,
  );
  for (const t of r.tasks.items) {
    out.push(`  ${t.id} ${t.status.padEnd(11)} ${t.title}${t.commit ? `  commit ${t.commit.slice(0, 7)}` : ''}`);
  }
  if (r.tasks.uncommitted.length > 0) out.push(`  uncommitted done tasks: ${r.tasks.uncommitted.join(', ')}`);
  const f = r.frames;
  out.push(`frames: ${f.total} (done ${f.done}, overflow ${f.overflow}, failed ${f.failed}); delegates ${f.delegates}`);
  out.push(
    `context: cap ${fmt(r.context.cap)}; max frame context ${fmt(r.context.maxFrameContext)}` +
      `${r.context.maxFrame ? ` (${r.context.maxFrame})` : ''}; cap violations ${r.context.capViolations}`,
  );
  const used = TIERS.filter((t) => r.usage[t].requests > 0).map((t) => `${t} ${r.usage[t].requests} req`);
  out.push(`usage by tier: ${used.length > 0 ? used.join(', ') : 'none'}`);
  const v = r.verdicts;
  out.push(
    `verdicts: accept ${v.accept}, rework ${v.rework}, reject ${v.reject}` +
      `${v.awaiting.length > 0 ? `; awaiting ${v.awaiting.join(', ')}` : ''}`,
  );
  if (r.openEscalation) out.push(`open escalation: ${r.openEscalation.id} ${firstLine(r.openEscalation.question)}`);
  if (r.run.outcome) out.push(`outcome: ${r.run.outcome.status}: ${firstLine(r.run.outcome.summary)}`);
  out.push(`recent events: (last ${r.recentEvents.length})`);
  for (const e of r.recentEvents) out.push(eventLine(e));
  return out.join('\n') + '\n';
}

/** The text of `report.md` (§7.8): outcome, goal definition and root assessment, tables, totals. */
export async function renderReport(runDir: string): Promise<string> {
  const r = await buildStatus(runDir, { events: 0 });
  const frames = await createFrameStore(runDir, systemClock).list();
  const charter = (await readTextIfExists(`${runDir}/charter.md`))?.trim();
  const root = frames.find((f) => f.kind === 'root');
  const out: string[] = [`# Run ${r.run.id}`, '', `Status: ${r.run.status}`];
  out.push('', '## Outcome', r.run.outcome ? `${r.run.outcome.status}: ${r.run.outcome.summary}` : 'No outcome recorded.');
  out.push('', '## Goal definition', charter || 'No goal definition recorded.');
  out.push('', '## Root assessment', root?.assessment?.trim() || 'No assessment recorded.');
  out.push('', '## Tasks', '| id | status | commit | title |', '|---|---|---|---|');
  for (const t of r.tasks.items) out.push(`| ${t.id} | ${t.status} | ${t.commit ?? ''} | ${t.title} |`);
  out.push('', '## Frames', '| id | kind | tier | task | outcome | verdict | max context | requests |', '|---|---|---|---|---|---|---|---|');
  for (const f of r.frames.rows) {
    out.push(
      `| ${f.id} | ${f.kind} | ${f.tier} | ${f.task ?? ''} | ${f.outcome ?? f.status} | ${f.verdict ?? ''} | ${f.maxContextTokens} | ${f.requests} |`,
    );
  }
  const m = await buildMetrics(runDir);
  out.push(
    '',
    '## Usage by tier',
    '| tier | model | requests | input | cache read | cache write | output | usd |',
    '|---|---|---|---|---|---|---|---|',
  );
  for (const t of TIERS) {
    const u = m.byTier[t];
    out.push(
      `| ${t} | ${m.prices[t].model} | ${u.requests} | ${u.tokens.input} | ${u.tokens.cacheRead} | ${u.tokens.cacheWrite} | ${u.tokens.output} | ${u.usd.toFixed(2)} |`,
    );
  }
  const g = m.total;
  out.push(
    `| total | | ${g.requests} | ${g.tokens.input} | ${g.tokens.cacheRead} | ${g.tokens.cacheWrite} | ${g.tokens.output} | ${g.usd.toFixed(2)} |`,
  );
  const pr = (t: Tier): string => {
    const p = m.prices[t].price;
    return `${t} ${p ? [p.input, p.output, p.cacheRead, p.cacheWrite].join('/') : '?'}`;
  };
  out.push('', `Prices ($/MTok input/output/cache read/cache write): ${TIERS.map(pr).join('; ')}`);
  if (m.unpriced.length > 0) out.push(`Unpriced models: ${m.unpriced.join(', ')}`);
  out.push(
    '',
    '## Context',
    `Cap ${r.context.cap}; max frame context ${r.context.maxFrameContext}${r.context.maxFrame ? ` (${r.context.maxFrame})` : ''}; cap violations ${r.context.capViolations}.`,
  );
  const wev = await createEventLog(runDir, systemClock).read({ types: ['watchdog', 'watchdog_stop'] });
  out.push('', '## Watchdog');
  for (const e of wev.filter((x) => x.type === 'watchdog_stop')) {
    const rule = String(e.rule);
    out.push(
      `Stopped by the watchdog at ${e.ts}: ${rule} value ${formatWatchValue(rule, Number(e.value))} >= threshold ${formatWatchValue(rule, Number(e.threshold))} (frame ${e.frame ?? '-'}); the run is interrupted and resumable.`,
    );
  }
  for (const e of wev.filter((x) => x.type === 'watchdog')) {
    const rule = String(e.rule);
    out.push(
      `- ${e.ts} ${rule} ${e.frame ?? '-'} value ${formatWatchValue(rule, Number(e.value))} threshold ${formatWatchValue(rule, Number(e.threshold))}`,
    );
  }
  if (wev.length === 0) out.push('No alerts.');
  return out.join('\n') + '\n';
}

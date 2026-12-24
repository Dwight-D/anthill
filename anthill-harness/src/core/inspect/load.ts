/** Read-only loading of one run directory into a snapshot. Writes nothing and takes no lock. */
import { readdir, readFile, stat } from 'node:fs/promises';
import { buildMetrics, type FrameMetrics, type MetricsReport } from '../engine/metrics.ts';
import type { HarnessEvent } from '../store/event-log.ts';
import type { FrameRecord, FrameState, StateVersionRecord } from '../store/frame-store.ts';
import { parseLineStates } from './line-parse.ts';
import { lockLive, type RunRef } from './runs.ts';
import type { Recording } from './types.ts';

export interface Ev extends HarnessEvent {
  seq: number;
}
export interface RawVersion {
  version: number;
  at: string;
  restatedAfter: string[];
  source: 'states' | 'line.md' | 'frame.json';
  state: FrameState;
}
export interface Snapshot {
  ref: RunRef;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  run: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  watch?: any;
  events: Ev[];
  frames: Map<string, FrameRecord>;
  order: string[];
  children: Map<string, string[]>;
  goal: string;
  versions: Map<string, RawVersion[]>;
  recording: Recording;
  metrics?: MetricsReport;
  fm: Map<string, FrameMetrics>;
  asOf: string;
  harnessVersion?: string;
  hasLineLog: boolean;
  missing: string[];
}

const readText = async (p: string): Promise<string | undefined> => {
  try {
    return await readFile(p, 'utf8');
  } catch {
    return undefined;
  }
};
const readJson = async <T>(p: string): Promise<T | undefined> => {
  const t = await readText(p);
  if (t === undefined) return undefined;
  try {
    return JSON.parse(t) as T;
  } catch {
    return undefined;
  }
};
const mtime = async (p: string): Promise<number> => {
  try {
    return (await stat(p)).mtimeMs;
  } catch {
    return 0;
  }
};
const size = async (p: string): Promise<number> => {
  try {
    return (await stat(p)).size;
  } catch {
    return 0;
  }
};

export function parseEvents(text: string): Ev[] {
  const out: Ev[] = [];
  for (const l of text.split('\n')) {
    if (l.trim() === '') continue;
    try {
      const e = JSON.parse(l) as HarnessEvent;
      if (e && typeof e.ts === 'string' && typeof e.type === 'string') out.push({ ...e, seq: out.length });
    } catch {
      // truncated line
    }
  }
  return out;
}

function flatten(rows: FrameMetrics[], into: Map<string, FrameMetrics>): void {
  for (const r of rows) {
    into.set(r.id, r);
    flatten(r.children, into);
  }
}

async function loadFresh(ref: RunRef): Promise<Snapshot> {
  const dir = ref.path;
  const run = await readJson<Record<string, unknown>>(`${dir}/run.json`);
  if (!run) throw new Error(`run.json unreadable in ${dir}`);
  const watch = await readJson<Record<string, unknown>>(`${dir}/watch.json`);
  const events = parseEvents((await readText(`${dir}/events.jsonl`)) ?? '');
  const missing: string[] = [];

  const frames = new Map<string, FrameRecord>();
  let names: string[] = [];
  try {
    names = (await readdir(`${dir}/frames`)).filter((n) => /^F-\d+$/.test(n)).sort();
  } catch {
    // no frames yet
  }
  for (const n of names) {
    const f = await readJson<FrameRecord>(`${dir}/frames/${n}/frame.json`);
    if (f) frames.set(n, f); // a frame without frame.json is mid-creation: skipped
  }
  const order = [...frames.keys()];
  const children = new Map<string, string[]>();
  for (const id of order) {
    const p = frames.get(id)!.parent;
    if (p && frames.has(p)) children.set(p, [...(children.get(p) ?? []), id]);
  }

  const goal = ((await readText(`${dir}/input.md`)) ?? (await readText(`${dir}/goal.md`)) ?? '').trim();

  // state versions: states/vN.json, else line.md, newest always from frame.json
  const lineText = await readText(`${dir}/line.md`);
  const parsed = lineText ? parseLineStates(lineText) : [];
  const versions = new Map<string, RawVersion[]>();
  let stateFrames = 0;
  let framesWithFiles = 0;
  for (const id of order) {
    const f = frames.get(id)!;
    const byV = new Map<number, RawVersion>();
    for (const p of parsed.filter((x) => x.frame === id)) {
      byV.set(p.version, { version: p.version, at: p.at, restatedAfter: p.restatedAfter, source: 'line.md', state: p.state });
    }
    let files: string[] = [];
    try {
      files = (await readdir(`${dir}/frames/${id}/states`)).filter((n) => /^v\d+\.json$/.test(n));
    } catch {
      // none
    }
    for (const n of files) {
      const r = await readJson<StateVersionRecord>(`${dir}/frames/${id}/states/${n}`);
      if (r?.state) byV.set(r.version, { version: r.version, at: r.at, restatedAfter: r.restatedAfter ?? [], source: 'states', state: r.state });
    }
    if (f.state) {
      stateFrames++;
      if (files.length > 0) framesWithFiles++;
      const cur = byV.get(f.state.version);
      if (!cur) byV.set(f.state.version, { version: f.state.version, at: f.state.at, restatedAfter: [], source: 'frame.json', state: f.state });
      else if (cur.source === 'line.md') byV.set(f.state.version, { ...cur, state: f.state, source: 'frame.json' });
    }
    const list = [...byV.values()].sort((a, b) => a.version - b.version);
    if (list.length > 0) versions.set(id, list);
  }

  const calls = events.filter((e) => e.type === 'tool_call');
  const recording: Recording = {
    toolSummaries: calls.length === 0 || calls.some((e) => typeof e.summary === 'string'),
    assistantTexts: events.some((e) => e.type === 'assistant_text') || !events.some((e) => e.type === 'usage'),
    stateFiles: stateFrames === 0 || framesWithFiles > 0,
  };
  if (!recording.toolSummaries) missing.push('tool inputs not recorded in this run');
  if (!recording.assistantTexts) missing.push('what frames said is not recorded in this run');
  if (!recording.stateFiles) missing.push('state versions rebuilt from line.md (not recorded as data in this run)');

  let metrics: MetricsReport | undefined;
  const fm = new Map<string, FrameMetrics>();
  try {
    metrics = await buildMetrics(dir);
    flatten(metrics.frames, fm);
  } catch {
    missing.push('cost not available (the run records could not be read together)');
  }

  let harnessVersion: string | undefined;
  const runs = await readText(`${dir}/../runs.jsonl`);
  if (runs && ref.path.split('/').at(-2) === 'logs') {
    for (const l of runs.split('\n')) {
      try {
        const o = JSON.parse(l) as { id?: string; harnessCommit?: string };
        if (o.id === ref.id && o.harnessCommit) harnessVersion = o.harnessCommit;
      } catch {
        // skip
      }
    }
  }

  const asOf = events.reduce((m, e) => (e.ts > m ? e.ts : m), '') || String(run.updatedAt ?? run.createdAt ?? '');
  return {
    ref, run, ...(watch ? { watch } : {}), events, frames, order, children, goal, versions, recording,
    ...(metrics ? { metrics } : {}), fm, asOf, ...(harnessVersion ? { harnessVersion } : {}),
    hasLineLog: lineText !== undefined, missing,
  };
}

interface CacheEntry {
  key: string;
  snap: Snapshot;
}
const cache = new Map<string, CacheEntry>();

/** The snapshot of a run, rebuilt when `events.jsonl` grew or `run.json` / `watch.json` changed. */
export async function loadSnapshot(ref: RunRef): Promise<Snapshot> {
  const key = [
    await size(`${ref.path}/events.jsonl`),
    await mtime(`${ref.path}/run.json`),
    await mtime(`${ref.path}/watch.json`),
    await mtime(`${ref.path}/frames`),
  ].join(':');
  const hit = cache.get(ref.path);
  if (hit && hit.key === key) return hit.snap;
  const snap = await loadFresh(ref);
  cache.set(ref.path, { key, snap });
  return snap;
}

export const isLive = lockLive;

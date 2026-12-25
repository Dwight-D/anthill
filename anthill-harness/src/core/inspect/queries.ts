/** The section D queries over a runs root. Read-only: no lock, no write, no model call. */
import { execFile } from 'node:child_process';
import { open, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, relative, resolve, sep } from 'node:path';
import { systemClock, type Clock } from '../clock.ts';
import { readFrontmatter, splitSections } from '../fsutil.ts';
import { descentBet, type FrameRecord } from '../store/frame-store.ts';
import { readEventsFrom } from './follow.ts';
import { loadSnapshot, type Snapshot } from './load.ts';
import {
  activityOf, alertsOf, buildTimeline, graphOf, eventsOfFrame, labelOf, needsPerson, pathIds, pathLevels, returnsOf, runOf, secs,
  shortText, timeStrip, treeRow, trialView, usdOwn, usdTotal, versionsOf, wantOf, type Ctx,
} from './model.ts';
import { lockLive, resolveRun, scanRuns, type RunRef } from './runs.ts';
import { InspectError, PRICE_BASIS } from './types.ts';
import type {
  Alert, CostRow, EscalationRow, FileResult, FrameDetail, ListRunsResult, Pointer, RunListItem, Stamped, TimelineEntry, TimelineKind, TreeRow, View,
} from './types.ts';
import type { FrameMetrics } from '../engine/metrics.ts';
import { frameDetailText, frameTreeText, runSummaryText } from './text.ts';

export type CommitFiles = (workdir: string, sha: string) => Promise<string[] | undefined>;

const defaultCommitFiles: CommitFiles = (workdir, sha) =>
  new Promise((res) => {
    execFile('git', ['-C', workdir, 'show', '--name-only', '--format=', sha], { timeout: 5000 }, (err, out) => {
      res(err ? undefined : out.split('\n').filter(Boolean));
    });
  });

export interface InspectorOpts {
  root: string;
  clock?: Clock;
  git?: CommitFiles;
  /** The CLI may name a run directory by path; HTTP and MCP never do. */
  allowPath?: boolean;
}

const TEXT_CAP = 200_000;
const IMAGE_CAP = 2 * 1024 * 1024;
const IMAGES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

export type Inspector = ReturnType<typeof createInspector>;

export function createInspector(opts: InspectorOpts) {
  const clock = opts.clock ?? systemClock;
  const commitFiles = opts.git ?? defaultCommitFiles;

  async function open_(run: string | undefined): Promise<Ctx & { ref: RunRef }> {
    const ref = await resolveRun(opts.root, run, { allowPath: opts.allowPath === true });
    let snap: Snapshot;
    try {
      snap = await loadSnapshot(ref);
    } catch (e) {
      throw new InspectError('unknown_run', (e as Error).message);
    }
    return { snap, now: clock.now(), live: await lockLive(ref.path), ref };
  }
  const stamp = (c: Ctx): Stamped => ({ asOf: c.snap.asOf, live: c.live });

  async function readEscalations(c: Ctx): Promise<EscalationRow[]> {
    const dir = `${c.snap.ref.path}/escalations`;
    let names: string[] = [];
    try {
      names = (await readdir(dir)).filter((n) => /^E-\d+\.md$/.test(n)).sort();
    } catch {
      return [];
    }
    const out: EscalationRow[] = [];
    for (const n of names) {
      try {
        const { data, body } = await readFrontmatter(`${dir}/${n}`);
        const s = splitSections(body, ['Question', 'Context', 'Options', 'Answer']);
        out.push({
          id: String(data.id ?? n.slice(0, -3)), frame: String(data.frame ?? ''), status: String(data.status ?? 'open'),
          question: s.Question ?? '', context: s.Context ?? '',
          options: (s.Options ?? '').split('\n').map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*/, '').trim()).filter(Boolean),
          ...(s.Answer ? { answer: s.Answer } : {}),
          ...(data['created-at'] ? { createdAt: String(data['created-at']) } : {}),
          ...(data['answered-at'] ? { answeredAt: String(data['answered-at']) } : {}),
        });
      } catch {
        // unreadable escalation file: skipped
      }
    }
    return out;
  }

  const needFrame = (c: Ctx, id: string | undefined): FrameRecord => {
    const f = id ? c.snap.frames.get(id) : undefined;
    if (!f) throw new InspectError('unknown_frame', `unknown frame "${id ?? ''}" in ${c.snap.ref.key}`);
    return f;
  };

  const api = {
    root: opts.root,

    async resolve(run?: string): Promise<RunRef> {
      return resolveRun(opts.root, run, { allowPath: opts.allowPath === true });
    },

    async listRuns(): Promise<ListRunsResult> {
      const refs = (await scanRuns(opts.root)).reverse();
      const runs: RunListItem[] = [];
      let anyLive = false;
      let asOf = '';
      for (const ref of refs) {
        try {
          const snap = await loadSnapshot(ref);
          const live = await lockLive(ref.path);
          anyLive ||= live;
          if (snap.asOf > asOf) asOf = snap.asOf;
          const r = snap.run;
          const end = snap.events.findLast((e) => e.type === 'run_end')?.ts;
          runs.push({
            key: ref.key, name: ref.name, id: ref.id, path: ref.path, status: String(r.status), live,
            startedAt: String(r.createdAt ?? ''), ...(end ? { endedAt: end } : {}),
            spentUsd: typeof snap.watch?.usd === 'number' ? snap.watch.usd : (snap.metrics?.total.usd ?? null),
            goal: (snap.goal.split('\n').find((l) => l.trim()) ?? '').trim(),
          });
        } catch {
          // run.json unreadable: skipped
        }
      }
      // run ids begin with the start time, so newest first is id descending
      runs.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : a.key < b.key ? 1 : -1));
      return { asOf, live: anyLive, runs };
    },

    async runSummary(run?: string) {
      const c = await open_(run);
      const esc = await readEscalations(c);
      const { ids } = pathIds(c);
      const open = esc.find((e) => e.status === 'open');
      const recent = buildTimeline(c).filter((e) => e.kind !== 'tool' && e.kind !== 'said').slice(-5);
      return {
        ...stamp(c), run: runOf(c), path: pathLevels(c, ids), alerts: alertsOf(c),
        ...(open ? { openEscalation: open } : {}), recent,
      };
    },
    async runSummaryText(run?: string): Promise<string> {
      const c = await open_(run);
      return runSummaryText(c, await readEscalations(c));
    },

    async frameTree(run?: string, args: { under?: string; depth?: number } = {}) {
      const c = await open_(run);
      const esc = await readEscalations(c);
      const root = args.under ?? (c.snap.run.rootFrame as string | undefined) ?? c.snap.order[0];
      needFrame(c, root);
      return { ...stamp(c), root: treeRow(c, root!, args.depth, esc) };
    },
    async frameTreeText(run?: string, args: { under?: string; depth?: number } = {}): Promise<string> {
      const t = await api.frameTree(run, args);
      return frameTreeText(t.root as TreeRow);
    },

    async activePath(run?: string, at?: string) {
      const c = await open_(run);
      const { ids, source } = pathIds(c, at);
      return { ...stamp(c), path: pathLevels(c, ids, at), pathSource: source };
    },

    async frameDetail(run: string | undefined, frame: string, history = false): Promise<FrameDetail> {
      const c = await open_(run);
      const f = needFrame(c, frame);
      const { snap } = c;
      const dir = snap.ref.path;
      const missing: string[] = [];
      const kids = (snap.children.get(frame) ?? []).map((k) => snap.frames.get(k)!);
      const fm: FrameMetrics | undefined = snap.fm.get(frame);
      const versions = versionsOf(snap, frame);
      if (history && !snap.recording.stateFiles && versions.length > 0) missing.push('state versions rebuilt from line.md (not recorded as data in this run)');
      const act = f.status === 'running' && c.live ? activityOf(c, frame) : activityOf(c, frame);
      if (act) for (const m of act.missing) if (!missing.includes(m)) missing.push(m);

      const scratch: FrameDetail['files']['scratch'] = [];
      try {
        for (const n of (await readdir(`${dir}/scratch/${frame}`)).sort()) {
          const s = await stat(`${dir}/scratch/${frame}/${n}`);
          scratch.push({ path: `scratch/${frame}/${n}`, size: s.size, dir: s.isDirectory() });
        }
      } catch {
        // no scratch
      }
      const pointers: Pointer[] = [];
      for (const text of f.answer?.pointers ?? []) pointers.push(await classify(text, dir, String(snap.run.workdir ?? '')));
      const sha = eventsOfFrame(snap, frame).findLast((e) => e.type === 'commit')?.sha;
      let commit: FrameDetail['files']['commit'];
      if (typeof sha === 'string') {
        const files = await commitFiles(String(snap.run.workdir ?? ''), sha);
        commit = { sha, ...(files ? { files } : {}) };
      }
      const text = async (n: string) => (await readFile(`${dir}/frames/${frame}/${n}`, 'utf8').catch(() => undefined))?.trim() || undefined;
      const opening = await text('head.md');
      const firstWords = await text('approach.md');
      const { anchor: _a, pending: _p, ...frameOut } = f;
      return {
        ...stamp(c), frame: frameOut as FrameRecord, label: labelOf(snap, f),
        ...(f.descent ? { descent: f.descent } : {}), ...(f.state ? { state: f.state } : {}),
        ...(history ? { versions } : {}),
        children: kids.map((k) => ({
          frame: k.id, label: labelOf(snap, k), ...(k.descent ? { descent: k.descent } : {}), ...(k.answer ? { answer: k.answer } : {}),
          status: k.status, usdTotal: usdTotal(snap, k.id), wallSeconds: snap.fm.get(k.id)?.wallSeconds ?? 0,
        })),
        ...(f.answer ? { answer: f.answer } : {}),
        ...(act ? { activity: act } : {}),
        cost: { own: fm?.own ?? null, total: fm?.total ?? null },
        ...(opening ? { opening } : {}), ...(firstWords ? { firstWords } : {}),
        files: { scratch, pointers, ...(commit ? { commit } : {}) }, missing,
      };
    },
    async frameDetailText(run: string | undefined, frame: string): Promise<string> {
      return frameDetailText(await api.frameDetail(run, frame, true));
    },

    async timeline(run?: string, a: { since?: string; after?: number; frame?: string; kinds?: string[]; tools?: boolean; limit?: number } = {}) {
      const c = await open_(run);
      let es = buildTimeline(c);
      const kinds = a.kinds && a.kinds.length > 0 ? new Set<string>(a.kinds) : undefined;
      es = es.filter((e) => (a.tools || kinds?.has(e.kind) ? true : e.kind !== 'tool' && e.kind !== 'said'));
      if (kinds) es = es.filter((e) => kinds.has(e.kind as TimelineKind));
      if (a.since) es = es.filter((e) => e.ts >= a.since!);
      if (a.after !== undefined) es = es.filter((e) => e.seq > a.after!);
      if (a.frame) es = es.filter((e) => e.frame === a.frame);
      const limit = a.limit ?? 200;
      const entries: TimelineEntry[] = a.after !== undefined || a.since ? es.slice(0, limit) : es.slice(-limit);
      return { ...stamp(c), entries, next: entries.at(-1)?.seq ?? a.after ?? -1 };
    },

    async activity(run?: string, a: { frame?: string; last?: number } = {}) {
      const c = await open_(run);
      const id =
        a.frame ??
        (c.snap.run.stack as string[] | undefined)?.at(-1) ??
        c.snap.order.findLast((x) => c.snap.frames.get(x)?.status === 'running') ??
        (c.snap.run.rootFrame as string | undefined);
      needFrame(c, id);
      return { ...stamp(c), ...activityOf(c, id!, a.last ?? 10)! };
    },

    async cost(run?: string, under?: string) {
      const c = await open_(run);
      const { snap } = c;
      const rootId = snap.run.rootFrame as string | undefined;
      const total = rootId ? usdTotal(snap, rootId) : 0;
      const rows: CostRow[] = [];
      const walk = (id: string, depth: number) => {
        const f = snap.frames.get(id);
        if (!f) return;
        const m = snap.fm.get(id);
        rows.push({
          id, label: labelOf(snap, f), depth: f.depth ?? depth, ownUsd: usdOwn(snap, id), totalUsd: usdTotal(snap, id),
          share: total > 0 ? Math.round((usdTotal(snap, id) / total) * 1e4) / 1e4 : 0,
          wallSeconds: m?.wallSeconds ?? 0, requests: m?.own.requests ?? 0, peakContext: m?.own.peakContext ?? 0,
        });
        for (const k of snap.children.get(id) ?? []) walk(k, depth + 1);
      };
      const start = under ?? (snap.run.rootFrame as string | undefined);
      if (under) needFrame(c, under);
      if (start) walk(start, 0);
      const r = runOf(c);
      return { ...stamp(c), budgetUsd: r.budgetUsd, spentUsd: typeof snap.watch?.usd === 'number' || !rootId ? r.spentUsd : total, priceBasis: PRICE_BASIS, rows };
    },

    async escalations(run?: string, onlyOpen?: boolean) {
      const c = await open_(run);
      const all = await readEscalations(c);
      return { ...stamp(c), escalations: onlyOpen ? all.filter((e) => e.status === 'open') : all };
    },

    async readFile(run: string | undefined, path: string): Promise<Stamped & FileResult> {
      const c = await open_(run);
      const { real, shown } = await confine(c, path);
      const s = await stat(real);
      if (s.isDirectory()) {
        const entries: NonNullable<FileResult['entries']> = [];
        for (const n of (await readdir(real)).sort()) {
          const es = await stat(`${real}/${n}`).catch(() => undefined);
          if (es) entries.push({ name: n, dir: es.isDirectory(), size: es.size });
        }
        return { ...stamp(c), path: shown, kind: 'dir', entries };
      }
      const ext = basename(real).split('.').at(-1)?.toLowerCase() ?? '';
      const mime = IMAGES[ext];
      if (mime) {
        if (s.size > IMAGE_CAP) throw new InspectError('too_large', `image is ${s.size} bytes (limit ${IMAGE_CAP})`);
        return { ...stamp(c), path: shown, kind: 'image', mimeType: mime, data: (await readFile(real)).toString('base64') };
      }
      const fh = await open(real, 'r');
      try {
        const buf = Buffer.alloc(Math.min(s.size, TEXT_CAP * 4));
        const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
        const head = buf.subarray(0, Math.min(bytesRead, 4096));
        if (head.includes(0)) throw new InspectError('binary', `binary file: ${shown}`);
        const full = buf.subarray(0, bytesRead).toString('utf8');
        const truncated = full.length > TEXT_CAP || s.size > bytesRead;
        return { ...stamp(c), path: shown, kind: 'text', text: full.slice(0, TEXT_CAP), ...(truncated ? { truncated: true } : {}) };
      } finally {
        await fh.close();
      }
    },

    async view(run?: string, at?: string): Promise<View> {
      const c = await open_(run);
      const esc = await readEscalations(c);
      const { ids, source } = pathIds(c, at);
      const path = pathLevels(c, ids, at);
      const needIds = at ? ids : [...new Set([...ids, ...(c.snap.run.rootFrame ? [c.snap.run.rootFrame as string] : [])])];
      return {
        ...stamp(c), run: runOf(c), path, pathSource: source,
        ...((g) => (g ? { tree: g } : {}))(graphOf(c, new Set(ids), at)),
        timestrip: timeStrip(c, new Set(ids)), returns: returnsOf(c.snap),
        needsPerson: needsPerson(c.snap, needIds, esc), alerts: alertsOf(c),
      };
    },

    /** A file under the run directory for `<img>` and downloads: its real path and content type. */
    async rawFile(run: string | undefined, path: string): Promise<{ real: string; size: number; mime: string }> {
      const c = await open_(run);
      const { real } = await confine(c, path);
      const s = await stat(real);
      if (s.isDirectory()) throw new InspectError('bad_request', 'a directory has no raw form');
      const ext = basename(real).split('.').at(-1)?.toLowerCase() ?? '';
      const mime = IMAGES[ext];
      if (mime) {
        if (s.size > IMAGE_CAP) throw new InspectError('too_large', `image is ${s.size} bytes (limit ${IMAGE_CAP})`);
        return { real, size: s.size, mime };
      }
      const fh = await open(real, 'r');
      try {
        const buf = Buffer.alloc(Math.min(s.size, 4096));
        const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
        if (buf.subarray(0, bytesRead).includes(0)) throw new InspectError('binary', `binary file: ${path}`);
      } finally {
        await fh.close();
      }
      return { real, size: s.size, mime: 'text/plain; charset=utf-8' };
    },

    /** New events of a run from a byte offset, for the live stream. */
    async eventsFrom(run: string | undefined, offset: number) {
      const ref = await api.resolve(run);
      return { ref, ...(await readEventsFrom(`${ref.path}/events.jsonl`, offset)) };
    },
    /** Size of a run's event log, for "new events only". */
    async eventsSize(ref: RunRef): Promise<number> {
      return (await stat(`${ref.path}/events.jsonl`).catch(() => ({ size: 0 }))).size;
    },
    /** The status of a run and whether a process holds it, for the stream's end. */
    async runState(ref: RunRef): Promise<{ status: string; live: boolean }> {
      const live = await lockLive(ref.path);
      const rec = JSON.parse(await readFile(`${ref.path}/run.json`, 'utf8')) as { status: string };
      return { status: rec.status, live };
    },
  };
  return api;
}

/** Resolve `path` against the run directory; refuse anything whose real path is outside it (`..`, absolute paths, symlinks). */
async function confine(c: Ctx, path: string): Promise<{ real: string; shown: string }> {
  if (typeof path !== 'string') throw new InspectError('bad_request', 'path is required');
  const base = await realpath(c.snap.ref.path);
  const target = resolve(base, path);
  const outside = (p: string): boolean => {
    const rel = relative(base, p);
    return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);
  };
  let real: string;
  try {
    real = await realpath(target);
  } catch {
    if (outside(target)) throw new InspectError('outside_run', `path is outside the run directory: ${path}`);
    throw new InspectError('not_found', `not found: ${path}`);
  }
  if (outside(real)) throw new InspectError('outside_run', `path is outside the run directory: ${path}`);
  const rel = relative(base, real);
  return { real, shown: rel === '' ? '.' : rel.split(sep).join('/') };
}

async function classify(text: string, runDir: string, workdir: string): Promise<Pointer> {
  const t = text.trim();
  if (/^commit\s+[0-9a-f]{7,40}\b/i.test(t) || /^[0-9a-f]{40}$/.test(t)) return { text, kind: 'commit' };
  const m = /^(?:[-*]\s*)?(\S+)/.exec(t);
  const cand = m?.[1]?.replace(/[`'"),.;]+$/, '') ?? '';
  if (!cand.includes('/') && !/\.[a-z0-9]{1,5}$/i.test(cand)) return { text, kind: 'other' };
  const abs = isAbsolute(cand) ? cand : resolve(workdir || '.', cand);
  const exists = await stat(abs).then(() => true, () => false);
  const rel = relative(runDir, abs);
  if (!rel.startsWith('..') && !isAbsolute(rel)) return { text, kind: 'run-file', path: rel.split(sep).join('/'), exists };
  return { text, kind: 'project-path', path: abs, exists };
}


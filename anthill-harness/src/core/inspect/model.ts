/** Derivations over a snapshot (INSPECTOR_SPEC §B, §C). Pure: no file access except where a function takes a reader. */
import { priceFor, usdOf } from '../engine/metrics.ts';
import { betsOf, descentBet, pictureOf, type FrameRecord, type FrameState } from '../store/frame-store.ts';
import { isSurprise } from '../tools/question-tools.ts';
import type { Ev, RawVersion, Snapshot } from './load.ts';
import type {
  Activity, Alert, Bet, Diff, EscalationRow, NeedsPerson, PathLevel, RivalView, Return, Run, TimelineEntry, TimeStrip,
  GraphNode, ToolRow, TreeRow, TrialView, Version,
} from './types.ts';
import { PRICE_BASIS } from './types.ts';

export interface Ctx {
  snap: Snapshot;
  now: Date;
  live: boolean;
}

export const secs = (from: string, to: string): number => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
const nowIso = (c: Ctx): string => c.now.toISOString().replace(/\.\d{3}Z$/, 'Z');
/** The reference "now" of a run: the clock when it is live, else the newest event. */
export const refTime = (c: Ctx): string => (c.live ? nowIso(c) : c.snap.asOf);

export function cut(s: string, n: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : `${t.slice(0, n - 1).trimEnd()}…`;
}
/** The first sentence, at most `n` characters. */
export function firstSentence(s: string, n = 160): string {
  const t = s.replace(/\s+/g, ' ').trim();
  const m = /^(.*?[.!?])(\s|$)/.exec(t);
  return cut(m ? m[1]! : t, n);
}
/** The first clause of a text ("short" form of wants and surprises). */
export function shortText(s: string, n = 110): string {
  const t = s.replace(/\s+/g, ' ').trim();
  const m = /^(.*?)(?:[.;:!?]\s|\s[—–]\s|\s-\s|$)/.exec(t);
  return cut(m && m[1] ? m[1] : t, n);
}

const evOf = new WeakMap<Snapshot, Map<string, Ev[]>>();
export function eventsOfFrame(snap: Snapshot, id: string): Ev[] {
  let m = evOf.get(snap);
  if (!m) {
    m = new Map();
    for (const e of snap.events) {
      if (!e.frame) continue;
      const l = m.get(e.frame);
      if (l) l.push(e);
      else m.set(e.frame, [e]);
    }
    evOf.set(snap, m);
  }
  return m.get(id) ?? [];
}

export const frameOf = (snap: Snapshot, id: string): FrameRecord | undefined => snap.frames.get(id);
export const usdTotal = (snap: Snapshot, id: string): number => round(snap.fm.get(id)?.total.usd ?? 0);
export const usdOwn = (snap: Snapshot, id: string): number => round(snap.fm.get(id)?.own.usd ?? 0);
const round = (n: number): number => Math.round(n * 1e4) / 1e4;

export function labelOf(snap: Snapshot, f: FrameRecord): string {
  const bet = descentBet(f.descent);
  if (bet) return bet;
  if (f.state?.want) return shortText(f.state.want, 48);
  if (f.task) return cut(f.task, 48);
  return f.kind;
}

export function goalLine(snap: Snapshot): string {
  const root = snap.run.rootFrame ? snap.frames.get(snap.run.rootFrame as string) : undefined;
  if (root?.state?.want) return firstSentence(root.state.want, 160);
  return firstSentence(snap.goal, 160);
}

export function wantOf(snap: Snapshot, f: FrameRecord): { want: string; source: 'state' | 'descent' | 'goal' } {
  if (f.state?.want) return { want: f.state.want, source: 'state' };
  if (f.descent?.for) return { want: f.descent.for, source: 'descent' };
  return { want: goalLine(snap), source: 'goal' };
}

export function rowOf(snap: Snapshot, f: FrameRecord): Bet[] {
  const kids = snap.children.get(f.id) ?? [];
  return betsOf(f.state).map((b) => ({
    name: b.name,
    why: b.why,
    standing: b.standing,
    descents: kids.filter((k) => descentBet(snap.frames.get(k)?.descent) === b.name),
  }));
}

// ---- state versions and diffs

export function diffStates(prev: FrameState | undefined, cur: FrameState): Diff {
  const pb = new Map(betsOf(prev).map((b) => [b.name, b]));
  const cb = new Map(betsOf(cur).map((b) => [b.name, b]));
  const pp = pictureOf(prev);
  const pa = new Set((prev?.assumptions ?? []).map((a) => a.what));
  const ca = new Set((cur.assumptions ?? []).map((a) => a.what));
  return {
    wantChanged: !!prev && prev.want !== cur.want,
    barChanged: !!prev && (prev.bar ?? '') !== (cur.bar ?? ''),
    added: [...cb.keys()].filter((k) => !pb.has(k)),
    dropped: [...pb.keys()].filter((k) => !cb.has(k)),
    moved: [...cb.values()].filter((b) => pb.has(b.name) && pb.get(b.name)!.standing !== b.standing).map((b) => ({ name: b.name, from: pb.get(b.name)!.standing, to: b.standing })),
    pictureNew: pictureOf(cur).filter((p) => !pp.includes(p)),
    assumptionsAdded: [...ca].filter((x) => !pa.has(x)),
    assumptionsDropped: [...pa].filter((x) => !ca.has(x)),
  };
}

export function versionsOf(snap: Snapshot, id: string): Version[] {
  const raw: RawVersion[] = snap.versions.get(id) ?? [];
  return raw.map((v, i) => ({
    version: v.version,
    at: v.at,
    restatedAfter: v.restatedAfter,
    source: v.source,
    diff: diffStates(raw[i - 1]?.state, v.state),
    state: v.state,
  }));
}

// ---- alerts

export function alertsOf(c: Ctx): Alert[] {
  const { snap } = c;
  const out: Alert[] = [];
  const open = new Map<string, Alert>();
  for (const e of snap.events) {
    if (e.type !== 'watchdog' && e.type !== 'watchdog_clear') continue;
    const key = `${e.rule}:${e.frame ?? e.scope}`;
    if (e.type === 'watchdog') {
      const a: Alert = { rule: String(e.rule), scope: String(e.scope ?? 'run'), ...(e.frame ? { frame: e.frame } : {}), value: Number(e.value), threshold: Number(e.threshold), since: e.ts, active: true };
      open.set(key, a);
      out.push(a);
    } else {
      const a = open.get(key);
      if (a) {
        a.active = false;
        a.clearedAt = e.ts;
        open.delete(key);
      }
    }
  }
  for (const w of (snap.watch?.alerts ?? []) as Record<string, unknown>[]) {
    const key = `${w.rule}:${w.frame ?? w.scope}`;
    if (!open.has(key) && c.live && !out.some((a) => a.active && `${a.rule}:${a.frame ?? a.scope}` === key)) {
      out.push({ rule: String(w.rule), scope: String(w.scope ?? 'run'), ...(w.frame ? { frame: String(w.frame) } : {}), value: Number(w.value), threshold: Number(w.threshold), since: String(w.since ?? snap.asOf), active: true });
    }
  }
  // a run that has ended has no active alerts
  if (!c.live) for (const a of out) if (a.active && snap.run.status !== 'running') a.active = false;
  return out;
}

// ---- run

export function runOf(c: Ctx): Run {
  const { snap } = c;
  const r = snap.run;
  const end = snap.events.findLast((e) => e.type === 'run_end')?.ts ?? (r.status !== 'running' && r.status !== 'escalated' ? (r.updatedAt as string | undefined) : undefined);
  const started = String(r.createdAt ?? snap.events[0]?.ts ?? snap.asOf);
  const spent = typeof snap.watch?.usd === 'number' ? (snap.watch.usd as number) : (snap.metrics?.total.usd ?? 0);
  const missing = [...snap.missing];
  if (!snap.hasLineLog && snap.frames.size > 0) missing.push('line.md not found');
  const status = String(r.status);
  return {
    key: snap.ref.key, name: snap.ref.name, id: snap.ref.id, path: snap.ref.path,
    status, phase: String(r.phase ?? ''), live: c.live,
    workdir: String(r.workdir ?? ''), provider: String(r.provider ?? ''),
    goal: snap.goal, goalLine: goalLine(snap), startedAt: started, ...(end ? { endedAt: end } : {}),
    elapsedSeconds: secs(started, end ?? refTime(c)),
    ...(r.rootFrame ? { rootFrame: r.rootFrame as string } : {}),
    stack: Array.isArray(r.stack) ? (r.stack as string[]) : [],
    frames: snap.frames.size,
    depth: Math.max(0, ...[...snap.frames.values()].map((f) => f.depth ?? 0)),
    maxDepth: Number(r.config?.limits?.maxDepth ?? 0),
    contextCap: Number(r.config?.budget?.cap ?? 0),
    budgetUsd: typeof r.config?.watchdog?.budgetUsd === 'number' ? (r.config.watchdog.budgetUsd as number) : null,
    spentUsd: round(spent), priceBasis: PRICE_BASIS, alerts: alertsOf(c),
    ...(r.outcome ? { outcome: r.outcome as { status: string; summary: string } } : {}),
    ...(snap.harnessVersion ? { harnessVersion: snap.harnessVersion } : {}),
    recording: snap.recording, missing,
    ...(status === 'running' && !c.live ? { note: 'status running, but no live process' } : {}),
  };
}

// ---- activity

export function activityOf(c: Ctx, id: string, last = 10): Activity | undefined {
  const { snap } = c;
  const f = snap.frames.get(id);
  if (!f) return undefined;
  const evs = eventsOfFrame(snap, id);
  type Call = { ev: Ev; res?: Ev };
  const calls: Call[] = [];
  for (const e of evs) {
    if (e.type === 'tool_call') calls.push({ ev: e });
    else if (e.type === 'tool_result') {
      const hit =
        (typeof e.id === 'string' ? calls.find((x) => !x.res && x.ev.id === e.id) : undefined) ??
        calls.find((x) => !x.res && x.ev.name === e.name && typeof x.ev.id !== 'string');
      if (hit) hit.res = e;
    }
  }
  const rows: ToolRow[] = calls.slice(-last).map(({ ev, res }) => ({
    at: ev.ts, name: String(ev.name),
    ...(ev.builtin ? { builtin: String(ev.builtin) } : {}),
    ...(typeof ev.summary === 'string' ? { summary: ev.summary } : {}),
    ...(typeof ev.path === 'string' ? { path: ev.path } : {}),
    inputChars: Number(ev.inputChars ?? 0),
    ...(res ? { resultChars: Number(res.chars ?? 0), isError: res.isError === true, seconds: secs(ev.ts, res.ts) } : {}),
  }));
  const ref = refTime(c);
  const working = f.status === 'running' || (c.live && snap.run.stack?.at(-1) === id);
  const open = calls.findLast((x) => !x.res);
  const lastEv = evs.at(-1);
  const said = evs.findLast((e) => e.type === 'assistant_text');
  const usage = evs.findLast((e) => e.type === 'usage');
  const lc = snap.watch?.liveContext as { frame?: string; tokens?: number; cap?: number } | undefined;
  const cap = Number(snap.frames.size ? (evs.find((e) => e.type === 'frame_start')?.cap ?? snap.run.config?.budget?.cap ?? 0) : 0);
  const tokens = lc?.frame === id && c.live ? Number(lc.tokens ?? 0) : Number(usage?.contextTokens ?? 0);
  const stepAt = snap.events.findLast((e) => e.type === 'push' || e.type === 'pop')?.ts;
  const stall = alertsOf(c).find((a) => a.rule === 'stall' && a.active && (!a.frame || a.frame === id));
  const moves = evs.filter((e) => e.type === 'harness_tool').slice(-5).map((e) => ({ at: e.ts, tool: String(e.tool), ok: e.ok !== false }));
  const files = [...new Set(calls.filter((x) => x.ev.builtin === 'write' || x.ev.builtin === 'edit').map((x) => String(x.ev.summary ?? x.ev.path ?? '')).filter(Boolean))];
  const miss: string[] = [];
  if (!snap.recording.toolSummaries) miss.push('tool inputs not recorded in this run');
  if (!snap.recording.assistantTexts) miss.push('what the frame said is not recorded in this run');
  const throttled = snap.events.some((e) => e.type === 'throttled' && e.frame === id && secs(e.ts, ref) < 120);
  return {
    frame: id, status: f.status,
    cycle: Number(evs.findLast((e) => e.type === 'cycle_start')?.cycle ?? f.cycles ?? 0),
    ...(lastEv ? { lastEventAt: lastEv.ts } : {}),
    idleSeconds: working && lastEv ? secs(lastEv.ts, ref) : 0,
    sinceReturnSeconds: stepAt ? secs(stepAt, ref) : 0,
    ...(open && working ? { inFlight: { name: String(open.ev.name), ...(typeof open.ev.summary === 'string' ? { summary: open.ev.summary } : {}), since: open.ev.ts, seconds: secs(open.ev.ts, ref) } } : {}),
    recentTools: rows,
    ...(said ? { said: { at: said.ts, text: String(said.text ?? '') } } : {}),
    context: { tokens, cap, fraction: cap > 0 ? Math.round((tokens / cap) * 1e4) / 1e4 : 0 },
    harnessMoves: moves, filesTouched: files,
    ...(stall ? { stall: { since: stall.since, seconds: secs(stall.since, ref) } } : {}),
    ...(throttled ? { throttled: true } : {}),
    missing: miss,
  };
}

// ---- trials

export function trialView(snap: Snapshot, f: FrameRecord, trialIdx?: number): TrialView | undefined {
  const trials = f.trials ?? [];
  const t = trialIdx === undefined ? trials.at(-1) : trials[trialIdx];
  if (!t) return undefined;
  const versions = snap.versions.get(f.id) ?? [];
  const after = t.deliveredAt ? versions.find((v) => v.at >= t.deliveredAt!) : undefined;
  const rivals: RivalView[] = t.rivals.map((r, i) => {
    const kidId = t.children?.[i];
    const kid = kidId ? snap.frames.get(kidId) : undefined;
    const fm = kid ? snap.fm.get(kid.id) : undefined;
    const next = after ? betsOf(after.state).find((b) => b.name === r.bet)?.standing : undefined;
    const surprise = kid?.answer?.surprise && isSurprise(kid.answer.surprise) ? kid.answer.surprise : undefined;
    return {
      index: i + 1, ...(kidId ? { frame: kidId } : {}), bet: r.bet, why: r.why, expect: r.expect,
      status: kid?.status ?? 'pending', usdTotal: kid ? usdTotal(snap, kid.id) : 0,
      wallSeconds: fm?.wallSeconds ?? 0,
      ...(kid?.answer ? { ground: kid.answer.ground } : {}),
      ...(surprise ? { surprise } : {}),
      nextStanding: after ? (next ?? 'left') : 'pending',
      chosen: false,
    };
  });
  const hot = rivals.filter((r) => r.nextStanding === 'promising' || r.nextStanding === 'good-enough');
  if (hot.length === 1) hot[0]!.chosen = true;
  return {
    id: t.id, for: t.for, startedAt: t.startedAt, ...(t.deliveredAt ? { deliveredAt: t.deliveredAt } : {}),
    usdTotal: round(rivals.reduce((s, r) => s + r.usdTotal, 0)),
    ...(hot.length === 1 ? { chosen: hot[0]!.bet } : {}), rivals,
  };
}

// ---- path

function rebuildStack(snap: Snapshot, at: string): string[] {
  const stack: string[] = [];
  for (const e of snap.events) {
    if (e.ts > at) break;
    if (e.type === 'frame_start' && e.frame) stack.push(e.frame);
    else if (e.type === 'pop' && e.frame) {
      const i = stack.lastIndexOf(e.frame);
      if (i >= 0) stack.splice(i, 1);
    }
  }
  return stack.filter((id) => snap.frames.has(id));
}

export function pathIds(c: Ctx, at?: string): { ids: string[]; source: 'stack' | 'root' | 'at' } {
  const { snap } = c;
  if (at) return { ids: rebuildStack(snap, at), source: 'at' };
  const stack = Array.isArray(snap.run.stack) ? (snap.run.stack as string[]).filter((id) => snap.frames.has(id)) : [];
  if (stack.length > 0) return { ids: stack, source: 'stack' };
  const root = snap.run.rootFrame as string | undefined;
  return { ids: root && snap.frames.has(root) ? [root] : [], source: 'root' };
}

export function pathLevels(c: Ctx, ids: string[], at?: string): PathLevel[] {
  const { snap } = c;
  const ref = at ?? refTime(c);
  return ids.map((id, i) => {
    const f = snap.frames.get(id)!;
    const w = wantOf(snap, f);
    const kids = (snap.children.get(id) ?? []).map((k) => snap.frames.get(k)!).filter(Boolean);
    const nextId = ids[i + 1];
    const taking = nextId ? descentBet(snap.frames.get(nextId)?.descent) || undefined : undefined;
    const atWork = !at && c.live && snap.run.stack?.at(-1) === id;
    const ver = f.state?.version;
    const trial = trialView(snap, f);
    const act = atWork || (i === ids.length - 1 && c.live) ? activityOf(c, id) : undefined;
    return {
      id, depth: f.depth ?? 0, label: labelOf(snap, f),
      ...(descentBet(f.descent) ? { bet: descentBet(f.descent) } : {}),
      ...(f.descent?.for ? { for: f.descent.for } : {}),
      want: w.want, wantSource: w.source,
      ...(f.state?.bar ? { bar: f.state.bar } : f.descent?.bar ? { bar: f.descent.bar } : {}),
      row: rowOf(snap, f), ...(taking ? { taking } : {}),
      ...(ver !== undefined ? { stateVersion: ver } : {}),
      status: f.status, atWork, openedAt: f.createdAt, ...(f.endedAt ? { endedAt: f.endedAt } : {}),
      openSeconds: secs(f.createdAt, f.endedAt ?? ref),
      usdOwn: usdOwn(snap, id), usdTotal: usdTotal(snap, id),
      descentsSent: kids.filter((k) => k.descent).length,
      descentsAnswered: kids.filter((k) => k.descent && k.answer).length,
      ...(trial ? { trial } : {}),
      ...(act ? { activity: act } : {}),
    };
  });
}

// ---- tree

export function phraseOf(c: Ctx, f: FrameRecord, escalations: EscalationRow[]): string {
  const { snap } = c;
  if (f.status === 'running' && c.live) {
    const a = activityOf(c, f.id, 3);
    const last = a?.recentTools.at(-1);
    const what = a?.inFlight ? `${a.inFlight.name}${a.inFlight.summary ? `: ${cut(a.inFlight.summary, 60)}` : ''}` : last ? `last ${last.name}${last.summary ? `: ${cut(last.summary, 60)}` : ''}` : 'working';
    return `${what}, idle ${a?.idleSeconds ?? 0}s`;
  }
  if (f.status === 'waiting') {
    const kid = (snap.children.get(f.id) ?? []).findLast((k) => !snap.frames.get(k)?.endedAt) ?? (snap.children.get(f.id) ?? []).at(-1);
    return kid ? `waits on ${kid}` : 'waiting';
  }
  if (f.status === 'escalated') {
    const e = escalations.find((x) => x.frame === f.id && x.status === 'open');
    return e ? cut(e.question.split('\n')[0] ?? '', 90) : 'escalated';
  }
  if (f.answer) return `${f.answer.ground}${f.answer.surprise && isSurprise(f.answer.surprise) ? ', surprise' : ''}`;
  return f.outcome ?? f.status;
}

export function treeRow(c: Ctx, id: string, depth: number | undefined, escalations: EscalationRow[], level = 0): TreeRow {
  const { snap } = c;
  const f = snap.frames.get(id)!;
  const parent = f.parent ? snap.frames.get(f.parent) : undefined;
  const standing = parent ? betsOf(parent.state).find((b) => b.name === descentBet(f.descent))?.standing : undefined;
  const kids = depth !== undefined && level >= depth ? [] : (snap.children.get(id) ?? []);
  return {
    id, label: labelOf(snap, f), tier: f.tier, status: f.status,
    ...(standing ? { betStanding: standing } : {}),
    ...(f.descent?.trial ? { trial: f.descent.trial } : {}),
    usdTotal: usdTotal(snap, id), phrase: phraseOf(c, f, escalations),
    children: kids.map((k) => treeRow(c, k, depth, escalations, level + 1)),
  };
}

/** The gist of a frame: a clause of what it was sent for (or wants), long enough to say something. */
export function gistOf(snap: Snapshot, f: FrameRecord): string {
  const src = f.descent?.for || f.state?.want || f.task || (f.parent ? '' : snap.goal) || '';
  const clause = shortText(src, 90);
  return clause.length >= 24 ? clause : firstSentence(src, 90);
}

/** The whole run as a tree of frames (each descent a child), for the inspector's tree view. */
export function graphOf(c: Ctx, onPath: Set<string>, at?: string): GraphNode | undefined {
  const { snap } = c;
  const rootId = (snap.run.rootFrame as string | undefined) ?? snap.order.find((id) => !snap.frames.get(id)?.parent);
  if (!rootId || !snap.frames.has(rootId)) return undefined;
  const ref = at ?? refTime(c);
  const atWorkId = !at && c.live ? snap.run.stack?.at(-1) : undefined;
  const seen = new Set<string>();
  const node = (id: string): GraphNode => {
    seen.add(id);
    const f = snap.frames.get(id)!;
    const parent = f.parent ? snap.frames.get(f.parent) : undefined;
    const standing = parent ? betsOf(parent.state).find((b) => b.name === descentBet(f.descent))?.standing : undefined;
    const sur = f.answer?.surprise && isSurprise(f.answer.surprise) ? shortText(f.answer.surprise, 120) : undefined;
    return {
      id, label: f.parent ? labelOf(snap, f) : 'root', gist: gistOf(snap, f), status: f.status, depth: f.depth ?? 0,
      createdAt: f.createdAt, ...(f.endedAt ? { endedAt: f.endedAt } : {}), openSeconds: secs(f.createdAt, f.endedAt ?? ref),
      usdTotal: usdTotal(snap, id), atWork: atWorkId === id, onPath: onPath.has(id),
      ...(standing ? { betStanding: standing } : {}),
      ...(f.descent?.trial ? { trial: f.descent.trial } : {}),
      ...(f.answer ? { ground: f.answer.ground } : {}),
      ...(sur ? { surprise: sur } : {}),
      children: (snap.children.get(id) ?? []).filter((k) => snap.frames.has(k) && !seen.has(k)).map(node),
    };
  };
  return node(rootId);
}

// ---- timeline

export function buildTimeline(c: Ctx): TimelineEntry[] {
  const { snap } = c;
  const out: TimelineEntry[] = [];
  const push = (e: Ev, kind: TimelineEntry['kind'], text: string, ref?: TimelineEntry['ref']) =>
    out.push({ seq: e.seq, ts: e.ts, ...(e.frame ? { frame: e.frame } : {}), kind, text, ...(ref ? { ref } : {}) });
  const answered = new Set(snap.events.filter((e) => e.type === 'answer').map((e) => e.frame));
  for (const e of snap.events) {
    const f = e.frame ? snap.frames.get(e.frame) : undefined;
    switch (e.type) {
      case 'run_start': push(e, 'run_start', `run started: ${goalLine(snap)}`); break;
      case 'state':
        push(e, 'state', `${e.frame} stated v${e.version}${e.restated ? ', after a return' : ''}${e.rowChanged ? ', row changed' : ''}`, { frame: e.frame!, version: Number(e.version) });
        break;
      case 'trial': push(e, 'trial', `${e.frame} holds trial ${e.trial}: ${(e.bets as string[] | undefined)?.join(', ') ?? ''}`, { frame: e.frame!, trial: String(e.trial) }); break;
      case 'descent': push(e, 'descent', `${e.frame} sends ${e.child}: ${e.bet ?? ''}`, { frame: e.frame!, child: String(e.child) }); break;
      case 'answer': {
        const s = f?.answer?.surprise && isSurprise(f.answer.surprise) ? `, surprise: ${shortText(f.answer.surprise)}` : '';
        push(e, 'answer', `${e.frame} answers: ${e.ground ?? e.outcome}${s}`, { frame: e.frame! });
        break;
      }
      case 'pop': if (!answered.has(e.frame)) push(e, 'return', `${e.frame} returned ${e.outcome}`, { frame: e.frame! }); break;
      case 'trial_end': push(e, 'trial_end', `trial ${e.trial} delivered (${e.answered ?? '?'} answered)`, { frame: e.frame!, trial: String(e.trial) }); break;
      case 'watchdog': push(e, 'watchdog', `${e.rule} on ${e.frame ?? e.scope}: ${e.value} over ${e.threshold}`, e.frame ? { frame: e.frame } : undefined); break;
      case 'watchdog_clear': push(e, 'watchdog_clear', `${e.rule} on ${e.frame ?? e.scope} cleared`, e.frame ? { frame: e.frame } : undefined); break;
      case 'commit': push(e, 'commit', `${e.frame} committed ${String(e.sha).slice(0, 7)}`, { frame: e.frame!, sha: String(e.sha) }); break;
      case 'escalation': push(e, 'escalation', `${e.frame} escalated ${e.id}`, { frame: e.frame!, escalation: String(e.id) }); break;
      case 'run_end': push(e, 'run_end', `run ${e.status}`); break;
      case 'tool_call': push(e, 'tool', `${e.frame} ${e.name}: ${typeof e.summary === 'string' ? e.summary : `${e.inputChars} chars (input not recorded)`}`, { frame: e.frame! }); break;
      case 'assistant_text': push(e, 'said', `${e.frame}: ${e.text}`, { frame: e.frame! }); break;
      default: break;
    }
  }
  return out;
}

// ---- time strip

export function timeStrip(c: Ctx, onPath: Set<string>): TimeStrip {
  const { snap } = c;
  const start = String(snap.run.createdAt ?? snap.events[0]?.ts ?? snap.asOf);
  const end = [snap.asOf, ...(c.live ? [nowIso(c)] : [])].reduce((a, b) => (a > b ? a : b), start);
  const lanes = new Map<number, TimeStrip['lanes'][number]>();
  for (const id of snap.order) {
    const f = snap.frames.get(id)!;
    const d = f.depth ?? 0;
    const lane = lanes.get(d) ?? { depth: d, bars: [] };
    lanes.set(d, lane);
    lane.bars.push({ frame: id, label: labelOf(snap, f), start: f.createdAt, ...(f.endedAt ? { end: f.endedAt } : {}), status: f.status, onPath: onPath.has(id) });
  }
  const marks: TimeStrip['marks'] = [];
  for (const e of snap.events) {
    const frame = e.frame ?? '';
    const f = frame ? snap.frames.get(frame) : undefined;
    if (e.type === 'trial') marks.push({ ts: e.ts, kind: 'trial', frame, text: `trial ${e.trial}` });
    else if (e.type === 'answer' && f?.answer?.surprise && isSurprise(f.answer.surprise)) marks.push({ ts: e.ts, kind: 'surprise', frame, text: shortText(f.answer.surprise) });
    else if (e.type === 'watchdog') marks.push({ ts: e.ts, kind: 'alert', frame, text: `${e.rule} ${e.value}/${e.threshold}` });
    else if (e.type === 'state' && e.restated) marks.push({ ts: e.ts, kind: 'restate', frame, text: `${frame} restated v${e.version}` });
    else if (e.type === 'escalation') marks.push({ ts: e.ts, kind: 'escalation', frame, text: `escalation ${e.id}` });
    else if (e.type === 'commit') marks.push({ ts: e.ts, kind: 'commit', frame, text: String(e.sha).slice(0, 7) });
  }
  // cumulative cost from usage events at the configured prices
  const table = snap.run.config?.prices ?? {};
  const cfg = snap.run.config;
  const models = (cfg?.provider === 'openai' ? cfg?.tiers?.openai : cfg?.tiers?.claude) ?? {};
  const pts: { ts: string; usd: number }[] = [];
  let sum = 0;
  for (const e of snap.events) {
    if (e.type !== 'usage' || !e.frame) continue;
    const f = snap.frames.get(e.frame);
    const price = f ? priceFor(table, String(models[f.tier] ?? '')) : undefined;
    sum += usdOf({ input: Number(e.input ?? 0), cacheRead: Number(e.cacheRead ?? 0), cacheWrite: Number(e.cacheWrite ?? 0), output: Number(e.output ?? 0) }, price);
    pts.push({ ts: e.ts, usd: round(sum) });
  }
  const step = Math.max(1, Math.ceil(pts.length / 200));
  const cost = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  return { start, end, lanes: [...lanes.values()].sort((a, b) => a.depth - b.depth), marks, cost };
}

// ---- returns and needs-a-person

export const EARLY = new Set(['want-no-longer-holds', 'nothing-worth-its-cost']);

export function returnsOf(snap: Snapshot): Return[] {
  const out: Return[] = [];
  for (const id of snap.order) {
    const f = snap.frames.get(id)!;
    if (!f.parent || !f.descent || !f.endedAt || (!f.answer && !f.outcome)) continue;
    const ground = f.answer?.ground ?? String(f.outcome);
    const surprise = f.answer?.surprise && isSurprise(f.answer.surprise) ? f.answer.surprise : undefined;
    out.push({
      frame: id, parent: f.parent, bet: descentBet(f.descent), at: f.endedAt, usdTotal: usdTotal(snap, id),
      wallSeconds: snap.fm.get(id)?.wallSeconds ?? secs(f.createdAt, f.endedAt), ground, early: EARLY.has(ground),
      ...(surprise ? { surprise, surpriseShort: shortText(surprise) } : {}),
      ...(f.descent.trial ? { trial: f.descent.trial } : {}),
    });
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.frame < b.frame ? -1 : 1));
}

const PERSON = /\b(user|person|human|playtest|owner|reviewer|you)\b/i;

export function needsPerson(snap: Snapshot, frameIds: string[], escalations: EscalationRow[]): NeedsPerson[] {
  const out: NeedsPerson[] = [];
  for (const id of frameIds) {
    const f = snap.frames.get(id);
    for (const a of f?.state?.assumptions ?? []) {
      if (PERSON.test(a.check)) out.push({ kind: 'assumption', frame: id, text: a.what, check: a.check, guessed: true });
    }
  }
  for (const e of escalations) {
    if (e.status === 'open') out.push({ kind: 'escalation', frame: e.frame, text: e.question, escalation: e.id, status: e.status });
  }
  return out;
}

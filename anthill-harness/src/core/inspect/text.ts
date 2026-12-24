/** Plain-text forms of `run_summary`, `frame_tree` and `frame_detail`. */
import { betsOf, descentBet } from '../store/frame-store.ts';
import { isSurprise } from '../tools/question-tools.ts';
import { alertsOf, buildTimeline, cut, labelOf, needsPerson, pathIds, pathLevels, returnsOf, runOf, shortText, usdTotal, type Ctx } from './model.ts';
import type { EscalationRow, FrameDetail, PathLevel, TreeRow } from './types.ts';

export const NOT_RECORDED = '(not recorded in this run)';

export function fmtDur(s: number): string {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}h${String(m % 60).padStart(2, '0')}m`;
}
export const usd = (n: number): string => `$${n.toFixed(2)}`;
const indent = (n: number): string => '  '.repeat(n);

function rowText(l: PathLevel): string {
  if (l.row.length === 0) return '';
  return l.row.map((b) => `${b.name} (${b.standing})${l.taking === b.name ? ' <-' : ''}`).join('  ');
}

export function runSummaryText(c: Ctx, esc: EscalationRow[]): string {
  const { snap } = c;
  const run = runOf(c);
  const { ids, source } = pathIds(c);
  const path = pathLevels(c, ids);
  const out: string[] = [];
  const state = run.status === 'running' ? (c.live ? 'running (live)' : 'running (no live process)') : run.status;
  out.push(
    `${run.name}  run ${run.id}  ${state}  ${fmtDur(run.elapsedSeconds)}  ${usd(run.spentUsd)}${run.budgetUsd !== null ? ` of $${run.budgetUsd}` : ''}  ${run.frames} frames, depth ${run.depth} of ${run.maxDepth}`,
  );
  out.push(`Goal: ${cut((run.goal || '').split('\n').find((l) => l.trim()) ?? '', 160) || run.goalLine || '(none)'}`);
  out.push('');
  out.push(source === 'stack' ? 'Active path' : 'Path (no frame at work; the root is shown)');
  path.forEach((l, i) => {
    const pad = '          ';
    out.push(`  ${l.id}  ${i === 0 ? 'want: ' : `${l.bet ?? l.label}: `}${shortText(l.want, 120)}${l.stateVersion ? `   state v${l.stateVersion}` : ''}`);
    if (l.bar) out.push(`${pad}bar: ${cut(l.bar, 140)}`);
    const row = rowText(l);
    if (row) out.push(`${pad}row: ${row}`);
    if (l.atWork && l.activity) {
      const a = l.activity;
      const last = a.recentTools.at(-1);
      const doing = a.inFlight
        ? `${a.inFlight.name} ${a.inFlight.summary ? cut(a.inFlight.summary, 80) : NOT_RECORDED}, ${a.inFlight.seconds}s`
        : last
          ? `last ${last.name} ${last.summary ? cut(last.summary, 80) : NOT_RECORDED}`
          : 'no tool call yet';
      out.push(`${pad}at work: ${doing}; idle ${a.idleSeconds}s; context ${a.context.tokens} of ${a.context.cap}`);
      out.push(`${pad}said: ${a.said ? cut(a.said.text, 120) : NOT_RECORDED}`);
    }
  });
  out.push('');
  out.push('Done so far');
  const returns = returnsOf(snap);
  const root = snap.run.rootFrame ? snap.frames.get(snap.run.rootFrame as string) : undefined;
  const rootLevel = path.find((l) => l.id === root?.id) ?? (root ? pathLevels(c, [root.id])[0] : undefined);
  for (const t of root?.trials ?? []) {
    const tv = rootLevel?.trial?.id === t.id ? rootLevel.trial : undefined;
    out.push(`  Trial ${t.id}, ${t.rivals.length} rivals${tv ? `, ${usd(tv.usdTotal)}` : ''}: ${t.rivals.map((r) => r.bet).join(', ')}.`);
    if (tv) {
      for (const r of tv.rivals) {
        out.push(`    ${r.index}. ${r.frame ?? '-'} ${r.bet}: ${r.ground ?? r.status}${r.surprise ? `, surprise: ${shortText(r.surprise)}` : ''}; next state: ${r.nextStanding ?? 'pending'}${r.chosen ? ' (chosen)' : ''}`);
      }
    }
  }
  if (returns.length === 0) out.push('  (nothing has come back yet)');
  for (const r of returns) {
    const depth = snap.frames.get(r.frame)?.depth ?? 1;
    out.push(`${indent(depth)}${r.frame} ${r.bet}  ${usd(r.usdTotal)}  ${fmtDur(r.wallSeconds)}  ${r.ground}${r.surprise ? `, surprise: ${r.surpriseShort}` : ''}`);
  }
  const shas = snap.events.filter((e) => e.type === 'commit').map((e) => String(e.sha).slice(0, 7));
  if (shas.length) out.push(`  Commits in ${run.workdir}: ${shas.join(', ')}`);
  out.push('');
  const need = needsPerson(snap, [...new Set([...ids, ...(root ? [root.id] : [])])], esc);
  out.push(
    need.length
      ? `Open assumptions (need a person): ${need.map((n) => `${n.text} (${n.frame}${n.kind === 'escalation' ? ', escalation' : ', guess'})`).join('; ')}`
      : 'Open assumptions (need a person): none',
  );
  const alerts = alertsOf(c);
  const act = alerts.filter((a) => a.active);
  const earlier = alerts.filter((a) => !a.active);
  const alertLines = [act.length ? act.map((a) => `${a.rule} on ${a.frame ?? a.scope} (${a.value} over ${a.threshold})`).join('; ') : 'none now'];
  if (earlier.length) {
    const rules = [...new Set(earlier.map((a) => a.rule))];
    alertLines.push(`Earlier ${rules.map((r) => `"${r}"`).join(', ')} on ${[...new Set(earlier.map((a) => a.frame ?? a.scope))].join(', ')}; cleared`);
  }
  out.push(`Alerts: ${alertLines.join('. ')}`);
  if (root) {
    const kids = snap.children.get(root.id) ?? [];
    const parts: string[] = [];
    const seen = new Set<string>();
    for (const k of kids) {
      const f = snap.frames.get(k)!;
      const tr = f.descent?.trial;
      if (tr) {
        if (seen.has(tr.id)) continue;
        seen.add(tr.id);
        const sum = kids.filter((x) => snap.frames.get(x)?.descent?.trial?.id === tr.id).reduce((s, x) => s + usdTotal(snap, x), 0);
        parts.push(`trial ${tr.id.split('/').at(-1)} ${sum.toFixed(2)}`);
      } else parts.push(`${k} ${labelOf(snap, f)} ${usdTotal(snap, k).toFixed(2)}`);
    }
    parts.push(`root own ${(snap.fm.get(root.id)?.own.usd ?? 0).toFixed(2)}`);
    out.push(`Cost by subtree (configured prices): ${parts.join(' | ')}`);
  }
  if (run.missing.length) out.push(`Missing: ${run.missing.join('; ')}`);
  const rec = run.recording;
  if (!rec.toolSummaries) out.push(`Tool inputs: ${NOT_RECORDED}`);
  if (!rec.assistantTexts) out.push(`What frames said: ${NOT_RECORDED}`);
  if (!rec.stateFiles) out.push(`State versions as data: ${NOT_RECORDED}`);
  const recent = buildTimeline(c).filter((e) => e.kind !== 'tool' && e.kind !== 'said').slice(-5);
  if (recent.length) {
    out.push('');
    out.push('Recent');
    for (const r of recent) out.push(`  ${r.ts.slice(11, 19)}  ${r.text}`);
  }
  return out.join('\n') + '\n';
}

export function frameTreeText(root: TreeRow): string {
  const out: string[] = [];
  const mark = (s: string) => (s === 'done' ? 'x' : s === 'running' ? '>' : s === 'waiting' ? '|' : s === 'escalated' ? '!' : '-');
  const walk = (r: TreeRow, d: number) => {
    out.push(`${indent(d)}${mark(r.status)} ${r.id} ${r.label} [${r.tier}]${r.betStanding ? ` (${r.betStanding})` : ''}${r.trial ? ` rival ${r.trial.index}/${r.trial.of}` : ''}  ${usd(r.usdTotal)}  ${r.phrase}`);
    for (const k of r.children) walk(k, d + 1);
  };
  walk(root, 0);
  return out.join('\n') + '\n';
}

export function frameDetailText(d: FrameDetail): string {
  const out: string[] = [];
  const f = d.frame;
  out.push(`${f.id}  ${d.label}  [${f.tier}] ${f.status}  ${usd(d.cost.total?.usd ?? 0)} (own ${usd(d.cost.own?.usd ?? 0)})`);
  if (d.descent) {
    out.push(`Sent for: ${d.descent.bet}${d.descent.why ? `: ${d.descent.why}` : ''}`);
    out.push(`  for: ${d.descent.for}`);
    out.push(`  expects: ${d.descent.expect}`);
  }
  if (d.state) {
    out.push(`Want (v${d.state.version}): ${d.state.want}`);
    if (d.state.bar) out.push(`Bar: ${d.state.bar}`);
    for (const b of betsOf(d.state)) out.push(`  bet ${b.name} (${b.standing}): ${b.why}`);
  }
  for (const v of d.versions ?? []) {
    const df = v.diff;
    const bits = df
      ? [df.wantChanged && 'want changed', df.barChanged && 'bar changed', ...df.added.map((x) => `+${x}`), ...df.dropped.map((x) => `-${x}`), ...df.moved.map((m) => `${m.name} ${m.from}->${m.to}`)].filter(Boolean)
      : [];
    out.push(`  v${v.version} ${v.at}${v.restatedAfter.length ? ` after ${v.restatedAfter.join(', ')}` : ''}: ${bits.join('; ') || 'no change'} [${v.source}]`);
  }
  for (const k of d.children) {
    const exp = k.descent?.expect ? cut(k.descent.expect, 100) : '';
    const sur = k.answer?.surprise && isSurprise(k.answer.surprise) ? `, surprise: ${shortText(k.answer.surprise)}` : '';
    out.push(`Child ${k.frame} ${descentBet(k.descent) || k.label}: expected ${exp || '-'}; came back ${k.answer ? `${k.answer.ground}${sur}` : k.status}`);
  }
  if (d.answer) {
    out.push(`Answer (${d.answer.ground}):`);
    for (const h of d.answer.happened) out.push(`  - ${h}`);
    if (d.answer.surprise) out.push(`  surprise: ${d.answer.surprise}`);
  }
  if (d.activity) {
    out.push(`Activity: idle ${d.activity.idleSeconds}s, ${d.activity.recentTools.length} recent tool calls${d.activity.said ? `; said: ${cut(d.activity.said.text, 120)}` : ''}`);
  }
  for (const s of d.files.scratch) out.push(`File: ${s.path}${s.dir ? '/' : ''} (${s.size})`);
  for (const p of d.files.pointers) out.push(`Pointer: ${p.text}${p.exists === false ? ' (missing)' : ''}`);
  if (d.files.commit) out.push(`Commit: ${d.files.commit.sha.slice(0, 7)}${d.files.commit.files ? ` (${d.files.commit.files.length} files)` : ''}`);
  for (const m of d.missing) out.push(`Missing: ${m}`);
  return out.join('\n') + '\n';
}

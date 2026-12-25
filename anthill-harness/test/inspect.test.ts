import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fixedClock } from '../src/core/clock.ts';
import { EXIT, main } from '../src/cli.ts';
import { createInspector } from '../src/core/inspect/queries.ts';
import { InspectError } from '../src/core/inspect/types.ts';
import { GOAL, LIVE_CALL_AT, LIVE_NOW, PNG_BYTES, SURPRISE_ONE, TRIAL_FRAMES, WANT, buildFixture, readEvents, snapshotTree } from './inspect-fixture.ts';

const fx = await buildFixture();
after(() => fx.cleanup());

const ins = createInspector({ root: fx.root, clock: fixedClock(LIVE_NOW, 0) });
const insPath = createInspector({ root: fx.root, clock: fixedClock(LIVE_NOW, 0), allowPath: true });
const code = (c: string) => (e: unknown) => e instanceof InspectError && e.code === c;

const runDirs = [fx.trial, fx.plain, fx.live, fx.dead, fx.legacy, fx.old];
const before = new Map(runDirs.map((d) => [d, snapshotTree(d)]));

async function cli(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const c = await main(argv, { cwd: fx.root, clock: fixedClock(LIVE_NOW, 0), stdout: (t) => void out.push(t), stderr: (t) => void err.push(t), signals: false });
  return { code: c, out: out.join(''), err: err.join('') };
}

// ---------------------------------------------------------------- the root and run refs

test('list_runs scans <root>/<name>/logs/<id> and gives key, name, id, status, live, goal, spend', async () => {
  const r = await ins.listRuns();
  assert.equal(typeof r.asOf, 'string');
  assert.equal(typeof r.live, 'boolean');
  const byKey = new Map(r.runs.map((x) => [x.key, x]));
  const trial = byKey.get(`trialrun/${basename(fx.trial)}`)!;
  assert.ok(trial, [...byKey.keys()].join(', '));
  assert.equal(trial.name, 'trialrun');
  assert.equal(trial.id, basename(fx.trial));
  assert.equal(trial.path, fx.trial);
  assert.equal(trial.status, 'done');
  assert.equal(trial.live, false);
  assert.ok(trial.goal.startsWith(GOAL));
  assert.equal(typeof trial.spentUsd, 'number');
  assert.ok(trial.endedAt);
  for (const n of ['plainrun', 'liverun', 'deadrun', 'legacyrun']) assert.ok(r.runs.some((x) => x.name === n), n);
  assert.equal(r.runs.filter((x) => x.name === 'trialrun').length, 2, 'the old run under the same name is listed');
  assert.equal(byKey.get(`liverun/${basename(fx.live)}`)!.live, true);
  assert.equal(byKey.get(`liverun/${basename(fx.live)}`)!.status, 'running');
  const ids = r.runs.map((x) => x.id);
  assert.deepEqual(ids, [...ids].sort().reverse(), 'newest first');
});

test('a flat root (<root>/<run id>/run.json) is scanned too; a run under a directory named logs is named by the directory above', async () => {
  const flat = join(dirname(fx.root), 'flatroot');
  mkdirSync(flat);
  cpSync(fx.plain, join(flat, basename(fx.plain)), { recursive: true });
  const r = await createInspector({ root: flat }).listRuns();
  assert.equal(r.runs.length, 1);
  assert.equal(r.runs[0]!.id, basename(fx.plain));
  assert.equal(r.runs[0]!.key, `${r.runs[0]!.name}/${basename(fx.plain)}`);
  const logs = join(dirname(fx.root), 'logs');
  mkdirSync(logs);
  cpSync(fx.plain, join(logs, basename(fx.plain)), { recursive: true });
  const r2 = await createInspector({ root: logs }).listRuns();
  assert.equal(r2.runs[0]!.name, basename(dirname(logs)));
  assert.equal(r2.runs[0]!.id, basename(fx.plain));
});

test('a run ref is a key, a name (the latest run of that name), or a bare run id', async () => {
  const key = `trialrun/${basename(fx.trial)}`;
  assert.deepEqual(await ins.resolve(key), { key, name: 'trialrun', id: basename(fx.trial), path: fx.trial });
  assert.equal((await ins.resolve('trialrun')).path, fx.trial, 'ids sort by time: the newer one wins');
  assert.equal((await ins.resolve(`trialrun/${basename(fx.old)}`)).path, fx.old);
  assert.equal((await ins.resolve(basename(fx.plain))).path, fx.plain);
});

test('an unknown ref is unknown_run; a directory path is accepted only where allowed', async () => {
  await assert.rejects(ins.resolve('nope'), code('unknown_run'));
  await assert.rejects(ins.runSummary('nope'), code('unknown_run'));
  await assert.rejects(ins.resolve(fx.plain), code('unknown_run'));
  assert.equal((await insPath.resolve(fx.plain)).path, fx.plain);
});

test('without a ref: the newest live run, else the newest run', async () => {
  assert.equal((await ins.resolve()).name, 'liverun');
  const r2 = join(dirname(fx.root), 'r2');
  mkdirSync(r2);
  cpSync(join(fx.root, 'trialrun'), join(r2, 'trialrun'), { recursive: true });
  cpSync(join(fx.root, 'plainrun'), join(r2, 'plainrun'), { recursive: true });
  assert.equal((await createInspector({ root: r2 }).resolve()).path, join(r2, 'trialrun', 'logs', basename(fx.trial)));
});

// ---------------------------------------------------------------- recording (acceptance 2)

test('a run made with the new recording has call ids and summaries, cut assistant texts and a state file per state call', () => {
  const ev = readEvents(fx.trial);
  const shell = ev.find((e) => e.type === 'tool_call' && e.frame === 'F-0006' && e.name === 'shell')!;
  assert.equal(shell.id, 'sh-1');
  assert.equal(shell.summary, 'ls -la src');
  const said = ev.find((e) => e.type === 'assistant_text' && e.frame === 'F-0006')!;
  assert.equal(said.text, 'Looking at the sources first.');
  assert.ok(existsSync(join(fx.trial, 'frames', 'F-0001', 'states', 'v1.json')));
  assert.ok(existsSync(join(fx.trial, 'frames', 'F-0001', 'states', 'v3.json')));
  assert.ok(!existsSync(join(fx.trial, 'frames', 'F-0001', 'states', 'v4.json')));
});

// ---------------------------------------------------------------- run_summary

test('run_summary, trial run: the run, the path with the trial and its three rivals, no tool lines in recent', async () => {
  const s = await ins.runSummary('trialrun');
  assert.equal(s.live, false);
  const r = s.run;
  assert.equal(r.name, 'trialrun');
  assert.equal(r.status, 'done');
  assert.equal(r.live, false);
  assert.ok(r.goal.startsWith(GOAL));
  assert.equal(r.goalLine, WANT);
  assert.equal(r.rootFrame, 'F-0001');
  assert.deepEqual(r.stack, []);
  assert.equal(r.frames, 6);
  assert.equal(r.depth, 2);
  assert.equal(r.maxDepth, 4);
  assert.equal(r.priceBasis, 'configured prices');
  assert.equal(typeof r.spentUsd, 'number');
  assert.deepEqual(r.recording, { toolSummaries: true, assistantTexts: true, stateFiles: true });
  assert.deepEqual(r.missing, []);
  assert.equal(s.path.length, 1);
  const root = s.path[0]!;
  assert.equal(root.id, 'F-0001');
  assert.equal(root.depth, 0);
  assert.equal(root.want, WANT);
  assert.equal(root.wantSource, 'state');
  assert.equal(root.bar, 'BAR-ROOT');
  assert.equal(root.stateVersion, 3);
  assert.equal(root.atWork, false);
  assert.deepEqual(root.row.map((b) => [b.name, b.standing]), [['BET-ALPHA', 'good-enough'], ['BET-BRAVO', 'dead'], ['BET-CHARLIE', 'dead']]);
  assert.ok(root.row[0]!.descents.includes('F-0005'));
  assert.equal(root.descentsSent, root.descentsAnswered);
  const t = root.trial!;
  assert.equal(t.id, 'F-0001/T1');
  assert.equal(t.for, 'FOR-TRIAL');
  assert.ok(t.deliveredAt);
  assert.deepEqual(t.rivals.map((x) => [x.index, x.frame, x.bet]), [[1, 'F-0002', 'BET-ALPHA'], [2, 'F-0003', 'BET-BRAVO'], [3, 'F-0004', 'BET-CHARLIE']]);
  assert.equal(t.rivals[0]!.expect, 'EXPECT-OF-BET-ALPHA');
  assert.equal(t.rivals[0]!.why, 'WHY-ALPHA');
  assert.ok(t.rivals.every((x) => x.ground === 'want-met' && x.status === 'done'));
  assert.ok(t.rivals[0]!.surprise!.startsWith('Several parts of your expectation do not hold'));
  assert.equal(t.rivals[1]!.surprise, undefined);
  assert.deepEqual(t.rivals.map((x) => x.nextStanding), ['good-enough', 'dead', 'dead']);
  assert.deepEqual(t.rivals.map((x) => x.chosen), [true, false, false]);
  assert.equal(t.chosen, 'BET-ALPHA');
  assert.ok(Array.isArray(s.alerts));
  assert.ok(s.recent.length <= 5);
  assert.ok(s.recent.every((e) => e.kind !== 'tool' && e.kind !== 'said'));
});

test('run_summary, plain run: no trial, a goal-line from the state', async () => {
  const s = await ins.runSummary('plainrun');
  assert.equal(s.run.status, 'done');
  assert.equal(s.path.length, 1);
  assert.equal(s.path[0]!.trial, undefined);
  assert.equal(s.path[0]!.want, WANT);
  assert.deepEqual(s.path[0]!.row.map((b) => b.name), ['BET-ONLY']);
});

test('run_summary, live run: the stack is the path, the frame at work is marked, the run is live', async () => {
  const s = await ins.runSummary('liverun');
  assert.equal(s.live, true);
  assert.equal(s.run.live, true);
  assert.equal(s.run.status, 'running');
  assert.equal(s.run.spentUsd, 1.5);
  assert.deepEqual(s.run.stack, ['F-0001', 'F-0005', 'F-0006']);
  assert.deepEqual(s.path.map((l) => l.id), ['F-0001', 'F-0005', 'F-0006']);
  assert.deepEqual(s.path.map((l) => l.atWork), [false, false, true]);
  assert.equal(s.run.note, undefined);
});

test('a run marked running without a live lock is not live and says so', async () => {
  const s = await ins.runSummary('deadrun');
  assert.equal(s.live, false);
  assert.equal(s.run.live, false);
  assert.match(String(s.run.note), /no live process/);
});

// ---------------------------------------------------------------- the text and the inspect command

test('inspect prints the goal, status, cost, the trial with its rivals and each answered descent with its ground', async () => {
  const r = await cli(['inspect', 'trialrun', '--runs', fx.root]);
  assert.equal(r.code, EXIT.done, r.err);
  const t = r.out;
  assert.match(t, new RegExp(GOAL));
  assert.match(t, /done/);
  assert.match(t, /\$\d/);
  assert.match(t, /F-0001\/T1/);
  for (const b of ['BET-ALPHA', 'BET-BRAVO', 'BET-CHARLIE']) assert.match(t, new RegExp(b), b);
  for (const f of TRIAL_FRAMES.slice(1)) {
    const line = t.split('\n').find((l) => l.includes(f) && l.includes('want-met'));
    assert.ok(line, `no line with ${f} and its ground`);
  }
  assert.ok(t.split('\n').some((l) => l.includes('F-0002') && l.includes('surprise')), 'the surprise of F-0002');
  assert.match(t, /Fun is judged by the user at playtest/);
});

test('inspect on an unknown run exits 2', async () => {
  const r = await cli(['inspect', 'nope', '--runs', fx.root]);
  assert.equal(r.code, EXIT.usage);
  assert.ok(r.err.length > 0);
});

test('inspect on an older run marks the parts that were not recorded', async () => {
  const r = await cli(['inspect', 'legacyrun', '--runs', fx.root]);
  assert.equal(r.code, EXIT.done, r.err);
  assert.match(r.out, /\(not recorded in this run\)/);
  assert.match(r.out, /F-0001\/T1/);
});

// ---------------------------------------------------------------- frame_tree

test('frame_tree: the whole tree, a trial child with its index, depth and under', async () => {
  const t = await ins.frameTree('trialrun');
  assert.equal(t.root.id, 'F-0001');
  assert.deepEqual(t.root.children.map((c) => c.id), ['F-0002', 'F-0003', 'F-0004', 'F-0005']);
  const c2 = t.root.children[0]!;
  assert.deepEqual(c2.trial, { id: 'F-0001/T1', index: 1, of: 3 });
  assert.equal(c2.betStanding, 'good-enough');
  assert.equal(c2.status, 'done');
  assert.ok(c2.phrase.includes('want-met'));
  assert.equal(typeof c2.usdTotal, 'number');
  assert.deepEqual(t.root.children[3]!.children.map((c) => c.id), ['F-0006']);
  const d1 = await ins.frameTree('trialrun', { depth: 1 });
  assert.ok(d1.root.children.every((c) => c.children.length === 0));
  const under = await ins.frameTree('trialrun', { under: 'F-0005' });
  assert.equal(under.root.id, 'F-0005');
  assert.deepEqual(under.root.children.map((c) => c.id), ['F-0006']);
  await assert.rejects(ins.frameTree('trialrun', { under: 'F-0099' }), code('unknown_frame'));
});

test('frame_tree for a plain run has the root alone', async () => {
  const t = await ins.frameTree('plainrun');
  assert.equal(t.root.id, 'F-0001');
  assert.deepEqual(t.root.children, []);
});

// ---------------------------------------------------------------- active_path

test('active_path: root for a finished run, stack for a live run, at a time rebuilt from the events', async () => {
  const fin = await ins.activePath('trialrun');
  assert.equal(fin.pathSource, 'root');
  assert.deepEqual(fin.path.map((l) => l.id), ['F-0001']);
  const live = await ins.activePath('liverun');
  assert.equal(live.pathSource, 'stack');
  assert.deepEqual(live.path.map((l) => l.id), ['F-0001', 'F-0005', 'F-0006']);
  const at = (await ins.timeline('trialrun', { kinds: ['answer'], frame: 'F-0006' })).entries[0]!.ts;
  const mid = await ins.activePath('trialrun', at);
  assert.equal(mid.pathSource, 'at');
  assert.deepEqual(mid.path.map((l) => l.id).slice(0, 2), ['F-0001', 'F-0005']);
});

test('a level whose frame has no state shows the descent as its want; the at-work level carries the activity', async () => {
  const { path } = await ins.activePath('liverun');
  const l = path[2]!;
  assert.equal(l.wantSource, 'descent');
  assert.equal(l.want, 'FOR-NESTED');
  assert.equal(l.bet, 'BET-INNER');
  assert.equal(path[1]!.wantSource, 'state');
  assert.equal(path[1]!.want, 'WANT-BUILD');
  assert.ok(l.activity);
  assert.equal(l.activity!.frame, 'F-0006');
  assert.equal(l.activity!.inFlight?.name, 'shell');
  assert.equal(l.activity!.inFlight?.summary, 'sleep 30');
  assert.equal(l.activity!.inFlight?.since, LIVE_CALL_AT);
  assert.ok(Math.abs(l.activity!.inFlight!.seconds - 30) <= 1);
  assert.equal(path[0]!.activity, undefined);
});

// ---------------------------------------------------------------- frame_detail

test('frame_detail: a rival returned with its descent, answer, activity, cost and files', async () => {
  const d = await ins.frameDetail('trialrun', 'F-0002');
  assert.equal(d.frame.id, 'F-0002');
  assert.equal(d.label, 'BET-ALPHA');
  assert.equal(d.descent?.bet, 'BET-ALPHA');
  assert.equal(d.descent?.expect, 'EXPECT-OF-BET-ALPHA');
  assert.deepEqual(d.descent?.trial, { id: 'F-0001/T1', index: 1, of: 3 });
  assert.equal(d.answer?.ground, 'want-met');
  assert.deepEqual(d.answer?.happened, ['ANSWER-ONE']);
  assert.equal(d.answer?.surprise, SURPRISE_ONE);
  assert.deepEqual(d.children, []);
  assert.equal(d.versions, undefined);
  assert.equal(typeof d.cost.own!.usd, 'number');
  assert.equal(typeof d.cost.total!.usd, 'number');
  assert.ok(Array.isArray(d.files.scratch));
  assert.ok(Array.isArray(d.files.pointers));
  assert.deepEqual(d.missing, []);
});

test('frame_detail with history: every version of the root with its restatement and diff', async () => {
  const d = await ins.frameDetail('trialrun', 'F-0001', true);
  assert.equal(d.versions!.length, 3);
  assert.deepEqual(d.versions!.map((v) => v.version), [1, 2, 3]);
  assert.ok(d.versions!.every((v) => v.source === 'states'));
  assert.deepEqual(d.versions![0]!.restatedAfter, []);
  assert.deepEqual(d.versions![1]!.restatedAfter, ['F-0002', 'F-0003', 'F-0004']);
  assert.deepEqual(d.versions![2]!.restatedAfter, ['F-0005']);
  assert.ok(d.versions![1]!.diff);
  assert.ok(Array.isArray(d.versions![1]!.diff!.added));
  assert.equal(d.versions![1]!.diff!.wantChanged, false);
  assert.deepEqual(d.versions![2]!.state.picture, ['f1', 'f2', 'f3']);
  assert.deepEqual(d.children.map((c) => c.frame), ['F-0002', 'F-0003', 'F-0004', 'F-0005']);
  assert.ok(d.children.every((c) => c.descent && typeof c.usdTotal === 'number' && typeof c.wallSeconds === 'number'));
  await assert.rejects(ins.frameDetail('trialrun', 'F-0099'), code('unknown_frame'));
});

test('frame_detail for a plain run and for a live frame', async () => {
  const p = await ins.frameDetail('plainrun', 'F-0001', true);
  assert.equal(p.versions!.length, 1);
  assert.equal(p.state?.want, WANT);
  const l = await ins.frameDetail('liverun', 'F-0006');
  assert.equal(l.live, true);
  assert.equal(l.activity?.inFlight?.name, 'shell');
});

// ---------------------------------------------------------------- timeline

test('timeline: documented kinds only, no tool lines by default, seq ascending, next is the last seq', async () => {
  const t = await ins.timeline('trialrun', { limit: 1000 });
  assert.ok(t.entries.length > 10);
  const allowed = new Set(['run_start', 'state', 'trial', 'descent', 'answer', 'return', 'trial_end', 'watchdog', 'watchdog_clear', 'commit', 'escalation', 'run_end']);
  assert.ok(t.entries.every((e) => allowed.has(e.kind as string)), t.entries.map((e) => e.kind).join(','));
  const seqs = t.entries.map((e) => e.seq);
  assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
  assert.equal(t.next, seqs.at(-1));
  const kinds = new Set(t.entries.map((e) => e.kind));
  for (const k of ['run_start', 'state', 'trial', 'descent', 'answer', 'trial_end', 'run_end']) assert.ok((kinds as Set<string>).has(k), k);
  assert.ok(t.entries.every((e) => typeof e.text === 'string' && typeof e.ts === 'string'));
  const st = t.entries.find((e) => e.kind === 'state' && e.frame === 'F-0001' && e.ref?.version === 2);
  assert.ok(st, 'the second state of F-0001 carries ref.version');
});

test('timeline: limit gives the last entries; after pages forward; kinds, frame and tools filter', async () => {
  const all = await ins.timeline('trialrun', { limit: 1000 });
  const last = await ins.timeline('trialrun', { limit: 3 });
  assert.deepEqual(last.entries.map((e) => e.seq), all.entries.slice(-3).map((e) => e.seq));
  const p1 = await ins.timeline('trialrun', { after: all.entries[0]!.seq, limit: 2 });
  assert.deepEqual(p1.entries.map((e) => e.seq), [all.entries[1]!.seq, all.entries[2]!.seq]);
  assert.equal(p1.next, p1.entries[1]!.seq);
  const p2 = await ins.timeline('trialrun', { after: p1.next, limit: 2 });
  assert.equal(p2.entries[0]!.seq, all.entries[3]!.seq);
  const since = await ins.timeline('trialrun', { since: all.entries[2]!.ts, limit: 1000 });
  assert.ok(since.entries.some((e) => e.seq === all.entries[2]!.seq), 'since is inclusive');
  const trial = await ins.timeline('trialrun', { kinds: ['trial', 'trial_end'], limit: 1000 });
  assert.deepEqual(trial.entries.map((e) => e.kind), ['trial', 'trial_end']);
  const f = await ins.timeline('trialrun', { frame: 'F-0006', limit: 1000 });
  assert.ok(f.entries.length > 0 && f.entries.every((e) => e.frame === 'F-0006'));
  const withTools = await ins.timeline('trialrun', { tools: true, frame: 'F-0006', limit: 1000 });
  assert.ok(withTools.entries.some((e) => e.kind === 'tool' && e.text.includes('ls -la src')));
  assert.ok(withTools.entries.some((e) => e.kind === 'said' && e.text.includes('Looking at the sources')));
});

// ---------------------------------------------------------------- activity

test('activity: recent tools with their summary, what the frame said, context, harness moves', async () => {
  const a = await ins.activity('trialrun', { frame: 'F-0006' });
  assert.equal(a.frame, 'F-0006');
  assert.equal(a.recentTools.length, 2, 'the shell call and the answer');
  const sh = a.recentTools[0]!;
  assert.equal(sh.name, 'shell');
  assert.equal(sh.builtin, 'shell');
  assert.equal(sh.summary, 'ls -la src');
  assert.ok(sh.inputChars > 0);
  assert.ok(sh.resultChars! > 0);
  assert.equal(sh.isError, false);
  assert.equal(a.said?.text, 'Looking at the sources first.');
  assert.equal(typeof a.context.tokens, 'number');
  assert.ok(a.context.cap > 0);
  assert.ok(a.context.fraction >= 0 && a.context.fraction <= 1);
  assert.ok(a.harnessMoves.some((m) => m.tool === 'answer' && m.ok));
  assert.deepEqual(a.missing, []);
  assert.equal((await ins.activity('trialrun', { frame: 'F-0006', last: 1 })).recentTools.length, 1);
  assert.equal((await ins.activity('trialrun')).frame, 'F-0001');
});

test('activity of a live run: the frame at work, the call in flight, a stall', async () => {
  const a = await ins.activity('liverun');
  assert.equal(a.live, true);
  assert.equal(a.frame, 'F-0006');
  assert.equal(a.inFlight?.name, 'shell');
  assert.equal(a.inFlight?.summary, 'sleep 30');
  assert.ok(a.idleSeconds >= 0);
  assert.ok(a.stall, 'the stall alert is active');
});

// ---------------------------------------------------------------- cost, escalations

test('cost: rows depth first with own and total, share of the root, price basis', async () => {
  const c = await ins.cost('trialrun');
  assert.equal(c.priceBasis, 'configured prices');
  assert.ok(c.budgetUsd === null || typeof c.budgetUsd === 'number');
  assert.deepEqual(c.rows.map((r) => r.id), TRIAL_FRAMES);
  assert.deepEqual(c.rows.map((r) => r.depth), [0, 1, 1, 1, 1, 2]);
  assert.equal(c.rows[0]!.share, 1);
  assert.ok(c.rows.every((r) => r.totalUsd >= r.ownUsd && r.requests > 0 && r.wallSeconds >= 0));
  assert.ok(Math.abs(c.spentUsd - c.rows[0]!.totalUsd) < 1e-6);
  const under = await ins.cost('trialrun', 'F-0005');
  assert.deepEqual(under.rows.map((r) => r.id), ['F-0005', 'F-0006']);
});

test('escalations: an empty list for a run without any', async () => {
  const e = await ins.escalations('trialrun');
  assert.deepEqual(e.escalations, []);
  assert.deepEqual((await ins.escalations('trialrun', true)).escalations, []);
});

// ---------------------------------------------------------------- read_file

test('read_file: text, a directory listing, an image, a truncated text', async () => {
  const t = await ins.readFile('trialrun', 'frames/F-0002/frame.json');
  assert.equal(t.kind, 'text');
  assert.equal(t.path, 'frames/F-0002/frame.json');
  assert.match(t.text!, /F-0002/);
  const d = await ins.readFile('trialrun', 'frames');
  assert.equal(d.kind, 'dir');
  assert.ok(d.entries!.some((e) => e.name === 'F-0001' && e.dir === true));
  const img = await ins.readFile('trialrun', 'scratch/pic.png');
  assert.equal(img.kind, 'image');
  assert.equal(img.mimeType, 'image/png');
  assert.equal(img.data, PNG_BYTES.toString('base64'));
  const big = await ins.readFile('trialrun', 'scratch/big.txt');
  assert.equal(big.truncated, true);
  assert.ok(big.text!.length <= 200_000);
});

test('read_file refuses paths outside the run directory and binary files', async () => {
  await assert.rejects(ins.readFile('trialrun', '../plainrun/logs/x'), code('outside_run'));
  await assert.rejects(ins.readFile('trialrun', '../../../../../../etc/hosts'), code('outside_run'));
  await assert.rejects(ins.readFile('trialrun', '/etc/hosts'), code('outside_run'));
  await assert.rejects(ins.readFile('trialrun', 'scratch/link-out.txt'), code('outside_run'));
  await assert.rejects(ins.readFile('trialrun', 'scratch/blob.bin'), code('binary'));
  await assert.rejects(ins.readFile('trialrun', 'no/such/file'), code('not_found'));
});

// ---------------------------------------------------------------- view

test('view, trial run: the strip with lanes, marks and a cumulative cost; returns; people; alerts', async () => {
  const v = await ins.view('trialrun');
  assert.equal(v.pathSource, 'root');
  assert.equal(v.run.name, 'trialrun');
  assert.equal(v.path[0]!.trial!.rivals.length, 3);
  const ts = v.timestrip;
  assert.ok(ts.start <= ts.end);
  assert.deepEqual(ts.lanes.map((l) => l.depth), [0, 1, 2]);
  assert.deepEqual(ts.lanes[0]!.bars.map((b) => [b.frame, b.onPath]), [['F-0001', true]]);
  assert.deepEqual(ts.lanes[1]!.bars.map((b) => b.frame), ['F-0002', 'F-0003', 'F-0004', 'F-0005']);
  assert.ok(ts.lanes.every((l) => l.bars.every((b) => b.start >= ts.start && typeof b.label === 'string' && b.status)));
  const kinds = new Set(ts.marks.map((m) => m.kind));
  assert.ok(kinds.has('trial'));
  assert.ok(kinds.has('surprise'));
  assert.ok(kinds.has('restate'));
  assert.ok(ts.cost.length > 0 && ts.cost.length <= 200);
  const usds = ts.cost.map((c) => c.usd);
  assert.deepEqual(usds, [...usds].sort((a, b) => a - b));
  assert.deepEqual(v.returns.map((r) => r.frame).sort(), ['F-0002', 'F-0003', 'F-0004', 'F-0005', 'F-0006']);
  const r1 = v.returns.find((r) => r.frame === 'F-0002')!;
  assert.equal(r1.parent, 'F-0001');
  assert.equal(r1.bet, 'BET-ALPHA');
  assert.equal(r1.ground, 'want-met');
  assert.equal(r1.surprise, SURPRISE_ONE);
  assert.equal(r1.surpriseShort, 'Several parts of your expectation do not hold');
  assert.deepEqual(r1.trial, { id: 'F-0001/T1', index: 1, of: 3 });
  assert.equal(r1.early, false);
  assert.equal(v.returns.find((r) => r.frame === 'F-0003')!.surprise, undefined);
  const np = v.needsPerson.find((n) => n.kind === 'assumption')!;
  assert.equal(np.frame, 'F-0001');
  assert.equal(np.text, 'Fun is judged by the user at playtest.');
  assert.equal(np.check, 'The user plays it.');
  assert.equal(np.guessed, true);
  assert.ok(Array.isArray(v.alerts));
});

test('view, plain run: no trial marks, no returns, one lane', async () => {
  const v = await ins.view('plainrun');
  assert.equal(v.path[0]!.trial, undefined);
  assert.deepEqual(v.returns, []);
  assert.equal(v.timestrip.lanes.length, 1);
  assert.ok(!v.timestrip.marks.some((m) => m.kind === 'trial'));
});

test('view, live run: the stack path, an active stall alert, a stall mark', async () => {
  const v = await ins.view('liverun');
  assert.equal(v.live, true);
  assert.equal(v.pathSource, 'stack');
  assert.equal(v.path.length, 3);
  assert.equal(v.path[2]!.atWork, true);
  const a = v.alerts.find((x) => x.rule === 'stall')!;
  assert.ok(a);
  assert.equal(a.frame, 'F-0006');
  assert.equal(a.active, true);
  assert.equal(a.clearedAt, undefined);
  assert.ok(v.timestrip.marks.some((m) => m.kind === 'alert'));
});

test('view at a time: the path as it was', async () => {
  const at = (await ins.timeline('trialrun', { kinds: ['answer'], frame: 'F-0006' })).entries[0]!.ts;
  const v = await ins.view('trialrun', at);
  assert.equal(v.pathSource, 'at');
  assert.deepEqual(v.path.map((l) => l.id).slice(0, 2), ['F-0001', 'F-0005']);
});

test('view carries the whole run as a tree: each descent a child, in order, with a gist, the path and the frame at work marked', async () => {
  const v = await ins.view('trialrun');
  const t = v.tree!;
  assert.equal(t.id, 'F-0001');
  assert.equal(t.label, 'root');
  assert.equal(t.onPath, true);
  assert.deepEqual(t.children.map((c) => c.id), ['F-0002', 'F-0003', 'F-0004', 'F-0005']);
  const c2 = t.children[0]!;
  assert.equal(c2.label, 'BET-ALPHA');
  assert.deepEqual(c2.trial, { id: 'F-0001/T1', index: 1, of: 3 });
  assert.equal(c2.ground, 'want-met');
  assert.equal(c2.surprise, 'Several parts of your expectation do not hold');
  assert.ok(c2.gist.length > 0 && c2.gist.length <= 90, c2.gist);
  assert.equal(c2.onPath, false);
  assert.deepEqual(t.children[3]!.children.map((c) => c.id), ['F-0006']);
  const live = (await ins.view('liverun')).tree!;
  const flat = (n: NonNullable<typeof live>): (typeof live)[] => [n, ...n.children.flatMap(flat)];
  assert.deepEqual(flat(live).filter((n) => n.atWork).map((n) => n.id), [(await ins.view('liverun')).path[2]!.id]);
  assert.deepEqual((await ins.view('plainrun')).tree!.children, []);
});

// ---------------------------------------------------------------- older runs

test('an older run: recording says what is missing; the trial and the versions still show', async () => {
  const s = await ins.runSummary('legacyrun');
  assert.deepEqual(s.run.recording, { toolSummaries: false, assistantTexts: false, stateFiles: false });
  assert.ok(s.run.missing.some((m) => /tool inputs not recorded in this run/.test(m)), s.run.missing.join('|'));
  assert.ok(s.run.missing.some((m) => /not recorded in this run/.test(m) && /said|frame/.test(m)));
  assert.equal(s.path[0]!.trial!.rivals.length, 3);
  const d = await ins.frameDetail('legacyrun', 'F-0001', true);
  assert.equal(d.versions!.length, 3);
  assert.deepEqual(d.versions!.map((v) => v.source), ['line.md', 'line.md', 'frame.json']);
  assert.equal(d.versions![0]!.state.want, WANT);
  assert.ok(d.versions![1]!.restatedAfter.length > 0);
  assert.ok(d.missing.length >= 0);
  const a = await ins.activity('legacyrun', { frame: 'F-0006' });
  assert.equal(a.recentTools[0]!.name, 'shell');
  assert.equal(a.recentTools[0]!.summary, undefined);
  assert.ok(a.recentTools[0]!.resultChars! > 0, 'a call and its result are paired by order');
  assert.equal(a.said, undefined);
  assert.ok(a.missing.length > 0);
});

// ---------------------------------------------------------------- read-only

test('the inspector never calls a write API', () => {
  const dir = join(import.meta.dirname, '..', 'src', 'core', 'inspect');
  const bad = /\b(atomicWrite|appendFile|appendFileSync|writeFile|writeFileSync|mkdir|mkdirSync|rmdir|rmSync|unlink|unlinkSync|rename|renameSync|copyFile|createWriteStream|truncate|symlink)\s*\(|\brm\s*\(|\.acquire\s*\(/;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
    const src = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    assert.doesNotMatch(src, bad, f);
  }
});

test('nothing under a run directory changed after every query above', async () => {
  for (const [d, snap] of before) assert.deepEqual(snapshotTree(d), snap, d);
  // and after the whole set once more, including the live run's lock and watch files
  for (const run of ['trialrun', 'plainrun', 'liverun', 'deadrun', 'legacyrun']) {
    await ins.runSummary(run);
    await ins.view(run);
    await ins.timeline(run, { tools: true });
    await ins.activity(run);
    await ins.cost(run);
    await ins.escalations(run);
    await ins.frameTree(run);
    await ins.frameDetail(run, 'F-0001', true);
  }
  for (const [d, snap] of before) assert.deepEqual(snapshotTree(d), snap, d);
  rmSync(join(dirname(fx.root), 'flatroot'), { recursive: true, force: true });
});

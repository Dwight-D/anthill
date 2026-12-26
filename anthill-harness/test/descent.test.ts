import { TEST_WORKDIR } from './test-workdir.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, parseConfig, withDefaults, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { ToolDef, ToolResult } from '../src/core/provider.ts';
import { LEAD_SYSTEM, leadSystem, questionsSystem } from '../src/core/engine/prompts.ts';
import { groundLabel, renderDescentHead, renderLine, renderQuestionsCycle } from '../src/core/engine/render.ts';
import { createEscalationStore } from '../src/core/store/escalation-store.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import { watchLine } from '../src/core/engine/watch-follow.ts';
import { createFrameStore, type Bet, type FrameRecord, type FrameState } from '../src/core/store/frame-store.ts';
import { createLineLog } from '../src/core/store/line-log.ts';
import type { Trial } from '../src/core/store/frame-store.ts';
import { createNoteStore } from '../src/core/store/note-store.ts';
import { createRunStore, type RunRecord } from '../src/core/store/run-store.ts';
import { createTaskStore } from '../src/core/store/task-store.ts';
import type { ToolDeps } from '../src/core/tools/deps.ts';
import { ASSUMPTIONS_MAX, BET_NAME_MAX_TOKENS, BET_WHY_MAX_TOKENS, ROW_MAX_BETS, betCounts, comparedKind, isSurprise, newestPicture, renderAnswer, renderRow, renderState, rowsEqual, validateRow } from '../src/core/tools/question-tools.ts';
import { leadToolset, questionToolset } from '../src/core/tools/toolsets.ts';

const cfg = (lead: Partial<HarnessConfig['lead']> = {}): HarnessConfig => ({
  ...DEFAULT_CONFIG,
  lead: { ...DEFAULT_CONFIG.lead, mode: 'questions', ...lead },
});

const frameBase: Omit<FrameRecord, 'id' | 'createdAt'> = {
  kind: 'root',
  depth: 0,
  tier: 'large',
  role: 'lead',
  status: 'running',
  cycles: 1,
  nudges: 0,
  consecutiveOverflows: 0,
  maxContextTokens: 0,
  requests: 0,
  pending: { kind: 'first' },
};

interface Env {
  dir: string;
  deps: ToolDeps;
  call(name: string, args: Record<string, unknown>, frameId: string): Promise<ToolResult>;
  frame(over?: Partial<FrameRecord>): Promise<FrameRecord>;
}

async function withEnv(fn: (e: Env) => Promise<void>, config: HarnessConfig = cfg(), steps?: ToolDeps['steps']): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-descent-'));
  try {
    const clock = fixedClock('2026-12-21T10:00:00.000Z', 1000);
    const run = createRunStore(dir, clock);
    const input: Omit<RunRecord, 'createdAt' | 'updatedAt'> = {
      schema: 1,
      id: '20261221-100000-goal',
      status: 'running',
      phase: 'main',
      workdir: TEST_WORKDIR,
      provider: 'fake',
      input: { kind: 'text', source: 'do it' },
      stack: [],
      config,
    };
    await run.create(input);
    await run.writeText('goal.md', 'Improve the thing\n');
    const deps: ToolDeps = {
      config,
      run,
      frames: createFrameStore(dir, clock),
      tasks: createTaskStore(dir, clock),
      notes: createNoteStore(dir, clock),
      escalations: createEscalationStore(dir, clock),
      events: createEventLog(dir, clock),
      ...(steps ? { steps } : {}),
    };
    const tools = new Map(questionToolset(deps).map((t) => [t.name, t]));
    await fn({
      dir,
      deps,
      async call(name, args, frameId) {
        const t: ToolDef | undefined = tools.get(name);
        assert.ok(t, `no tool ${name}`);
        return t.handler(args as never, { runDir: dir, frameId, signal: new AbortController().signal });
      },
      frame: (over = {}) => deps.frames.create({ ...frameBase, ...over }, 'HEAD'),
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- config

test('config: questions-mode defaults', () => {
  assert.equal(DEFAULT_CONFIG.lead.mode, 'questions');
  assert.equal(DEFAULT_CONFIG.lead.map, false);
  assert.equal(DEFAULT_CONFIG.lead.openQuestions, true);
  assert.equal(DEFAULT_CONFIG.lead.maxFacts, 7);
  assert.equal(DEFAULT_CONFIG.lead.maxAnswerFacts, 5);
});

test('config: lead.maxAnswerFacts of 0 is rejected', () => {
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, maxAnswerFacts: 0 } }));
  assert.equal(parseConfig(cfg({ maxAnswerFacts: 3 })).lead.maxAnswerFacts, 3);
});

test('config: unknown mode, non-positive maxFacts and non-boolean flags are rejected', () => {
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, mode: 'bogus' } }));
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, maxFacts: 0 } }));
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, map: 'yes' } }));
  assert.equal(parseConfig(cfg({ mode: 'plan', map: true })).lead.mode, 'plan');
});

test('config: a snapshot without lead.mode resumes as plan with map true; one with a mode is kept', () => {
  const { mode: _m, map: _p, openQuestions: _o, maxFacts: _f, maxAnswerFacts: _a, ...legacyLead } = DEFAULT_CONFIG.lead;
  const legacy = withDefaults({ ...DEFAULT_CONFIG, lead: legacyLead });
  assert.equal(legacy.lead.mode, 'plan');
  assert.equal(legacy.lead.map, true);
  const modern = withDefaults(cfg({ mode: 'questions', map: false }));
  assert.equal(modern.lead.mode, 'questions');
  assert.equal(modern.lead.map, false);
});

// ---------------------------------------------------------------- toolsets

const names = (ts: ToolDef[]): string[] => ts.map((t) => t.name);

test('questionToolset: state, descend, answer, fail_step, escalate; no task, plan or map tools', async () => {
  await withEnv(async (e) => {
    const n = names(questionToolset(e.deps));
    for (const want of ['state', 'descend', 'answer', 'fail_step', 'escalate']) assert.ok(n.includes(want), `lacks ${want}`);
    assert.ok(!n.some((x) => x.startsWith('task_') || x === 'plan_write' || x.startsWith('map_')), n.join(','));
    assert.deepEqual(names(questionToolset(e.deps)), n, 'identical on every call');
  });
});

test('questionToolset: lead.map true adds the four map tools', async () => {
  await withEnv(async (e) => {
    const n = names(questionToolset(e.deps));
    for (const m of ['map_note', 'map_relate', 'map_kind', 'map_view']) assert.ok(n.includes(m), `lacks ${m}`);
  }, cfg({ map: true }));
});

test('questionToolset with descend false: no descend; state, answer, fail_step and escalate stay', async () => {
  await withEnv(async (e) => {
    const n = names(questionToolset(e.deps, { descend: false }));
    assert.ok(!n.includes('descend'), n.join(','));
    for (const want of ['state', 'answer', 'fail_step', 'escalate']) assert.ok(n.includes(want), `lacks ${want}`);
    assert.ok(names(questionToolset(e.deps, { descend: true })).includes('descend'));
  });
});

test('leadToolset: map tools only when lead.map', async () => {
  await withEnv(async (e) => {
    assert.ok(!names(leadToolset(e.deps)).some((x) => x.startsWith('map_')));
  }, cfg({ mode: 'plan', map: false }));
  await withEnv(async (e) => {
    const n = names(leadToolset(e.deps));
    for (const m of ['map_note', 'map_relate', 'map_kind', 'map_view']) assert.ok(n.includes(m));
  }, cfg({ mode: 'plan', map: true }));
});

// ---------------------------------------------------------------- helpers (ANT-114)

const bet = (name: string, standing: Bet['standing'] = 'untried', why = `why ${name}`): Bet => ({ name, why, standing });
const ROW: Bet[] = [bet('A'), bet('B', 'promising')];
const READINGS = ['READING-ONE', 'READING-TWO'];
const stateArgs = (over: Record<string, unknown> = {}) => ({ want: 'measure', picture: ['p1'], readings: READINGS, row: ROW, ...over });
const descendArgs = (over: Record<string, unknown> = {}) => ({
  bet: 'A',
  for: 'FOR-TEXT',
  expect: 'EXPECT-TEXT',
  changes: 'CHANGES-TEXT',
  worth: 'WORTH-TEXT',
  compared: 'nothing, because this is a test',
  ...(over.readOnly === true ? {} : { how: 'child' }),
  ...over,
});
const answerArgs = (over: Record<string, unknown> = {}) => ({
  happened: ['done'],
  surprise: 'none',
  left: 'nothing',
  ground: 'want-met',
  ...over,
});
const stateIt = (e: Env, id: string, over: Record<string, unknown> = {}) => e.call('state', stateArgs(over), id);
const keysOf = (e: Env, tool: string): string => JSON.stringify(Object.keys((questionToolset(e.deps).find((x) => x.name === tool)?.schema ?? {}) as object));
/** True when the call came back as an error result or threw (a schema refusal). */
const refused = (p: Promise<ToolResult>): Promise<boolean> => p.then((r) => r.isError === true, () => true);
const deps4 = (e: Env) => ({ runDir: e.dir, run: e.deps.run, frames: e.deps.frames, tasks: e.deps.tasks, notes: e.deps.notes, escalations: e.deps.escalations });
const fstate = (want: string, picture: string[], row: Bet[] = ROW, extra: Partial<FrameState> = {}): FrameState => ({
  want,
  picture,
  row,
  assumptions: [],
  newest: picture,
  version: 1,
  at: 't',
  ...extra,
});
const fdescent = (over: Record<string, unknown> = {}) => ({
  bet: 'A',
  why: 'why A',
  for: 'FOR-TEXT',
  expect: 'EXPECT-TEXT',
  changes: 'CHANGES-TEXT',
  worth: 'WORTH-TEXT',
  from: 'line' as const,
  readOnly: false,
  ...over,
});
const fanswer = (over: Record<string, unknown> = {}) => ({
  happened: ['HAPPENED-X'],
  surprise: 'SURPRISE-X',
  left: 'LEFT-X',
  above: 'ABOVE-X',
  pointers: ['PTR-X'],
  ground: 'want-met' as const,
  ...over,
});

// ---------------------------------------------------------------- state

test('newestPicture: statements not in the previous picture, at most two; else the last; [] when none', () => {
  assert.deepEqual(newestPicture(['a'], ['a', 'b']), ['b']);
  assert.equal(newestPicture([], ['a', 'b', 'c']).length, 2);
  assert.deepEqual(newestPicture(['a', 'b'], ['a', 'b']), ['b']);
  assert.deepEqual(newestPicture([], []), []);
});

test('state: stores want, picture, bar, row, assumptions and newest; version increments; clears restateDue', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ restateDue: 'F-0002' });
    const r = await e.call(
      'state',
      stateArgs({ picture: ['no telemetry'], bar: 'a rough trial', assumptions: [{ what: 'logs exist', check: 'grep the logs' }] }),
      f.id,
    );
    assert.ok(!r.isError, r.content);
    assert.match(r.content, /recorded \(v\d+\)/);
    const got = await e.deps.frames.get(f.id);
    assert.equal(got.state?.want, 'measure');
    assert.deepEqual(got.state?.picture, ['no telemetry']);
    assert.equal(got.state?.bar, 'a rough trial');
    assert.deepEqual(got.state?.row, ROW);
    assert.deepEqual(got.state?.assumptions, [{ what: 'logs exist', check: 'grep the logs' }]);
    assert.deepEqual(got.state?.newest, ['no telemetry']);
    assert.equal(got.restateDue, undefined);
    const v1 = got.state!.version;
    await stateIt(e, f.id, { picture: ['no telemetry', 'logs exist'] });
    const again = await e.deps.frames.get(f.id);
    assert.ok(again.state!.version > v1);
    assert.deepEqual(again.state?.newest, ['logs exist']);
  });
});

test('state: the first state says the row was laid out; the same row again says unchanged; a different one changed', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r1 = await stateIt(e, f.id);
    assert.match(r1.content, /row laid out \(2 bets\)/);
    const r2 = await stateIt(e, f.id);
    assert.ok(!r2.isError, r2.content);
    assert.match(r2.content, /row unchanged/);
    const r3 = await stateIt(e, f.id, { row: [bet('A', 'good-enough'), bet('B', 'promising')] });
    assert.match(r3.content, /row changed/);
  });
});

test('state: a second state replaces the row; a bet removed and another added is accepted', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const next = [bet('A', 'dead'), bet('C')];
    const r = await stateIt(e, f.id, { row: next });
    assert.ok(!r.isError, r.content);
    assert.deepEqual((await e.deps.frames.get(f.id)).state?.row, next);
  });
});

test('state: refusals leave the stored state unchanged', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const before = await e.deps.frames.get(f.id);
    const bad: Record<string, unknown>[] = [
      { want: '' },
      { picture: [] },
      { picture: ['  '] },
      { row: Array.from({ length: ROW_MAX_BETS + 1 }, (_, i) => bet(`N${i}`)) },
      { row: [bet('A'), bet('A')] },
      { row: [bet('')] },
      { row: [{ name: 'A', why: '', standing: 'untried' }] },
      { row: [{ name: 'A', why: 'w', standing: 'bogus' }] },
      { assumptions: [{ what: 'x', check: '' }] },
      { assumptions: [{ what: '', check: 'y' }] },
    ];
    for (const over of bad) assert.ok(await refused(stateIt(e, f.id, over)), JSON.stringify(over).slice(0, 80));
    const after = await e.deps.frames.get(f.id);
    assert.deepEqual(after.state?.row, before.state?.row);
    assert.equal(after.state?.version, before.state?.version);
  });
});

test('state: a picture over lead.maxFacts is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.ok(await refused(stateIt(e, f.id, { picture: ['a', 'b', 'c'] })));
    assert.equal((await e.deps.frames.get(f.id)).state, undefined);
    assert.ok(!(await stateIt(e, f.id, { picture: ['a', 'b'] })).isError);
  }, cfg({ maxFacts: 2 }));
});

test('state: an empty row is accepted and prints nothing about the row', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await stateIt(e, f.id, { row: [] });
    assert.ok(!r.isError, r.content);
    assert.doesNotMatch(r.content, /row laid out/);
    assert.deepEqual((await e.deps.frames.get(f.id)).state?.row, []);
  });
});

test('state: readings are stored and replaced on each call; omitting them keeps none', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await stateIt(e, f.id, { readings: ['  first meaning  ', 'second meaning'] });
    assert.ok(!r.isError, r.content);
    assert.deepEqual((await e.deps.frames.get(f.id)).state?.readings, ['first meaning', 'second meaning']);
    await stateIt(e, f.id, { readings: ['third', 'fourth', 'fifth'] });
    assert.deepEqual((await e.deps.frames.get(f.id)).state?.readings, ['third', 'fourth', 'fifth']);
    const noReadings: Record<string, unknown> = stateArgs();
    delete noReadings.readings;
    assert.ok(!(await e.call('state', noReadings, f.id)).isError);
    assert.ok(!((await e.deps.frames.get(f.id)).state?.readings ?? []).length);
  });
});

test('state: the first state of the root frame with fewer than two readings is refused and says what a reading is', async () => {
  await withEnv(async (e) => {
    for (const readings of [undefined, [], ['only one'], ['one', '  ']]) {
      const f = await e.frame();
      const args: Record<string, unknown> = stateArgs();
      if (readings === undefined) delete args.readings;
      else args.readings = readings;
      const r = await e.call('state', args, f.id).catch((err: unknown) => ({ isError: true, content: String(err) }));
      assert.ok(r.isError, JSON.stringify(readings));
      assert.match(r.content, /reading/i);
      assert.equal((await e.deps.frames.get(f.id)).state, undefined, JSON.stringify(readings));
    }
  });
});

test('state: the first state of the root frame with two readings is accepted', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await stateIt(e, f.id, { readings: ['one meaning', 'another meaning'] });
    assert.ok(!r.isError, r.content);
    assert.ok((await e.deps.frames.get(f.id)).state);
  });
});

test('state: a child frame needs no readings; with some they are stored', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1, parent: 'F-0001', descent: fdescent() });
    const noReadings: Record<string, unknown> = stateArgs();
    delete noReadings.readings;
    const r = await e.call('state', noReadings, f.id);
    assert.ok(!r.isError, r.content);
    const g = await e.frame({ kind: 'step', depth: 1, parent: 'F-0001', descent: fdescent() });
    assert.ok(!(await stateIt(e, g.id, { readings: ['solo reading'] })).isError);
    assert.deepEqual((await e.deps.frames.get(g.id)).state?.readings, ['solo reading']);
  });
});

test('state: the schema offers want, picture, bar, row and assumptions, and no open or now', async () => {
  await withEnv(async (e) => {
    const k = keysOf(e, 'state');
    for (const key of ['want', 'picture', 'readings', 'bar', 'row', 'assumptions']) assert.match(k, new RegExp(`"${key}"`));
    assert.doesNotMatch(k, /"open"|"now"|"facts"/);
  });
});

test('validateRow: constants', () => {
  assert.equal(ROW_MAX_BETS, 7);
  assert.equal(BET_NAME_MAX_TOKENS, 40);
  assert.equal(BET_WHY_MAX_TOKENS, 120);
  assert.equal(ASSUMPTIONS_MAX, 5);
});

test('validateRow: not an array is refused; 0 and 7 bets pass; 8 is refused', () => {
  for (const bad of [null, 'row', 3, { name: 'A' }]) assert.ok('error' in validateRow(bad), JSON.stringify(bad));
  const many = (n: number) => Array.from({ length: n }, (_, i) => bet(`B${i}`));
  assert.ok('row' in validateRow(many(7)));
  assert.ok('row' in validateRow(many(0)));
  assert.ok('error' in validateRow(many(8)));
});

test('validateRow: empty, over-long and repeated names, empty or over-long why, bad standing are refused', () => {
  assert.ok('error' in validateRow([bet('A'), bet('   ')]));
  assert.ok('error' in validateRow([bet('A'), bet('word '.repeat(200))]));
  assert.ok('error' in validateRow([bet('A'), bet(' A ')]));
  assert.ok('error' in validateRow([{ name: 'A', why: '   ', standing: 'untried' }]));
  assert.ok('error' in validateRow([{ name: 'A', why: 'word '.repeat(400), standing: 'untried' }]));
  assert.ok('error' in validateRow([{ name: 'A', why: 'w', standing: 'chosen' }]));
  for (const s of ['untried', 'promising', 'good-enough', 'dead']) assert.ok('row' in validateRow([{ name: 'A', why: 'w', standing: s }]), s);
});

test('validateRow: a valid row is returned normalised (names trimmed)', () => {
  const r = validateRow([{ name: '  P1 ', why: 'w', standing: 'untried' }]);
  assert.ok('row' in r);
  assert.equal(r.row[0]?.name, 'P1');
});

test('renderRow, betCounts, rowsEqual', () => {
  const row = [bet('A', 'good-enough'), bet('B'), bet('C', 'dead'), bet('D', 'promising')];
  const lines = renderRow(row).join('\n');
  for (const s of ['A', 'B', 'C', 'D', 'good-enough', 'dead', 'why A']) assert.match(lines, new RegExp(s));
  assert.deepEqual(betCounts(row), { bets: 4, untried: 1, promising: 1, goodEnough: 1, dead: 1 });
  assert.ok(rowsEqual(ROW, [bet('A'), bet('B', 'promising')]));
  assert.ok(!rowsEqual(ROW, [bet('A'), bet('B')]));
  assert.ok(!rowsEqual(ROW, [bet('A')]));
});

test('renderState: shows want, picture, bar, bets and assumptions with their checks', () => {
  const out = renderState({ want: 'WANT-R', picture: ['PIC-R'], bar: 'BAR-R', row: ROW, assumptions: [{ what: 'WHAT-R', check: 'CHECK-R' }] });
  for (const s of ['WANT-R', 'PIC-R', 'BAR-R', 'WHAT-R', 'CHECK-R', 'why A']) assert.match(out, new RegExp(s));
});

test('renderState: shows the readings when given', () => {
  const out = renderState({ want: 'W', picture: ['P'], readings: ['READ-ALPHA', 'READ-BETA'], row: ROW, assumptions: [] });
  for (const s of ['READ-ALPHA', 'READ-BETA']) assert.match(out, new RegExp(s));
});

test('isSurprise: none, nothing, no, no surprise and n/a (any case, trailing period) are not surprises', () => {
  for (const s of ['none', 'None.', 'nothing', 'No', 'no surprise', 'N/A', ' n/a. ']) assert.equal(isSurprise(s), false, s);
  for (const s of ['the logs were empty', 'none of the tests ran']) assert.equal(isSurprise(s), true, s);
});

// ---------------------------------------------------------------- descend

test('descend: refused before the frame has a state', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('descend', descendArgs(), f.id);
    assert.ok(r.isError);
    assert.match(r.content, /state/i);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('descend: refused while restateDue is set, with a message about restatement naming the child', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    await e.deps.frames.update(f.id, { restateDue: 'F-0002' });
    const r = await e.call('descend', descendArgs(), f.id);
    assert.ok(r.isError);
    assert.match(r.content, /restate/i);
    assert.match(r.content, /F-0002/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('descend: a bet not on the row and a dead bet are refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: [bet('A'), bet('D', 'dead')] });
    const unknown = await e.call('descend', descendArgs({ bet: 'Zed' }), f.id);
    assert.ok(unknown.isError);
    assert.match(unknown.content, /Zed/);
    const dead = await e.call('descend', descendArgs({ bet: 'D' }), f.id);
    assert.ok(dead.isError);
    assert.match(dead.content, /dead/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('descend: with no row the frame has no bet to take', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: [] });
    assert.ok((await e.call('descend', descendArgs(), f.id)).isError);
  });
});

test('descend: any of bet, for, expect, changes, worth missing or empty is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    for (const key of ['bet', 'for', 'expect', 'changes', 'worth']) {
      const missing: Record<string, unknown> = descendArgs();
      delete missing[key];
      assert.ok(await refused(e.call('descend', missing, f.id)), `${key} missing`);
      assert.ok(await refused(e.call('descend', descendArgs({ [key]: '' }), f.id)), `${key} empty`);
    }
    assert.equal(await e.deps.frames.intent(f.id), undefined);
    const k = keysOf(e, 'descend');
    for (const key of ['bet', 'for', 'expect', 'changes', 'worth', 'from', 'readOnly']) assert.match(k, new RegExp(`"${key}"`));
    assert.doesNotMatch(k, /"question"|"use"|"item"/);
  });
});

test('descend: an accepted descent records bet, why, for, expect, changes, worth; from defaults to context, readOnly to false', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', descendArgs({ tier: 'small' }), f.id);
    assert.ok(!r.isError, r.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.equal(intent?.kind, 'descend');
    if (intent?.kind === 'descend') {
      assert.equal(intent.bet, 'A');
      assert.equal(intent.why, 'why A');
      assert.equal(intent.for, 'FOR-TEXT');
      assert.equal(intent.expect, 'EXPECT-TEXT');
      assert.equal(intent.changes, 'CHANGES-TEXT');
      assert.equal(intent.worth, 'WORTH-TEXT');
      assert.equal(intent.tier, 'small');
      assert.equal(intent.from, 'context');
      assert.equal(intent.readOnly, false);
      assert.match(intent.line, /measure/);
    }
  });
});

test('descend: from line is recorded, and readOnly true', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', descendArgs({ from: 'line', readOnly: true }), f.id);
    assert.ok(!r.isError, r.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.ok(intent?.kind === 'descend' && intent.from === 'line' && intent.readOnly === true);
  });
});

test('descend: a bet in good-enough or promising standing may still be taken', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: [bet('G', 'good-enough'), bet('P', 'promising')] });
    assert.ok(!(await e.call('descend', descendArgs({ bet: 'G' }), f.id)).isError);
    const g = await e.frame();
    await stateIt(e, g.id, { row: [bet('G', 'good-enough'), bet('P', 'promising')] });
    assert.ok(!(await e.call('descend', descendArgs({ bet: 'P' }), g.id)).isError);
  });
});

test('descend: a read-only caller cannot open a changing child; an omitted readOnly becomes true', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1, parent: 'F-0001', descent: fdescent({ readOnly: true }) });
    await stateIt(e, f.id);
    const refusedRw = await e.call('descend', descendArgs({ readOnly: false }), f.id);
    assert.ok(refusedRw.isError);
    assert.match(refusedRw.content, /read-only/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
    const ok = await e.call('descend', descendArgs(), f.id);
    assert.ok(!ok.isError, ok.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.ok(intent?.kind === 'descend' && intent.readOnly === true);
  });
});

test('descend: a missing ref is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    assert.ok((await e.call('descend', descendArgs({ refs: ['/nonexistent/file.md'] }), f.id)).isError);
  });
});

test('descend: refused beyond limits.maxDepth for every descent, read-only included', async () => {
  const config: HarnessConfig = { ...cfg(), limits: { ...DEFAULT_CONFIG.limits, maxDepth: 1 } };
  await withEnv(async (e) => {
    const f = await e.frame({ depth: 1, kind: 'step', parent: 'F-0001' });
    await stateIt(e, f.id);
    const r = await e.call('descend', descendArgs(), f.id);
    assert.ok(r.isError, r.content);
    assert.match(r.content, /maximum depth 1 reached/);
    assert.ok((await e.call('descend', descendArgs({ readOnly: true }), f.id)).isError);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  }, config);
});

test('descend: with the anchor at the soft threshold a context descent is refused, naming from line; from line passes', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ anchor: { version: 1, contextTokens: 1_000_000_000 } as never });
    await stateIt(e, f.id);
    const r = await e.call('descend', descendArgs(), f.id);
    assert.ok(r.isError);
    assert.match(r.content, /from: "line"/);
    const ok = await e.call('descend', descendArgs({ from: 'line' }), f.id);
    assert.ok(!ok.isError, ok.content);
  });
});

test('descend: a delegate is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'delegate', role: 'worker', depth: 1, parent: 'F-0001' });
    assert.ok((await e.call('descend', descendArgs(), f.id)).isError);
  });
});

// ---------------------------------------------------------------- answer

test('answer: records happened, surprise, left, above, pointers and ground in the intent', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('answer', answerArgs({ happened: ['h1', 'h2'], surprise: 'it was slow', above: 'bigger', pointers: ['x.md'], ground: 'worth-spent' }), f.id);
    assert.ok(!r.isError, r.content);
    assert.deepEqual(await e.deps.frames.intent(f.id), {
      kind: 'answer',
      happened: ['h1', 'h2'],
      surprise: 'it was slow',
      left: 'nothing',
      above: 'bigger',
      pointers: ['x.md'],
      ground: 'worth-spent',
    });
  });
});

test('answer: pointers default to []; above is optional', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.ok(!(await e.call('answer', answerArgs(), f.id)).isError);
    const intent = await e.deps.frames.intent(f.id);
    assert.deepEqual(intent?.kind === 'answer' ? intent.pointers : undefined, []);
  });
});

test('answer: every ground is accepted; a missing or unknown ground is refused', async () => {
  await withEnv(async (e) => {
    for (const g of ['want-met', 'worth-spent', 'want-no-longer-holds', 'nothing-worth-its-cost']) {
      const f = await e.frame();
      assert.ok(!(await e.call('answer', answerArgs({ ground: g }), f.id)).isError, g);
    }
    const f = await e.frame();
    const noGround: Record<string, unknown> = answerArgs();
    delete noGround.ground;
    assert.ok(await refused(e.call('answer', noGround, f.id)));
    assert.ok(await refused(e.call('answer', answerArgs({ ground: 'tired' }), f.id)));
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('answer: a missing or empty left or happened is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    for (const key of ['left', 'happened']) {
      const missing: Record<string, unknown> = answerArgs();
      delete missing[key];
      assert.ok(await refused(e.call('answer', missing, f.id)), `${key} missing`);
    }
    assert.ok(await refused(e.call('answer', answerArgs({ left: '' }), f.id)));
    assert.ok(await refused(e.call('answer', answerArgs({ happened: [] }), f.id)));
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('answer: without a surprise is accepted and recorded without one', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const noSurprise: Record<string, unknown> = answerArgs();
    delete noSurprise.surprise;
    const r = await e.call('answer', noSurprise, f.id);
    assert.ok(!r.isError, r.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.equal(intent?.kind, 'answer');
    assert.ok(intent?.kind === 'answer' && !intent.surprise);
  });
});

test('answer: five happened are accepted, six are refused with a pointer to the report file', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const five = ['a', 'b', 'c', 'd', 'e'];
    assert.ok(!(await e.call('answer', answerArgs({ happened: five }), f.id)).isError);
    const g = await e.frame();
    const r = await e.call('answer', answerArgs({ happened: [...five, 'f'] }), g.id);
    assert.ok(r.isError);
    assert.match(r.content, /max 5/);
    assert.match(r.content, /scratch\/F-\d+\/report\.md/);
    assert.equal(await e.deps.frames.intent(g.id), undefined);
  });
});

test('answer: lead.maxAnswerFacts is the cap on happened, independent of lead.maxFacts', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.ok(!(await e.call('answer', answerArgs({ happened: ['a', 'b', 'c'] }), f.id)).isError);
    const g = await e.frame();
    const r = await e.call('answer', answerArgs({ happened: ['a', 'b', 'c', 'd'] }), g.id);
    assert.ok(r.isError);
    assert.match(r.content, /max 3/);
  }, cfg({ maxFacts: 1, maxAnswerFacts: 3 }));
});

test('answer: a read-only frame over the cap is told to merge, not to write a report file', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1, parent: 'F-0001', descent: fdescent({ readOnly: true }) });
    const r = await e.call('answer', answerArgs({ happened: ['a', 'b', 'c', 'd', 'e', 'f'] }), f.id);
    assert.ok(r.isError);
    assert.match(r.content, /merge/);
    assert.doesNotMatch(r.content, /report\.md/);
  });
});

test('answer: a rendered answer over lead.reportMaxTokens is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.ok((await e.call('answer', answerArgs({ happened: ['word '.repeat(2000)] }), f.id)).isError);
  }, cfg({ reportMaxTokens: 50 }));
});

test('answer: a delegate is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'delegate', role: 'worker', depth: 1, parent: 'F-0001' });
    assert.ok((await e.call('answer', answerArgs(), f.id)).isError);
  });
});

test('answer: the schema offers happened, surprise, left, above, pointers and ground, and no facts or toward', async () => {
  await withEnv(async (e) => {
    const k = keysOf(e, 'answer');
    for (const key of ['happened', 'surprise', 'left', 'above', 'pointers', 'ground']) assert.match(k, new RegExp(`"${key}"`));
    assert.doesNotMatch(k, /"facts"|"toward"|"reframe"/);
  });
});

test('renderAnswer: no Surprise line when no surprise is given', () => {
  const out = renderAnswer({ happened: ['f1'], left: 'L', pointers: [], ground: 'worth-spent' } as never);
  assert.doesNotMatch(out, /Surprise/);
  assert.match(out, /f1/);
});

test('renderAnswer: happened, surprise, left, above, pointers and the ground label', () => {
  const out = renderAnswer(fanswer({ happened: ['f1', 'f2'] }));
  for (const s of ['f1', 'f2', 'SURPRISE-X', 'LEFT-X', 'ABOVE-X', 'PTR-X']) assert.match(out, new RegExp(s));
  assert.ok(out.includes(groundLabel('want-met')));
  const bare = renderAnswer({ happened: ['f1'], surprise: 'S', left: 'L', pointers: [], ground: 'worth-spent' });
  assert.doesNotMatch(bare, /ABOVE-X/);
  assert.ok(bare.includes(groundLabel('worth-spent')));
  assert.notEqual(groundLabel('want-met'), groundLabel('nothing-worth-its-cost'));
});

// ---------------------------------------------------------------- line and heads

test('renderLine: wants and newest picture statements from the root down, joined with >', async () => {
  await withEnv(async (e) => {
    const a = await e.frame({ state: fstate('Improve performance', []) });
    const b = await e.frame({
      kind: 'step',
      depth: 1,
      parent: a.id,
      descent: fdescent({ readOnly: true }),
      state: fstate('I want to measure', ['there is no telemetry']),
    });
    const line = await renderLine(e.deps.frames, b.id, 'Improve the thing');
    assert.equal(line, 'Improve performance > I want to measure: there is no telemetry');
  });
});

test('renderLine: a frame without state shows its bet; the root shows the first goal line', async () => {
  await withEnv(async (e) => {
    const a = await e.frame();
    const b = await e.frame({ kind: 'step', depth: 1, parent: a.id, descent: fdescent({ bet: 'BET-NAME' }) });
    const line = await renderLine(e.deps.frames, b.id, 'First line\nsecond');
    assert.match(line, /^First line > /);
    assert.match(line, /BET-NAME/);
  });
});

const headBase = {
  frameId: 'F-0002',
  depth: 1,
  parent: 'F-0001',
  line: 'L',
  bet: 'BET-N',
  why: 'WHY-N',
  for: 'FOR-N',
  expect: 'EXPECT-N',
  changes: 'CHANGES-N',
  worth: 'WORTH-N',
  maxDepth: 4,
  refs: [] as string[],
};

test('renderDescentHead: bet, why, for, expectation, changes and worth; the parent bar when set', () => {
  const head = renderDescentHead({ ...headBase, from: 'line', readOnly: false, bar: 'BAR-N', scope: 'SCOPE-TEXT', refs: ['/abs/ref.md'], scratch: '/run/scratch/F-0002' });
  for (const s of ['F-0002', 'F-0001', 'BET-N', 'WHY-N', 'FOR-N', 'EXPECT-N', 'CHANGES-N', 'WORTH-N', 'BAR-N', 'SCOPE-TEXT', '/abs/ref\\.md', '/run/scratch/F-0002']) {
    assert.match(head, new RegExp(s), s);
  }
  assert.match(head, /Depth 1 of 4/);
  assert.doesNotMatch(head, /Open questions/);
  assert.doesNotMatch(renderDescentHead({ ...headBase, from: 'line', readOnly: false }), /BAR-N/);
});

test('renderDescentHead: a read-only fork from context; references left out when absent', () => {
  const ro = renderDescentHead({ ...headBase, from: 'context', readOnly: true });
  assert.match(ro, /fork of F-0001/);
  assert.match(ro, /Read-only/);
  assert.doesNotMatch(ro, /References/);
  assert.doesNotMatch(renderDescentHead({ ...headBase, from: 'line', readOnly: true }), /fork of F-0001/);
  assert.match(renderDescentHead({ ...headBase, depth: 4, from: 'line', readOnly: false }), /Depth 4 of 4: the last level/);
});

test('ANT-115: the head of a read-only descent says it may build and run, must leave the project as found, writes outside the project', () => {
  const ro = renderDescentHead({ ...headBase, from: 'line', readOnly: true, scratch: '/run/scratch/F-0002' });
  assert.match(ro, /build/i);
  assert.match(ro, /\brun\b/i);
  assert.match(ro, /as (you found it|it was|found)|leave/i);
  assert.match(ro, /outside the project|temporary/i);
  assert.match(ro, /\/run\/scratch\/F-0002/);
});

function stepsWith(changed: () => string[]): ToolDeps['steps'] {
  return {
    async baseline() {
      return undefined;
    },
    async changedSince() {
      return changed();
    },
  } as unknown as ToolDeps['steps'];
}

test('ANT-115: a read-only frame\'s answer is refused naming the changed paths, accepted after they are restored', async () => {
  let changed = ['src/a.ts', 'notes/b.md'];
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1, parent: 'F-0001', descent: fdescent({ readOnly: true }) });
    await stateIt(e, f.id);
    const refused = await e.call('answer', answerArgs(), f.id);
    assert.ok(refused.isError, refused.content);
    assert.match(refused.content, /src\/a\.ts/);
    assert.match(refused.content, /notes\/b\.md/);
    assert.equal((await e.deps.frames.intent(f.id))?.kind === 'answer', false);
    changed = [];
    const ok = await e.call('answer', answerArgs(), f.id);
    assert.ok(!ok.isError, ok.content);
    assert.equal((await e.deps.frames.intent(f.id))?.kind, 'answer');
  }, cfg(), stepsWith(() => changed));
});

test('ANT-115: a pre-dirty tree at opening does not refuse (no changes since the baseline)', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1, parent: 'F-0001', descent: fdescent({ readOnly: true }) });
    await stateIt(e, f.id);
    assert.ok(!(await e.call('answer', answerArgs(), f.id)).isError);
  }, cfg(), stepsWith(() => []));
});

test('ANT-115: a changing frame\'s answer is not refused for changed paths', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1, parent: 'F-0001', descent: fdescent({ readOnly: false }) });
    await stateIt(e, f.id);
    assert.ok(!(await e.call('answer', answerArgs(), f.id)).isError);
  }, cfg(), stepsWith(() => ['x.ts']));
});

// ---------------------------------------------------------------- questions cycle

test('renderQuestionsCycle: not stated, then want, picture, row, assumptions, restate and no plan sections', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const d = deps4(e);
    const first = await renderQuestionsCycle(d, f);
    assert.match(first, /Not stated yet/);
    assert.doesNotMatch(first, /## Plan|## Tasks|## Notes|## Restate/);

    const stated = await e.deps.frames.update(f.id, {
      state: fstate('WANT-X', ['PIC-1', 'PIC-2'], [bet('BET-ONE', 'promising', 'WHY-ONE')], { assumptions: [{ what: 'ASSUME-X', check: 'CHECK-X' }], bar: 'BAR-X' }),
      restateDue: 'F-0002',
    });
    const out = await renderQuestionsCycle(d, stated);
    for (const s of ['WANT-X', 'PIC-1', 'PIC-2', 'BET-ONE', 'WHY-ONE', 'promising', 'ASSUME-X', 'CHECK-X', 'BAR-X']) assert.match(out, new RegExp(s), s);
    assert.match(out, /## Restate/);
    assert.match(out, /F-0002/);
    assert.doesNotMatch(out, /Open questions/);
  });
});

test('renderQuestionsCycle: a Depth section with the levels that remain, a last-level variant, a read-only line', async () => {
  await withEnv(async (e) => {
    const d = deps4(e);
    const root = await e.frame();
    const out = await renderQuestionsCycle(d, root);
    assert.match(out, /Depth 0 of 4/);
    assert.doesNotMatch(out, /Read-only frame/);
    const last = await e.frame({ kind: 'step', depth: 4, parent: root.id, descent: fdescent() });
    const lastOut = await renderQuestionsCycle(d, last);
    assert.match(lastOut, /Depth 4 of 4: the last level/);
    assert.match(lastOut, /answer/);
    const ro = await e.frame({ kind: 'step', depth: 1, parent: root.id, descent: fdescent({ readOnly: true }) });
    assert.match(await renderQuestionsCycle(d, ro), /Read-only frame/);
  });
});

test('renderQuestionsCycle: the answer of a popped child reaches the parent with what it expected and the ground', async () => {
  await withEnv(async (e) => {
    const p = await e.frame({ state: fstate('W', ['F1']) });
    const c = await e.frame({
      kind: 'step',
      depth: 1,
      parent: p.id,
      tier: 'small',
      status: 'done',
      outcome: 'done',
      descent: fdescent({ bet: 'BET-ASKED', expect: 'EXPECT-ASKED', worth: 'WORTH-ASKED', from: 'context' }),
      answer: fanswer({ ground: 'worth-spent' }),
    });
    const parent = await e.deps.frames.update(p.id, { pending: { kind: 'pop', child: c.id } as never });
    const out = await renderQuestionsCycle(deps4(e), parent);
    assert.match(out, /You expected/);
    for (const s of ['BET-ASKED', 'EXPECT-ASKED', 'HAPPENED-X', 'SURPRISE-X', 'LEFT-X', 'ABOVE-X', 'PTR-X']) assert.match(out, new RegExp(s), s);
    assert.ok(out.includes(groundLabel('worth-spent')));
    assert.match(out, /Surprise/);
    assert.match(out, /Ground/);
    assert.match(out, /small/);
  });
});

// ---------------------------------------------------------------- prompts

test('leadSystem(true) is LEAD_SYSTEM; leadSystem(false) has no map_ tools', () => {
  assert.equal(leadSystem(true), LEAD_SYSTEM);
  assert.match(LEAD_SYSTEM, /map_/);
  assert.doesNotMatch(leadSystem(false), /map_/);
});

test('questionsSystem: part A of FRAME_PROMPT.md, way of working before the tools; map text only with map', () => {
  const on = questionsSystem({ map: false });
  const order = ['### How to work', '### Your tools'].map((s) => on.indexOf(s));
  assert.ok(order[0]! >= 0 && order[1]! > order[0]!, `headings out of order: ${order.join(',')}`);
  let at = 0;
  for (const s of ['Look first', 'Hold bets, not a plan', 'When you descend, hand down the problem, not the solution', 'When to return']) {
    const i = on.indexOf(s, at);
    assert.ok(i >= 0, `lacks "${s}" after position ${at}`);
    at = i;
  }
  assert.ok(at < on.indexOf('### Your tools') || on.indexOf('### Your tools') > on.indexOf('Look first'));
  assert.doesNotMatch(on, /map_note/);
  assert.match(questionsSystem({ map: true }), /map_note/);
});

test('questionsSystem: lays out readings of the want and makes the surprise optional', () => {
  for (const map of [false, true]) {
    const s = questionsSystem({ map });
    assert.match(s, /Lay out what the want could mean/);
    assert.doesNotMatch(s, /Ask what the want could mean/);
    assert.match(s, /at least two that would lead to different work/);
    assert.match(s, /Leave that out when there was none/);
  }
});

test('questionsSystem: no open questions, line of questions, alternatives, rows of parts or Facts', () => {
  for (const map of [false, true]) {
    const s = questionsSystem({ map });
    assert.doesNotMatch(s, /open question/i);
    assert.doesNotMatch(s, /line of questions/i);
    assert.doesNotMatch(s, /alternatives/i);
    assert.doesNotMatch(s, /row of parts/i);
    assert.doesNotMatch(s, /Facts/);
  }
});

// ---------------------------------------------------------------- line log

test('line log: states, descents and returns are written to line.md', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => '2026-12-21T10:00:00.000Z');
    await log.state('F-0001', fstate('WANT-A', ['PIC-A'], [bet('BET-A', 'promising', 'WHY-A')], { assumptions: [{ what: 'ASSUME-A', check: 'CHECK-A' }] }));
    await log.descent('F-0001', 'F-0002', fdescent({ bet: 'BET-A', from: 'context', readOnly: true }) as never, 'small');
    await log.returned(
      {
        ...frameBase,
        id: 'F-0002',
        createdAt: 't',
        parent: 'F-0001',
        answer: fanswer({ ground: 'worth-spent' }),
        descent: fdescent(),
      } as unknown as FrameRecord,
      'done',
      'HAPPENED-X',
    );
    await log.returned({ ...frameBase, id: 'F-0003', createdAt: 't', parent: 'F-0001' } as FrameRecord, 'failed', 'it broke\nmore');
    const text = readFileSync(join(dir, 'line.md'), 'utf8');
    assert.match(text, /F-0001 states \(v1\)/);
    for (const s of ['WANT-A', 'PIC-A', 'BET-A', 'WHY-A', 'ASSUME-A', 'CHECK-A']) assert.match(text, new RegExp(s), s);
    assert.match(text, /Row \(laid out\)/);
    assert.match(text, /F-0001 descends to F-0002 \(from context, read-only, small\)/);
    assert.match(text, /Bet:/);
    assert.match(text, /Expects:.*EXPECT-TEXT/);
    assert.match(text, /Changes:.*CHANGES-TEXT/);
    assert.match(text, /Worth:.*WORTH-TEXT/);
    assert.match(text, /F-0002 answers F-0001/);
    assert.match(text, /Surprise:.*SURPRISE-X/);
    assert.match(text, /Ground:/);
    for (const s of ['HAPPENED-X', 'LEFT-X', 'ABOVE-X', 'PTR-X']) assert.match(text, new RegExp(s), s);
    assert.match(text, /F-0003 returns to F-0001 without an answer \(failed\)/);
    assert.match(text, /it broke/);
    assert.doesNotMatch(text, /more/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('line log: readings are written to line.md; a surprise-free answer has no Surprise line', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => 'ts');
    await log.state('F-0001', fstate('WANT-A', ['PIC-A'], ROW, { readings: ['READ-ALPHA', 'READ-BETA'] }));
    const { surprise: _s, ...noSurprise } = fanswer();
    await log.returned(
      { ...frameBase, id: 'F-0002', createdAt: 't', parent: 'F-0001', answer: noSurprise, descent: fdescent() } as unknown as FrameRecord,
      'done',
      'HAPPENED-X',
    );
    const text = readFileSync(join(dir, 'line.md'), 'utf8');
    for (const s of ['READ-ALPHA', 'READ-BETA']) assert.match(text, new RegExp(s), s);
    assert.match(text, /F-0002 answers F-0001/);
    assert.doesNotMatch(text, /Surprise:/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('line log: a state is marked row laid out, then unchanged, then changed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => 'ts');
    const r2 = [bet('A', 'good-enough'), bet('B', 'promising')];
    await log.state('F-0001', fstate('w', ['p'], ROW), undefined, undefined);
    await log.state('F-0001', fstate('w', ['p'], ROW), undefined, ROW);
    await log.state('F-0001', fstate('w', ['p'], r2), undefined, ROW);
    const text = readFileSync(join(dir, 'line.md'), 'utf8');
    assert.equal(text.match(/Row \(laid out\)/g)?.length, 1);
    assert.equal(text.match(/Row \(unchanged\)/g)?.length, 1);
    assert.equal(text.match(/Row \(changed\)/g)?.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('line log: old-shape records (facts, open, question) are written without throwing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => 'ts');
    await log.state('F-0001', { want: 'w', facts: ['OLD-FACT'], open: ['q'], newest: ['OLD-FACT'], version: 1, at: 't' } as never);
    await log.descent('F-0001', 'F-0002', { question: 'OLD-QUESTION', use: 'u', from: 'line', readOnly: false } as never, 'small');
    assert.match(readFileSync(join(dir, 'line.md'), 'utf8'), /F-0001 descends to F-0002/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


// ---------------------------------------------------------------- the trial (ANT-121)

const ROW3: Bet[] = [bet('A'), bet('B', 'promising'), bet('C'), bet('D'), bet('X', 'dead')];
const rivalsOf = (...names: string[]) => names.map((n) => ({ bet: n, expect: `EXPECT-${n}` }));
const trialArgs = (over: Record<string, unknown> = {}) => ({
  rivals: rivalsOf('A', 'B'),
  for: 'FOR-TEXT',
  changes: 'CHANGES-TEXT',
  worth: 'WORTH-TEXT',
  ...over,
});
const noCompared = (over: Record<string, unknown> = {}): Record<string, unknown> => {
  const a: Record<string, unknown> = descendArgs(over);
  delete a.compared;
  return a;
};

test('trial T1: rivals of 2 and of 3 give one trial intent with each bet, its why and its expect', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: ROW3 });
    const r = await e.call('descend', trialArgs({ rivals: rivalsOf('A', 'B'), tier: 'small' }), f.id);
    assert.ok(!r.isError, r.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.equal(intent?.kind, 'trial');
    if (intent?.kind === 'trial') {
      assert.equal(intent.for, 'FOR-TEXT');
      assert.equal(intent.changes, 'CHANGES-TEXT');
      assert.equal(intent.worth, 'WORTH-TEXT');
      assert.equal(intent.tier, 'small');
      assert.deepEqual(intent.rivals, [
        { bet: 'A', why: 'why A', expect: 'EXPECT-A' },
        { bet: 'B', why: 'why B', expect: 'EXPECT-B' },
      ]);
    }
    const g = await e.frame();
    await stateIt(e, g.id, { row: ROW3 });
    assert.ok(!(await e.call('descend', trialArgs({ rivals: rivalsOf('A', 'B', 'C') }), g.id)).isError);
    const gi = await e.deps.frames.intent(g.id);
    assert.ok(gi?.kind === 'trial' && gi.rivals.length === 3 && gi.rivals[2]!.bet === 'C');
  });
});

test('trial T2: every refusal leaves no intent', async () => {
  const cases: [string, Record<string, unknown>, RegExp][] = [
    ['bet and rivals', trialArgs({ bet: 'A' }), /bet or rivals/],
    ['top-level expect', trialArgs({ expect: 'E' }), /own expect/],
    ['one rival', trialArgs({ rivals: rivalsOf('A') }), /2 or 3 rivals/],
    ['four rivals', trialArgs({ rivals: rivalsOf('A', 'B', 'C', 'D') }), /2 or 3 rivals/],
    ['no rivals listed', trialArgs({ rivals: [] }), /2 or 3 rivals/],
    ['not on the row', trialArgs({ rivals: rivalsOf('A', 'Zed') }), /Zed/],
    ['dead', trialArgs({ rivals: rivalsOf('A', 'X') }), /dead/],
    ['repeated', trialArgs({ rivals: rivalsOf('A', 'A') }), /twice/],
    ['readOnly false', trialArgs({ readOnly: false }), /read-only/],
    ['from line', trialArgs({ from: 'line' }), /context/],
    ['compared', trialArgs({ compared: 'C' }), /compar/],
  ];
  await withEnv(async (e) => {
    for (const [label, args, re] of cases) {
      const f = await e.frame();
      await stateIt(e, f.id, { row: ROW3 });
      const r = await e.call('descend', args, f.id);
      assert.ok(r.isError, label);
      assert.match(r.content, re, label);
      assert.equal(await e.deps.frames.intent(f.id), undefined, label);
    }
    const f = await e.frame();
    await stateIt(e, f.id, { row: ROW3 });
    assert.ok(await refused(e.call('descend', trialArgs({ rivals: [{ bet: 'A', expect: '' }, { bet: 'B', expect: 'E' }] }), f.id)), 'empty expect');
    assert.ok(await refused(e.call('descend', trialArgs({ rivals: [{ bet: 'A', expect: 'word '.repeat(20000) }, { bet: 'B', expect: 'E' }] }), f.id)), 'over-cap expect');
    for (const key of ['for', 'changes', 'worth']) {
      const a: Record<string, unknown> = trialArgs();
      delete a[key];
      assert.ok(await refused(e.call('descend', a, f.id)), `${key} missing`);
    }
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('trial T2: a trial is refused before a state, while a restatement is due, beyond maxDepth, and with the anchor too large (naming one bet from line)', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.match((await e.call('descend', trialArgs(), f.id)).content, /state/i);
    await stateIt(e, f.id, { row: ROW3 });
    await e.deps.frames.update(f.id, { restateDue: 'F-0002' });
    assert.match((await e.call('descend', trialArgs(), f.id)).content, /restate/i);
    const big = await e.frame({ anchor: { version: 1, contextTokens: 1_000_000_000 } as never });
    await stateIt(e, big.id, { row: ROW3 });
    const r = await e.call('descend', trialArgs(), big.id);
    assert.ok(r.isError);
    assert.match(r.content, /one bet from line/);
    assert.equal(await e.deps.frames.intent(big.id), undefined);
  });
  await withEnv(
    async (e) => {
      const f = await e.frame({ depth: 1, kind: 'step', parent: 'F-0001' });
      await stateIt(e, f.id, { row: ROW3 });
      assert.ok((await e.call('descend', trialArgs(), f.id)).isError);
    },
    { ...cfg(), limits: { ...DEFAULT_CONFIG.limits, maxDepth: 1 } },
  );
});

test('trial T2: a read-only caller may hold a trial; a trial is never asked what it compared', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1, parent: 'F-0001', descent: fdescent({ readOnly: true }) });
    await stateIt(e, f.id, { row: ROW3 });
    const r = await e.call('descend', trialArgs(), f.id);
    assert.ok(!r.isError, r.content);
    assert.equal((await e.deps.frames.intent(f.id))?.kind, 'trial');
    const g = await e.frame();
    await stateIt(e, g.id, { row: ROW3 });
    assert.ok(!(await e.call('descend', trialArgs(), g.id)).isError);
    assert.notEqual((await e.deps.frames.get(g.id)).compareAsked, true);
  });
});

test('compared T3: a first changing descent without compared is refused once with the question, and the retry passes', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', noCompared(), f.id);
    assert.ok(r.isError);
    assert.match(r.content, /what did you compare this way against, counting what is already there/);
    assert.match(r.content, /nothing, because/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
    assert.equal((await e.deps.frames.get(f.id)).compareAsked, true);
    const again = await e.call('descend', noCompared(), f.id);
    assert.ok(!again.isError, again.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.ok(intent?.kind === 'descend');
    if (intent?.kind === 'descend') assert.equal(intent.compared, undefined);
  });
});

test('compared T3: with compared the descent is accepted at once and the text is in the intent; a blank text counts as missing', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', descendArgs({ compared: 'a list view and a grid view' }), f.id);
    assert.ok(!r.isError, r.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.ok(intent?.kind === 'descend' && intent.compared === 'a list view and a grid view');
    assert.notEqual((await e.deps.frames.get(f.id)).compareAsked, true);
    const g = await e.frame();
    await stateIt(e, g.id);
    const blank = await e.call('descend', descendArgs({ compared: '   ' }), g.id).catch(() => ({ isError: true, content: '' }) as ToolResult);
    assert.ok(blank.isError);
    assert.equal(await e.deps.frames.intent(g.id), undefined);
  });
});

test('compared T3: not asked once a changing child exists, nor once a trial is held; a read-only child does not count', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    await e.frame({ kind: 'step', depth: 1, parent: f.id, descent: fdescent({ readOnly: false }), status: 'done' });
    const r = await e.call('descend', noCompared(), f.id);
    assert.ok(!r.isError, r.content);

    const g = await e.frame();
    await stateIt(e, g.id);
    await e.frame({ kind: 'step', depth: 1, parent: g.id, descent: fdescent({ readOnly: true }), status: 'done' });
    assert.ok((await e.call('descend', noCompared(), g.id)).isError, 'a read-only child is not a changing one');

    const h = await e.frame();
    await stateIt(e, h.id);
    const trial: Trial = {
      id: `${h.id}/T1`,
      for: 'f',
      changes: 'c',
      worth: 'w',
      refs: [],
      line: 'l',
      rivals: [
        { bet: 'A', why: 'a', expect: 'ea' },
        { bet: 'B', why: 'b', expect: 'eb' },
      ],
      startedAt: 't',
    };
    await e.deps.frames.update(h.id, { trials: [trial] });
    const t = await e.call('descend', noCompared(), h.id);
    assert.ok(!t.isError, t.content);
  });
});

test('compared T3: a read-only descent is never asked; a given compared is recorded on it', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', noCompared({ readOnly: true }), f.id);
    assert.ok(!r.isError, r.content);
    assert.notEqual((await e.deps.frames.get(f.id)).compareAsked, true);
    const g = await e.frame();
    await stateIt(e, g.id);
    assert.ok(!(await e.call('descend', descendArgs({ readOnly: true, compared: 'COMPARED-TEXT' }), g.id)).isError);
    const intent = await e.deps.frames.intent(g.id);
    assert.ok(intent?.kind === 'descend' && intent.compared === 'COMPARED-TEXT');
    const ro = await e.frame({ kind: 'step', depth: 1, parent: 'F-0001', descent: fdescent({ readOnly: true }) });
    await stateIt(e, ro.id);
    assert.ok(!(await e.call('descend', noCompared(), ro.id)).isError);
  });
});

test('compared T4: comparedKind is nothing when the text starts with nothing, quotes and brackets aside', () => {
  for (const t of ['nothing, because it is small', 'Nothing, because ...', '  "Nothing, because it is small"', '[nothing, because]', "'nothing'"]) {
    assert.equal(comparedKind(t), 'nothing', t);
  }
  for (const t of ['a list view and a grid view', 'compared with nothing else', 'Not nothing: two layouts', '']) {
    assert.equal(comparedKind(t), 'named', t);
  }
});

test('trial T5: the head of a rival names its way and says it is one of N in a trial, before the bet section', () => {
  const head = renderDescentHead({ ...headBase, from: 'context', readOnly: true, trial: { index: 1, of: 2 } } as never);
  assert.match(head, /rival 1 of 2/);
  assert.match(head, /in a trial/);
  assert.match(head, /BET-N/);
  assert.match(head, /EXPECT-N/);
  assert.match(head, /## The trial/);
  assert.ok(head.indexOf('## The trial') < head.indexOf('## Your bet'), 'the trial section comes before the bet');
  assert.match(head, /Read-only/);
  assert.doesNotMatch(renderDescentHead({ ...headBase, from: 'context', readOnly: true }), /## The trial|rival \d of/);
  const third = renderDescentHead({ ...headBase, from: 'context', readOnly: true, trial: { index: 3, of: 3 } } as never);
  assert.match(third, /rival 3 of 3/);
});

test('trial T6: questionsSystem holds the "Compare before you commit" paragraph of FRAME_PROMPT.md before "Do it yourself or descend"', () => {
  const lines = readFileSync(join(import.meta.dirname, '..', 'FRAME_PROMPT.md'), 'utf8').split('\n');
  const start = lines.findIndex((l) => l.startsWith('**Compare before you commit.**'));
  assert.ok(start >= 0, 'the paragraph is in FRAME_PROMPT.md');
  const para: string[] = [];
  for (let i = start; i < lines.length && lines[i]!.trim() !== ''; i += 1) para.push(lines[i]!.trim());
  const text = para.join(' ');
  for (const map of [false, true]) {
    const sys = questionsSystem({ map });
    const at = sys.indexOf(text);
    assert.ok(at >= 0, `the paragraph is in the system prompt (map ${map})`);
    const doIt = sys.indexOf('**Do it yourself or descend.**');
    assert.ok(doIt >= 0 && at < doIt, 'before "Do it yourself or descend"');
  }
});

test('trial T7: the descend tool description and schema name rivals and compared', async () => {
  await withEnv(async (e) => {
    const t = questionToolset(e.deps).find((x) => x.name === 'descend')!;
    assert.match(t.description, /rivals/);
    assert.match(t.description, /compared/);
    const k = keysOf(e, 'descend');
    assert.match(k, /"rivals"/);
    assert.match(k, /"compared"/);
  });
  for (const map of [false, true]) {
    const s = questionsSystem({ map });
    assert.match(s, /rivals/);
    assert.match(s, /compared/);
  }
});

const mkTrial = (id: string): Trial => ({
  id,
  for: 'FOR-TRIAL',
  changes: 'CHANGES-TRIAL',
  worth: 'WORTH-TRIAL',
  refs: [],
  line: 'LINE',
  rivals: [
    { bet: 'BET-ONE', why: 'WHY-ONE', expect: 'EXPECT-ONE' },
    { bet: 'BET-TWO', why: 'WHY-TWO', expect: 'EXPECT-TWO' },
  ],
  startedAt: 't',
});

test('trial T8: the line log writes the trial, its delivery, the rival tag and the compared text', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => 'ts');
    const t = mkTrial('F-0001/T1');
    await log.trial('F-0001', t, 'small');
    await log.descent('F-0001', 'F-0002', fdescent({ bet: 'BET-ONE', from: 'context', readOnly: true, trial: { id: t.id, index: 1, of: 2 } }) as never, 'small');
    await log.descent('F-0001', 'F-0004', fdescent({ bet: 'BET-C', compared: 'COMPARED-LINE-TEXT' }) as never, 'medium');
    const kid = (id: string, b: string, answer: unknown): FrameRecord =>
      ({ ...frameBase, id, createdAt: 't', parent: 'F-0001', kind: 'step', status: 'done', outcome: 'done', descent: fdescent({ bet: b }), ...(answer ? { answer } : {}) }) as unknown as FrameRecord;
    await log.trialDelivered('F-0001', { ...t, children: ['F-0002', 'F-0003'] }, [kid('F-0002', 'BET-ONE', fanswer()), kid('F-0003', 'BET-TWO', undefined)]);
    const text = readFileSync(join(dir, 'line.md'), 'utf8');
    assert.match(text, /F-0001 holds trial F-0001\/T1 \(2 rivals, from context, read-only, small\)/);
    for (const s of ['FOR-TRIAL', 'CHANGES-TRIAL', 'WORTH-TRIAL']) assert.match(text, new RegExp(s), s);
    assert.match(text, /- BET-ONE \(expects: EXPECT-ONE\)/);
    assert.match(text, /- BET-TWO \(expects: EXPECT-TWO\)/);
    assert.match(text, /rival 1 of 2, from context/);
    assert.match(text, /Compared: COMPARED-LINE-TEXT/);
    assert.match(text, /trial F-0001\/T1 delivered to F-0001/);
    assert.match(text, /- F-0002 BET-ONE: answered/);
    assert.match(text, /- F-0003 BET-TWO: /);
    assert.doesNotMatch(text, /- F-0003 BET-TWO: answered/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('trial T9: a pending trial renders each rival under its name with its answer, and a missing record says so', async () => {
  await withEnv(async (e) => {
    const p = await e.frame({ state: fstate('W', ['F1']) });
    const c1 = await e.frame({
      kind: 'step',
      depth: 1,
      parent: p.id,
      tier: 'small',
      status: 'done',
      outcome: 'done',
      descent: fdescent({ bet: 'BET-ONE', expect: 'EXPECT-ONE', from: 'context', readOnly: true }),
      answer: fanswer({ happened: ['HAPPENED-ONE'] }),
    });
    const c2 = await e.frame({
      kind: 'step',
      depth: 1,
      parent: p.id,
      tier: 'small',
      status: 'done',
      outcome: 'done',
      descent: fdescent({ bet: 'BET-TWO', expect: 'EXPECT-TWO', from: 'context', readOnly: true }),
      answer: fanswer({ happened: ['HAPPENED-TWO'] }),
    });
    const t = { ...mkTrial(`${p.id}/T1`), children: [c1.id, c2.id], deliveredAt: 't' };
    const parent = await e.deps.frames.update(p.id, { trials: [t], pending: { kind: 'trial', trial: t.id } as never });
    const out = await renderQuestionsCycle(deps4(e), parent);
    assert.match(out, new RegExp(`Trial ${p.id}/T1`));
    assert.match(out, /### Rival 1: BET-ONE/);
    assert.match(out, /### Rival 2: BET-TWO/);
    assert.ok(out.indexOf('### Rival 1') < out.indexOf('HAPPENED-ONE') && out.indexOf('HAPPENED-ONE') < out.indexOf('### Rival 2'));
    assert.ok(out.indexOf('### Rival 2') < out.indexOf('HAPPENED-TWO'));
    for (const s of ['SURPRISE-X', 'LEFT-X']) assert.match(out, new RegExp(s), s);
    assert.match(out, /pick one, mix them, or drop them all/);
    const orphan = await e.deps.frames.update(p.id, { pending: { kind: 'trial', trial: `${p.id}/T9` } as never });
    assert.match(await renderQuestionsCycle(deps4(e), orphan), /record not found/);
  });
});

// ---------------------------------------------------------------- watch

test('watchLine: the answer line shows happened=<n> and ground=<g>; the descent line names the bet', () => {
  const answer = watchLine({ type: 'answer', frame: 'F-0002', happened: 2, ground: 'want-met' } as never);
  assert.match(answer ?? '', /F-0002 answer happened=2 ground=want-met/);
  const descent = watchLine({ type: 'descent', frame: 'F-0001', child: 'F-0002', from: 'context', tier: 'small', bet: 'BET-W' } as never);
  assert.match(descent ?? '', /F-0001 descend F-0002/);
  assert.match(descent ?? '', /BET-W/);
});

// ---------------------------------------------------------------- the row of one (ANT-127)

const ONE_ROW: Bet[] = [bet('A')];
const flat = (s: string): string => s.replace(/\s+/g, ' ');

test('row-of-one T1: a descend without rivals from one live bet is refused once with the whole-want text; the repeat succeeds', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: ONE_ROW });
    const r = await e.call('descend', descendArgs(), f.id);
    assert.ok(r.isError);
    assert.match(r.content, /whole want/);
    assert.match(r.content, /down/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
    assert.equal((await e.deps.frames.get(f.id)).rowOneAsked, true);
    const again = await e.call('descend', descendArgs(), f.id);
    assert.ok(!again.isError, again.content);
    assert.equal((await e.deps.frames.intent(f.id))?.kind, 'descend');
  });
});

test('row-of-one T2: two live bets, and a descend with rivals, get no whole-want refusal', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', descendArgs(), f.id);
    assert.ok(!r.isError, r.content);
    assert.notEqual((await e.deps.frames.get(f.id)).rowOneAsked, true);
    const g = await e.frame();
    await stateIt(e, g.id, { row: ROW3 });
    const t = await e.call('descend', trialArgs(), g.id);
    assert.ok(!t.isError, t.content);
    assert.notEqual((await e.deps.frames.get(g.id)).rowOneAsked, true);
  });
});

test('row-of-one T3: one live bet plus dead bets is a row of one', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: [bet('A'), bet('X', 'dead'), bet('Y', 'dead')] });
    const r = await e.call('descend', descendArgs(), f.id);
    assert.ok(r.isError);
    assert.match(r.content, /whole want/);
    assert.ok(!(await e.call('descend', descendArgs(), f.id)).isError);
  });
});

test('row-of-one T4: a read-only descent from a row of one is asked once too', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: ONE_ROW });
    const r = await e.call('descend', descendArgs({ readOnly: true }), f.id);
    assert.ok(r.isError);
    assert.match(r.content, /whole want/);
    assert.ok(!(await e.call('descend', descendArgs({ readOnly: true }), f.id)).isError);
  });
});

test('row-of-one T5: the row-of-one question comes before the compared question; the compared question follows and asks about what is already there', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: ONE_ROW });
    const first = await e.call('descend', noCompared(), f.id);
    assert.ok(first.isError);
    assert.match(first.content, /whole want/);
    assert.notEqual((await e.deps.frames.get(f.id)).compareAsked, true);
    const second = await e.call('descend', noCompared(), f.id);
    assert.ok(second.isError);
    assert.match(second.content, /what is already there/);
    assert.equal((await e.deps.frames.get(f.id)).compareAsked, true);
    assert.ok(!(await e.call('descend', noCompared(), f.id)).isError);
  });
});

test('compared T3b: the first changing descent without compared is refused with a question containing "what is already there"', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', noCompared(), f.id);
    assert.ok(r.isError);
    assert.match(r.content, /what is already there/);
    assert.doesNotMatch(r.content, /whole want/);
  });
});

test('questionsSystem T9: carries the look-for-what-is-already-there paragraph verbatim, in position, and the row-of-one ending', () => {
  const s = flat(questionsSystem({ map: false }));
  const para = flat(`**Before you make something new, look for what is already there.** Something that does the same
or nearly may exist under another name, or made for another purpose. Search by what the thing
does, not by what you would call it. What you find is one of your ways: extending or broadening it
is usually better than a second thing beside it. When you do build new, say what you found and why
it would not serve.`);
  const at = s.indexOf(para);
  assert.ok(at >= 0, 'paragraph missing or reworded');
  assert.ok(s.indexOf('Look first') < at, 'after Look first');
  assert.ok(at < s.indexOf('Lay out what the want could mean'), 'before Lay out what the want could mean');
  const ending = flat(`A descent takes one bet among several, and you stay to judge what comes back against the rest. If
your row holds one bet, sending it down sends your whole want down, and your level adds cost and
no judgement: do the work yourself, or lay out what else you could do. The harness asks you once
when your first descent is from a row of one.`);
  const e = s.indexOf(ending);
  assert.ok(e >= 0, 'row-of-one ending missing or reworded');
  assert.ok(s.indexOf('Do it yourself or descend') < e);
  assert.ok(e < s.indexOf('When you descend, hand down the problem, not the solution', e));
});

// ---------------------------------------------------------------- whose the how is (ANT-135)

const HOW_MISSING = /Say whose the how is: how: child \(the child finds how it should work\) or how: settled \(you have settled it\)\./;
const SETTLED_HOW =
  /You hand down a how as settled\. A how is settled when it was seen, tried or compared, or is plain\. Nothing in this frame was looked at for it\. Hold a trial, hand the how to the child \(how: child\), or descend again saying in compared why it is plain\./;
const noHow = (over: Record<string, unknown> = {}): Record<string, unknown> => {
  const a: Record<string, unknown> = descendArgs(over);
  delete a.how;
  return a;
};

test('how T1: a changing descent without how is refused with the two choices, every time until given', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    for (let i = 0; i < 3; i++) {
      const r = await e.call('descend', noHow(), f.id);
      assert.ok(r.isError, `call ${i}`);
      assert.match(r.content, HOW_MISSING);
      assert.equal(await e.deps.frames.intent(f.id), undefined);
    }
    const ok = await e.call('descend', descendArgs({ how: 'child' }), f.id);
    assert.ok(!ok.isError, ok.content);
  });
});

test('how T2: how child and how settled are recorded in the intent; any other value is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    assert.ok(!(await e.call('descend', descendArgs({ how: 'child' }), f.id)).isError);
    const intent = await e.deps.frames.intent(f.id);
    assert.ok(intent?.kind === 'descend' && intent.how === 'child');

    const g = await e.frame();
    await stateIt(e, g.id);
    const first = await e.call('descend', descendArgs({ how: 'settled' }), g.id);
    assert.ok(first.isError);
    assert.match(first.content, SETTLED_HOW);
    const second = await e.call('descend', descendArgs({ how: 'settled' }), g.id);
    assert.ok(!second.isError, second.content);
    const gi = await e.deps.frames.intent(g.id);
    assert.ok(gi?.kind === 'descend' && gi.how === 'settled');

    const shape = questionToolset(e.deps).find((x) => x.name === 'descend')?.schema as unknown as Record<string, { safeParse: (v: unknown) => { success: boolean } }>;
    assert.equal(shape.how.safeParse('maybe').success, false);
    assert.equal(shape.how.safeParse('child').success, true);
  });
});

test('how T3: the descend schema names how', async () => {
  await withEnv(async (e) => {
    assert.match(keysOf(e, 'descend'), /"how"/);
  });
});

test('how T4: a trial is not asked for how; a trial given how is refused; a read-only descent is not asked and stores none', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: ROW3 });
    const t = await e.call('descend', trialArgs(), f.id);
    assert.ok(!t.isError, t.content);
    assert.equal((await e.deps.frames.intent(f.id))?.kind, 'trial');

    const g = await e.frame();
    await stateIt(e, g.id, { row: ROW3 });
    assert.ok(await refused(e.call('descend', trialArgs({ how: 'child' }), g.id)));
    assert.equal(await e.deps.frames.intent(g.id), undefined);

    const h = await e.frame();
    await stateIt(e, h.id);
    const ro = await e.call('descend', noHow({ readOnly: true }), h.id);
    assert.ok(!ro.isError, ro.content);
    const intent = await e.deps.frames.intent(h.id);
    assert.ok(intent?.kind === 'descend' && intent.readOnly === true);
    if (intent?.kind === 'descend') assert.equal(intent.how, undefined);
    assert.notEqual((await e.deps.frames.get(h.id)).settledHowAsked, true);
  });
});

test('settled-how T1: how settled from a frame with nothing looked at is refused once with the exact text; the repeat goes through', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', descendArgs({ how: 'settled' }), f.id);
    assert.ok(r.isError);
    assert.match(r.content, SETTLED_HOW);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
    assert.equal((await e.deps.frames.get(f.id)).settledHowAsked, true);
    const again = await e.call('descend', descendArgs({ how: 'settled' }), f.id);
    assert.ok(!again.isError, again.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.ok(intent?.kind === 'descend' && intent.how === 'settled');
  });
});

test('settled-how T2: how child is never questioned', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', descendArgs({ how: 'child' }), f.id);
    assert.ok(!r.isError, r.content);
    assert.notEqual((await e.deps.frames.get(f.id)).settledHowAsked, true);
  });
});

test('settled-how T3: not asked once a trial is held, nor after a read-only child answered; a changing child does not count', async () => {
  await withEnv(async (e) => {
    const h = await e.frame();
    await stateIt(e, h.id);
    const trial: Trial = {
      id: `${h.id}/T1`,
      for: 'f',
      changes: 'c',
      worth: 'w',
      refs: [],
      line: 'l',
      rivals: [
        { bet: 'A', why: 'a', expect: 'ea' },
        { bet: 'B', why: 'b', expect: 'eb' },
      ],
      startedAt: 't',
    };
    await e.deps.frames.update(h.id, { trials: [trial] });
    const t = await e.call('descend', descendArgs({ how: 'settled' }), h.id);
    assert.ok(!t.isError, t.content);
    assert.notEqual((await e.deps.frames.get(h.id)).settledHowAsked, true);

    const g = await e.frame();
    await stateIt(e, g.id);
    await e.frame({ kind: 'step', depth: 1, parent: g.id, descent: fdescent({ readOnly: true }), status: 'done', answer: fanswer() });
    const ro = await e.call('descend', descendArgs({ how: 'settled' }), g.id);
    assert.ok(!ro.isError, ro.content);
    assert.notEqual((await e.deps.frames.get(g.id)).settledHowAsked, true);

    const k = await e.frame();
    await stateIt(e, k.id);
    await e.frame({ kind: 'step', depth: 1, parent: k.id, descent: fdescent({ readOnly: false }), status: 'done', answer: fanswer() });
    const ch = await e.call('descend', descendArgs({ how: 'settled' }), k.id);
    assert.ok(ch.isError, 'a changing child is not a look');
    assert.match(ch.content, SETTLED_HOW);
  });
});

test('settled-how T4: a read-only descent is never questioned for how', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    assert.ok(!(await e.call('descend', noHow({ readOnly: true }), f.id)).isError);
    assert.notEqual((await e.deps.frames.get(f.id)).settledHowAsked, true);
  });
});

test('settled-how T5: order is row-of-one, then settled-how, then compared; one refusal per call', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: ONE_ROW });
    const args = () => noCompared({ how: 'settled' });
    const first = await e.call('descend', args(), f.id);
    assert.ok(first.isError);
    assert.match(first.content, /whole want/);
    assert.doesNotMatch(first.content, SETTLED_HOW);
    assert.notEqual((await e.deps.frames.get(f.id)).settledHowAsked, true);
    const second = await e.call('descend', args(), f.id);
    assert.ok(second.isError);
    assert.match(second.content, SETTLED_HOW);
    assert.doesNotMatch(second.content, /what is already there/);
    assert.notEqual((await e.deps.frames.get(f.id)).compareAsked, true);
    const third = await e.call('descend', args(), f.id);
    assert.ok(third.isError);
    assert.match(third.content, /what is already there/);
    assert.doesNotMatch(third.content, SETTLED_HOW);
    assert.ok(!(await e.call('descend', args(), f.id)).isError);
  });
});

test('settled-how T6: a missing how is refused before any once-question and sets no flag', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id, { row: ONE_ROW });
    const r = await e.call('descend', noHow(), f.id);
    assert.ok(r.isError);
    assert.match(r.content, HOW_MISSING);
    const rec = await e.deps.frames.get(f.id);
    assert.notEqual(rec.rowOneAsked, true);
    assert.notEqual(rec.settledHowAsked, true);
  });
});

test('how T5: renderDescentHead carries the how section after "What it is for", for each value, and none when absent', () => {
  const child = renderDescentHead({ ...headBase, from: 'line', readOnly: false, how: 'child' } as never);
  assert.match(child, /## The how is yours/);
  assert.match(child, /look, try and compare before you build/);
  assert.match(child, /What F-0001 expects is its guess/);
  assert.doesNotMatch(child, /## The how is settled/);
  assert.ok(child.indexOf('What it is for') < child.indexOf('## The how is yours'), 'after What it is for');
  assert.ok(child.indexOf('## The how is yours') < child.indexOf('WORTH-N'), 'before the worth');

  const settled = renderDescentHead({ ...headBase, from: 'line', readOnly: false, how: 'settled' } as never);
  assert.match(settled, /## The how is settled/);
  assert.match(settled, /F-0001 has settled how this should work: build it, and come back if it does not hold/);
  assert.doesNotMatch(settled, /## The how is yours/);
  assert.ok(settled.indexOf('What it is for') < settled.indexOf('## The how is settled'));

  const none = renderDescentHead({ ...headBase, from: 'context', readOnly: true });
  assert.doesNotMatch(none, /The how is/);
});

test('how T6: the questions prompt tool list names how, child and settled', () => {
  const s = flat(questionsSystem({ map: false }));
  assert.match(s, /how/);
  assert.match(s, /how: child|`child`/);
  assert.match(s, /settled/);
});

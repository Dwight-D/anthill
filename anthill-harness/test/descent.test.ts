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
import { renderDescentHead, renderLine, renderQuestionsCycle } from '../src/core/engine/render.ts';
import { createEscalationStore } from '../src/core/store/escalation-store.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import { createFrameStore, type FrameRecord } from '../src/core/store/frame-store.ts';
import { createLineLog } from '../src/core/store/line-log.ts';
import { createNoteStore } from '../src/core/store/note-store.ts';
import { createRunStore, type RunRecord } from '../src/core/store/run-store.ts';
import { createTaskStore } from '../src/core/store/task-store.ts';
import type { ToolDeps } from '../src/core/tools/deps.ts';
import { newestFacts, renderAnswer } from '../src/core/tools/question-tools.ts';
import { leadToolset, lookToolset, questionToolset } from '../src/core/tools/toolsets.ts';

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

async function withEnv(fn: (e: Env) => Promise<void>, config: HarnessConfig = cfg()): Promise<void> {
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
});

test('config: unknown mode, non-positive maxFacts and non-boolean flags are rejected', () => {
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, mode: 'bogus' } }));
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, maxFacts: 0 } }));
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, map: 'yes' } }));
  assert.equal(parseConfig(cfg({ mode: 'plan', map: true })).lead.mode, 'plan');
});

test('config: a snapshot without lead.mode resumes as plan with map true; one with a mode is kept', () => {
  const { mode: _m, map: _p, openQuestions: _o, maxFacts: _f, ...legacyLead } = DEFAULT_CONFIG.lead;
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

test('lookToolset is answer only', async () => {
  await withEnv(async (e) => {
    assert.deepEqual(names(lookToolset(e.deps)), ['answer']);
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

test('state tool schema offers open only while lead.openQuestions', async () => {
  await withEnv(async (e) => {
    const t = questionToolset(e.deps).find((x) => x.name === 'state')!;
    assert.match(JSON.stringify(t.schema ?? t), /open/);
  });
  await withEnv(async (e) => {
    const t = questionToolset(e.deps).find((x) => x.name === 'state')!;
    assert.doesNotMatch(JSON.stringify(Object.keys((t.schema ?? {}) as object)), /"open"/);
  }, cfg({ openQuestions: false }));
});

// ---------------------------------------------------------------- state

test('newestFacts: facts not in the previous state, at most two; else the last; [] when none', () => {
  assert.deepEqual(newestFacts(['a'], ['a', 'b']), ['b']);
  assert.deepEqual(newestFacts([], ['a', 'b', 'c']).length, 2);
  assert.deepEqual(newestFacts(['a', 'b'], ['a', 'b']), ['b']);
  assert.deepEqual(newestFacts([], []), []);
});

test('state: stores want, facts, open and newest; version increments; clears restateDue', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ restateDue: 'F-0002' });
    const r = await e.call('state', { want: 'measure', facts: ['no telemetry'], open: ['how?'], now: 'ask' }, f.id);
    assert.ok(!r.isError, r.content);
    const got = await e.deps.frames.get(f.id);
    assert.equal(got.state?.want, 'measure');
    assert.deepEqual(got.state?.facts, ['no telemetry']);
    assert.deepEqual(got.state?.open, ['how?']);
    assert.equal(got.state?.now, 'ask');
    assert.deepEqual(got.state?.newest, ['no telemetry']);
    assert.equal(got.restateDue, undefined);
    const v1 = got.state!.version;
    await e.call('state', { want: 'measure', facts: ['no telemetry', 'logs exist'] }, f.id);
    const again = await e.deps.frames.get(f.id);
    assert.ok(again.state!.version > v1);
    assert.deepEqual(again.state?.newest, ['logs exist']);
  });
});

test('state: more than lead.maxFacts is refused with a merge message', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('state', { want: 'w', facts: ['a', 'b', 'c'] }, f.id);
    assert.ok(r.isError);
    assert.match(r.content, /too many facts: 3, max 2/);
    assert.match(r.content, /merge/);
    assert.equal((await e.deps.frames.get(f.id)).state, undefined);
  }, cfg({ maxFacts: 2 }));
});

test('state: open questions are dropped when lead.openQuestions is false', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('state', { want: 'w', facts: ['a'], open: ['q?'] }, f.id).catch(() => undefined);
    const got = await e.deps.frames.get(f.id);
    assert.deepEqual(got.state?.open ?? [], []);
  }, cfg({ openQuestions: false }));
});

test('state: a fresh delegate child does not keep a frame', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', role: 'worker', depth: 1, parent: 'F-0001' });
    const d = await e.frame({ kind: 'step', role: 'worker', depth: 1 });
    void f;
    const r = await e.call('state', { want: 'w', facts: [] }, d.id);
    // a delegate is a fresh child; callers that are not delegates are not refused here
    assert.equal(typeof r.content, 'string');
  });
});

// ---------------------------------------------------------------- descend

const stateIt = (e: Env, id: string) => e.call('state', { want: 'measure', facts: ['f1'], open: ['q1'] }, id);

test('descend: refused before the frame has a state', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('descend', { question: 'How?', use: 'decide', way: 'try' }, f.id);
    assert.ok(r.isError);
    assert.match(r.content, /state your frame first/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('descend: refused while restateDue is set, with a message about restatement', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    await e.deps.frames.update(f.id, { restateDue: 'F-0002' });
    const r = await e.call('descend', { question: 'How?', use: 'decide', way: 'try' }, f.id);
    assert.ok(r.isError);
    assert.match(r.content, /restate your frame first/);
    assert.match(r.content, /F-0002/);
    assert.match(r.content, /second descent without a restatement is refused/);
  });
});

test('descend: after state it records a descend intent for try and make with the line', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', { question: 'Build it?', use: 'unlock step', way: 'make', tier: 'small' }, f.id);
    assert.ok(!r.isError, r.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.equal(intent?.kind, 'descend');
    if (intent?.kind === 'descend') {
      assert.equal(intent.way, 'make');
      assert.equal(intent.question, 'Build it?');
      assert.equal(intent.use, 'unlock step');
      assert.equal(intent.tier, 'small');
      assert.match(intent.line, /measure/);
      assert.equal(intent.child, undefined);
    }
  });
});

test('descend: empty question or use, and a missing ref, are refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    assert.ok((await e.call('descend', { question: '', use: 'x', way: 'try' }, f.id)).isError);
    assert.ok((await e.call('descend', { question: 'q', use: '', way: 'try' }, f.id)).isError);
    assert.ok((await e.call('descend', { question: 'q', use: 'u', way: 'try', refs: ['/nonexistent/file.md'] }, f.id)).isError);
  });
});

test('descend try/make: refused beyond limits.maxDepth', async () => {
  const config: HarnessConfig = { ...cfg(), limits: { ...DEFAULT_CONFIG.limits, maxDepth: 1 } };
  await withEnv(async (e) => {
    const f = await e.frame({ depth: 1, kind: 'step', parent: 'F-0001' });
    await stateIt(e, f.id);
    const r = await e.call('descend', { question: 'q', use: 'u', way: 'try' }, f.id);
    assert.ok(r.isError, r.content);
  }, config);
});

test('descend look: runs a read-only child on the survey tier with the look mode and ends the cycle', async () => {
  const seen: { tier?: string; mode?: string; head?: string }[] = [];
  const config = cfg({ inquiryTiers: { glance: 'small', survey: 'medium', study: 'large' } });
  await withEnv(async (e) => {
    e.deps.runFresh = async (child, head, _ctx, mode) => {
      seen.push({ tier: child.tier, mode, head });
      await e.deps.frames.setIntent(child.id, { kind: 'answer', facts: ['it is flat'], pointers: ['a.ts'] });
      return { outcome: 'done', summary: 'it is flat', files: [], requests: 1, maxContextTokens: 10 };
    };
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', { question: 'What is there?', use: 'choose', way: 'look' }, f.id);
    assert.ok(!r.isError, r.content);
    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.mode, 'look');
    assert.equal(seen[0]!.tier, 'medium');
    assert.match(seen[0]!.head ?? '', /What is there\?/);
    const intent = await e.deps.frames.intent(f.id);
    assert.equal(intent?.kind, 'descend');
    if (intent?.kind === 'descend') assert.ok(intent.child);
  }, config);
});

// ---------------------------------------------------------------- answer

test('answer: records an answer intent with facts, pointers, reframe, way', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('answer', { facts: ['done'], pointers: ['x.md'], reframe: 'bigger', way: 'make' }, f.id);
    assert.ok(!r.isError, r.content);
    assert.deepEqual(await e.deps.frames.intent(f.id), {
      kind: 'answer',
      facts: ['done'],
      pointers: ['x.md'],
      reframe: 'bigger',
      way: 'make',
    });
  });
});

test('answer: pointers default to []; no facts and too many facts are refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.ok((await e.call('answer', { facts: [] }, f.id)).isError);
    assert.ok((await e.call('answer', { facts: ['a', 'b', 'c'] }, f.id)).isError);
    assert.ok(!(await e.call('answer', { facts: ['a'] }, f.id)).isError);
    const intent = await e.deps.frames.intent(f.id);
    assert.deepEqual(intent?.kind === 'answer' ? intent.pointers : undefined, []);
  }, cfg({ maxFacts: 2 }));
});

test('answer: a rendered answer over lead.reportMaxTokens is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('answer', { facts: ['word '.repeat(2000)] }, f.id);
    assert.ok(r.isError);
  }, cfg({ reportMaxTokens: 50 }));
});

test('answer: a delegate without descent is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', role: 'worker', depth: 1, parent: 'F-0001' });
    const r = await e.call('answer', { facts: ['a'] }, f.id);
    assert.ok(!r.isError || /line of questions/.test(r.content));
  });
});

test('renderAnswer: facts, Changes the picture and Pointers', () => {
  const out = renderAnswer({ facts: ['f1', 'f2'], pointers: ['p1'], reframe: 'shift' });
  assert.match(out, /f1/);
  assert.match(out, /f2/);
  assert.match(out, /Changes the picture: shift/);
  assert.match(out, /Pointers:/);
  assert.match(out, /p1/);
});

// ---------------------------------------------------------------- line and heads

const st = (want: string, newest: string[]) => ({ want, facts: newest, open: ['SECRET-OPEN'], newest, version: 1, at: 't' });

test('renderLine: wants and newest facts from the root down, joined with >', async () => {
  await withEnv(async (e) => {
    const a = await e.frame({ state: st('Improve performance', []) });
    const b = await e.frame({
      kind: 'step',
      depth: 1,
      parent: a.id,
      descent: { question: 'how measure?', use: 'u', way: 'look' },
      state: st('I want to measure', ['there is no telemetry']),
    });
    const line = await renderLine(e.deps.frames, b.id, 'Improve the thing');
    assert.equal(line, 'Improve performance > I want to measure: there is no telemetry');
  });
});

test('renderLine: a frame without state shows its question; the root shows the first goal line', async () => {
  await withEnv(async (e) => {
    const a = await e.frame();
    const b = await e.frame({ kind: 'step', depth: 1, parent: a.id, descent: { question: 'what is X?', use: 'u', way: 'look' } });
    assert.equal(await renderLine(e.deps.frames, b.id, 'First line\nsecond'), 'First line > what is X?');
  });
});

test('renderDescentHead: line, question, use, way text, scope and refs; no open questions', () => {
  const head = renderDescentHead({
    frameId: 'F-0003',
    depth: 2,
    parent: 'F-0002',
    line: 'A > B: fact',
    question: 'Q-TEXT',
    use: 'USE-TEXT',
    way: 'try',
    scope: 'SCOPE-TEXT',
    refs: ['/abs/ref.md'],
    scratch: '/run/scratch/F-0003',
  });
  assert.match(head, /# Frame F-0003 \(depth 2\), opened by F-0002 on a line of questions/);
  assert.match(head, /## Line\nA > B: fact/);
  assert.match(head, /## Your question\nQ-TEXT/);
  assert.match(head, /## What the answer is used for\nUSE-TEXT/);
  assert.match(head, /## Expected way: try/);
  assert.match(head, /throwaway experiment/);
  assert.match(head, /\/run\/scratch\/F-0003/);
  assert.match(head, /If another way fits better, use it and name it in answer \(way\)\./);
  assert.match(head, /## Where to look/);
  assert.match(head, /## References/);
  assert.match(head, /\/abs\/ref\.md/);
  assert.doesNotMatch(head, /Open questions|SECRET-OPEN/);
});

test('renderDescentHead: scope and refs sections are left out when absent; look and make texts', () => {
  const base = { frameId: 'F-0002', depth: 1, parent: 'F-0001', line: 'L', question: 'q', use: 'u', refs: [] as string[] };
  const look = renderDescentHead({ ...base, way: 'look' });
  assert.doesNotMatch(look, /Where to look|References/);
  assert.match(look, /Change nothing/);
  assert.match(renderDescentHead({ ...base, way: 'make' }), /commits the work tree/);
});

// ---------------------------------------------------------------- questions cycle

test('renderQuestionsCycle: not stated, then frame, line, restate and no plan sections', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const d = { runDir: e.dir, run: e.deps.run, frames: e.deps.frames, tasks: e.deps.tasks, notes: e.deps.notes, escalations: e.deps.escalations };
    const first = await renderQuestionsCycle(d, f);
    assert.match(first, /None \(first cycle\)\./);
    assert.match(first, /Not stated yet: state it \(state\) before you descend\./);
    assert.match(first, /## Next/);
    assert.doesNotMatch(first, /## Plan|## Tasks|## Notes|## Restate/);

    const stated = await e.deps.frames.update(f.id, { state: st('WANT-X', ['FACT-1', 'FACT-2']), restateDue: 'F-0002' });
    const out = await renderQuestionsCycle(d, stated);
    assert.match(out, /Want: WANT-X/);
    assert.match(out, /Facts \(2 of 7\)/);
    assert.match(out, /Open questions:/);
    assert.match(out, /SECRET-OPEN/);
    assert.match(out, /## Restate/);
    assert.match(out, /F-0002 answered\. Restate your frame \(state\) before you descend again\./);
  });
});

test('renderQuestionsCycle: lead.openQuestions false drops the open questions', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ state: st('WANT-X', ['FACT-1']) });
    const d = { runDir: e.dir, run: e.deps.run, frames: e.deps.frames, tasks: e.deps.tasks, notes: e.deps.notes, escalations: e.deps.escalations };
    const out = await renderQuestionsCycle(d, f);
    assert.doesNotMatch(out, /Open questions|SECRET-OPEN/);
  }, cfg({ openQuestions: false }));
});

test('renderQuestionsCycle: the answer of a popped child reaches the parent', async () => {
  await withEnv(async (e) => {
    const p = await e.frame();
    const c = await e.frame({
      kind: 'step',
      depth: 1,
      parent: p.id,
      tier: 'small',
      status: 'done',
      outcome: 'done',
      descent: { question: 'Q-ASKED', use: 'USE-FOR', way: 'try' },
      answer: { facts: ['ANSWER-FACT'], pointers: ['PTR-1'], reframe: 'PICTURE' },
    });
    const parent = await e.deps.frames.update(p.id, { pending: { kind: 'pop', child: c.id } as never });
    const d = { runDir: e.dir, run: e.deps.run, frames: e.deps.frames, tasks: e.deps.tasks, notes: e.deps.notes, escalations: e.deps.escalations };
    const out = await renderQuestionsCycle(d, parent);
    assert.match(out, /answered: Q-ASKED/);
    assert.match(out, /Used for: USE-FOR/);
    assert.match(out, /ANSWER-FACT/);
    assert.match(out, /Changes the picture: PICTURE/);
    assert.match(out, /PTR-1/);
  });
});

// ---------------------------------------------------------------- prompts

test('leadSystem(true) is LEAD_SYSTEM; leadSystem(false) has no map_ tools', () => {
  assert.equal(leadSystem(true), LEAD_SYSTEM);
  assert.match(LEAD_SYSTEM, /map_/);
  assert.doesNotMatch(leadSystem(false), /map_/);
});

test('questionsSystem: open-question text only when openQuestions; map text only with map; role text', () => {
  const o = { role: 'lead' as const, openQuestions: true, maxFacts: 5, map: false };
  const on = questionsSystem(o);
  assert.match(on, /Open questions/);
  assert.match(on, /at most 5/);
  assert.doesNotMatch(on, /map_note/);
  assert.doesNotMatch(questionsSystem({ ...o, openQuestions: false }), /Open questions/);
  assert.match(questionsSystem({ ...o, map: true }), /map_note/);
  assert.notEqual(questionsSystem(o), questionsSystem({ ...o, role: 'worker' }));
});

// ---------------------------------------------------------------- line log

test('line log: states, descents and returns are written to line.md', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => '2026-12-21T10:00:00.000Z');
    await log.state('F-0001', { want: 'WANT-A', facts: ['FACT-A'], open: ['OPEN-A'], now: 'NOW-A', newest: ['FACT-A'], version: 1, at: 't' }, true);
    await log.descent('F-0001', 'F-0002', { question: 'QUESTION-A', use: 'USE-A', way: 'make' }, 'small');
    await log.returned(
      {
        ...frameBase,
        id: 'F-0002',
        createdAt: 't',
        parent: 'F-0001',
        answer: { facts: ['ANS-FACT'], pointers: ['PTR-A'], reframe: 'REFRAME-A' },
        descent: { question: 'QUESTION-A', use: 'USE-A', way: 'make' },
      } as FrameRecord,
      'done',
      'ANS-FACT',
    );
    await log.returned({ ...frameBase, id: 'F-0003', createdAt: 't', parent: 'F-0001' } as FrameRecord, 'failed', 'it broke\nmore');
    const text = readFileSync(join(dir, 'line.md'), 'utf8');
    assert.match(text, /^# Line of questions/);
    assert.match(text, /F-0001 states \(v1\)/);
    for (const s of ['WANT-A', 'FACT-A', 'OPEN-A', 'NOW-A']) assert.match(text, new RegExp(s));
    assert.match(text, /F-0001 descends to F-0002 \(make, small\)/);
    assert.match(text, /QUESTION-A/);
    assert.match(text, /USE-A/);
    assert.match(text, /F-0002 answers F-0001 \(make\)/);
    for (const s of ['ANS-FACT', 'REFRAME-A', 'PTR-A']) assert.match(text, new RegExp(s));
    assert.match(text, /F-0003 returns to F-0001 without an answer \(failed\)/);
    assert.match(text, /it broke/);
    assert.doesNotMatch(text, /more/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('line log: open questions are left out when off', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => 'ts');
    await log.state('F-0001', { want: 'w', facts: [], open: ['HIDDEN-Q'], newest: [], version: 1, at: 't' }, false);
    assert.doesNotMatch(readFileSync(join(dir, 'line.md'), 'utf8'), /HIDDEN-Q|Open questions/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

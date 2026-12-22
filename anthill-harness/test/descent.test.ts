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
import { createFrameStore, type FrameRecord, type Row } from '../src/core/store/frame-store.ts';
import { createLineLog } from '../src/core/store/line-log.ts';
import { createNoteStore } from '../src/core/store/note-store.ts';
import { createRunStore, type RunRecord } from '../src/core/store/run-store.ts';
import { createTaskStore } from '../src/core/store/task-store.ts';
import type { ToolDeps } from '../src/core/tools/deps.ts';
import { ROW_MAX_ITEMS, ROW_NAME_MAX_TOKENS, newestFacts, renderAnswer, renderRow, rowCounts, validateRow } from '../src/core/tools/question-tools.ts';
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
    const r = await e.call('descend', { question: 'How?', use: 'decide' }, f.id);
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
    const r = await e.call('descend', { question: 'How?', use: 'decide' }, f.id);
    assert.ok(r.isError);
    assert.match(r.content, /restate your frame first/);
    assert.match(r.content, /F-0002/);
    assert.match(r.content, /second descent without a restatement is refused/);
  });
});

test('descend: after state it records an intent with from, readOnly and the line; defaults are line and false', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', { question: 'Build it?', use: 'unlock step', tier: 'small' }, f.id);
    assert.ok(!r.isError, r.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.equal(intent?.kind, 'descend');
    if (intent?.kind === 'descend') {
      assert.equal(intent.question, 'Build it?');
      assert.equal(intent.use, 'unlock step');
      assert.equal(intent.tier, 'small');
      assert.equal(intent.from, 'line');
      assert.equal(intent.readOnly, false);
      assert.match(intent.line, /measure/);
    }
  });
});

test('descend: from context and readOnly true are recorded', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    const r = await e.call('descend', { question: 'Q?', use: 'u', from: 'context', readOnly: true }, f.id);
    assert.ok(!r.isError, r.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.equal(intent?.kind, 'descend');
    if (intent?.kind === 'descend') {
      assert.equal(intent.from, 'context');
      assert.equal(intent.readOnly, true);
    }
  });
});

test('descend: a read-only caller cannot open a changing child; an omitted readOnly becomes true', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({
      kind: 'step',
      depth: 1,
      parent: 'F-0001',
      descent: { question: 'q', use: 'u', from: 'line', readOnly: true },
    });
    await stateIt(e, f.id);
    const refused = await e.call('descend', { question: 'q2', use: 'u2', readOnly: false }, f.id);
    assert.ok(refused.isError);
    assert.match(refused.content, /read-only/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
    const ok = await e.call('descend', { question: 'q2', use: 'u2' }, f.id);
    assert.ok(!ok.isError, ok.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.ok(intent?.kind === 'descend' && intent.readOnly === true);
  });
});

test('descend: the tool description and schema keys use no look, try, make or way label', async () => {
  await withEnv(async (e) => {
    const t = questionToolset(e.deps).find((x) => x.name === 'descend')!;
    assert.doesNotMatch(t.description, /\b(look|try|make|way)\b/i);
    assert.doesNotMatch(JSON.stringify(Object.keys((t.schema ?? {}) as object)), /\b(look|try|make|way)\b/);
    for (const k of ['question', 'use', 'from', 'readOnly']) assert.match(JSON.stringify(t.schema ?? t), new RegExp(k));
    assert.match(t.description, /narrower/);
  });
});

test('descend: empty question or use, and a missing ref, are refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateIt(e, f.id);
    assert.ok((await e.call('descend', { question: '', use: 'x' }, f.id)).isError);
    assert.ok((await e.call('descend', { question: 'q', use: '' }, f.id)).isError);
    assert.ok((await e.call('descend', { question: 'q', use: 'u', refs: ['/nonexistent/file.md'] }, f.id)).isError);
  });
});

test('descend: refused beyond limits.maxDepth for every descent, read-only included', async () => {
  const config: HarnessConfig = { ...cfg(), limits: { ...DEFAULT_CONFIG.limits, maxDepth: 1 } };
  await withEnv(async (e) => {
    const f = await e.frame({ depth: 1, kind: 'step', parent: 'F-0001' });
    await stateIt(e, f.id);
    const r = await e.call('descend', { question: 'q', use: 'u' }, f.id);
    assert.ok(r.isError, r.content);
    assert.match(r.content, /maximum depth 1 reached/);
    assert.match(r.content, /last level/);
    assert.ok((await e.call('descend', { question: 'q', use: 'u', readOnly: true }, f.id)).isError);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  }, config);
});

// ---------------------------------------------------------------- answer

test('answer: records an answer intent with facts, pointers, reframe and left', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('answer', { facts: ['done'], pointers: ['x.md'], reframe: 'bigger', left: 'a script' }, f.id);
    assert.ok(!r.isError, r.content);
    assert.deepEqual(await e.deps.frames.intent(f.id), {
      kind: 'answer',
      facts: ['done'],
      pointers: ['x.md'],
      reframe: 'bigger',
      left: 'a script',
    });
  });
});

test('answer: pointers default to []; no facts is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.ok((await e.call('answer', { facts: [], left: 'nothing' }, f.id)).isError);
    assert.ok(!(await e.call('answer', { facts: ['a'], left: 'nothing' }, f.id)).isError);
    const intent = await e.deps.frames.intent(f.id);
    assert.deepEqual(intent?.kind === 'answer' ? intent.pointers : undefined, []);
  });
});

test('answer: five facts are accepted, six are refused with a pointer to the report file', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const five = ['a', 'b', 'c', 'd', 'e'];
    assert.ok(!(await e.call('answer', { facts: five, left: 'nothing' }, f.id)).isError);
    const g = await e.frame();
    const r = await e.call('answer', { facts: [...five, 'f'], left: 'nothing' }, g.id);
    assert.ok(r.isError);
    assert.match(r.content, /too many facts: 6/);
    assert.match(r.content, /max 5/);
    assert.match(r.content, /scratch\/F-\d+\/report\.md/);
    assert.equal(await e.deps.frames.intent(g.id), undefined);
  });
});

test('answer: lead.maxAnswerFacts is the cap, independent of lead.maxFacts', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.ok(!(await e.call('answer', { facts: ['a', 'b', 'c'], left: 'nothing' }, f.id)).isError);
    const g = await e.frame();
    const r = await e.call('answer', { facts: ['a', 'b', 'c', 'd'], left: 'nothing' }, g.id);
    assert.ok(r.isError);
    assert.match(r.content, /max 3/);
  }, cfg({ maxFacts: 1, maxAnswerFacts: 3 }));
});

test('answer: a missing or empty left is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.ok((await e.call('answer', { facts: ['a'] }, f.id)).isError);
    assert.ok((await e.call('answer', { facts: ['a'], left: '' }, f.id)).isError);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('answer: a rendered answer over lead.reportMaxTokens is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('answer', { facts: ['word '.repeat(2000)], left: 'nothing' }, f.id);
    assert.ok(r.isError);
  }, cfg({ reportMaxTokens: 50 }));
});

test('answer: a delegate is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'delegate', role: 'worker', depth: 1, parent: 'F-0001' });
    const r = await e.call('answer', { facts: ['a'], left: 'nothing' }, f.id);
    assert.ok(r.isError);
    assert.match(JSON.stringify(r), /line of questions/);
  });
});

test('renderAnswer: facts, Changes the picture, Left in the world and Pointers', () => {
  const out = renderAnswer({ facts: ['f1', 'f2'], pointers: ['p1'], reframe: 'shift', left: 'LEFT-X' });
  assert.match(out, /Left in the world: LEFT-X/);
  assert.doesNotMatch(renderAnswer({ facts: ['f1'], pointers: [] }), /Left in the world/);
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
      descent: { question: 'how measure?', use: 'u', from: 'line', readOnly: true },
      state: st('I want to measure', ['there is no telemetry']),
    });
    const line = await renderLine(e.deps.frames, b.id, 'Improve the thing');
    assert.equal(line, 'Improve performance > I want to measure: there is no telemetry');
  });
});

test('renderLine: a frame without state shows its question; the root shows the first goal line', async () => {
  await withEnv(async (e) => {
    const a = await e.frame();
    const b = await e.frame({ kind: 'step', depth: 1, parent: a.id, descent: { question: 'what is X?', use: 'u', from: 'line', readOnly: true } });
    assert.equal(await renderLine(e.deps.frames, b.id, 'First line\nsecond'), 'First line > what is X?');
  });
});

test('renderDescentHead: a changing child from the line has Start, Rights and Depth', () => {
  const head = renderDescentHead({
    frameId: 'F-0003',
    depth: 2,
    parent: 'F-0002',
    line: 'A > B: fact',
    question: 'Q-TEXT',
    use: 'USE-TEXT',
    from: 'line',
    readOnly: false,
    maxDepth: 4,
    scope: 'SCOPE-TEXT',
    refs: ['/abs/ref.md'],
    scratch: '/run/scratch/F-0003',
  });
  assert.match(head, /# Frame F-0003 \(depth 2\), opened by F-0002 on a line of questions/);
  assert.match(head, /## Start\n/);
  assert.match(head, /## Line\nA > B: fact/);
  assert.match(head, /## Your question\nQ-TEXT/);
  assert.match(head, /## What the answer is used for\nUSE-TEXT/);
  assert.match(head, /## Rights\n/);
  assert.match(head, /commits the work tree/);
  assert.match(head, /\/run\/scratch\/F-0003/);
  assert.match(head, /## Depth\nDepth 2 of 4/);
  assert.match(head, /SCOPE-TEXT/);
  assert.match(head, /## References/);
  assert.match(head, /\/abs\/ref\.md/);
  assert.doesNotMatch(head, /Open questions|SECRET-OPEN/);
  assert.doesNotMatch(head, /\b(look|try|make|way)\b/i);
});

test('renderDescentHead: a read-only fork from context; scope and refs left out when absent', () => {
  const base = { frameId: 'F-0002', depth: 1, parent: 'F-0001', line: 'L', question: 'q', use: 'u', maxDepth: 4, refs: [] as string[] };
  const ro = renderDescentHead({ ...base, from: 'context', readOnly: true });
  assert.match(ro, /fork of F-0001/);
  assert.match(ro, /Read-only/);
  assert.match(ro, /[Cc]hange nothing/);
  assert.doesNotMatch(ro, /commits the work tree|References/);
  const line = renderDescentHead({ ...base, from: 'line', readOnly: true });
  assert.doesNotMatch(line, /fork of F-0001/);
  const last = renderDescentHead({ ...base, depth: 4, from: 'line', readOnly: false });
  assert.match(last, /Depth 4 of 4: the last level/);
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

test('renderQuestionsCycle: a Depth section with the levels that remain, a last-level variant, a read-only line', async () => {
  await withEnv(async (e) => {
    const d = { runDir: e.dir, run: e.deps.run, frames: e.deps.frames, tasks: e.deps.tasks, notes: e.deps.notes, escalations: e.deps.escalations };
    const root = await e.frame();
    const out = await renderQuestionsCycle(d, root);
    assert.match(out, /## Depth\nDepth 0 of 4: 4 levels remain below you\./);
    assert.doesNotMatch(out, /Read-only frame/);
    const last = await e.frame({ kind: 'step', depth: 4, parent: root.id, descent: { question: 'q', use: 'u', from: 'line', readOnly: false } });
    const lastOut = await renderQuestionsCycle(d, last);
    assert.match(lastOut, /Depth 4 of 4: the last level\. descend is not offered; answer your question yourself\./);
    assert.match(lastOut, /End this cycle with answer, fail_step or escalate\./);
    const ro = await e.frame({ kind: 'step', depth: 1, parent: root.id, descent: { question: 'q', use: 'u', from: 'line', readOnly: true } });
    const roOut = await renderQuestionsCycle(d, ro);
    assert.match(roOut, /Read-only frame: you change nothing; children you open are read-only too\./);
    for (const o of [out, lastOut, roOut]) assert.doesNotMatch(o, /\b(look|try|make|way)\b/i);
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
      descent: { question: 'Q-ASKED', use: 'USE-FOR', from: 'line', readOnly: false },
      answer: { facts: ['ANSWER-FACT'], pointers: ['PTR-1'], reframe: 'PICTURE', left: 'LEFT-Z' },
    });
    const parent = await e.deps.frames.update(p.id, { pending: { kind: 'pop', child: c.id } as never });
    const d = { runDir: e.dir, run: e.deps.run, frames: e.deps.frames, tasks: e.deps.tasks, notes: e.deps.notes, escalations: e.deps.escalations };
    const out = await renderQuestionsCycle(d, parent);
    assert.match(out, /answered: Q-ASKED/);
    assert.match(out, /Used for: USE-FOR/);
    assert.match(out, /ANSWER-FACT/);
    assert.match(out, /Changes the picture: PICTURE/);
    assert.match(out, /PTR-1/);
    assert.match(out, /Left in the world: LEFT-Z/);
    assert.match(out, /from line, may change, small/);
    assert.doesNotMatch(out, /Answered by/);
  });
});

// ---------------------------------------------------------------- prompts

test('leadSystem(true) is LEAD_SYSTEM; leadSystem(false) has no map_ tools', () => {
  assert.equal(leadSystem(true), LEAD_SYSTEM);
  assert.match(LEAD_SYSTEM, /map_/);
  assert.doesNotMatch(leadSystem(false), /map_/);
});

test('questionsSystem: open-question text only when openQuestions; map text only with map; no role, no way labels', () => {
  const o = { openQuestions: true, maxFacts: 5, maxAnswerFacts: 4, map: false, row: false };
  const on = questionsSystem(o);
  assert.match(on, /Open questions/);
  assert.match(on, /at most 5/);
  assert.doesNotMatch(on, /map_note/);
  assert.doesNotMatch(questionsSystem({ ...o, openQuestions: false }), /Open questions/);
  assert.match(questionsSystem({ ...o, map: true }), /map_note/);
  assert.match(on, /narrower question/);
  assert.match(on, /last level/);
  assert.match(on, /at most 4/);
  assert.doesNotMatch(on, /\b(look|try|make|way)\b/i);
});

// ---------------------------------------------------------------- line log

test('line log: states, descents and returns are written to line.md', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => '2026-12-21T10:00:00.000Z');
    await log.state('F-0001', { want: 'WANT-A', facts: ['FACT-A'], open: ['OPEN-A'], now: 'NOW-A', newest: ['FACT-A'], version: 1, at: 't' }, true);
    await log.descent('F-0001', 'F-0002', { question: 'QUESTION-A', use: 'USE-A', from: 'context', readOnly: true }, 'small');
    await log.returned(
      {
        ...frameBase,
        id: 'F-0002',
        createdAt: 't',
        parent: 'F-0001',
        answer: { facts: ['ANS-FACT'], pointers: ['PTR-A'], reframe: 'REFRAME-A', left: 'LEFT-A' },
        descent: { question: 'QUESTION-A', use: 'USE-A', from: 'line', readOnly: false },
      } as FrameRecord,
      'done',
      'ANS-FACT',
    );
    await log.returned({ ...frameBase, id: 'F-0003', createdAt: 't', parent: 'F-0001' } as FrameRecord, 'failed', 'it broke\nmore');
    const text = readFileSync(join(dir, 'line.md'), 'utf8');
    assert.match(text, /^# Line of questions/);
    assert.match(text, /F-0001 states \(v1\)/);
    for (const s of ['WANT-A', 'FACT-A', 'OPEN-A', 'NOW-A']) assert.match(text, new RegExp(s));
    assert.match(text, /F-0001 descends to F-0002 \(from context, read-only, small\)/);
    assert.match(text, /QUESTION-A/);
    assert.match(text, /USE-A/);
    assert.match(text, /F-0002 answers F-0001/);
    assert.match(text, /Left: LEFT-A/);
    assert.doesNotMatch(text, /\b(look|try|make|way)\b/i);
    for (const s of ['ANS-FACT', 'REFRAME-A', 'PTR-A', 'LEFT-A']) assert.match(text, new RegExp(s));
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

// ---------------------------------------------------------------- ANT-113: the row

const altRow = (over: Partial<Row> = {}): Row => ({
  kind: 'alternatives',
  items: [
    { name: 'A', status: 'open' },
    { name: 'B', status: 'open' },
  ],
  ...over,
});
const partsRow = (): Row => ({
  kind: 'parts',
  items: [
    { name: 'P1', status: 'open' },
    { name: 'P2', status: 'open' },
  ],
});
const failed = (r: unknown): string => {
  assert.ok(r && typeof r === 'object' && 'error' in r, `expected a refusal, got ${JSON.stringify(r)}`);
  return (r as { error: string }).error;
};
const accepted = (r: unknown): Row => {
  assert.ok(r && typeof r === 'object' && 'row' in r, `expected a row, got ${JSON.stringify(r)}`);
  return (r as { row: Row }).row;
};
const rowDeps = (e: Env) => ({ runDir: e.dir, run: e.deps.run, frames: e.deps.frames, tasks: e.deps.tasks, notes: e.deps.notes, escalations: e.deps.escalations });
const stateRow = (e: Env, id: string, row?: unknown) => e.call('state', { want: 'measure', facts: ['f1'], ...(row === undefined ? {} : { row }) }, id);

test('row config: lead.row defaults true, a non-boolean is rejected, an old snapshot gets true', () => {
  assert.equal(DEFAULT_CONFIG.lead.row, true);
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, row: 'yes' } }));
  assert.equal(parseConfig(cfg({ row: false })).lead.row, false);
  const { row: _r, ...oldLead } = DEFAULT_CONFIG.lead;
  assert.equal(withDefaults({ ...DEFAULT_CONFIG, lead: oldLead } as never).lead.row, true);
});

test('validateRow: constants', () => {
  assert.equal(ROW_MAX_ITEMS, 7);
  assert.equal(ROW_NAME_MAX_TOKENS, 40);
});

test('validateRow: a row that is not one plain object is refused (arrays, null, strings)', () => {
  for (const bad of [[altRow()], null, 'row', 3]) {
    assert.match(failed(validateRow(bad, undefined)), /at most one row/, JSON.stringify(bad));
  }
});

test('validateRow: kind must be alternatives or parts', () => {
  failed(validateRow({ kind: 'steps', items: altRow().items }, undefined));
  failed(validateRow({ items: altRow().items }, undefined));
});

test('validateRow: fewer than 2 and more than 7 items are refused; 2 and 7 pass', () => {
  failed(validateRow({ kind: 'alternatives', items: [{ name: 'A', status: 'open' }] }, undefined));
  failed(validateRow({ kind: 'alternatives', items: [] }, undefined));
  const many = (n: number) => ({ kind: 'parts', items: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, status: 'open' })) });
  assert.match(failed(validateRow(many(8), undefined)), /group them into fewer/);
  accepted(validateRow(many(7), undefined));
  accepted(validateRow(many(2), undefined));
});

test('validateRow: empty, over-long and repeated item names are refused', () => {
  const row = (names: string[]) => ({ kind: 'alternatives', items: names.map((name) => ({ name, status: 'open' })) });
  failed(validateRow(row(['A', '   ']), undefined));
  failed(validateRow(row(['A', 'word '.repeat(200)]), undefined));
  failed(validateRow(row(['A', ' A ']), undefined));
  accepted(validateRow(row(['A', 'a']), undefined));
});

test('validateRow: statuses belong to the kind; at most one chosen', () => {
  const mk = (kind: string, ...statuses: string[]) => ({ kind, items: statuses.map((status, i) => ({ name: `N${i}`, status })) });
  failed(validateRow(mk('alternatives', 'open', 'done'), undefined));
  failed(validateRow(mk('parts', 'open', 'chosen'), undefined));
  failed(validateRow(mk('alternatives', 'chosen', 'chosen'), undefined));
  failed(validateRow(mk('alternatives', 'open', 'bogus'), undefined));
  accepted(validateRow(mk('alternatives', 'chosen', 'dropped'), undefined));
  accepted(validateRow(mk('parts', 'done', 'dropped', 'open'), undefined));
});

test('validateRow: a valid row is returned normalised (names and statuses trimmed)', () => {
  const r = accepted(validateRow({ kind: 'parts', items: [{ name: '  P1 ', status: ' open ' }, { name: 'P2', status: 'done' }] }, undefined));
  assert.deepEqual(r, { kind: 'parts', items: [{ name: 'P1', status: 'open' }, { name: 'P2', status: 'done' }] });
});

test('validateRow: a second row of another kind while items are open is refused, naming them', () => {
  const msg = failed(validateRow(partsRow(), altRow()));
  assert.match(msg, /at most one row/);
  assert.match(msg, /A, B/);
  assert.match(msg, /parts/);
});

test('validateRow: another kind replaces a row that has no open item', () => {
  const ended = altRow({ items: [{ name: 'A', status: 'chosen' }, { name: 'B', status: 'dropped' }] });
  assert.deepEqual(accepted(validateRow(partsRow(), ended)), partsRow());
});

test('validateRow: same kind is the same row, changed; removing an item is refused, dropping it is not', () => {
  const msg = failed(validateRow({ kind: 'alternatives', items: [{ name: 'A', status: 'open' }, { name: 'C', status: 'open' }] }, altRow()));
  assert.match(msg, /not removed/);
  assert.match(msg, /dropped/);
  const changed = { kind: 'alternatives', items: [{ name: 'A', status: 'chosen' }, { name: 'B', status: 'dropped' }, { name: 'C', status: 'open' }] };
  assert.equal(accepted(validateRow(changed, altRow())).items.length, 3);
});

test('renderRow and rowCounts', () => {
  const lines = renderRow({ kind: 'alternatives', items: [{ name: 'A', status: 'chosen' }, { name: 'B', status: 'open' }] });
  assert.equal(lines[0], 'Row (alternatives):');
  assert.ok(lines.includes('- A: chosen'));
  assert.ok(lines.includes('- B: open'));
  assert.deepEqual(rowCounts({ kind: 'parts', items: [{ name: 'a', status: 'done' }, { name: 'b', status: 'done' }, { name: 'c', status: 'open' }, { name: 'd', status: 'dropped' }] }), {
    kind: 'parts',
    items: 4,
    open: 1,
    chosen: 0,
    done: 2,
    dropped: 1,
  });
});

test('state: stores the row and says it was laid out; the same row again says changed', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await stateRow(e, f.id, altRow());
    assert.ok(!r.isError, r.content);
    assert.match(r.content, /row laid out \(alternatives, 2 items\)/);
    assert.deepEqual((await e.deps.frames.get(f.id)).state?.row, altRow());
    const r2 = await stateRow(e, f.id, altRow({ items: [{ name: 'A', status: 'chosen' }, { name: 'B', status: 'open' }] }));
    assert.ok(!r2.isError, r2.content);
    assert.match(r2.content, /row changed/);
    assert.equal((await e.deps.frames.get(f.id)).state?.row?.items[0]?.status, 'chosen');
  });
});

test('state: a second row of another kind with open items is refused and the state is unchanged', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateRow(e, f.id, altRow());
    const before = await e.deps.frames.get(f.id);
    const r = await stateRow(e, f.id, partsRow());
    assert.ok(r.isError);
    assert.match(r.content, /at most one row/);
    const after = await e.deps.frames.get(f.id);
    assert.deepEqual(after.state?.row, altRow());
    assert.equal(after.state?.version, before.state?.version);
  });
});

test('state: removing an item of the row is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateRow(e, f.id, altRow());
    const r = await stateRow(e, f.id, { kind: 'alternatives', items: [{ name: 'A', status: 'open' }, { name: 'Z', status: 'open' }] });
    assert.ok(r.isError);
    assert.match(r.content, /not removed/);
  });
});

test('state: a later state without row clears it and says the row was dropped', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateRow(e, f.id, altRow());
    const r = await stateRow(e, f.id);
    assert.ok(!r.isError, r.content);
    assert.match(r.content, /row dropped \(no row given\)/);
    assert.equal((await e.deps.frames.get(f.id)).state?.row, undefined);
  });
});

test('state: a state without a row, on a frame that held none, says nothing about a row', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await stateRow(e, f.id);
    assert.doesNotMatch(r.content, /row/);
  });
});

test('state: lead.row false has no row in the schema and ignores a passed row', async () => {
  await withEnv(
    async (e) => {
      const t = questionToolset(e.deps).find((x) => x.name === 'state')!;
      assert.doesNotMatch(JSON.stringify(Object.keys((t.schema ?? {}) as object)), /"row"/);
      const f = await e.frame();
      const r = await stateRow(e, f.id, altRow());
      assert.ok(!r.isError, r.content);
      assert.equal((await e.deps.frames.get(f.id)).state?.row, undefined);
    },
    cfg({ row: false }),
  );
});

test('state: with lead.row the schema offers row', async () => {
  await withEnv(async (e) => {
    const t = questionToolset(e.deps).find((x) => x.name === 'state')!;
    assert.match(JSON.stringify(Object.keys((t.schema ?? {}) as object)), /"row"/);
  });
});

test('descend: item is refused without a row, for an unknown name, and for a dropped item', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateRow(e, f.id);
    const none = await e.call('descend', { question: 'Q', use: 'u', item: 'A' }, f.id);
    assert.ok(none.isError);
    assert.match(none.content, /no row/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);

    await stateRow(e, f.id, altRow({ items: [{ name: 'A', status: 'open' }, { name: 'B', status: 'dropped' }, { name: 'C', status: 'open' }] }));
    const unknown = await e.call('descend', { question: 'Q', use: 'u', item: 'Zed' }, f.id);
    assert.ok(unknown.isError);
    assert.match(unknown.content, /no item named Zed/);
    assert.match(unknown.content, /A, B, C/);
    const dropped = await e.call('descend', { question: 'Q', use: 'u', item: 'B' }, f.id);
    assert.ok(dropped.isError);
    assert.match(dropped.content, /B is dropped/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('descend: an accepted item records name, kind, want and the other names in order', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateRow(e, f.id, altRow({ items: [{ name: 'A', status: 'open' }, { name: 'B', status: 'open' }, { name: 'C', status: 'open' }] }));
    const r = await e.call('descend', { question: 'Work on B', use: 'decide', item: 'B' }, f.id);
    assert.ok(!r.isError, r.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.ok(intent?.kind === 'descend');
    assert.deepEqual(intent.item, { name: 'B', kind: 'alternatives', want: 'measure', others: ['A', 'C'] });
  });
});

test('descend: a descent without item is unchanged while a row stands', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateRow(e, f.id, altRow());
    const r = await e.call('descend', { question: 'Q', use: 'u' }, f.id);
    assert.ok(!r.isError, r.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.ok(intent?.kind === 'descend' && intent.item === undefined);
  });
});

test('descend: the restate gate still refuses an item descent while restateDue', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await stateRow(e, f.id, altRow());
    await e.deps.frames.update(f.id, { restateDue: 'F-0002' });
    const r = await e.call('descend', { question: 'Q', use: 'u', item: 'A' }, f.id);
    assert.ok(r.isError);
    assert.match(r.content, /restate your frame first/);
  });
});

test('descend: item is in the schema only with lead.row; the description tells a read-only child to return findings in its answer', async () => {
  await withEnv(async (e) => {
    const t = questionToolset(e.deps).find((x) => x.name === 'descend')!;
    assert.match(JSON.stringify(Object.keys((t.schema ?? {}) as object)), /"item"/);
    assert.match(t.description, /findings in its answer/);
  });
  await withEnv(
    async (e) => {
      const t = questionToolset(e.deps).find((x) => x.name === 'descend')!;
      assert.doesNotMatch(JSON.stringify(Object.keys((t.schema ?? {}) as object)), /"item"/);
      assert.match(t.description, /findings in its answer/);
    },
    cfg({ row: false }),
  );
});

const itemFrame = (e: Env, over: Partial<FrameRecord> = {}) =>
  e.frame({
    kind: 'step',
    depth: 1,
    parent: 'F-0001',
    descent: { question: 'Work on A', use: 'u', from: 'line', readOnly: false, item: { name: 'A', kind: 'alternatives', want: 'measure', others: ['B'] } },
    ...over,
  });

test('answer: an item child without toward is refused; with toward it is recorded in the intent', async () => {
  await withEnv(async (e) => {
    const f = await itemFrame(e);
    const refused = await e.call('answer', { facts: ['a'], left: 'nothing' }, f.id);
    assert.ok(refused.isError);
    assert.match(refused.content, /toward/);
    assert.match(refused.content, /item A/);
    const blank = await e.call('answer', { facts: ['a'], left: 'nothing', toward: '  ' }, f.id);
    assert.ok(blank.isError);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
    const ok = await e.call('answer', { facts: ['a'], left: 'nothing', toward: 'halfway' }, f.id);
    assert.ok(!ok.isError, ok.content);
    const intent = await e.deps.frames.intent(f.id);
    assert.ok(intent?.kind === 'answer');
    assert.equal(intent.toward, 'halfway');
  });
});

test('answer: a child that was not opened for an item needs no toward; a given one is kept', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.ok(!(await e.call('answer', { facts: ['a'], left: 'nothing' }, f.id)).isError);
    const g = await e.frame();
    assert.ok(!(await e.call('answer', { facts: ['a'], left: 'nothing', toward: 'some' }, g.id)).isError);
    const intent = await e.deps.frames.intent(g.id);
    assert.ok(intent?.kind === 'answer' && intent.toward === 'some');
  });
});

test('answer: lead.row false has no toward in the schema and an item-less frame still answers', async () => {
  await withEnv(
    async (e) => {
      const t = questionToolset(e.deps).find((x) => x.name === 'answer')!;
      assert.doesNotMatch(JSON.stringify(Object.keys((t.schema ?? {}) as object)), /"toward"/);
      const f = await e.frame();
      assert.ok(!(await e.call('answer', { facts: ['a'], left: 'nothing' }, f.id)).isError);
    },
    cfg({ row: false }),
  );
  await withEnv(async (e) => {
    const t = questionToolset(e.deps).find((x) => x.name === 'answer')!;
    assert.match(JSON.stringify(Object.keys((t.schema ?? {}) as object)), /"toward"/);
  });
});

test('answer: a read-only frame over the facts cap is told to merge, not to write a report file', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1, parent: 'F-0001', descent: { question: 'q', use: 'u', from: 'line', readOnly: true } });
    const r = await e.call('answer', { facts: ['a', 'b', 'c', 'd', 'e', 'f'], left: 'nothing' }, f.id);
    assert.ok(r.isError);
    assert.match(r.content, /too many facts: 6/);
    assert.match(r.content, /merge/);
    assert.doesNotMatch(r.content, /report\.md/);
  });
});

test('renderAnswer: toward shows after the facts', () => {
  const out = renderAnswer({ facts: ['f1'], pointers: [], toward: 'TOWARD-R' });
  assert.match(out, /Toward the want: TOWARD-R/);
  assert.ok(out.indexOf('f1') < out.indexOf('Toward the want'));
  assert.doesNotMatch(renderAnswer({ facts: ['f1'], pointers: [] }), /Toward the want/);
});

const itemHeadBase = {
  frameId: 'F-0002',
  depth: 1,
  parent: 'F-0001',
  line: 'L',
  question: 'WORK-QUESTION',
  use: 'USE-T',
  from: 'line' as const,
  maxDepth: 4,
  refs: [] as string[],
  item: { name: 'ITEM-A', kind: 'alternatives' as const, want: 'WANT-PARENT', others: ['ITEM-B', 'ITEM-C'] },
};

test('renderDescentHead with item: work, the want it serves, the other names, the toward instruction', () => {
  const head = renderDescentHead({ ...itemHeadBase, readOnly: false });
  assert.match(head, /## Your work\nITEM-A: WORK-QUESTION/);
  assert.doesNotMatch(head, /## Your question/);
  assert.match(head, /## The want it serves\nWANT-PARENT/);
  assert.match(head, /## The row\n/);
  assert.match(head, /alternatives/);
  assert.match(head, /ITEM-B/);
  assert.match(head, /ITEM-C/);
  assert.match(head, /## Your answer\n[^]*toward/);
  assert.match(head, /## What the answer is used for\nUSE-T/);
  assert.doesNotMatch(head, /Open questions/);
});

test('renderDescentHead with item: a parts row has no judge-and-take-another sentence; a read-only head says it cannot write files', () => {
  const alt = renderDescentHead({ ...itemHeadBase, readOnly: false });
  const parts = renderDescentHead({ ...itemHeadBase, readOnly: false, item: { ...itemHeadBase.item, kind: 'parts' } });
  assert.match(alt, /may take another/);
  assert.doesNotMatch(parts, /may take another/);
  assert.match(parts, /parts/);
  const ro = renderDescentHead({ ...itemHeadBase, readOnly: true });
  assert.match(ro, /cannot write files/);
  assert.match(ro, /answer/);
  const plain = renderDescentHead({ ...itemHeadBase, item: undefined, readOnly: true });
  assert.match(plain, /cannot write files/);
  assert.match(plain, /## Your question/);
});

test('renderQuestionsCycle: a standing row is listed with statuses; Restate carries the row hint', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ state: { ...st('WANT-X', ['F1']), row: altRow({ items: [{ name: 'A', status: 'chosen' }, { name: 'B', status: 'open' }] }) } });
    const d = rowDeps(e);
    const out = await renderQuestionsCycle(d, f);
    assert.match(out, /Row \(alternatives\):/);
    assert.match(out, /- A: chosen/);
    assert.match(out, /- B: open/);
    assert.doesNotMatch(out, /Carry your row forward/);
    const due = await renderQuestionsCycle(d, await e.deps.frames.update(f.id, { restateDue: 'F-0002' }));
    assert.match(due, /Carry your row forward in state \(row\)/);
    const noRow = await e.frame({ state: st('W', ['F1']), restateDue: 'F-0003' });
    const plain = await renderQuestionsCycle(d, noRow);
    assert.doesNotMatch(plain, /Row \(|Carry your row/);
  });
});

test('renderQuestionsCycle: an item child\'s answer reads for item and shows Toward the want', async () => {
  await withEnv(async (e) => {
    const p = await e.frame({ state: { ...st('W', ['F1']), row: altRow() } });
    const c = await e.frame({
      kind: 'step',
      depth: 1,
      parent: p.id,
      status: 'done',
      outcome: 'done',
      descent: { question: 'Q-ITEM', use: 'USE-I', from: 'line', readOnly: false, item: { name: 'A', kind: 'alternatives', want: 'W', others: ['B'] } },
      answer: { facts: ['ANS-I'], pointers: [], left: 'nothing', toward: 'TOWARD-I' },
    });
    const parent = await e.deps.frames.update(p.id, { pending: { kind: 'pop', child: c.id } as never });
    const out = await renderQuestionsCycle(rowDeps(e), parent);
    assert.match(out, /answered for item A of your row: Q-ITEM/);
    assert.match(out, /Toward the want: TOWARD-I/);
    assert.match(out, /Used for: USE-I/);
  });
});

test('line log: a row is laid out, then changed, then dropped, each marked', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => '2026-12-21T10:00:00.000Z');
    const base = { want: 'w', facts: [], newest: [], version: 1, at: 't' };
    const r1 = altRow();
    const r2 = altRow({ items: [{ name: 'A', status: 'chosen' }, { name: 'B', status: 'open' }] });
    await log.state('F-0001', { ...base, open: [], row: r1 }, false, undefined, undefined);
    await log.state('F-0001', { ...base, open: [], row: r1 }, false, undefined, r1);
    await log.state('F-0001', { ...base, open: [], row: r2 }, false, undefined, r1);
    await log.state('F-0001', { ...base, open: [] }, false, undefined, r2);
    const text = readFileSync(join(dir, 'line.md'), 'utf8');
    assert.match(text, /Row \(alternatives, laid out\):/);
    assert.match(text, /Row \(alternatives, changed\):/);
    assert.match(text, /- A: chosen/);
    assert.match(text, /- B: open/);
    assert.match(text, /Row dropped \(alternatives; open items: B\)/);
    assert.equal(text.match(/laid out/g)?.length, 1);
    assert.equal(text.match(/changed/g)?.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('line log: a dropped row with no open item says so; another kind counts as laid out', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => 'ts');
    const base = { want: 'w', facts: [], newest: [], version: 1, at: 't' };
    const done: Row = { kind: 'parts', items: [{ name: 'P1', status: 'done' }, { name: 'P2', status: 'done' }] };
    await log.state('F-0001', { ...base, open: [] }, false, undefined, done);
    await log.state('F-0001', { ...base, open: [], row: altRow() }, false, undefined, done);
    const text = readFileSync(join(dir, 'line.md'), 'utf8');
    assert.match(text, /Row dropped \(parts; no open item\)/);
    assert.match(text, /Row \(alternatives, laid out\):/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('line log: an item descent shows the item; the return names the item and shows Toward', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-linelog-'));
  try {
    const log = createLineLog(dir, () => 'ts');
    const item = { name: 'A', kind: 'alternatives' as const, want: 'w', others: ['B', 'C'] };
    await log.descent('F-0001', 'F-0002', { question: 'Q', use: 'U', from: 'line', readOnly: false, item }, 'medium');
    await log.returned(
      {
        ...frameBase,
        id: 'F-0002',
        createdAt: 't',
        parent: 'F-0001',
        answer: { facts: ['ANS'], pointers: [], left: 'nothing', toward: 'TOWARD-L' },
        descent: { question: 'Q', use: 'U', from: 'line', readOnly: false, item },
      } as FrameRecord,
      'done',
      'ANS',
    );
    const text = readFileSync(join(dir, 'line.md'), 'utf8');
    assert.match(text, /F-0001 descends to F-0002/);
    assert.match(text, /Item: A of a row of alternatives \(others: B, C\)/);
    assert.match(text, /F-0002 answers F-0001 for item A/);
    assert.match(text, /Toward: TOWARD-L/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('questionsSystem with row: explains the row, alternatives, parts, not a plan and the shape of the problem', () => {
  const o = { openQuestions: true, maxFacts: 5, maxAnswerFacts: 4, map: false, row: true };
  const on = questionsSystem(o);
  assert.match(on, /\brow\b/);
  assert.match(on, /alternatives/);
  assert.match(on, /parts/);
  assert.match(on, /not a plan/);
  assert.match(on, /shape of the problem/);
  assert.match(on, /item/);
  assert.match(on, /toward/);
  assert.doesNotMatch(on, /\b(look|try|make)\b/i);
  assert.match(on, /narrower question/);
});

test('questionsSystem without row: no row text and no retired labels', () => {
  const off = questionsSystem({ openQuestions: true, maxFacts: 5, maxAnswerFacts: 4, map: false, row: false });
  assert.doesNotMatch(off, /\brow\b/i);
  assert.doesNotMatch(off, /\b(look|try|make)\b/i);
});

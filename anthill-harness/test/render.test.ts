import { TEST_WORKDIR } from './test-workdir.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  renderAutoSummary,
  renderBackgroundHead,
  renderCharter,
  renderCycle,
  renderFreshHead,
  renderFreshResult,
  renderPrefix,
  renderRootHead,
  GOAL_TEXT_CAP_CHARS,
  renderStepHead,
  type RenderDeps,
} from '../src/core/engine/render.ts';
import {
  DELEGATE_NUDGE,
  DELEGATE_SYSTEM,
  FRAME_SYSTEM,
  FRAME_SYSTEM_EAGER,
  HEAD_TURN_SUFFIX,
  HEAD_TURN_SUFFIX_LAZY,
  frameSystem,
  frameSystemLazy,
  headTurnSuffix,
  wrapUp,
} from '../src/core/engine/prompts.ts';
import { createRunStore, type RunRecord } from '../src/core/store/run-store.ts';
import {
  createFrameStore,
  type FrameRecord,
  type PendingInput,
} from '../src/core/store/frame-store.ts';
import { createTaskStore } from '../src/core/store/task-store.ts';
import { createNoteStore } from '../src/core/store/note-store.ts';
import { createEscalationStore } from '../src/core/store/escalation-store.ts';
import { fixedClock } from '../src/core/clock.ts';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';

const runInput: Omit<RunRecord, 'createdAt' | 'updatedAt'> = {
  schema: 1,
  id: '20261220-224000-goal',
  status: 'running',
  phase: 'main',
  workdir: TEST_WORKDIR,
  provider: 'fake',
  input: { kind: 'text', source: 'do it' },
  stack: [],
  config: DEFAULT_CONFIG,
};

const frameInput: Omit<FrameRecord, 'id' | 'createdAt'> = {
  kind: 'root',
  depth: 0,
  tier: 'large',
  status: 'running',
  cycles: 0,
  nudges: 0,
  consecutiveOverflows: 0,
  maxContextTokens: 0,
  requests: 0,
  pending: { kind: 'first' },
};

const taskBase = { summary: 's', description: 'd', acceptance: 'a' };

async function withDeps(
  fn: (d: RenderDeps, dir: string) => Promise<void>,
  input: RunRecord['input'] = { kind: 'text', source: 'do it' },
  config: HarnessConfig = DEFAULT_CONFIG,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-render-'));
  try {
    const clock = fixedClock('2026-12-20T22:40:00.000Z', 1000);
    const run = createRunStore(dir, clock);
    await run.create({ ...runInput, input, config });
    await fn(
      {
        runDir: dir,
        run,
        frames: createFrameStore(dir, clock),
        tasks: createTaskStore(dir, clock),
        notes: createNoteStore(dir, clock),
        escalations: createEscalationStore(dir, clock),
      },
      dir,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Frame with the given pending input and head. */
async function mkFrame(d: RenderDeps, over: Partial<FrameRecord> = {}, head = 'HEAD'): Promise<FrameRecord> {
  return d.frames.create({ ...frameInput, ...over }, head);
}

/** The text of one `## <name>` section of a cycle message (up to the next `## `). */
function section(text: string, name: string): string {
  const start = text.indexOf(`## ${name}`);
  assert.ok(start >= 0, `missing section ${name}`);
  const rest = text.slice(start + 3 + name.length);
  const end = rest.search(/\n## /);
  return end < 0 ? rest : rest.slice(0, end);
}

const lines = (s: string) => s.trimEnd().split('\n');

// ---- charter and heads

test('renderCharter: all sections in order, one criterion and value per line', () => {
  const out = renderCharter({
    intent: 'ship the feature',
    criteria: ['tests pass', 'docs updated'],
    values: ['keep it small'],
    baseline: '3 failing',
    scope: 'src only',
  });
  assert.deepEqual(lines(out), [
    '## Intent',
    'ship the feature',
    '## Success criteria',
    '- tests pass',
    '- docs updated',
    '## Values and judgements',
    '- keep it small',
    '## Baseline',
    '3 failing',
    '## Scope',
    'src only',
  ]);
});

test('renderCharter: Baseline and Scope are omitted when unset', () => {
  const out = renderCharter({ intent: 'i', criteria: ['c'], values: ['v'] });
  assert.ok(!out.includes('## Baseline'));
  assert.ok(!out.includes('## Scope'));
  assert.deepEqual(lines(out), ['## Intent', 'i', '## Success criteria', '- c', '## Values and judgements', '- v']);
});

test('renderBackgroundHead: carries the goal, workdir and run directory; input path only when given', () => {
  const a = renderBackgroundHead({ goal: 'GOAL TEXT', workdir: '/work', runDir: '/run/r1' });
  assert.ok(a.includes('GOAL TEXT'));
  assert.ok(a.includes('/work'));
  assert.ok(a.includes('/run/r1'));
  assert.ok(!a.includes('input.md'));
  const b = renderBackgroundHead({
    goal: 'g',
    workdir: '/work',
    runDir: '/run/r1',
    inputPath: '/run/r1/input.md',
    backgroundMaxTokens: 6000,
  });
  assert.ok(b.includes('/run/r1/input.md'));
});

test('renderRootHead: goal, pinned definition, background and harness line, in order', () => {
  const out = renderRootHead({
    goal: 'THE GOAL',
    charter: 'THE CHARTER',
    background: 'THE BACKGROUND',
    runDir: '/run/r1',
    workdir: '/work',
    frameId: 'F-0002',
    cap: 300000,
  });
  const idx = ['# Goal\n', 'THE GOAL', '# Goal definition (pinned)', 'THE CHARTER', '# Background (distilled)', 'THE BACKGROUND', '# Harness'].map(
    (s) => out.indexOf(s),
  );
  assert.ok(idx.every((i) => i >= 0), JSON.stringify(idx));
  assert.deepEqual([...idx].sort((x, y) => x - y), idx);
  assert.ok(out.includes('Run directory: /run/r1  Workdir: /work'));
  assert.ok(out.includes('Frame: F-0002 (root, depth 0). Context cap per frame: 300000 tokens.'));
});

test('renderStepHead: brief, criteria with the pusher, references and task block', () => {
  const out = renderStepHead({
    frameId: 'F-0003',
    depth: 2,
    parent: 'F-0002',
    brief: 'Implement the parser',
    criteria: 'parser handles empty input',
    refs: ['notes/a.md', 'tasks/T-0001.md'],
    task: { id: 'T-0001', title: 'Parser', path: '/run/tasks/T-0001-parser.md', summary: 'SUM', acceptance: 'ACC' },
  });
  assert.deepEqual(lines(out), [
    '# Step F-0003 (depth 2), pushed by F-0002',
    'Implement the parser',
    '',
    '## Success criteria (set by F-0002)',
    'parser handles empty input',
    '',
    '## References',
    '- notes/a.md',
    '- tasks/T-0001.md',
    '',
    '## Task T-0001: Parser',
    'File: /run/tasks/T-0001-parser.md',
    'Summary: SUM',
    'Acceptance:',
    'ACC',
  ]);
});

test('renderStepHead: References and Task sections are omitted when there are none', () => {
  const out = renderStepHead({ frameId: 'F-0003', depth: 1, parent: 'F-0001', brief: 'b', criteria: 'c', refs: [] });
  assert.ok(out.includes('## Success criteria (set by F-0001)'));
  assert.ok(!out.includes('## References'));
  assert.ok(!out.includes('## Task'));
});

test('renderFreshHead: brief heading, brief; optional sections only when given', () => {
  const bare = renderFreshHead({ brief: 'read the config', refs: [] });
  assert.ok(bare.startsWith('# Fresh handoff brief\nread the config'));
  assert.ok(!bare.includes('## Success criteria'));
  assert.ok(!bare.includes('## First moves'));
  assert.ok(!bare.includes('## References'));
  assert.ok(!bare.includes('## Task'));
  const full = renderFreshHead({
    brief: 'read the config',
    refs: ['/abs/a.ts', '/abs/b.ts'],
    next: 'open a.ts first',
    criteria: 'every key listed',
    task: { id: 'T-0001', title: 'Config', path: '/abs/t.md', summary: 'sum', acceptance: 'acc' },
  });
  assert.ok(full.includes('## Success criteria\nevery key listed'));
  assert.ok(full.includes('## First moves\nopen a.ts first'));
  assert.ok(full.includes('## References'));
  assert.ok(full.includes('- /abs/a.ts'));
  assert.ok(full.includes('- /abs/b.ts'));
  assert.ok(full.includes('## Task T-0001: Config'));
});

test('renderFreshResult: untasked child is the four-line result text', async () => {
  await withDeps(async (d) => {
    const c = await mkFrame(d, {
      kind: 'delegate',
      depth: 2,
      tier: 'small',
      outcome: 'done',
      maxContextTokens: 4321,
      files: ['a.ts', 'b.ts'],
    });
    const out = await renderFreshResult(d.frames, d.runDir, c, 'did the thing');
    assert.deepEqual(lines(out), [
      'handoff F-0001 fresh (small) task none outcome: done; max context 4321',
      'did the thing',
      'files: a.ts, b.ts',
      'transcript events: events.jsonl frame=F-0001',
    ]);
    const n = await mkFrame(d, { kind: 'delegate', tier: 'medium', outcome: 'failed' as never, maxContextTokens: 1 });
    assert.ok(lines(await renderFreshResult(d.frames, d.runDir, n, 's'))[2] === 'files: none');
  });
});

test('renderFreshResult: a tasked child names the task, its criteria and the judge call', async () => {
  await withDeps(async (d) => {
    const c = await mkFrame(d, {
      kind: 'delegate',
      depth: 1,
      tier: 'small',
      outcome: 'done',
      maxContextTokens: 10,
      task: 'T-0001',
      contract: { criteria: 'CRIT-TEXT' },
    });
    const out = await renderFreshResult(d.frames, d.runDir, c, 'sum');
    assert.match(lines(out)[0]!, /^handoff F-0001 fresh \(small\) task T-0001 outcome: done; max context 10/);
    assert.ok(out.includes('Criteria you set:\nCRIT-TEXT'));
    assert.ok(out.includes('Judge it now: judge_step child=F-0001.'));
  });
});

// ---- prefix

test('renderPrefix: ancestors top-down with head and approach, current frame last, no breadcrumbs', async () => {
  await withDeps(async (d) => {
    const root = await mkFrame(d, { next: 'BREADCRUMB-ROOT', contract: undefined }, 'ROOT HEAD');
    await d.frames.setApproach(root.id, 'ROOT APPROACH');
    const step = await mkFrame(d, { kind: 'step', depth: 1, parent: root.id, next: 'BREADCRUMB-STEP' }, 'STEP HEAD');
    await d.frames.setApproach(step.id, 'STEP APPROACH');
    const out = await renderPrefix(d.frames, step);
    assert.ok(out.startsWith('# Stack context'));
    const marks = [
      '## Frame F-0001 (root, depth 0)',
      'ROOT HEAD',
      '### Approach recorded for F-0001',
      'ROOT APPROACH',
      '## Frame F-0002 (step, depth 1) — current',
      'STEP HEAD',
    ].map((s) => out.indexOf(s));
    assert.ok(marks.every((i) => i >= 0), JSON.stringify(marks));
    assert.deepEqual([...marks].sort((x, y) => x - y), marks);
    assert.ok(!out.includes('STEP APPROACH'));
    assert.ok(!out.includes('BREADCRUMB'));
  });
});

test('renderPrefix: a root frame alone has only its own current section', async () => {
  await withDeps(async (d) => {
    const root = await mkFrame(d, {}, 'ROOT HEAD');
    const out = await renderPrefix(d.frames, root);
    assert.ok(out.includes('## Frame F-0001 (root, depth 0) — current'));
    assert.ok(!out.includes('### Approach recorded'));
  });
});

test('renderPrefix: byte-identical on re-render', async () => {
  await withDeps(async (d) => {
    const root = await mkFrame(d, {}, 'ROOT HEAD');
    await d.frames.setApproach(root.id, 'A');
    const step = await mkFrame(d, { kind: 'step', depth: 1, parent: root.id }, 'S');
    assert.equal(await renderPrefix(d.frames, step), await renderPrefix(d.frames, step));
  });
});

// ---- auto-summary

const auto = (over: object = {}) => ({
  reason: 'end_turn' as const,
  maxContextTokens: 1234,
  lastText: 'final words',
  filesTouched: [] as string[],
  ...over,
});

test('renderAutoSummary: header cause per stop reason', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d, { kind: 'step', depth: 1 }, 'Do the thing\nmore detail');
    const head = 'Do the thing\nmore detail';
    const first = (r: object) => lines(renderAutoSummary(f, head, auto(r)))[0];
    assert.equal(
      first({ reason: 'interrupted', budget: 'hard', maxContextTokens: 280000 }),
      'Auto-summary (harness): frame F-0001 stopped: overflow at 280000 tokens.',
    );
    assert.equal(first({ reason: 'max_turns' }), 'Auto-summary (harness): frame F-0001 stopped: max turns.');
    assert.equal(first({ reason: 'end_turn' }), 'Auto-summary (harness): frame F-0001 stopped: no frame tool.');
    assert.equal(first({ reason: 'error' }), 'Auto-summary (harness): frame F-0001 stopped: error.');
  });
});

test('renderAutoSummary: brief, files and the last 800 chars of the last text', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d, {}, 'h');
    const out = lines(
      renderAutoSummary(f, 'Do the thing\nmore detail', auto({ lastText: 'a'.repeat(200) + 'b'.repeat(800), filesTouched: ['x.ts', 'y.ts'] })),
    );
    assert.equal(out[1], 'Brief: Do the thing');
    assert.ok(out[2]!.startsWith('Files written or edited: '));
    assert.ok(out[2]!.includes('x.ts') && out[2]!.includes('y.ts'));
    assert.equal(out[3], 'Last assistant text: ' + 'b'.repeat(800));
    const none = lines(renderAutoSummary(f, 'h', auto()));
    assert.equal(none[2], 'Files written or edited: none');
  });
});

// ---- cycle

const FIRST_SENTENCE = 'None (first cycle).';

test('renderCycle: first cycle of a root frame has every section in order', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d);
    const out = await renderCycle(d, f);
    assert.ok(out.startsWith('# Cycle 1 — frame F-0001'));
    const order = ['## Last step result', '## Plan', '## Tasks', '## Notes', '## Budget', '## Next'].map((s) => out.indexOf(s));
    assert.ok(order.every((i) => i >= 0), JSON.stringify(order));
    assert.deepEqual([...order].sort((x, y) => x - y), order);
    assert.ok(section(out, 'Last step result').includes(FIRST_SENTENCE));
    assert.ok(section(out, 'Plan').includes('No plan yet.'));
    assert.ok(!out.includes('## Awaiting your judgement'));
    assert.ok(out.trimEnd().endsWith('End this cycle with handoff (context inherit), complete_step, fail_step or escalate.'));
  });
});

test('renderCycle: the cycle number is frame.cycles + 1', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d, { cycles: 4, pending: { kind: 'resumed' } });
    assert.ok((await renderCycle(d, f)).startsWith('# Cycle 5 — frame F-0001'));
  });
});

test('renderCycle: byte-identical re-render of the same store content', async () => {
  await withDeps(async (d) => {
    await d.tasks.create({ ...taskBase, title: 'One' }, 'F-0001');
    await d.tasks.create({ ...taskBase, title: 'Two' }, 'F-0001');
    await d.notes.write('Alpha', 'body', 'F-0001');
    await d.run.writeText('plan.md', 'the plan');
    const f = await mkFrame(d, { next: 'go', anchor: { version: 1, contextTokens: 1000 } });
    assert.equal(await renderCycle(d, f), await renderCycle(d, f));
  });
});

test('renderCycle: last-step-result sentences for resumed, nudge and overflow_retry', async () => {
  await withDeps(async (d) => {
    const result = async (pending: PendingInput, extra: Partial<FrameRecord> = {}) => {
      const f = await mkFrame(d, { pending, ...extra });
      return section(await renderCycle(d, f), 'Last step result');
    };
    assert.ok(
      (await result({ kind: 'resumed' })).includes('The run was resumed after an interruption. Check task status before continuing.'),
    );
    const nudge = await result({ kind: 'nudge', reason: 'no_frame_tool' });
    assert.ok(
      nudge.includes(
        'Your last cycle ended without handoff (context inherit), complete_step, fail_step or escalate. End this cycle with one of them.',
      ),
    );
    const toolError = await result({ kind: 'nudge', reason: 'tool_error' });
    assert.ok(toolError.trim().length > 'Last step result'.length);
    assert.notEqual(toolError, nudge);
    assert.ok(!toolError.includes(FIRST_SENTENCE));

    const o = await mkFrame(d, { pending: { kind: 'overflow_retry' } });
    await d.frames.setSummary(o.id, 'AUTO SUMMARY TEXT');
    const overflow = section(await renderCycle(d, o), 'Last step result');
    assert.ok(
      overflow.includes(
        'Your last cycle hit the context limit and was stopped. Auto-summary:\nAUTO SUMMARY TEXT\nDo less per cycle: hand off reading (fresh, small), hand off smaller steps.',
      ),
    );
  });
});

test('renderCycle: answer variant names the escalation, its question line and the answer', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d);
    const e = await d.escalations.create({ frame: f.id, question: 'Which db?\nmore', context: 'c', options: [] });
    await d.escalations.answer(e, 'Postgres');
    const g = await d.frames.update(f.id, { pending: { kind: 'answer', escalation: e } });
    assert.ok(section(await renderCycle(d, g), 'Last step result').includes(`User answer to ${e} (Which db?):\nPostgres`));
  });
});

async function popFixture(d: RenderDeps, childOver: Partial<FrameRecord> = {}, summary = 'CHILD REPORT') {
  const parent = await mkFrame(d, { pending: { kind: 'first' } }, 'ROOT HEAD');
  const child = await mkFrame(
    d,
    {
      kind: 'step',
      depth: 1,
      parent: parent.id,
      status: 'done',
      outcome: 'done',
      maxContextTokens: 5000,
      files: ['a.ts', 'b.ts'],
      contract: { criteria: 'CRITERIA SET', then: 'then' },
      assessment: 'ASSESSMENT TEXT',
      ...childOver,
    },
    'Do the thing\nsecond line',
  );
  await d.frames.setSummary(child.id, summary);
  const p = await d.frames.update(parent.id, { pending: { kind: 'pop', child: child.id } });
  return { parent: p, child };
}

test('renderCycle: pop variant reports outcome, criteria, report, assessment and files', async () => {
  await withDeps(async (d) => {
    const task = await d.tasks.create({ ...taskBase, title: 'T' }, 'F-0001');
    const { parent } = await popFixture(d, { task: task.id });
    const r = section(await renderCycle(d, parent), 'Last step result');
    assert.ok(r.includes(`Step F-0002 (task ${task.id}) outcome: done; max context 5000.`), r);
    assert.ok(r.includes('You pushed it to: Do the thing'));
    assert.ok(r.includes('Criteria you set:\nCRITERIA SET'));
    assert.ok(r.includes('Its report:\nCHILD REPORT'));
    assert.ok(r.includes('Its assessment:\nASSESSMENT TEXT'));
    assert.ok(r.includes('Files: a.ts, b.ts'));
  });
});

test('renderCycle: pop variant without task, assessment or files', async () => {
  await withDeps(async (d) => {
    const { parent } = await popFixture(d, { assessment: undefined, files: undefined });
    const r = section(await renderCycle(d, parent), 'Last step result');
    assert.ok(r.includes('(task none)'));
    assert.ok(r.includes('Its assessment:\nnone (stopped by the harness)'));
    assert.ok(r.includes('Files: none'));
  });
});

test('renderCycle: awaiting-judgement section appears when awaitingVerdict is set and pending is not pop', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d, { pending: { kind: 'nudge', reason: 'no_frame_tool' }, awaitingVerdict: 'F-0007' });
    const out = await renderCycle(d, f);
    assert.ok(
      section(out, 'Awaiting your judgement').includes(
        'Step F-0007 returned and is not judged. Call judge_step before complete_step or a further handoff.',
      ),
    );
    assert.ok(section(out, 'Next').includes('Judge F-0007 first (judge_step).'));
    // ordering: after Last step result, before Plan
    assert.ok(out.indexOf('## Last step result') < out.indexOf('## Awaiting your judgement'));
    assert.ok(out.indexOf('## Awaiting your judgement') < out.indexOf('## Plan'));
  });
});

test('renderCycle: no awaiting-judgement section after a pop, nor when nothing awaits', async () => {
  await withDeps(async (d) => {
    const { parent } = await popFixture(d);
    const p = await d.frames.update(parent.id, { awaitingVerdict: 'F-0002' });
    const out = await renderCycle(d, p);
    assert.ok(!out.includes('## Awaiting your judgement'));
    assert.ok(section(out, 'Next').includes('Judge F-0002 first (judge_step).'));

    const clean = await mkFrame(d, { pending: { kind: 'resumed' } });
    const cleanOut = await renderCycle(d, clean);
    assert.ok(!cleanOut.includes('## Awaiting your judgement'));
    assert.ok(!cleanOut.includes('judge_step'));
  });
});

test('renderCycle: Next carries the breadcrumb', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d, { next: 'read the spec first', pending: { kind: 'resumed' } });
    assert.ok(section(await renderCycle(d, f), 'Next').includes('Your breadcrumb: read the spec first'));
    const none = await mkFrame(d, { pending: { kind: 'resumed' } });
    assert.ok(!(await renderCycle(d, none)).includes('Your breadcrumb'));
  });
});

test('renderCycle: planning hint for a root frame on its first cycle with no tasks', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d);
    const next = section(await renderCycle(d, f), 'Next');
    assert.ok(next.includes('No tasks exist.'));
    assert.ok(next.includes('task_create'));
    assert.ok(next.includes('plan_write'));
    assert.ok(!next.includes('input.md'));
  });
});

test('renderCycle: planning hint names input.md when the input is a file', async () => {
  await withDeps(
    async (d, dir) => {
      const f = await mkFrame(d);
      const next = section(await renderCycle(d, f), 'Next');
      assert.ok(next.includes('No tasks exist.'));
      assert.ok(next.includes('input.md'));
      assert.ok(next.includes(dir));
    },
    { kind: 'file', source: '/some/plan.md' },
  );
});

test('renderCycle: no planning hint once tasks exist, after the first cycle, or for a step frame', async () => {
  await withDeps(async (d) => {
    const later = await mkFrame(d, { pending: { kind: 'resumed' } });
    assert.ok(!(await renderCycle(d, later)).includes('No tasks exist.'));
    const step = await mkFrame(d, { kind: 'step', depth: 1, parent: later.id });
    assert.ok(!(await renderCycle(d, step)).includes('No tasks exist.'));
    await d.tasks.create({ ...taskBase, title: 'One' }, 'F-0001');
    const root = await mkFrame(d);
    assert.ok(!(await renderCycle(d, root)).includes('No tasks exist.'));
  });
});

test('renderCycle: Plan shows plan.md when written', async () => {
  await withDeps(async (d) => {
    await d.run.writeText('plan.md', 'STEP 1 then STEP 2');
    const f = await mkFrame(d);
    const plan = section(await renderCycle(d, f), 'Plan');
    assert.ok(plan.includes('STEP 1 then STEP 2'));
    assert.ok(!plan.includes('No plan yet.'));
  });
});

test('renderCycle: task table has header, separator, rows sorted by order then id, and Counts', async () => {
  await withDeps(async (d) => {
    const a = await d.tasks.create({ ...taskBase, title: 'Alpha', order: 20 }, 'F-0001');
    const b = await d.tasks.create({ ...taskBase, title: 'Bravo', order: 10 }, 'F-0001');
    const c = await d.tasks.create({ ...taskBase, title: 'Charlie', order: 10 }, 'F-0001');
    await d.tasks.update(a.id, { status: 'in-progress' }, 'F-0001');
    await d.tasks.update(c.id, { status: 'done' }, 'F-0001');
    const f = await mkFrame(d);
    const t = section(await renderCycle(d, f), 'Tasks');
    assert.ok(t.includes('| id | status | order | title |'));
    assert.ok(t.includes('|---|'));
    const rows = t.split('\n').filter((l) => /^\| T-\d+ /.test(l));
    assert.equal(rows.length, 3);
    assert.ok(rows[0]!.includes(b.id) && rows[0]!.includes('Bravo'));
    assert.ok(rows[1]!.includes(c.id) && rows[1]!.includes('Charlie'));
    assert.ok(rows[2]!.includes(a.id) && rows[2]!.includes('Alpha'));
    assert.ok(t.includes('Counts: new 1, in-progress 1, blocked 0, done 1, discarded 0'));
    assert.ok(!t.includes('more (task_list)'));
  });
});

test('renderCycle: the task table is capped at 40 rows with a "+N more (task_list)" line', async () => {
  await withDeps(async (d) => {
    for (let i = 0; i < 45; i++) await d.tasks.create({ ...taskBase, title: `Task ${i}`, order: i }, 'F-0001');
    const f = await mkFrame(d);
    const t = section(await renderCycle(d, f), 'Tasks');
    assert.equal(t.split('\n').filter((l) => /^\| T-\d+ /.test(l)).length, 40);
    assert.ok(t.includes('+5 more (task_list)'));
    assert.ok(t.includes('Counts: new 45'));
  });
});

test('renderCycle: a step frame lists its task and the tasks whose parent is its task', async () => {
  await withDeps(async (d) => {
    const main = await d.tasks.create({ ...taskBase, title: 'MainTask' }, 'F-0001');
    const sub = await d.tasks.create({ ...taskBase, title: 'SubTask', parent: main.id }, 'F-0001');
    const other = await d.tasks.create({ ...taskBase, title: 'OtherTask' }, 'F-0001');
    const root = await mkFrame(d);
    const step = await mkFrame(d, { kind: 'step', depth: 1, parent: root.id, task: main.id, pending: { kind: 'first' } });
    const t = section(await renderCycle(d, step), 'Tasks');
    assert.ok(t.includes(main.id) && t.includes(sub.id));
    assert.ok(!t.includes(other.id));
    const noTask = await mkFrame(d, { kind: 'step', depth: 1, parent: root.id, pending: { kind: 'first' } });
    const n = section(await renderCycle(d, noTask), 'Tasks');
    assert.ok(!n.includes(main.id) && !n.includes(sub.id) && !n.includes(other.id));
  });
});

test('renderCycle: notes list path and title; capped at 30 with "+N more"', async () => {
  await withDeps(async (d) => {
    for (let i = 0; i < 32; i++) await d.notes.write(`Note ${String(i).padStart(2, '0')}`, 'body', 'F-0001');
    const idx = await d.notes.index();
    const f = await mkFrame(d);
    const n = section(await renderCycle(d, f), 'Notes');
    assert.ok(n.includes(`- ${idx[0]!.path} — ${idx[0]!.title}`));
    assert.equal(n.split('\n').filter((l) => l.startsWith('- ')).length, 30);
    assert.ok(n.includes('+2 more'));
  });
});

test('renderCycle: Budget line shows anchor tokens and the configured limits', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d, { anchor: { version: 1, contextTokens: 1234 } });
    const b = section(await renderCycle(d, f), 'Budget');
    assert.ok(b.includes('Anchor context 1234 tokens; soft 225000; hard 270000; cap 300000.'), b);
  });
});

// ---- prompts

test('prompts: constants and wrapUp', () => {
  assert.equal(DELEGATE_NUDGE, 'Call report now with what you have.');
  assert.ok(HEAD_TURN_SUFFIX.startsWith('\n'));
  assert.ok(HEAD_TURN_SUFFIX.includes('Approach'));
  assert.ok(HEAD_TURN_SUFFIX.includes('Success check'));
  assert.ok(HEAD_TURN_SUFFIX.includes('After'));
  const w = wrapUp(250000, 300000);
  assert.ok(w.includes('250000'));
  assert.ok(w.includes('300000'));
  assert.ok(w.includes('complete_step'));
  assert.ok(FRAME_SYSTEM.includes('handoff'));
  assert.ok(FRAME_SYSTEM.includes('judge_step'));
  assert.ok(DELEGATE_SYSTEM.includes('report'));
  assert.notEqual(FRAME_SYSTEM, DELEGATE_SYSTEM);
});

test('prompts: FRAME_SYSTEM states the escape hatch, DELEGATE_SYSTEM the blocked rule (ANT-85)', () => {
  assert.ok(FRAME_SYSTEM.includes('escalate'));
  assert.ok(FRAME_SYSTEM.includes('harness lacks a capability'));
  assert.ok(FRAME_SYSTEM.includes('harness bug'));
  assert.ok(FRAME_SYSTEM.includes('environment'));
  assert.ok(FRAME_SYSTEM.includes('tooling'));
  assert.ok(FRAME_SYSTEM.includes('not a blocker'));
  assert.ok(FRAME_SYSTEM.includes('do not work around it'));
  assert.ok(DELEGATE_SYSTEM.includes('blocked'));
  assert.ok(DELEGATE_SYSTEM.includes('do not work around it'));
  assert.ok(DELEGATE_SYSTEM.includes('harness bug'));
});

// ---- step evidence in the pop message (ANT-91)

const evidenceRef = {
  path: 'evidence/F-0002/evidence.md',
  diffFiles: 1,
  checks: 1,
  passed: 1,
  timedOut: 0,
  auto: 'off' as const,
};

test('renderCycle: pop variant appends the evidence file text after Files', async () => {
  await withDeps(async (d, dir) => {
    mkdirSync(join(dir, 'evidence', 'F-0002'), { recursive: true });
    writeFileSync(join(dir, evidenceRef.path), 'Evidence (gathered by the harness):\nEVIDENCE-BODY-MARK\n');
    const { parent } = await popFixture(d, { evidence: evidenceRef });
    const r = section(await renderCycle(d, parent), 'Last step result');
    assert.ok(r.includes('Evidence (gathered by the harness):\nEVIDENCE-BODY-MARK'), r);
    assert.ok(r.indexOf('Files: a.ts, b.ts') < r.indexOf('EVIDENCE-BODY-MARK'), 'evidence follows Files');
    assert.ok(!r.includes('Accepted by the harness'));
  });
});

test('renderCycle: pop variant with a missing evidence file says so', async () => {
  await withDeps(async (d) => {
    const { parent } = await popFixture(d, { evidence: evidenceRef });
    const r = section(await renderCycle(d, parent), 'Last step result');
    assert.ok(r.includes('Evidence: missing (evidence/F-0002/evidence.md)'), r);
  });
});

test('renderCycle: pop variant without evidence adds no evidence text', async () => {
  await withDeps(async (d) => {
    const { parent } = await popFixture(d);
    const r = section(await renderCycle(d, parent), 'Last step result');
    assert.ok(!r.includes('Evidence'), r);
  });
});

test('renderCycle: a harness verdict adds the auto-accept line and no Judge-first line', async () => {
  await withDeps(async (d, dir) => {
    mkdirSync(join(dir, 'evidence', 'F-0002'), { recursive: true });
    writeFileSync(join(dir, evidenceRef.path), 'EVIDENCE-BODY-MARK\n');
    const { parent } = await popFixture(d, {
      evidence: { ...evidenceRef, auto: 'accepted' },
      verdict: { kind: 'accept', reason: 'auto-accept (harness): all 1 checks passed', by: 'harness' },
    });
    const out = await renderCycle(d, parent);
    const r = section(out, 'Last step result');
    assert.ok(r.includes('Accepted by the harness (auto-accept): all 1 checks passed'), r);
    assert.ok(r.includes('No judge_step needed.'), r);
    assert.ok(!out.includes('Judge F-0002 first'), out);
  });
});

test('renderCycle: a model verdict adds no auto-accept line', async () => {
  await withDeps(async (d) => {
    const { parent } = await popFixture(d, { verdict: { kind: 'accept', reason: 'fine' } });
    const r = section(await renderCycle(d, parent), 'Last step result');
    assert.ok(!r.includes('Accepted by the harness'), r);
  });
});

// ---- lazy descent, context display (ANT-92)

const EAGER_CONFIG: HarnessConfig = { ...DEFAULT_CONFIG, descent: { mode: 'eager', pushAtFraction: 0.45, steer: true } };

test('renderCycle: Budget opens with the context use of the frame anchor', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d, { anchor: { version: 1, contextTokens: 30000 } });
    const b = lines(section(await renderCycle(d, f), 'Budget')).filter((l) => l !== '');
    assert.match(b[0]!, /^Context use: 30000 of 300000 tokens \(10(\.0+)?% of the cap\)\.$/);
    assert.ok(b[1]!.startsWith('Anchor context 30000 tokens'), b[1]);
  });
});

test('renderCycle: a step without an anchor shows the parent anchor context', async () => {
  await withDeps(async (d) => {
    const parent = await mkFrame(d, { anchor: { version: 1, contextTokens: 60000 } });
    const step = await mkFrame(d, { kind: 'step', depth: 1, parent: parent.id });
    const b = section(await renderCycle(d, step), 'Budget');
    assert.match(b, /Context use: 60000 of 300000 tokens \(20(\.0+)?% of the cap\)\./);
  });
});

test('renderCycle: lazy descent adds the push threshold line, eager does not', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d, { anchor: { version: 1, contextTokens: 1000 } });
    const b = section(await renderCycle(d, f), 'Budget');
    assert.match(b, /Push threshold: 135000 tokens \(45(\.0+)?% of the cap\)\./);
  });
  await withDeps(
    async (d) => {
      const f = await mkFrame(d, { anchor: { version: 1, contextTokens: 1000 } });
      const b = section(await renderCycle(d, f), 'Budget');
      assert.ok(!b.includes('Push threshold'), b);
      assert.ok(b.includes('Context use: 1000 of 300000 tokens'), b);
    },
    { kind: 'text', source: 'do it' },
    EAGER_CONFIG,
  );
});

test('renderCycle: the push threshold follows descent.pushAtFraction', async () => {
  await withDeps(
    async (d) => {
      const f = await mkFrame(d, { anchor: { version: 1, contextTokens: 1000 } });
      const b = section(await renderCycle(d, f), 'Budget');
      assert.match(b, /Push threshold: 90000 tokens \(30(\.0+)?% of the cap\)\./);
    },
    { kind: 'text', source: 'do it' },
    { ...DEFAULT_CONFIG, descent: { mode: 'lazy', pushAtFraction: 0.3, steer: true } },
  );
});

test('renderCycle: root first cycle with no tasks says to create tasks and work them (lazy), planning step (eager)', async () => {
  await withDeps(async (d) => {
    const f = await mkFrame(d);
    const next = section(await renderCycle(d, f), 'Next');
    assert.ok(next.includes('Create the tasks for the goal (task_create) and write the plan (plan_write), then work them.'), next);
  });
  await withDeps(
    async (d) => {
      const f = await mkFrame(d);
      const next = section(await renderCycle(d, f), 'Next');
      assert.ok(!next.includes('then work them.'), next);
      assert.ok(next.includes('No tasks exist.'), next);
      assert.ok(next.includes('handoff'), next);
    },
    { kind: 'text', source: 'do it' },
    EAGER_CONFIG,
  );
});

test('prompts: lazy system states the objective, the push conditions and the threshold', () => {
  const s = frameSystemLazy(0.45);
  assert.ok(s.includes('cost efficiency with output quality and preserved context'), s);
  assert.ok(s.includes('Delegation has no value in itself'), s);
  assert.ok(s.includes('about 45% of the cap'), s);
  assert.ok(s.includes('handoff'));
  assert.ok(s.includes('judge_step'));
  assert.ok(s.includes('escalate'));
  assert.ok(frameSystemLazy(0.3).includes('about 30% of the cap'));
  assert.ok(!frameSystemLazy(0.3).includes('about 45% of the cap'));
  assert.equal(FRAME_SYSTEM, frameSystemLazy(0.45));
});

test('prompts: eager system keeps plan-and-push and omits the lazy objective', () => {
  assert.ok(FRAME_SYSTEM_EAGER.includes('handoff'));
  assert.ok(FRAME_SYSTEM_EAGER.includes('judge_step'));
  assert.ok(!FRAME_SYSTEM_EAGER.includes('Delegation has no value in itself'));
  assert.notEqual(FRAME_SYSTEM_EAGER, FRAME_SYSTEM);
});

test('prompts: frameSystem and headTurnSuffix select by descent mode', () => {
  const lazy = { mode: 'lazy' as const, pushAtFraction: 0.45 };
  const eager = { mode: 'eager' as const, pushAtFraction: 0.45 };
  assert.equal(frameSystem(lazy), frameSystemLazy(0.45));
  assert.equal(frameSystem({ mode: 'lazy', pushAtFraction: 0.2 }), frameSystemLazy(0.2));
  assert.equal(frameSystem(eager), FRAME_SYSTEM_EAGER);
  assert.equal(headTurnSuffix(lazy), HEAD_TURN_SUFFIX_LAZY);
  assert.equal(headTurnSuffix(eager), HEAD_TURN_SUFFIX);
  assert.notEqual(HEAD_TURN_SUFFIX_LAZY, HEAD_TURN_SUFFIX);
  assert.ok(HEAD_TURN_SUFFIX_LAZY.startsWith('\n'));
});

test('renderRootHead: survey adds a # Survey section between Background and Harness naming the plan path', () => {
  const base = {
    goal: 'THE GOAL',
    charter: 'THE CHARTER',
    background: 'THE BACKGROUND',
    runDir: '/run/r1',
    workdir: '/work',
    frameId: 'F-0001',
    cap: 300000,
  };
  const out = renderRootHead({ ...base, survey: '/run/r1/input.md' });
  const idx = ['# Background (distilled)', 'THE BACKGROUND', '# Survey\n', '# Harness'].map((s) => out.indexOf(s));
  assert.ok(idx.every((i) => i >= 0), JSON.stringify(idx));
  assert.deepEqual([...idx].sort((x, y) => x - y), idx);
  const section = out.slice(idx[2], idx[3]);
  assert.ok(section.includes('/run/r1/input.md'));
  assert.match(section, /[Ss]urvey the project yourself/);
  assert.ok(!renderRootHead(base).includes('# Survey'));
});

test('prompts: both descent texts name handoff, context fresh, tier small and the lean-context use; no push_step or delegate tool', () => {
  for (const sys of [frameSystemLazy(0.45), FRAME_SYSTEM_EAGER]) {
    assert.ok(sys.includes('handoff'), 'handoff');
    assert.ok(sys.includes('fresh'), 'fresh');
    assert.ok(sys.includes('small'), 'small');
    assert.match(sys, /lean/i);
    assert.ok(!sys.includes('push_step'), 'no push_step');
    assert.ok(!/delegate/.test(sys), 'no delegate tool');
  }
  assert.ok(!HEAD_TURN_SUFFIX.includes('push_step'));
  assert.ok(!HEAD_TURN_SUFFIX_LAZY.includes('push_step'));
  assert.ok(!wrapUp(250000, 300000).includes('push_step'));
  assert.ok(wrapUp(250000, 300000).includes('handoff'));
});

test('renderCycle: an untasked step pop ends with the untasked-handoff line', async () => {
  await withDeps(async (d) => {
    const { parent } = await popFixture(d);
    const out = section(await renderCycle(d, parent), 'Last step result');
    assert.ok(out.includes('Untasked handoff: no judge_step needed.'), out);
  });
});

// ---------------------------------------------------------------- goal text in the lead head (ANT-105)

const goalHeadBase = {
  goal: 'THE GOAL LINE',
  charter: 'THE CHARTER',
  background: 'THE BACKGROUND',
  runDir: '/run/r1',
  workdir: '/work',
  frameId: 'F-0001',
  cap: 300000,
};

test('renderRootHead: lead + goalText puts the full text under # Goal, keeping the goal line', () => {
  const out = renderRootHead({ ...goalHeadBase, lead: true, goalText: '# Plan\n\nDo the thing carefully.\n' });
  const goalAt = out.indexOf('# Goal\n');
  const defAt = out.indexOf('# Goal definition (pinned)');
  assert.ok(goalAt >= 0 && defAt > goalAt);
  const goalSection = out.slice(goalAt, defAt);
  assert.ok(goalSection.includes('THE GOAL LINE'));
  assert.ok(goalSection.includes('Do the thing carefully.'));
  assert.ok(!out.includes('[goal truncated'));
});

test('renderRootHead: a goalText over the cap is truncated with a marker naming the length and the full path', () => {
  const text = 'a'.repeat(GOAL_TEXT_CAP_CHARS) + 'TAILTAIL';
  const out = renderRootHead({ ...goalHeadBase, lead: true, goalText: text });
  assert.ok(!out.includes('TAILTAIL'));
  assert.ok(out.includes('a'.repeat(100)));
  assert.match(out, /\[goal truncated: \d+ chars; full text at \/run\/r1\/input\.md\]/);
  const exact = renderRootHead({ ...goalHeadBase, lead: true, goalText: 'b'.repeat(GOAL_TEXT_CAP_CHARS) });
  assert.ok(!exact.includes('[goal truncated'));
});

test('renderRootHead: goalText is ignored for a non-lead root and when absent or empty', () => {
  const plain = renderRootHead(goalHeadBase);
  assert.equal(renderRootHead({ ...goalHeadBase, goalText: 'SECRET BODY' }), plain);
  assert.equal(renderRootHead({ ...goalHeadBase, lead: true }), plain);
  assert.equal(renderRootHead({ ...goalHeadBase, lead: true, goalText: '' }), plain);
  assert.ok(!plain.includes('SECRET BODY'));
});

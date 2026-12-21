import { TEST_WORKDIR } from './test-workdir.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ToolDef, ToolResult } from '../src/core/provider.ts';
import { BREADCRUMB_MAX_TOKENS, applyVerdict, renderCriteria } from '../src/core/tools/frame-tools.ts';
import { delegateToolset, frameToolset } from '../src/core/tools/toolsets.ts';
import type { ToolDeps } from '../src/core/tools/deps.ts';
import { createRunStore, type RunRecord } from '../src/core/store/run-store.ts';
import { createFrameStore, type FrameRecord } from '../src/core/store/frame-store.ts';
import { createTaskStore, type TaskStatus } from '../src/core/store/task-store.ts';
import { createNoteStore } from '../src/core/store/note-store.ts';
import { createEscalationStore } from '../src/core/store/escalation-store.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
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

const frameBase: Omit<FrameRecord, 'id' | 'createdAt'> = {
  kind: 'root',
  depth: 0,
  tier: 'large',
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
  callDelegate(name: string, args: Record<string, unknown>, frameId: string): Promise<ToolResult>;
  frame(over?: Partial<FrameRecord>): Promise<FrameRecord>;
}

async function withEnv(
  fn: (e: Env) => Promise<void>,
  config: HarnessConfig = DEFAULT_CONFIG,
  extra: Partial<ToolDeps> = {},
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-tools-'));
  try {
    const clock = fixedClock('2026-12-20T22:40:00.000Z', 1000);
    const run = createRunStore(dir, clock);
    await run.create({ ...runInput, config });
    const deps: ToolDeps = {
      config,
      run,
      frames: createFrameStore(dir, clock),
      tasks: createTaskStore(dir, clock),
      notes: createNoteStore(dir, clock),
      escalations: createEscalationStore(dir, clock),
      events: createEventLog(dir, clock),
      ...extra,
    };
    const tools = new Map(frameToolset(deps).map((t) => [t.name, t]));
    const delegateTools = new Map(delegateToolset(deps).map((t) => [t.name, t]));
    const invoke = (m: Map<string, ToolDef>) => async (name: string, args: Record<string, unknown>, frameId: string) => {
      const t = m.get(name);
      assert.ok(t, `no tool ${name}`);
      return t.handler(args as never, { runDir: dir, frameId, signal: new AbortController().signal });
    };
    await fn({
      dir,
      deps,
      call: invoke(tools),
      callDelegate: invoke(delegateTools),
      frame: (over = {}) => deps.frames.create({ ...frameBase, ...over }, 'HEAD'),
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const words = (n: number) => 'x'.repeat(n * 4);
const taskArgs = { title: 'Parser', summary: 'sum', description: 'desc', acceptance: 'acc' };

const pushArgs = (over: Record<string, unknown> = {}) => ({
  context: 'inherit',
  brief: 'do the thing',
  criteria: 'it works',
  next: 'read the spec',
  then: 'complete',
  ...over,
});

// ---- toolsets

test('frameToolset: tools in the documented order with the right endsFrame flags', async () => {
  await withEnv(async (e) => {
    const list = frameToolset(e.deps);
    assert.deepEqual(
      list.map((t) => t.name),
      [
        'handoff',
        'complete_step',
        'fail_step',
        'escalate',
        'judge_step',
        'task_create',
        'task_update',
        'task_list',
        'task_show',
        'note',
        'plan_write',
      ],
    );
    assert.deepEqual(
      list.filter((t) => t.endsFrame).map((t) => t.name),
      ['handoff', 'complete_step', 'fail_step', 'escalate'],
    );
  });
});

test('frameToolset: handoff first with endsFrame true and no second tool; delegateToolset is report, note, task_show', async () => {
  await withEnv(async (e) => {
    const list = frameToolset(e.deps);
    assert.equal(list.length, 11);
    assert.equal(list[0]!.name, 'handoff');
    assert.equal(list[0]!.endsFrame, true);
    assert.ok(!list.some((t) => t.name === 'push_step' || t.name === 'delegate'));
    const del = delegateToolset(e.deps);
    assert.deepEqual(
      del.map((t) => t.name),
      ['report', 'note', 'task_show'],
    );
    assert.equal(del[0]!.endsFrame, true);
    assert.ok(!del.some((t) => t.name === 'handoff'), 'no nested handoff');
  });
});

test('BREADCRUMB_MAX_TOKENS is 400', () => {
  assert.equal(BREADCRUMB_MAX_TOKENS, 400);
});

// ---- handoff (context inherit)

test('handoff inherit: records a push intent and returns recorded', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('handoff', pushArgs(), f.id);
    assert.equal(r.isError, undefined);
    assert.equal(r.content, 'recorded');
    assert.deepEqual(await e.deps.frames.intent(f.id), {
      kind: 'push',
      brief: 'do the thing',
      criteria: 'it works',
      next: 'read the spec',
      then: 'complete',
      refs: [],
    });
  });
});

test('handoff inherit: task and existing refs (relative to the run dir, or absolute) are recorded', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const t = await e.deps.tasks.create(taskArgs, f.id);
    writeFileSync(join(e.dir, 'ref.md'), 'x');
    const abs = join(e.dir, 'abs.md');
    writeFileSync(abs, 'x');
    const r = await e.call('handoff', pushArgs({ task: t.id, refs: ['ref.md', abs] }), f.id);
    assert.equal(r.content, 'recorded');
    const i = await e.deps.frames.intent(f.id);
    assert.ok(i && i.kind === 'push');
    assert.equal(i.task, t.id);
    assert.deepEqual(i.refs, ['ref.md', abs]);
  });
});

test('handoff inherit: a ref that does not exist is an error and records no intent', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('handoff', pushArgs({ refs: ['missing/nope.md'] }), f.id);
    assert.equal(r.isError, true);
    assert.match(r.content, /refs not found: .*nope\.md/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('handoff inherit: unknown task and done task are errors', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const unknown = await e.call('handoff', pushArgs({ task: 'T-0099' }), f.id);
    assert.equal(unknown.isError, true);
    assert.equal(unknown.content, 'unknown task: T-0099');
    const t = await e.deps.tasks.create(taskArgs, f.id);
    await e.deps.tasks.update(t.id, { status: 'done' }, f.id);
    const done = await e.call('handoff', pushArgs({ task: t.id }), f.id);
    assert.equal(done.isError, true);
    assert.equal(done.content, `task ${t.id} is already done`);
  });
});

test('handoff inherit: text caps name the label, tokens and max', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const brief = await e.call('handoff', pushArgs({ brief: words(3001) }), f.id);
    assert.equal(brief.isError, true);
    assert.equal(brief.content, 'brief too long: 3001 tokens, max 3000');
    const criteria = await e.call('handoff', pushArgs({ criteria: words(3001) }), f.id);
    assert.equal(criteria.content, 'criteria too long: 3001 tokens, max 3000');
    const next = await e.call('handoff', pushArgs({ next: words(401) }), f.id);
    assert.equal(next.content, 'next too long: 401 tokens, max 400');
    const then = await e.call('handoff', pushArgs({ then: words(401) }), f.id);
    assert.equal(then.content, 'then too long: 401 tokens, max 400');
    assert.equal(await e.deps.frames.intent(f.id), undefined);
    const exact = await e.call('handoff', pushArgs({ next: words(400) }), f.id);
    assert.equal(exact.content, 'recorded');
  });
});

test('handoff inherit: refused at maximum depth', async () => {
  await withEnv(async (e) => {
    const max = e.deps.config.limits.maxDepth;
    const f = await e.frame({ kind: 'step', depth: max });
    const r = await e.call('handoff', pushArgs(), f.id);
    assert.equal(r.isError, true);
    assert.equal(r.content, `maximum depth ${max} reached; complete_step or fail_step`);
    const ok = await e.frame({ kind: 'step', depth: max - 1 });
    assert.equal((await e.call('handoff', pushArgs(), ok.id)).content, 'recorded');
  });
});

test('handoff inherit: refused when the frame anchor is at or above the soft threshold', async () => {
  await withEnv(async (e) => {
    const soft = Math.floor(e.deps.config.budget.cap * e.deps.config.budget.softRatio);
    const big = await e.frame({ anchor: { version: 1, contextTokens: soft } });
    const r = await e.call('handoff', pushArgs(), big.id);
    assert.equal(r.isError, true);
    assert.equal(r.content, 'frame anchor too large; complete_step or fail_step');
    const small = await e.frame({ anchor: { version: 1, contextTokens: soft - 1 } });
    assert.equal((await e.call('handoff', pushArgs(), small.id)).content, 'recorded');
  });
});

test('handoff inherit: delegate frames cannot push', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'delegate', depth: 1 });
    const r = await e.call('handoff', pushArgs(), f.id);
    assert.equal(r.isError, true);
    assert.equal(r.content, 'fresh children cannot hand off');
  });
});

test('handoff: the background frame cannot hand off work (inherit or tasked), only a fresh untasked read', async () => {
  await withEnv(async (e) => {
    const bg = await e.frame({ kind: 'background', depth: 0 });
    const r = await e.call('handoff', pushArgs(), bg.id);
    assert.equal(r.isError, true);
    assert.match(String(r.content), /background frame surveys and writes the charter/);
  });
});

// ---- verdict gate

test('verdict gate: handoff and complete_step are refused while a step awaits judgement', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ awaitingVerdict: 'F-0002' });
    const push = await e.call('handoff', pushArgs(), f.id);
    assert.equal(push.isError, true);
    assert.equal(push.content, 'judge step F-0002 first (judge_step)');
    const complete = await e.call('complete_step', { outcome: 'done', summary: 's', assessment: 'a' }, f.id);
    assert.equal(complete.isError, true);
    assert.equal(complete.content, 'judge step F-0002 first (judge_step)');
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('verdict gate: fail_step and escalate pass through', async () => {
  await withEnv(async (e) => {
    const a = await e.frame({ awaitingVerdict: 'F-0009' });
    assert.equal((await e.call('fail_step', { reason: 'giving up' }, a.id)).content, 'recorded');
    const b = await e.frame({ awaitingVerdict: 'F-0009' });
    const r = await e.call('escalate', { question: 'q?', context: 'c' }, b.id);
    assert.equal(r.isError, undefined);
    assert.equal(r.content, 'recorded');
  });
});

// ---- complete_step

test('complete_step: a root frame completes done with an assessment', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call(
      'complete_step',
      { outcome: 'done', summary: 'all done', files: ['a.ts'], assessment: 'met: all' },
      f.id,
    );
    assert.equal(r.content, 'recorded');
    assert.deepEqual(await e.deps.frames.intent(f.id), {
      kind: 'complete',
      outcome: 'done',
      summary: 'all done',
      files: ['a.ts'],
      assessment: 'met: all',
    });
  });
});

test('complete_step: files default to an empty list', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1 });
    await e.call('complete_step', { outcome: 'partial', summary: 's', assessment: 'a' }, f.id);
    const i = await e.deps.frames.intent(f.id);
    assert.ok(i && i.kind === 'complete');
    assert.deepEqual(i.files, []);
    assert.equal(i.outcome, 'partial');
  });
});

test('complete_step: root and step frames require an assessment', async () => {
  await withEnv(async (e) => {
    for (const over of [{}, { kind: 'step' as const, depth: 1 }]) {
      const f = await e.frame(over);
      const r = await e.call('complete_step', { outcome: 'done', summary: 's' }, f.id);
      assert.equal(r.isError, true);
      assert.match(r.content, /^assessment required: /);
      assert.equal(await e.deps.frames.intent(f.id), undefined);
    }
  });
});

test('complete_step: the root frame only accepts outcome done', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    for (const outcome of ['partial', 'blocked']) {
      const r = await e.call('complete_step', { outcome, summary: 's', assessment: 'a' }, f.id);
      assert.equal(r.isError, true);
      assert.match(r.content, /root frame: use fail_step/);
    }
  });
});

test('complete_step: text caps for summary and assessment', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1 });
    const s = await e.call('complete_step', { outcome: 'done', summary: words(1501), assessment: 'a' }, f.id);
    assert.equal(s.isError, true);
    assert.equal(s.content, 'summary too long: 1501 tokens, max 1500');
    const a = await e.call('complete_step', { outcome: 'done', summary: 's', assessment: words(1501) }, f.id);
    assert.equal(a.isError, true);
    assert.equal(a.content, 'assessment too long: 1501 tokens, max 1500');
  });
});

const charter = { intent: 'build it', criteria: ['it builds'], values: ['small'] };

test('complete_step: the background frame needs a charter with a criterion and next', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'background' });
    const none = await e.call('complete_step', { outcome: 'done', summary: 's', next: 'n' }, f.id);
    assert.equal(none.isError, true);
    assert.equal(none.content, 'background frame: charter with at least one success criterion required');
    const empty = await e.call(
      'complete_step',
      { outcome: 'done', summary: 's', next: 'n', charter: { ...charter, criteria: [] } },
      f.id,
    );
    assert.equal(empty.content, 'background frame: charter with at least one success criterion required');
    const noNext = await e.call('complete_step', { outcome: 'done', summary: 's', charter }, f.id);
    assert.equal(noNext.isError, true);
    assert.match(noNext.content, /^background frame: .*next/);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('complete_step: the background frame records charter and next; assessment is not required', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'background' });
    const r = await e.call(
      'complete_step',
      { outcome: 'done', summary: 'bg', files: [], charter: { ...charter, baseline: 'b', scope: 's' }, next: 'plan first' },
      f.id,
    );
    assert.equal(r.content, 'recorded');
    const i = await e.deps.frames.intent(f.id);
    assert.ok(i && i.kind === 'complete');
    assert.deepEqual(i.charter, { ...charter, baseline: 'b', scope: 's' });
    assert.equal(i.next, 'plan first');
  });
});

test('complete_step: a charter over the plan cap is refused', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'background' });
    const r = await e.call(
      'complete_step',
      { outcome: 'done', summary: 's', next: 'n', charter: { ...charter, intent: words(3100) } },
      f.id,
    );
    assert.equal(r.isError, true);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('complete_step: charter and next are only for the background frame', async () => {
  await withEnv(async (e) => {
    for (const over of [{}, { kind: 'step' as const, depth: 1 }]) {
      const f = await e.frame(over);
      const withCharter = await e.call(
        'complete_step',
        { outcome: 'done', summary: 's', assessment: 'a', charter },
        f.id,
      );
      assert.equal(withCharter.isError, true);
      assert.equal(withCharter.content, 'charter and next are only for the background frame');
      const withNext = await e.call('complete_step', { outcome: 'done', summary: 's', assessment: 'a', next: 'n' }, f.id);
      assert.equal(withNext.content, 'charter and next are only for the background frame');
    }
  });
});

// ---- fail_step and escalate

test('fail_step: records a fail intent; the reason is capped', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const long = await e.call('fail_step', { reason: words(1501) }, f.id);
    assert.equal(long.isError, true);
    assert.equal(long.content, 'reason too long: 1501 tokens, max 1500');
    const r = await e.call('fail_step', { reason: 'blocked by X' }, f.id);
    assert.equal(r.content, 'recorded');
    assert.deepEqual(await e.deps.frames.intent(f.id), { kind: 'fail', reason: 'blocked by X' });
  });
});

test('escalate: creates E-0001 and records an escalate intent', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call(
      'escalate',
      { question: 'Which db?', context: 'need to choose', options: ['pg', 'sqlite'] },
      f.id,
    );
    assert.equal(r.content, 'recorded');
    assert.deepEqual(await e.deps.frames.intent(f.id), { kind: 'escalate', escalation: 'E-0001' });
    const esc = await e.deps.escalations.get('E-0001');
    assert.equal(esc.frame, f.id);
    assert.equal(esc.question, 'Which db?');
    assert.equal(esc.context, 'need to choose');
    assert.deepEqual(esc.options, ['pg', 'sqlite']);
    assert.equal(esc.status, 'open');
  });
});

test('escalate: options default to an empty list', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('escalate', { question: 'q', context: 'c' }, f.id);
    assert.deepEqual((await e.deps.escalations.get('E-0001')).options, []);
  });
});

// ---- judge_step

/** Parent awaiting a verdict on a child step, optionally linked to a task. */
async function judgeFixture(
  e: Env,
  opts: { outcome?: 'done' | 'partial' | 'blocked'; status?: TaskStatus; linked?: boolean } = {},
) {
  const parent = await e.frame();
  const task = await e.deps.tasks.create(taskArgs, parent.id);
  if (opts.status && opts.status !== 'new') await e.deps.tasks.update(task.id, { status: opts.status }, parent.id);
  const child = await e.frame({
    kind: 'step',
    depth: 1,
    parent: parent.id,
    status: 'done',
    outcome: opts.outcome ?? 'done',
    task: opts.linked === false ? undefined : task.id,
  });
  await e.deps.frames.update(parent.id, { awaitingVerdict: child.id });
  return { parent, child, task };
}

test('judge_step accept with outcome done: task done, verdict set, gate cleared', async () => {
  await withEnv(async (e) => {
    const { parent, child, task } = await judgeFixture(e, { status: 'in-progress' });
    const r = await e.call('judge_step', { child: child.id, verdict: 'accept', reason: 'meets criteria' }, parent.id);
    assert.equal(r.isError, undefined);
    assert.equal(r.content, `${task.id} done`);
    assert.equal((await e.deps.tasks.get(task.id)).status, 'done');
    assert.deepEqual((await e.deps.frames.get(child.id)).verdict, { kind: 'accept', reason: 'meets criteria' });
    assert.equal((await e.deps.frames.get(parent.id)).awaitingVerdict, undefined);
    assert.equal((await e.deps.events.read({ types: ['judge'] })).length, 1);
    assert.ok((await e.deps.events.read({ types: ['task'] })).length >= 1);
    assert.equal((await e.call('handoff', pushArgs(), parent.id)).content, 'recorded');
  });
});

test('judge_step accept with a non-done outcome: status unchanged, Log records the acceptance', async () => {
  await withEnv(async (e) => {
    const { parent, child, task } = await judgeFixture(e, { outcome: 'partial', status: 'in-progress' });
    const before = (await e.deps.events.read({ types: ['task'] })).length;
    const r = await e.call(
      'judge_step',
      { child: child.id, verdict: 'accept', reason: 'good enough\nsecond line' },
      parent.id,
    );
    assert.equal(r.content, `${task.id} in-progress`);
    const t = await e.deps.tasks.get(task.id);
    assert.equal(t.status, 'in-progress');
    assert.ok(t.log.some((l) => l.includes('accepted partial: good enough')));
    assert.ok(!t.log.some((l) => l.includes('second line')));
    assert.equal((await e.deps.events.read({ types: ['task'] })).length, before);
  });
});

test('judge_step rework: task in-progress, Log records the first line', async () => {
  await withEnv(async (e) => {
    const { parent, child, task } = await judgeFixture(e, { status: 'blocked' });
    const r = await e.call('judge_step', { child: child.id, verdict: 'rework', reason: 'close\nfix the tests' }, parent.id);
    assert.equal(r.content, `${task.id} in-progress`);
    const t = await e.deps.tasks.get(task.id);
    assert.equal(t.status, 'in-progress');
    assert.ok(t.log.some((l) => l.includes('rework: close')));
    assert.ok(!t.log.some((l) => l.includes('fix the tests')));
    assert.deepEqual((await e.deps.frames.get(child.id)).verdict, { kind: 'rework', reason: 'close\nfix the tests' });
  });
});

test('judge_step reject: task blocked, Log records the rejection', async () => {
  await withEnv(async (e) => {
    const { parent, child, task } = await judgeFixture(e, { status: 'in-progress' });
    const r = await e.call('judge_step', { child: child.id, verdict: 'reject', reason: 'wrong approach' }, parent.id);
    assert.equal(r.content, `${task.id} blocked`);
    const t = await e.deps.tasks.get(task.id);
    assert.equal(t.status, 'blocked');
    assert.ok(t.log.some((l) => l.includes('rejected: wrong approach')));
  });
});

test('judge_step with no linked task returns recorded and still sets the verdict', async () => {
  await withEnv(async (e) => {
    const { parent, child } = await judgeFixture(e, { linked: false });
    const r = await e.call('judge_step', { child: child.id, verdict: 'accept', reason: 'fine' }, parent.id);
    assert.equal(r.content, 'recorded');
    assert.deepEqual((await e.deps.frames.get(child.id)).verdict, { kind: 'accept', reason: 'fine' });
    assert.equal((await e.deps.frames.get(parent.id)).awaitingVerdict, undefined);
  });
});

test('judge_step: nothing awaiting is an error', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('judge_step', { child: 'F-0002', verdict: 'accept', reason: 'r' }, f.id);
    assert.equal(r.isError, true);
    assert.equal(r.content, 'no step is awaiting judgement');
  });
});

test('judge_step: the wrong child is an error and changes nothing', async () => {
  await withEnv(async (e) => {
    const { parent, child, task } = await judgeFixture(e, { status: 'in-progress' });
    const r = await e.call('judge_step', { child: 'F-0099', verdict: 'accept', reason: 'r' }, parent.id);
    assert.equal(r.isError, true);
    assert.match(r.content, /^wrong child: /);
    assert.equal((await e.deps.frames.get(parent.id)).awaitingVerdict, child.id);
    assert.equal((await e.deps.tasks.get(task.id)).status, 'in-progress');
  });
});

test('judge_step: the reason is capped', async () => {
  await withEnv(async (e) => {
    const { parent, child } = await judgeFixture(e);
    const r = await e.call('judge_step', { child: child.id, verdict: 'accept', reason: words(1501) }, parent.id);
    assert.equal(r.isError, true);
    assert.equal(r.content, 'reason too long: 1501 tokens, max 1500');
  });
});

// ---- task tools

test('task_create: creates a task and returns its id and absolute path', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('task_create', { ...taskArgs, priority: 'high', order: 5 }, f.id);
    assert.equal(r.isError, undefined);
    const p = await e.deps.tasks.path('T-0001');
    assert.equal(r.content, `T-0001 ${p}`);
    assert.ok(existsSync(p));
    const t = await e.deps.tasks.get('T-0001');
    assert.equal(t.title, 'Parser');
    assert.equal(t.priority, 'high');
    assert.equal(t.order, 5);
  });
});

test('task_create: a parent can be given', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('task_create', taskArgs, f.id);
    await e.call('task_create', { ...taskArgs, title: 'Child', parent: 'T-0001' }, f.id);
    assert.equal((await e.deps.tasks.get('T-0002')).parent, 'T-0001');
  });
});

test('task_update: returns the one-line status and appends evidence and log', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1 });
    await e.call('task_create', taskArgs, f.id);
    const r = await e.call('task_update', { id: 'T-0001', priority: 'low', evidence: 'ran tests', log: 'started' }, f.id);
    const t = await e.deps.tasks.get('T-0001');
    assert.equal(r.content, `${t.id} ${t.status} (${t.priority}, order ${t.order}) — ${t.title}`);
    assert.equal(t.priority, 'low');
    assert.ok(t.evidence.includes('ran tests'));
    assert.ok(t.log.some((l) => l.includes('started')));
  });
});

test('task_update: moving to in-progress records the calling frame on the task', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'step', depth: 1 });
    await e.call('task_create', taskArgs, f.id);
    const r = await e.call('task_update', { id: 'T-0001', status: 'in-progress' }, f.id);
    assert.match(r.content, /^T-0001 in-progress /);
    assert.equal((await e.deps.tasks.get('T-0001')).frame, f.id);
  });
});

test('task_update: a step cannot set a task done (its parent accepts it); the root can', async () => {
  await withEnv(async (e) => {
    const root = await e.frame();
    const step = await e.frame({ kind: 'step', depth: 1 });
    await e.call('task_create', taskArgs, root.id);
    const r = await e.call('task_update', { id: 'T-0001', status: 'done', evidence: 'tests pass' }, step.id);
    assert.equal(r.isError, true);
    assert.match(r.content, /judge_step/);
    const t = await e.deps.tasks.get('T-0001');
    assert.notEqual(t.status, 'done');
    assert.ok(!t.evidence.includes('tests pass'));
    assert.match((await e.call('task_update', { id: 'T-0001', status: 'done' }, root.id)).content, /^T-0001 done /);
  });
});

test('task_update: an unknown task is an error result', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('task_update', { id: 'T-0099', status: 'done' }, f.id);
    assert.equal(r.isError, true);
    assert.ok(r.content.startsWith('task_update: ') || r.content.includes('T-0099'), r.content);
  });
});

test('task_list: No tasks. when empty; rows are id | status | priority | order | title', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    assert.equal((await e.call('task_list', {}, f.id)).content.trim(), 'No tasks.');
    await e.call('task_create', { ...taskArgs, order: 3 }, f.id);
    const out = (await e.call('task_list', {}, f.id)).content;
    assert.ok(out.split('\n').includes('T-0001 | new | normal | 3 | Parser'), out);
  });
});

test('task_list: filters by status and parent', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('task_create', { ...taskArgs, title: 'Main' }, f.id);
    await e.call('task_create', { ...taskArgs, title: 'Sub', parent: 'T-0001' }, f.id);
    await e.call('task_update', { id: 'T-0002', status: 'done' }, f.id);
    const done = (await e.call('task_list', { status: ['done'] }, f.id)).content;
    assert.ok(done.includes('Sub') && !done.includes('Main'));
    const kids = (await e.call('task_list', { parent: 'T-0001' }, f.id)).content;
    assert.ok(kids.includes('Sub') && !kids.includes('Main'));
  });
});

test('task_list: at most 100 rows, then +N more', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    for (let i = 0; i < 105; i++) await e.deps.tasks.create({ ...taskArgs, title: `Task ${i}`, order: i }, f.id);
    const out = (await e.call('task_list', {}, f.id)).content;
    assert.equal(out.split('\n').filter((l) => /^T-\d+ \|/.test(l)).length, 100);
    assert.ok(out.includes('+5 more'));
  });
});

test('task_show: returns the task file text', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('task_create', { ...taskArgs, description: 'DESCRIPTION BODY' }, f.id);
    const r = await e.call('task_show', { id: 'T-0001' }, f.id);
    assert.equal(r.isError, undefined);
    assert.ok(r.content.includes('Parser'));
    assert.ok(r.content.includes('DESCRIPTION BODY'));
  });
});

test('task_show: large text goes through the output guard (spilled with a marker)', async () => {
  const cfg: HarnessConfig = {
    ...DEFAULT_CONFIG,
    budget: { ...DEFAULT_CONFIG.budget, maxToolResultTokens: 100, spillPreviewTokens: 10 },
  };
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('task_create', { ...taskArgs, description: 'long '.repeat(500) }, f.id);
    const r = await e.call('task_show', { id: 'T-0001' }, f.id);
    assert.match(r.content, /\[output truncated: \d+ chars; full text at .+\]/);
    assert.equal(readdirSync(join(e.dir, 'spill')).length, 1);
  }, cfg);
});

test('task_show: an unknown task is an error result naming the id', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('task_show', { id: 'T-0099' }, f.id);
    assert.equal(r.isError, true);
    assert.match(r.content, /T-0099|task not found/);
  });
});

// ---- note, plan, report

test('note: upserts a note and returns its path', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('note', { title: 'Findings', body: 'first' }, f.id);
    assert.equal(r.isError, undefined);
    const idx = await e.deps.notes.index();
    assert.equal(idx.length, 1);
    assert.ok(r.content.includes(idx[0]!.path));
    await e.call('note', { title: 'Findings', body: 'second' }, f.id);
    assert.equal((await e.deps.notes.index()).length, 1);
  });
});

test('plan_write: overwrites plan.md and emits a plan_write event', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('plan_write', { text: 'PLAN ONE' }, f.id);
    assert.equal(r.isError, undefined);
    assert.equal(await e.deps.run.readText('plan.md'), 'PLAN ONE');
    await e.call('plan_write', { text: 'PLAN TWO' }, f.id);
    assert.equal(await e.deps.run.readText('plan.md'), 'PLAN TWO');
    assert.equal((await e.deps.events.read({ types: ['plan_write'] })).length, 2);
  });
});

test('plan_write: text over the plan cap is refused and leaves plan.md alone', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('plan_write', { text: 'KEEP' }, f.id);
    const r = await e.call('plan_write', { text: words(3001) }, f.id);
    assert.equal(r.isError, true);
    assert.equal(await e.deps.run.readText('plan.md'), 'KEEP');
  });
});

test('report: a delegate frame records a report intent', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'delegate', depth: 1 });
    const r = await e.callDelegate('report', { outcome: 'partial', summary: 'half done', files: ['x.ts'] }, f.id);
    assert.equal(r.isError, undefined);
    assert.deepEqual(await e.deps.frames.intent(f.id), {
      kind: 'report',
      outcome: 'partial',
      summary: 'half done',
      files: ['x.ts'],
    });
  });
});

test('report: files default to an empty list and the summary is capped', async () => {
  await withEnv(async (e) => {
    const f = await e.frame({ kind: 'delegate', depth: 1 });
    const long = await e.callDelegate('report', { outcome: 'done', summary: words(1501) }, f.id);
    assert.equal(long.isError, true);
    assert.equal(await e.deps.frames.intent(f.id), undefined);
    await e.callDelegate('report', { outcome: 'done', summary: 's' }, f.id);
    assert.deepEqual(await e.deps.frames.intent(f.id), { kind: 'report', outcome: 'done', summary: 's', files: [] });
  });
});

// ---- event log

test('every handler call appends a harness_tool event with frame, tool and ok', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('plan_write', { text: 'p' }, f.id);
    await e.call('task_show', { id: 'T-0099' }, f.id);
    const events = await e.deps.events.read({ types: ['harness_tool'] });
    assert.equal(events.length, 2);
    assert.equal(events[0]!.frame, f.id);
    assert.equal(events[0]!.tool, 'plan_write');
    assert.equal(events[0]!.ok, true);
    assert.equal(events[1]!.tool, 'task_show');
    assert.equal(events[1]!.ok, false);
  });
});

// ---- step criteria with checks and applyVerdict (ANT-91)

test('handoff inherit: array criteria record the rendered text and the items', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const items = [
      { text: 'parser handles empty input', check: 'node test/parse.js', paths: ['src/parser.ts'] },
      { text: 'docs updated' },
    ];
    const r = await e.call('handoff', pushArgs({ criteria: items }), f.id);
    assert.equal(r.isError, undefined);
    assert.equal(r.content, 'recorded');
    const i = await e.deps.frames.intent(f.id);
    assert.ok(i && i.kind === 'push');
    assert.deepEqual(i.items, items);
    assert.equal(i.criteria, renderCriteria(items));
    assert.match(i.criteria, /^- parser handles empty input$/m);
    assert.match(i.criteria, /^ {2}check: `node test\/parse\.js`$/m);
    assert.match(i.criteria, /^ {2}depends on: src\/parser\.ts$/m);
    assert.match(i.criteria, /^- docs updated$/m);
  });
});

test('renderCriteria: one bullet per item, check and depends-on lines only when present', () => {
  const out = renderCriteria([
    { text: 'a', check: 'make t', paths: ['x', 'y/*.ts'] },
    { text: 'b' },
  ]);
  assert.deepEqual(out.split('\n'), ['- a', '  check: `make t`', '  depends on: x, y/*.ts', '- b']);
});

test('handoff inherit: a plain string records no items key', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('handoff', pushArgs(), f.id);
    const i = await e.deps.frames.intent(f.id);
    assert.ok(i && i.kind === 'push');
    assert.equal('items' in i, false);
  });
});

test('handoff inherit: more checks than judge.maxChecks is an error and records no intent', async () => {
  const config: HarnessConfig = { ...DEFAULT_CONFIG, judge: { ...DEFAULT_CONFIG.judge, maxChecks: 2 } };
  await withEnv(async (e) => {
    const f = await e.frame();
    const three = ['a', 'b', 'c'].map((t) => ({ text: t, check: `node ${t}.js` }));
    const r = await e.call('handoff', pushArgs({ criteria: three }), f.id);
    assert.equal(r.isError, true);
    assert.equal(r.content, 'too many checks: 3, max 2');
    assert.equal(await e.deps.frames.intent(f.id), undefined);
    const two = await e.call('handoff', pushArgs({ criteria: three.slice(0, 2) }), f.id);
    assert.equal(two.content, 'recorded');
  }, config);
});

test('applyVerdict with by harness: verdict carries by, gate cleared, task done, judge event has by', async () => {
  await withEnv(async (e) => {
    const { parent, child, task } = await judgeFixture(e, { status: 'in-progress' });
    const content = await applyVerdict(e.deps, {
      caller: parent.id,
      child: await e.deps.frames.get(child.id),
      verdict: 'accept',
      reason: 'auto-accept (harness): all 1 checks passed',
      by: 'harness',
    });
    assert.equal(content, `${task.id} done`);
    assert.deepEqual((await e.deps.frames.get(child.id)).verdict, {
      kind: 'accept',
      reason: 'auto-accept (harness): all 1 checks passed',
      by: 'harness',
    });
    assert.equal((await e.deps.frames.get(parent.id)).awaitingVerdict, undefined);
    assert.equal((await e.deps.tasks.get(task.id)).status, 'done');
    const judges = await e.deps.events.read({ types: ['judge'] });
    assert.equal(judges.length, 1);
    assert.equal(judges[0]!.by, 'harness');
  });
});

test('judge_step: a model verdict has no by on the record or the judge event', async () => {
  await withEnv(async (e) => {
    const { parent, child } = await judgeFixture(e, { status: 'in-progress' });
    await e.call('judge_step', { child: child.id, verdict: 'accept', reason: 'fine' }, parent.id);
    assert.equal('by' in ((await e.deps.frames.get(child.id)).verdict ?? {}), false);
    const judges = await e.deps.events.read({ types: ['judge'] });
    assert.equal('by' in judges[0]!, false);
  });
});

// ---- handoff modes and validation (ANT-94)

const freshArgs = (over: Record<string, unknown> = {}) => ({ context: 'fresh', tier: 'small', brief: 'read a.ts and summarise', ...over });

/** A fresh runner stub: records the head it was given and resolves as done. */
function stubRunner(heads: string[]): ToolDeps['runFresh'] {
  return async (_child, head) => {
    heads.push(head);
    return { outcome: 'done', summary: 'stub summary', files: ['a.ts'], requests: 1, maxContextTokens: 123 };
  };
}

test('handoff inherit without next, then or criteria is an error and records no intent', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    for (const missing of ['next', 'then', 'criteria']) {
      const args = pushArgs();
      delete (args as Record<string, unknown>)[missing];
      const r = await e.call('handoff', args, f.id);
      assert.equal(r.isError, true, missing);
      assert.equal(r.content, 'inherit handoff needs criteria, next and then', missing);
    }
    assert.equal(await e.deps.frames.intent(f.id), undefined);
  });
});

test('handoff: a tasked handoff without criteria is an error', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const t = await e.deps.tasks.create(taskArgs, f.id);
    const args = freshArgs({ task: t.id });
    const r = await e.call('handoff', args, f.id);
    assert.equal(r.isError, true);
    assert.equal(r.content, 'a tasked handoff needs criteria: the verdict judges by them');
  }, DEFAULT_CONFIG, { runFresh: stubRunner([]) });
});

test('handoff inherit without a task records a push intent with no task', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('handoff', pushArgs(), f.id);
    assert.equal(r.content, 'recorded');
    const i = await e.deps.frames.intent(f.id);
    assert.ok(i && i.kind === 'push');
    assert.equal(i.task, undefined);
  });
});

test('handoff inherit with a tier records it in the intent', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('handoff', pushArgs({ tier: 'small' }), f.id);
    const i = await e.deps.frames.intent(f.id);
    assert.ok(i && i.kind === 'push');
    assert.equal(i.tier, 'small');
  });
});

test('handoff fresh without runFresh: error "fresh handoff is not available"', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('handoff', freshArgs(), f.id);
    assert.equal(r.isError, true);
    assert.equal(r.content, 'fresh handoff is not available');
    assert.equal((await e.deps.frames.list()).length, 1);
  });
});

test('handoff fresh, no task: child is a delegate frame off the stack, result text only, cycle not ended', async () => {
  const heads: string[] = [];
  await withEnv(
    async (e) => {
      const f = await e.frame();
      const tasksBefore = (await e.deps.tasks.list()).length;
      const r = await e.call('handoff', freshArgs({ next: 'open a.ts first', refs: [] }), f.id);
      assert.equal(r.isError, undefined);
      assert.equal(r.endFrame, false);
      assert.match(r.content.split('\n')[0]!, /^handoff F-0002 fresh \(small\) task none outcome: done; max context 123/);
      assert.ok(r.content.includes('stub summary'));
      assert.ok(!r.content.includes('Judge it now'));
      const child = await e.deps.frames.get('F-0002');
      assert.equal(child.kind, 'delegate');
      assert.equal(child.parent, f.id);
      assert.equal(child.depth, f.depth + 1);
      assert.equal(child.tier, 'small');
      assert.equal(child.outcome, 'done');
      assert.equal(child.task, undefined);
      assert.equal((await e.deps.frames.get(f.id)).awaitingVerdict, undefined);
      assert.equal((await e.deps.tasks.list()).length, tasksBefore);
      assert.match(heads[0]!, /read a\.ts and summarise/);
      assert.match(heads[0]!, /open a\.ts first/);
      const ev = await e.deps.events.read({ types: ['delegate'] });
      assert.equal(ev.length, 1);
      assert.equal(ev[0]!.child, 'F-0002');
    },
    DEFAULT_CONFIG,
    { runFresh: stubRunner(heads) },
  );
});

test('handoff fresh without a tier runs on config.models.frame', async () => {
  await withEnv(
    async (e) => {
      const f = await e.frame();
      const args = freshArgs();
      delete (args as Record<string, unknown>).tier;
      await e.call('handoff', args, f.id);
      assert.equal((await e.deps.frames.get('F-0002')).tier, e.deps.config.models.frame);
    },
    DEFAULT_CONFIG,
    { runFresh: stubRunner([]) },
  );
});

test('handoff fresh: a delegate frame cannot hand off (fresh or inherit)', async () => {
  await withEnv(
    async (e) => {
      const f = await e.frame({ kind: 'delegate', depth: 1 });
      const r = await e.call('handoff', freshArgs(), f.id);
      assert.equal(r.isError, true);
      assert.equal(r.content, 'fresh children cannot hand off');
      assert.equal((await e.deps.frames.list()).length, 1);
    },
    DEFAULT_CONFIG,
    { runFresh: stubRunner([]) },
  );
});

test('handoff fresh: refused at the frame limit with no frame created', async () => {
  const config: HarnessConfig = { ...DEFAULT_CONFIG, limits: { ...DEFAULT_CONFIG.limits, maxFrames: 1 } };
  await withEnv(
    async (e) => {
      const f = await e.frame();
      const r = await e.call('handoff', freshArgs(), f.id);
      assert.equal(r.isError, true);
      assert.match(r.content, /^frame limit reached \(1\); finish the work without a fresh handoff/);
      assert.equal((await e.deps.frames.list()).length, 1);
    },
    config,
    { runFresh: stubRunner([]) },
  );
});

test('handoff fresh: refs that do not exist are an error and create no frame', async () => {
  await withEnv(
    async (e) => {
      const f = await e.frame();
      const r = await e.call('handoff', freshArgs({ refs: ['missing/nope.md'] }), f.id);
      assert.equal(r.isError, true);
      assert.match(r.content, /refs not found: .*nope\.md/);
      assert.equal((await e.deps.frames.list()).length, 1);
    },
    DEFAULT_CONFIG,
    { runFresh: stubRunner([]) },
  );
});

test('handoff fresh: brief and next caps apply; unknown and done tasks are errors', async () => {
  await withEnv(
    async (e) => {
      const f = await e.frame();
      const brief = await e.call('handoff', freshArgs({ brief: words(3001) }), f.id);
      assert.equal(brief.content, 'brief too long: 3001 tokens, max 3000');
      const next = await e.call('handoff', freshArgs({ next: words(401) }), f.id);
      assert.equal(next.content, 'next too long: 401 tokens, max 400');
      const unknown = await e.call('handoff', freshArgs({ task: 'T-0099', criteria: 'c' }), f.id);
      assert.equal(unknown.content, 'unknown task: T-0099');
      const t = await e.deps.tasks.create(taskArgs, f.id);
      await e.deps.tasks.update(t.id, { status: 'done' }, f.id);
      const done = await e.call('handoff', freshArgs({ task: t.id, criteria: 'c' }), f.id);
      assert.equal(done.content, `task ${t.id} is already done`);
      assert.equal((await e.deps.frames.list()).length, 1);
    },
    DEFAULT_CONFIG,
    { runFresh: stubRunner([]) },
  );
});

test('handoff fresh keeps working at maximum depth and with a large anchor (only inherit is refused)', async () => {
  await withEnv(
    async (e) => {
      const max = e.deps.config.limits.maxDepth;
      const deep = await e.frame({ kind: 'step', depth: max - 1 });
      const r = await e.call('handoff', freshArgs(), deep.id);
      assert.equal(r.isError, undefined);
      const soft = Math.floor(e.deps.config.budget.cap * e.deps.config.budget.softRatio);
      const big = await e.frame({ anchor: { version: 1, contextTokens: soft } });
      assert.equal((await e.call('handoff', freshArgs(), big.id)).isError, undefined);
      assert.equal((await e.call('handoff', pushArgs(), big.id)).isError, true);
    },
    DEFAULT_CONFIG,
    { runFresh: stubRunner([]) },
  );
});

test('verdict gate: a fresh untasked handoff is allowed while a step awaits judgement; tasked and inherit are not', async () => {
  await withEnv(
    async (e) => {
      const f = await e.frame({ awaitingVerdict: 'F-0009' });
      const t = await e.deps.tasks.create(taskArgs, f.id);
      const cheap = await e.call('handoff', freshArgs(), f.id);
      assert.equal(cheap.isError, undefined);
      const tasked = await e.call('handoff', freshArgs({ task: t.id, criteria: 'c' }), f.id);
      assert.equal(tasked.isError, true);
      assert.equal(tasked.content, 'judge step F-0009 first (judge_step)');
      const inherit = await e.call('handoff', pushArgs(), f.id);
      assert.equal(inherit.isError, true);
      assert.equal(inherit.content, 'judge step F-0009 first (judge_step)');
    },
    DEFAULT_CONFIG,
    { runFresh: stubRunner([]) },
  );
});

test('handoff fresh + task: task goes in-progress on the child, evidence is gathered, the caller is gated', async () => {
  const evidenceFor: string[] = [];
  let baselines = 0;
  await withEnv(
    async (e) => {
      const f = await e.frame();
      const t = await e.deps.tasks.create(taskArgs, f.id);
      const r = await e.call('handoff', freshArgs({ task: t.id, criteria: 'it works' }), f.id);
      assert.equal(r.isError, undefined);
      assert.equal(r.endFrame, false);
      assert.match(r.content, /task T-0001 outcome: done/);
      assert.ok(r.content.includes('Criteria you set:\nit works'));
      assert.ok(r.content.includes('Judge it now: judge_step child=F-0002.'));
      const task = await e.deps.tasks.get(t.id);
      assert.equal(task.status, 'in-progress');
      assert.equal(task.frame, 'F-0002');
      assert.equal(baselines, 1);
      assert.deepEqual(evidenceFor, ['F-0002:F-0001']);
      assert.equal((await e.deps.frames.get(f.id)).awaitingVerdict, 'F-0002');
      const child = await e.deps.frames.get('F-0002');
      assert.equal(child.task, t.id);
      assert.equal(child.kind, 'delegate');
    },
    DEFAULT_CONFIG,
    {
      runFresh: stubRunner([]),
      steps: {
        async baseline() {
          baselines++;
          return { tree: 'abc', at: 't' };
        },
        async evidence(child, caller) {
          evidenceFor.push(`${child.id}:${caller}`);
          return child;
        },
      },
    },
  );
});

test('handoff fresh, no task: baseline and evidence are never requested and the task list is untouched', async () => {
  let touched = 0;
  await withEnv(
    async (e) => {
      const f = await e.frame();
      await e.call('handoff', freshArgs(), f.id);
      assert.equal(touched, 0);
      assert.equal((await e.deps.frames.get(f.id)).awaitingVerdict, undefined);
    },
    DEFAULT_CONFIG,
    {
      runFresh: stubRunner([]),
      steps: {
        async baseline() {
          touched++;
          return undefined;
        },
        async evidence(child) {
          touched++;
          return child;
        },
      },
    },
  );
});

test('handoff fresh + task: a runner that ends failed marks the task blocked', async () => {
  await withEnv(
    async (e) => {
      const f = await e.frame();
      const t = await e.deps.tasks.create(taskArgs, f.id);
      const r = await e.call('handoff', freshArgs({ task: t.id, criteria: 'c' }), f.id);
      assert.match(r.content, /outcome: failed/);
      assert.equal((await e.deps.tasks.get(t.id)).status, 'blocked');
    },
    DEFAULT_CONFIG,
    {
      runFresh: async () => ({ outcome: 'failed', summary: 'could not', files: [], requests: 1, maxContextTokens: 1 }),
    },
  );
});

test('judge_step accept with outcome done commits at once via onTaskDone; rework and reject do not', async () => {
  let commits = 0;
  await withEnv(
    async (e) => {
      const { parent, child } = await judgeFixture(e, { status: 'in-progress' });
      const r = await e.call('judge_step', { child: child.id, verdict: 'rework', reason: 'no' }, parent.id);
      assert.equal(r.isError, undefined);
      assert.equal(commits, 0);
    },
    DEFAULT_CONFIG,
    { onTaskDone: async () => void commits++ },
  );
  commits = 0;
  await withEnv(
    async (e) => {
      const { parent, child } = await judgeFixture(e, { status: 'in-progress' });
      await e.call('judge_step', { child: child.id, verdict: 'accept', reason: 'yes' }, parent.id);
      assert.equal(commits, 1);
    },
    DEFAULT_CONFIG,
    { onTaskDone: async () => void commits++ },
  );
  commits = 0;
  await withEnv(
    async (e) => {
      const { parent, child } = await judgeFixture(e, { status: 'in-progress' });
      await e.call('judge_step', { child: child.id, verdict: 'reject', reason: 'bad' }, parent.id);
      assert.equal(commits, 0);
    },
    DEFAULT_CONFIG,
    { onTaskDone: async () => void commits++ },
  );
});

import { TEST_WORKDIR } from './test-workdir.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, parseConfig, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { ToolDef, ToolResult } from '../src/core/provider.ts';
import { buildMetrics, formatMetrics } from '../src/core/engine/metrics.ts';
import { createEscalationStore } from '../src/core/store/escalation-store.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import { createFrameStore, type FrameRecord } from '../src/core/store/frame-store.ts';
import { createMapStore, MapError, SEED_KINDS } from '../src/core/store/map-store.ts';
import { createNoteStore } from '../src/core/store/note-store.ts';
import { createRunStore, type RunRecord } from '../src/core/store/run-store.ts';
import { createTaskStore } from '../src/core/store/task-store.ts';
import type { FreshRunner, ToolDeps } from '../src/core/tools/deps.ts';
import { frameToolset, inquiryToolset, leadToolset } from '../src/core/tools/toolsets.ts';

// ---------------------------------------------------------------- helpers

// Plan-mode baseline: these tests cover LEAD_SPEC 1-7 (the default is questions mode).
const PLAN: HarnessConfig = { ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, mode: 'plan', map: true } };

const runInput: Omit<RunRecord, 'createdAt' | 'updatedAt'> = {
  schema: 1,
  id: '20261221-100000-goal',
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
  map: ReturnType<typeof createMapStore>;
  call(name: string, args: Record<string, unknown>, frameId: string): Promise<ToolResult>;
  frame(over?: Partial<FrameRecord>): Promise<FrameRecord>;
}

async function withEnv(
  fn: (e: Env) => Promise<void>,
  o: { config?: HarnessConfig; runFresh?: FreshRunner } = {},
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-lead-'));
  try {
    const config = o.config ?? PLAN;
    const clock = fixedClock('2026-12-21T10:00:00.000Z', 1000);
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
      ...(o.runFresh ? { runFresh: o.runFresh } : {}),
    };
    const tools = new Map(leadToolset(deps).map((t) => [t.name, t]));
    await fn({
      dir,
      deps,
      map: createMapStore(dir),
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

const seedMap = async (e: Env): Promise<void> => {
  await e.map.note({ name: 'Store', kind: 'component', summary: 'persists records', pointers: ['internal/store.go#Save'], confidence: 'known' });
  await e.map.note({ name: 'Codec', kind: 'abstraction', summary: 'encodes records' });
  await e.map.note({ name: 'Cache', kind: 'component', summary: 'speeds reads' });
  await e.map.relate({ from: 'Store', verb: 'depends on', to: 'Codec', note: 'encodes records before write' });
  await e.map.relate({ from: 'Cache', verb: 'wraps', to: 'Store' });
};

// ---------------------------------------------------------------- config (§8)

test('config: lead defaults and delegation.steer false', () => {
  assert.deepEqual(DEFAULT_CONFIG.lead.tiers, ['large']);
  assert.deepEqual(DEFAULT_CONFIG.lead.inquiryTiers, { glance: 'small', survey: 'small', study: 'medium' });
  assert.equal(DEFAULT_CONFIG.lead.reportMaxTokens, 1500);
  assert.equal(DEFAULT_CONFIG.lead.mapViewMaxTokens, 4000);
  assert.equal(DEFAULT_CONFIG.delegation.steer, false);
});

test('config: lead.tiers [] parses; an unknown tier is rejected', () => {
  const ok = parseConfig({ ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, tiers: [] } });
  assert.deepEqual(ok.lead.tiers, []);
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, lead: { ...DEFAULT_CONFIG.lead, tiers: ['huge'] } }));
});

// ---------------------------------------------------------------- toolsets (§2, §4)

test('leadToolset: the frame tools plus the six lead tools; inquiryToolset is the inquiry report only', async () => {
  await withEnv(async (e) => {
    const frameNames = frameToolset(e.deps).map((t) => t.name);
    const leadNames = leadToolset(e.deps).map((t) => t.name);
    for (const n of frameNames) assert.ok(leadNames.includes(n), `lead lacks ${n}`);
    for (const n of ['map_note', 'map_relate', 'map_kind', 'map_view', 'inquire', 'decide']) {
      assert.ok(leadNames.includes(n), `lead lacks ${n}`);
      assert.ok(!frameNames.includes(n), `frame toolset has ${n}`);
    }
    assert.equal(leadNames.length, frameNames.length + 6);
    assert.deepEqual(inquiryToolset(e.deps).map((t) => t.name), ['report']);
    // identical list on every call (cache prefix)
    assert.deepEqual(leadToolset(e.deps).map((t) => t.name), leadNames);
  });
});

// ---------------------------------------------------------------- map store (§3)

test('map store: six seed kinds, empty on a fresh run', async () => {
  await withEnv(async (e) => {
    const m = await e.map.read();
    assert.deepEqual(Object.keys(m.kinds).sort(), ['abstraction', 'component', 'constraint', 'data', 'flow', 'question']);
    assert.deepEqual(Object.keys(SEED_KINDS).sort(), Object.keys(m.kinds).sort());
    assert.equal(m.concepts.length, 0);
  });
});

test('map store: note creates and writes map.json and map.md after every change', async () => {
  await withEnv(async (e) => {
    assert.ok(!existsSync(join(e.dir, 'map.json')));
    const r = await e.map.note({ name: 'Store', kind: 'component', summary: 'persists records', pointers: ['a.go#Save'] });
    assert.equal(r.created, true);
    assert.ok(existsSync(join(e.dir, 'map.json')));
    assert.match(readFileSync(join(e.dir, 'map.md'), 'utf8'), /Store/);
    await e.map.note({ name: 'Codec', kind: 'abstraction', summary: 'encodes records' });
    assert.match(readFileSync(join(e.dir, 'map.md'), 'utf8'), /Codec/);
    await e.map.relate({ from: 'Store', verb: 'depends on', to: 'Codec' });
    assert.match(readFileSync(join(e.dir, 'map.md'), 'utf8'), /depends on/);
  });
});

test('map store: a new concept needs kind and summary; unknown kind and summary over 400 chars are errors', async () => {
  await withEnv(async (e) => {
    await assert.rejects(e.map.note({ name: 'X' }), MapError);
    await assert.rejects(e.map.note({ name: 'X', kind: 'component' }), MapError);
    await assert.rejects(e.map.note({ name: 'X', kind: 'rig', summary: 's' }), MapError);
    await assert.rejects(e.map.note({ name: 'X', kind: 'component', summary: 'x'.repeat(401) }), MapError);
    const ok = await e.map.note({ name: 'X', kind: 'component', summary: 'x'.repeat(400) });
    assert.equal(ok.created, true);
  });
});

test('map store: names are case-insensitive; an update replaces only the fields given', async () => {
  await withEnv(async (e) => {
    await e.map.note({ name: 'Store', kind: 'component', summary: 'old', pointers: ['p1'], confidence: 'known' });
    const r = await e.map.note({ name: 'STORE', summary: 'new' });
    assert.equal(r.created, false);
    const m = await e.map.read();
    assert.equal(m.concepts.length, 1);
    assert.equal(m.concepts[0]!.summary, 'new');
    assert.equal(m.concepts[0]!.kind, 'component');
    assert.deepEqual(m.concepts[0]!.pointers, ['p1']);
    assert.equal(m.concepts[0]!.confidence, 'known');
  });
});

test('map store: relate needs both ends; addKind makes a kind usable and rejects duplicates', async () => {
  await withEnv(async (e) => {
    await e.map.note({ name: 'A', kind: 'component', summary: 'a' });
    await assert.rejects(e.map.relate({ from: 'A', verb: 'uses', to: 'Nope' }), MapError);
    await assert.rejects(e.map.relate({ from: 'Nope', verb: 'uses', to: 'A' }), MapError);
    await assert.rejects(e.map.note({ name: 'R', kind: 'rig', summary: 'r' }), MapError);
    await e.map.addKind('rig', 'a skeleton for animation');
    await e.map.note({ name: 'R', kind: 'rig', summary: 'r' });
    assert.equal((await e.map.read()).kinds['rig'], 'a skeleton for animation');
    await assert.rejects(e.map.addKind('component', 'again'), MapError);
  });
});

test('map view: outline by kind with relations as sentences; pointers only with focus', async () => {
  await withEnv(async (e) => {
    await seedMap(e);
    const all = await e.map.view({}, 4000);
    assert.match(all, /Store — persists records \[known\]/);
    assert.match(all, /Store depends on Codec: encodes records before write\./);
    assert.ok(!all.includes('internal/store.go#Save'), 'no pointers without focus');
    const focused = await e.map.view({ focus: 'Store' }, 4000);
    assert.ok(focused.includes('internal/store.go#Save'), 'pointers with focus');
  });
});

test('map view: focus radius and kinds filter', async () => {
  await withEnv(async (e) => {
    await seedMap(e);
    await e.map.note({ name: 'Far', kind: 'flow', summary: 'two hops away' });
    await e.map.relate({ from: 'Codec', verb: 'feeds', to: 'Far' });
    const r1 = await e.map.view({ focus: 'Store' }, 4000);
    assert.ok(r1.includes('Codec') && r1.includes('Cache'));
    assert.ok(!r1.includes('Far'), 'radius 1 excludes two hops');
    const r2 = await e.map.view({ focus: 'Store', radius: 2 }, 4000);
    assert.ok(r2.includes('Far'));
    const kinds = await e.map.view({ kinds: ['abstraction'] }, 4000);
    assert.ok(kinds.includes('Codec'));
    assert.ok(!kinds.includes('Cache'));
  });
});

test('map view: capped at the token limit with a cut note', async () => {
  await withEnv(async (e) => {
    for (let i = 0; i < 40; i++) await e.map.note({ name: `Concept${i}`, kind: 'component', summary: `summary number ${i} ` + 'w'.repeat(200) });
    const out = await e.map.view({}, 200);
    assert.match(out, /\[cut/);
    assert.ok(out.length < 4000, 'output is bounded');
    const full = await e.map.view({}, 100000);
    assert.ok(!full.includes('[cut'));
  });
});

// ---------------------------------------------------------------- merge rules (§4)

test('merge: proposed concepts are added with the inquiry id as source; relations are added', async () => {
  await withEnv(async (e) => {
    await e.map.note({ name: 'Store', kind: 'component', summary: 'lead view' });
    const res = await e.map.merge(
      {
        concepts: [{ name: 'Codec', kind: 'abstraction', summary: 'encodes', pointers: ['c.go'], confidence: 'known' }],
        relations: [{ from: 'Store', verb: 'depends on', to: 'Codec' }],
      },
      'F-0005',
    );
    assert.deepEqual(res.added, ['Codec']);
    const m = await e.map.read();
    assert.equal(m.concepts.find((c) => c.name === 'Codec')!.source, 'F-0005');
    assert.equal(m.relations.some((r) => r.from === 'Store' && r.to === 'Codec' && r.verb === 'depends on'), true);
  });
});

test('merge: a lead entry is never overwritten; a conflict is kept as a question concept naming the inquiry', async () => {
  await withEnv(async (e) => {
    await e.map.note({ name: 'Store', kind: 'component', summary: 'lead view' });
    const res = await e.map.merge({ concepts: [{ name: 'store', kind: 'flow', summary: 'inquiry view' }], relations: [] }, 'F-0007');
    assert.equal(res.conflicts.length, 1);
    const m = await e.map.read();
    const lead = m.concepts.find((c) => c.name === 'Store')!;
    assert.equal(lead.summary, 'lead view');
    assert.equal(lead.kind, 'component');
    assert.equal(lead.source, 'lead');
    const q = m.concepts.find((c) => c.name === 'Store (F-0007 view)');
    assert.ok(q, 'conflict concept named "<name> (<id> view)"');
    assert.equal(q.kind, 'question');
  });
});

test('merge: an earlier inquiry entry may be updated by a later inquiry', async () => {
  await withEnv(async (e) => {
    await e.map.merge({ concepts: [{ name: 'Codec', kind: 'abstraction', summary: 'first' }], relations: [] }, 'F-0003');
    const res = await e.map.merge({ concepts: [{ name: 'Codec', kind: 'abstraction', summary: 'second' }], relations: [] }, 'F-0004');
    assert.equal(res.conflicts.length, 0);
    assert.equal((await e.map.read()).concepts.find((c) => c.name === 'Codec')!.summary, 'second');
  });
});

// ---------------------------------------------------------------- decisions (§5)

test('decide (store): numbered decisions, decisions.md, decided relations from each concept', async () => {
  await withEnv(async (e) => {
    await seedMap(e);
    const d = await e.map.decide({
      at: '2026-12-21T10:00:00Z',
      question: 'Which encoding?',
      options: ['json', 'gob'],
      choice: 'json',
      rationale: 'readable',
      concepts: ['Store', 'Codec'],
    });
    assert.equal(d.n, 1);
    const d2 = await e.map.decide({ at: '2026-12-21T10:01:00Z', question: 'q2', options: ['a'], choice: 'a', rationale: 'r', concepts: [] });
    assert.equal(d2.n, 2);
    const txt = readFileSync(join(e.dir, 'decisions.md'), 'utf8');
    assert.match(txt, /Which encoding\?/);
    assert.match(txt, /json/);
    assert.match(txt, /readable/);
    const m = await e.map.read();
    const decided = m.relations.filter((r) => r.verb === 'decided');
    assert.equal(decided.length, 2);
    assert.ok(decided.every((r) => r.to === 'json'));
    await assert.rejects(e.map.decide({ at: 'x', question: 'q', options: ['a'], choice: 'a', rationale: 'r', concepts: ['Nope'] }), MapError);
  });
});

// ---------------------------------------------------------------- map tools

test('map tools: map_note returns "recorded <name>" and reports errors', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const r = await e.call('map_note', { name: 'Store', kind: 'component', summary: 'persists' }, f.id);
    assert.equal(r.isError, undefined);
    assert.equal(r.content, 'recorded Store');
    assert.equal((await e.call('map_note', { name: 'New' }, f.id)).isError, true);
    assert.equal((await e.call('map_note', { name: 'New', kind: 'nope', summary: 's' }, f.id)).isError, true);
    assert.equal((await e.call('map_note', { name: 'New', kind: 'component', summary: 'x'.repeat(401) }, f.id)).isError, true);
  });
});

test('map tools: relate, kind and view through the tools', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.call('map_note', { name: 'A', kind: 'component', summary: 'alpha' }, f.id);
    await e.call('map_note', { name: 'B', kind: 'component', summary: 'beta' }, f.id);
    assert.equal((await e.call('map_relate', { from: 'A', verb: 'breaks if', to: 'B' }, f.id)).isError, undefined);
    assert.equal((await e.call('map_relate', { from: 'A', verb: 'uses', to: 'Ghost' }, f.id)).isError, true);
    assert.equal((await e.call('map_kind', { name: 'balance-lever', meaning: 'a tunable number' }, f.id)).isError, undefined);
    assert.equal((await e.call('map_kind', { name: 'component', meaning: 'dup' }, f.id)).isError, true);
    const v = await e.call('map_view', {}, f.id);
    assert.match(v.content, /alpha/);
    assert.match(v.content, /A breaks if B/);
    const small = await e.call('map_view', { focus: 'A', radius: 1, kinds: ['component'] }, f.id);
    assert.equal(small.isError, undefined);
  });
});

test('map tools: map_view is capped at lead.mapViewMaxTokens', async () => {
  const config: HarnessConfig = { ...PLAN, lead: { ...PLAN.lead, mapViewMaxTokens: 150 } };
  await withEnv(
    async (e) => {
      const f = await e.frame();
      for (let i = 0; i < 30; i++) await e.map.note({ name: `C${i}`, kind: 'component', summary: 'long summary ' + 'z'.repeat(200) });
      const v = await e.call('map_view', {}, f.id);
      assert.match(v.content, /\[cut/);
    },
    { config },
  );
});

test('decide tool: returns "decision D<n> recorded" and adds decided relations', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.map.note({ name: 'Store', kind: 'component', summary: 'persists' });
    const r = await e.call('decide', { question: 'q', options: ['a', 'b'], choice: 'a', rationale: 'because', concepts: ['Store'] }, f.id);
    assert.equal(r.content, 'decision D1 recorded');
    const r2 = await e.call('decide', { question: 'q2', options: ['a'], choice: 'a', rationale: 'r' }, f.id);
    assert.equal(r2.content, 'decision D2 recorded');
    assert.ok(existsSync(join(e.dir, 'decisions.md')));
    assert.equal((await e.map.read()).relations.filter((x) => x.verb === 'decided').length, 1);
    assert.equal((await e.call('decide', { question: 'q', options: ['a'], choice: 'a', rationale: 'r', concepts: ['Ghost'] }, f.id)).isError, true);
  });
});

// ---------------------------------------------------------------- inquire (§4)

/** A FreshRunner double: records the child and mode; the child "reports" through the frame store. */
function stubRunner(
  seen: { child: FrameRecord; head: string; mode: string | undefined }[],
  deps: () => ToolDeps,
  report: { outcome?: 'done' | 'failed'; answer: string; proposal?: { concepts: never[] | unknown[]; relations: unknown[] } },
): FreshRunner {
  return async (child, head, _ctx, mode) => {
    seen.push({ child, head, mode });
    if (report.outcome !== 'failed') {
      await deps().frames.setIntent(child.id, {
        kind: 'report',
        outcome: 'done',
        summary: report.answer,
        files: [],
        proposal: (report.proposal ?? { concepts: [], relations: [] }) as never,
      });
    }
    return { outcome: report.outcome ?? 'done', summary: report.answer, files: [], requests: 2, maxContextTokens: 1000 };
  };
}

test('inquire: a worker child on the tier for its depth, inquiry mode, answer plus added concept names, merged with source', async () => {
  const seen: { child: FrameRecord; head: string; mode: string | undefined }[] = [];
  let deps!: ToolDeps;
  await withEnv(
    async (e) => {
      deps = e.deps;
      const f = await e.frame();
      const r = await e.call('inquire', { question: 'How are records stored?', scope: 'the storage package', depth: 'glance' }, f.id);
      assert.equal(r.isError, undefined);
      assert.match(r.content, /Records go through the codec\./);
      assert.match(r.content, /Codec/);
      assert.equal(seen.length, 1);
      assert.equal(seen[0]!.mode, 'inquiry');
      assert.equal(seen[0]!.child.tier, 'small');
      assert.equal(seen[0]!.child.kind, 'delegate');
      assert.equal(seen[0]!.child.role, 'worker');
      assert.equal(seen[0]!.child.inquiry, 'glance');
      assert.match(seen[0]!.head, /How are records stored\?/);
      assert.match(seen[0]!.head, /the storage package/);
      const m = await e.map.read();
      const c = m.concepts.find((x) => x.name === 'Codec');
      assert.ok(c);
      assert.equal(c.source, seen[0]!.child.id);
      assert.ok(m.relations.some((x) => x.from === 'Codec' && x.verb === 'encodes for' && x.to === 'Store'));
      // the report is stored
      const stored = readFileSync(join(e.dir, 'inquiries', `${seen[0]!.child.id}.md`), 'utf8');
      assert.match(stored, /Records go through the codec\./);
    },
    {
      runFresh: (child, head, ctx, mode) =>
        stubRunner(
          seen,
          () => deps,
          {
            answer: 'Records go through the codec.',
            proposal: {
              concepts: [
                { name: 'Codec', kind: 'abstraction', summary: 'encodes records' },
                { name: 'Store', kind: 'component', summary: 'persists records' },
              ],
              relations: [{ from: 'Codec', verb: 'encodes for', to: 'Store' }],
            },
          },
        )(child, head, ctx, mode),
    },
  );
});

test('inquire: tiers by depth from lead.inquiryTiers, default depth survey', async () => {
  const seen: { child: FrameRecord; head: string; mode: string | undefined }[] = [];
  let deps!: ToolDeps;
  const config: HarnessConfig = { ...PLAN, lead: { ...PLAN.lead, inquiryTiers: { glance: 'small', survey: 'medium', study: 'large' } } };
  await withEnv(
    async (e) => {
      deps = e.deps;
      const f = await e.frame();
      await e.call('inquire', { question: 'q1', depth: 'glance' }, f.id);
      await e.call('inquire', { question: 'q2' }, f.id);
      await e.call('inquire', { question: 'q3', depth: 'study' }, f.id);
      assert.deepEqual(seen.map((s) => [s.child.inquiry, s.child.tier]), [
        ['glance', 'small'],
        ['survey', 'medium'],
        ['study', 'large'],
      ]);
    },
    { config, runFresh: (c, h, x, m) => stubRunner(seen, () => deps, { answer: 'ok' })(c, h, x, m) },
  );
});

test('inquire: given concepts reach the child head; unknown concepts are an error', async () => {
  const seen: { child: FrameRecord; head: string; mode: string | undefined }[] = [];
  let deps!: ToolDeps;
  await withEnv(
    async (e) => {
      deps = e.deps;
      const f = await e.frame();
      await e.map.note({ name: 'Store', kind: 'component', summary: 'persists records', pointers: ['internal/store.go#Save'] });
      const bad = await e.call('inquire', { question: 'q', concepts: ['Ghost'] }, f.id);
      assert.equal(bad.isError, true);
      assert.equal(seen.length, 0);
      const r = await e.call('inquire', { question: 'q', concepts: ['Store'] }, f.id);
      assert.equal(r.isError, undefined);
      assert.match(seen[0]!.head, /persists records/);
      assert.match(seen[0]!.head, /internal\/store\.go#Save/);
    },
    { runFresh: (c, h, x, m) => stubRunner(seen, () => deps, { answer: 'ok' })(c, h, x, m) },
  );
});

test('inquire: a failed inquiry merges nothing', async () => {
  const seen: { child: FrameRecord; head: string; mode: string | undefined }[] = [];
  let deps!: ToolDeps;
  await withEnv(
    async (e) => {
      deps = e.deps;
      const f = await e.frame();
      const r = await e.call('inquire', { question: 'q' }, f.id);
      assert.equal((await e.map.read()).concepts.length, 0);
      assert.ok(!/concepts added: Codec/.test(r.content));
    },
    {
      runFresh: (c, h, x, m) =>
        stubRunner(seen, () => deps, { outcome: 'failed', answer: 'could not read', proposal: { concepts: [{ name: 'Codec', kind: 'abstraction', summary: 's' }], relations: [] } })(c, h, x, m),
    },
  );
});

test('inquire: a fresh child cannot inquire; the frame limit applies', async () => {
  const seen: { child: FrameRecord; head: string; mode: string | undefined }[] = [];
  let deps!: ToolDeps;
  const config: HarnessConfig = { ...PLAN, limits: { ...DEFAULT_CONFIG.limits, maxFrames: 2 } };
  await withEnv(
    async (e) => {
      deps = e.deps;
      const child = await e.frame({ kind: 'delegate', depth: 1, tier: 'small', role: 'worker' });
      assert.equal((await e.call('inquire', { question: 'q' }, child.id)).isError, true);
      assert.equal(seen.length, 0);
      const lead = await e.frame();
      // two frames exist now: the limit is reached
      assert.equal((await e.call('inquire', { question: 'q' }, lead.id)).isError, true);
      assert.equal(seen.length, 0);
    },
    { config, runFresh: (c, h, x, m) => stubRunner(seen, () => deps, { answer: 'ok' })(c, h, x, m) },
  );
});

test('inquiry report tool: answer over lead.reportMaxTokens is an error; proposal stored as the intent', async () => {
  const config: HarnessConfig = { ...PLAN, lead: { ...PLAN.lead, reportMaxTokens: 50 } };
  await withEnv(
    async (e) => {
      const tools = new Map(inquiryToolset(e.deps).map((t) => [t.name, t]));
      const child = await e.frame({ kind: 'delegate', depth: 1, tier: 'small', role: 'worker', inquiry: 'survey' });
      const ctx = { runDir: e.dir, frameId: child.id, signal: new AbortController().signal };
      const report = tools.get('report')!;
      const tooLong = await report.handler({ answer: 'word '.repeat(400) } as never, ctx);
      assert.equal(tooLong.isError, true);
      const fine = await report.handler(
        { answer: 'short', concepts: [{ name: 'Codec', kind: 'abstraction', summary: 's' }], relations: [{ from: 'Codec', verb: 'v', to: 'Codec' }] } as never,
        ctx,
      );
      assert.equal(fine.isError, undefined);
      const intent = await e.deps.frames.intent(child.id);
      assert.ok(intent && intent.kind === 'report');
      assert.equal(intent.proposal?.concepts.length, 1);
      assert.equal(intent.proposal?.relations.length, 1);
    },
    { config },
  );
});

// ---------------------------------------------------------------- concepts in briefs (§6)

test('handoff and task_create: unknown concepts are errors', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    const h = await e.call(
      'handoff',
      { context: 'inherit', brief: 'b', criteria: 'c', next: 'n', then: 'complete', concepts: ['Ghost'] },
      f.id,
    );
    assert.equal(h.isError, true);
    assert.match(h.content, /Ghost/);
    const t = await e.call('task_create', { title: 'T', summary: 's', description: 'd', acceptance: 'a', concepts: ['Ghost'] }, f.id);
    assert.equal(t.isError, true);
  });
});

test('task_create: concepts are stored on the task', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.map.note({ name: 'Store', kind: 'component', summary: 'persists' });
    const r = await e.call('task_create', { title: 'T', summary: 's', description: 'd', acceptance: 'a', concepts: ['Store'] }, f.id);
    assert.equal(r.isError, undefined);
    const tasks = await e.deps.tasks.list();
    assert.deepEqual(tasks[0]!.concepts, ['Store']);
  });
});

test('handoff: known concepts are recorded on the push intent', async () => {
  await withEnv(async (e) => {
    const f = await e.frame();
    await e.map.note({ name: 'Store', kind: 'component', summary: 'persists' });
    const r = await e.call('handoff', { context: 'inherit', brief: 'b', criteria: 'c', next: 'n', then: 'complete', concepts: ['Store'] }, f.id);
    assert.equal(r.content, 'recorded');
    const i = await e.deps.frames.intent(f.id);
    assert.ok(i && i.kind === 'push');
    assert.deepEqual(i.concepts, ['Store']);
  });
});

// ---------------------------------------------------------------- metrics (§9)

test('metrics: role per frame, inquiries by depth with USD, map size, decisions in the report and the text', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-lead-metrics-'));
  try {
    const clock = fixedClock('2026-12-21T10:00:00.000Z', 1000);
    await createRunStore(dir, clock).create({ ...runInput, status: 'done', phase: 'finished' });
    const frames = createFrameStore(dir, clock);
    const events = createEventLog(dir, clock);
    const base = { ...frameBase, status: 'done' as const, outcome: 'done' as const };
    await frames.create({ ...base, kind: 'root', depth: 0, tier: 'large', role: 'lead' }, 'h');
    await frames.create({ ...base, kind: 'delegate', depth: 1, parent: 'F-0001', tier: 'small', role: 'worker', inquiry: 'survey' }, 'h');
    await frames.create({ ...base, kind: 'delegate', depth: 1, parent: 'F-0001', tier: 'small', role: 'worker', inquiry: 'survey' }, 'h');
    await frames.create({ ...base, kind: 'delegate', depth: 1, parent: 'F-0001', tier: 'medium', role: 'worker', inquiry: 'study' }, 'h');
    await frames.create({ ...base, kind: 'step', depth: 1, parent: 'F-0001', tier: 'medium', role: 'worker' }, 'h');
    const use = (frame: string) => ({ type: 'usage', frame, requestId: `r_${frame}`, input: 1000, cacheRead: 0, cacheWrite: 0, output: 100, contextTokens: 1100 });
    for (const f of ['F-0001', 'F-0002', 'F-0003', 'F-0004', 'F-0005']) await events.append(use(f));
    const map = createMapStore(dir);
    await map.note({ name: 'A', kind: 'component', summary: 'a' });
    await map.note({ name: 'B', kind: 'component', summary: 'b' });
    await map.relate({ from: 'A', verb: 'uses', to: 'B' });
    await map.decide({ at: 'x', question: 'q', options: ['o'], choice: 'o', rationale: 'r', concepts: ['A'] });

    const r = await buildMetrics(dir);
    assert.deepEqual(r.lead.frames, { lead: 1, worker: 4 });
    assert.equal(r.lead.inquiries.survey.count, 2);
    assert.equal(r.lead.inquiries.study.count, 1);
    assert.equal(r.lead.inquiries.glance.count, 0);
    assert.ok(r.lead.inquiries.survey.usd > 0);
    assert.ok(r.lead.inquiries.study.usd > 0);
    assert.equal(r.lead.map.concepts, 2);
    assert.equal(r.lead.map.relations, 1);
    assert.equal(r.lead.map.kinds, 6);
    assert.equal(r.lead.decisions, 1);
    const roles = (fs: typeof r.frames): string[] => fs.flatMap((f) => [f.role ?? '-', ...roles(f.children)]);
    assert.deepEqual(roles(r.frames).sort(), ['lead', 'worker', 'worker', 'worker', 'worker']);

    assert.match(formatMetrics(r), /lead:/);
    const json = JSON.parse(JSON.stringify(r));
    assert.equal(json.lead.decisions, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('metrics: a run without leads or a map has no lead line', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-lead-metrics-'));
  try {
    const clock = fixedClock('2026-12-21T10:00:00.000Z', 1000);
    await createRunStore(dir, clock).create({ ...runInput, status: 'done', phase: 'finished' });
    await createFrameStore(dir, clock).create({ ...frameBase, status: 'done', outcome: 'done' }, 'h');
    const r = await buildMetrics(dir);
    assert.deepEqual(r.lead.frames, { lead: 0, worker: 0 });
    assert.equal(r.lead.map.concepts, 0);
    assert.equal(r.lead.decisions, 0);
    assert.ok(!/^lead:/m.test(formatMetrics(r)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

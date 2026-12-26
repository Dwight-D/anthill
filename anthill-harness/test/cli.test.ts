import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildHarness } from '../src/app.ts';
import { DEFAULT_CONFIG } from '../src/config.ts';
import { EXIT, USAGE, main, parseArgs, progressLine } from '../src/cli.ts';
import { fixedClock } from '../src/core/clock.ts';
import { NotAGitRepo, type Git } from '../src/core/git.ts';
import { ProviderIntegrityError, type AgentProvider, type FrameRun } from '../src/core/provider.ts';
import { createRunStore } from '../src/core/store/run-store.ts';
import { createProvider, ProviderUnavailable } from '../src/providers/index.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeCall, type FakeRunScript } from '../src/providers/fake/script.ts';

const okGit: Git = {
  async assertRepo() {},
  async commitAll() {
    return 'abc1234';
  },
};

type Scripts = Record<string, FakeRunScript[]>;
const call = (tool: string, input: unknown): FakeCall => ({ tool, input });
const approach = (t = 'approach'): FakeRunScript => run(text(t));
const once = (tool: string, input: unknown): FakeRunScript => run({ calls: [call(tool, input)] });
const bgDone = (): FakeRunScript =>
  once('complete_step', {
    outcome: 'done',
    summary: 'bg summary',
    charter: { intent: 'Build X', criteria: ['X works'], values: ['simple'] },
    next: 'Plan first',
  });
const rootDone = (): FakeRunScript[] => [
  approach('root approach'),
  once('complete_step', { outcome: 'done', summary: 'root done', assessment: 'all met' }),
];
const happy = (): Scripts => ({ 'F-0001': [approach('bg approach'), bgDone()], 'F-0002': rootDone() });
const escalating = (): Scripts => ({
  'F-0001': [approach(), once('escalate', { question: 'Which database?', context: 'two options', options: ['pg', 'sqlite'] }), bgDone()],
  'F-0002': rootDone(),
});

interface Cli {
  dir: string;
  workdir: string;
  out: string[];
  err: string[];
  provider: FakeProvider;
  runsDir: string;
  /** Runs the CLI with injected provider, git, clock and streams. */
  go(argv: string[], extra?: { provider?: AgentProvider; git?: Git; harnessDir?: string }): Promise<number>;
  stdout(): string;
  stderr(): string;
  runDirs(): string[];
}

/** Run directories under a runs directory (files such as runs.jsonl are not runs). */
function runNames(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

async function withCli(scripts: Scripts, fn: (c: Cli) => Promise<void>, opts: { questions?: boolean } = {}): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-cli-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    // These tests script plan tools; the product default is questions mode, so the workdir config selects plan.
    if (!opts.questions) writeFileSync(join(workdir, 'harness.config.json'), JSON.stringify({ lead: { mode: 'plan', map: true } }));
    const runsDir = join(workdir, '.harness', 'runs');
    const used: Record<string, number> = {};
    const popts = {
      runDir: '',
      scripts: (req: { frameId: string }) => {
        const names = existsSync(runsDir) ? runNames(runsDir) : [];
        popts.runDir = names.length ? join(runsDir, names.at(-1)!) : '';
        const n = used[req.frameId] ?? 0;
        used[req.frameId] = n + 1;
        return scripts[req.frameId]?.[n] as FakeRunScript;
      },
    };
    const provider = new FakeProvider(popts);
    const out: string[] = [];
    const err: string[] = [];
    const c: Cli = {
      dir,
      workdir,
      out,
      err,
      provider,
      runsDir,
      go: (argv, extra) =>
        main(argv, {
          provider: extra?.provider ?? provider,
          git: extra?.git ?? okGit,
          clock: fixedClock('2026-12-20T22:40:00.000Z', 1000),
          cwd: workdir,
          ...(extra?.harnessDir ? { harnessDir: extra.harnessDir } : {}),
          stdout: (t) => void out.push(t),
          stderr: (t) => void err.push(t),
          retryDelayMs: 0,
          signals: false,
        }),
      stdout: () => out.join(''),
      stderr: () => err.join(''),
      runDirs: () => (existsSync(runsDir) ? runNames(runsDir).map((n) => join(runsDir, n)) : []),
    };
    await fn(c);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- arg parsing

test('parseArgs separates positionals from value and boolean flags', () => {
  const p = parseArgs('status', ['run-1', '--json', '--events', '7', '--workdir=/w']);
  assert.deepEqual(p.positionals, ['run-1']);
  assert.equal(p.flags.get('json'), true);
  assert.equal(p.flags.get('events'), '7');
  assert.equal(p.flags.get('workdir'), '/w');
});

test('parseArgs accepts the run options', () => {
  const p = parseArgs('run', ['do the thing', '--cap', '60000', '--frame-tier', 'small', '--config', 'c.json']);
  assert.deepEqual(p.positionals, ['do the thing']);
  assert.equal(p.flags.get('cap'), '60000');
  assert.equal(p.flags.get('frame-tier'), 'small');
  assert.equal(p.flags.get('config'), 'c.json');
});

test('parseArgs rejects an option the command does not take and a missing value', () => {
  assert.throws(() => parseArgs('status', ['--answer', 'x']), /answer/);
  assert.throws(() => parseArgs('run', ['goal', '--bogus']), /bogus/);
  assert.throws(() => parseArgs('run', ['goal', '--cap']), /cap/);
});

test('exit codes follow the spec', () => {
  assert.deepEqual(EXIT, { done: 0, failed: 1, usage: 2, escalated: 3, interrupted: 4, integrity: 5 });
});

test('usage text names the three commands', () => {
  for (const w of ['run', 'status', 'resume']) assert.match(USAGE, new RegExp(w));
});

test('progressLine formats push, pop and delegate events and ignores the rest', () => {
  const pop = progressLine({ ts: 't', type: 'pop', frame: 'F-0007', outcome: 'done', maxContextTokens: 84213 });
  assert.match(pop ?? '', /^F-0007 pop done max=84.213$/);
  const push = progressLine({ ts: 't', type: 'push', frame: 'F-0002', child: 'F-0003', task: 'T-0001' });
  assert.match(push ?? '', /F-0002/);
  assert.match(push ?? '', /F-0003/);
  const del = progressLine({ ts: 't', type: 'delegate', frame: 'F-0003', child: 'F-0004', tier: 'small', outcome: 'done' });
  assert.match(del ?? '', /F-0004/);
  assert.match(del ?? '', /small/);
  assert.match(del ?? '', /done/);
  assert.equal(progressLine({ ts: 't', type: 'usage', frame: 'F-0001' }), undefined);
  assert.equal(progressLine({ ts: 't', type: 'cycle_start', frame: 'F-0001' }), undefined);
});

// ---------------------------------------------------------------- usage errors

test('no command and an unknown command print usage and exit 2', async () => {
  await withCli({}, async (c) => {
    assert.equal(await c.go([]), 2);
    assert.match(c.stdout() + c.stderr(), /anthill-harness/);
    assert.equal(await c.go(['frobnicate']), 2);
  });
});

test('run without a goal, with a bad --cap or a bad --frame-tier exits 2 and creates no run', async () => {
  await withCli({}, async (c) => {
    assert.equal(await c.go(['run']), 2);
    assert.equal(await c.go(['run', 'goal text here', '--cap', 'abc']), 2);
    assert.equal(await c.go(['run', 'goal text here', '--frame-tier', 'huge']), 2);
    assert.equal(await c.go(['run', 'goal text here', '--nope']), 2);
    assert.deepEqual(c.runDirs(), []);
  });
});

test('run in a workdir that is not a git repository exits 2 with a clear message and creates no run', async () => {
  const notRepo: Git = {
    async assertRepo() {
      throw new NotAGitRepo('/work is not a git repository');
    },
    async commitAll() {
      return undefined;
    },
  };
  await withCli({}, async (c) => {
    assert.equal(await c.go(['run', 'goal text here'], { git: notRepo }), 2);
    assert.match(c.stderr() + c.stdout(), /is not a git repository/);
    assert.deepEqual(c.runDirs(), []);
  });
});

test('an invalid config file exits 2 naming the field', async () => {
  await withCli({}, async (c) => {
    const cfg = join(c.dir, 'bad.json');
    writeFileSync(cfg, JSON.stringify({ budget: { cap: 'lots' } }));
    assert.equal(await c.go(['run', 'goal text here', '--config', cfg]), 2);
    assert.match(c.stderr() + c.stdout(), /cap|budget/);
  });
});

test('status with no runs and resume of an unknown run exit 2', async () => {
  await withCli({}, async (c) => {
    assert.equal(await c.go(['status']), 2);
    assert.equal(await c.go(['status', 'no-such-run']), 2);
    assert.equal(await c.go(['resume', 'no-such-run']), 2);
  });
});

// ---------------------------------------------------------------- run end to end

test('run drives a goal to done with the fake provider: run id first, progress, final status, exit 0', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 0);
    const dirs = c.runDirs();
    assert.equal(dirs.length, 1);
    const id = dirs[0]!.replaceAll('\\', '/').split('/').at(-1)!;
    assert.match(id, /^\d{8}-\d{6}-build-the-widget-now$/);
    const o = c.stdout();
    assert.ok(o.includes(id), 'prints the run id');
    assert.ok(o.indexOf(id) < o.indexOf('done'), 'run id comes before the final status');
    assert.match(o, /status done/);
    assert.ok(existsSync(join(dirs[0]!, 'report.md')));
    assert.equal(readFileSync(join(dirs[0]!, 'goal.md'), 'utf8').trim(), 'Build the widget now');
    const rec = await createRunStore(dirs[0]!, fixedClock()).load();
    assert.equal(rec.status, 'done');
    assert.equal(rec.workdir, c.workdir);
  });
});

test('run prints one progress line per push, pop and delegate event', async () => {
  const scripts: Scripts = {
    'F-0001': [approach(), bgDone()],
    'F-0002': [
      approach('root approach'),
      run({ calls: [call('task_create', { title: 'T', summary: 's', description: 'd', acceptance: 'a' }), call('handoff', { context: 'inherit', task: 'T-0001', brief: 'Do the thing', criteria: 'it is done', next: 'start', then: 'complete' })] }),
      run({
        calls: [
          call('judge_step', { child: 'F-0003', verdict: 'accept', reason: 'ok' }),
          call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'met' }),
        ],
      }),
    ],
    'F-0003': [
      approach('step approach'),
      run({ calls: [call('handoff', { context: 'fresh', tier: 'small', brief: 'look around' })] }, { calls: [call('complete_step', { outcome: 'done', summary: 's', assessment: 'a' })] }),
    ],
    'F-0004': [run({ calls: [call('report', { outcome: 'done', summary: 'looked' })] })],
  };
  await withCli(scripts, async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 0);
    const lines = c.stdout().split('\n');
    assert.ok(lines.some((l) => /F-0002/.test(l) && /push/.test(l) && /F-0003/.test(l)), c.stdout());
    assert.ok(lines.some((l) => /F-0003/.test(l) && /delegate/.test(l) && /F-0004/.test(l)), c.stdout());
    assert.ok(lines.some((l) => /pop/.test(l) && /done/.test(l)), c.stdout());
  });
});

test('run treats an existing file argument as the plan: input.md copied, slug from its first heading', async () => {
  await withCli(happy(), async (c) => {
    const plan = join(c.dir, 'plan.md');
    writeFileSync(plan, '# Ship Widget Plan\n\n1. do it\n');
    assert.equal(await c.go(['run', plan]), 0);
    const d = c.runDirs()[0]!;
    assert.match(d.replaceAll('\\', '/'), /\d{8}-\d{6}-ship-widget-plan$/);
    assert.equal(readFileSync(join(d, 'input.md'), 'utf8'), '# Ship Widget Plan\n\n1. do it\n');
    assert.match(readFileSync(join(d, 'goal.md'), 'utf8'), /input\.md/);
  });
});

test('run --cap sets the context cap recorded in the run', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now', '--cap', '400000']), 0);
    const rec = await createRunStore(c.runDirs()[0]!, fixedClock()).load();
    assert.equal(rec.config.budget.cap, 400000);
  });
});

test('run --workdir overrides the current directory', async () => {
  await withCli(happy(), async (c) => {
    const other = join(c.dir, 'other');
    mkdirSync(other);
    writeFileSync(join(other, 'harness.config.json'), JSON.stringify({ lead: { mode: 'plan', map: true } }));
    assert.equal(await c.go(['run', 'Build the widget now', '--workdir', other]), 0);
    assert.deepEqual(c.runDirs(), []);
    const rec = await createRunStore(join(other, '.harness', 'runs', readdirSync(join(other, '.harness', 'runs'))[0]!), fixedClock()).load();
    assert.equal(rec.workdir, other);
  });
});

test('run exits 3 when the run escalates and prints the escalation and the resume command', async () => {
  await withCli(escalating(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 3);
    const o = c.stdout();
    assert.match(o, /E-0001/);
    assert.match(o, /resume/);
    assert.match(o, /--answer/);
  });
});

test('run exits 1 when the run fails', async () => {
  const scripts: Scripts = { 'F-0001': [approach(), once('fail_step', { reason: 'cannot do it' })] };
  await withCli(scripts, async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 1);
    assert.match(c.stdout() + c.stderr(), /failed/);
    assert.ok(existsSync(join(c.runDirs()[0]!, 'report.md')));
  });
});

test('run exits 5 on a provider integrity error', async () => {
  const bad: AgentProvider = {
    id: 'fake',
    capabilities: { nativeContinuation: false, promptCache: false, steer: false },
    runFrame(): FrameRun {
      return {
        interrupt: async () => {},
        [Symbol.asyncIterator]() {
          return {
            next: async () => {
              throw new ProviderIntegrityError('auth check failed: api key present');
            },
          };
        },
      };
    },
    close: async () => {},
  };
  await withCli({}, async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now'], { provider: bad }), 5);
    assert.match(c.stderr() + c.stdout(), /auth check failed/);
    const rec = await createRunStore(c.runDirs()[0]!, fixedClock()).load();
    assert.equal(rec.status, 'failed');
  });
});

// ---------------------------------------------------------------- status

test('status prints the text report for the latest run; --json prints the report object', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 0);
    c.out.length = 0;
    assert.equal(await c.go(['status']), 0);
    assert.match(c.stdout(), /^run \S+  status done  phase finished/m);
    assert.match(c.stdout(), /^goal: Build the widget now$/m);

    c.out.length = 0;
    assert.equal(await c.go(['status', '--json']), 0);
    const j = JSON.parse(c.stdout());
    assert.equal(j.run.status, 'done');
    assert.equal(j.frames.total, 2);
    assert.equal(j.context.cap, DEFAULT_CONFIG.budget.cap);

    const id = c.runDirs()[0]!.replaceAll('\\', '/').split('/').at(-1)!;
    c.out.length = 0;
    assert.equal(await c.go(['status', id, '--events', '2', '--json']), 0);
    assert.equal(JSON.parse(c.stdout()).recentEvents.length, 2);
  });
});

test('status of an escalated run exits 0 and shows the open escalation', async () => {
  await withCli(escalating(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 3);
    c.out.length = 0;
    assert.equal(await c.go(['status']), 0);
    assert.match(c.stdout(), /open escalation: E-0001 Which database\?/);
  });
});

// ---------------------------------------------------------------- resume

test('resume of an escalated run needs --answer (exit 2), then with it continues to done (exit 0)', async () => {
  await withCli(escalating(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 3);
    assert.equal(await c.go(['resume']), 2);
    assert.equal(await c.go(['resume', '--answer', 'sqlite']), 0);
    const rec = await createRunStore(c.runDirs()[0]!, fixedClock()).load();
    assert.equal(rec.status, 'done');
    assert.match(c.stdout(), /status done/);
  });
});

/** Run directory plus its parsed run.json config snapshot and events. */
function snapshotOf(runDir: string): { config: { watchdog: Record<string, unknown>; lead: Record<string, unknown> } } {
  return JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'));
}
function eventsOf(runDir: string): { type: string; [k: string]: unknown }[] {
  return readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

test('resume --config replaces the snapshot watchdog section, keeps other sections and records the change', async () => {
  await withCli(escalating(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 3);
    const runDir = c.runDirs()[0]!;
    const before = snapshotOf(runDir);
    assert.equal(before.config.watchdog.budgetUsd, null);
    const file = join(c.dir, 'raised.json');
    writeFileSync(file, JSON.stringify({ lead: { mode: 'questions' }, watchdog: { budgetUsd: 5 } }));
    assert.equal(await c.go(['resume', '--answer', 'sqlite', '--config', file]), 0);
    const after = snapshotOf(runDir);
    assert.equal(after.config.watchdog.budgetUsd, 5);
    assert.deepEqual(after.config.lead, before.config.lead, 'other sections stay as in the snapshot');
    const changes = eventsOf(runDir).filter((e) => e.type === 'config_change');
    assert.equal(changes.length, 1);
    assert.equal(changes[0]!.section, 'watchdog');
    assert.deepEqual(changes[0]!.from, { budgetUsd: null });
    assert.deepEqual(changes[0]!.to, { budgetUsd: 5 });
    const watch = JSON.parse(readFileSync(join(runDir, 'watch.json'), 'utf8'));
    assert.equal(watch.thresholds.budgetUsd, 5);
  });
});

test('resume --config without a watchdog section leaves the snapshot unchanged and records no event', async () => {
  await withCli(escalating(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 3);
    const runDir = c.runDirs()[0]!;
    const before = snapshotOf(runDir);
    const file = join(c.dir, 'other.json');
    writeFileSync(file, JSON.stringify({ lead: { mode: 'questions' } }));
    assert.equal(await c.go(['resume', '--answer', 'sqlite', '--config', file]), 0);
    assert.deepEqual(snapshotOf(runDir).config, before.config);
    assert.equal(eventsOf(runDir).filter((e) => e.type === 'config_change').length, 0);
  });
});

test('resume at or over the hardStop budget is refused before any provider call, and succeeds once the budget is raised', async () => {
  const scripts: Scripts = {
    'F-0001': [
      approach(),
      run({ calls: [call('escalate', { question: 'Which database?', context: 'two options', options: ['pg', 'sqlite'] })], usage: { input: 100000 } }),
      bgDone(),
    ],
    'F-0002': rootDone(),
  };
  await withCli(scripts, async (c) => {
    writeFileSync(
      join(c.workdir, 'harness.config.json'),
      JSON.stringify({ lead: { mode: 'plan', map: true }, budget: { cap: 1_000_000 }, watchdog: { budgetUsd: 1000 } }),
    );
    assert.equal(await c.go(['run', 'Build the widget now']), 3);
    const runDir = c.runDirs()[0]!;
    const nEvents = eventsOf(runDir).length;
    const tight = join(c.dir, 'tight.json');
    writeFileSync(tight, JSON.stringify({ watchdog: { budgetUsd: 0.01, hardStop: true } }));
    c.err.length = 0;
    assert.equal(await c.go(['resume', '--answer', 'sqlite', '--config', tight]), 2);
    assert.match(c.stderr(), /spent \$/);
    assert.match(c.stderr(), /0\.01/);
    assert.match(c.stderr(), /raise watchdog\.budgetUsd/);
    assert.equal(eventsOf(runDir).length, nEvents, 'a refused resume appends nothing and calls no provider');
    assert.equal((await createRunStore(runDir, fixedClock()).load()).status, 'escalated');

    const raised = join(c.dir, 'raised.json');
    writeFileSync(raised, JSON.stringify({ watchdog: { budgetUsd: 1000, hardStop: true } }));
    assert.equal(await c.go(['resume', '--answer', 'sqlite', '--config', raised]), 0);
  });
});

test('resume refuses a done run (exit 2)', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 0);
    assert.equal(await c.go(['resume']), 2);
  });
});

// ---------------------------------------------------------------- app and provider index

test('buildHarness wires the engine with an injected provider and runs a goal to done', async () => {
  await withCli(happy(), async (c) => {
    const h = await buildHarness(
      { ...DEFAULT_CONFIG, provider: 'fake', lead: { ...DEFAULT_CONFIG.lead, mode: 'plan', map: true } },
      {
        workdir: c.workdir,
        provider: c.provider,
        git: okGit,
        clock: fixedClock('2026-12-20T22:40:00.000Z', 1000),
        retryDelayMs: 0,
      },
    );
    assert.equal(h.provider, c.provider);
    const rec = await h.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    await h.close();
  });
});

test('buildHarness exposes the delegate tool to the frames', async () => {
  const scripts: Scripts = {
    'F-0001': [approach(), bgDone()],
    'F-0002': [
      approach('root approach'),
      run({ calls: [call('handoff', { context: 'fresh', tier: 'small', brief: 'look' })] }),
      run({ calls: [call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'met' })] }),
    ],
    'F-0003': [run({ calls: [call('report', { outcome: 'done', summary: 'looked' })] })],
  };
  await withCli(scripts, async (c) => {
    const h = await buildHarness(
      { ...DEFAULT_CONFIG, provider: 'fake', lead: { ...DEFAULT_CONFIG.lead, mode: 'plan', map: true } },
      { workdir: c.workdir, provider: c.provider, git: okGit, clock: fixedClock('2026-12-20T22:40:00.000Z', 1000), retryDelayMs: 0 },
    );
    const rec = await h.engine.start({ kind: 'text', source: 'Build the widget now' });
    assert.equal(rec.status, 'done');
    assert.ok(c.provider.calls.some((x) => x.request.frameId === 'F-0003'), 'the delegate frame ran');
    await h.close();
  });
});

test('createProvider: fake is not creatable from config (ProviderUnavailable)', async () => {
  await assert.rejects(createProvider({ ...DEFAULT_CONFIG, provider: 'fake', lead: { ...DEFAULT_CONFIG.lead, mode: 'plan', map: true } }), ProviderUnavailable);
});

// ---------------------------------------------------------------- --config on status and resume (ANT-80)

test('parseArgs accepts --config on status and resume', () => {
  assert.equal(parseArgs('status', ['--config', 'c.json']).flags.get('config'), 'c.json');
  assert.equal(parseArgs('resume', ['--config=c.json', '--answer', 'x']).flags.get('config'), 'c.json');
});

/** Moves the runs directory of a finished run to `custom-runs` and writes a config file naming it. */
function relocateRuns(c: Cli): string {
  renameSync(c.runsDir, join(c.workdir, 'custom-runs'));
  const cfg = join(c.dir, 'runs.json');
  writeFileSync(cfg, JSON.stringify({ runsDir: 'custom-runs' }));
  return cfg;
}

test('status --config locates the runs directory from the config file', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 0);
    const cfg = relocateRuns(c);
    c.out.length = 0;
    assert.equal(await c.go(['status']), 2, 'default runs directory no longer holds the run');
    assert.equal(await c.go(['status', '--config', cfg]), 0);
    assert.match(c.stdout(), /^goal: Build the widget now$/m);
    c.out.length = 0;
    assert.equal(await c.go(['status', '--config', cfg, '--json']), 0);
    assert.equal(JSON.parse(c.stdout()).run.status, 'done');
  });
});

test('status with an invalid --config file exits 2', async () => {
  await withCli({}, async (c) => {
    const cfg = join(c.dir, 'bad.json');
    writeFileSync(cfg, JSON.stringify({ budget: { cap: 'lots' } }));
    assert.equal(await c.go(['status', '--config', cfg]), 2);
    assert.match(c.stderr() + c.stdout(), /cap|budget/);
  });
});

test('resume with an invalid --config file exits 2', async () => {
  await withCli({}, async (c) => {
    const cfg = join(c.dir, 'bad.json');
    writeFileSync(cfg, JSON.stringify({ budget: { cap: 'lots' } }));
    assert.equal(await c.go(['resume', '--config', cfg]), 2);
    assert.match(c.stderr() + c.stdout(), /cap|budget/);
  });
});

test('resume --config finds the run in the configured runs directory', async () => {
  await withCli(escalating(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 3);
    const cfg = relocateRuns(c);
    c.err.length = 0;
    assert.equal(await c.go(['resume']), 2);
    assert.match(c.stderr(), /no runs in/, 'without --config the default runs directory is searched');
    c.err.length = 0;
    assert.equal(await c.go(['resume', '--config', cfg]), 2);
    assert.match(c.stderr(), /escalated/, 'with --config the run is found and needs --answer');
    assert.doesNotMatch(c.stderr(), /no runs in/);
  });
});

// ---------------------------------------------------------------- --log-dir (ANT-86)

test('parseArgs accepts --log-dir on run, status, resume and metrics', () => {
  for (const cmd of ['run', 'status', 'resume', 'metrics']) {
    const args = cmd === 'run' ? ['goal', '--log-dir', '/l'] : ['--log-dir=/l'];
    assert.equal(parseArgs(cmd, args).flags.get('log-dir'), '/l', cmd);
  }
});

test('usage text names metrics and --log-dir', () => {
  assert.match(USAGE, /metrics/);
  assert.match(USAGE, /--log-dir/);
});

test('run --log-dir <abs> places the run under it; the default runs directory holds no run', async () => {
  await withCli(happy(), async (c) => {
    const logDir = join(c.dir, 'logs');
    assert.equal(await c.go(['run', 'Build the widget now', '--log-dir', logDir]), 0);
    assert.equal(runNames(logDir).length, 1);
    assert.ok(existsSync(join(logDir, runNames(logDir)[0]!, 'report.md')));
    assert.deepEqual(c.runDirs(), []);
    c.out.length = 0;
    assert.equal(await c.go(['status']), 2, 'without --log-dir the run is not found');
    assert.equal(await c.go(['status', '--log-dir', logDir]), 0);
    assert.match(c.stdout(), /^goal: Build the widget now$/m);
  });
});

test('--log-dir is resolved against the CLI cwd', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now', '--log-dir', 'rel-logs']), 0);
    assert.equal(runNames(resolve(c.workdir, 'rel-logs')).length, 1);
    assert.deepEqual(c.runDirs(), []);
    assert.equal(await c.go(['status', '--log-dir', 'rel-logs']), 0);
  });
});

test('config key logDir (via --config) places and finds runs', async () => {
  await withCli(happy(), async (c) => {
    const logDir = join(c.dir, 'cfg-logs');
    const cfg = join(c.dir, 'log.json');
    writeFileSync(cfg, JSON.stringify({ logDir }));
    assert.equal(await c.go(['run', 'Build the widget now', '--config', cfg]), 0);
    assert.equal(runNames(logDir).length, 1);
    assert.deepEqual(c.runDirs(), []);
    assert.equal(await c.go(['status', '--config', cfg]), 0);
  });
});

test('resume --log-dir finds an escalated run and accepts --answer', async () => {
  await withCli(escalating(), async (c) => {
    const logDir = join(c.dir, 'logs');
    assert.equal(await c.go(['run', 'Build the widget now', '--log-dir', logDir]), 3);
    c.err.length = 0;
    assert.equal(await c.go(['resume']), 2);
    assert.match(c.stderr(), /no runs in/);
    c.err.length = 0;
    assert.equal(await c.go(['resume', '--log-dir', logDir]), 2);
    assert.match(c.stderr(), /escalated/);
    assert.equal(await c.go(['resume', '--log-dir', logDir, '--answer', 'sqlite']), 0);
    const rec = await createRunStore(join(logDir, runNames(logDir)[0]!), fixedClock()).load();
    assert.equal(rec.status, 'done');
  });
});

// ---------------------------------------------------------------- metrics (ANT-86)

test('metrics prints the frame tree, by-tier and total lines', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 0);
    c.out.length = 0;
    assert.equal(await c.go(['metrics']), 0);
    const o = c.stdout();
    assert.match(o, /F-0001 background/);
    assert.match(o, /F-0002 /);
    assert.match(o, /^by tier:/m);
    assert.match(o, /^total:/m);
    const id = c.runDirs()[0]!.replaceAll('\\', '/').split('/').at(-1)!;
    c.out.length = 0;
    assert.equal(await c.go(['metrics', id]), 0);
    assert.match(c.stdout(), /F-0001 background/);
  });
});

test('metrics --json parses with frames, byTier and total', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 0);
    c.out.length = 0;
    assert.equal(await c.go(['metrics', '--json']), 0);
    const j = JSON.parse(c.stdout());
    assert.ok(Array.isArray(j.frames));
    assert.ok(j.frames.length >= 1);
    assert.ok(j.byTier.small && j.byTier.medium && j.byTier.large);
    assert.equal(typeof j.total.requests, 'number');
    assert.equal(j.run.status, 'done');
  });
});

test('metrics --json and metrics.json carry parentAtPush and reReads', async () => {
  const scripts: Scripts = {
    'F-0001': [approach('bg approach'), bgDone()],
    'F-0002': [
      run({ text: 'root approach', usage: { contextTokens: 1000 } }),
      run({
        calls: [
          { builtin: 'read', input: { file_path: 'a.ts' } },
          call('handoff', { context: 'inherit', brief: 'Do the thing', criteria: 'it is done', next: 'start', then: 'complete' }),
        ],
        usage: { contextTokens: 4000 },
      }),
      run({ calls: [call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'met' })] }),
    ],
    'F-0003': [
      run({
        text: 'step approach',
        calls: [
          { builtin: 'read', input: { file_path: 'a.ts' } },
          call('complete_step', { outcome: 'done', summary: 's', assessment: 'a' }),
        ],
      }),
    ],
  };
  await withCli(scripts, async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 0);
    c.out.length = 0;
    assert.equal(await c.go(['metrics', '--json']), 0);
    const saved = JSON.parse(readFileSync(join(c.runDirs()[0]!, 'metrics.json'), 'utf8'));
    for (const report of [JSON.parse(c.stdout()), saved]) {
      const step = report.frames.find((f: { id: string }) => f.id === 'F-0002').children[0];
      assert.deepEqual(step.parentAtPush, { sinceAnchor: 3000, contextTokens: 4000 });
      assert.equal(step.reReads, 1);
    }
  });
});

test('metrics --log-dir finds a run placed by run --log-dir; unknown run exits 2', async () => {
  await withCli(happy(), async (c) => {
    const logDir = join(c.dir, 'logs');
    assert.equal(await c.go(['run', 'Build the widget now', '--log-dir', logDir]), 0);
    c.out.length = 0;
    assert.equal(await c.go(['metrics']), 2);
    assert.equal(await c.go(['metrics', '--log-dir', logDir]), 0);
    assert.match(c.stdout(), /F-0001 background/);
    assert.equal(await c.go(['metrics', 'no-such-run', '--log-dir', logDir]), 2);
  });
});

test('a finished run writes metrics.json and appends a line to runs.jsonl in the runs directory', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 0);
    const dir = c.runDirs()[0]!;
    const m = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8'));
    assert.ok(m.byTier && m.total && m.frames);
    const lines = readFileSync(join(c.runsDir, 'runs.jsonl'), 'utf8').trim().split('\n');
    assert.equal(lines.length, 1);
    assert.equal(typeof JSON.parse(lines[0]!), 'object');
  });
});

// ---------------------------------------------------------------- entry check through a symlink (ANT-80)

test('the CLI runs when started through a symlink to cli.ts', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-link-'));
  try {
    const root = join(import.meta.dirname, '..');
    const link = join(dir, 'anthill-harness.ts');
    try {
      symlinkSync(join(root, 'src', 'cli.ts'), link);
    } catch {
      t.skip('symlinks not permitted here');
      return;
    }
    const r = spawnSync(process.execPath, ['--import', 'tsx', link, '--help'], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /anthill-harness/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- answer (ANT-85)

test('answer: parseArgs takes workdir, config and log-dir and rejects --json', () => {
  const p = parseArgs('answer', ['run-1', 'sqlite', '--workdir', '/w', '--config', 'c.json', '--log-dir', '/l']);
  assert.deepEqual(p.positionals, ['run-1', 'sqlite']);
  assert.equal(p.flags.get('log-dir'), '/l');
  assert.throws(() => parseArgs('answer', ['run-1', 'x', '--json']), /json/);
});

test('answer: USAGE names the command and its arguments', () => {
  assert.match(USAGE, /answer <run-id> <text>/);
});

test('answer resumes an escalated run to done with the answer text', async () => {
  await withCli(escalating(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 3);
    const dir = c.runDirs()[0]!;
    const id = runNames(c.runsDir)[0]!;
    assert.match(c.stdout(), /anthill-harness answer/);
    assert.equal(await c.go(['answer', id, 'sqlite']), 0);
    const rec = await createRunStore(dir, fixedClock()).load();
    assert.equal(rec.status, 'done');
    const escDir = join(dir, 'escalations');
    const files = readdirSync(escDir);
    assert.ok(files.length >= 1);
    assert.match(readFileSync(join(escDir, files[0]!), 'utf8'), /sqlite/);
  });
});

test('answer on a run that is not escalated exits 2', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 0);
    const id = runNames(c.runsDir)[0]!;
    c.err.length = 0;
    assert.equal(await c.go(['answer', id, 'sqlite']), 2);
    assert.match(c.stderr(), /escalated/);
  });
});

test('answer with the wrong argument count exits 2', async () => {
  await withCli(escalating(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 3);
    const id = runNames(c.runsDir)[0]!;
    assert.equal(await c.go(['answer', id]), 2);
    assert.equal(await c.go(['answer']), 2);
    assert.equal(await c.go(['answer', id, 'a', 'b']), 2);
    const rec = await createRunStore(c.runDirs()[0]!, fixedClock()).load();
    assert.equal(rec.status, 'escalated');
  });
});

test('answer for an unknown run exits 2', async () => {
  await withCli(escalating(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now']), 3);
    assert.equal(await c.go(['answer', 'nope', 'x']), 2);
  });
});

test('answer --log-dir finds the run', async () => {
  await withCli(escalating(), async (c) => {
    const logDir = join(c.dir, 'logs');
    assert.equal(await c.go(['run', 'Build the widget now', '--log-dir', logDir]), 3);
    const id = runNames(logDir)[0]!;
    assert.equal(await c.go(['answer', id, 'sqlite', '--log-dir', logDir]), 0);
    const rec = await createRunStore(join(logDir, id), fixedClock()).load();
    assert.equal(rec.status, 'done');
  });
});

// ---------------------------------------------------------------- --goal-file and own-directory refusal

test('run --goal-file gives the same goal.md and charter as the same text as an argument', async () => {
  const goal = ['Build the widget now', '', 'Second paragraph of the goal.', ''].join('\n');
  let argGoal = '';
  let argCharter = '';
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', goal]), 0);
    const d = c.runDirs()[0]!;
    argGoal = readFileSync(join(d, 'goal.md'), 'utf8');
    argCharter = readFileSync(join(d, 'charter.md'), 'utf8');
  });
  await withCli(happy(), async (c) => {
    const f = join(c.dir, 'goal.txt');
    writeFileSync(f, goal);
    assert.equal(await c.go(['run', '--goal-file', f]), 0);
    const d = c.runDirs()[0]!;
    assert.equal(readFileSync(join(d, 'goal.md'), 'utf8'), argGoal);
    assert.equal(readFileSync(join(d, 'charter.md'), 'utf8'), argCharter);
    assert.equal(existsSync(join(d, 'input.md')), false, 'the file text is a goal, not a plan file');
  });
});

test('run --goal-file resolves a relative path against the cwd', async () => {
  await withCli(happy(), async (c) => {
    writeFileSync(join(c.workdir, 'g.txt'), 'Build the widget now');
    assert.equal(await c.go(['run', '--goal-file', 'g.txt']), 0);
    assert.equal(c.runDirs().length, 1);
  });
});

test('run with both a goal argument and --goal-file exits 2 and creates no run', async () => {
  await withCli(happy(), async (c) => {
    const f = join(c.dir, 'goal.txt');
    writeFileSync(f, 'Build the widget now');
    assert.equal(await c.go(['run', 'Build the widget now', '--goal-file', f]), 2);
    assert.deepEqual(c.runDirs(), []);
  });
});

test('run --goal-file with a missing file exits 2 and creates no run', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', '--goal-file', join(c.dir, 'nope.txt')]), 2);
    assert.deepEqual(c.runDirs(), []);
  });
});

test('run refuses the harness own directory as workdir: exit 2 naming it and --workdir, no run', async () => {
  await withCli(happy(), async (c) => {
    assert.equal(await c.go(['run', 'Build the widget now'], { harnessDir: c.workdir }), 2);
    assert.ok(c.stderr().includes(c.workdir), 'names the directory');
    assert.match(c.stderr(), /--workdir/);
    assert.deepEqual(c.runDirs(), []);
    c.err.length = 0;
    assert.equal(await c.go(['run', 'Build the widget now', '--workdir', c.workdir], { harnessDir: c.workdir }), 2);
    assert.deepEqual(c.runDirs(), []);
  });
});

test('run in another directory is allowed when the harness own directory differs', async () => {
  await withCli(happy(), async (c) => {
    const own = join(c.dir, 'own');
    mkdirSync(own);
    assert.equal(await c.go(['run', 'Build the widget now'], { harnessDir: own }), 0);
  });
});

// ---------------------------------------------------------------- default (questions) mode

test('run under the default questions mode: state, descend, answer reach done through the CLI', async () => {
  const scripts: Scripts = {
    'F-0001': [
      approach('root approach'),
      once('state', {
        want: 'Improve the widget',
        picture: ['nothing measured yet'],
        readings: ['the widget should be faster', 'the widget should be easier to measure'],
        row: [
          { name: 'measure', why: 'timing may be cheap to measure', standing: 'untried' },
          { name: 'rewrite', why: 'a second bet, so the row is not a row of one (ANT-127)', standing: 'untried' },
        ],
        assumptions: [{ what: 'timing is cheap', check: 'run the timer once' }],
      }),
      once('descend', {
        bet: 'measure',
        for: 'a baseline timing',
        expect: 'timing is cheap to get',
        changes: 'nothing',
        worth: 'a cheap baseline is worth a few minutes',
        compared: 'nothing, because this is a test',
        how: 'child',
      }),
      once('state', {
        want: 'Improve the widget',
        picture: ['nothing measured yet', 'timing is cheap'],
        row: [{ name: 'measure', why: 'timing may be cheap to measure', standing: 'good-enough' }],
      }),
      once('answer', { happened: ['widget improved'], surprise: 'none', left: 'nothing', ground: 'want-met' }),
    ],
    'F-0002': [approach('child approach'), once('answer', { happened: ['timing is cheap'], surprise: 'none', left: 'nothing', ground: 'worth-spent' })],
  };
  await withCli(
    scripts,
    async (c) => {
      assert.equal(await c.go(['run', 'Improve the widget now']), 0, c.stderr() + c.stdout());
      assert.match(c.stdout(), /status done/);
    },
    { questions: true },
  );
});

// ---------------------------------------------------------------- the inspector commands (ANT-124)

test('USAGE lists inspect, serve and mcp with --runs', () => {
  for (const w of ['inspect', 'serve', 'mcp']) assert.match(USAGE, new RegExp(w));
  assert.match(USAGE, /--runs/);
});

test('parseArgs accepts --runs and --port for the inspector commands and rejects them elsewhere', () => {
  const p = parseArgs('serve', ['--runs', '/r', '--port', '0']);
  assert.equal(p.flags.get('runs'), '/r');
  assert.equal(p.flags.get('port'), '0');
  assert.equal(parseArgs('inspect', ['run-x', '--runs', '/r']).positionals[0], 'run-x');
  assert.throws(() => parseArgs('status', ['--port', '1']), /port/);
});

test('serve without --runs is a usage error', async () => {
  await withCli({}, async (c) => {
    assert.equal(await c.go(['serve']), EXIT.usage);
    assert.match(c.stderr(), /runs/);
  });
});

test('inspect of an unknown run exits 2 and names the run', async () => {
  await withCli({}, async (c) => {
    assert.equal(await c.go(['inspect', 'no-such-run', '--runs', c.runsDir]), EXIT.usage);
    assert.match(c.stderr(), /no-such-run/);
  });
});

test('serve with a bad --port is a usage error', async () => {
  await withCli({}, async (c) => {
    assert.equal(await c.go(['serve', '--runs', c.runsDir, '--port', 'abc']), EXIT.usage);
  });
});

// ---------------------------------------------------------------- provider gate (ANT-128)

test('run with config provider fake and no injected provider is refused, naming claude and openai', async () => {
  await withCli(happy(), async (c) => {
    const cfg = join(c.dir, 'fake-provider.json');
    writeFileSync(cfg, JSON.stringify({ provider: 'fake' }));
    const code = await main(['run', 'Build the widget now', '--config', cfg], {
      git: okGit,
      clock: fixedClock('2026-12-20T22:40:00.000Z', 1000),
      cwd: c.workdir,
      stdout: (t) => void c.out.push(t),
      stderr: (t) => void c.err.push(t),
      retryDelayMs: 0,
      signals: false,
    });
    assert.equal(code, EXIT.usage);
    assert.match(c.stderr(), /provider "fake" is not available on the command line; only "claude" and "openai" are/);
    assert.equal(c.runDirs().length, 0, 'no run was started');
  });
});

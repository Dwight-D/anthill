import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { EXIT, USAGE, main, parseArgs, progressLine, type CliDeps } from '../src/cli.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { Git } from '../src/core/git.ts';
import { fmt } from '../src/core/engine/status.ts';
import { followRun, watchLine } from '../src/core/engine/watch-follow.ts';
import { createRunStore, type RunStatus } from '../src/core/store/run-store.ts';
import type { HarnessEvent } from '../src/core/store/event-log.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeCall, type FakeRunScript } from '../src/providers/fake/script.ts';

const okGit: Git = {
  async assertRepo() {},
  async commitAll() {
    return 'abc1234';
  },
};

const ev = (type: string, extra: Record<string, unknown> = {}): HarnessEvent => ({ ts: '2026-12-20T22:40:00Z', type, ...extra }) as HarnessEvent;
const line = (type: string, extra: Record<string, unknown> = {}): string => JSON.stringify(ev(type, extra));

// ---------------------------------------------------------------- watchLine

test('watchLine formats push, pop and judge', () => {
  assert.equal(watchLine(ev('push', { frame: 'F-0002', child: 'F-0003', task: 'T-0001' })), 'F-0002 push F-0003 task=T-0001');
  assert.equal(watchLine(ev('push', { frame: 'F-0002', child: 'F-0003' })), 'F-0002 push F-0003');
  assert.equal(watchLine(ev('pop', { frame: 'F-0007', outcome: 'done', maxContextTokens: 84213 })), `F-0007 pop done max=${fmt(84213)}`);
  assert.equal(watchLine(ev('judge', { frame: 'F-0002', child: 'F-0003', verdict: 'accept', task: 'T-0001' })), 'F-0002 judge F-0003 accept task=T-0001');
  assert.equal(watchLine(ev('judge', { frame: 'F-0002', child: 'F-0003', verdict: 'rework' })), 'F-0002 judge F-0003 rework');
});

test('watchLine formats watchdog alerts, clears and the stop', () => {
  assert.equal(
    watchLine(ev('watchdog', { frame: 'F-0003', rule: 'context', scope: 'frame', value: 45000, threshold: 40000 })),
    `F-0003 watchdog context value=${fmt(45000)} threshold=${fmt(40000)}`,
  );
  assert.equal(watchLine(ev('watchdog', { rule: 'stall', scope: 'run', value: 700, threshold: 600 })), '- watchdog stall value=700s threshold=600s');
  assert.equal(
    watchLine(ev('watchdog', { frame: 'F-0002', rule: 'budget_usd', scope: 'run', value: 0.8, threshold: 0.5 })),
    'F-0002 watchdog budget_usd value=$0.80 threshold=$0.50',
  );
  assert.equal(
    watchLine(ev('watchdog_clear', { frame: 'F-0003', rule: 'context', scope: 'frame', value: 100, threshold: 40000, reason: 'below' })),
    'F-0003 watchdog clear context value=100 (below)',
  );
  assert.equal(
    watchLine(ev('watchdog_clear', { frame: 'F-0003', rule: 'retries', scope: 'frame', value: 3, threshold: 3, reason: 'ended' })),
    'F-0003 watchdog clear retries value=3 (ended)',
  );
  assert.equal(
    watchLine(ev('watchdog_stop', { frame: 'F-0002', rule: 'budget_usd', value: 0.8, threshold: 0.5 })),
    'F-0002 watchdog STOP budget_usd value=$0.80 threshold=$0.50: run interrupted, resumable',
  );
  assert.equal(
    watchLine(ev('watchdog_stop', { rule: 'budget_tokens', value: 52000, threshold: 50000 })),
    `- watchdog STOP budget_tokens value=${fmt(52000)} threshold=${fmt(50000)}: run interrupted, resumable`,
  );
});

test('watchLine formats the run end and ignores every other type', () => {
  assert.equal(watchLine(ev('run_end', { status: 'done' })), 'run end done');
  for (const t of ['usage', 'cycle_start', 'cycle_end', 'frame_start', 'tool_call', 'tool_result', 'run_start', 'budget_soft']) {
    assert.equal(watchLine(ev(t, { frame: 'F-0001' })), undefined, t);
  }
});

test('progressLine returns the watchdog lines so run and resume print alerts', () => {
  const alert = ev('watchdog', { frame: 'F-0003', rule: 'context', scope: 'frame', value: 45000, threshold: 40000 });
  assert.equal(progressLine(alert), watchLine(alert));
  assert.ok(progressLine(alert));
  const stop = ev('watchdog_stop', { frame: 'F-0002', rule: 'budget_usd', value: 0.8, threshold: 0.5 });
  assert.equal(progressLine(stop), watchLine(stop));
  assert.match(progressLine(stop) ?? '', /STOP/);
});

// ---------------------------------------------------------------- run directory fixtures

interface Fx {
  dir: string;
  workdir: string;
  runsDir: string;
  /** Creates a run directory with run.json (`status`) and the given raw event lines. */
  makeRun(id: string, status: RunStatus, lines?: string[], opts?: { lock?: { pid: number; host?: string } }): Promise<string>;
}

async function withFx(fn: (fx: Fx) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-watch-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    const runsDir = join(workdir, '.harness', 'runs');
    const clock = fixedClock('2026-12-20T22:40:00.000Z', 1000);
    await fn({
      dir,
      workdir,
      runsDir,
      async makeRun(id, status, lines = [], opts) {
        const runDir = join(runsDir, id);
        const config: HarnessConfig = { ...DEFAULT_CONFIG, provider: 'fake' };
        await createRunStore(runDir, clock).create({
          schema: 1,
          id,
          status,
          phase: status === 'running' ? 'main' : 'finished',
          workdir,
          provider: 'fake',
          input: { kind: 'text', source: 'goal' },
          stack: [],
          config,
        });
        writeFileSync(join(runDir, 'events.jsonl'), lines.map((l) => l + '\n').join(''));
        if (opts?.lock) {
          writeFileSync(
            join(runDir, 'run.lock'),
            JSON.stringify({ pid: opts.lock.pid, host: opts.lock.host ?? hostname(), startedAt: '2026-12-20T22:40:00Z' }),
          );
        }
        return runDir;
      },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function deadPid(): number {
  const r = spawnSync(process.execPath, ['-e', '0']);
  assert.ok(r.pid);
  return r.pid;
}

const FINISHED_EVENTS = [
  line('run_start', { input: 'goal' }),
  line('frame_start', { frame: 'F-0002', kind: 'step', tier: 'large', cap: 300000 }),
  line('usage', { frame: 'F-0002', input: 1, output: 1, contextTokens: 2 }),
  line('push', { frame: 'F-0002', child: 'F-0003', task: 'T-0001' }),
  line('watchdog', { frame: 'F-0003', rule: 'context', scope: 'frame', value: 45000, threshold: 40000 }),
  line('pop', { frame: 'F-0003', outcome: 'done', maxContextTokens: 84213 }),
  line('judge', { frame: 'F-0002', child: 'F-0003', verdict: 'accept', task: 'T-0001' }),
];

// ---------------------------------------------------------------- followRun

test('followRun on a finished run prints every watch line and the end line, then returns', async () => {
  await withFx(async (fx) => {
    const runDir = await fx.makeRun('r1', 'done', FINISHED_EVENTS);
    const out: string[] = [];
    const res = await followRun(runDir, { out: (l) => void out.push(l), pollMs: 1, sleep: async () => assert.fail('no sleep on a finished run') });
    assert.deepEqual(res, { status: 'done', ended: 'finished' });
    assert.deepEqual(out, [
      'F-0002 push F-0003 task=T-0001',
      `F-0003 watchdog context value=${fmt(45000)} threshold=${fmt(40000)}`,
      `F-0003 pop done max=${fmt(84213)}`,
      'F-0002 judge F-0003 accept task=T-0001',
      'run r1 done',
    ]);
  });
});

test('followRun skips unparseable complete lines and tolerates a missing events file', async () => {
  await withFx(async (fx) => {
    const runDir = await fx.makeRun('r1', 'failed', ['not json', line('push', { frame: 'F-0001', child: 'F-0002' })]);
    const out: string[] = [];
    assert.deepEqual(await followRun(runDir, { out: (l) => void out.push(l), pollMs: 1 }), { status: 'failed', ended: 'finished' });
    assert.deepEqual(out, ['F-0001 push F-0002', 'run r1 failed']);

    const bare = await fx.makeRun('r2', 'done');
    rmSync(join(bare, 'events.jsonl'));
    const out2: string[] = [];
    assert.deepEqual(await followRun(bare, { out: (l) => void out2.push(l), pollMs: 1 }), { status: 'done', ended: 'finished' });
    assert.deepEqual(out2, ['run r2 done']);
  });
});

test('followRun on a live run polls until the lock is gone and the status is final', async () => {
  await withFx(async (fx) => {
    const runDir = await fx.makeRun('r1', 'running', [line('push', { frame: 'F-0001', child: 'F-0002' })], { lock: { pid: process.pid } });
    const out: string[] = [];
    let sleeps = 0;
    const res = await followRun(runDir, {
      out: (l) => void out.push(l),
      pollMs: 5,
      sleep: async () => {
        sleeps += 1;
        if (sleeps === 1) {
          assert.deepEqual(out, ['F-0001 push F-0002']);
          appendFileSync(join(runDir, 'events.jsonl'), line('pop', { frame: 'F-0002', outcome: 'done', maxContextTokens: 10 }) + '\n');
          appendFileSync(join(runDir, 'events.jsonl'), line('watchdog', { frame: 'F-0001', rule: 'stall', scope: 'run', value: 700, threshold: 600 }) + '\n');
        } else {
          appendFileSync(join(runDir, 'events.jsonl'), line('judge', { frame: 'F-0001', child: 'F-0002', verdict: 'accept' }) + '\n');
          await createRunStore(runDir, fixedClock()).update({ status: 'done', phase: 'finished' });
          rmSync(join(runDir, 'run.lock'));
        }
      },
    });
    assert.deepEqual(res, { status: 'done', ended: 'finished' });
    assert.ok(sleeps >= 2);
    assert.deepEqual(out, [
      'F-0001 push F-0002',
      'F-0002 pop done max=10',
      'F-0001 watchdog stall value=700s threshold=600s',
      'F-0001 judge F-0002 accept',
      'run r1 done',
    ]);
  });
});

test('followRun with a dead lock holder and status running ends as process_gone', async () => {
  await withFx(async (fx) => {
    const runDir = await fx.makeRun('r1', 'running', [line('push', { frame: 'F-0001', child: 'F-0002' })], { lock: { pid: deadPid() } });
    const out: string[] = [];
    const res = await followRun(runDir, { out: (l) => void out.push(l), pollMs: 1, sleep: async () => assert.fail('no sleep: the holder is gone') });
    assert.deepEqual(res, { status: 'running', ended: 'process_gone' });
    assert.deepEqual(out, ['F-0001 push F-0002', 'run r1 stopped: no live process (status running)']);
  });
});

test('followRun with no lock and status running ends as process_gone', async () => {
  await withFx(async (fx) => {
    const runDir = await fx.makeRun('r1', 'running');
    const out: string[] = [];
    const res = await followRun(runDir, { out: (l) => void out.push(l), pollMs: 1, sleep: async () => {} });
    assert.deepEqual(res, { status: 'running', ended: 'process_gone' });
    assert.equal(out.at(-1), 'run r1 stopped: no live process (status running)');
  });
});

test('followRun with a dead lock holder and a final status is a normal finish', async () => {
  await withFx(async (fx) => {
    const runDir = await fx.makeRun('r1', 'interrupted', [], { lock: { pid: deadPid() } });
    const out: string[] = [];
    const res = await followRun(runDir, { out: (l) => void out.push(l), pollMs: 1 });
    assert.deepEqual(res, { status: 'interrupted', ended: 'finished' });
    assert.deepEqual(out, ['run r1 interrupted']);
  });
});

test('followRun holds back a partial last line until it is complete', async () => {
  await withFx(async (fx) => {
    const runDir = await fx.makeRun('r1', 'running', [], { lock: { pid: process.pid } });
    const first = line('push', { frame: 'F-0001', child: 'F-0002' });
    const second = line('pop', { frame: 'F-0002', outcome: 'done', maxContextTokens: 10 });
    const cut = Math.floor(second.length / 2);
    writeFileSync(join(runDir, 'events.jsonl'), first + '\n' + second.slice(0, cut));
    const out: string[] = [];
    let sleeps = 0;
    const res = await followRun(runDir, {
      out: (l) => void out.push(l),
      pollMs: 1,
      sleep: async () => {
        sleeps += 1;
        if (sleeps === 1) {
          assert.deepEqual(out, ['F-0001 push F-0002'], 'the partial line is not printed');
          appendFileSync(join(runDir, 'events.jsonl'), second.slice(cut));
          return;
        }
        if (sleeps === 2) {
          assert.deepEqual(out, ['F-0001 push F-0002'], 'still no newline, still held back');
          appendFileSync(join(runDir, 'events.jsonl'), '\n');
          return;
        }
        await createRunStore(runDir, fixedClock()).update({ status: 'done', phase: 'finished' });
        rmSync(join(runDir, 'run.lock'));
      },
    });
    assert.equal(res.status, 'done');
    assert.deepEqual(out, ['F-0001 push F-0002', 'F-0002 pop done max=10', 'run r1 done']);
  });
});

// ---------------------------------------------------------------- CLI

test('parseArgs accepts the watch options and rejects others', () => {
  const p = parseArgs('watch', ['run-1', '--workdir', '/w', '--log-dir', 'logs', '--config', 'c.json']);
  assert.deepEqual(p.positionals, ['run-1']);
  assert.equal(p.flags.get('workdir'), '/w');
  assert.equal(p.flags.get('log-dir'), 'logs');
  assert.equal(p.flags.get('config'), 'c.json');
  assert.throws(() => parseArgs('watch', ['--json']), /json/);
  assert.throws(() => parseArgs('watch', ['--events', '3']), /events/);
});

test('usage text names watch', () => {
  assert.match(USAGE, /watch/);
});

interface Cli {
  out: string[];
  err: string[];
  go(argv: string[], extra?: Partial<CliDeps>): Promise<number>;
  stdout(): string;
}

function cliFor(fx: Fx, provider = new FakeProvider({ scripts: () => undefined as unknown as FakeRunScript })): Cli {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    go: (argv, extra) =>
      main(argv, {
        provider,
        git: okGit,
        clock: fixedClock('2026-12-20T22:40:00.000Z', 1000),
        cwd: fx.workdir,
        stdout: (t) => void out.push(t),
        stderr: (t) => void err.push(t),
        retryDelayMs: 0,
        signals: false,
        pollMs: 1,
        ...extra,
      }),
    stdout: () => out.join(''),
  };
}

test('watch exits with the run exit code: done 0, failed 1, escalated 3, interrupted 4', async () => {
  const cases: [RunStatus, number][] = [
    ['done', EXIT.done],
    ['failed', EXIT.failed],
    ['escalated', EXIT.escalated],
    ['interrupted', EXIT.interrupted],
  ];
  for (const [status, code] of cases) {
    await withFx(async (fx) => {
      const runDir = await fx.makeRun('20261220-224000-r', status, FINISHED_EVENTS);
      const c = cliFor(fx);
      assert.equal(await c.go(['watch']), code, status);
      const lines = c.stdout().split('\n');
      assert.match(lines[0]!, /^watch 20261220-224000-r /);
      assert.equal(lines[0]!.split('\\').join('/'), `watch 20261220-224000-r ${runDir}`.split('\\').join('/'));
      assert.ok(lines.includes('F-0002 push F-0003 task=T-0001'));
      assert.ok(lines.includes(`F-0003 pop done max=${fmt(84213)}`));
      assert.ok(lines.includes('F-0002 judge F-0003 accept task=T-0001'));
      assert.ok(lines.includes(`F-0003 watchdog context value=${fmt(45000)} threshold=${fmt(40000)}`));
      assert.ok(lines.includes(`run 20261220-224000-r ${status}`));
    });
  }
});

test('watch takes a run id, --workdir and --log-dir', async () => {
  await withFx(async (fx) => {
    await fx.makeRun('20261220-224000-a', 'done', [line('push', { frame: 'F-0001', child: 'F-0002' })]);
    await fx.makeRun('20261221-000000-b', 'failed', [line('push', { frame: 'F-0001', child: 'F-0009' })]);
    const c = cliFor(fx);
    assert.equal(await c.go(['watch', '20261220-224000-a']), 0);
    assert.match(c.stdout(), /F-0001 push F-0002/);
    assert.doesNotMatch(c.stdout(), /F-0009/);

    const c2 = cliFor(fx);
    assert.equal(await c2.go(['watch', '--workdir', fx.workdir, '--log-dir', fx.runsDir], { cwd: fx.dir }), 1, 'latest run is the failed one');
    assert.match(c2.stdout(), /F-0009/);
  });
});

test('watch exits 2 for an unknown run, for no runs and for two run ids', async () => {
  await withFx(async (fx) => {
    const c = cliFor(fx);
    assert.equal(await c.go(['watch']), 2);
    assert.equal(await c.go(['watch', 'nope']), 2);
    await fx.makeRun('r1', 'done');
    assert.equal(await c.go(['watch', 'nope']), 2);
    assert.equal(await c.go(['watch', 'r1', 'r2']), 2);
  });
});

test('watch on a live run follows appended events and exits with the final status', async () => {
  await withFx(async (fx) => {
    const runDir = await fx.makeRun('20261220-224000-live', 'running', [line('push', { frame: 'F-0001', child: 'F-0002' })], { lock: { pid: process.pid } });
    let n = 0;
    const c = cliFor(fx);
    const code = await c.go(['watch'], {
      sleep: async () => {
        n += 1;
        appendFileSync(join(runDir, 'events.jsonl'), line('watchdog', { frame: 'F-0002', rule: 'budget_tokens', scope: 'run', value: 52000, threshold: 50000 }) + '\n');
        appendFileSync(join(runDir, 'events.jsonl'), line('watchdog_stop', { frame: 'F-0002', rule: 'budget_tokens', value: 52000, threshold: 50000 }) + '\n');
        await createRunStore(runDir, fixedClock()).update({ status: 'interrupted' });
        rmSync(join(runDir, 'run.lock'));
      },
    });
    assert.equal(n, 1);
    assert.equal(code, EXIT.interrupted);
    const lines = c.stdout().split('\n');
    assert.ok(lines.includes(`F-0002 watchdog budget_tokens value=${fmt(52000)} threshold=${fmt(50000)}`));
    assert.ok(lines.includes(`F-0002 watchdog STOP budget_tokens value=${fmt(52000)} threshold=${fmt(50000)}: run interrupted, resumable`));
    assert.ok(lines.includes('run 20261220-224000-live interrupted'));
  });
});

test('watch on a run whose process is gone exits 4 and says so', async () => {
  await withFx(async (fx) => {
    await fx.makeRun('20261220-224000-gone', 'running', [], { lock: { pid: deadPid() } });
    const c = cliFor(fx);
    assert.equal(await c.go(['watch']), EXIT.interrupted);
    assert.match(c.stdout(), /run 20261220-224000-gone stopped: no live process \(status running\)/);
  });
});

// ---------------------------------------------------------------- run with a hard stop

const call = (tool: string, input: unknown): FakeCall => ({ tool, input });
const read = (): FakeCall => ({ builtin: 'read', input: {}, output: 'x' });

test('run exits 4 on a hard stop and prints the alert and stop lines; the run directory holds watch.json', async () => {
  await withFx(async (fx) => {
    const scripts: Record<string, FakeRunScript[]> = {
      'F-0001': [
        run(text('bg approach')),
        run({
          calls: [
            call('complete_step', {
              outcome: 'done',
              summary: 'bg summary',
              charter: { intent: 'Build X', criteria: ['X works'], values: ['simple'] },
              next: 'Plan first',
            }),
          ],
        }),
      ],
      'F-0002': [
        run(text('root approach')),
        run({ calls: [read()], usage: { input: 30000 } }),
        run({ calls: [call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'all met' })] }),
      ],
    };
    const used: Record<string, number> = {};
    const provider = new FakeProvider({
      runDir: '',
      scripts: (req: { frameId: string }) => {
        const n = used[req.frameId] ?? 0;
        used[req.frameId] = n + 1;
        return scripts[req.frameId]?.[n] as FakeRunScript;
      },
    });
    const cfgFile = join(fx.dir, 'wd.json');
    writeFileSync(
      cfgFile,
      JSON.stringify({
        lead: { mode: 'plan', map: true },
        watchdog: {
          contextFraction: null,
          windowTokens: null,
          stallSeconds: null,
          frameRetries: null,
          budgetUsd: null,
          budgetTokens: 20000,
          hardStop: true,
        },
      }),
    );
    const c = cliFor(fx, provider);
    assert.equal(await c.go(['run', 'Build the widget now', '--config', cfgFile]), EXIT.interrupted);
    const lines = c.stdout().split('\n');
    assert.ok(lines.some((l) => /^\S+ watchdog budget_tokens value=.+ threshold=/.test(l)), c.stdout());
    assert.ok(lines.some((l) => /^\S+ watchdog STOP budget_tokens .*: run interrupted, resumable$/.test(l)), c.stdout());
    assert.match(c.stdout(), /status interrupted/);

    const names = existsSync(fx.runsDir) ? readdirSync(fx.runsDir, { withFileTypes: true }).filter((e) => e.isDirectory()) : [];
    assert.equal(names.length, 1);
    const w = JSON.parse(readFileSync(join(fx.runsDir, names[0]!.name, 'watch.json'), 'utf8'));
    assert.equal(w.status, 'interrupted');
    assert.equal(w.stop.rule, 'budget_tokens');
  });
});

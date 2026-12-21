import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { Git } from '../src/core/git.ts';
import type { Notice } from '../src/core/engine/notify.ts';
import { createStackEngine, type StackEngine } from '../src/core/engine/stack-engine.ts';
import { renderReport } from '../src/core/engine/status.ts';
import { createEventLog, type HarnessEvent } from '../src/core/store/event-log.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeCall, type FakeRunScript } from '../src/providers/fake/script.ts';

// ---------------------------------------------------------------- helpers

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
const read = (): FakeCall => ({ builtin: 'read', input: {}, output: 'x' });
const bgDone = (): FakeRunScript =>
  once('complete_step', {
    outcome: 'done',
    summary: 'bg summary',
    charter: { intent: 'Build X', criteria: ['X works'], values: ['simple'] },
    next: 'Plan first',
  });
const rootDone = (summary = 'root done'): FakeRunScript[] => [
  approach('root approach'),
  once('complete_step', { outcome: 'done', summary, assessment: 'all met' }),
];
const happy = (): Scripts => ({ 'F-0001': [approach('bg approach'), bgDone()], 'F-0002': rootDone() });
const escalating = (): Scripts => ({
  'F-0001': [approach(), once('escalate', { question: 'Which database?', context: 'two options', options: ['pg', 'sqlite'] }), bgDone()],
  'F-0002': rootDone(),
});

/** Copies stdin to argv[1]; appends "<kind> <run.lock exists>" to argv[2]. */
const HOOK = `
const fs=require('fs'),p=require('path');let d='';
process.stdin.on('data',c=>d+=c).on('end',()=>{
  fs.appendFileSync(process.argv[1],d);
  const n=JSON.parse(d);
  fs.appendFileSync(process.argv[2],n.kind+' '+fs.existsSync(p.join(n.runDir,'run.lock'))+'\\n');
});`;

interface Ctx {
  dir: string;
  runDir: string;
  outbox: string;
  provider: FakeProvider;
  engine: StackEngine;
  notices(): Notice[];
  stdinNotices(): Notice[];
  lockLines(): string[];
  events(): Promise<HarnessEvent[]>;
  resume(answer?: string): ReturnType<StackEngine['resume']>;
}

async function withRun(
  scripts: Scripts,
  patch: { watchdog?: Partial<HarnessConfig['watchdog']>; notify?: Partial<HarnessConfig['notify']>; command?: 'hook' | string[] | null; cap?: number },
  fn: (c: Ctx, start: () => ReturnType<StackEngine['start']>) => Promise<void>,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-notify-engine-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir);
    const outbox = join(dir, 'outbox.jsonl');
    const stdinFile = join(dir, 'stdin.jsonl');
    const lockFile = join(dir, 'lock.txt');
    const command =
      patch.command === 'hook' || patch.command === undefined
        ? [process.execPath, '-e', HOOK, stdinFile, lockFile]
        : patch.command;
    const config: HarnessConfig = {
      ...DEFAULT_CONFIG,
      lead: { ...DEFAULT_CONFIG.lead, mode: 'plan', map: true },
      provider: 'fake',
      budget: { ...DEFAULT_CONFIG.budget, cap: patch.cap ?? 50000 },
      watchdog: { ...DEFAULT_CONFIG.watchdog, ...patch.watchdog },
      notify: { outbox, command, timeoutSeconds: 5, ...patch.notify },
    };
    const clock = fixedClock('2026-12-20T22:40:00.000Z', 1000);
    const used: Record<string, number> = {};
    const popts = {
      runDir: '',
      scripts: (req: { frameId: string }) => {
        popts.runDir = engine.runDir ?? '';
        const n = used[req.frameId] ?? 0;
        used[req.frameId] = n + 1;
        return scripts[req.frameId]?.[n] as FakeRunScript;
      },
    };
    const provider = new FakeProvider(popts);
    const make = (runDir?: string): StackEngine =>
      createStackEngine({
        config,
        workdir,
        provider,
        clock,
        git: okGit,
        runsDir: join(dir, 'runs'),
        retryDelayMs: 0,
        renderReport: async (d) => renderReport(d),
        ...(runDir ? { runDir } : {}),
      });
    let engine = make();
    const jl = (f: string): Notice[] =>
      existsSync(f)
        ? readFileSync(f, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((l) => JSON.parse(l) as Notice)
        : [];
    const ctx = {
      dir,
      outbox,
      provider,
      get runDir() {
        assert.ok(engine.runDir, 'run dir not set');
        return engine.runDir;
      },
      get engine() {
        return engine;
      },
      notices: () => jl(outbox),
      stdinNotices: () => jl(stdinFile),
      lockLines: () => (existsSync(lockFile) ? readFileSync(lockFile, 'utf8').split('\n').filter(Boolean) : []),
      events: () => createEventLog(ctx.runDir, clock).read(),
      resume: (answer?: string) => {
        const d = ctx.runDir;
        engine = make(d);
        return engine.resume(answer ? { answer } : {});
      },
    } as Ctx;
    await fn(ctx, () => engine.start({ kind: 'text', source: 'Build the widget now' }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const kinds = (ns: Notice[]): string[] => ns.map((n) => n.kind);

// ---------------------------------------------------------------- run end

test('a done run sends one run_end notice with status done and no resume', async () => {
  await withRun(happy(), {}, async (c, start) => {
    assert.equal((await start()).status, 'done');
    const ns = c.notices();
    assert.deepEqual(kinds(ns), ['run_end']);
    assert.equal(ns[0]!.status, 'done');
    assert.match(ns[0]!.summary, /^run done: /);
    assert.ok(!ns[0]!.summary.includes('\n'));
    assert.equal(ns[0]!.runDir, c.runDir);
    assert.equal(ns[0]!.runId, c.runDir.split(/[\\/]/).at(-1));
    assert.equal(ns[0]!.resume, undefined);
  });
});

test('the command receives the same notices as the outbox', async () => {
  await withRun(happy(), {}, async (c, start) => {
    await start();
    assert.deepEqual(c.stdinNotices(), c.notices());
    assert.equal(c.notices().length, 1);
  });
});

test('a failed run sends a run_end notice with status failed', async () => {
  const scripts: Scripts = {
    'F-0001': [approach('bg approach'), bgDone()],
    'F-0002': [approach('root approach'), once('complete_step', { outcome: 'failed', summary: 'could not do it', assessment: 'no' })],
  };
  await withRun(scripts, {}, async (c, start) => {
    const rec = await start();
    const ns = c.notices();
    assert.deepEqual(kinds(ns), ['run_end']);
    assert.equal(ns[0]!.status, rec.status);
    assert.equal(rec.status, 'failed');
    assert.match(ns[0]!.summary, /^run failed: /);
  });
});

test('an interrupted run sends run_end interrupted with a resume command', async () => {
  const scripts: Scripts = {
    'F-0001': [approach('bg approach'), bgDone()],
    'F-0002': [approach('root approach'), run({ calls: [read()], usage: { input: 10 } }, { calls: [read()] }), ...rootDone()],
  };
  await withRun(scripts, {}, async (c, start) => {
    const p = start();
    // interrupt as soon as the run directory exists
    for (let i = 0; i < 2000 && !c.engine.runDir; i++) await new Promise((r) => setTimeout(r, 1));
    await c.engine.interrupt();
    const rec = await p;
    if (rec.status !== 'interrupted') return; // the run finished before the interrupt landed
    const ns = c.notices();
    assert.deepEqual(kinds(ns), ['run_end']);
    assert.equal(ns[0]!.status, 'interrupted');
    assert.match(ns[0]!.summary, /interrupted/);
    assert.match(ns[0]!.resume ?? '', /^anthill-harness resume /);
  });
});

// ---------------------------------------------------------------- escalation

test('an escalated run sends one escalation notice and no run_end notice', async () => {
  await withRun(escalating(), {}, async (c, start) => {
    assert.equal((await start()).status, 'escalated');
    const ns = c.notices();
    assert.deepEqual(kinds(ns), ['escalation']);
    const n = ns[0]!;
    assert.equal(n.question, 'Which database?');
    assert.deepEqual(n.options, ['pg', 'sqlite']);
    assert.ok(n.frame);
    assert.match(n.summary, /Which database\?/);
    assert.ok(!n.summary.includes('\n'));
    assert.match(n.resume ?? '', /^anthill-harness answer /);
    assert.ok(n.path && existsSync(n.path), 'path names the escalation file');
    assert.equal(n.runDir, c.runDir);
  });
});

test('after the answer the resumed run sends its run_end notice', async () => {
  await withRun(escalating(), {}, async (c, start) => {
    assert.equal((await start()).status, 'escalated');
    const rec = await c.resume('sqlite');
    assert.equal(rec.status, 'done');
    assert.deepEqual(kinds(c.notices()), ['escalation', 'run_end']);
  });
});

test('terminal notices are sent after the run lock is released', async () => {
  await withRun(escalating(), {}, async (c, start) => {
    await start();
    await c.resume('sqlite');
    const lines = c.lockLines();
    assert.deepEqual(lines, ['escalation false', 'run_end false']);
  });
});

// ---------------------------------------------------------------- watchdog

test('watchdog alerts reach the outbox as watchdog notices', async () => {
  const scripts: Scripts = {
    'F-0001': [approach('bg approach'), bgDone()],
    'F-0002': [approach('root approach'), run({ calls: [read()], usage: { contextTokens: 30000 } }, { calls: [call('complete_step', { outcome: 'done', summary: 'root done', assessment: 'all met' })] })],
  };
  await withRun(scripts, { watchdog: { contextFraction: 0.5 } }, async (c, start) => {
    assert.equal((await start()).status, 'done');
    const ns = c.notices();
    assert.deepEqual(kinds(ns), ['watchdog', 'run_end']);
    assert.equal(ns[0]!.rule, 'context');
    assert.equal(ns[0]!.frame, 'F-0002');
    assert.equal(ns[0]!.value, 30000);
    assert.equal(ns[0]!.threshold, 25000);
    assert.match(ns[0]!.summary, /watchdog context/);
  });
});

test('hardStop sends watchdog and watchdog_stop notices, then run_end interrupted with resume', async () => {
  const scripts: Scripts = {
    'F-0001': [approach('bg approach'), bgDone()],
    'F-0002': [approach('root approach'), run({ calls: [read()], usage: { input: 30000 } }), ...rootDone()],
  };
  await withRun(scripts, { watchdog: { budgetTokens: 20000, hardStop: true } }, async (c, start) => {
    assert.equal((await start()).status, 'interrupted');
    const ns = c.notices();
    assert.deepEqual(kinds(ns), ['watchdog', 'watchdog_stop', 'run_end']);
    assert.equal(ns[1]!.rule, 'budget_tokens');
    assert.match(ns[1]!.summary, /STOP/);
    assert.equal(ns[2]!.status, 'interrupted');
    assert.match(ns[2]!.summary, /watchdog/);
    assert.match(ns[2]!.resume ?? '', /^anthill-harness resume /);
  });
});

// ---------------------------------------------------------------- failing and slow commands

test('a failing command leaves the run done and logs an error event', async () => {
  const cmd = [process.execPath, '-e', 'process.exit(3)'];
  await withRun(happy(), { command: cmd }, async (c, start) => {
    assert.equal((await start()).status, 'done');
    const errs = (await c.events()).filter((e) => e.type === 'error' && e.where === 'notify');
    assert.equal(errs.length, 1);
    assert.equal(c.notices().length, 1, 'the outbox line is still written');
  });
});

test('a slow command is cut at the timeout; the run stays done', async () => {
  const cmd = [process.execPath, '-e', 'setTimeout(()=>{},10000)'];
  await withRun(happy(), { command: cmd, notify: { timeoutSeconds: 0.3 } }, async (c, start) => {
    assert.equal((await start()).status, 'done');
    const errs = (await c.events()).filter((e) => e.type === 'error' && e.where === 'notify');
    assert.equal(errs.length, 1);
  });
});

test('with both channels off no notify event or outbox exists', async () => {
  await withRun(happy(), { command: null, notify: { outbox: null } }, async (c, start) => {
    assert.equal((await start()).status, 'done');
    assert.equal(existsSync(c.outbox), false);
    const evs = await c.events();
    assert.equal(evs.filter((e) => e.type === 'notify').length, 0);
    assert.equal(evs.filter((e) => e.type === 'error' && e.where === 'notify').length, 0);
  });
});

// ---------------------------------------------------------------- prompt

test('every frame request carries the escape hatch in its system prompt', async () => {
  await withRun(happy(), {}, async (c, start) => {
    await start();
    assert.ok(c.provider.calls.length >= 2);
    for (const rec of c.provider.calls) {
      const sys = String(rec.request.system);
      assert.ok(sys.includes('harness lacks a capability'), 'blocker text');
      assert.ok(sys.includes('not a blocker'), 'target-project text');
      assert.ok(sys.includes('escalate'));
    }
  });
});

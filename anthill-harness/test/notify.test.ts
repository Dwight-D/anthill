import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import {
  createNotifier,
  resumeCommand,
  runHook,
  watchNotice,
  type Notice,
  type NoticeBody,
} from '../src/core/engine/notify.ts';
import type { WatchAlert } from '../src/core/engine/watchdog.ts';
import type { HarnessEvent } from '../src/core/store/event-log.ts';

// ---------------------------------------------------------------- helpers

/** Copies stdin to the file named by argv[1]. */
const COPY_STDIN = `let d='';process.stdin.on('data',c=>d+=c).on('end',()=>require('fs').appendFileSync(process.argv[1],d))`;
const EXIT3 = `process.exit(3)`;
const SLEEP = `setTimeout(()=>{},10000)`;
const node = (script: string, ...args: string[]): string[] => [process.execPath, '-e', script, ...args];

interface Env {
  dir: string;
  workdir: string;
  runDir: string;
  outbox: string;
  events: Omit<HarnessEvent, 'ts'>[];
  make(notify: Partial<HarnessConfig['notify']>): ReturnType<typeof createNotifier>;
}

async function withEnv(fn: (e: Env) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-notify-'));
  try {
    const workdir = join(dir, 'work');
    mkdirSync(workdir, { recursive: true });
    const runDir = join(dir, 'runs', 'run-abc');
    const events: Omit<HarnessEvent, 'ts'>[] = [];
    const e: Env = {
      dir,
      workdir,
      runDir,
      outbox: join(dir, 'outbox', 'out.jsonl'),
      events,
      make: (notify) =>
        createNotifier({
          config: { ...DEFAULT_CONFIG.notify, ...notify },
          workdir,
          runDir,
          clock: fixedClock('2026-12-20T22:40:00.000Z', 1000),
          emit: async (ev) => void events.push(ev),
        }),
    };
    await fn(e);
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    } catch {
      // temp dir is disposable
    }
  }
}

const lines = (file: string): Notice[] =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Notice);

const alert = (over: Partial<WatchAlert> = {}): WatchAlert => ({
  rule: 'budget_tokens',
  scope: 'run',
  value: 25000,
  threshold: 20000,
  since: '2026-12-20T22:40:00Z',
  ...over,
});

const errors = (e: Env): Omit<HarnessEvent, 'ts'>[] => e.events.filter((x) => x.type === 'error');

// ---------------------------------------------------------------- outbox lines

test('a disabled notifier is a no-op and writes no event', async () => {
  await withEnv(async (e) => {
    const n = e.make({});
    assert.equal(n.enabled, false);
    assert.equal(n.outbox, undefined);
    n.send({ kind: 'run_end', summary: 'run done: x', status: 'done' });
    await n.flush();
    assert.deepEqual(e.events, []);
    assert.equal(existsSync(e.outbox), false);
  });
});

test('outbox: one valid JSON line per notice with ts, run id, run dir, workdir, kind, summary', async () => {
  await withEnv(async (e) => {
    const n = e.make({ outbox: e.outbox });
    assert.equal(n.enabled, true);
    assert.equal(n.outbox, e.outbox);
    n.send({ kind: 'run_end', summary: 'run done: all good', status: 'done', frame: 'F-0002' });
    await n.flush();
    const raw = readFileSync(e.outbox, 'utf8');
    assert.ok(raw.endsWith('\n'));
    assert.equal(raw.trimEnd().split('\n').length, 1);
    const [l] = lines(e.outbox);
    assert.equal(l!.kind, 'run_end');
    assert.equal(l!.runId, 'run-abc');
    assert.equal(l!.runDir, e.runDir);
    assert.equal(l!.workdir, e.workdir);
    assert.equal(l!.frame, 'F-0002');
    assert.equal(l!.status, 'done');
    assert.equal(l!.summary, 'run done: all good');
    assert.match(l!.ts, /^2026-12-20T22:40:0\d/);
  });
});

test('outbox: lines are appended in send order, never overwritten', async () => {
  await withEnv(async (e) => {
    const n = e.make({ outbox: e.outbox });
    for (let i = 0; i < 5; i++) n.send({ kind: 'watchdog', summary: `alert ${i}` });
    await n.flush();
    n.send({ kind: 'run_end', summary: 'later', status: 'done' });
    await n.flush();
    assert.deepEqual(
      lines(e.outbox).map((l) => l.summary),
      ['alert 0', 'alert 1', 'alert 2', 'alert 3', 'alert 4', 'later'],
    );
  });
});

test('outbox: a relative path resolves against the workdir', async () => {
  await withEnv(async (e) => {
    const n = e.make({ outbox: 'rel/out.jsonl' });
    assert.equal(n.outbox, join(e.workdir, 'rel', 'out.jsonl'));
    n.send({ kind: 'run_end', summary: 'x', status: 'done' });
    await n.flush();
    assert.equal(lines(join(e.workdir, 'rel', 'out.jsonl')).length, 1);
  });
});

test('outbox: the escalation notice keeps question, options, path and resume', async () => {
  await withEnv(async (e) => {
    const n = e.make({ outbox: e.outbox });
    const body: NoticeBody = {
      kind: 'escalation',
      frame: 'F-0001',
      escalation: 'E-0001',
      summary: 'escalated E-0001 (F-0001): Which database?',
      question: 'Which database?',
      options: ['pg', 'sqlite'],
      path: join(e.runDir, 'escalations', 'E-0001.md'),
      resume: resumeCommand({ runId: 'run-abc', workdir: e.workdir, runDir: e.runDir }, true),
    };
    n.send(body);
    await n.flush();
    const [l] = lines(e.outbox);
    assert.equal(l!.kind, 'escalation');
    assert.equal(l!.question, 'Which database?');
    assert.deepEqual(l!.options, ['pg', 'sqlite']);
    assert.equal(l!.escalation, 'E-0001');
    assert.equal(l!.path, body.path);
    assert.equal(l!.resume, body.resume);
  });
});

test('outbox: a multi-line summary is forced to one line', async () => {
  await withEnv(async (e) => {
    const n = e.make({ outbox: e.outbox });
    n.send({ kind: 'run_end', summary: 'first line\nsecond line', status: 'failed' });
    await n.flush();
    const raw = readFileSync(e.outbox, 'utf8');
    assert.equal(raw.trimEnd().split('\n').length, 1);
    assert.ok(!lines(e.outbox)[0]!.summary.includes('\n'));
    assert.equal(lines(e.outbox)[0]!.summary, 'first line');
  });
});

test('a successful delivery appends one notify event with kind, outbox, command, ms', async () => {
  await withEnv(async (e) => {
    const n = e.make({ outbox: e.outbox });
    n.send({ kind: 'watchdog', summary: 's' });
    await n.flush();
    const ev = e.events.filter((x) => x.type === 'notify');
    assert.equal(ev.length, 1);
    assert.equal(ev[0]!.kind, 'watchdog');
    assert.ok('ms' in ev[0]!);
    assert.deepEqual(errors(e), []);
  });
});

// ---------------------------------------------------------------- watch notices

test('watchNotice: watchdog and watchdog_stop carry rule, scope, value, threshold and a one-line summary', () => {
  const a = alert({ frame: 'F-0002', scope: 'run' });
  const w = watchNotice('watchdog', a);
  assert.equal(w.kind, 'watchdog');
  assert.equal(w.frame, 'F-0002');
  assert.equal(w.rule, 'budget_tokens');
  assert.equal(w.scope, 'run');
  assert.equal(w.value, 25000);
  assert.equal(w.threshold, 20000);
  assert.equal(w.summary, 'F-0002 watchdog budget_tokens value=25 000 threshold=20 000');
  const s = watchNotice('watchdog_stop', a);
  assert.equal(s.kind, 'watchdog_stop');
  assert.equal(s.summary, 'F-0002 watchdog STOP budget_tokens value=25 000 threshold=20 000: run interrupting, resumable');
  assert.equal(watchNotice('watchdog', alert()).summary.startsWith('- watchdog budget_tokens'), true);
});

test('watchNotice: budget_usd and stall values use the watch formats', () => {
  assert.match(watchNotice('watchdog', alert({ rule: 'budget_usd', value: 1.5, threshold: 0.5 })).summary, /value=\$1\.50 threshold=\$0\.50/);
  assert.match(watchNotice('watchdog', alert({ rule: 'stall', value: 700, threshold: 600 })).summary, /value=700s threshold=600s/);
});

// ---------------------------------------------------------------- resumeCommand

test('resumeCommand: resume form names run, workdir and log dir', () => {
  const r = { runId: 'run-abc', workdir: '/w', runDir: '/logs/run-abc' };
  assert.equal(resumeCommand(r, false), 'anthill-harness resume run-abc --workdir "/w" --log-dir "/logs"');
});

test('resumeCommand: answer form carries an answer placeholder', () => {
  const r = { runId: 'run-abc', workdir: '/w', runDir: '/logs/run-abc' };
  assert.equal(resumeCommand(r, true), 'anthill-harness answer run-abc "<answer>" --workdir "/w" --log-dir "/logs"');
});

// ---------------------------------------------------------------- command hook

test('command: receives the same JSON line on stdin as the outbox line', async () => {
  await withEnv(async (e) => {
    const sink = join(e.dir, 'stdin.txt');
    const n = e.make({ outbox: e.outbox, command: node(COPY_STDIN, sink), timeoutSeconds: 10 });
    n.send({ kind: 'run_end', summary: 'run done: x', status: 'done' });
    await n.flush();
    const stdin = readFileSync(sink, 'utf8');
    assert.ok(stdin.endsWith('\n'));
    assert.equal(stdin, readFileSync(e.outbox, 'utf8'));
    assert.equal((JSON.parse(stdin) as Notice).kind, 'run_end');
    assert.deepEqual(errors(e), []);
  });
});

test('command alone (no outbox) still runs', async () => {
  await withEnv(async (e) => {
    const sink = join(e.dir, 'stdin.txt');
    const n = e.make({ command: node(COPY_STDIN, sink) });
    assert.equal(n.enabled, true);
    n.send({ kind: 'watchdog', summary: 'w' });
    await n.flush();
    assert.equal((JSON.parse(readFileSync(sink, 'utf8')) as Notice).kind, 'watchdog');
  });
});

test('command runs once per notice, in order', async () => {
  await withEnv(async (e) => {
    const sink = join(e.dir, 'stdin.txt');
    const n = e.make({ command: node(COPY_STDIN, sink) });
    n.send({ kind: 'watchdog', summary: 'one' });
    n.send({ kind: 'watchdog', summary: 'two' });
    n.send({ kind: 'run_end', summary: 'three', status: 'done' });
    await n.flush();
    const got = readFileSync(sink, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as Notice).summary);
    assert.deepEqual(got, ['one', 'two', 'three']);
  });
});

test('command exiting non-zero gives one error event with where notify; flush resolves', async () => {
  await withEnv(async (e) => {
    const n = e.make({ outbox: e.outbox, command: node(EXIT3) });
    n.send({ kind: 'run_end', summary: 'x', status: 'done' });
    await n.flush();
    const errs = errors(e);
    assert.equal(errs.length, 1);
    assert.equal(errs[0]!.where, 'notify');
    assert.match(String(errs[0]!.message), /3/);
    assert.equal(lines(e.outbox).length, 1, 'the outbox line is written regardless');
  });
});

test('a command that cannot be spawned gives one error event with where notify', async () => {
  await withEnv(async (e) => {
    const n = e.make({ command: ['no-such-command-ant85'] });
    n.send({ kind: 'run_end', summary: 'x', status: 'done' });
    await n.flush();
    const errs = errors(e);
    assert.equal(errs.length, 1);
    assert.equal(errs[0]!.where, 'notify');
  });
});

test('a command that exceeds timeoutSeconds is killed and logged as one error event', async () => {
  await withEnv(async (e) => {
    const n = e.make({ command: node(SLEEP), timeoutSeconds: 0.3 });
    const t0 = Date.now();
    n.send({ kind: 'run_end', summary: 'x', status: 'done' });
    await n.flush();
    assert.ok(Date.now() - t0 < 8000, 'the delivery moved on after the timeout');
    const errs = errors(e);
    assert.equal(errs.length, 1);
    assert.equal(errs[0]!.where, 'notify');
    assert.match(String(errs[0]!.message), /time/i);
  });
});

test('send returns at once and does not wait for a slow command', async () => {
  await withEnv(async (e) => {
    const n = e.make({ command: node(SLEEP), timeoutSeconds: 0.5 });
    const t0 = Date.now();
    n.send({ kind: 'run_end', summary: 'x', status: 'done' });
    assert.ok(Date.now() - t0 < 200);
    await n.flush();
  });
});

test('an unwritable outbox gives an error event and the command still runs', async () => {
  await withEnv(async (e) => {
    const blocker = join(e.dir, 'blocker');
    writeFileSync(blocker, 'a file');
    const sink = join(e.dir, 'stdin.txt');
    const n = e.make({ outbox: join(blocker, 'sub', 'out.jsonl'), command: node(COPY_STDIN, sink) });
    n.send({ kind: 'run_end', summary: 'x', status: 'done' });
    await n.flush();
    const errs = errors(e);
    assert.equal(errs.length, 1);
    assert.equal(errs[0]!.where, 'notify');
    assert.equal((JSON.parse(readFileSync(sink, 'utf8')) as Notice).kind, 'run_end');
  });
});

test('flush never rejects when emit itself fails', async () => {
  await withEnv(async (e) => {
    const n = createNotifier({
      config: { ...DEFAULT_CONFIG.notify, command: node(EXIT3) },
      workdir: e.workdir,
      runDir: e.runDir,
      clock: fixedClock(),
      emit: async () => {
        throw new Error('log gone');
      },
    });
    n.send({ kind: 'run_end', summary: 'x', status: 'done' });
    await n.flush();
  });
});

// ---------------------------------------------------------------- runHook

test('runHook: ok on exit 0, exit result with code on non-zero', async () => {
  assert.deepEqual(await runHook(node('0'), '', 5000, tmpdir()), { result: 'ok' });
  const r = await runHook(node(EXIT3), '', 5000, tmpdir());
  assert.equal(r.result, 'exit');
  if (r.result === 'exit') assert.equal(r.code, 3);
});

test('runHook: error result when the command cannot be spawned', async () => {
  const r = await runHook(['no-such-command-ant85'], '', 5000, tmpdir());
  assert.equal(r.result, 'error');
});

test('runHook: timeout result when the command outlives the timeout', async () => {
  const r = await runHook(node(SLEEP), '', 300, tmpdir());
  assert.equal(r.result, 'timeout');
});

test('runHook: a child that never reads stdin is not an error by itself', async () => {
  const big = 'x'.repeat(1_000_000);
  const r = await runHook(node('0'), big, 5000, tmpdir());
  assert.equal(r.result, 'ok');
});

test('runHook: passes stdin through and runs in the given cwd', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-hook-'));
  try {
    const script = `let d='';process.stdin.on('data',c=>d+=c).on('end',()=>require('fs').writeFileSync('got.txt',d))`;
    const r = await runHook(node(script), 'hello\n', 5000, dir);
    assert.equal(r.result, 'ok');
    assert.equal(readFileSync(join(dir, 'got.txt'), 'utf8'), 'hello\n');
    assert.equal(basename(dir).startsWith('harness-hook-'), true);
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    } catch {
      // temp dir is disposable
    }
  }
});

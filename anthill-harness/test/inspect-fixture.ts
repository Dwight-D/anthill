// Fixtures for the inspector tests (ANT-124): runs made by the real engine with the fake provider,
// plus hand-made variants (live, dead, legacy). Everything lives under one runs root laid out as
// <root>/<name>/logs/<run id>/ .
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DEFAULT_CONFIG, type HarnessConfig } from '../src/config.ts';
import { fixedClock } from '../src/core/clock.ts';
import type { Git } from '../src/core/git.ts';
import type { FrameRequest } from '../src/core/provider.ts';
import { HEAD_TURN_SUFFIX_QUESTIONS } from '../src/core/engine/prompts.ts';
import { createStackEngine } from '../src/core/engine/stack-engine.ts';
import { createFreshRunner } from '../src/core/tools/fresh-runner.ts';
import { FakeProvider } from '../src/providers/fake/fake-provider.ts';
import { run, text, type FakeCall, type FakeRunScript } from '../src/providers/fake/script.ts';

export const GOAL = 'Improve the widget';
export const PLAIN_GOAL = 'Tidy the shelf';
export const WANT = 'WANT-ROOT';
/** The timestamp of the in-flight call and the stall alert written into the live run. */
export const LIVE_CALL_AT = '2026-12-21T10:30:00Z';
export const LIVE_NOW = '2026-12-21T10:30:30.000Z';
/** A tiny PNG signature plus filler: enough for a file served as an image. */
export const PNG_BYTES = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake-png-body')]);

const BASE: HarnessConfig = {
  ...DEFAULT_CONFIG,
  provider: 'fake',
  lead: { ...DEFAULT_CONFIG.lead, mode: 'questions' },
  budget: { ...DEFAULT_CONFIG.budget, cap: 50000 },
};

type Queues = Record<string, FakeRunScript[]>;
const call = (tool: string, input: unknown): FakeCall => ({ tool, input });
const act = (tool: string, input: unknown): FakeRunScript => run({ calls: [call(tool, input)] });
const READINGS = ['READING-ONE', 'READING-TWO'];
const ASSUMPTIONS = [{ what: 'Fun is judged by the user at playtest.', check: 'The user plays it.' }];
const ROW1 = [
  { name: 'BET-ALPHA', why: 'WHY-ALPHA', standing: 'untried' },
  { name: 'BET-BRAVO', why: 'WHY-BRAVO', standing: 'untried' },
  { name: 'BET-CHARLIE', why: 'WHY-CHARLIE', standing: 'untried' },
];
const ROW2 = [
  { name: 'BET-ALPHA', why: 'WHY-ALPHA', standing: 'good-enough' },
  { name: 'BET-BRAVO', why: 'WHY-BRAVO', standing: 'dead' },
  { name: 'BET-CHARLIE', why: 'WHY-CHARLIE', standing: 'dead' },
];
const state = (picture: string[], row: unknown[]): FakeRunScript =>
  act('state', { want: WANT, picture, readings: READINGS, bar: 'BAR-ROOT', row, assumptions: ASSUMPTIONS });
const answer = (happened: string[], extra: Record<string, unknown> = {}): FakeRunScript =>
  act('answer', { happened, left: 'nothing', ground: 'want-met', ...extra });

/** The trial run: F-0001 root; F-0002..4 the trial's rivals; F-0005 a changing descent; F-0006 nested in it. */
export const TRIAL_FRAMES = ['F-0001', 'F-0002', 'F-0003', 'F-0004', 'F-0005', 'F-0006'];
export const SURPRISE_ONE = 'Several parts of your expectation do not hold. (1) The detail that follows.';

const trialQueues = (): Queues => ({
  'F-0001': [
    state(['f1'], ROW1),
    act('descend', {
      rivals: ['BET-ALPHA', 'BET-BRAVO', 'BET-CHARLIE'].map((b) => ({ bet: b, expect: `EXPECT-OF-${b}` })),
      for: 'FOR-TRIAL',
      changes: 'CHANGES-TRIAL',
      worth: 'WORTH-TRIAL',
    }),
    state(['f1', 'f2'], ROW2),
    act('descend', {
      bet: 'BET-ALPHA',
      for: 'FOR-BUILD',
      expect: 'EXPECT-BUILD',
      changes: 'CHANGES-BUILD',
      worth: 'WORTH-BUILD',
      compared: 'nothing, because this is a test',
      how: 'child',
      readOnly: false,
    }),
    state(['f1', 'f2', 'f3'], ROW2),
    answer(['root finished'], { surprise: 'none' }),
  ],
  'F-0002': [answer(['ANSWER-ONE'], { surprise: SURPRISE_ONE })],
  'F-0003': [answer(['ANSWER-TWO'])],
  'F-0004': [answer(['ANSWER-THREE'])],
  'F-0005': [
    act('state', { want: 'WANT-BUILD', picture: ['p5'], readings: READINGS, row: [{ name: 'BET-INNER', why: 'WHY-INNER', standing: 'untried' }, { name: 'BET-SPARE', why: 'a second bet, so the row is not a row of one (ANT-127)', standing: 'untried' }] }),
    act('descend', {
      bet: 'BET-INNER',
      for: 'FOR-NESTED',
      expect: 'EXPECT-NESTED',
      changes: 'CHANGES-NESTED',
      worth: 'WORTH-NESTED',
      compared: 'nothing, because this is a test',
      how: 'child',
      readOnly: false,
    }),
    answer(['built it']),
  ],
  'F-0006': [
    run(
      { text: 'Looking at the sources first.', calls: [{ builtin: 'shell', input: { command: 'ls -la src' }, output: 'a b c', id: 'sh-1' }] },
      { calls: [call('answer', { happened: ['built the nested thing'], surprise: 'The nested build was slower than expected. More follows.', left: 'nothing', ground: 'want-met' })] },
    ),
  ],
});

const plainQueues = (): Queues => ({
  'F-0001': [act('state', { want: WANT, picture: ['p'], readings: READINGS, row: [{ name: 'BET-ONLY', why: 'WHY-ONLY', standing: 'promising' }] }), answer(['all done'], { surprise: 'none' })],
});

/** Drives the real engine with the fake provider; returns the run directory it created under `<root>/<name>/logs`. */
async function drive(root: string, name: string, goal: string, queues: Queues, startAt: string): Promise<string> {
  const runsDir = join(root, name, 'logs');
  mkdirSync(runsDir, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), 'harness-inspect-work-'));
  try {
    let n = 0;
    const git: Git = {
      async assertRepo() {},
      async commitAll() {
        n += 1;
        return `sha${n}`;
      },
    };
    const used: Record<string, number> = {};
    const provider = new FakeProvider({
      scripts: (req: FrameRequest) => {
        if (req.append.endsWith(HEAD_TURN_SUFFIX_QUESTIONS)) return run(text('approach'));
        const i = used[req.frameId] ?? 0;
        used[req.frameId] = i + 1;
        return queues[req.frameId]?.[i] as FakeRunScript;
      },
    });
    const engine = createStackEngine({
      config: BASE,
      workdir: work,
      provider,
      clock: fixedClock(startAt, 1000),
      git,
      runsDir,
      retryDelayMs: 0,
      freshRunner: (tools) => createFreshRunner(tools, { provider, workdir: work, clock: fixedClock(startAt, 1000) }),
      renderReport: async () => 'REPORT',
    });
    const rec = await engine.start({ kind: 'text', source: goal });
    if (rec.status !== 'done') throw new Error(`fixture run ended ${rec.status}`);
    return engine.runDir!;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** A run with a trial of three, a restatement, a changing descent with a nested descent, answers with a surprise, shell calls. */
export async function makeTrialRun(root: string, name = 'trialrun'): Promise<string> {
  return drive(root, name, GOAL, trialQueues(), '2026-12-21T10:00:00.000Z');
}

/** A run without a trial (an older start time, so its id differs from the trial run's). */
export async function makePlainRun(root: string, name = 'plainrun'): Promise<string> {
  return drive(root, name, PLAIN_GOAL, plainQueues(), '2026-12-21T09:00:00.000Z');
}

const readLines = (file: string): string[] => readFileSync(file, 'utf8').split('\n').filter((l) => l.length > 0);

/** A copy of `src` under `<root>/<name>/logs/<same id>`. */
export function copyRun(root: string, src: string, name: string, id = basename(src)): string {
  const dest = join(root, name, 'logs', id);
  mkdirSync(join(root, name, 'logs'), { recursive: true });
  cpSync(src, dest, { recursive: true });
  return dest;
}

/**
 * A run still in progress, written by hand from a finished one: status running, a three-level stack
 * (F-0001, F-0005, F-0006), an in-flight shell call, a stall alert, watch.json with usd 1.5.
 * `lock` writes run.lock for this process and host; without it the run claims to run but has no process.
 */
export function makeLiveRun(root: string, src: string, name = 'liverun', opts: { lock?: boolean } = {}): string {
  const dir = copyRun(root, src, name);
  const rj = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')) as Record<string, unknown>;
  rj.status = 'running';
  rj.stack = ['F-0001', 'F-0005', 'F-0006'];
  delete rj.outcome;
  writeFileSync(join(dir, 'run.json'), JSON.stringify(rj, null, 2) + '\n');
  const kept = readLines(join(dir, 'events.jsonl')).filter((l) => (JSON.parse(l) as { type?: string }).type !== 'run_end');
  const extra = [
    { ts: LIVE_CALL_AT, frame: 'F-0006', type: 'tool_call', id: 'live-1', name: 'shell', builtin: 'shell', inputChars: 20, summary: 'sleep 30' },
    { ts: '2026-12-21T10:30:05Z', type: 'watchdog', frame: 'F-0006', rule: 'stall', scope: 'run', value: 610, threshold: 600 },
  ];
  writeFileSync(join(dir, 'events.jsonl'), [...kept, ...extra.map((e) => JSON.stringify(e))].join('\n') + '\n');
  const watch = {
    schema: 1,
    runId: basename(dir),
    status: 'running',
    updatedAt: '2026-12-21T10:30:05Z',
    activeFrame: 'F-0006',
    liveContext: { frame: 'F-0006', tokens: 1000, cap: 50000, fraction: 0.02 },
    tokens: { input: 1, cacheRead: 1, cacheWrite: 1, output: 1, churn: 0 },
    usd: 1.5,
    window: { seconds: 300, tokens: 0 },
    sinceStepResultSeconds: 610,
    alerts: [{ rule: 'stall', scope: 'run', frame: 'F-0006', value: 610, threshold: 600, since: '2026-12-21T10:30:05Z' }],
    thresholds: BASE.watchdog,
  };
  writeFileSync(join(dir, 'watch.json'), JSON.stringify(watch, null, 2) + '\n');
  if (opts.lock !== false) writeFileSync(join(dir, 'run.lock'), JSON.stringify({ pid: process.pid, host: hostname() }) + '\n');
  return dir;
}

/** A copy of a run as an older harness left it: no `summary`, no call `id`s, no `assistant_text`, no `states/`. */
export function legacyCopy(root: string, src: string, name = 'legacyrun'): string {
  const dir = copyRun(root, src, name);
  const out: string[] = [];
  for (const l of readLines(join(dir, 'events.jsonl'))) {
    const ev = JSON.parse(l) as Record<string, unknown>;
    if (ev.type === 'assistant_text') continue;
    if (ev.type === 'tool_call' || ev.type === 'tool_result') {
      delete ev.summary;
      delete ev.id;
    }
    out.push(JSON.stringify(ev));
  }
  writeFileSync(join(dir, 'events.jsonl'), out.join('\n') + '\n');
  const frames = join(dir, 'frames');
  for (const f of readdirSync(frames)) rmSync(join(frames, f, 'states'), { recursive: true, force: true });
  return dir;
}

export interface Fixture {
  /** The runs root holding every run below. */
  root: string;
  trial: string;
  plain: string;
  live: string;
  dead: string;
  legacy: string;
  /** An older run under the trial run's name (for "the latest run of that name"). */
  old: string;
  cleanup(): void;
}

/** Builds the root once. Extra files (an image, a binary, a long text, an outside symlink) sit in the trial run's `scratch/`. */
export async function buildFixture(): Promise<Fixture> {
  const base = mkdtempSync(join(tmpdir(), 'harness-inspect-'));
  const root = join(base, 'runs');
  mkdirSync(root);
  const trial = await makeTrialRun(root);
  const plain = await makePlainRun(root);
  const scratch = join(trial, 'scratch');
  mkdirSync(scratch, { recursive: true });
  writeFileSync(join(scratch, 'pic.png'), PNG_BYTES);
  writeFileSync(join(scratch, 'blob.bin'), Buffer.from([0, 1, 2, 3, 0, 255, 254, 0]));
  writeFileSync(join(scratch, 'big.txt'), 'a'.repeat(250_000));
  const outside = join(base, 'outside-secret.txt');
  writeFileSync(outside, 'OUTSIDE-SECRET');
  symlinkSync(outside, join(scratch, 'link-out.txt'));
  const old = copyRun(root, trial, 'trialrun', '19990101-000000-old');
  const live = makeLiveRun(root, trial);
  const dead = makeLiveRun(root, trial, 'deadrun', { lock: false });
  const legacy = legacyCopy(root, trial);
  return { root, trial, plain, live, dead, legacy, old, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

/** Events of a run, in order. */
export function readEvents(runDir: string): Record<string, unknown>[] {
  return readLines(join(runDir, 'events.jsonl')).map((l) => JSON.parse(l) as Record<string, unknown>);
}

/** Path, size and mtime of every entry under `dir` (symlinks not followed): equal before and after means nothing was written. */
export function snapshotTree(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string, rel: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = join(d, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      const st = lstatSync(p);
      out.push(`${r}|${st.isDirectory() ? 'dir' : st.size}|${st.mtimeMs}`);
      if (e.isDirectory()) walk(p, r);
    }
  };
  if (existsSync(dir)) walk(dir, '');
  return out;
}

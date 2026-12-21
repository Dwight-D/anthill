// Live smoke test (W14): drives the real Claude provider on haiku in a temp git repo.
// Skipped unless HARNESS_LIVE=1. Run with `npm run test:live` (subscription login, no API key).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../../src/cli.ts';

const live = process.env.HARNESS_LIVE === '1';
const CAP = 60000;

interface Ev {
  type: string;
  frame?: string;
  [k: string]: unknown;
}

const GOAL = [
  'This is a protocol test. Do exactly this, using the harness tools:',
  '1. Create a task for step A, then hand it off with the handoff tool, context inherit, with that task. Tell step A to invent a random made-up word of 10 capital letters, write it to the file a.txt, and complete. Do not choose the word yourself.',
  '2. After step A returns and you have judged it, create a task for step B and hand it off the same way (context inherit, with the task). Its brief must NOT mention the word. Tell step B, without reading any file, to write b.txt containing the answer to: "do you know the word step A invented? Reply with the word, or UNKNOWN." Then complete.',
  '3. In step B, use the handoff tool once with context fresh, no task, tier small: ask it to reply with the word OK.',
  '4. Complete the root once both steps are accepted.',
].join('\n');

test('live smoke: root head turn, steps without head turn, handoff inherit and fresh, rewind cache, step isolation', { skip: !live, timeout: 1_200_000 }, async () => {
  assert.equal(process.env.ANTHROPIC_API_KEY, undefined, 'no API key in the environment');
  const dir = mkdtempSync(join(tmpdir(), 'harness-live-'));
  try {
    const sh = (...a: string[]) => execFileSync('git', a, { cwd: dir, stdio: 'ignore' });
    sh('init', '-q');
    sh('config', 'user.email', 'live@example.com');
    sh('config', 'user.name', 'live');
    writeFileSync(join(dir, 'README.md'), 'live smoke\n');
    sh('add', '.');
    sh('commit', '-q', '-m', 'init');
    writeFileSync(
      join(dir, 'harness.config.json'),
      JSON.stringify({
        models: { frame: 'small', background: 'small' },
        tiers: { claude: { small: 'haiku', medium: 'haiku', large: 'haiku' } },
        // a small cap needs proportionate limits: cap - hard must hold one tool result + 8000
        budget: { cap: CAP, softRatio: 0.6, hardRatio: 0.75, maxToolResultTokens: 4000, spillPreviewTokens: 1000 },
      }),
    );

    const out: string[] = [];
    const err: string[] = [];
    const code = await main(['run', GOAL, '--workdir', dir, '--cap', String(CAP), '--frame-tier', 'small'], {
      cwd: dir,
      stdout: (t) => void out.push(t),
      stderr: (t) => void err.push(t),
      signals: false,
    });
    assert.equal(code, 0, `exit code (stderr: ${err.join('')})`);

    const runsDir = join(dir, '.harness', 'runs');
    const runDir = join(runsDir, readdirSync(runsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().at(-1)!);
    const events: Ev[] = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Ev);
    const of = (t: string) => events.filter((e) => e.type === t);

    // integrity: the run ended done without cap violations or provider errors
    const end = of('run_end').at(-1)!;
    assert.equal(end.status, 'done');
    assert.equal(end.capViolations, 0);
    assert.ok(Number(end.maxContextTokens) <= CAP, `maxContextTokens ${String(end.maxContextTokens)} <= ${CAP}`);
    for (const p of of('pop')) assert.ok(Number(p.maxContextTokens) <= CAP);
    assert.equal(of('continuation_fallback').length, 0, 'no continuation fallback');

    // structure: the root has a head turn; steps have none (anchor at the first assistant message)
    const frames = of('frame_start');
    const root = frames.find((e) => e.kind === 'root');
    assert.ok(root, 'a root frame ran');
    assert.ok(of('head_turn').some((e) => e.frame === root.frame), 'the root ran a head turn');
    const steps = frames.filter((e) => e.kind === 'step');
    assert.ok(steps.length >= 2, `at least 2 step frames (got ${steps.length})`);
    for (const st of steps) {
      assert.ok(!of('head_turn').some((e) => e.frame === st.frame), `step ${String(st.frame)} has no head turn`);
    }
    assert.ok(of('push').length >= 2, 'tasked handoffs with context inherit pushed steps');
    // handoff with context fresh and no task: a subagent frame that is neither root, background nor step
    const fresh = frames.filter((e) => !['root', 'background', 'step'].includes(String(e.kind)) && e.task === undefined);
    assert.ok(fresh.length >= 1, 'an untasked fresh handoff ran');
    assert.ok(of('harness_tool').some((e) => e.tool === 'handoff'), 'the handoff tool was used');

    // rewind: the first usage of the parent after the first pop reads from the cache
    const firstPop = events.findIndex((e) => e.type === 'pop');
    assert.ok(firstPop >= 0, 'a step popped');
    const parent = events.slice(0, firstPop).reverse().find((e) => e.type === 'push')?.frame;
    const after = events.slice(firstPop + 1).find((e) => e.type === 'usage' && (parent === undefined || e.frame === parent));
    assert.ok(after, 'a request follows the first rewind');
    assert.ok(Number(after.cacheRead) > 0, `cacheRead after rewind > 0 (got ${String(after.cacheRead)})`);

    // step isolation: the secret from step A's brief is not known to step B
    const aFile = join(dir, 'a.txt');
    assert.ok(existsSync(aFile), 'step A wrote a.txt');
    const SECRET = /[A-Z]{10}/.exec(readFileSync(aFile, 'utf8'))?.[0];
    assert.ok(SECRET, 'a.txt holds a 10-letter word');
    const [, stepB] = steps;
    const bSummary = join(runDir, 'frames', String(stepB!.frame), 'summary.md');
    assert.ok(existsSync(bSummary), 'step B has a summary');
    assert.ok(!readFileSync(bSummary, 'utf8').includes(SECRET), 'step B did not learn the secret word');
    const bFile = join(dir, 'b.txt');
    if (existsSync(bFile)) assert.ok(!readFileSync(bFile, 'utf8').includes(SECRET), 'b.txt lacks the secret word');
  } finally {
    if (!process.env.HARNESS_LIVE_KEEP) {
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
      } catch {
        // on Windows a lingering child process can hold the directory; the temp dir stays
      }
    }
  }
});

// Live steer test: a frame crosses a low push threshold during a long tool-using turn; the steer lands
// inside that turn. Also checks the context probe taken at system/init. Skipped unless HARNESS_LIVE=1.
// Run with `npm run test:live` (subscription login, no API key).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../../src/cli.ts';
import { ClaudeProvider } from '../../src/providers/claude/claude-provider.ts';

const live = process.env.HARNESS_LIVE === '1';
const CAP = 60000;
const PUSH_AT_FRACTION = 0.2;
const FILES = 8;

interface Ev {
  type: string;
  frame?: string;
  [k: string]: unknown;
}

const GOAL = [
  `This is a protocol test. The directory holds f1.txt to f${FILES}.txt.`,
  `Read each of them with its own separate read call, one after another (${FILES} calls, never in parallel).`,
  'After the last one, write summary.txt containing the first word of each file, one per line, then complete.',
].join('\n');

test('live steer: a steer lands inside a running turn; the init probe is positive', { skip: !live, timeout: 1_200_000 }, async () => {
  assert.equal(process.env.ANTHROPIC_API_KEY, undefined, 'no API key in the environment');
  const dir = mkdtempSync(join(tmpdir(), 'harness-live-steer-'));
  try {
    const sh = (...a: string[]) => execFileSync('git', a, { cwd: dir, stdio: 'ignore' });
    sh('init', '-q');
    sh('config', 'user.email', 'live@example.com');
    sh('config', 'user.name', 'live');
    for (let i = 1; i <= FILES; i++) {
      // about 2500 tokens per file, so the reads grow the context steadily
      const body = Array.from({ length: 120 }, (_, n) => `word${i}x${n} lorem ipsum dolor sit amet consectetur`).join('\n');
      writeFileSync(join(dir, `f${i}.txt`), `File${i}\n${body}\n`);
    }
    sh('add', '.');
    sh('commit', '-q', '-m', 'init');
    writeFileSync(
      join(dir, 'harness.config.json'),
      JSON.stringify({
        models: { frame: 'small', background: 'small' },
        tiers: { claude: { small: 'haiku', medium: 'haiku', large: 'haiku' } },
        budget: { cap: CAP, softRatio: 0.6, hardRatio: 0.75, maxToolResultTokens: 4000, spillPreviewTokens: 1000 },
        descent: { mode: 'lazy', pushAtFraction: PUSH_AT_FRACTION, steer: true },
      }),
    );

    const provider = new ClaudeProvider({ tiers: { small: 'haiku', medium: 'haiku', large: 'haiku' }, serverName: 'harness' });
    const out: string[] = [];
    const err: string[] = [];
    const code = await main(['run', GOAL, '--workdir', dir, '--cap', String(CAP), '--frame-tier', 'small'], {
      cwd: dir,
      provider,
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

    // the context probe at system/init returned a positive token count before the first request
    const root = events.find((e) => e.type === 'frame_start' && e.kind === 'root');
    assert.ok(root?.frame, 'a root frame ran');
    const probe = provider.claude.initProbe(String(root.frame));
    assert.ok(probe, 'an init probe was taken for the root frame');
    assert.ok(probe.totalTokens > 0, `init probe totalTokens > 0 (got ${probe.totalTokens})`);

    // a steer event is logged
    const steerAt = events.findIndex((e) => e.type === 'push_threshold' || e.type === 'budget_soft');
    assert.ok(steerAt >= 0, 'a steer event (push_threshold or budget_soft) was logged');
    const steer = events[steerAt]!;
    assert.ok(Number(steer.contextTokens) >= Number(steer.threshold), 'the steer fired at or above its threshold');

    // it lands inside the turn: the same frame keeps working after it, before the cycle ends
    const frame = steer.frame;
    const rest = events.slice(steerAt + 1).filter((e) => e.frame === frame);
    const cycleEnd = rest.findIndex((e) => e.type === 'cycle_end');
    const inTurn = cycleEnd < 0 ? rest : rest.slice(0, cycleEnd);
    assert.ok(
      inTurn.some((e) => e.type === 'usage'),
      'a request follows the steer inside the same turn',
    );
    assert.ok(
      inTurn.some((e) => e.type === 'tool_call' || e.type === 'harness_tool' || e.type === 'push'),
      'the agent acts after the steer in the same turn',
    );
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

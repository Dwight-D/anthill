import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG } from '../src/config.ts';
import { createGit, type Git } from '../src/core/git.ts';
import type { FrameRecord } from '../src/core/store/frame-store.ts';
import {
  CHECK_LOG_MAX_BYTES,
  collectEvidence,
  commandPaths,
  decideAutoAccept,
  isGuarded,
  renderEvidence,
  runCheck,
  type CheckResult,
  type Evidence,
} from '../src/core/engine/evidence.ts';

const judgeOn = { ...DEFAULT_CONFIG.judge, autoAccept: true };
const judgeOff = DEFAULT_CONFIG.judge;

function withDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'harness-evidence-'));
  return fn(dir).finally(() => rmSync(dir, { recursive: true, force: true }));
}

function script(dir: string, name: string, body: string): void {
  writeFileSync(join(dir, name), body);
}

const opts = (dir: string, over: Partial<Parameters<typeof runCheck>[1]> = {}): Parameters<typeof runCheck>[1] => ({
  cwd: dir,
  timeoutMs: 30000,
  shell: null,
  tailChars: 1500,
  logPath: join(dir, 'logs', 'check-1.log'),
  ...over,
});

// ---------------------------------------------------------------- runCheck

test('runCheck: exit 0 reports exit 0, stdout in the tail and in the log', async () => {
  await withDir(async (dir) => {
    script(dir, 'ok.js', "console.log('HELLO-OUT');");
    const r = await runCheck('node ok.js', opts(dir));
    assert.equal(r.exit, 0);
    assert.equal(r.timedOut, false);
    assert.match(r.tail, /HELLO-OUT/);
    assert.ok(r.ms >= 0);
    assert.match(readFileSync(join(dir, 'logs', 'check-1.log'), 'utf8'), /HELLO-OUT/);
  });
});

test('runCheck: exit 1 is reported and stderr is captured', async () => {
  await withDir(async (dir) => {
    script(dir, 'bad.js', "console.error('BOOM-ERR'); process.exit(1);");
    const r = await runCheck('node bad.js', opts(dir));
    assert.equal(r.exit, 1);
    assert.equal(r.timedOut, false);
    assert.match(r.tail, /BOOM-ERR/);
  });
});

test('runCheck: runs in the given cwd and closes stdin', async () => {
  await withDir(async (dir) => {
    script(
      dir,
      'env.js',
      "console.log('CWD=' + process.cwd()); console.log('CI=' + process.env.CI);" +
        "process.stdin.on('end', () => console.log('STDIN-CLOSED')); process.stdin.resume();",
    );
    const r = await runCheck('node env.js', opts(dir));
    assert.equal(r.exit, 0);
    assert.match(r.tail, /CI=1/);
    assert.match(r.tail, /STDIN-CLOSED/);
    assert.match(r.tail, /CWD=/);
  });
});

test('runCheck: the tail is capped to tailChars (prefixed with an ellipsis) while the log keeps more', async () => {
  await withDir(async (dir) => {
    script(dir, 'big.js', "console.log('a'.repeat(5000) + 'END-MARK');");
    const r = await runCheck('node big.js', opts(dir, { tailChars: 100 }));
    assert.equal(r.exit, 0);
    assert.ok(r.tail.length <= 101, `tail length ${r.tail.length}`);
    assert.ok(r.tail.startsWith('…'));
    assert.match(r.tail, /END-MARK$/);
    const log = readFileSync(join(dir, 'logs', 'check-1.log'), 'utf8');
    assert.ok(log.length > 4000, `log length ${log.length}`);
    assert.ok(log.length <= CHECK_LOG_MAX_BYTES);
  });
});

test('runCheck: a short output is not prefixed with an ellipsis', async () => {
  await withDir(async (dir) => {
    script(dir, 'short.js', "console.log('tiny');");
    const r = await runCheck('node short.js', opts(dir));
    assert.ok(!r.tail.startsWith('…'));
    assert.equal(r.tail.trim(), 'tiny');
  });
});

test('runCheck: the log is capped at CHECK_LOG_MAX_BYTES', async () => {
  await withDir(async (dir) => {
    script(dir, 'huge.js', "console.log('b'.repeat(200000) + 'LAST-MARK');");
    const r = await runCheck('node huge.js', opts(dir, { tailChars: 50 }));
    assert.equal(r.exit, 0);
    const log = readFileSync(join(dir, 'logs', 'check-1.log'), 'utf8');
    assert.ok(log.length <= CHECK_LOG_MAX_BYTES, `log length ${log.length}`);
    assert.match(log, /LAST-MARK/);
  });
});

test('runCheck: a timeout kills a long process and reports timedOut within seconds', async () => {
  await withDir(async (dir) => {
    script(dir, 'sleep.js', "console.log('started'); setTimeout(() => {}, 60000);");
    const t0 = Date.now();
    const r = await runCheck('node sleep.js', opts(dir, { timeoutMs: 1000 }));
    const wall = Date.now() - t0;
    assert.equal(r.timedOut, true);
    assert.ok(wall < 9000, `settled after ${wall} ms`);
    assert.match(r.tail, /started/);
  });
});

test('runCheck: a command that does not exist fails', async () => {
  await withDir(async (dir) => {
    const r = await runCheck('definitely-not-a-command-xyz-91', opts(dir));
    assert.equal(r.timedOut, false);
    assert.notEqual(r.exit, 0);
  });
});

// ---------------------------------------------------------------- commandPaths

test('commandPaths: keeps existing workdir paths, drops flags and missing tokens, normalises and de-duplicates', async () => {
  await withDir(async (dir) => {
    script(dir, 'a.js', '');
    mkdirSync(join(dir, 'src'));
    script(join(dir, 'src'), 'b.js', '');
    const got = commandPaths('node ./a.js --flag -x=src missing.js "a.js" src\\b.js; node src/b.js', dir);
    assert.deepEqual([...got].sort(), ['a.js', 'src', 'src/b.js']);
  });
});

test('commandPaths: an absolute path inside the workdir becomes relative; one outside is dropped', async () => {
  await withDir(async (dir) => {
    script(dir, 'a.js', '');
    const outside = mkdtempSync(join(tmpdir(), 'harness-evidence-out-'));
    try {
      const got = commandPaths(`node ${join(dir, 'a.js')} ${outside}`, dir);
      assert.deepEqual(got, ['a.js']);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});

test('commandPaths: a command without paths gives an empty list', async () => {
  await withDir(async (dir) => {
    assert.deepEqual(commandPaths('node -v', dir), []);
  });
});

// ---------------------------------------------------------------- isGuarded

test('isGuarded: exact file, directory prefix, glob entry, command token and default patterns', async () => {
  await withDir(async (dir) => {
    script(dir, 'check.js', '');
    const items = [{ text: 'x', check: 'node check.js', paths: ['lib', 'docs/*.md', 'exact.txt'] }];
    const pats = DEFAULT_CONFIG.judge.guardPatterns;
    assert.equal(isGuarded('check.js', items, dir, []), 'check.js');
    assert.equal(isGuarded('lib/deep/x.js', items, dir, []), 'lib');
    assert.equal(isGuarded('lib', items, dir, []), 'lib');
    assert.equal(isGuarded('docs/a.md', items, dir, []), 'docs/*.md');
    assert.equal(isGuarded('exact.txt', items, dir, []), 'exact.txt');
    assert.equal(isGuarded('library/x.js', items, dir, []), undefined);
    assert.equal(isGuarded('other.js', items, dir, []), undefined);
    assert.equal(isGuarded('src/a.test.ts', items, dir, pats), '**/*.test.*');
    assert.equal(isGuarded('package.json', items, dir, pats), '**/package.json');
    assert.ok(isGuarded('test/foo.js', items, dir, pats));
    assert.equal(isGuarded('src/plain.ts', items, dir, pats), undefined);
  });
});

// ---------------------------------------------------------------- decideAutoAccept

const frame = (over: Partial<FrameRecord> = {}): FrameRecord =>
  ({
    id: 'F-0003',
    createdAt: '2026-12-21T10:00:00.000Z',
    kind: 'step',
    depth: 1,
    tier: 'medium',
    status: 'done',
    outcome: 'done',
    cycles: 1,
    nudges: 0,
    consecutiveOverflows: 0,
    maxContextTokens: 0,
    requests: 1,
    contract: { criteria: '- a', then: 'complete', items: [{ text: 'a', check: 'node ok.js' }] },
    ...over,
  }) as FrameRecord;

const check = (over: Partial<CheckResult> = {}): CheckResult => ({
  n: 1,
  criterion: 'a',
  command: 'node ok.js',
  exit: 0,
  timedOut: false,
  ms: 5,
  tail: '',
  ...over,
});

const evidence = (over: Partial<Evidence> = {}): Evidence => ({
  child: 'F-0003',
  diff: { stat: [' src/x.js | 1 +', ' 1 file changed, 1 insertion(+)'], files: ['src/x.js'] },
  checks: [check()],
  ms: 10,
  criteria: 1,
  ...over,
});

test('decideAutoAccept: switch off', async () => {
  await withDir(async (dir) => {
    const d = decideAutoAccept(frame(), evidence(), judgeOff, dir);
    assert.equal(d.result, 'off');
    assert.match(d.reason, /switch off/);
  });
});

test('decideAutoAccept: all checks pass and no guarded path is touched -> accepted', async () => {
  await withDir(async (dir) => {
    script(dir, 'ok.js', '');
    const d = decideAutoAccept(frame(), evidence(), judgeOn, dir);
    assert.equal(d.result, 'accepted');
    assert.match(d.reason, /all 1 checks passed/);
  });
});

test('decideAutoAccept: refusals name the first failing condition', async () => {
  await withDir(async (dir) => {
    script(dir, 'ok.js', '');
    const refused = (f: FrameRecord, e: Evidence, re: RegExp) => {
      const d = decideAutoAccept(f, e, judgeOn, dir);
      assert.equal(d.result, 'refused', d.reason);
      assert.match(d.reason, re);
    };
    refused(frame({ outcome: 'partial' }), evidence(), /outcome partial/);
    refused(frame({ contract: { criteria: 'plain', then: 'complete' } }), evidence({ checks: [] }), /criteria without checks/);
    refused(
      frame({ contract: { criteria: '- a\n- b', then: 'complete', items: [{ text: 'a', check: 'node ok.js' }, { text: 'b' }] } }),
      evidence({ criteria: 2 }),
      /criterion 2 has no check/,
    );
    refused(frame(), evidence({ diff: { unavailable: 'no baseline' } }), /diff unavailable: no baseline/);
    refused(frame(), evidence({ checks: [check({ exit: 1 })] }), /check 1 failed \(exit 1\)/);
    refused(frame(), evidence({ checks: [check({ exit: null, timedOut: true })] }), /check 1 timed out/);
    refused(
      frame(),
      evidence({ diff: { stat: [' ok.js | 1 +'], files: ['ok.js'] } }),
      /diff touches ok\.js \(guard ok\.js\)/,
    );
    refused(
      frame(),
      evidence({ diff: { stat: [' src/a.test.ts | 1 +'], files: ['src/a.test.ts'] } }),
      /diff touches src\/a\.test\.ts \(guard \*\*\/\*\.test\.\*\)/,
    );
  });
});

test('decideAutoAccept: a declared paths entry guards the diff', async () => {
  await withDir(async (dir) => {
    script(dir, 'ok.js', '');
    const f = frame({ contract: { criteria: '- a', then: 'complete', items: [{ text: 'a', check: 'node ok.js', paths: ['src'] }] } });
    const d = decideAutoAccept(f, evidence(), judgeOn, dir);
    assert.equal(d.result, 'refused');
    assert.match(d.reason, /diff touches src\/x\.js \(guard src\)/);
  });
});

// ---------------------------------------------------------------- renderEvidence

test('renderEvidence: diff stat is capped with "+K more files"; exit codes, tails and the criterion are shown', () => {
  const e = evidence({
    diff: {
      stat: [' a.js | 1 +', ' b.js | 1 +', ' c.js | 1 +', ' d.js | 1 +', ' 4 files changed, 4 insertions(+)'],
      files: ['a.js', 'b.js', 'c.js', 'd.js'],
    },
    criteria: 3,
    checks: [
      check({ n: 1, criterion: 'first criterion\nmore text', command: 'node one.js', tail: 'tail one\nsecond line' }),
      check({ n: 2, criterion: 'second criterion', command: 'node two.js', exit: 1, tail: 'FAILED-MARK' }),
      check({ n: 3, criterion: 'third criterion', command: 'node three.js', exit: null, timedOut: true, tail: '' }),
    ],
  });
  const out = renderEvidence(e, { result: 'off', reason: 'switch off' }, { ...judgeOff, diffStatMaxLines: 2 });
  assert.match(out, /^Evidence \(gathered by the harness\):/);
  assert.match(out, /Diff since the step began: 4 files changed, 4 insertions\(\+\)/);
  assert.match(out, /a\.js/);
  assert.match(out, /b\.js/);
  assert.doesNotMatch(out, /c\.js \|/);
  assert.doesNotMatch(out, /d\.js \|/);
  assert.match(out, /… \+2 more files/);
  assert.match(out, /Checks: 3 of 3 criteria carry a check/);
  assert.match(out, /\[pass\] exit 0.* first criterion/);
  assert.doesNotMatch(out, /more text/);
  assert.match(out, /\$ node one\.js/);
  assert.match(out, /^ {2}tail one$/m);
  assert.match(out, /^ {2}second line$/m);
  assert.match(out, /\[fail\] exit 1.* second criterion/);
  assert.match(out, /^ {2}FAILED-MARK$/m);
  assert.match(out, /\[timeout\] exit none.* third criterion/);
  assert.match(out, /Auto-accept: off/);
});

test('renderEvidence: no changes, unavailable diff, no checks and the auto-accept line', () => {
  const none = renderEvidence(
    evidence({ diff: { stat: [], files: [] }, checks: [], criteria: 1 }),
    { result: 'refused', reason: 'criteria without checks' },
    judgeOn,
  );
  assert.match(none, /Diff since the step began: no changes/);
  assert.match(none, /Checks: none \(no criterion carries a check\)/);
  assert.match(none, /Auto-accept: refused: criteria without checks/);
  const unavailable = renderEvidence(
    evidence({ diff: { unavailable: 'no baseline' } }),
    { result: 'accepted', reason: 'all 1 checks passed' },
    judgeOn,
  );
  assert.match(unavailable, /Diff since the step began: unavailable \(no baseline\)/);
  assert.match(unavailable, /Auto-accept: accepted: all 1 checks passed/);
});

// ---------------------------------------------------------------- collectEvidence

function sh(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function gitRepo(dir: string): void {
  sh(dir, 'init', '-q');
  sh(dir, 'config', 'user.email', 'test@example.com');
  sh(dir, 'config', 'user.name', 'Test');
  sh(dir, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(dir, 'README.md'), 'r\n');
  sh(dir, 'add', '-A');
  sh(dir, 'commit', '-q', '-m', 'init');
}

test('collectEvidence: diff stat since the baseline, check results, check log files and onCheck', async () => {
  await withDir(async (dir) => {
    gitRepo(dir);
    script(dir, 'ok.js', "console.log('CHECK-RAN');");
    const runDir = join(dir, '.harness', 'runs', 'r1');
    mkdirSync(runDir, { recursive: true });
    const git = createGit(dir);
    const tree = await git.snapshot!(['.harness']);
    writeFileSync(join(dir, 'made.txt'), 'x\n');
    const seen: CheckResult[] = [];
    const f = frame({ baseline: { tree, at: '2026-12-21T10:00:00.000Z' } });
    const e = await collectEvidence({
      workdir: dir,
      runDir,
      frame: f,
      git,
      exclude: ['.harness'],
      judge: judgeOn,
      onCheck: async (r) => {
        seen.push(r);
      },
    });
    assert.equal(e.child, 'F-0003');
    assert.ok('files' in e.diff);
    assert.deepEqual('files' in e.diff ? e.diff.files : [], ['made.txt']);
    assert.equal(e.checks.length, 1);
    assert.equal(e.checks[0]!.n, 1);
    assert.equal(e.checks[0]!.exit, 0);
    assert.equal(e.checks[0]!.command, 'node ok.js');
    assert.match(e.checks[0]!.tail, /CHECK-RAN/);
    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.n, 1);
    assert.ok(existsSync(join(runDir, 'evidence', 'F-0003', 'check-1.log')));
  });
});

test('collectEvidence: no baseline or a Git without diffTrees gives an unavailable diff; checks still run', async () => {
  await withDir(async (dir) => {
    gitRepo(dir);
    script(dir, 'ok.js', '');
    const runDir = join(dir, 'run');
    mkdirSync(runDir);
    const noBaseline = await collectEvidence({
      workdir: dir,
      runDir,
      frame: frame(),
      git: createGit(dir),
      exclude: [],
      judge: judgeOn,
    });
    assert.ok('unavailable' in noBaseline.diff);
    assert.equal(noBaseline.checks[0]!.exit, 0);
    const bare: Git = { async assertRepo() {}, async commitAll() { return undefined; } };
    const noGit = await collectEvidence({
      workdir: dir,
      runDir,
      frame: frame({ baseline: { tree: 'abc', at: 'x' } }),
      git: bare,
      exclude: [],
      judge: judgeOn,
    });
    assert.ok('unavailable' in noGit.diff);
    assert.equal(noGit.checks.length, 1);
  });
});

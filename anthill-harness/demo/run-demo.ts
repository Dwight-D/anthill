// Acceptance demo (HARNESS_SPEC.md §13): copies the fixture to a temp dir, runs the harness on
// PLAN.md with the real provider, checks the result and prints the frame table.
import { spawn, spawnSync } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemClock } from '../src/core/clock.ts';
import { buildStatus, fmt, latestRunDir } from '../src/core/engine/status.ts';
import { createEventLog } from '../src/core/store/event-log.ts';
import { createFrameStore } from '../src/core/store/frame-store.ts';
import { createRunStore } from '../src/core/store/run-store.ts';
import { createTaskStore } from '../src/core/store/task-store.ts';

const here = dirname(fileURLToPath(import.meta.url));
const harnessRoot = resolve(here, '..');
const cli = join(harnessRoot, 'src', 'cli.ts');

function parseCap(argv: string[]): number | undefined {
  const i = argv.indexOf('--cap');
  if (i === -1) return undefined;
  const n = Number(argv[i + 1]);
  if (!Number.isInteger(n) || n <= 0) throw new Error('--cap needs a positive integer');
  return n;
}

function parseLogDir(argv: string[]): string | undefined {
  const i = argv.indexOf('--log-dir');
  if (i === -1) return undefined;
  const v = argv[i + 1];
  if (!v || v.startsWith('--')) throw new Error('--log-dir needs a directory');
  return resolve(process.cwd(), v);
}

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout;
}

function runCli(args: string[], cwd: string, stream: boolean): Promise<{ code: number; stdout: string }> {
  return new Promise((res, rej) => {
    const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), cli, ...args], { cwd, stdio: ['ignore', 'pipe', 'inherit'] });
    let stdout = '';
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString();
      if (stream) process.stdout.write(d);
    });
    child.on('error', rej);
    child.on('close', (code) => res({ code: code ?? 1, stdout }));
  });
}

interface Check {
  n: number;
  name: string;
  ok: boolean;
  detail: string;
}


async function main(): Promise<number> {
  const cap = parseCap(process.argv.slice(2));
  const logDir = parseLogDir(process.argv.slice(2));
  const workdir = await mkdtemp(join(tmpdir(), 'harness-demo-'));
  await cp(join(here, 'fixture'), workdir, { recursive: true });
  await cp(join(here, 'PLAN.md'), join(workdir, 'PLAN.md'));
  git(workdir, 'init', '-q');
  git(workdir, 'config', 'user.email', 'demo@example.invalid');
  git(workdir, 'config', 'user.name', 'harness demo');
  git(workdir, 'add', '-A');
  git(workdir, 'commit', '-q', '-m', 'initial fixture');
  const baseline = spawnSync(process.execPath, ['--test'], { cwd: workdir, encoding: 'utf8' });
  if (baseline.status !== 0) throw new Error(`fixture tests fail before the run:\n${baseline.stdout}${baseline.stderr}`);
  console.log(`demo workdir ${workdir}`);

  const runArgs = ['run', join(workdir, 'PLAN.md'), '--workdir', workdir, ...(cap ? ['--cap', String(cap)] : []), ...(logDir ? ['--log-dir', logDir] : [])];
  const run = await runCli(runArgs, workdir, true);

  const runsDir = logDir ?? join(workdir, '.harness', 'runs');
  const runDir = await latestRunDir(runsDir);
  if (!runDir) {
    console.log('FAIL no run directory was created');
    return 1;
  }
  const runId = runDir.split(/[\\/]/).at(-1)!;
  const record = await createRunStore(runDir, systemClock).load();
  const tasks = await createTaskStore(runDir, systemClock).list();
  const frames = await createFrameStore(runDir, systemClock).list();
  const events = await createEventLog(runDir, systemClock).read();
  const status = await buildStatus(runDir, { events: 0 });
  const effectiveCap = record.config.budget.cap;
  const checks: Check[] = [];
  const add = (n: number, name: string, ok: boolean, detail = '') => checks.push({ n, name, ok, detail });

  // Lazy descent (DECISIONS D4): a goal that fits one frame finishes with no pushes. The push-specific
  // checks then pass on their own terms; with pushes they keep the step, tier and judge invariants.
  const pushes = events.filter((e) => e.type === 'push').length;

  // 1
  add(1, 'exit code 0, run.json status done', run.code === 0 && record.status === 'done', `exit ${run.code}, status ${record.status}`);

  // 2
  const done = tasks.filter((t) => t.status === 'done');
  const open = tasks.filter((t) => t.status !== 'done' && t.status !== 'discarded');
  const noEvidence = done.filter((t) => t.evidence.trim() === '');
  add(
    2,
    'tasks done or discarded, >= 4 done (>= 1 with no pushes), evidence on done tasks',
    open.length === 0 && done.length >= (pushes > 0 ? 4 : 1) && noEvidence.length === 0,
    `done ${done.length}, open ${open.map((t) => t.id).join(',') || 'none'}, no evidence ${noEvidence.map((t) => t.id).join(',') || 'none'}`,
  );

  // 3
  const logLines = git(workdir, 'log', '--reverse', '--format=%H%x09%s').trim().split('\n').filter(Boolean);
  const after = logLines.slice(1).map((l) => {
    const [sha = '', ...subject] = l.split('\t');
    return { sha, subject: subject.join('\t') };
  });
  const expected = new Map(done.map((t) => [`${t.id}: ${t.title}`, t]));
  const missingSha = done.filter((t) => !t.commit || !/^[0-9a-f]{7,40}$/.test(t.commit));
  const subjectsOk =
    after.length === done.length && after.every((c) => expected.has(c.subject)) && new Set(after.map((c) => c.subject)).size === after.length;
  const shaOk = done.every((t) => t.commit && after.some((c) => c.sha.startsWith(t.commit!)));
  const touched = git(workdir, 'log', '--name-only', '--format=').split('\n').filter((p) => p.startsWith('.harness/'));
  add(
    3,
    'one commit per done task, subject "<T-id>: <title>", no .harness/ paths',
    missingSha.length === 0 && subjectsOk && shaOk && touched.length === 0,
    `commits after initial ${after.length}, done ${done.length}, missing sha ${missingSha.map((t) => t.id).join(',') || 'none'}, .harness paths ${touched.length}`,
  );

  // 4
  const tests = spawnSync(process.execPath, ['--test'], { cwd: workdir, encoding: 'utf8' });
  const testDir = join(workdir, 'test');
  const testFiles = (await readdir(testDir).catch(() => [] as string[])).filter((f) => f.endsWith('.js'));
  const testText = (await Promise.all(testFiles.map((f) => readFile(join(testDir, f), 'utf8')))).join('\n');
  const missingWords = ['budget', 'report', 'import'].filter((w) => !testText.includes(w));
  add(4, 'node --test passes, tests cover budget/report/import', tests.status === 0 && missingWords.length === 0, `node --test exit ${tests.status}, missing ${missingWords.join(',') || 'none'}`);

  // 5
  const pops = events.filter((e) => e.type === 'pop');
  const over = pops.filter((e) => Number(e.maxContextTokens) > effectiveCap);
  const runEnd = events.filter((e) => e.type === 'run_end').at(-1);
  add(
    5,
    'pops within cap, run_end.capViolations 0',
    over.length === 0 && runEnd !== undefined && Number(runEnd.capViolations) === 0,
    `cap ${fmt(effectiveCap)}, max ${fmt(Number(runEnd?.maxContextTokens ?? 0))}, pops over cap ${over.length}, capViolations ${String(runEnd?.capViolations)}`,
  );

  // 6
  const rootFrame = frames.find((f) => f.kind === 'root');
  const byId = new Map(frames.map((f) => [f.id, f]));
  const rootSteps = pops.filter((e) => {
    const f = e.frame ? byId.get(e.frame) : undefined;
    return f?.kind === 'step' && f.parent === rootFrame?.id;
  });
  const crossTier = events.filter((e) => {
    if (e.type !== 'delegate') return false;
    const parent = e.frame ? byId.get(e.frame) : undefined;
    return parent !== undefined && e.tier !== parent.tier;
  });
  // work below the root's tier: a step pushed on a lower tier, or a delegate on another tier
  const lowerSteps = rootSteps.filter((e) => byId.get(e.frame!)?.tier !== rootFrame?.tier);
  add(
    6,
    'no pushes, or root popped >= 3 steps with work on another tier (step tier or delegate)',
    pushes === 0 || (rootSteps.length >= 3 && lowerSteps.length + crossTier.length >= 1),
    `pushes ${pushes}, root step pops ${rootSteps.length}, steps on another tier ${lowerSteps.length}, cross-tier delegates ${crossTier.length}`,
  );

  // 7
  const st = await runCli(['status', runId, '--workdir', workdir, ...(logDir ? ['--log-dir', logDir] : [])], workdir, false);
  add(7, 'status exits 0 and reports status done', st.code === 0 && /status done/.test(st.stdout), `exit ${st.code}`);

  // 8
  const charter = await readFile(join(runDir, 'charter.md'), 'utf8').catch(() => '');
  const criteria = /## Success criteria\s*\n((?:\s*- .+\n?)+)/.exec(charter);
  const report = await readFile(join(runDir, 'report.md'), 'utf8').catch(() => '');
  const assessment = rootFrame?.assessment?.trim() ?? '';
  const firstLine = assessment.split('\n', 1)[0] ?? '';
  add(
    8,
    'charter.md has a success criterion, report.md has the root assessment',
    criteria !== null && assessment !== '' && report.includes(firstLine),
    `criteria ${criteria ? criteria[1]!.trim().split('\n').length : 0}, assessment chars ${assessment.length}, report.md ${report.length} chars`,
  );

  // 9
  const stepFrames = frames.filter((f) => f.kind === 'step');
  const stepPops = pops.filter((e) => e.frame && byId.get(e.frame)?.kind === 'step');
  const judges = events.filter((e) => e.type === 'judge');
  const unjudged = stepPops.filter((e) => !byId.get(e.frame!)?.verdict);
  // a task a step worked must be accepted; a task the root or another frame did itself needs no verdict
  const unaccepted = done.filter(
    (t) => stepFrames.some((f) => f.task === t.id) && !stepFrames.some((f) => f.task === t.id && f.verdict?.kind === 'accept'),
  );
  add(
    9,
    'every popped step has a verdict, every step task accepted (vacuous with no pushes)',
    judges.length === stepPops.length && unjudged.length === 0 && unaccepted.length === 0,
    `judge events ${judges.length}, step pops ${stepPops.length}, unjudged ${unjudged.length}, done tasks without accept ${unaccepted.map((t) => t.id).join(',') || 'none'}`,
  );

  // frame table
  console.log('\nFrame table');
  console.log(['id', 'kind', 'tier', 'task', 'outcome', 'max context'].join(' | '));
  for (const r of status.frames.rows) {
    console.log([r.id, r.kind, r.tier, r.task ?? '-', r.outcome ?? r.status, fmt(r.maxContextTokens)].join(' | '));
  }
  console.log(`\ncap ${fmt(effectiveCap)}; max frame context ${fmt(status.context.maxFrameContext)}; run ${runId}; run directory ${runDir}`);
  console.log('\nChecks');
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.n}. ${c.name} (${c.detail})`);
  const failed = checks.filter((c) => !c.ok).length;
  console.log(failed === 0 ? '\ndemo PASS' : `\ndemo FAIL (${failed} of ${checks.length} checks failed)`);
  return failed === 0 ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e instanceof Error ? (e.stack ?? e.message) : String(e));
    process.exit(1);
  },
);

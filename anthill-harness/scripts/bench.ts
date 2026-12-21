// Occasional benchmark: plain Claude Code vs the harness on one plan and fixture (BENCHMARKS.md).
// Spends subscription quota; never run routinely and never from tests.
import { spawn, spawnSync } from 'node:child_process';
import { appendFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { latestRunDir } from '../src/core/engine/status.ts';
import type { MetricsReport } from '../src/core/engine/metrics.ts';
import {
  ccRow,
  harnessRow,
  parseBenchArgs,
  parseClaudeResult,
  parsePassingTests,
  parseTranscript,
  renderAppend,
  renderReport,
  scrubEnv,
  type Extras,
  type Row,
} from './bench-lib.ts';

const here = dirname(fileURLToPath(import.meta.url));
const harnessRoot = resolve(here, '..');
const cli = join(harnessRoot, 'src', 'cli.ts');

function run(cmd: string, args: string[], cwd: string, env?: Record<string, string>): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', ...(env ? { env } : {}), maxBuffer: 256 * 1024 * 1024, shell: false });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

async function prepare(root: string, name: string, fixture: string, plan: string): Promise<string> {
  const dir = join(root, name);
  await cp(fixture, dir, { recursive: true });
  run('git', ['init', '-q'], dir);
  run('git', ['config', 'user.email', 'bench@example.invalid'], dir);
  run('git', ['config', 'user.name', 'harness bench'], dir);
  run('git', ['add', '-A'], dir);
  run('git', ['commit', '-q', '-m', 'initial fixture'], dir);
  return dir;
}

function extras(workdir: string): Extras {
  // npm is npm.cmd on Windows, which spawnSync cannot launch without a shell.
  const r = spawnSync('npm test --silent', { cwd: workdir, encoding: 'utf8', shell: true, maxBuffer: 256 * 1024 * 1024 });
  const tests = { stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  const count = run('git', ['rev-list', '--count', 'HEAD'], workdir);
  return { testsPassing: parsePassingTests(tests.stdout + tests.stderr), commits: Math.max(0, Number(count.stdout.trim()) - 1) };
}

function projectDirName(workdir: string): string {
  return resolve(workdir).replace(/[^A-Za-z0-9]/g, '-');
}

async function runCc(workdir: string, planText: string): Promise<Row> {
  const r = run('claude', ['-p', planText, '--model', 'opus', '--output-format', 'json', '--dangerously-skip-permissions'], workdir, scrubEnv(process.env));
  if (r.status !== 0) throw new Error(`claude -p failed (exit ${r.status}): ${r.stderr}`);
  await writeFile(join(workdir, '..', 'cc-result.json'), r.stdout, 'utf8');
  const result = parseClaudeResult(r.stdout);
  const transcript = await readFile(join(homedir(), '.claude', 'projects', projectDirName(workdir), `${result.sessionId}.jsonl`), 'utf8');
  return ccRow(result, parseTranscript(transcript), extras(workdir));
}

function runCli(args: string[], cwd: string): Promise<number> {
  return new Promise((res, rej) => {
    const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), cli, ...args], { cwd, stdio: ['ignore', 'inherit', 'inherit'], env: scrubEnv(process.env) });
    child.on('error', rej);
    child.on('close', (code) => res(code ?? 1));
  });
}

async function runHarness(workdir: string, planPath: string, runsDir: string, config?: string): Promise<Row> {
  const code = await runCli(['run', planPath, '--workdir', workdir, '--log-dir', runsDir, ...(config ? ['--config', resolve(config)] : [])], workdir);
  if (code !== 0) console.error(`harness run exited ${code}`);
  const runDir = await latestRunDir(runsDir);
  if (!runDir) throw new Error('harness run left no run directory');
  const report = JSON.parse(await readFile(join(runDir, 'metrics.json'), 'utf8')) as MetricsReport;
  return harnessRow(report, extras(workdir));
}

async function main(): Promise<void> {
  const args = parseBenchArgs(process.argv.slice(2));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const root = join(resolve(args.logDir), `run-${stamp}`);
  await mkdir(root, { recursive: true });
  const fixture = resolve(args.fixture);
  const planPath = resolve(args.plan);
  const planText = await readFile(planPath, 'utf8');
  const rows: Row[] = [];
  if (args.only !== 'harness') {
    const wd = await prepare(root, 'cc', fixture, planPath);
    await cp(planPath, join(wd, 'PLAN.md')).catch(() => undefined);
    console.log(`cc workdir ${wd}`);
    rows.push(await runCc(wd, planText));
  }
  if (args.only !== 'cc') {
    const wd = await prepare(root, 'harness', fixture, planPath);
    console.log(`harness workdir ${wd}`);
    rows.push(await runHarness(wd, planPath, join(root, 'harness-runs'), args.harnessConfig));
  }
  const commit = run('git', ['rev-parse', '--short', 'HEAD'], harnessRoot).stdout.trim();
  const models = [...new Set(rows.flatMap((r) => Object.keys(r.costByModel)))].join(', ') || 'unknown';
  const info = { date: new Date().toISOString().slice(0, 10), harnessCommit: commit, models, plan: args.plan, fixture: args.fixture };
  const base = join(resolve(args.logDir), `bench-${stamp}`);
  await writeFile(`${base}.md`, renderReport(rows, info), 'utf8');
  await writeFile(`${base}.json`, JSON.stringify({ info, rows }, null, 2) + '\n', 'utf8');
  await appendFile(join(harnessRoot, 'BENCHMARKS.md'), renderAppend(rows, info), 'utf8');
  console.log(renderReport(rows, info));
  console.log(`wrote ${base}.md and ${base}.json; appended to BENCHMARKS.md`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? (e.stack ?? e.message) : String(e));
    process.exit(1);
  },
);

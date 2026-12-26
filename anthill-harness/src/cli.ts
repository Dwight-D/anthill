import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildHarness } from './app.ts';
import { ConfigError, loadConfig, readWatchdogSection, runsDirFor, withDefaults, type HarnessConfig } from './config.ts';
import type { Clock } from './core/clock.ts';
import { buildMetrics, formatMetrics } from './core/engine/metrics.ts';
import { buildStatus, fmt, formatStatus, latestRunDir } from './core/engine/status.ts';
import { followRun, watchLine } from './core/engine/watch-follow.ts';
import { RunLockHeld } from './core/fsutil.ts';
import { createGit, NotAGitRepo, type Git } from './core/git.ts';
import { ProviderIntegrityError, type AgentProvider } from './core/provider.ts';
import type { HarnessEvent } from './core/store/event-log.ts';
import { createEventLog } from './core/store/event-log.ts';
import { createRunStore, type RunRecord } from './core/store/run-store.ts';
import { systemClock } from './core/clock.ts';
import { ProviderUnavailable } from './providers/index.ts';

export const USAGE = `anthill-harness <command>

Commands:
  run <goal-text | plan-file> | --goal-file <file> [--workdir <dir>] [--config <file>] [--cap <tokens>] [--frame-tier small|medium|large]
                [--log-dir <dir>]
                                                        drive a goal to done
  status [<run-id>] [--workdir <dir>] [--config <file>] [--log-dir <dir>] [--json] [--events <n>]
                                                        show a run (read-only)
  metrics [<run-id>] [--workdir <dir>] [--config <file>] [--log-dir <dir>] [--json]
                                                        frame tree with tokens, tool calls and USD (read-only)
  resume [<run-id>] [--workdir <dir>] [--config <file>] [--log-dir <dir>] [--answer <text>]
                                                        resume an interrupted or escalated run
  answer <run-id> <text> [--workdir <dir>] [--config <file>] [--log-dir <dir>]
                                                        answer an escalated run and resume it
  watch [<run-id>] [--workdir <dir>] [--config <file>] [--log-dir <dir>]
                                                        follow a run: alerts, push, pop, judge; exits with the run's exit code
  inspect [<run>] [--runs <root>] [--workdir <dir>] [--config <file>] [--log-dir <dir>]
                                                        plain-text summary of a run: path, what came back, cost (read-only)
  serve --runs <root> [--port <n>]                      local inspector: JSON API, live stream, web view and MCP at /mcp (read-only)
  mcp --runs <root>                                     the inspector's MCP tools over stdio (read-only)

Exit codes: 0 done, 1 failed, 2 usage/config error, 3 escalated, 4 interrupted, 5 provider integrity error.
`;

export const EXIT = { done: 0, failed: 1, usage: 2, escalated: 3, interrupted: 4, integrity: 5 } as const;

/** Injection points: tests pass a provider, streams and a clock; the real entry passes none. */
export interface CliDeps {
  /** Used instead of creating the provider from the config (tests, `fake`). */
  provider?: AgentProvider;
  git?: Git;
  clock?: Clock;
  cwd?: string;
  /** The harness's own package directory; `run` refuses it as workdir. Default: derived from this module. */
  harnessDir?: string;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  retryDelayMs?: number;
  /** `watch` poll interval (default 1000 ms) and sleep (tests inject). */
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Install SIGINT/SIGTERM handlers while a run is active. Default true. */
  signals?: boolean;
}

class UsageError extends Error {}

interface Parsed {
  positionals: string[];
  flags: Map<string, string | true>;
}

const VALUE_FLAGS = new Set(['workdir', 'config', 'cap', 'frame-tier', 'answer', 'events', 'log-dir', 'goal-file', 'runs', 'port']);
const BOOL_FLAGS = new Set(['json']);
const COMMAND_FLAGS: Record<string, string[]> = {
  run: ['workdir', 'config', 'cap', 'frame-tier', 'log-dir', 'goal-file'],
  status: ['workdir', 'config', 'json', 'events', 'log-dir'],
  metrics: ['workdir', 'config', 'json', 'log-dir'],
  resume: ['workdir', 'config', 'answer', 'log-dir'],
  answer: ['workdir', 'config', 'log-dir'],
  watch: ['workdir', 'config', 'log-dir'],
  inspect: ['runs', 'workdir', 'config', 'log-dir'],
  serve: ['runs', 'port'],
  mcp: ['runs'],
};

export function parseArgs(command: string, argv: string[]): Parsed {
  const allowed = new Set(COMMAND_FLAGS[command] ?? []);
  const positionals: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) {
      positionals.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
    if (!allowed.has(name)) throw new UsageError(`unknown option --${name} for ${command}`);
    if (BOOL_FLAGS.has(name)) {
      flags.set(name, true);
    } else if (VALUE_FLAGS.has(name)) {
      const v = eq === -1 ? argv[++i] : a.slice(eq + 1);
      if (v === undefined) throw new UsageError(`option --${name} needs a value`);
      flags.set(name, v);
    }
  }
  return { positionals, flags };
}

const str = (p: Parsed, name: string): string | undefined => {
  const v = p.flags.get(name);
  return typeof v === 'string' ? v : undefined;
};

function intFlag(p: Parsed, name: string, min = 1): number | undefined {
  const v = str(p, name);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) throw new UsageError(`option --${name} needs ${min === 0 ? 'a non-negative' : 'a positive'} integer, got "${v}"`);
  return n;
}

/** One progress line per push, pop and delegate event (§11). */
export function progressLine(e: HarnessEvent): string | undefined {
  switch (e.type) {
    case 'push':
      return `${e.frame} push ${e.child}${e.task ? ` task=${e.task}` : ''}`;
    case 'pop':
      return `${e.frame} pop ${e.outcome} max=${fmt(Number(e.maxContextTokens ?? 0))}`;
    case 'delegate':
      return `${e.frame} delegate ${e.child} ${e.tier} ${e.outcome}`;
    case 'descent':
    case 'answer':
      return watchLine(e);
    case 'watchdog':
    case 'watchdog_stop':
      return watchLine(e);
    default:
      return undefined;
  }
}

function exitFor(rec: RunRecord): number {
  switch (rec.status) {
    case 'done':
      return EXIT.done;
    case 'failed':
      return EXIT.failed;
    case 'escalated':
      return EXIT.escalated;
    case 'interrupted':
      return EXIT.interrupted;
    default:
      return EXIT.failed;
  }
}

/** Runs the CLI; returns the exit code. */
export async function main(argv: string[], deps: CliDeps = {}): Promise<number> {
  const out = deps.stdout ?? ((t: string) => void process.stdout.write(t));
  const err = deps.stderr ?? ((t: string) => void process.stderr.write(t));
  const cwd = deps.cwd ?? process.cwd();
  const [command, ...rest] = argv;
  try {
    if (command === 'run') return await runCommand(rest, deps, out, err, cwd);
    if (command === 'status') return await statusCommand(rest, deps, out, cwd);
    if (command === 'metrics') return await metricsCommand(rest, deps, out, cwd);
    if (command === 'watch') return await watchCommand(rest, deps, out, cwd);
    if (command === 'inspect') return await inspectCommand(rest, deps, out, err, cwd);
    if (command === 'serve') return await serveCommand(rest, deps, out, err, cwd);
    if (command === 'mcp') return await mcpCommand(rest, cwd);
    if (command === 'resume') return await resumeCommand(rest, deps, out, err, cwd);
    if (command === 'answer') return await answerCommand(rest, deps, out, err, cwd);
    if (command === undefined || command === '--help' || command === '-h' || command === 'help') {
      out(USAGE);
      return command === undefined ? EXIT.usage : EXIT.done;
    }
    err(`unknown command "${command}"\n${USAGE}`);
    return EXIT.usage;
  } catch (e) {
    return reportError(e, err);
  }
}

function reportError(e: unknown, err: (t: string) => void): number {
  if (e instanceof UsageError) {
    err(`${e.message}\n${USAGE}`);
    return EXIT.usage;
  }
  if (e instanceof ProviderIntegrityError) {
    err(`${e.message}\n`);
    return EXIT.integrity;
  }
  if (e instanceof ConfigError || e instanceof NotAGitRepo || e instanceof RunLockHeld || e instanceof ProviderUnavailable) {
    err(`${e.message}\n`);
    return EXIT.usage;
  }
  err(`${(e as Error).stack ?? String(e)}\n`);
  return EXIT.failed;
}

function configFileOpt(p: Parsed): { configFile?: string } {
  const f = str(p, 'config');
  return f ? { configFile: f } : {};
}

/** `--log-dir` as a config flag, resolved against the CLI cwd. */
function logDirFlag(p: Parsed, cwd: string): { logDir?: string } {
  const v = str(p, 'log-dir');
  return v ? { logDir: resolve(cwd, v) } : {};
}

function configFor(p: Parsed, workdir: string, deps: CliDeps, cwd: string): HarnessConfig {
  const cap = intFlag(p, 'cap');
  const tier = str(p, 'frame-tier');
  if (tier !== undefined && tier !== 'small' && tier !== 'medium' && tier !== 'large') {
    throw new UsageError(`option --frame-tier must be small, medium or large, got "${tier}"`);
  }
  const flags: Record<string, unknown> = { ...logDirFlag(p, cwd) };
  if (cap !== undefined) flags.budget = { cap };
  if (tier !== undefined) flags.models = { frame: tier };
  if (deps.provider) flags.provider = deps.provider.id;
  const config = loadConfig({ workdir, ...configFileOpt(p), flags });
  if (!deps.provider && config.provider !== 'claude' && config.provider !== 'openai') {
    throw new ConfigError(
      `provider "${config.provider}" is not available on the command line; only "claude" and "openai" are`,
    );
  }
  return config;
}

/** Install SIGINT/SIGTERM handlers: the first interrupts the engine, the second exits. */
function withSignals<T>(deps: CliDeps, interrupt: () => Promise<void>, fn: () => Promise<T>): Promise<T> {
  if (deps.signals === false) return fn();
  let count = 0;
  const handler = () => {
    count += 1;
    if (count > 1) process.exit(EXIT.interrupted);
    interrupt().catch(() => undefined);
  };
  process.on('SIGINT', handler);
  process.on('SIGTERM', handler);
  return fn().finally(() => {
    process.off('SIGINT', handler);
    process.off('SIGTERM', handler);
  });
}

async function finish(rec: RunRecord, runDir: string, out: (t: string) => void): Promise<number> {
  out(formatStatus(await buildStatus(runDir)));
  if (rec.status === 'escalated') {
    const status = await buildStatus(runDir, { events: 0 });
    const id = status.openEscalation?.id;
    if (id) {
      out(`escalation: ${join(runDir, 'escalations', `${id}.md`)}\n`);
      out(`answer with: anthill-harness resume ${rec.id} --answer "<text>"\n`);
      out(`or: anthill-harness answer ${rec.id} "<text>"\n`);
    }
  }
  return exitFor(rec);
}

function progressSink(out: (t: string) => void, runDirOf: () => string | undefined) {
  return (e: HarnessEvent) => {
    if (e.type === 'run_start') {
      const dir = runDirOf();
      out(`run ${dir ? basename(dir) : ''}\nrun directory ${dir ?? ''}\n`);
      return;
    }
    const line = progressLine(e);
    if (line) out(line + '\n');
  };
}

function sameDir(a: string, b: string): boolean {
  const real = (x: string): string => {
    try {
      return realpathSync(x);
    } catch {
      return resolve(x);
    }
  };
  const ra = real(a);
  const rb = real(b);
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

async function runCommand(
  argv: string[],
  deps: CliDeps,
  out: (t: string) => void,
  _err: (t: string) => void,
  cwd: string,
): Promise<number> {
  const p = parseArgs('run', argv);
  const goalFile = str(p, 'goal-file');
  if (goalFile !== undefined && p.positionals.length > 0) {
    throw new UsageError('run takes a goal argument or --goal-file, not both');
  }
  if (goalFile === undefined && p.positionals.length !== 1) {
    throw new UsageError('run needs exactly one argument: a goal text or a plan file (or --goal-file <file>)');
  }
  const workdir = resolve(cwd, str(p, 'workdir') ?? '.');
  const ownDir = deps.harnessDir ?? resolve(dirname(fileURLToPath(import.meta.url)), '..');
  if (sameDir(workdir, ownDir)) {
    throw new UsageError(
      `refusing to run in the harness's own directory ${ownDir}; pass --workdir <repo> to name the repository to work on`,
    );
  }
  let goalText: string | undefined;
  if (goalFile !== undefined) {
    const path = resolve(cwd, goalFile);
    try {
      goalText = readFileSync(path, 'utf8');
    } catch {
      throw new UsageError(`--goal-file ${path} cannot be read`);
    }
  }
  const arg = p.positionals[0] ?? '';
  const config = configFor(p, workdir, deps, cwd);
  const isFile = goalText === undefined && existsSync(resolve(cwd, arg)) && statSync(resolve(cwd, arg)).isFile();
  let runDirOf: () => string | undefined = () => undefined;
  const harness = await buildHarness(config, {
    workdir,
    ...(deps.provider ? { provider: deps.provider } : {}),
    ...(deps.git ? { git: deps.git } : {}),
    ...(deps.clock ? { clock: deps.clock } : {}),
    ...(deps.retryDelayMs !== undefined ? { retryDelayMs: deps.retryDelayMs } : {}),
    onEvent: (e) => sink(e),
  });
  runDirOf = () => harness.engine.runDir;
  const sink = progressSink(out, runDirOf);
  try {
    const rec = await withSignals(deps, () => harness.engine.interrupt(), () =>
      harness.engine.start(
        goalText !== undefined
          ? { kind: 'text', source: goalText }
          : isFile
            ? { kind: 'file', source: resolve(cwd, arg) }
            : { kind: 'text', source: arg },
      ),
    );
    return await finish(rec, harness.engine.runDir!, out);
  } finally {
    await harness.close();
  }
}

async function statusCommand(argv: string[], _deps: CliDeps, out: (t: string) => void, cwd: string): Promise<number> {
  const p = parseArgs('status', argv);
  if (p.positionals.length > 1) throw new UsageError('status takes at most one run id');
  const workdir = resolve(cwd, str(p, 'workdir') ?? '.');
  const runsDir = runsDirFor(loadConfig({ workdir, ...configFileOpt(p), flags: logDirFlag(p, cwd) }), workdir);
  const runDir = await pickRunDir(runsDir, p.positionals[0]);
  const events = intFlag(p, 'events');
  const report = await buildStatus(runDir, events !== undefined ? { events } : {});
  out(p.flags.has('json') ? JSON.stringify(report, null, 2) + '\n' : formatStatus(report));
  return EXIT.done;
}

/** The runs root of the inspector commands: `--runs`, else the run directory of the config (like `status`). */
function inspectRoot(p: Parsed, cwd: string): string {
  const runs = str(p, 'runs');
  if (runs) return resolve(cwd, runs);
  const workdir = resolve(cwd, str(p, 'workdir') ?? '.');
  return runsDirFor(loadConfig({ workdir, ...configFileOpt(p), flags: logDirFlag(p, cwd) }), workdir);
}

async function inspectCommand(argv: string[], deps: CliDeps, out: (t: string) => void, err: (t: string) => void, cwd: string): Promise<number> {
  const p = parseArgs('inspect', argv);
  if (p.positionals.length > 1) throw new UsageError('inspect takes at most one run');
  const { createInspector } = await import('./core/inspect/queries.ts');
  const { InspectError } = await import('./core/inspect/types.ts');
  const ins = createInspector({ root: inspectRoot(p, cwd), allowPath: true, ...(deps.clock ? { clock: deps.clock } : {}) });
  try {
    out(await ins.runSummaryText(p.positionals[0]));
    return EXIT.done;
  } catch (e) {
    if (e instanceof InspectError) {
      err(`${e.message}\n`);
      return EXIT.usage;
    }
    throw e;
  }
}

async function serveCommand(argv: string[], deps: CliDeps, out: (t: string) => void, err: (t: string) => void, cwd: string): Promise<number> {
  const p = parseArgs('serve', argv);
  const runs = str(p, 'runs');
  if (!runs) throw new UsageError('serve needs --runs <root>');
  if (p.positionals.length > 0) throw new UsageError('serve takes no arguments');
  const port = intFlag(p, 'port', 0) ?? 4711;
  const root = resolve(cwd, runs);
  const { createInspector } = await import('./core/inspect/queries.ts');
  const { startServer } = await import('./core/inspect/server.ts');
  let srv;
  try {
    srv = await startServer({ inspector: createInspector({ root, ...(deps.clock ? { clock: deps.clock } : {}) }), port });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      err(`port ${port} is in use; pick another with --port\n`);
      return EXIT.usage;
    }
    throw e;
  }
  out(`inspector ${srv.url}  runs ${root}\n`);
  await new Promise<void>((done) => {
    const stop = () => done();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
  await srv.close();
  return EXIT.done;
}

async function mcpCommand(argv: string[], cwd: string): Promise<number> {
  const p = parseArgs('mcp', argv);
  const runs = str(p, 'runs');
  if (!runs) throw new UsageError('mcp needs --runs <root>');
  const { createInspector } = await import('./core/inspect/queries.ts');
  const { serveStdio } = await import('./core/inspect/mcp.ts');
  await serveStdio(createInspector({ root: resolve(cwd, runs) }));
  return EXIT.done;
}

async function watchCommand(argv: string[], deps: CliDeps, out: (t: string) => void, cwd: string): Promise<number> {
  const p = parseArgs('watch', argv);
  if (p.positionals.length > 1) throw new UsageError('watch takes at most one run id');
  const workdir = resolve(cwd, str(p, 'workdir') ?? '.');
  const runsDir = runsDirFor(loadConfig({ workdir, ...configFileOpt(p), flags: logDirFlag(p, cwd) }), workdir);
  const runDir = await pickRunDir(runsDir, p.positionals[0]);
  const rec = await createRunStore(runDir, systemClock).load();
  out(`watch ${rec.id} ${runDir}\n`);
  const res = await followRun(runDir, {
    out: (l) => out(l + '\n'),
    ...(deps.pollMs !== undefined ? { pollMs: deps.pollMs } : {}),
    ...(deps.sleep ? { sleep: deps.sleep } : {}),
  });
  return res.ended === 'process_gone' ? EXIT.interrupted : exitFor({ status: res.status } as RunRecord);
}

async function metricsCommand(argv: string[], _deps: CliDeps, out: (t: string) => void, cwd: string): Promise<number> {
  const p = parseArgs('metrics', argv);
  if (p.positionals.length > 1) throw new UsageError('metrics takes at most one run id');
  const workdir = resolve(cwd, str(p, 'workdir') ?? '.');
  const runsDir = runsDirFor(loadConfig({ workdir, ...configFileOpt(p), flags: logDirFlag(p, cwd) }), workdir);
  const runDir = await pickRunDir(runsDir, p.positionals[0]);
  const report = await buildMetrics(runDir);
  out(p.flags.has('json') ? JSON.stringify(report, null, 2) + '\n' : formatMetrics(report));
  return EXIT.done;
}

async function pickRunDir(runsDir: string, id: string | undefined): Promise<string> {
  if (id) {
    const dir = join(runsDir, id);
    if (!existsSync(join(dir, 'run.json'))) throw new UsageError(`unknown run "${id}" in ${runsDir}`);
    return dir;
  }
  const latest = await latestRunDir(runsDir);
  if (!latest) throw new UsageError(`no runs in ${runsDir}`);
  return latest;
}

async function resumeCommand(
  argv: string[],
  deps: CliDeps,
  out: (t: string) => void,
  _err: (t: string) => void,
  cwd: string,
): Promise<number> {
  const p = parseArgs('resume', argv);
  if (p.positionals.length > 1) throw new UsageError('resume takes at most one run id');
  return resumeRun(p, p.positionals[0], str(p, 'answer'), false, deps, out, cwd);
}

async function answerCommand(
  argv: string[],
  deps: CliDeps,
  out: (t: string) => void,
  _err: (t: string) => void,
  cwd: string,
): Promise<number> {
  const p = parseArgs('answer', argv);
  if (p.positionals.length !== 2) throw new UsageError('answer needs a run id and the answer text');
  return resumeRun(p, p.positionals[0], p.positionals[1], true, deps, out, cwd);
}

/** The path `resume` and `answer` share; `answerOnly` refuses a run that is not escalated. */
async function resumeRun(
  p: Parsed,
  runId: string | undefined,
  answer: string | undefined,
  answerOnly: boolean,
  deps: CliDeps,
  out: (t: string) => void,
  cwd: string,
): Promise<number> {
  const searchDir = resolve(cwd, str(p, 'workdir') ?? '.');
  const runsDir = runsDirFor(
    loadConfig({ workdir: searchDir, ...configFileOpt(p), flags: logDirFlag(p, cwd) }),
    searchDir,
  );
  const runDir = await pickRunDir(runsDir, runId);
  const record = await createRunStore(runDir, deps.clock ?? systemClock).load();
  // the snapshot is the config of the run; parse again so a corrupt snapshot is a config error
  let config = withDefaults(record.config);
  if (!deps.provider && config.provider !== 'claude' && config.provider !== 'openai') {
    throw new ConfigError(
      `provider "${config.provider}" is not available on the command line; only "claude" and "openai" are`,
    );
  }
  if (answerOnly && record.status !== 'escalated') {
    throw new UsageError(`run ${record.id} is ${record.status}; answer needs an escalated run (use resume)`);
  }
  await (deps.git ?? createGit(record.workdir)).assertRepo();
  if (record.status === 'done' || record.status === 'failed') {
    throw new UsageError(`run ${record.id} is ${record.status}; nothing to resume`);
  }
  if (record.status === 'escalated' && answer === undefined) {
    throw new UsageError(`run ${record.id} is escalated; resume needs --answer <text>`);
  }
  // a --config file's watchdog section replaces the snapshot's, so a raised budget takes effect
  const configFile = str(p, 'config');
  const newWatchdog = configFile !== undefined ? readWatchdogSection(configFile) : undefined;
  if (newWatchdog) config = { ...config, watchdog: newWatchdog };
  if (config.watchdog.hardStop && config.watchdog.budgetUsd !== null) {
    const spend = (await buildMetrics(runDir)).total.usd;
    if (spend >= config.watchdog.budgetUsd) {
      throw new UsageError(
        `run ${record.id} has spent $${spend.toFixed(2)} against the $${config.watchdog.budgetUsd.toFixed(2)} budget (watchdog.hardStop); raise watchdog.budgetUsd to resume`,
      );
    }
  }
  if (newWatchdog) {
    const clock = deps.clock ?? systemClock;
    await createRunStore(runDir, clock).update({ config });
    await createEventLog(runDir, clock).append({
      type: 'config_change',
      section: 'watchdog',
      from: { budgetUsd: record.config.watchdog?.budgetUsd ?? null },
      to: { budgetUsd: newWatchdog.budgetUsd },
    });
  }
  let runDirOf: () => string | undefined = () => runDir;
  const sink = progressSink(out, () => runDirOf());
  const harness = await buildHarness(config, {
    workdir: record.workdir,
    runDir,
    runsDir,
    ...(deps.provider ? { provider: deps.provider } : {}),
    ...(deps.git ? { git: deps.git } : {}),
    ...(deps.clock ? { clock: deps.clock } : {}),
    ...(deps.retryDelayMs !== undefined ? { retryDelayMs: deps.retryDelayMs } : {}),
    onEvent: (e) => {
      if (e.type !== 'run_start') sink(e);
    },
  });
  runDirOf = () => harness.engine.runDir;
  out(`run ${record.id}\nrun directory ${runDir}\n`);
  try {
    const rec = await withSignals(deps, () => harness.engine.interrupt(), () =>
      harness.engine.resume(answer !== undefined ? { answer } : {}),
    );
    return await finish(rec, runDir, out);
  } finally {
    await harness.close();
  }
}

function isEntryPoint(): boolean {
  const argv1 = process.argv[1];
  if (argv1 === undefined) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(argv1)).href;
  } catch {
    return false;
  }
}
const isEntry = isEntryPoint();
if (isEntry) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      process.stderr.write(`${(e as Error).stack ?? String(e)}\n`);
      process.exit(EXIT.failed);
    },
  );
}

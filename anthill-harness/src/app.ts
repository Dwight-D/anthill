import { execFile } from 'node:child_process';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runsDirFor, type HarnessConfig } from './config.ts';
import type { Clock } from './core/clock.ts';
import { buildMetrics, summaryLine } from './core/engine/metrics.ts';
import { renderReport } from './core/engine/status.ts';
import { createStackEngine, type StackEngine } from './core/engine/stack-engine.ts';
import type { Git } from './core/git.ts';
import type { AgentProvider } from './core/provider.ts';
import type { HarnessEvent } from './core/store/event-log.ts';
import { createFreshRunner } from './core/tools/fresh-runner.ts';
import type { ClaudeProvider } from './providers/claude/claude-provider.ts';
import { createProvider } from './providers/index.ts';

/** The harness source's git commit (HEAD), or null when it is not a checkout. */
function harnessCommit(): Promise<string | null> {
  const cwd = dirname(fileURLToPath(import.meta.url));
  return new Promise((resolve) => {
    execFile('git', ['rev-parse', 'HEAD'], { cwd }, (err, stdout) => resolve(err ? null : stdout.trim() || null));
  });
}

export interface HarnessOptions {
  /** The directory the agents work in (a git repository). */
  workdir: string;
  /** Use this provider instead of creating one from `config.provider` (tests, `fake`). */
  provider?: AgentProvider;
  clock?: Clock;
  git?: Git;
  runsDir?: string;
  /** The run directory `resume` continues. */
  runDir?: string;
  retryDelayMs?: number;
  /** Called for every event appended to the log (progress output). */
  onEvent?: (e: HarnessEvent) => void;
}

export interface Harness {
  engine: StackEngine;
  provider: AgentProvider;
  /** Releases the provider. */
  close(): Promise<void>;
}

/** Composition root: provider, fresh runner, report renderer and stack engine. */
export async function buildHarness(config: HarnessConfig, opts: HarnessOptions): Promise<Harness> {
  const provider = opts.provider ?? (await createProvider(config));
  const engine = createStackEngine({
    config,
    workdir: opts.workdir,
    provider,
    ...(opts.clock ? { clock: opts.clock } : {}),
    ...(opts.git ? { git: opts.git } : {}),
    ...(opts.runsDir ? { runsDir: opts.runsDir } : {}),
    ...(opts.runDir ? { runDir: opts.runDir } : {}),
    ...(opts.retryDelayMs !== undefined ? { retryDelayMs: opts.retryDelayMs } : {}),
    ...(opts.onEvent ? { onEvent: opts.onEvent } : {}),
    freshRunner: (deps) =>
      createFreshRunner(deps, { provider, workdir: opts.workdir, ...(opts.clock ? { clock: opts.clock } : {}) }),
    renderReport,
    recordMetrics: async (runDir) => {
      const report = await buildMetrics(runDir);
      await writeFile(join(runDir, 'metrics.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
      const dir = opts.runsDir ?? runsDirFor(config, opts.workdir);
      await mkdir(dir, { recursive: true });
      await appendFile(join(dir, 'runs.jsonl'), JSON.stringify(summaryLine(report, { commit: await harnessCommit() })) + '\n', 'utf8');
    },
  });
  if (provider.id === 'claude') (provider as ClaudeProvider).bindRunDir(() => engine.runDir);
  return { engine, provider, close: () => provider.close() };
}

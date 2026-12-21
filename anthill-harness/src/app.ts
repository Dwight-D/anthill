import type { HarnessConfig } from './config.ts';
import type { Clock } from './core/clock.ts';
import { renderReport } from './core/engine/status.ts';
import { createStackEngine, type StackEngine } from './core/engine/stack-engine.ts';
import type { Git } from './core/git.ts';
import type { AgentProvider } from './core/provider.ts';
import type { HarnessEvent } from './core/store/event-log.ts';
import { delegateTool } from './core/tools/delegate-tool.ts';
import type { ClaudeProvider } from './providers/claude/claude-provider.ts';
import { createProvider } from './providers/index.ts';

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

/** Composition root: provider, delegate tool, report renderer and stack engine. */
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
    delegateTool: (deps) =>
      delegateTool(deps, { provider, workdir: opts.workdir, ...(opts.clock ? { clock: opts.clock } : {}) }),
    renderReport,
  });
  if (provider.id === 'claude') (provider as ClaudeProvider).bindRunDir(() => engine.runDir);
  return { engine, provider, close: () => provider.close() };
}

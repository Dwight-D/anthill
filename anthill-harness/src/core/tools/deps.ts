import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import type { z } from 'zod';
import type { HarnessConfig } from '../../config.ts';
import { isoSeconds, systemClock } from '../clock.ts';
import { budgetLimits, type BudgetLimits } from '../engine/budget.ts';
import { outputGuard, type OutputGuard } from '../engine/spill.ts';
import type { ToolContext, ToolDef, ToolResult } from '../provider.ts';
import type { EscalationStore } from '../store/escalation-store.ts';
import type { EventLog } from '../store/event-log.ts';
import type { FrameRecord, FrameStore, Outcome } from '../store/frame-store.ts';
import type { NoteStore } from '../store/note-store.ts';
import type { RunStore } from '../store/run-store.ts';
import type { TaskStore } from '../store/task-store.ts';

/** What a fresh child's provider loop resolved to. */
export interface FreshOutcome {
  outcome: Outcome;
  summary: string;
  files: string[];
  requests: number;
  maxContextTokens: number;
}

/** Runs a fresh child's provider loop (the child frame exists; `head` is its head text). */
export type FreshRunner = (
  child: FrameRecord,
  head: string,
  ctx: ToolContext,
  /** `inquiry`: a read-only worker (read, glob, grep, shell) with the inquiry `report` tool (LEAD_SPEC §4). */
  mode?: 'delegate' | 'inquiry',
) => Promise<FreshOutcome>;

/** Stores and settings every harness tool handler works against. */
export interface ToolDeps {
  config: HarnessConfig;
  run: RunStore;
  frames: FrameStore;
  tasks: TaskStore;
  notes: NoteStore;
  escalations: EscalationStore;
  events: EventLog;
  /** Called after a non-step frame sets a task done: the harness commits it at once (D2, §5.9). */
  onTaskDone?: () => Promise<void>;
  /** The run directory; tools prefer it over `ToolContext.runDir`, which a provider may leave empty. */
  runDir?: string;
  /** ISO timestamp for records the tools write (the engine's clock). Default: system time. */
  stamp?: () => string;
  /** Runs a fresh child's provider loop; injected via StackEngineDeps.freshRunner. */
  runFresh?: FreshRunner;
  /** Engine services for tasked children (§5.10). */
  steps?: {
    /** undefined: no snapshot or it failed (error event logged). */
    baseline(): Promise<{ tree: string; at: string } | undefined>;
    /** Paths the work tree changed since the frame opened (its baseline); [] when git or the baseline is unavailable. Never throws. */
    changedSince?(frame: FrameRecord): Promise<string[]>;
    /** Gathers evidence for a returned child; may auto-accept and commit; never throws. */
    evidence(child: FrameRecord, caller: string): Promise<FrameRecord>;
  };
}

/** Typed definition helper: keeps handler arguments inferred from the schema. */
export function defineTool<S extends z.ZodRawShape>(def: ToolDef<S>): ToolDef {
  return def as unknown as ToolDef;
}

export const ok = (content: string, extra?: Partial<ToolResult>): ToolResult => ({ content, ...extra });
export const fail = (content: string): ToolResult => ({ content, isError: true });

export function limitsOf(deps: ToolDeps): BudgetLimits {
  return budgetLimits(deps.config.budget);
}

/** The guard applied to harness-tool results that may be large (task_show). */
export function guardFor(deps: ToolDeps, ctx: ToolContext): OutputGuard {
  return outputGuard({
    runDir: ctx.runDir,
    frameId: ctx.frameId,
    maxToolResultTokens: deps.config.budget.maxToolResultTokens,
    spillPreviewTokens: deps.config.budget.spillPreviewTokens,
    onSpill: (s) => {
      deps.events
        .append({ type: 'spill', frame: ctx.frameId, tool: s.tool, chars: s.chars, path: s.path })
        .catch(() => undefined);
    },
  });
}

/** Record `{frame, tool, ok}` for one handler call and return the result unchanged. */
export async function recorded(deps: ToolDeps, ctx: ToolContext, tool: string, r: ToolResult): Promise<ToolResult> {
  await deps.events.append({ type: 'harness_tool', frame: ctx.frameId, tool, ok: !r.isError });
  return r;
}

/** Wrap a handler: store errors become `isError` results, and every call is recorded. */
export function wrap<A>(
  deps: ToolDeps,
  tool: string,
  fn: (args: A, ctx: ToolContext) => Promise<ToolResult>,
): (args: A, ctx: ToolContext) => Promise<ToolResult> {
  return async (args, ctx) => {
    let r: ToolResult;
    try {
      r = await fn(args, ctx);
    } catch (e) {
      r = fail(`${tool}: ${(e as Error).message}`);
    }
    return recorded(deps, ctx, tool, r);
  };
}

/**
 * Resolve a reference path to an absolute path: absolute paths as given, else relative to the run
 * directory, else relative to the workdir. Returns undefined when none exists.
 */
export function resolveRef(runDir: string, workdir: string, ref: string): string | undefined {
  if (isAbsolute(ref)) return existsSync(ref) ? ref : undefined;
  for (const base of [runDir, workdir]) {
    const p = resolve(base, ref);
    if (existsSync(p)) return p;
  }
  return undefined;
}

/** ISO timestamp from the tool dependencies' clock (the engine's), else system time. */
export const isoStamp = (deps: ToolDeps): string => (deps.stamp ?? (() => isoSeconds(systemClock.now())))();

export const firstLine = (s: string): string => s.split('\n', 1)[0] ?? '';

import { resolve } from 'node:path';
import type { HarnessConfig } from '../../config.ts';
import {
  ContinuationRejected,
  ProviderIntegrityError,
  type AgentEvent,
  type AgentProvider,
  type Continuation,
  type DoneReason,
  type FrameRequest,
  type FrameRun,
  type ToolDef,
} from '../provider.ts';
import type { EventLog } from '../store/event-log.ts';
import type { FrameRecord } from '../store/frame-store.ts';
import { BudgetGuard, type BudgetLimits } from './budget.ts';
import { delegationSteer, pushSteer, wrapUp, wrapUpQuestions } from './prompts.ts';
import { outputGuard } from './spill.ts';
import { cut, toolSummary } from './tool-summary.ts';

export interface RunResult {
  reason: DoneReason;
  continuation?: Continuation;
  error?: string;
  /** Highest threshold reached in this run. */
  budget: 'none' | 'soft' | 'hard';
  maxContextTokens: number;
  requests: number;
  /** Last assistant text block (for the auto-summary). */
  lastText: string;
  /** First assistant text block of the run (the approach of a frame without a head turn). */
  firstText?: string;
  /** Context tokens of the request that produced the first assistant text. */
  firstTextContextTokens?: number;
  /** Paths from write/edit built-in calls. */
  filesTouched: string[];
}

export interface FrameRunner {
  /**
   * Run one provider call for `frame`: events go to the log and the budget guard; soft steers or
   * appends the wrap-up footer to harness-tool results; hard interrupts the run.
   * Throws ContinuationRejected and ProviderIntegrityError from the provider unchanged.
   */
  /** `opts.questions`: a frame on a line of questions: no push or delegation steer, its own wrap-up text. */
  run(frame: FrameRecord, req: Omit<FrameRequest, 'outputGuard'>, limits: BudgetLimits, opts?: { questions?: boolean }): Promise<RunResult>;
  /** Interrupt the run in progress (no-op when idle). */
  interrupt(): Promise<void>;
}

export interface FrameRunnerDeps {
  provider: AgentProvider;
  events: EventLog;
  runDir: string;
  budget: HarnessConfig['budget'];
  descent: HarnessConfig['descent'];
  /** Delegation steer thresholds (D11); absent turns the steer off. */
  delegation?: HarnessConfig['delegation'];
}

const WRITE_BUILTINS = new Set(['write', 'edit']);
/** Shell calls with an input longer than this count as produced code (scripts, heredocs). */
const SHELL_CODE_MIN_CHARS = 300;
const READ_BUILTINS = new Set(['read', 'grep', 'glob']);

function touchedPath(input: unknown): string | undefined {
  if (typeof input !== 'object' || input === null) return undefined;
  const o = input as Record<string, unknown>;
  for (const k of ['file_path', 'path', 'filePath']) {
    if (typeof o[k] === 'string') return o[k] as string;
  }
  return undefined;
}

export function createFrameRunner(deps: FrameRunnerDeps): FrameRunner {
  let active: FrameRun | undefined;

  return {
    async interrupt() {
      await active?.interrupt();
    },

    async run(frame, req, limits, opts) {
      const questions = opts?.questions === true;
      const wrapText = (ctxTokens: number, cap: number) => (questions ? wrapUpQuestions(ctxTokens, cap) : wrapUp(ctxTokens, cap));
      const guard = new BudgetGuard(limits);
      const log = (e: Parameters<EventLog['append']>[0]) => deps.events.append({ frame: frame.id, ...e });
      let footer = false; // soft threshold without steer: harness-tool results end with the wrap-up text
      let pushFooter = false; // push threshold without steer: harness-tool results end with the push text
      let pushSeen = false; // the push threshold fires once per run (one cycle)
      const pushAt = Math.floor(limits.cap * deps.descent.pushAtFraction);
      const pushEligible = !questions && deps.descent.mode === 'lazy' && deps.descent.steer && pushAt < limits.soft;
      const deleg = deps.delegation;
      const delegEligible = !questions && !!deleg && deleg.steer && frame.tier === 'large';
      const dKinds = ['implement', 'ingest'] as const;
      type DKind = (typeof dKinds)[number];
      const dThreshold: Record<DKind, number | null> = {
        implement: delegEligible ? deleg.implementChars : null,
        ingest: delegEligible ? deleg.ingestChars : null,
      };
      const dChars: Record<DKind, number> = { implement: 0, ingest: 0 };
      const dSeen: Record<DKind, boolean> = { implement: false, ingest: false }; // each kind fires once per cycle
      const dFooter: Record<DKind, string | undefined> = { implement: undefined, ingest: undefined };
      const delegationCheck = async (kind: DKind, add: number) => {
        dChars[kind] += add;
        const threshold = dThreshold[kind];
        if (threshold === null || dSeen[kind] || dChars[kind] <= threshold) return;
        dSeen[kind] = true;
        const chars = dChars[kind];
        await log({ type: 'delegation_steer', kind, chars, threshold });
        const text = delegationSteer(kind, chars, threshold);
        if (deps.provider.capabilities.steer && active?.steer) active.steer(text);
        else dFooter[kind] = text;
      };
      let lastContext = 0;
      let hardSeen = false; // once hard has fired, a later soft is ignored
      let awaitFirstUsage = false; // the next usage event belongs to the request that wrote the first text

      const wrapTool = (t: ToolDef): ToolDef => ({
        ...t,
        handler: async (args, ctx) => {
          const r = await t.handler(args, ctx);
          if (footer) return { ...r, content: `${r.content}\n\n${wrapText(lastContext, limits.cap)}` };
          const parts: string[] = [];
          if (pushFooter) parts.push(pushSteer(lastContext, limits.cap, pushAt));
          for (const k of dKinds) if (dFooter[k]) parts.push(dFooter[k]);
          return parts.length ? { ...r, content: `${r.content}\n\n${parts.join('\n\n')}` } : r;
        },
      });

      const full: FrameRequest = {
        ...req,
        tools: req.tools.map(wrapTool),
        outputGuard: outputGuard({
          runDir: deps.runDir,
          frameId: frame.id,
          maxToolResultTokens: deps.budget.maxToolResultTokens,
          spillPreviewTokens: deps.budget.spillPreviewTokens,
          onSpill: (s) => {
            log({ type: 'spill', tool: s.tool, chars: s.chars, path: s.path }).catch(() => undefined);
          },
        }),
      };

      const result: RunResult = {
        reason: 'error',
        budget: 'none',
        maxContextTokens: 0,
        requests: 0,
        lastText: '',
        filesTouched: [],
      };
      let sawDone = false;
      const run = deps.provider.runFrame(full);
      active = run;
      try {
        for await (const ev of run as AsyncIterable<AgentEvent>) {
          switch (ev.type) {
            case 'text':
              result.lastText = ev.text;
              await log({ type: 'assistant_text', text: cut(ev.text, 300), chars: ev.text.length });
              if (result.firstText === undefined) {
                result.firstText = ev.text;
                awaitFirstUsage = true;
              }
              break;
            case 'tool_call': {
              const inputChars = JSON.stringify(ev.input ?? {}).length;
              if (ev.builtin && WRITE_BUILTINS.has(ev.builtin)) {
                const p = touchedPath(ev.input);
                if (p && !result.filesTouched.includes(p)) result.filesTouched.push(p);
              }
              const summary = toolSummary(ev.builtin, ev.name, ev.input);
              await log({
                type: 'tool_call',
                ...(ev.id ? { id: ev.id } : {}),
                name: ev.name,
                ...(ev.builtin ? { builtin: ev.builtin } : {}),
                // absolute target; a search without a path covers the working directory
                ...(ev.builtin && READ_BUILTINS.has(ev.builtin)
                  ? { path: resolve(req.cwd, touchedPath(ev.input) ?? '').replaceAll('\\', '/') }
                  : {}),
                inputChars,
                ...(summary ? { summary } : {}),
              });
              if (ev.builtin === 'write' || ev.builtin === 'edit' || (ev.builtin === 'shell' && inputChars > SHELL_CODE_MIN_CHARS)) {
                await delegationCheck('implement', inputChars);
              }
              break;
            }
            case 'tool_result':
              await log({ type: 'tool_result', ...(ev.id ? { id: ev.id } : {}), name: ev.name, chars: ev.chars, isError: ev.isError });
              await delegationCheck('ingest', ev.chars);
              break;
            case 'usage': {
              result.requests += 1;
              lastContext = ev.contextTokens;
              if (awaitFirstUsage) {
                awaitFirstUsage = false;
                result.firstTextContextTokens = ev.contextTokens;
              }
              const overBefore = guard.overCap;
              const action = guard.observe(ev);
              await log({
                type: 'usage',
                requestId: ev.requestId,
                input: ev.inputTokens,
                cacheRead: ev.cacheReadTokens,
                cacheWrite: ev.cacheWriteTokens,
                output: ev.outputTokens,
                contextTokens: ev.contextTokens,
              });
              if (guard.overCap > overBefore) {
                await log({ type: 'cap_exceeded', contextTokens: ev.contextTokens, cap: limits.cap });
              }
              if (pushEligible && !pushSeen && !hardSeen && action === 'none' && ev.contextTokens >= pushAt) {
                pushSeen = true;
                await log({ type: 'push_threshold', contextTokens: ev.contextTokens, threshold: pushAt });
                if (deps.provider.capabilities.steer && run.steer) run.steer(pushSteer(ev.contextTokens, limits.cap, pushAt));
                else pushFooter = true;
              }
              if (action === 'soft' && !hardSeen) {
                await log({ type: 'budget_soft', contextTokens: ev.contextTokens, threshold: limits.soft });
                if (deps.provider.capabilities.steer && run.steer) run.steer(wrapText(ev.contextTokens, limits.cap));
                else footer = true;
              } else if (action === 'hard') {
                hardSeen = true;
                await log({ type: 'budget_hard', contextTokens: ev.contextTokens, threshold: limits.hard });
                await run.interrupt();
              }
              break;
            }
            case 'done':
              sawDone = true;
              result.reason = ev.reason;
              if (ev.continuation) result.continuation = ev.continuation;
              if (ev.error !== undefined) result.error = ev.error;
              if (ev.report) {
                const t = ev.report.totals;
                await log({
                  type: 'provider_report',
                  resumed: req.continuation !== undefined,
                  ...(t ? { input: t.input, cacheRead: t.cacheRead, cacheWrite: t.cacheWrite, output: t.output } : {}),
                  ...(ev.report.costUsd !== undefined ? { costUsd: ev.report.costUsd } : {}),
                  ...(ev.report.models ? { models: ev.report.models } : {}),
                });
              }
              break;
          }
        }
      } catch (e) {
        if (e instanceof ContinuationRejected || e instanceof ProviderIntegrityError) throw e;
        result.reason = 'error';
        result.error = (e as Error).message;
        await log({ type: 'error', message: result.error, where: 'frame_runner' });
        sawDone = true;
      } finally {
        active = undefined;
      }
      if (!sawDone) {
        result.reason = 'error';
        result.error = 'provider stream ended without a done event';
      }
      result.budget = guard.reached;
      result.maxContextTokens = guard.max;
      return result;
    },
  };
}

import type { Clock } from '../clock.ts';
import { delegateLimits } from '../engine/budget.ts';
import { createFrameRunner, type RunResult } from '../engine/frame-runner.ts';
import { DELEGATE_NUDGE, DELEGATE_SYSTEM, INQUIRY_SYSTEM, LOOK_NUDGE, LOOK_SYSTEM } from '../engine/prompts.ts';
import { renderAnswer, renderAutoSummary } from '../engine/render.ts';
import { ALL_BUILTINS, type AgentProvider, type Builtin, type Msg } from '../provider.ts';
import type { Outcome } from '../store/frame-store.ts';
import type { FreshOutcome, FreshRunner, ToolDeps } from './deps.ts';
import { delegateToolset, inquiryToolset, lookToolset } from './toolsets.ts';

/** Built-ins of an inquiry child (LEAD_SPEC §4): it reads, it does not change anything. */
export const INQUIRY_BUILTINS: readonly Builtin[] = ['read', 'glob', 'grep', 'shell'];

export interface FreshRunnerOptions {
  provider: AgentProvider;
  /** The directory the fresh child's built-ins work in. */
  workdir: string;
  clock?: Clock;
}

interface Resolved {
  outcome: Outcome;
  summary: string;
  files: string[];
}

/**
 * The fresh child's provider loop (§5.7): runs one child frame synchronously and returns what it
 * resolved to. Creates no frame and appends no frame_start/delegate event (the handoff tool does).
 */
export function createFreshRunner(deps: ToolDeps, opts: FreshRunnerOptions): FreshRunner {
  return async (created, head, ctx, mode = 'delegate'): Promise<FreshOutcome> => {
    const { config } = deps;
    const limits = delegateLimits(config.budget);
    const runner = createFrameRunner({
      provider: opts.provider,
      events: deps.events,
      runDir: ctx.runDir,
      budget: config.budget,
      descent: { ...config.descent, steer: false }, // a fresh subagent reports; it has no handoff to steer toward
    });
    const onAbort = () => {
      runner.interrupt().catch(() => undefined);
    };
    ctx.signal.addEventListener('abort', onAbort, { once: true });
    const look = mode === 'look';
    const inquiry = mode === 'inquiry' || look;
    const tools = look ? lookToolset(deps) : inquiry ? inquiryToolset(deps) : delegateToolset(deps);
    const request = (append: string, prefix: Msg[], continuation?: RunResult['continuation']) => ({
      frameId: created.id,
      system: look ? LOOK_SYSTEM : inquiry ? INQUIRY_SYSTEM : DELEGATE_SYSTEM,
      model: created.tier,
      cwd: opts.workdir,
      tools,
      builtins: [...(inquiry ? INQUIRY_BUILTINS : ALL_BUILTINS)],
      ...(continuation ? { continuation } : {}),
      prefix,
      append,
      maxTurns: config.limits.maxTurnsPerDelegate,
    });

    let requests = 0;
    let maxContext = 0;
    const tally = (r: RunResult) => {
      requests += r.requests;
      maxContext = Math.max(maxContext, r.maxContextTokens);
    };
    const fromReport = async (): Promise<Resolved | undefined> => {
      const intent = await deps.frames.intent(created.id);
      if (intent?.kind === 'answer') return { outcome: 'done', summary: renderAnswer(intent), files: [] };
      return intent?.kind === 'report'
        ? { outcome: intent.outcome, summary: intent.summary, files: intent.files }
        : undefined;
    };

    let resolved: Resolved | undefined;
    try {
      let result = await runner.run(created, request(head, []), limits);
      tally(result);
      if (result.reason === 'end_frame' || result.reason === 'end_turn') resolved = await fromReport();
      if (!resolved && (result.reason === 'end_turn' || result.reason === 'end_frame')) {
        // one nudge from the end of the first run; without a continuation, the conversation is replayed
        const prefix: Msg[] = result.continuation
          ? []
          : [
              { role: 'user', text: head },
              { role: 'assistant', text: result.lastText || '(no reply)' },
            ];
        const nudge = await runner.run(created, request(look ? LOOK_NUDGE : DELEGATE_NUDGE, prefix, result.continuation), limits);
        tally(nudge);
        resolved = nudge.reason === 'end_frame' ? await fromReport() : undefined;
        result = { ...nudge, filesTouched: [...result.filesTouched, ...nudge.filesTouched] };
      }
      if (!resolved) {
        let outcome: Outcome = 'failed';
        if (result.reason === 'interrupted' && result.budget === 'hard') outcome = 'overflow';
        else if (result.reason === 'max_turns') outcome = 'exhausted';
        resolved = {
          outcome,
          summary: renderAutoSummary(created, head, result),
          files: result.filesTouched,
        };
      }
    } finally {
      ctx.signal.removeEventListener('abort', onAbort);
    }
    return { ...resolved, requests, maxContextTokens: maxContext };
  };
}

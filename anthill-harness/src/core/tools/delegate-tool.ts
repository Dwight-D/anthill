import { z } from 'zod';
import { systemClock, isoSeconds, type Clock } from '../clock.ts';
import { delegateLimits } from '../engine/budget.ts';
import { createFrameRunner, type RunResult } from '../engine/frame-runner.ts';
import { DELEGATE_NUDGE, DELEGATE_SYSTEM } from '../engine/prompts.ts';
import { renderAutoSummary, renderDelegateHead, renderDelegateResult } from '../engine/render.ts';
import { ALL_BUILTINS, type AgentProvider, type Msg, type Tier, type ToolDef } from '../provider.ts';
import type { FrameRecord, Outcome } from '../store/frame-store.ts';
import { defineTool, fail, ok, wrap, type ToolDeps } from './deps.ts';
import { delegateToolset } from './toolsets.ts';

export interface DelegateToolOptions {
  provider: AgentProvider;
  /** The directory the delegate's built-ins work in. */
  workdir: string;
  clock?: Clock;
}

interface Resolved {
  outcome: Outcome;
  summary: string;
  files: string[];
}

/**
 * The `delegate` tool (§6.2, §5.7): runs one delegate frame synchronously inside the handler and
 * returns `renderDelegateResult` as the only text the caller receives. Delegate frames never enter
 * `run.json.stack`; they cannot delegate or push.
 */
export function delegateTool(deps: ToolDeps, opts: DelegateToolOptions): ToolDef {
  const clock = opts.clock ?? systemClock;
  return defineTool({
    name: 'delegate',
    description:
      'Run a bounded piece of work in a separate small-context subagent and get its distilled result. The brief must be self-contained: the delegate sees only the brief and the listed files. Tiers: small for reading, searching and summarising; medium for implementing a specified change and writing its tests; large only for work that needs strong judgment.',
    schema: {
      tier: z.enum(['small', 'medium', 'large']),
      brief: z.string().min(1),
      files: z.array(z.string()).optional(),
      maxContextTokens: z.number().int().positive().optional(),
    },
    endsFrame: false,
    handler: wrap(
      deps,
      'delegate',
      async (a: { tier: Tier; brief: string; files?: string[]; maxContextTokens?: number }, ctx) => {
        const caller = await deps.frames.get(ctx.frameId);
        if (caller.kind === 'delegate') return fail('delegate frames cannot delegate');
        if ((await deps.frames.list()).length >= deps.config.limits.maxFrames) {
          return fail(`frame limit reached (${deps.config.limits.maxFrames}); finish the work without delegating`);
        }
        const { config } = deps;
        const limits = delegateLimits(config.budget, a.maxContextTokens);
        const head = renderDelegateHead(a.brief, a.files ?? []);
        const created = await deps.frames.create(
          {
            kind: 'delegate',
            depth: caller.depth + 1,
            parent: caller.id,
            tier: a.tier,
            status: 'running',
            cycles: 0,
            nudges: 0,
            consecutiveOverflows: 0,
            maxContextTokens: 0,
            requests: 0,
          },
          head,
        );
        await deps.events.append({
          type: 'frame_start',
          frame: created.id,
          kind: 'delegate',
          parent: caller.id,
          depth: created.depth,
          tier: created.tier,
        });

        const runner = createFrameRunner({
          provider: opts.provider,
          events: deps.events,
          runDir: ctx.runDir,
          budget: config.budget,
        });
        const onAbort = () => {
          runner.interrupt().catch(() => undefined);
        };
        ctx.signal.addEventListener('abort', onAbort, { once: true });
        const tools = delegateToolset(deps);
        const request = (append: string, prefix: Msg[], continuation?: RunResult['continuation']) => ({
          frameId: created.id,
          system: DELEGATE_SYSTEM,
          model: created.tier,
          cwd: opts.workdir,
          tools,
          builtins: [...ALL_BUILTINS],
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
            const nudge = await runner.run(created, request(DELEGATE_NUDGE, prefix, result.continuation), limits);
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

        const status: FrameRecord['status'] =
          resolved.outcome === 'done' || resolved.outcome === 'partial' || resolved.outcome === 'blocked'
            ? 'done'
            : resolved.outcome;
        const popped = await deps.frames.update(created.id, {
          status,
          outcome: resolved.outcome,
          files: resolved.files,
          requests,
          maxContextTokens: maxContext,
          endedAt: isoSeconds(clock.now()),
        });
        await deps.frames.setSummary(created.id, resolved.summary);
        await deps.events.append({
          type: 'delegate',
          frame: caller.id,
          child: created.id,
          tier: created.tier,
          outcome: resolved.outcome,
        });
        return ok(renderDelegateResult(popped, resolved.summary));
      },
    ),
  });
}

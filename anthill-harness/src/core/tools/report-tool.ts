import { z } from 'zod';
import { estimateTokens } from '../tokens.ts';
import type { ToolDef } from '../provider.ts';
import { defineTool, fail, ok, wrap, type ToolDeps } from './deps.ts';

/** Delegate frames only: records the delegate's result and ends the frame. */
export function reportTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'report',
    description: 'Finish the delegated work: record the outcome, a short summary and the files changed or written.',
    schema: {
      outcome: z.enum(['done', 'partial', 'blocked', 'failed']),
      summary: z.string().min(1),
      files: z.array(z.string()).optional(),
    },
    endsFrame: true,
    handler: wrap(
      deps,
      'report',
      async (a: { outcome: 'done' | 'partial' | 'blocked' | 'failed'; summary: string; files?: string[] }, ctx) => {
        const frame = await deps.frames.get(ctx.frameId);
        if (frame.kind !== 'delegate') return fail('report is only for delegate frames');
        const max = deps.config.distill.summaryMaxTokens;
        const tokens = estimateTokens(a.summary);
        if (tokens > max) return fail(`summary too long: ${tokens} tokens, max ${max}`);
        await deps.frames.setIntent(ctx.frameId, {
          kind: 'report',
          outcome: a.outcome,
          summary: a.summary,
          files: a.files ?? [],
        });
        return ok('recorded');
      },
    ),
  });
}

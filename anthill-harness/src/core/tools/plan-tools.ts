import { z } from 'zod';
import { estimateTokens } from '../tokens.ts';
import type { ToolDef } from '../provider.ts';
import { defineTool, fail, ok, wrap, type ToolDeps } from './deps.ts';

export function planWriteTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'plan_write',
    description:
      'Overwrite plan.md with the distilled plan: approach, order, risks, task ids. Rendered in every cycle message.',
    schema: { text: z.string().min(1) },
    endsFrame: false,
    handler: wrap(deps, 'plan_write', async (a: { text: string }, ctx) => {
      const max = deps.config.distill.planMaxTokens;
      const tokens = estimateTokens(a.text);
      if (tokens > max) return fail(`plan too long: ${tokens} tokens, max ${max}`);
      await deps.run.writeText('plan.md', a.text);
      await deps.events.append({ type: 'plan_write', frame: ctx.frameId, chars: a.text.length });
      return ok(`plan.md written (${a.text.length} chars)`);
    }),
  });
}

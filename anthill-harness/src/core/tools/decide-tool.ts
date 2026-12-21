import { z } from 'zod';
import type { ToolDef } from '../provider.ts';
import { defineTool, isoStamp, ok, wrap, type ToolDeps } from './deps.ts';
import { mapOf } from './map-tools.ts';

/** `decide` (LEAD_SPEC §5): records a choice with its options and rationale in `decisions.md`. */
export function decideTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'decide',
    description:
      'Record a decision: the question, the options you weighed, the choice and the rationale. Name the concepts it concerns; each gets a "decided" relation. ' +
      'Use it at each fork in the approach, before you delegate along the chosen branch.',
    schema: {
      question: z.string().min(1),
      options: z.array(z.string().min(1)).min(1),
      choice: z.string().min(1),
      rationale: z.string().min(1),
      concepts: z.array(z.string()).optional(),
    },
    endsFrame: false,
    handler: wrap(
      deps,
      'decide',
      async (a: { question: string; options: string[]; choice: string; rationale: string; concepts?: string[] }, ctx) => {
        const d = await mapOf(deps, ctx.runDir).decide({
          at: isoStamp(deps),
          question: a.question,
          options: a.options,
          choice: a.choice,
          rationale: a.rationale,
          concepts: a.concepts ?? [],
        });
        await deps.events.append({ type: 'decision', frame: ctx.frameId, n: d.n });
        return ok(`decision D${d.n} recorded`);
      },
    ),
  });
}

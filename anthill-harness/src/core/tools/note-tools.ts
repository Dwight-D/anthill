import { z } from 'zod';
import type { ToolDef } from '../provider.ts';
import { defineTool, ok, wrap, type ToolDeps } from './deps.ts';

export function noteTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'note',
    description: 'Write or update a note (notes/<slug>.md, upsert by title). Returns the note path.',
    schema: { title: z.string().min(1), body: z.string() },
    endsFrame: false,
    handler: wrap(deps, 'note', async (a: { title: string; body: string }, ctx) => {
      const { path } = await deps.notes.write(a.title, a.body, ctx.frameId);
      return ok(path);
    }),
  });
}

import { z } from 'zod';
import type { ToolDef } from '../provider.ts';
import { createMapStore, type Confidence } from '../store/map-store.ts';
import { defineTool, isoStamp, ok, wrap, type ToolDeps } from './deps.ts';

const CONFIDENCE = z.enum(['known', 'assumed', 'unknown']);

/** The map store of the run a tool call belongs to. */
export const mapOf = (deps: ToolDeps, runDir: string) => createMapStore(runDir, () => isoStamp(deps));

export function mapNoteTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'map_note',
    description:
      'Add or update a concept in your concept map: a named idea of the problem (a part, an abstraction, a flow, a data shape, a constraint, a question). ' +
      'summary (at most 400 characters): what it is and why it matters to the goal. pointers: opaque strings that tell a worker where to find it in the material (you never open them). ' +
      'confidence: known, assumed or unknown. Fields you give replace the stored ones; a new concept needs kind and summary.',
    schema: {
      name: z.string().min(1),
      kind: z.string().min(1).optional(),
      summary: z.string().optional(),
      pointers: z.array(z.string()).optional(),
      confidence: CONFIDENCE.optional(),
    },
    endsFrame: false,
    handler: wrap(
      deps,
      'map_note',
      async (a: { name: string; kind?: string; summary?: string; pointers?: string[]; confidence?: Confidence }, ctx) => {
        const { concept } = await mapOf(deps, ctx.runDir).note(a, 'lead');
        return ok(`recorded ${concept.name}`);
      },
    ),
  });
}

export function mapRelateTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'map_relate',
    description:
      'Add a relation between two concepts, in free words: from "depends on" to, "owns", "is rendered by", "breaks if". Both concepts must exist. note adds the why.',
    schema: { from: z.string().min(1), verb: z.string().min(1), to: z.string().min(1), note: z.string().optional() },
    endsFrame: false,
    handler: wrap(deps, 'map_relate', async (a: { from: string; verb: string; to: string; note?: string }, ctx) => {
      await mapOf(deps, ctx.runDir).relate(a, 'lead');
      return ok(`recorded ${a.from} ${a.verb} ${a.to}`);
    }),
  });
}

export function mapKindTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'map_kind',
    description:
      'Define a kind of concept for this problem (for example rig, balance-lever, endpoint) with a one-line meaning. ' +
      'The map starts with component, abstraction, flow, data, constraint and question.',
    schema: { name: z.string().min(1), meaning: z.string().min(1) },
    endsFrame: false,
    handler: wrap(deps, 'map_kind', async (a: { name: string; meaning: string }, ctx) => {
      await mapOf(deps, ctx.runDir).addKind(a.name, a.meaning);
      return ok(`recorded kind ${a.name}`);
    }),
  });
}

export function mapViewTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'map_view',
    description:
      'View your concept map as an outline: concepts grouped by kind, each with its summary and confidence, then the relations as sentences. ' +
      'focus (a concept) with radius (default 1) shows only the concepts within that many relations of it, with their pointers. kinds filters by kind.',
    schema: { focus: z.string().optional(), radius: z.number().int().min(0).optional(), kinds: z.array(z.string()).optional() },
    endsFrame: false,
    handler: wrap(deps, 'map_view', async (a: { focus?: string; radius?: number; kinds?: string[] }, ctx) =>
      ok(await mapOf(deps, ctx.runDir).view(a, deps.config.lead.mapViewMaxTokens)),
    ),
  });
}

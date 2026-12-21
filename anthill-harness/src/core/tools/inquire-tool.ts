import { mkdir, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { delegateLimits } from '../engine/budget.ts';
import { renderInquiryHead } from '../engine/render.ts';
import type { Tier, ToolContext, ToolDef, ToolResult } from '../provider.ts';
import type { FrameRecord, InquiryProposal } from '../store/frame-store.ts';
import type { MergeResult } from '../store/map-store.ts';
import { estimateTokens } from '../tokens.ts';
import { defineTool, fail, isoStamp, ok, wrap, type FreshOutcome, type ToolDeps } from './deps.ts';
import { mapOf } from './map-tools.ts';

type Depth = 'glance' | 'survey' | 'study';

const conceptSchema = z.object({
  name: z.string().min(1),
  kind: z.string().min(1),
  summary: z.string().min(1),
  pointers: z.array(z.string()).optional(),
  confidence: z.enum(['known', 'assumed', 'unknown']).optional(),
});
const relationSchema = z.object({
  from: z.string().min(1),
  verb: z.string().min(1),
  to: z.string().min(1),
  note: z.string().optional(),
});

/** The inquiry child's one tool (LEAD_SPEC §4): its answer and the map entries it proposes. */
export function inquiryReportTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'report',
    description:
      'Finish the inquiry. answer: prose for a leader who will not read the material: what the parts are, what they are for, how they connect, what matters for the question. ' +
      'concepts: the ideas you found, each with a kind, a summary of at most 400 characters and pointers (where to find it). relations: how they connect, in free words.',
    schema: {
      answer: z.string().min(1),
      concepts: z.array(conceptSchema).optional(),
      relations: z.array(relationSchema).optional(),
    },
    endsFrame: true,
    handler: wrap(deps, 'report', async (a: { answer: string; concepts?: InquiryProposal['concepts']; relations?: InquiryProposal['relations'] }, ctx) => {
      const frame = await deps.frames.get(ctx.frameId);
      if (frame.kind !== 'delegate' || !frame.inquiry) return fail('this report is only for inquiry children');
      const max = deps.config.lead.reportMaxTokens;
      const tokens = estimateTokens(a.answer);
      if (tokens > max) return fail(`answer too long: ${tokens} tokens, max ${max}`);
      const tooLong = (a.concepts ?? []).find((c) => c.summary.length > 400);
      if (tooLong) return fail(`concept ${tooLong.name}: summary over 400 characters`);
      await deps.frames.setIntent(ctx.frameId, {
        kind: 'report',
        outcome: 'done',
        summary: a.answer,
        files: [],
        proposal: { concepts: a.concepts ?? [], relations: a.relations ?? [] },
      });
      return ok('recorded');
    }),
  });
}

interface InquireArgs {
  question: string;
  scope?: string;
  depth?: Depth;
  concepts?: string[];
}

const DESCRIPTION =
  'Commission a report from a cheap worker that looks at the material for you, and wait for it. ' +
  'question: what you need to know, in your own terms. scope: where to look, in words or pointers. ' +
  'depth: glance (a narrow fact, a few reads), survey (the shape of an area: its parts, ideas and connections), study (a careful explanation of one mechanism). ' +
  'concepts: map entries the worker receives as context. The worker\'s proposed concepts and relations are merged into your map; you get its answer and the names of the concepts added. ' +
  'Prefer a survey of the whole material first, then targeted inquiries on the concepts the goal touches.';

/** `inquire` (LEAD_SPEC §4): runs a read-only worker on the tier for its depth and merges its report into the map. */
export function inquireTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'inquire',
    description: DESCRIPTION,
    schema: {
      question: z.string().min(1),
      scope: z.string().optional(),
      depth: z.enum(['glance', 'survey', 'study']).optional(),
      concepts: z.array(z.string()).optional(),
    },
    endsFrame: false,
    handler: wrap(deps, 'inquire', async (a: InquireArgs, ctx): Promise<ToolResult> => {
      if (!deps.runFresh) return fail('inquiry is not available');
      const caller = await deps.frames.get(ctx.frameId);
      if (caller.kind === 'delegate') return fail('fresh children cannot inquire');
      const max = deps.config.limits.maxFrames;
      if ((await deps.frames.list()).length >= max) return fail(`frame limit reached (${max})`);
      const depth: Depth = a.depth ?? 'survey';
      const map = mapOf(deps, ctx.runDir);
      const given = a.concepts ?? [];
      if (given.length > 0) {
        const missing = await map.unknown(given);
        if (missing.length > 0) return fail(`unknown concepts: ${missing.join(', ')}`);
      }
      const head = renderInquiryHead({
        question: a.question,
        depth,
        ...(a.scope ? { scope: a.scope } : {}),
        ...(given.length > 0 ? { concepts: await map.describe(given) } : {}),
      });
      const tier = deps.config.lead.inquiryTiers[depth];
      const { child, r } = await runReadOnlyChild(deps, ctx as ToolContext, caller, {
        head,
        tier,
        mode: 'inquiry',
        extra: { inquiry: depth },
      });
      const intent = await deps.frames.intent(child.id);
      const proposal = intent?.kind === 'report' ? intent.proposal : undefined;
      let merged: MergeResult | undefined;
      if (proposal && r.outcome === 'done') merged = await map.merge(proposal, child.id);
      await deps.events.append({
        type: 'inquiry',
        frame: caller.id,
        child: child.id,
        depth,
        tier,
        outcome: r.outcome,
        concepts: merged?.added.length ?? 0,
      });
      await storeReport(ctx.runDir, child.id, { question: a.question, depth, tier, outcome: r.outcome, answer: r.summary, proposal, merged });
      if (r.outcome !== 'done') {
        return ok(`inquiry ${child.id} ${depth} (${tier}) ended ${r.outcome}\n${r.summary}\nNothing was added to the map.`, { endFrame: false });
      }
      return ok(renderResult(child.id, depth, tier, r.summary, merged), { endFrame: false });
    }),
  });
}

/**
 * A read-only fresh child (inquiry or look): creates the frame, logs `frame_start`, runs the child,
 * records the result and its summary. Shared by `inquire` and `descend` with way look.
 */
export async function runReadOnlyChild(
  deps: ToolDeps,
  ctx: ToolContext,
  caller: FrameRecord,
  o: { head: string | ((id: string) => string); tier: Tier; mode: 'inquiry' | 'look'; extra: Partial<FrameRecord> },
): Promise<{ child: FrameRecord; r: FreshOutcome }> {
  if (!deps.runFresh) throw new Error('fresh runner is not available');
  let child = await deps.frames.create(
    {
      kind: 'delegate',
      depth: caller.depth + 1,
      parent: caller.id,
      tier: o.tier,
      role: 'worker',
      ...o.extra,
      status: 'running',
      cycles: 0,
      nudges: 0,
      consecutiveOverflows: 0,
      maxContextTokens: 0,
      requests: 0,
    },
    o.head,
  );
  const head = await deps.frames.head(child.id);
  await deps.events.append({
    type: 'frame_start',
    frame: child.id,
    kind: 'delegate',
    parent: caller.id,
    depth: child.depth,
    tier: o.tier,
    role: 'worker',
    ...(o.extra.inquiry ? { inquiry: o.extra.inquiry } : {}),
    ...(o.extra.descent ? { way: o.extra.descent.way } : {}),
    cap: delegateLimits(deps.config.budget).cap,
  });
  const r = await deps.runFresh(child, head, ctx, o.mode);
  const status: FrameRecord['status'] =
    r.outcome === 'done' || r.outcome === 'partial' || r.outcome === 'blocked' ? 'done' : r.outcome;
  child = await deps.frames.update(child.id, {
    status,
    outcome: r.outcome,
    files: [],
    requests: r.requests,
    maxContextTokens: r.maxContextTokens,
    endedAt: isoStamp(deps),
  });
  await deps.frames.setSummary(child.id, r.summary);
  return { child, r };
}

function renderResult(id: string, depth: Depth, tier: string, answer: string, m: MergeResult | undefined): string {
  const parts: string[] = [];
  parts.push(m && m.added.length > 0 ? `concepts added: ${m.added.join(', ')}` : 'concepts added: none');
  if (m && m.updated.length > 0) parts.push(`updated: ${m.updated.join(', ')}`);
  if (m && m.conflicts.length > 0) parts.push(`conflicts with your entries (kept as questions): ${m.conflicts.join(', ')}`);
  if (m && m.relations > 0) parts.push(`relations added: ${m.relations}`);
  return `inquiry ${id} ${depth} (${tier})\n${answer}\n${parts.join('; ')}`;
}

async function storeReport(
  runDir: string,
  id: string,
  r: {
    question: string;
    depth: Depth;
    tier: string;
    outcome: string;
    answer: string;
    proposal: InquiryProposal | undefined;
    merged: MergeResult | undefined;
  },
): Promise<void> {
  const lines = [`# Inquiry ${id}`, '', `Depth: ${r.depth} (${r.tier}); outcome: ${r.outcome}`, '', '## Question', r.question, '', '## Answer', r.answer, ''];
  if (r.proposal) {
    lines.push('## Proposed concepts');
    for (const c of r.proposal.concepts) {
      lines.push(`- ${c.name} (${c.kind}, ${c.confidence ?? 'assumed'}): ${c.summary}${c.pointers?.length ? ` [${c.pointers.join('; ')}]` : ''}`);
    }
    lines.push('', '## Proposed relations');
    for (const x of r.proposal.relations) lines.push(`- ${x.from} ${x.verb} ${x.to}${x.note ? `: ${x.note}` : ''}`);
    lines.push('');
  }
  if (r.merged) {
    lines.push(
      '## Merge',
      `added: ${r.merged.added.join(', ') || 'none'}`,
      `updated: ${r.merged.updated.join(', ') || 'none'}`,
      `conflicts: ${r.merged.conflicts.join(', ') || 'none'}`,
      `relations added: ${r.merged.relations}; skipped: ${r.merged.skippedRelations}`,
      '',
    );
  }
  await mkdir(`${runDir}/inquiries`, { recursive: true });
  await writeFile(`${runDir}/inquiries/${id}.md`, lines.join('\n'), 'utf8');
}
